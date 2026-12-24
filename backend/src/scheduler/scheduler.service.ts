import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ListingStatus, NotificationType } from '@prisma/client';
import { ClusterLockService } from '../prisma/cluster-lock.service';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SavedSearchesService } from '../listings/saved-searches.service';
import { offerSignal } from '../listings/wanted.logic';
import { OrdersService } from '../orders/orders.service';
import { DepositsService } from '../orders/deposits.service';
import { InspectionsService } from '../orders/inspections.service';
import { PromotionsService } from '../promotions/promotions.service';
import { BillingService } from '../billing/billing.service';
import { PaymentsService } from '../payments/payments.service';
import { NudgesService } from '../nudges/nudges.service';
import { StatsService } from '../stats/stats.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { ProRequestsService } from '../pros/pro-requests.service';

/**
 * Tâches planifiées. Plusieurs instances peuvent tourner en même temps : chaque tâche passe par un verrou PostgreSQL (ClusterLockService),
 * une seule instance l'exécute. SCHEDULER_ENABLED=false coupe en plus le planificateur d'une instance donnée.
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
    private readonly billing: BillingService,
    private readonly payments: PaymentsService,
    private readonly nudges: NudgesService,
    private readonly stats: StatsService,
    private readonly analytics: AnalyticsService,
    private readonly proRequests: ProRequestsService,
    private readonly lock: ClusterLockService,
    private readonly deposits: DepositsService,
    private readonly inspections: InspectionsService,
  ) {}

  /** Exécute la tâche seulement si le planificateur est actif ET qu'aucune autre instance ne la fait déjà (verrou PostgreSQL). */
  private async exclusive(name: string, job: () => Promise<void>): Promise<void> {
    if (!this.enabled) return;
    await this.lock.runExclusive(name, job);
  }

  @Cron(CronExpression.EVERY_HOUR)
  async expireListings(): Promise<void> {
    await this.exclusive('expireListings', async () => {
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
    });
  }

  /** Demandes aux artisans : relances, suggestions d'autres artisans, expiration. */
  @Cron(CronExpression.EVERY_30_MINUTES)
  async proRequestsMaintenance(): Promise<void> {
    await this.exclusive('proRequestsMaintenance', async () => {
      await this.proRequests.runMaintenance();
    });
  }

  @Cron(CronExpression.EVERY_HOUR)
  async expireSubscriptions(): Promise<void> {
    await this.exclusive('expireSubscriptions', async () => {
      const n = await this.billing.expire();
      if (n) this.logger.log(`${n} abonnement(s) expiré(s)`);
    });
  }

  @Cron(CronExpression.EVERY_HOUR)
  async expirePromotions(): Promise<void> {
    await this.exclusive('expirePromotions', async () => {
      const n = await this.promotions.expire();
      if (n) this.logger.log(`${n} mise(s) en avant expirée(s)`);
    });
  }

  /** Demandes d'achat sans réponse : rappel au vendeur puis annulation. */
  @Cron(CronExpression.EVERY_30_MINUTES)
  async expirePendingOrders(): Promise<void> {
    await this.exclusive('expirePendingOrders', async () => {
      const n = await this.orders.expirePending();
      if (n) this.logger.log(`${n} demande(s) d'achat sans réponse annulée(s)`);
      const stalled = await this.orders.remindStalled();
      if (stalled) this.logger.log(`${stalled} vente(s) en attente de remise relancée(s)`);
    });
  }

  /** Cautions de location : rappel à la fin, retour automatique au locataire si rien n'est signalé. */
  @Cron(CronExpression.EVERY_30_MINUTES)
  async rentalDeposits(): Promise<void> {
    await this.exclusive('rentalDeposits', async () => {
      const { reminded, released } = await this.deposits.run();
      if (reminded || released) this.logger.log(`Cautions : ${reminded} rappel(s), ${released} à rendre`);
    });
  }

  @Cron(CronExpression.EVERY_6_HOURS)
  async autoCompleteOrders(): Promise<void> {
    await this.exclusive('autoCompleteOrders', async () => {
      const n = await this.orders.autoComplete();
      if (n) this.logger.log(`${n} commande(s) clôturée(s) automatiquement`);
    });
  }

  /** Paiements en ligne dont la notification s'est perdue : on relit leur état chez CinetPay. */
  @Cron(CronExpression.EVERY_10_MINUTES)
  async reconcilePayments(): Promise<void> {
    await this.exclusive('reconcilePayments', async () => {
      const n = await this.payments.reconcile();
      if (n) this.logger.log(`${n} paiement(s) en ligne régularisé(s)`);
    });
  }

  /** Commandes protégées acceptées mais jamais payées : annulées, le stock est remis en vente. */
  @Cron(CronExpression.EVERY_HOUR)
  async cancelUnpaidProtected(): Promise<void> {
    await this.exclusive('cancelUnpaidProtected', async () => {
      const n = await this.orders.cancelUnpaidProtected();
      if (n) this.logger.log(`${n} commande(s) protégée(s) non payée(s) annulée(s)`);
    });
  }

  /** Remise du bien confirmée par code, délai de contestation écoulé : les fonds sont libérés au vendeur. */
  @Cron(CronExpression.EVERY_30_MINUTES)
  async releaseHandedOverOrders(): Promise<void> {
    await this.exclusive('releaseHandedOverOrders', async () => {
      const n = await this.orders.autoReleaseHandover();
      if (n) this.logger.log(`${n} commande(s) à distance libérée(s) après remise`);
    });
  }

  /** Relances aux vendeurs : annonce qui expire, aucun contact, brouillon, fin d'essai, bilan du lundi. */
  @Cron('30 9 * * *', { timeZone: 'Africa/Abidjan' })
  async nudgeSellers(): Promise<void> {
    await this.exclusive('nudgeSellers', async () => {
      const out = await this.nudges.run();
      this.logger.log(`Relances envoyées : ${JSON.stringify(out)}`);
    });
  }

  /** Alertes de recherches sauvegardées : chaque matin (heure GMT, Afrique de l'Ouest). */
  @Cron(CronExpression.EVERY_DAY_AT_8AM, { timeZone: 'Africa/Abidjan' })
  async savedSearchAlerts(): Promise<void> {
    await this.exclusive('savedSearchAlerts', async () => {
      const n = (await this.savedSearches.runAlerts('saved')) + (await this.savedSearches.runAlerts('wanted'));
      this.logger.log(`${n} alerte(s) de recherche envoyée(s)`);
    });
  }

  /** Demandes « je recherche » : prévenir dès qu'une offre correspondante est en ligne. */
  @Cron(CronExpression.EVERY_5_MINUTES)
  async wantedAlerts(): Promise<void> {
    if (!this.enabled || !offerSignal.pending) return;
    offerSignal.pending = false;
    try {
      await this.exclusive('wantedAlerts', async () => {
        const n = await this.savedSearches.runAlerts('wanted');
        if (n) this.logger.log(`${n} alerte(s) de demande envoyée(s)`);
      });
    } catch (e) {
      offerSignal.pending = true; // base indisponible : on retentera
      throw e;
    }
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async cleanup(): Promise<void> {
    await this.exclusive('cleanup', async () => {
      const old = new Date(Date.now() - 30 * 86_400_000);
      const [sessions, otps] = await Promise.all([
        this.prisma.session.deleteMany({ where: { OR: [{ expiresAt: { lt: new Date() } }, { revokedAt: { lt: old } }] } }),
        this.prisma.otpCode.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 86_400_000) } } }),
        this.prisma.phoneVerification.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 86_400_000) } } }),
      ]);
      const [events, nudges, stats] = await Promise.all([this.analytics.purge(), this.nudges.purge(), this.stats.purge()]);
      const inspections = await this.inspections.purge();
      if (inspections) this.logger.log(`${inspections} photo(s) d'état des lieux supprimée(s)`);
      this.logger.log(`Nettoyage : ${sessions.count} session(s), ${otps.count} code(s), ${events.count} événement(s), ${nudges.count} relance(s), ${stats.count} stat(s)`);
    });
  }
}
