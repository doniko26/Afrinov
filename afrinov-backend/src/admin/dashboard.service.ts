import { Injectable } from '@nestjs/common';
import { ListingStatus, OrderStatus, ReportStatus, UserStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { CategoriesService } from '../categories/categories.service';
import { localize } from '../common/utils/text.util';
import type { Lang } from '../common/types';

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
    private readonly categories: CategoriesService,
  ) {}

  async overview(lang: Lang, days = 30) {
    const since = new Date(Date.now() - days * 86_400_000);
    const [
      usersByStatus, newUsers, listingsByStatus, newListings, ordersByStatus, openReports,
      pendingCouriers, pendingIdentity, pendingPromotions, topCategories, byCountry, gmv,
    ] = await Promise.all([
      this.prisma.user.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.user.count({ where: { createdAt: { gte: since } } }),
      this.prisma.listing.groupBy({ by: ['status'], where: { deletedAt: null }, _count: { _all: true } }),
      this.prisma.listing.count({ where: { createdAt: { gte: since }, deletedAt: null } }),
      this.prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.report.count({ where: { status: { in: [ReportStatus.OPEN, ReportStatus.IN_REVIEW] } } }),
      this.prisma.courierProfile.count({ where: { status: 'PENDING' } }),
      this.prisma.identityDocument.count({ where: { status: 'PENDING' } }),
      this.prisma.listingPromotion.count({ where: { status: 'PENDING_PAYMENT' } }),
      this.prisma.listing.groupBy({
        by: ['categoryId'],
        where: { status: ListingStatus.ACTIVE, deletedAt: null },
        _count: { _all: true },
        orderBy: { _count: { categoryId: 'desc' } },
        take: 10,
      }),
      this.prisma.listing.groupBy({ by: ['countryCode'], where: { status: ListingStatus.ACTIVE, deletedAt: null }, _count: { _all: true } }),
      this.prisma.order.groupBy({
        by: ['currencyCode'],
        where: { status: OrderStatus.COMPLETED, completedAt: { gte: since } },
        _sum: { totalAmount: true },
        _count: { _all: true },
      }),
    ]);
    const top = await Promise.all(
      topCategories.map(async (t) => {
        const c = await this.categories.getById(t.categoryId).catch(() => null);
        return { categoryId: t.categoryId, name: c ? localize(c.name, lang) : t.categoryId, count: t._count._all };
      }),
    );
    const daily = await this.prisma.$queryRaw<{ day: Date; users: bigint; listings: bigint }[]>`
      SELECT d::date AS day,
        (SELECT COUNT(*) FROM "User" u WHERE u."createdAt"::date = d::date) AS users,
        (SELECT COUNT(*) FROM "Listing" l WHERE l."createdAt"::date = d::date) AS listings
      FROM generate_series(${since}::date, now()::date, interval '1 day') d
      ORDER BY day`;
    const toMap = (rows: { _count: { _all: number } }[], key: string) =>
      Object.fromEntries(rows.map((r) => [(r as unknown as Record<string, string>)[key], r._count._all]));
    return {
      periodDays: days,
      users: { byStatus: toMap(usersByStatus, 'status'), new: newUsers, online: this.realtime.server ? (await this.realtime.server.fetchSockets()).length : 0, suspended: usersByStatus.find((u) => u.status === UserStatus.SUSPENDED)?._count._all ?? 0 },
      listings: { byStatus: toMap(listingsByStatus, 'status'), new: newListings, byCountry: toMap(byCountry, 'countryCode'), topCategories: top },
      orders: { byStatus: toMap(ordersByStatus, 'status'), completedVolume: gmv.map((g) => ({ currency: g.currencyCode, total: Number(g._sum.totalAmount ?? 0), count: g._count._all })) },
      todo: { openReports, pendingCouriers, pendingIdentity, pendingPromotions, pendingListings: listingsByStatus.find((l) => l.status === ListingStatus.PENDING_REVIEW)?._count._all ?? 0 },
      daily: daily.map((d) => ({ day: d.day, users: Number(d.users), listings: Number(d.listings) })),
    };
  }
}
