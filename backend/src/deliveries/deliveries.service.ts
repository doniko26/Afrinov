import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CourierStatus,
  DeliveryMode,
  DeliveryStatus,
  NotificationType,
  OrderStatus,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { GeoService } from '../geo/geo.service';
import { CurrenciesService } from '../currencies/currencies.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { SettingsService } from '../settings/settings.service';
import { SmsService } from '../sms/sms.service';
import { I18nService } from '../i18n/i18n.service';
import { OrdersService } from '../orders/orders.service';
import { BillingService } from '../billing/billing.service';
import { E } from '../common/errors';
import { hashToken, humanReference, randomDigits, safeEqual } from '../common/utils/crypto.util';
import { normalizePhone } from '../common/utils/text.util';
import { toNumber } from '../common/utils/decimal.util';
import { paginate, skipTake } from '../common/dto/pagination.dto';
import type { AuthUser, Lang } from '../common/types';
import { CreateDeliveryDto, ListDeliveriesDto } from './dto/deliveries.dto';

const DELIVERY_INCLUDE = {
  requester: { select: { id: true, displayName: true, avatarUrl: true } },
  courier: { include: { user: { select: { id: true, displayName: true, avatarUrl: true, phone: true } } } },
  pickupCity: { select: { id: true, name: true } },
  dropoffCity: { select: { id: true, name: true } },
  order: { select: { id: true, reference: true, buyerId: true, sellerId: true, status: true } },
  events: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.DeliveryRequestInclude;

type DeliveryRow = Prisma.DeliveryRequestGetPayload<{ include: typeof DELIVERY_INCLUDE }>;

/** Essais de code erronés : notés dans l'historique (masqués à l'affichage), remis à zéro par un nouveau code. */
const BAD_CODE = '__bad_code';
const MAX_CODE_ATTEMPTS = 5;

const ACTIVE: DeliveryStatus[] = [DeliveryStatus.OPEN, DeliveryStatus.REQUESTED, DeliveryStatus.ASSIGNED, DeliveryStatus.PICKED_UP];

/**
 * Mise en relation marchand ↔ livreur externe :
 *  OPEN (toute la zone) | REQUESTED (livreur choisi) → ASSIGNED → PICKED_UP → DELIVERED
 *  Remise sécurisée par code à 6 chiffres connu du seul destinataire.
 */
@Injectable()
export class DeliveriesService {
  private readonly pepper: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly geo: GeoService,
    private readonly currencies: CurrenciesService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
    private readonly settings: SettingsService,
    private readonly sms: SmsService,
    private readonly i18n: I18nService,
    private readonly orders: OrdersService,
    private readonly billing: BillingService,
    config: ConfigService,
  ) {
    this.pepper = config.get<string>('tokenPepper') ?? '';
  }

  async create(requester: AuthUser, dto: CreateDeliveryDto) {
    if (!(await this.settings.bool('delivery.enabled'))) throw E.badRequest('errors.common.forbidden');
    let data: Omit<Prisma.DeliveryRequestUncheckedCreateInput, 'reference' | 'requesterId' | 'currencyCode'> & { currencyCode?: string };
    let buyerId: string | null = null;

    if (dto.orderId) {
      const order = await this.prisma.order.findUnique({
        where: { id: dto.orderId },
        include: { listing: { select: { title: true, cityId: true, neighborhood: true, landmark: true } }, buyer: { select: { displayName: true } }, delivery: true },
      });
      if (!order) throw E.notFound('errors.order.notFound');
      if (order.sellerId !== requester.id) throw E.forbidden();
      if (order.status !== OrderStatus.ACCEPTED) throw E.badRequest('errors.order.invalidTransition');
      // achat protégé pas encore payé : inutile de faire se déplacer un livreur qui ne pourra pas prendre le colis
      await this.orders.assertPickable(order.id);
      if (order.delivery && ACTIVE.includes(order.delivery.status)) throw E.conflict('errors.delivery.alreadyExists');
      if (!order.deliveryCityId || !order.deliveryPhone) throw E.badRequest('errors.common.validation', undefined, ['delivery address']);
      if (order.delivery) await this.prisma.deliveryRequest.update({ where: { id: order.delivery.id }, data: { orderId: null } });
      const seller = await this.prisma.user.findUniqueOrThrow({ where: { id: requester.id }, select: { phone: true } });
      buyerId = order.buyerId;
      data = {
        orderId: order.id,
        pickupCityId: dto.pickupCityId ?? order.listing.cityId,
        pickupAddress: dto.pickupAddress || [order.listing.neighborhood, order.listing.landmark].filter(Boolean).join(' — ') || '-',
        pickupLatitude: dto.pickupLatitude,
        pickupLongitude: dto.pickupLongitude,
        pickupContactPhone: dto.pickupContactPhone ?? seller.phone ?? order.deliveryPhone,
        dropoffCityId: order.deliveryCityId,
        dropoffAddress: dto.dropoffAddress || [order.deliveryNeighborhood, order.deliveryLandmark].filter(Boolean).join(' — ') || '-',
        dropoffLatitude: dto.dropoffLatitude,
        dropoffLongitude: dto.dropoffLongitude,
        dropoffContactName: order.buyer.displayName,
        dropoffContactPhone: order.deliveryPhone,
        packageDescription: dto.packageDescription ?? order.listing.title,
        packageSize: dto.packageSize ?? 'MEDIUM',
        proposedFee: dto.proposedFee ?? toNumber(order.deliveryFee) ?? undefined,
        currencyCode: order.currencyCode,
        scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : undefined,
      };
      if (order.deliveryMode !== DeliveryMode.COURIER) {
        await this.prisma.order.update({ where: { id: order.id }, data: { deliveryMode: DeliveryMode.COURIER } });
      }
    } else {
      const required = ['pickupCityId', 'pickupAddress', 'pickupContactPhone', 'dropoffCityId', 'dropoffAddress', 'dropoffContactName', 'dropoffContactPhone', 'packageDescription'] as const;
      const missing = required.filter((k) => !dto[k]);
      if (missing.length) throw E.badRequest('errors.common.validation', undefined, missing);
      data = {
        pickupCityId: dto.pickupCityId!,
        pickupAddress: dto.pickupAddress!,
        pickupLatitude: dto.pickupLatitude,
        pickupLongitude: dto.pickupLongitude,
        pickupContactPhone: dto.pickupContactPhone!,
        dropoffCityId: dto.dropoffCityId!,
        dropoffAddress: dto.dropoffAddress!,
        dropoffLatitude: dto.dropoffLatitude,
        dropoffLongitude: dto.dropoffLongitude,
        dropoffContactName: dto.dropoffContactName!,
        dropoffContactPhone: dto.dropoffContactPhone!,
        packageDescription: dto.packageDescription!,
        packageSize: dto.packageSize ?? 'MEDIUM',
        proposedFee: dto.proposedFee,
        currencyCode: dto.currencyCode,
        scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : undefined,
      };
    }

    const pickupCity = await this.geo.getCity(data.pickupCityId);
    const dropoffCity = await this.geo.getCity(data.dropoffCityId);
    const country = await this.geo.getCountry(pickupCity.countryCode);
    const currencyCode = (data.currencyCode ?? country.currencyCode).toUpperCase();
    await this.currencies.assertSupported(currencyCode);
    data.pickupContactPhone = normalizePhone(data.pickupContactPhone, country.dialCode);
    data.dropoffContactPhone = normalizePhone(data.dropoffContactPhone, country.dialCode);

    let courierId: string | null = null;
    if (dto.courierId) {
      const courier = await this.prisma.courierProfile.findUnique({ where: { id: dto.courierId } });
      if (!courier || courier.status !== CourierStatus.APPROVED || !courier.isAvailable) throw E.badRequest('errors.courier.notApproved');
      if (courier.userId === requester.id) throw E.badRequest('errors.user.cannotTargetSelf');
      courierId = courier.id;
    }

    const code = randomDigits(6);
    const status = courierId ? DeliveryStatus.REQUESTED : DeliveryStatus.OPEN;
    const delivery = await this.prisma.deliveryRequest.create({
      data: {
        ...data,
        currencyCode,
        reference: humanReference('LIV', 7),
        requesterId: requester.id,
        courierId,
        status,
        confirmationCodeHash: hashToken(code, this.pepper),
        events: { create: { status, actorId: requester.id } },
      },
      include: DELIVERY_INCLUDE,
    });

    // le code part chez le destinataire (notification si acheteur Occa’Z Market + SMS)
    if (buyerId) {
      await this.notifications.notify({
        userId: buyerId,
        type: NotificationType.DELIVERY,
        key: 'delivery.code',
        params: { code, ref: delivery.reference },
        data: { deliveryId: delivery.id },
      });
    }
    await this.sms.send(delivery.dropoffContactPhone, this.i18n.t('notifications.delivery.code.body', await this.smsLang(delivery.dropoffCityId), { code, ref: delivery.reference }));

    const params = { from: pickupCity.name, to: dropoffCity.name, ref: delivery.reference };
    if (courierId) {
      await this.notifyCourier(courierId, 'delivery.requested', params, delivery.id);
    } else {
      await this.broadcastToZone(pickupCity.id, params, delivery.id, requester.id);
    }
    return { ...this.present(delivery, requester.id), confirmationCode: buyerId ? undefined : code };
  }

  async available(courierUser: AuthUser, page: number, limit: number) {
    const courier = await this.approvedCourier(courierUser.id);
    const zoneIds = [courier.baseCityId, ...(await this.prisma.courierZone.findMany({ where: { courierId: courier.id } })).map((z) => z.cityId)];
    const where: Prisma.DeliveryRequestWhereInput = {
      OR: [
        { status: DeliveryStatus.OPEN, pickupCityId: { in: zoneIds }, NOT: { requesterId: courierUser.id } },
        { status: DeliveryStatus.REQUESTED, courierId: courier.id },
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.deliveryRequest.findMany({ where, include: DELIVERY_INCLUDE, orderBy: { createdAt: 'desc' }, ...skipTake({ page, limit }) }),
      this.prisma.deliveryRequest.count({ where }),
    ]);
    return paginate(rows.map((r) => this.present(r, courierUser.id)), total, page, limit);
  }

  async accept(courierUser: AuthUser, id: string, fee?: number) {
    const courier = await this.approvedCourier(courierUser.id);
    const d = await this.get(id);
    if (d.requesterId === courierUser.id) throw E.badRequest('errors.user.cannotTargetSelf');
    const proposed = toNumber(d.proposedFee);
    // le marchand a fixé un prix : le livreur l'accepte ou passe son tour, il ne peut pas l'augmenter seul
    if (fee !== undefined && proposed !== null && fee > proposed) throw E.badRequest('errors.delivery.feeAboveProposed');
    const agreed = fee ?? proposed;
    // mise à jour atomique : un seul livreur peut gagner la course
    const res = await this.prisma.deliveryRequest.updateMany({
      where: {
        id,
        OR: [
          { status: DeliveryStatus.OPEN },
          { status: DeliveryStatus.REQUESTED, courierId: courier.id },
        ],
      },
      data: { status: DeliveryStatus.ASSIGNED, courierId: courier.id, assignedAt: new Date(), agreedFee: agreed ?? undefined },
    });
    if (!res.count) throw E.conflict('errors.delivery.invalidTransition');
    await this.event(id, DeliveryStatus.ASSIGNED, courierUser.id);
    const updated = await this.get(id);
    const name = updated.courier?.user.displayName ?? '';
    await this.notifyParties(updated, 'delivery.assigned', { name, ref: updated.reference });
    return this.present(updated, courierUser.id);
  }

  async decline(courierUser: AuthUser, id: string) {
    const courier = await this.approvedCourier(courierUser.id);
    const res = await this.prisma.deliveryRequest.updateMany({
      where: { id, status: DeliveryStatus.REQUESTED, courierId: courier.id },
      data: { status: DeliveryStatus.OPEN, courierId: null },
    });
    if (!res.count) throw E.badRequest('errors.delivery.invalidTransition');
    await this.event(id, DeliveryStatus.OPEN, courierUser.id, 'declined');
    const d = await this.get(id);
    await this.broadcastToZone(d.pickupCityId, { from: d.pickupCity.name, to: d.dropoffCity.name, ref: d.reference }, d.id, d.requesterId);
    return { status: DeliveryStatus.OPEN };
  }

  async pickup(courierUser: AuthUser, id: string) {
    const d = await this.assigned(courierUser.id, id, DeliveryStatus.ASSIGNED);
    // achat protégé : on ne remet pas le colis tant que l'argent n'est pas sécurisé
    if (d.orderId) await this.orders.assertPickable(d.orderId);
    const res = await this.prisma.deliveryRequest.updateMany({ where: { id, status: DeliveryStatus.ASSIGNED }, data: { status: DeliveryStatus.PICKED_UP, pickedUpAt: new Date() } });
    if (!res.count) throw E.conflict('errors.delivery.invalidTransition');
    await this.event(id, DeliveryStatus.PICKED_UP, courierUser.id);
    if (d.orderId) await this.orders.onCourierPickedUp(d.orderId);
    const updated = await this.get(id);
    await this.notifyParties(updated, 'delivery.pickedUp', { ref: updated.reference });
    return this.present(updated, courierUser.id);
  }

  async deliver(courierUser: AuthUser, id: string, code: string) {
    const d = await this.assigned(courierUser.id, id, DeliveryStatus.PICKED_UP);
    if (d.events.filter((e) => e.note === BAD_CODE).length >= MAX_CODE_ATTEMPTS) throw E.tooMany('errors.delivery.codeLocked');
    if (!d.confirmationCodeHash || !safeEqual(d.confirmationCodeHash, hashToken(code, this.pepper))) {
      await this.event(id, DeliveryStatus.PICKED_UP, courierUser.id, BAD_CODE);
      throw E.badRequest('errors.delivery.invalidCode');
    }
    // commission Occa’Z Market (0 pendant la période de gratuité)
    const platformFee = await this.billing.deliveryCommission(Number(d.agreedFee ?? d.proposedFee ?? 0));
    await this.prisma.$transaction(async (tx) => {
      // une seule validation compte, même si l'application envoie deux fois
      const res = await tx.deliveryRequest.updateMany({ where: { id, status: DeliveryStatus.PICKED_UP }, data: { status: DeliveryStatus.DELIVERED, deliveredAt: new Date(), platformFee: platformFee > 0 ? platformFee : null } });
      if (!res.count) throw E.conflict('errors.delivery.invalidTransition');
      await tx.courierProfile.update({ where: { id: d.courierId! }, data: { completedCount: { increment: 1 } } });
    });
    await this.event(id, DeliveryStatus.DELIVERED, courierUser.id);
    if (d.orderId) await this.orders.onCourierDelivered(d.orderId);
    const updated = await this.get(id);
    await this.notifyParties(updated, 'delivery.delivered', { ref: updated.reference });
    return this.present(updated, courierUser.id);
  }

  async fail(courierUser: AuthUser, id: string, note?: string) {
    const d = await this.get(id);
    const courier = await this.approvedCourier(courierUser.id);
    const failable: DeliveryStatus[] = [DeliveryStatus.ASSIGNED, DeliveryStatus.PICKED_UP];
    if (d.courierId !== courier.id || !failable.includes(d.status)) throw E.badRequest('errors.delivery.invalidTransition');
    await this.prisma.deliveryRequest.update({ where: { id }, data: { status: DeliveryStatus.FAILED, cancelReason: note } });
    await this.event(id, DeliveryStatus.FAILED, courierUser.id, note);
    // sans cela la commande restait « en livraison » pour toujours, sans pouvoir relancer un livreur
    if (d.orderId) await this.orders.onCourierFailed(d.orderId);
    const updated = await this.get(id);
    // le colis est déjà chez le livreur : il doit revenir au vendeur, et chacun doit le savoir
    const key = d.status === DeliveryStatus.PICKED_UP ? 'delivery.failedWithParcel' : 'delivery.failed';
    await this.notifyParties(updated, key, { ref: updated.reference, reason: note?.trim() || '—' });
    return this.present(updated, courierUser.id);
  }

  async cancel(user: AuthUser, id: string, reason?: string) {
    const d = await this.get(id);
    if (d.requesterId !== user.id) throw E.forbidden();
    const cancellable: DeliveryStatus[] = [DeliveryStatus.OPEN, DeliveryStatus.REQUESTED, DeliveryStatus.ASSIGNED];
    if (!cancellable.includes(d.status)) throw E.badRequest('errors.delivery.invalidTransition');
    await this.prisma.deliveryRequest.update({
      where: { id },
      data: { status: DeliveryStatus.CANCELLED, cancelledAt: new Date(), cancelReason: reason },
    });
    await this.event(id, DeliveryStatus.CANCELLED, user.id, reason);
    const updated = await this.get(id);
    await this.notifyParties(updated, 'delivery.cancelled', { ref: updated.reference });
    return this.present(updated, user.id);
  }

  /** Suivi en direct : position du livreur poussée au marchand et à l'acheteur. */
  async location(courierUser: AuthUser, id: string, latitude: number, longitude: number) {
    const d = await this.get(id);
    const courier = await this.approvedCourier(courierUser.id);
    const tracking: DeliveryStatus[] = [DeliveryStatus.ASSIGNED, DeliveryStatus.PICKED_UP];
    if (d.courierId !== courier.id || !tracking.includes(d.status)) throw E.badRequest('errors.delivery.invalidTransition');
    await this.prisma.deliveryRequest.update({ where: { id }, data: { lastLatitude: latitude, lastLongitude: longitude } });
    const watchers = [d.requesterId, ...(d.order ? [d.order.buyerId] : [])];
    this.realtime.emitToUsers(watchers, 'delivery:location', { deliveryId: id, latitude, longitude, at: new Date() });
    return { ok: true };
  }

  /** Nouveau code (perdu par le destinataire) — demandé par le marchand ou l'acheteur. */
  async resendCode(user: AuthUser, id: string) {
    const d = await this.get(id);
    const isBuyer = d.order?.buyerId === user.id;
    if (d.requesterId !== user.id && !isBuyer) throw E.forbidden();
    const resendable: DeliveryStatus[] = [DeliveryStatus.OPEN, DeliveryStatus.REQUESTED, DeliveryStatus.ASSIGNED, DeliveryStatus.PICKED_UP];
    if (!resendable.includes(d.status)) throw E.badRequest('errors.delivery.invalidTransition');
    const code = randomDigits(6);
    await this.prisma.$transaction([
      this.prisma.deliveryRequest.update({ where: { id }, data: { confirmationCodeHash: hashToken(code, this.pepper) } }),
      this.prisma.deliveryEvent.deleteMany({ where: { deliveryId: id, note: BAD_CODE } }),
    ]);
    await this.sms.send(d.dropoffContactPhone, this.i18n.t('notifications.delivery.code.body', await this.smsLang(d.dropoffCityId), { code, ref: d.reference }));
    if (d.order) {
      await this.notifications.notify({ userId: d.order.buyerId, type: NotificationType.DELIVERY, key: 'delivery.code', params: { code, ref: d.reference }, data: { deliveryId: id } });
      return { sent: true };
    }
    return { sent: true, confirmationCode: code };
  }

  async list(user: AuthUser, q: ListDeliveriesDto) {
    const courier = await this.prisma.courierProfile.findUnique({ where: { userId: user.id }, select: { id: true } });
    const where: Prisma.DeliveryRequestWhereInput = {
      ...(q.role === 'courier'
        ? { courierId: courier?.id ?? '__none__' }
        : q.role === 'requester'
          ? { requesterId: user.id }
          : { OR: [{ requesterId: user.id }, ...(courier ? [{ courierId: courier.id }] : []), { order: { buyerId: user.id } }] }),
      ...(q.status ? { status: q.status } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.deliveryRequest.findMany({ where, include: DELIVERY_INCLUDE, orderBy: { createdAt: 'desc' }, ...skipTake(q) }),
      this.prisma.deliveryRequest.count({ where }),
    ]);
    return paginate(rows.map((r) => this.present(r, user.id)), total, q.page, q.limit);
  }

  async one(user: AuthUser, id: string) {
    const d = await this.get(id);
    const isParty = d.requesterId === user.id || d.courier?.userId === user.id || d.order?.buyerId === user.id;
    const isStaff = user.roles.includes('SUPER_ADMIN') || user.permissions.includes('deliveries.view_all');
    if (!isParty && !isStaff) {
      // un livreur de la zone peut consulter une course ouverte avant de l'accepter
      const courier = await this.prisma.courierProfile.findUnique({ where: { userId: user.id } });
      if (!(courier?.status === CourierStatus.APPROVED && d.status === DeliveryStatus.OPEN)) throw E.notFound('errors.delivery.notFound');
    }
    return this.present(d, user.id);
  }

  async adminList(q: ListDeliveriesDto) {
    const where: Prisma.DeliveryRequestWhereInput = q.status ? { status: q.status } : {};
    const [rows, total] = await Promise.all([
      this.prisma.deliveryRequest.findMany({ where, include: DELIVERY_INCLUDE, orderBy: { createdAt: 'desc' }, ...skipTake(q) }),
      this.prisma.deliveryRequest.count({ where }),
    ]);
    return paginate(rows.map((r) => this.present(r)), total, q.page, q.limit);
  }

  // ---------------------------------------------------------------- interne
  private present(d: DeliveryRow, viewerId?: string) {
    const isCourier = viewerId && d.courier?.userId === viewerId;
    const isRequester = viewerId === d.requesterId;
    const assigned = d.status !== DeliveryStatus.OPEN && d.status !== DeliveryStatus.REQUESTED;
    const canSeeContacts = isRequester || (isCourier && assigned);
    return {
      id: d.id,
      reference: d.reference,
      status: d.status,
      order: d.order ? { id: d.order.id, reference: d.order.reference, status: d.order.status } : null,
      requester: d.requester,
      courier: d.courier
        ? {
            id: d.courier.id,
            userId: d.courier.userId,
            displayName: d.courier.user.displayName,
            avatarUrl: d.courier.user.avatarUrl,
            vehicleType: d.courier.vehicleType,
            rating: { average: Math.round(d.courier.ratingAvg * 10) / 10, count: d.courier.ratingCount },
            phone: assigned && (isRequester || d.order?.buyerId === viewerId) ? d.courier.user.phone : undefined,
          }
        : null,
      pickup: {
        city: d.pickupCity,
        address: d.pickupAddress,
        latitude: d.pickupLatitude,
        longitude: d.pickupLongitude,
        contactPhone: canSeeContacts ? d.pickupContactPhone : undefined,
      },
      dropoff: {
        city: d.dropoffCity,
        address: canSeeContacts || d.order?.buyerId === viewerId ? d.dropoffAddress : undefined,
        latitude: canSeeContacts ? d.dropoffLatitude : undefined,
        longitude: canSeeContacts ? d.dropoffLongitude : undefined,
        contactName: canSeeContacts ? d.dropoffContactName : undefined,
        contactPhone: canSeeContacts ? d.dropoffContactPhone : undefined,
      },
      package: { description: d.packageDescription, size: d.packageSize },
      fee: { proposed: toNumber(d.proposedFee), agreed: toNumber(d.agreedFee), currency: d.currencyCode },
      tracking: d.lastLatitude !== null ? { latitude: d.lastLatitude, longitude: d.lastLongitude } : null,
      timeline: d.events.filter((e) => e.note !== BAD_CODE).map((e) => ({ status: e.status, note: e.note, at: e.createdAt })),
      dates: { createdAt: d.createdAt, scheduledAt: d.scheduledAt, assignedAt: d.assignedAt, pickedUpAt: d.pickedUpAt, deliveredAt: d.deliveredAt, cancelledAt: d.cancelledAt },
      cancelReason: d.cancelReason,
    };
  }

  /** Langue du SMS = langue par défaut du pays de destination (pt pour Guinée-Bissau / Cap-Vert…). */
  private async smsLang(cityId: string): Promise<Lang> {
    const city = await this.prisma.city.findUnique({ where: { id: cityId }, select: { country: { select: { defaultLocale: true } } } });
    return (city?.country.defaultLocale ?? 'fr') as Lang;
  }

  private async get(id: string): Promise<DeliveryRow> {
    const d = await this.prisma.deliveryRequest.findFirst({ where: { OR: [{ id }, { reference: id.toUpperCase() }] }, include: DELIVERY_INCLUDE });
    if (!d) throw E.notFound('errors.delivery.notFound');
    return d;
  }

  private async approvedCourier(userId: string) {
    const courier = await this.prisma.courierProfile.findUnique({ where: { userId } });
    if (!courier || courier.status !== CourierStatus.APPROVED) throw E.forbidden('errors.delivery.notCourier');
    return courier;
  }

  private async assigned(userId: string, id: string, expected: DeliveryStatus) {
    const courier = await this.approvedCourier(userId);
    const d = await this.get(id);
    if (d.courierId !== courier.id || d.status !== expected) throw E.badRequest('errors.delivery.invalidTransition');
    return d;
  }

  private async event(deliveryId: string, status: DeliveryStatus, actorId: string, note?: string) {
    await this.prisma.deliveryEvent.create({ data: { deliveryId, status, actorId, note } });
  }

  private async notifyParties(d: DeliveryRow, key: string, params: Record<string, string>) {
    const ids = new Set<string>([d.requesterId]);
    if (d.order) ids.add(d.order.buyerId);
    if (d.courier) ids.add(d.courier.userId);
    const payload = this.present(d);
    this.realtime.emitToUsers([...ids], 'delivery:updated', payload);
    await this.notifications.notifyMany([...ids], { type: NotificationType.DELIVERY, key, params, data: { deliveryId: d.id } });
  }

  private async notifyCourier(courierId: string, key: string, params: Record<string, string>, deliveryId: string) {
    const c = await this.prisma.courierProfile.findUnique({ where: { id: courierId }, select: { userId: true } });
    if (c) await this.notifications.notify({ userId: c.userId, type: NotificationType.DELIVERY, key, params, data: { deliveryId } });
  }

  private async broadcastToZone(cityId: string, params: Record<string, string>, deliveryId: string, excludeUserId: string) {
    const couriers = await this.prisma.courierProfile.findMany({
      where: {
        status: CourierStatus.APPROVED,
        isAvailable: true,
        NOT: { userId: excludeUserId },
        OR: [{ baseCityId: cityId }, { zones: { some: { cityId } } }],
      },
      select: { userId: true },
      take: 50,
      orderBy: { ratingAvg: 'desc' },
    });
    await this.notifications.notifyMany(couriers.map((c) => c.userId), {
      type: NotificationType.DELIVERY,
      key: 'delivery.available',
      params,
      data: { deliveryId },
    });
  }
}
