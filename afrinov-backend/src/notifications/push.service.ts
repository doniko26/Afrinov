import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';

export interface PushPayload {
  title: string;
  body: string;
  /** Données transmises à l'application (deep link : conversationId, orderId, listingId…). */
  data?: Record<string, unknown>;
  /** Regroupe les notifications d'une même conversation sur Android. */
  channelId?: string;
  badge?: number;
}

interface ExpoMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound: 'default';
  priority: 'high';
  channelId: string;
  badge?: number;
}

interface ExpoTicket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: { error?: string };
}

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const BATCH = 100;

/**
 * Envoi des notifications push via le service Expo (fonctionne pour Android/FCM et iOS/APNs
 * sans gérer directement les certificats : ils sont configurés une fois dans EAS).
 * Les jetons invalides (application désinstallée…) sont supprimés automatiquement.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private readonly enabled: boolean;
  private readonly accessToken?: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.enabled = config.get<boolean>('push.enabled') ?? true;
    this.accessToken = config.get<string>('push.expoAccessToken') || undefined;
  }

  /** Envoie la même notification à tous les appareils d'un utilisateur. */
  async sendToUser(userId: string, payload: PushPayload): Promise<void> {
    await this.sendToUsers([userId], payload);
  }

  async sendToUsers(userIds: string[], payload: PushPayload): Promise<void> {
    if (!this.enabled || !userIds.length) return;
    const tokens = await this.prisma.pushToken.findMany({
      where: { userId: { in: [...new Set(userIds)] }, user: { status: 'ACTIVE' } },
      select: { token: true },
    });
    await this.dispatch(tokens.map((t) => this.message(t.token, payload)));
  }

  /** Envoi de messages déjà personnalisés (ex. diffusion admin traduite par langue). */
  async sendPersonalized(items: { userId: string; payload: PushPayload }[]): Promise<void> {
    if (!this.enabled || !items.length) return;
    const byUser = new Map(items.map((i) => [i.userId, i.payload]));
    const ids = [...byUser.keys()];
    const messages: ExpoMessage[] = [];
    for (let i = 0; i < ids.length; i += 5000) {
      const tokens = await this.prisma.pushToken.findMany({
        where: { userId: { in: ids.slice(i, i + 5000) } },
        select: { token: true, userId: true },
      });
      for (const t of tokens) messages.push(this.message(t.token, byUser.get(t.userId)!));
    }
    await this.dispatch(messages);
  }

  // ---------------------------------------------------------------- interne
  private message(to: string, p: PushPayload): ExpoMessage {
    return {
      to,
      title: p.title,
      body: p.body,
      data: p.data,
      sound: 'default',
      priority: 'high',
      channelId: p.channelId ?? 'default',
      ...(p.badge !== undefined ? { badge: p.badge } : {}),
    };
  }

  private async dispatch(messages: ExpoMessage[]): Promise<void> {
    const valid = messages.filter((m) => /^Expo(nent)?PushToken\[.+\]$/.test(m.to));
    for (let i = 0; i < valid.length; i += BATCH) {
      const chunk = valid.slice(i, i + BATCH);
      try {
        const res = await fetch(EXPO_PUSH_URL, {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'accept-encoding': 'gzip, deflate',
            'content-type': 'application/json',
            ...(this.accessToken ? { authorization: `Bearer ${this.accessToken}` } : {}),
          },
          body: JSON.stringify(chunk),
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) {
          this.logger.warn(`Expo push HTTP ${res.status} : ${await res.text().catch(() => '')}`);
          continue;
        }
        const json = (await res.json()) as { data?: ExpoTicket[] };
        await this.cleanup(chunk, json.data ?? []);
      } catch (e) {
        this.logger.warn(`Expo push indisponible : ${(e as Error).message}`);
      }
    }
  }

  /** Supprime les jetons signalés comme non enregistrés par Expo. */
  private async cleanup(chunk: ExpoMessage[], tickets: ExpoTicket[]): Promise<void> {
    const dead = tickets
      .map((t, idx) => (t.status === 'error' && t.details?.error === 'DeviceNotRegistered' ? chunk[idx]?.to : null))
      .filter((t): t is string => !!t);
    if (dead.length) {
      await this.prisma.pushToken.deleteMany({ where: { token: { in: dead } } });
      this.logger.log(`${dead.length} jeton(s) push expiré(s) supprimé(s)`);
    }
  }
}
