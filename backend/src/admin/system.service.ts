import { Injectable } from '@nestjs/common';
import { ListingStatus, ReportStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { systemAlerts, type SystemSnapshot } from './system.logic';

/** Supervision : état du serveur, de la base, files d'attente de modération et erreurs récentes. */
@Injectable()
export class SystemService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async status() {
    const t0 = Date.now();
    let dbUp = true;
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      dbUp = false;
    }
    const dbLatencyMs = Date.now() - t0;
    const mem = process.memoryUsage();
    const mb = (n: number) => Math.round(n / 1_048_576);
    const since = new Date(Date.now() - 86_400_000);

    const zero = { listingsPending: 0, reportsOpen: 0, identityPending: 0, couriersPending: 0, flaggedListings: 0, rentalsPending: 0, serverErrors24h: 0, appErrors24h: 0, newUsers24h: 0, newListings24h: 0, orders24h: 0 };
    let counts = zero;
    if (dbUp) {
      try {
        const [listingsPending, reportsOpen, identityPending, couriersPending, flaggedListings, rentalsPending, serverErrors24h, appErrors24h, newUsers24h, newListings24h, orders24h] = await Promise.all([
          this.prisma.listing.count({ where: { status: ListingStatus.PENDING_REVIEW, deletedAt: null } }),
          this.prisma.report.count({ where: { status: { in: [ReportStatus.OPEN, ReportStatus.IN_REVIEW] } } }),
          this.prisma.identityDocument.count({ where: { status: 'PENDING' } }),
          this.prisma.courierProfile.count({ where: { status: 'PENDING' } }),
          this.prisma.listing.count({ where: { isFlagged: true, status: { in: [ListingStatus.ACTIVE, ListingStatus.PENDING_REVIEW] }, deletedAt: null } }),
          this.prisma.rentalBooking.count({ where: { status: 'PENDING' } }),
          this.prisma.analyticsEvent.count({ where: { name: 'server_error', createdAt: { gte: since } } }),
          this.prisma.analyticsEvent.count({ where: { name: { in: ['app_error', 'publish_error'] }, createdAt: { gte: since } } }),
          this.prisma.user.count({ where: { createdAt: { gte: since } } }),
          this.prisma.listing.count({ where: { createdAt: { gte: since }, deletedAt: null } }),
          this.prisma.order.count({ where: { createdAt: { gte: since } } }),
        ]);
        counts = { listingsPending, reportsOpen, identityPending, couriersPending, flaggedListings, rentalsPending, serverErrors24h, appErrors24h, newUsers24h, newListings24h, orders24h };
      } catch {
        dbUp = false;
      }
    }

    const schedulerEnabled = (process.env.SCHEDULER_ENABLED ?? 'true') === 'true';
    const snapshot: SystemSnapshot = { dbUp, dbLatencyMs, rssMb: mb(mem.rss), serverErrors24h: counts.serverErrors24h, schedulerEnabled, listingsPending: counts.listingsPending, reportsOpen: counts.reportsOpen, identityPending: counts.identityPending };
    const alerts = systemAlerts(snapshot);
    return {
      status: alerts.includes('db_down') ? 'down' : alerts.length ? 'warning' : 'ok',
      time: new Date().toISOString(),
      uptimeSec: Math.round(process.uptime()),
      node: process.version,
      env: process.env.NODE_ENV ?? 'development',
      database: { up: dbUp, latencyMs: dbLatencyMs },
      memory: { rssMb: mb(mem.rss), heapUsedMb: mb(mem.heapUsed), heapTotalMb: mb(mem.heapTotal) },
      scheduler: { enabled: schedulerEnabled },
      storage: { driver: this.storage.storageDriver },
      queues: { listingsPending: counts.listingsPending, reportsOpen: counts.reportsOpen, identityPending: counts.identityPending, couriersPending: counts.couriersPending, flaggedListings: counts.flaggedListings, rentalsPending: counts.rentalsPending },
      activity24h: { serverErrors: counts.serverErrors24h, appErrors: counts.appErrors24h, newUsers: counts.newUsers24h, newListings: counts.newListings24h, orders: counts.orders24h },
      alerts,
    };
  }
}
