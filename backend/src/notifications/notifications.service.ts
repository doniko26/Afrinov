import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { I18nService, TranslateParams } from '../i18n/i18n.service';
import { MailService } from '../mail/mail.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { SettingsService } from '../settings/settings.service';
import { paginate, skipTake } from '../common/dto/pagination.dto';
import type { Lang } from '../common/types';
import { PushService } from './push.service';

export interface NotifyInput {
  userId: string;
  type: NotificationType;
  /** clé i18n sans préfixe, ex : "order.new" → notifications.order.new.title/body */
  key: string;
  params?: TranslateParams;
  data?: Record<string, unknown>;
  /**
   * false = pas d'enregistrement dans la cloche (ex. message reçu alors que l'utilisateur est
   * connecté : seul le push est envoyé, la messagerie a déjà son propre compteur).
   */
  persist?: boolean;
  /** false = pas de push sur le téléphone. */
  push?: boolean;
}

/** Canaux Android déclarés côté application mobile. */
const CHANNEL_BY_TYPE: Partial<Record<NotificationType, string>> = {
  MESSAGE: 'messages',
  OFFER: 'messages',
  ORDER: 'orders',
  DELIVERY: 'orders',
};

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly publicApiUrl: string;
  private readonly apiPrefix: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly i18n: I18nService,
    private readonly mail: MailService,
    private readonly realtime: RealtimeGateway,
    private readonly settings: SettingsService,
    private readonly push: PushService,
    config: ConfigService,
  ) {
    this.publicApiUrl = config.get<string>('publicApiUrl') ?? '';
    this.apiPrefix = (config.get<string>('apiPrefix') ?? 'api/v1').replace(/^\/+|\/+$/g, '');
  }

  /**
   * Crée la notification dans la langue de l'utilisateur, la pousse en temps réel,
   * l'envoie sur ses téléphones (push) et, selon le type, par e-mail.
   */
  async notify(input: NotifyInput): Promise<void> {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: input.userId },
        select: { locale: true, email: true, status: true, displayName: true },
      });
      if (!user || user.status === 'DELETED') return;
      const lang = user.locale as Lang;
      const title = this.i18n.t(`notifications.${input.key}.title`, lang, input.params);
      const body = this.i18n.t(`notifications.${input.key}.body`, lang, input.params);
      const data = { key: input.key, type: input.type, ...(input.data ?? {}) };

      if (input.persist !== false) {
        const notification = await this.prisma.notification.create({
          data: { userId: input.userId, type: input.type, title, body, data: data as Prisma.InputJsonValue },
        });
        this.realtime.emitToUser(input.userId, 'notification:new', notification);
      }

      if (input.push !== false && user.status === 'ACTIVE') {
        const pushTypes = (await this.settings.get<string[]>('notifications.pushTypes')) ?? [];
        if (pushTypes.includes(input.type)) {
          const counts = await this.unreadCount(input.userId);
          await this.push.sendToUser(input.userId, {
            title,
            body,
            data,
            channelId: CHANNEL_BY_TYPE[input.type] ?? 'default',
            badge: counts.notifications + counts.messages,
          });
        }
      }

      if (input.persist !== false) {
        const emailTypes = (await this.settings.get<string[]>('notifications.emailTypes')) ?? [];
        if (emailTypes.includes(input.type)) {
          await this.mail.send(user.email, title, body, lang, {
            kind: 'notice',
            type: input.type,
            name: user.displayName,
            ctaUrl: this.openLink(data),
          });
        }
      }
    } catch (e) {
      this.logger.warn(`Notification non envoyée (${input.key}) : ${(e as Error).message}`);
    }
  }

  /** Lien https (ouvre l'application sur le bon écran) pour le bouton des e-mails. */
  private openLink(data: Record<string, unknown>): string {
    const id = (k: string) => (typeof data[k] === 'string' && /^[\w-]{1,64}$/.test(data[k] as string) ? (data[k] as string) : null);
    const target = id('conversationId')
      ? `chat/${id('conversationId')}`
      : id('orderId')
        ? `orders/${id('orderId')}`
        : id('matchesFor')
          ? `matches/${id('matchesFor')}`
          : id('listingId')
            ? `listing/${id('listingId')}`
            : 'notifications';
    return `${this.publicApiUrl}/${this.apiPrefix}/open?to=${encodeURIComponent(target)}`;
  }

  async notifyMany(userIds: string[], input: Omit<NotifyInput, 'userId'>): Promise<void> {
    for (const userId of new Set(userIds)) await this.notify({ ...input, userId });
  }

  async list(userId: string, page: number, limit: number, unreadOnly = false) {
    const where: Prisma.NotificationWhereInput = { userId, ...(unreadOnly ? { readAt: null } : {}) };
    const [items, total] = await Promise.all([
      this.prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, ...skipTake({ page, limit }) }),
      this.prisma.notification.count({ where }),
    ]);
    return paginate(items, total, page, limit);
  }

  /** Compteurs pour les badges de l'application (cloche + messagerie). */
  async unreadCount(userId: string) {
    const [notifications, asBuyer, asSeller] = await Promise.all([
      this.prisma.notification.count({ where: { userId, readAt: null } }),
      this.prisma.conversation.aggregate({ where: { buyerId: userId }, _sum: { buyerUnread: true } }),
      this.prisma.conversation.aggregate({ where: { sellerId: userId }, _sum: { sellerUnread: true } }),
    ]);
    return { notifications, messages: (asBuyer._sum.buyerUnread ?? 0) + (asSeller._sum.sellerUnread ?? 0) };
  }

  async markRead(userId: string, id: string) {
    await this.prisma.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
    return { success: true };
  }

  async markAllRead(userId: string) {
    const res = await this.prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
    return { updated: res.count };
  }

  async registerPushToken(userId: string, token: string, platform: string) {
    return this.prisma.pushToken.upsert({
      where: { token },
      update: { userId, platform },
      create: { userId, token, platform },
    });
  }

  async removePushToken(userId: string, token: string) {
    await this.prisma.pushToken.deleteMany({ where: { userId, token } });
    return { success: true };
  }

  /** Diffusion admin (annonce, maintenance…) — titre et texte fournis par langue. */
  async broadcast(input: { title: Record<string, string>; body: Record<string, string>; countryCode?: string; push?: boolean }) {
    const users = await this.prisma.user.findMany({
      where: { status: 'ACTIVE', ...(input.countryCode ? { countryCode: input.countryCode } : {}) },
      select: { id: true, locale: true },
    });
    const rows = users.map((u) => ({
      userId: u.id,
      type: NotificationType.SYSTEM,
      title: input.title[u.locale] ?? input.title.fr ?? Object.values(input.title)[0],
      body: input.body[u.locale] ?? input.body.fr ?? Object.values(input.body)[0],
    }));
    for (let i = 0; i < rows.length; i += 1000) {
      await this.prisma.notification.createMany({ data: rows.slice(i, i + 1000) });
    }
    this.realtime.server?.emit('notification:broadcast', { title: input.title, body: input.body });
    if (input.push !== false) {
      await this.push.sendPersonalized(
        rows.map((r) => ({ userId: r.userId, payload: { title: r.title, body: r.body, data: { key: 'system.broadcast', type: 'SYSTEM' } } })),
      );
    }
    return { recipients: rows.length };
  }
}
