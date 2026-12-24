import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { PrismaService } from '../prisma/prisma.service';

interface SocketUser {
  userId: string;
}

/**
 * Temps réel (Socket.IO, namespace /realtime) :
 *  - le client se connecte avec { auth: { token: <accessToken> } }
 *  - chaque utilisateur rejoint la room "user:<id>"
 *  - événements émis : message:new, conversation:read, conversation:typing,
 *    notification:new, order:updated, listing:updated, delivery:updated, delivery:location
 * Pour plusieurs instances, ajouter l'adaptateur Redis de Socket.IO.
 */
@WebSocketGateway({ namespace: '/realtime', cors: { origin: true, credentials: true } })
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(RealtimeGateway.name);
  private readonly online = new Map<string, number>();

  @WebSocketServer()
  server: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    try {
      const raw =
        (client.handshake.auth?.token as string | undefined) ??
        String(client.handshake.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
      const payload = await this.jwt.verifyAsync<{ sub: string }>(raw);
      const account = await this.prisma.user.findUnique({ where: { id: payload.sub }, select: { status: true } });
      if (!account || account.status === 'SUSPENDED' || account.status === 'BANNED' || account.status === 'DELETED') throw new Error('account');
      (client.data as SocketUser).userId = payload.sub;
      await client.join(`user:${payload.sub}`);
      this.online.set(payload.sub, (this.online.get(payload.sub) ?? 0) + 1);
    } catch {
      client.emit('error', { code: 'errors.auth.unauthorized' });
      client.disconnect(true);
    }
  }

  async handleDisconnect(client: Socket): Promise<void> {
    const userId = (client.data as SocketUser).userId;
    if (!userId) return;
    const n = (this.online.get(userId) ?? 1) - 1;
    if (n <= 0) {
      this.online.delete(userId);
      await this.prisma.user.update({ where: { id: userId }, data: { lastSeenAt: new Date() } }).catch(() => undefined);
    } else this.online.set(userId, n);
  }

  /** Suspension, bannissement ou suppression : coupe immédiatement les connexions en cours. */
  disconnectUser(userId: string): void {
    this.server?.in(`user:${userId}`).disconnectSockets(true);
  }

  isOnline(userId: string): boolean {
    return this.online.has(userId);
  }

  emitToUser(userId: string, event: string, payload: unknown): void {
    this.server?.to(`user:${userId}`).emit(event, payload);
  }

  /** Une annonce vient d'être réservée, vendue ou remise en ligne : tous les écrans ouverts se rafraîchissent. */
  listingChanged(listingId: string): void {
    this.server?.emit('listing:updated', { id: listingId });
  }

  emitToUsers(userIds: string[], event: string, payload: unknown): void {
    for (const id of new Set(userIds)) this.emitToUser(id, event, payload);
  }

  @SubscribeMessage('conversation:typing')
  async typing(@ConnectedSocket() client: Socket, @MessageBody() body: { conversationId?: string }): Promise<void> {
    const userId = (client.data as SocketUser).userId;
    if (!userId || !body?.conversationId) return;
    const conv = await this.prisma.conversation.findFirst({
      where: { id: body.conversationId, OR: [{ buyerId: userId }, { sellerId: userId }] },
      select: { buyerId: true, sellerId: true },
    });
    if (!conv) return;
    const other = conv.buyerId === userId ? conv.sellerId : conv.buyerId;
    this.emitToUser(other, 'conversation:typing', { conversationId: body.conversationId, userId });
  }
}
