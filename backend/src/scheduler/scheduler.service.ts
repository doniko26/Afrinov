import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ListingStatus, NotificationType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SavedSearchesService } from '../listings/saved-searches.service';
import { OrdersService } from '../orders/orders.service';
import { PromotionsService } from '../promotions/promotions.service';

/**
 * Tâches planifiées. En déploiement multi-instances, n'activer le planificateur
 * que sur une instance (variable SCHEDULER_ENABLED) ou ajouter un verrou distribué.
 */
@Injectable()
export class SchedulerService {
  private readonly logger = new Logger(SchedulerService.name);
  private readonly enabled = (process.env.SCHEDULER_ENABLED ?? 'true') === 'true';

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly savedSearches: SavedSearchesService,
    private readonly orders: OrdersService,
    private readonly promotions: PromotionsService,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async expireListings(): Promise<void> {
    if (!this.enabled) return;
    const expired = await this.prisma.listing.findMany({
      where: { status: ListingStatus.ACTIVE, expiresAt: { lt: new Date() } },
      select: { id: true, sellerId: true, title: true },
      take: 1000,
    });
    if (!expired.length) return;
    await this.prisma.listing.updateMany({ where: { id: { in: expired.map((l) => l.id) } }, data: { status: ListingStatus.EXPIRED } });
    for (const l of expired) {
      await this.notifications.notify({
        userId: l.sellerId,
        type: NotificationType.LISTING,
        key: 'listing.expired',
        params: { listing: l.title },
        data: { listingId: l.id },
      });
    }
    this.logger.log(`${expired.length} annonce(s) expirée(s)`);
  }

  @Cron(CronExpression.EVERY_HOUR)
  async expirePromotions(): Promise<void> {
    if (!this.enabled) return;
    const n = await this.promotions.expire();
    if (n) this.logger.log(`${n} mise(s) en avant expirée(s)`);
  }

  @Cron(CronExpression.EVERY_6_HOURS)
  async autoCompleteOrders(): Promise<void> {
    if (!this.enabled) return;
    const n = await this.orders.autoComplete();
    if (n) this.logger.log(`${n} commande(s) clôturée(s) automatiquement`);
  }

  /** Alertes de recherches sauvegardées : chaque matin (heure GMT, Afrique de l'Ouest). */
  @Cron(CronExpression.EVERY_DAY_AT_8AM, { timeZone: 'Africa/Abidjan' })
  async savedSearchAlerts(): Promise<void> {
    if (!this.enabled) return;
    const n = await this.savedSearches.runAlerts();
    this.logger.log(`${n} alerte(s) de recherche envoyée(s)`);
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async cleanup(): Promise<void> {
    if (!this.enabled) return;
    const old = new Date(Date.now() - 30 * 86_400_000);
    const [sessions, otps] = await Promise.all([
      this.prisma.session.deleteMany({ where: { OR: [{ expiresAt: { lt: new Date() } }, { revokedAt: { lt: old } }] } }),
      this.prisma.otpCode.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 86_400_000) } } }),
    ]);
    this.logger.log(`Nettoyage : ${sessions.count} session(s), ${otps.count} code(s)`);
  }
}
