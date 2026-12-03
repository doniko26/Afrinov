import { Injectable, Logger } from '@nestjs/common';
import { ListingStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BillingService } from '../billing/billing.service';
import { E } from '../common/errors';
import type { AuthUser } from '../common/types';

export type StatField = 'views' | 'contacts' | 'favorites' | 'phoneReveals';
const FIELDS: readonly StatField[] = ['views', 'contacts', 'favorites', 'phoneReveals'];

interface Totals {
  views: number;
  contacts: number;
  favorites: number;
  phoneReveals: number;
}

const empty = (): Totals => ({ views: 0, contacts: 0, favorites: 0, phoneReveals: 0 });

/** Évolution en % entre deux périodes (null si la période précédente est vide). */
export function trend(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? 100 : null;
  return Math.round(((current - previous) / previous) * 100);
}

/** Statistiques vendeur : compteurs quotidiens par annonce. Le détail (30 jours, par annonce) est réservé au Pro. */
@Injectable()
export class StatsService {
  private readonly logger = new Logger(StatsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly billing: BillingService,
  ) {}

  /** Incrémente le compteur du jour (atomique, n'interrompt jamais l'action métier). */
  track(listingId: string, field: StatField, n = 1): void {
    if (!FIELDS.includes(field)) return;
    const col = Prisma.raw(`"${field}"`);
    void this.prisma
      .$executeRaw(
        Prisma.sql`INSERT INTO "ListingDailyStat" ("listingId", "day", ${col}) VALUES (${listingId}, CURRENT_DATE, ${n}::int)
          ON CONFLICT ("listingId", "day") DO UPDATE SET ${col} = "ListingDailyStat".${col} + ${n}::int`,
      )
      .catch((e: Error) => this.logger.debug(`Stat non enregistrée : ${e.message}`));
  }

  private async detailed(user: AuthUser): Promise<boolean> {
    const ent = await this.billing.entitlements(user);
    return ent.pro.active;
  }

  private day(offset: number): Date {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() + offset);
    return d;
  }

  private async sums(listingIds: string[], from: Date, to: Date): Promise<Totals> {
    if (!listingIds.length) return empty();
    const r = await this.prisma.listingDailyStat.aggregate({
      where: { listingId: { in: listingIds }, day: { gte: from, lt: to } },
      _sum: { views: true, contacts: true, favorites: true, phoneReveals: true },
    });
    return { views: r._sum.views ?? 0, contacts: r._sum.contacts ?? 0, favorites: r._sum.favorites ?? 0, phoneReveals: r._sum.phoneReveals ?? 0 };
  }

  private async series(listingIds: string[], from: Date, days: number) {
    const rows = listingIds.length
      ? await this.prisma.listingDailyStat.groupBy({
          by: ['day'],
          where: { listingId: { in: listingIds }, day: { gte: from } },
          _sum: { views: true, contacts: true, favorites: true },
        })
      : [];
    const map = new Map(rows.map((r) => [r.day.toISOString().slice(0, 10), r._sum]));
    return Array.from({ length: days }, (_, i) => {
      const d = new Date(from.getTime() + i * 86_400_000).toISOString().slice(0, 10);
      const v = map.get(d);
      return { day: d, views: v?.views ?? 0, contacts: v?.contacts ?? 0, favorites: v?.favorites ?? 0 };
    });
  }

  /** Tableau de bord du vendeur. */
  async mine(user: AuthUser, requestedDays: number) {
    const detailed = await this.detailed(user);
    const days = detailed ? Math.min(Math.max(requestedDays, 7), 30) : 7;
    const listings = await this.prisma.listing.findMany({
      where: { sellerId: user.id, deletedAt: null },
      select: { id: true, title: true, status: true, viewCount: true, favoriteCount: true, contactCount: true },
    });
    const ids = listings.map((l) => l.id);
    const from = this.day(-(days - 1));
    const prevFrom = this.day(-(days * 2 - 1));
    const [totals, previous, series] = await Promise.all([this.sums(ids, from, this.day(1)), this.sums(ids, prevFrom, from), this.series(ids, from, days)]);

    let top: { id: string; title: string; views: number; contacts: number; favorites: number }[] = [];
    if (detailed && ids.length) {
      const rows = await this.prisma.listingDailyStat.groupBy({
        by: ['listingId'],
        where: { listingId: { in: ids }, day: { gte: from } },
        _sum: { views: true, contacts: true, favorites: true },
        orderBy: { _sum: { views: 'desc' } },
        take: 5,
      });
      const titles = new Map(listings.map((l) => [l.id, l.title]));
      top = rows.map((r) => ({ id: r.listingId, title: titles.get(r.listingId) ?? '—', views: r._sum.views ?? 0, contacts: r._sum.contacts ?? 0, favorites: r._sum.favorites ?? 0 }));
    }
    return {
      detailed,
      days,
      activeListings: listings.filter((l) => l.status === ListingStatus.ACTIVE).length,
      lifetime: listings.reduce((a, l) => ({ views: a.views + l.viewCount, favorites: a.favorites + l.favoriteCount, contacts: a.contacts + l.contactCount }), { views: 0, favorites: 0, contacts: 0 }),
      totals,
      trend: { views: trend(totals.views, previous.views), contacts: trend(totals.contacts, previous.contacts), favorites: trend(totals.favorites, previous.favorites) },
      conversionPct: totals.views > 0 ? Math.round((totals.contacts / totals.views) * 1000) / 10 : 0,
      series,
      top,
    };
  }

  /** Détail d'une annonce (Pro). */
  async forListing(user: AuthUser, listingId: string, requestedDays: number) {
    const listing = await this.prisma.listing.findFirst({ where: { id: listingId, sellerId: user.id, deletedAt: null }, select: { id: true, title: true, viewCount: true, favoriteCount: true, contactCount: true } });
    if (!listing) throw E.notFound('errors.listing.notFound');
    if (!(await this.detailed(user))) throw E.forbidden('errors.stats.proRequired');
    const days = Math.min(Math.max(requestedDays, 7), 30);
    const from = this.day(-(days - 1));
    const [totals, series] = await Promise.all([this.sums([listingId], from, this.day(1)), this.series([listingId], from, days)]);
    return { id: listing.id, title: listing.title, days, lifetime: { views: listing.viewCount, favorites: listing.favoriteCount, contacts: listing.contactCount }, totals, series };
  }

  /** Planificateur : les compteurs de plus d'un an n'apportent plus rien. */
  purge(): Promise<{ count: number }> {
    return this.prisma.listingDailyStat.deleteMany({ where: { day: { lt: this.day(-400) } } });
  }
}
