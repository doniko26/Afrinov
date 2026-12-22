import { Injectable, Logger } from '@nestjs/common';
import { ListingStatus, NotificationType, Prisma, SubscriptionStatus, UserStatus, VerificationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { draftIssues, draftNudgeKey } from '../listings/draft-issues';

/** Numéro de semaine ISO (« 2026-W49 ») : clé de dédoublonnage du bilan hebdomadaire. */
export function isoWeek(d: Date): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/**
 * Relances automatiques : au bon moment, un message utile (et jamais deux fois le même) qui ramène le vendeur
 * dans l'application — et l'amène vers une mise en avant quand son annonce ne produit rien.
 */
@Injectable()
export class NudgesService {
  private readonly logger = new Logger(NudgesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Réserve la relance (clé unique) : false si elle a déjà été envoyée. */
  private async claim(userId: string, kind: string, key: string): Promise<boolean> {
    try {
      await this.prisma.nudgeLog.create({ data: { userId, kind, key } });
      return true;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return false;
      throw e;
    }
  }

  async run(): Promise<Record<string, number>> {
    if (!(await this.settings.bool('nudges.enabled'))) return {};
    const out: Record<string, number> = {};
    for (const [name, fn] of [
      ['expiring', () => this.expiring()],
      ['noContact', () => this.noContact()],
      ['staleDraft', () => this.staleDraft()],
      ['trialEnding', () => this.trialEnding()],
      ['weekly', () => this.weeklyDigest()],
      ['identity', () => this.identityReminder()],
    ] as const) {
      try {
        out[name] = await fn();
      } catch (e) {
        this.logger.warn(`Relance « ${name} » en échec : ${(e as Error).message}`);
      }
    }
    return out;
  }

  /** Annonce qui expire dans moins de 2 jours. */
  private async expiring(): Promise<number> {
    const rows = await this.prisma.listing.findMany({
      where: { status: ListingStatus.ACTIVE, deletedAt: null, expiresAt: { gt: new Date(), lt: new Date(Date.now() + 2 * 86_400_000) } },
      select: { id: true, sellerId: true, title: true },
      take: 500,
    });
    let n = 0;
    for (const l of rows) {
      if (!(await this.claim(l.sellerId, 'expiring', l.id))) continue;
      await this.notifications.notify({ userId: l.sellerId, type: NotificationType.LISTING, key: 'nudge.expiring', params: { listing: l.title }, data: { listingId: l.id } });
      n++;
    }
    return n;
  }

  /** Annonce en ligne depuis 7 jours sans aucun contact : on propose de la mettre en avant. */
  private async noContact(): Promise<number> {
    const rows = await this.prisma.listing.findMany({
      where: {
        status: ListingStatus.ACTIVE,
        deletedAt: null,
        contactCount: 0,
        publishedAt: { lt: new Date(Date.now() - 7 * 86_400_000), gt: new Date(Date.now() - 30 * 86_400_000) },
        featuredUntil: null,
      },
      select: { id: true, sellerId: true, title: true, viewCount: true },
      take: 500,
    });
    let n = 0;
    for (const l of rows) {
      if (!(await this.claim(l.sellerId, 'noContact', l.id))) continue;
      await this.notifications.notify({ userId: l.sellerId, type: NotificationType.LISTING, key: 'nudge.noContact', params: { listing: l.title, views: l.viewCount }, data: { listingId: l.id } });
      n++;
    }
    return n;
  }

  /** Brouillon abandonné depuis 2 jours. */
  private async staleDraft(): Promise<number> {
    const rows = await this.prisma.listing.findMany({
      where: { status: ListingStatus.DRAFT, deletedAt: null, updatedAt: { lt: new Date(Date.now() - 2 * 86_400_000), gt: new Date(Date.now() - 14 * 86_400_000) } },
      select: {
        id: true, sellerId: true, title: true, type: true, priceAmount: true, priceUnit: true,
        category: { select: { minImages: true, priceRequired: true } },
        _count: { select: { images: true } },
      },
      take: 500,
    });
    let n = 0;
    for (const l of rows) {
      if (!(await this.claim(l.sellerId, 'staleDraft', l.id))) continue;
      // on dit au vendeur ce qui manque (photo, prix…) plutôt qu'un message générique
      const issues = draftIssues({
        type: l.type,
        imagesCount: l._count.images,
        minImages: l.category.minImages,
        priceRequired: l.category.priceRequired,
        priceAmount: l.priceAmount === null ? null : Number(l.priceAmount),
        priceUnit: l.priceUnit,
      });
      const { key, params } = draftNudgeKey(issues);
      await this.notifications.notify({ userId: l.sellerId, type: NotificationType.LISTING, key, params: { listing: l.title || '—', ...params }, data: { listingId: l.id } });
      n++;
    }
    return n;
  }

  /** L'essai Pro se termine dans 2 jours : moment idéal pour proposer l'abonnement. */
  private async trialEnding(): Promise<number> {
    const rows = await this.prisma.subscription.findMany({
      where: { status: SubscriptionStatus.ACTIVE, paymentReference: 'ESSAI', endsAt: { gt: new Date(), lt: new Date(Date.now() + 2 * 86_400_000) } },
      select: { id: true, userId: true },
      take: 500,
    });
    let n = 0;
    for (const s of rows) {
      if (!(await this.claim(s.userId, 'trialEnding', s.id))) continue;
      await this.notifications.notify({ userId: s.userId, type: NotificationType.ACCOUNT, key: 'nudge.trialEnding', params: {}, data: { screen: 'plans' } });
      n++;
    }
    return n;
  }

  /** Bilan du lundi : vues et contacts des 7 derniers jours. */
  private async weeklyDigest(): Promise<number> {
    const now = new Date();
    if (now.getUTCDay() !== 1) return 0;
    const week = isoWeek(now);
    const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 7));
    const rows = await this.prisma.$queryRaw<{ sellerId: string; views: bigint; contacts: bigint }[]>(Prisma.sql`
      SELECT l."sellerId", SUM(s."views") AS views, SUM(s."contacts") AS contacts
      FROM "ListingDailyStat" s JOIN "Listing" l ON l."id" = s."listingId"
      WHERE s."day" >= ${from} AND l."deletedAt" IS NULL
      GROUP BY l."sellerId" HAVING SUM(s."views") > 0 LIMIT 2000`);
    let n = 0;
    for (const r of rows) {
      if (!(await this.claim(r.sellerId, 'weekly', week))) continue;
      await this.notifications.notify({ userId: r.sellerId, type: NotificationType.ACCOUNT, key: 'nudge.weekly', params: { views: Number(r.views), contacts: Number(r.contacts) }, data: { screen: 'stats' } });
      n++;
    }
    return n;
  }

  /**
   * Vendeur qui publie sans pièce d'identité vérifiée : rappel régulier (tous les N jours, réglage
   * `nudges.identityReminderDays`) pour envoyer ses documents — un vendeur vérifié rassure les acheteurs.
   * Les comptes dont le dossier est déjà « en cours » ne sont pas relancés ; un dossier refusé l'est (avec un autre message).
   */
  private async identityReminder(): Promise<number> {
    const days = await this.settings.number('nudges.identityReminderDays');
    if (!(days > 0)) return 0;
    const period = `p${Math.floor(Date.now() / (days * 86_400_000))}`;
    const rows = await this.prisma.user.findMany({
      where: {
        status: UserStatus.ACTIVE,
        identityStatus: { in: [VerificationStatus.NONE, VerificationStatus.REJECTED] },
        roles: { none: {} }, // le personnel n'a pas à se faire vérifier
        listings: { some: { deletedAt: null, status: { in: [ListingStatus.ACTIVE, ListingStatus.PENDING_REVIEW] } } },
      },
      select: { id: true, identityStatus: true, _count: { select: { listings: { where: { deletedAt: null, status: ListingStatus.ACTIVE } } } } },
      take: 1000,
    });
    let n = 0;
    for (const u of rows) {
      if (!(await this.claim(u.id, 'identity', period))) continue;
      await this.notifications.notify({
        userId: u.id,
        type: NotificationType.ACCOUNT,
        key: u.identityStatus === VerificationStatus.REJECTED ? 'nudge.identityRejected' : 'nudge.identity',
        params: { n: u._count.listings },
        data: { screen: 'verification' },
      });
      n++;
    }
    return n;
  }

  purge(): Promise<{ count: number }> {
    return this.prisma.nudgeLog.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 120 * 86_400_000) } } });
  }
}

