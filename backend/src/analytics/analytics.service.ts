import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PayinStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

export const FUNNEL_STEPS = ['app_open', 'search', 'listing_view', 'contact', 'publish_start', 'publish_submit', 'publish_success', 'order_start', 'payment_start'] as const;

export interface EventInput {
  name: string;
  props?: Record<string, unknown>;
}

/** Événements d'usage (anonymes) + erreurs : entonnoir de publication, supervision sans service externe. */
@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);
  private readonly webhook: string;
  private readonly alerted = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    config: ConfigService,
  ) {
    this.webhook = config.get<string>('errorWebhookUrl') ?? '';
  }

  /** Enregistre un lot d'événements (silencieux en cas d'échec : la mesure ne doit jamais gêner l'usage). */
  async record(events: EventInput[], ctx: { userId?: string | null; anonId?: string; platform?: string }): Promise<void> {
    try {
      if (!(await this.settings.bool('analytics.enabled'))) return;
      const data: Prisma.AnalyticsEventCreateManyInput[] = events
        .filter((e) => /^[a-z0-9_.]{2,60}$/.test(e.name))
        .slice(0, 20)
        .map((e) => ({
          name: e.name,
          userId: ctx.userId ?? null,
          anonId: ctx.anonId?.slice(0, 64),
          platform: ctx.platform?.slice(0, 12),
          props: e.props && JSON.stringify(e.props).length <= 1500 ? (e.props as Prisma.InputJsonValue) : undefined,
        }));
      if (data.length) await this.prisma.analyticsEvent.createMany({ data });
    } catch (e) {
      this.logger.debug(`Événement ignoré : ${(e as Error).message}`);
    }
  }

  /** Erreur serveur (5xx) : journalisée + envoyée au webhook de supervision (une alerte / 5 min par type d'erreur). */
  reportServerError(info: { message: string; path: string; method: string; userId?: string | null }): void {
    void this.record([{ name: 'server_error', props: { message: info.message.slice(0, 300), path: info.path.slice(0, 160), method: info.method } }], { userId: info.userId, platform: 'server' });
    if (!this.webhook) return;
    const key = `${info.method} ${info.path.split('?')[0]} ${info.message.slice(0, 60)}`;
    const last = this.alerted.get(key) ?? 0;
    if (Date.now() - last < 5 * 60_000) return;
    this.alerted.set(key, Date.now());
    if (this.alerted.size > 500) this.alerted.clear();
    const text = `🚨 Occa’Z Market — erreur serveur\n${info.method} ${info.path}\n${info.message.slice(0, 400)}`;
    void fetch(this.webhook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, content: text }) }).catch(() => undefined);
  }

  /** Tableau de bord admin : entonnoir, erreurs récurrentes et indicateurs clés. */
  async funnel(days: number) {
    const since = new Date(Date.now() - days * 86_400_000);
    const [grouped, users, errors, newUsers, newListings, orders, paid] = await Promise.all([
      this.prisma.analyticsEvent.groupBy({ by: ['name'], where: { createdAt: { gte: since }, name: { in: [...FUNNEL_STEPS] } }, _count: { _all: true } }),
      this.prisma.$queryRaw<{ name: string; n: bigint }[]>(Prisma.sql`SELECT name, COUNT(DISTINCT COALESCE("userId", "anonId")) AS n FROM "AnalyticsEvent" WHERE "createdAt" >= ${since} AND name IN (${Prisma.join([...FUNNEL_STEPS])}) GROUP BY name`),
      this.prisma.analyticsEvent.findMany({ where: { createdAt: { gte: since }, name: { in: ['server_error', 'app_error', 'publish_error'] } }, orderBy: { createdAt: 'desc' }, take: 400, select: { name: true, props: true, createdAt: true, platform: true } }),
      this.prisma.user.count({ where: { createdAt: { gte: since } } }),
      this.prisma.listing.count({ where: { createdAt: { gte: since } } }),
      this.prisma.order.count({ where: { createdAt: { gte: since } } }),
      this.prisma.payin.count({ where: { createdAt: { gte: since }, status: PayinStatus.PAID } }),
    ]);
    const count = new Map(grouped.map((g) => [g.name, g._count._all]));
    const uniq = new Map(users.map((u) => [u.name, Number(u.n)]));
    const funnel = FUNNEL_STEPS.map((name) => ({ name, events: count.get(name) ?? 0, users: uniq.get(name) ?? 0 }));
    const groups = new Map<string, { source: string; message: string; path: string | null; count: number; lastAt: Date; platform: string | null }>();
    for (const e of errors) {
      const p = (e.props ?? {}) as { message?: string; path?: string; code?: string; step?: string };
      const message = String(p.message ?? p.code ?? p.step ?? e.name);
      const key = `${e.name}|${message}|${p.path ?? ''}`;
      const g = groups.get(key);
      if (g) g.count++;
      else groups.set(key, { source: e.name, message, path: p.path ?? null, count: 1, lastAt: e.createdAt, platform: e.platform });
    }
    return {
      days,
      kpis: { newUsers, newListings, orders, paidPayments: paid },
      funnel,
      errors: [...groups.values()].sort((a, b) => b.count - a.count).slice(0, 25),
    };
  }

  /** Planificateur : conservation 90 jours. */
  purge(): Promise<{ count: number }> {
    return this.prisma.analyticsEvent.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 90 * 86_400_000) } } });
  }
}
