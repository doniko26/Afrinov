import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { NotificationType, OrderStatus, Prisma } from '@prisma/client';
import { ClusterLockService } from '../prisma/cluster-lock.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { E } from '../common/errors';
import type { AuthUser } from '../common/types';
import { evaluateGoOffer, goServicesFor, isFresh, normalizeTrackingNumber, parseOutcome, transitionNotice, unwrapTracking, type GoOutcome } from './go-bridge.logic';

/** Une commande peut recevoir un colis Occa'Z GO tant qu'elle est acceptée ou en livraison. */
const LINKABLE: OrderStatus[] = [OrderStatus.ACCEPTED, OrderStatus.IN_DELIVERY];
const FETCH_TIMEOUT_MS = 6_000;

type LinkRow = Prisma.GoParcelLinkGetPayload<object>;

/** Pont Occa'Z Market ↔ Occa'Z GO : suivi d'un colis confié à un conducteur d'Occa'Z GO (fermé par défaut, réglage admin). */
@Injectable()
export class GoBridgeService {
  private readonly logger = new Logger(GoBridgeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    @Optional() private readonly lock?: ClusterLockService,
  ) {}

  private async assertEnabled(): Promise<void> {
    if (!(await this.settings.bool('delivery.goBridge.enabled'))) throw E.badRequest('errors.goBridge.disabled');
  }

  /** Suivi public d'Occa'Z GO : null si le numéro est inconnu, exception si le service est injoignable. */
  async fetchTracking(number: string): Promise<Record<string, unknown> | null> {
    const base = String((await this.settings.get<string>('delivery.goBridge.apiUrl')) ?? '').trim().replace(/\/$/, '');
    if (!/^https?:\/\//i.test(base)) throw E.badRequest('errors.goBridge.notConfigured');
    let res: Response;
    try {
      res = await fetch(`${base}/tracking/public/${encodeURIComponent(number)}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    } catch {
      throw E.badRequest('errors.goBridge.unreachable');
    }
    if (res.status === 404 || res.status === 400) return null;
    if (!res.ok) throw E.badRequest('errors.goBridge.unreachable');
    return unwrapTracking(await res.json().catch(() => null));
  }

  private async order(user: AuthUser, orderId: string) {
    const o = await this.prisma.order.findUnique({ where: { id: orderId }, select: { id: true, reference: true, status: true, buyerId: true, sellerId: true, listing: { select: { title: true } } } });
    const staff = user.permissions.includes('orders.view_all');
    if (!o || (o.buyerId !== user.id && o.sellerId !== user.id && !staff)) throw E.notFound('errors.order.notFound');
    return o;
  }

  private present(l: LinkRow | null, webBase: string) {
    if (!l) return null;
    return {
      trackingNumber: l.trackingNumber,
      status: l.lastStatus,
      outcome: parseOutcome(l.lastOutcome),
      headline: l.lastHeadline,
      pickupCity: l.pickupCity,
      deliveryCity: l.deliveryCity,
      driverFirstName: l.driverFirstName,
      progress: (l.progress ?? []) as unknown,
      checkedAt: l.lastCheckedAt,
      trackingUrl: `${webBase}/suivi/${l.trackingNumber}`,
    };
  }

  private async webBase(): Promise<string> {
    return String((await this.settings.get<string>('delivery.goBridge.webUrl')) ?? 'https://occaz.sarl').replace(/\/$/, '');
  }

  /** Colis rattaché à la commande (rafraîchi si le dernier contrôle date de plus d'une minute). */
  async view(user: AuthUser, orderId: string) {
    const enabled = await this.settings.bool('delivery.goBridge.enabled');
    const order = await this.order(user, orderId);
    let link = await this.prisma.goParcelLink.findUnique({ where: { orderId } });
    if (link && enabled && parseOutcome(link.lastOutcome) === 'ACTIVE' && !isFresh(link.lastCheckedAt)) {
      link = (await this.refresh(link, order).catch(() => null)) ?? link;
    }
    return { enabled, canLink: enabled && LINKABLE.includes(order.status) && !link, canUnlink: Boolean(link) && (link!.linkedById === user.id || order.sellerId === user.id) && parseOutcome(link!.lastOutcome) !== 'DELIVERED', parcel: this.present(link, await this.webBase()) };
  }

  async link(user: AuthUser, orderId: string, rawNumber: string) {
    await this.assertEnabled();
    const order = await this.order(user, orderId); // seule une des deux parties (acheteur ou vendeur) peut rattacher le colis
    if (!LINKABLE.includes(order.status)) throw E.badRequest('errors.goBridge.orderNotLinkable');
    const number = normalizeTrackingNumber(rawNumber);
    if (!number) throw E.badRequest('errors.goBridge.invalidNumber');
    if (await this.prisma.goParcelLink.findUnique({ where: { orderId } })) throw E.conflict('errors.goBridge.alreadyLinked');
    if (await this.prisma.goParcelLink.findUnique({ where: { trackingNumber: number } })) throw E.conflict('errors.goBridge.numberUsed');
    const tracking = await this.fetchTracking(number);
    if (!tracking) throw E.notFound('errors.goBridge.unknownNumber');
    const created = await this.prisma.goParcelLink.create({ data: { orderId, trackingNumber: number, linkedById: user.id, ...this.fields(tracking) } });
    void this.notifications.notify({
      userId: user.id === order.buyerId ? order.sellerId : order.buyerId, // l'autre partie est prévenue
      type: NotificationType.ORDER,
      key: 'goBridge.linked',
      params: { ref: order.reference, listing: order.listing.title, number },
      data: { orderId },
    });
    return this.view(user, orderId).catch(() => ({ enabled: true, canLink: false, canUnlink: true, parcel: this.present(created, '') }));
  }

  async unlink(user: AuthUser, orderId: string) {
    const order = await this.order(user, orderId);
    const link = await this.prisma.goParcelLink.findUnique({ where: { orderId } });
    if (!link) throw E.notFound('errors.goBridge.notLinked');
    if (link.linkedById !== user.id && order.sellerId !== user.id) throw E.forbidden('errors.common.forbidden'); // celui qui l'a rattaché, ou le vendeur
    if (parseOutcome(link.lastOutcome) === 'DELIVERED') throw E.badRequest('errors.goBridge.alreadyDelivered');
    await this.prisma.goParcelLink.delete({ where: { orderId } });
    return { ok: true };
  }

  // ------------------------------------------------------------------------------------------------ proposition de livraison
  /** Ce qu'il faut pour décider si Occa'Z GO peut livrer cette commande, et pour afficher la proposition. */
  private async offerContext(orderId: string) {
    return this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true, reference: true, status: true, kind: true, deliveryMode: true, deliveryPhone: true, buyerId: true, sellerId: true,
        buyerNote: true,
        deliveryCity: { select: { id: true, name: true, countryCode: true } },
        delivery: { select: { status: true } },
        goParcel: { select: { id: true } },
        buyer: { select: { displayName: true, phone: true, city: { select: { id: true, name: true, countryCode: true } } } },
        listing: {
          select: {
            title: true, type: true, countryCode: true, cityId: true, city: { select: { name: true } },
            category: { select: { slug: true, parent: { select: { slug: true, parent: { select: { slug: true } } } } } },
            images: { orderBy: { position: 'asc' }, take: 1, select: { thumbUrl: true } },
          },
        },
      },
    });
  }

  /** Une commande : Occa'Z GO peut-il la livrer ? Réponse prête à afficher (jamais d'erreur : « pas éligible » est une réponse normale). */
  async deliveryOffer(user: AuthUser, orderId: string) {
    const enabled = await this.settings.bool('delivery.goBridge.enabled');
    const o = await this.offerContext(orderId);
    if (!o || (o.buyerId !== user.id && o.sellerId !== user.id)) throw E.notFound('errors.order.notFound');
    const destination = o.deliveryCity ?? o.buyer.city ?? null; // ville de livraison choisie, sinon ville du profil de l'acheteur
    const cat = o.listing.category;
    const offer = evaluateGoOffer({
      enabled,
      viewerIsBuyer: o.buyerId === user.id,
      kind: o.kind,
      listingType: o.listing.type,
      categorySlugs: [cat.slug, cat.parent?.slug, cat.parent?.parent?.slug],
      orderStatus: o.status,
      deliveryMode: o.deliveryMode,
      courierRequestStatus: o.delivery?.status ?? null,
      linked: Boolean(o.goParcel),
      originCityId: o.listing.cityId,
      originCountry: o.listing.countryCode,
      destinationCityId: destination?.id,
      destinationCountry: destination?.countryCode,
    });
    if (!offer.eligible) return { eligible: false as const };
    return {
      eligible: true as const,
      phase: offer.phase,
      services: goServicesFor(offer.tier),
      route: { from: o.listing.city.name, to: destination!.name },
      item: { title: o.listing.title, thumbUrl: o.listing.images[0]?.thumbUrl ?? null, reference: o.reference },
      recipient: { name: o.buyer.displayName, phone: o.deliveryPhone ?? o.buyer.phone ?? null },
      openUrl: await this.webBase(),
    };
  }

  /** Vendeur qui vient d'accepter : l'acheteur reçoit tout de suite la proposition de livraison (une seule fois, jamais bloquant). */
  async suggestAfterAccept(orderId: string): Promise<void> {
    try {
      const o = await this.offerContext(orderId);
      if (!o) return;
      const offer = await this.deliveryOffer({ id: o.buyerId, permissions: [], roles: [] } as unknown as AuthUser, orderId);
      if (!offer.eligible || offer.phase !== 'READY') return;
      await this.notifications.notify({
        userId: o.buyerId,
        type: NotificationType.ORDER,
        key: 'goBridge.suggest',
        params: { ref: o.reference, listing: o.listing.title, from: offer.route.from, to: offer.route.to },
        data: { orderId },
      });
    } catch (e) {
      this.logger.debug(`Proposition GO non envoyée (${orderId}) : ${(e as Error).message}`);
    }
  }

  private fields(t: Record<string, unknown>) {
    const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : null);
    return {
      lastStatus: str(t.status, 40),
      lastOutcome: parseOutcome(t.outcome),
      lastHeadline: str(t.headline, 200),
      pickupCity: str(t.pickupCity, 120),
      deliveryCity: str(t.deliveryCity, 120),
      driverFirstName: str(t.driverFirstName, 80),
      progress: (Array.isArray(t.progress) ? t.progress : []) as Prisma.InputJsonValue,
      lastCheckedAt: new Date(),
    };
  }

  /** Met à jour un colis depuis Occa'Z GO et prévient les deux parties quand l'état change (livré, annulé, incident). */
  async refresh(link: LinkRow, order?: { id: string; reference: string; buyerId: string; sellerId: string; listing: { title: string } }): Promise<LinkRow> {
    const tracking = await this.fetchTracking(link.trackingNumber);
    if (!tracking) return link;
    const updated = await this.prisma.goParcelLink.update({ where: { id: link.id }, data: this.fields(tracking) });
    const notice = transitionNotice(parseOutcome(link.lastOutcome) as GoOutcome, parseOutcome(updated.lastOutcome));
    if (notice === 'delivered') {
      // vente en paiement direct : la commande suit le colis. Jamais pour un achat protégé : un numéro de suivi ne suffit pas à libérer des fonds
      await this.prisma.order.updateMany({
        where: { id: link.orderId, isProtected: false, status: { in: LINKABLE } },
        data: { status: OrderStatus.DELIVERED, deliveredAt: new Date() },
      });
    }
    if (notice) {
      const o = order ?? (await this.prisma.order.findUnique({ where: { id: link.orderId }, select: { id: true, reference: true, buyerId: true, sellerId: true, listing: { select: { title: true } } } }));
      if (o) {
        const params = { ref: o.reference, listing: o.listing.title, number: link.trackingNumber };
        for (const userId of [o.buyerId, o.sellerId]) {
          void this.notifications.notify({ userId, type: NotificationType.ORDER, key: `goBridge.${notice}`, params, data: { orderId: o.id } });
        }
      }
    }
    return updated;
  }

  /** Toutes les 10 minutes : colis en cours non contrôlés depuis 15 min (liés depuis moins de 45 jours). Un échec n'arrête jamais les autres. */
  @Cron(CronExpression.EVERY_10_MINUTES)
  async housekeeping(): Promise<void> {
    if ((process.env.SCHEDULER_ENABLED ?? 'true') !== 'true') return;
    // une seule instance à la fois (verrou PostgreSQL) ; sans verrou injecté (tests), on exécute directement
    if (this.lock) await this.lock.runExclusive('goBridge.housekeeping', () => this.runHousekeeping());
    else await this.runHousekeeping();
  }

  private async runHousekeeping(): Promise<void> {
    try {
      if (!(await this.settings.bool('delivery.goBridge.enabled'))) return;
      const links = await this.prisma.goParcelLink.findMany({
        where: { lastOutcome: 'ACTIVE', createdAt: { gt: new Date(Date.now() - 45 * 86_400_000) }, OR: [{ lastCheckedAt: null }, { lastCheckedAt: { lt: new Date(Date.now() - 15 * 60_000) } }] },
        orderBy: { lastCheckedAt: { sort: 'asc', nulls: 'first' } },
        take: 40,
      });
      for (const l of links) await this.refresh(l).catch((e: Error) => this.logger.debug(`Suivi GO ${l.trackingNumber} : ${e.message}`));
    } catch (e) {
      this.logger.warn(`Pont Occa'Z GO : ${(e as Error).message}`);
    }
  }
}
