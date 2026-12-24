import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import {
  DeliveryMode,
  DeliveryStatus,
  EscrowStatus,
  ListingStatus,
  ListingType,
  MessageType,
  NotificationType,
  OfferStatus,
  Order,
  OrderKind,
  OrderStatus,
  PaymentMethod,
  PaymentPurpose,
  PayinStatus,
  PaymentStatus,
  Prisma,
  DepositStatus,
} from '@prisma/client';
import { GoBridgeService } from '../go-bridge/go-bridge.service';
import { PacksService } from '../packs/packs.service';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { AuditService } from '../audit/audit.service';
import { GeoService } from '../geo/geo.service';
import { PaymentsService } from '../payments/payments.service';
import { DiasporaService } from '../packs/diaspora.service';
import { HANDOVER_MAX_ATTEMPTS, feeBaseOf, totalAtAccept, type OrderKindName } from '../packs/pack.logic';
import { isFree } from '../billing/free.util';
import { E } from '../common/errors';
import { humanReference } from '../common/utils/crypto.util';
import { normalizePhone } from '../common/utils/text.util';
import { toNumber } from '../common/utils/decimal.util';
import { paginate, skipTake } from '../common/dto/pagination.dto';
import { NO_ANSWER, OPEN_STATUSES, canConfirmReception, parcelMoving, refundOwed } from './order.logic';
import { cancelDelivery } from './delivery-cancel';
import { UNSETTLED, STAFF_ACTION, depositDueAt, frDay, platformHoldsDeposit, rentalEndsAt, sellerShare } from './deposit.logic';
import { rejectPendingOrders } from './pending-orders';
import type { AuthUser } from '../common/types';
import { AcceptOrderDto, AdminEscrowDto, AdminOrdersDto, CreateOrderDto, ListOrdersDto, PayOrderDto, PaymentUpdateDto } from './dto/orders.dto';

const ORDER_INCLUDE = {
  listing: {
    select: {
      id: true, reference: true, title: true, status: true, cityId: true, countryCode: true, priceUnit: true,
      images: { orderBy: { position: 'asc' }, take: 1, select: { thumbUrl: true } },
    },
  },
  buyer: { select: { id: true, displayName: true, avatarUrl: true, ratingAvg: true, ratingCount: true } },
  seller: { select: { id: true, displayName: true, avatarUrl: true, ratingAvg: true, ratingCount: true } },
  deliveryCity: { select: { id: true, name: true } },
  delivery: { select: { id: true, reference: true, status: true, courierId: true } },
  goParcel: { select: { lastOutcome: true } },
  reviews: { select: { authorId: true } },
} satisfies Prisma.OrderInclude;

type OrderRow = Prisma.OrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

/** Changements d'état autorisés depuis l'administration (le web propose la même liste). */
const ADMIN_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ['CANCELLED', 'REJECTED'],
  ACCEPTED: ['IN_DELIVERY', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'DISPUTED'],
  IN_DELIVERY: ['DELIVERED', 'COMPLETED', 'CANCELLED', 'DISPUTED'],
  DELIVERED: ['COMPLETED', 'CANCELLED', 'DISPUTED'],
  DISPUTED: ['DELIVERED', 'COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
  REJECTED: [],
};

@Injectable()
export class OrdersService implements OnModuleInit {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
    private readonly audit: AuditService,
    private readonly geo: GeoService,
    private readonly payments: PaymentsService,
    private readonly diaspora: DiasporaService,
    private readonly packs: PacksService,
    @Optional() private readonly goBridge?: GoBridgeService,
  ) {}

  onModuleInit(): void {
    // paiement en ligne confirmé → l'argent est gardé par Occa’Z Market (séquestre)
    this.payments.registerHandler(PaymentPurpose.ORDER, async (p) => {
      await this.onEscrowPaid(p.targetId, p.id);
    });
  }

  async create(buyer: AuthUser, dto: CreateOrderDto) {
    if (!(await this.settings.bool('orders.enabled'))) throw E.badRequest('errors.order.notPurchasable');
    const listing = await this.prisma.listing.findFirst({ where: { id: dto.listingId, deletedAt: null } });
    if (!listing || listing.status !== ListingStatus.ACTIVE) throw E.badRequest('errors.listing.notActive');
    const kind: OrderKind = dto.kind ?? OrderKind.PURCHASE;
    if (listing.priceAmount === null) throw E.badRequest('errors.order.notPurchasable');
    this.diaspora.assertKindMatches(kind, listing.type);
    if (listing.sellerId === buyer.id) throw E.badRequest('errors.listing.ownListing');
    await this.packs.assertSameCountry(buyer.id, listing.countryCode);
    const rentLike = listing.type === ListingType.RENT;
    const quantity = rentLike ? 1 : dto.quantity ?? 1;
    const periods = rentLike ? dto.periods ?? 1 : 1;
    if (quantity > listing.quantity) throw E.badRequest('errors.order.outOfStock');
    // un second appui (ou un retour sur l'annonce) ne doit pas créer une deuxième commande
    const already = await this.prisma.order.findFirst({ where: { listingId: listing.id, buyerId: buyer.id, status: { in: OPEN_STATUSES } }, select: { reference: true } });
    if (already) throw E.conflict('errors.order.alreadyOpen', { ref: already.reference });

    // paiement depuis l'étranger (diaspora) : toujours protégé, soumis aux règles des deux pays
    const remote = await this.diaspora.resolveRemote(buyer.id, listing, dto.payerCountryCode);
    const isProtected = Boolean(dto.protected) || remote.isDiaspora;
    if (isProtected && !remote.isDiaspora) {
      if (!(await this.settings.bool('escrow.enabled')) || !(await this.payments.available())) throw E.badRequest('errors.escrow.unavailable');
    }
    const requestedMethod = dto.paymentMethod ?? (remote.isDiaspora ? PaymentMethod.CARD : PaymentMethod.CASH_ON_DELIVERY);
    const paymentMethod = remote.isDiaspora ? PaymentMethod.CARD : isProtected ? PaymentMethod.MOBILE_MONEY : requestedMethod;
    const methods = (await this.settings.get<string[]>('payments.methods')) ?? [];
    if (!isProtected && methods.length && !methods.includes(requestedMethod)) throw E.badRequest('errors.common.validation', undefined, ['paymentMethod']);

    let onSitePhone: string | undefined;
    if (dto.onSitePhone) {
      const dest = await this.geo.getCountry(listing.countryCode);
      onSitePhone = normalizePhone(dto.onSitePhone, dest.dialCode);
    }

    let deliveryPhone: string | undefined;
    if (dto.deliveryMode !== DeliveryMode.PICKUP) {
      if (!dto.deliveryCityId || !dto.deliveryPhone) throw E.badRequest('errors.common.validation', undefined, ['deliveryCityId', 'deliveryPhone']);
      const city = await this.geo.getCity(dto.deliveryCityId);
      const country = await this.geo.getCountry(city.countryCode);
      deliveryPhone = normalizePhone(dto.deliveryPhone, country.dialCode);
    }

    const block = await this.prisma.userBlock.findFirst({
      where: { OR: [{ blockerId: buyer.id, blockedId: listing.sellerId }, { blockerId: listing.sellerId, blockedId: buyer.id }] },
    });
    if (block) throw E.forbidden('errors.message.blocked');

    let unitPrice = new Prisma.Decimal(listing.priceAmount);
    if (dto.offerMessageId) {
      const offer = await this.prisma.message.findUnique({ where: { id: dto.offerMessageId }, include: { conversation: true } });
      const valid =
        offer &&
        offer.type === MessageType.OFFER &&
        offer.offerStatus === OfferStatus.ACCEPTED &&
        offer.senderId === buyer.id &&
        offer.conversation.listingId === listing.id &&
        offer.offerAmount !== null &&
        offer.offerCurrency === listing.currencyCode;
      if (!valid) throw E.badRequest('errors.order.offerInvalid');
      // le prix négocié vaut pour une commande : pas de seconde commande tant que la première est en cours ou terminée
      const used = await this.prisma.order.count({ where: { offerMessageId: dto.offerMessageId, status: { notIn: [OrderStatus.CANCELLED, OrderStatus.REJECTED] } } });
      if (used) throw E.badRequest('errors.order.offerInvalid');
      unitPrice = new Prisma.Decimal(offer!.offerAmount!);
    }

    const order = await this.prisma.order.create({
      data: {
        reference: humanReference('CMD', 7),
        listingId: listing.id,
        buyerId: buyer.id,
        sellerId: listing.sellerId,
        offerMessageId: dto.offerMessageId,
        quantity,
        unitPrice,
        kind,
        periods,
        totalAmount: new Prisma.Decimal(await this.diaspora.itemsTotal(kind as OrderKindName, listing, toNumber(unitPrice)!, quantity, periods)),
        currencyCode: listing.currencyCode,
        paymentMethod,
        isProtected,
        isDiaspora: remote.isDiaspora,
        payerCountryCode: remote.payerCountryCode,
        onSiteName: dto.onSiteName?.trim() || null,
        onSitePhone: onSitePhone ?? null,
        onSiteRelation: dto.onSiteRelation?.trim() || null,
        deliveryMode: dto.deliveryMode,
        deliveryCityId: dto.deliveryMode === DeliveryMode.PICKUP ? null : dto.deliveryCityId,
        deliveryNeighborhood: dto.deliveryNeighborhood,
        deliveryLandmark: dto.deliveryLandmark,
        deliveryPhone,
        buyerNote: dto.buyerNote,
      },
      include: ORDER_INCLUDE,
    });
    await this.emit(order, 'order.new', order.sellerId);
    // l'acheteur garde aussi une trace de sa demande dans ses notifications
    await this.notifications.notify({ userId: order.buyerId, type: NotificationType.ORDER, key: 'order.placed', params: { ref: order.reference, listing: order.listing.title }, data: { orderId: order.id } });
    return this.present(order, buyer.id);
  }

  async accept(seller: AuthUser, id: string, dto: AcceptOrderDto) {
    const order = await this.get(id);
    if (order.sellerId !== seller.id) throw E.forbidden();
    if (order.status !== OrderStatus.PENDING) throw E.badRequest('errors.order.invalidTransition');
    const fee = new Prisma.Decimal(dto.deliveryFee ?? 0);
    const deposit = order.kind === OrderKind.RENTAL ? dto.securityDeposit ?? 0 : 0;
    const shape = {
      kind: order.kind as OrderKindName,
      unitPrice: toNumber(order.unitPrice)!,
      quantity: order.quantity,
      periods: order.periods,
      totalAmount: toNumber(order.totalAmount)!,
      deliveryFee: toNumber(order.deliveryFee)!,
      securityDeposit: toNumber(order.securityDeposit)!,
    };
    const platformFee = order.isProtected ? new Prisma.Decimal(await this.escrowFee(feeBaseOf(shape))) : new Prisma.Decimal(0);
    // paiement depuis l'étranger : le vendeur doit pouvoir être payé (compte Orange Money, Wave, banque…)
    const payoutAccountId = order.isDiaspora ? await this.diaspora.resolvePayoutAccount(seller.id, dto.payoutAccountId) : undefined;

    const updated = await this.prisma.$transaction(async (tx) => {
      // mises à jour conditionnelles : deux acceptations simultanées ne peuvent ni survendre ni compter deux fois
      await this.claim(tx, id, [OrderStatus.PENDING], { status: OrderStatus.ACCEPTED });
      const taken = await tx.listing.updateMany({
        where: { id: order.listingId, status: ListingStatus.ACTIVE, quantity: { gte: order.quantity } },
        data: { quantity: { decrement: order.quantity } },
      });
      if (!taken.count) throw E.badRequest('errors.order.outOfStock');
      await tx.listing.updateMany({ where: { id: order.listingId, quantity: 0 }, data: { status: ListingStatus.SOLD, soldAt: new Date() } });
      return tx.order.update({
        where: { id },
        data: {
          status: OrderStatus.ACCEPTED,
          acceptedAt: new Date(),
          deliveryFee: fee,
          totalAmount: new Prisma.Decimal(totalAtAccept(shape, dto.deliveryFee ?? 0, deposit)),
          securityDeposit: new Prisma.Decimal(deposit),
          platformFee,
          payoutAccountId,
          sellerNote: dto.sellerNote,
        },
        include: ORDER_INCLUDE,
      });
    });
    await this.emit(updated, 'order.accepted', updated.buyerId);
    // stock épuisé ou insuffisant : les autres demandes sont refusées et leurs auteurs prévenus
    const left = await this.prisma.listing.findUnique({ where: { id: order.listingId }, select: { quantity: true } });
    if (left) await rejectPendingOrders(this.pendingDeps(), order.listingId, left.quantity);
    this.realtime.listingChanged(order.listingId);
    void this.goBridge?.suggestAfterAccept(updated.id); // l'acheteur reçoit la proposition de livraison Occa'Z GO si elle a un sens
    return this.present(updated, seller.id);
  }

  async reject(seller: AuthUser, id: string, reason?: string) {
    const order = await this.get(id);
    if (order.sellerId !== seller.id) throw E.forbidden();
    if (order.status !== OrderStatus.PENDING) throw E.badRequest('errors.order.invalidTransition');
    await this.claim(this.prisma, id, [OrderStatus.PENDING], { status: OrderStatus.REJECTED, cancelReason: reason, cancelledAt: new Date() });
    const updated = await this.get(id);
    await this.emit(updated, 'order.rejected', updated.buyerId);
    return this.present(updated, seller.id);
  }

  async cancel(user: AuthUser, id: string, reason?: string) {
    const order = await this.get(id);
    const isBuyer = order.buyerId === user.id;
    const isSeller = order.sellerId === user.id;
    if (!isBuyer && !isSeller) throw E.forbidden();
    // litige : seul le vendeur peut l'annuler (il a récupéré l'article, ou renonce à la vente)
    const allowed: OrderStatus[] = isBuyer ? [OrderStatus.PENDING, OrderStatus.ACCEPTED] : [OrderStatus.ACCEPTED, OrderStatus.DISPUTED];
    if (!allowed.includes(order.status)) throw E.badRequest('errors.order.invalidTransition');
    // colis déjà confié à un conducteur : on ne fait pas disparaître la commande pendant le trajet
    if (order.status === OrderStatus.ACCEPTED && parcelMoving(order.goParcel)) throw E.badRequest('errors.order.parcelInTransit');
    const fromDispute = order.status === OrderStatus.DISPUTED;

    const updated = await this.prisma.$transaction(async (tx) => {
      await this.claim(tx, id, [order.status], { status: OrderStatus.CANCELLED });
      if (order.status !== OrderStatus.PENDING) await this.restoreStock(tx, order);
      return tx.order.update({
        where: { id },
        data: { status: OrderStatus.CANCELLED, cancelReason: reason ?? (fromDispute ? order.cancelReason : null), cancelledAt: new Date() },
        include: ORDER_INCLUDE,
      });
    });
    await cancelDelivery(this.pendingDeps(), id, fromDispute, reason);
    await this.emit(updated, 'order.cancelled', isBuyer ? updated.sellerId : updated.buyerId);
    await this.followUpMoney(updated);
    if (order.status !== OrderStatus.PENDING) this.realtime.listingChanged(order.listingId);
    return this.present(updated, user.id);
  }

  /** Annulation d'une commande déjà réglée : chacun est prévenu de ce qu'il advient de l'argent. */
  private async followUpMoney(o: OrderRow): Promise<void> {
    const params = { ref: o.reference, listing: o.listing.title, amount: toNumber(o.totalAmount) ?? 0, currency: o.currencyCode };
    const tell = (userId: string, key: string) => this.notifications.notify({ userId, type: NotificationType.ORDER, key, params, data: { orderId: o.id } });
    if (o.isProtected && o.escrowStatus === EscrowStatus.HELD) {
      await tell(o.buyerId, 'order.refundPending');
    } else if (refundOwed(o)) {
      await tell(o.sellerId, 'order.refundDue');
      await tell(o.buyerId, 'order.refundExpected');
    }
  }

  /** Le vendeur (ou son livreur) a pris la route. */
  async ship(seller: AuthUser, id: string) {
    const order = await this.get(id);
    if (order.sellerId !== seller.id) throw E.forbidden();
    if (order.status !== OrderStatus.ACCEPTED || order.deliveryMode === DeliveryMode.PICKUP) throw E.badRequest('errors.order.invalidTransition');
    this.assertNoCourier(order);
    this.assertFundsHeld(order);
    return this.transition(order, OrderStatus.IN_DELIVERY, 'order.inDelivery', order.buyerId, seller.id);
  }

  async markDelivered(seller: AuthUser, id: string) {
    const order = await this.get(id);
    if (order.sellerId !== seller.id) throw E.forbidden();
    // retrait chez le vendeur : il peut lui aussi signaler la remise, sinon la commande restait « acceptée » sans fin
    // (pas pour un achat protégé : c'est la confirmation de l'acheteur, ou son code, qui libère les fonds)
    const handedOver = order.status === OrderStatus.ACCEPTED && order.deliveryMode === DeliveryMode.PICKUP && !order.isProtected;
    if (order.status !== OrderStatus.IN_DELIVERY && !handedOver) throw E.badRequest('errors.order.invalidTransition');
    this.assertNoCourier(order);
    return this.transition(order, OrderStatus.DELIVERED, 'order.delivered', order.buyerId, seller.id, { deliveredAt: new Date() });
  }

  /** L'acheteur confirme la réception → commande terminée (et ouverture des avis). */
  async confirm(buyer: AuthUser, id: string) {
    const order = await this.get(id);
    if (order.buyerId !== buyer.id) throw E.forbidden();
    if (!canConfirmReception(order)) throw E.badRequest('errors.order.invalidTransition');
    this.assertFundsHeld(order);
    return this.complete(order, buyer.id);
  }

  async dispute(buyer: AuthUser, id: string, reason?: string) {
    const order = await this.get(id);
    if (order.buyerId !== buyer.id) throw E.forbidden();
    const allowed: OrderStatus[] = [OrderStatus.IN_DELIVERY, OrderStatus.DELIVERED, OrderStatus.ACCEPTED];
    if (!allowed.includes(order.status)) throw E.badRequest('errors.order.invalidTransition');
    await this.audit.log({ actorId: buyer.id, action: 'order.dispute', entityType: 'Order', entityId: id, metadata: { reason } });
    return this.transition(order, OrderStatus.DISPUTED, 'order.disputed', order.sellerId, buyer.id, { cancelReason: reason ?? null });
  }

  /**
   * Paiement : l'acheteur déclare une référence mobile money (→ PENDING),
   * le vendeur confirme la réception des fonds (→ PAID).
   */
  async updatePayment(user: AuthUser, id: string, dto: PaymentUpdateDto) {
    const order = await this.get(id);
    const isBuyer = order.buyerId === user.id;
    const isSeller = order.sellerId === user.id;
    if (!isBuyer && !isSeller) throw E.forbidden();
    if (order.isProtected) throw E.forbidden('errors.escrow.managedByPlatform');
    if (isBuyer && (dto.paymentStatus !== PaymentStatus.PENDING || order.paymentStatus === PaymentStatus.PAID)) throw E.forbidden();
    const refunding = isSeller && dto.paymentStatus === PaymentStatus.REFUNDED && refundOwed(order);
    if ((order.status === OrderStatus.CANCELLED || order.status === OrderStatus.REJECTED) && !refunding) throw E.badRequest('errors.order.invalidTransition');
    const updated = await this.prisma.order.update({
      where: { id },
      data: { paymentStatus: dto.paymentStatus, paymentReference: dto.paymentReference ?? order.paymentReference },
      include: ORDER_INCLUDE,
    });
    this.realtime.emitToUsers([order.buyerId, order.sellerId], 'order:updated', this.present(updated));
    if (updated.paymentStatus !== order.paymentStatus) {
      const key = refunding ? 'order.refundDeclared' : isSeller && updated.paymentStatus === PaymentStatus.PAID ? 'order.paymentReceived' : isBuyer ? 'order.paymentDeclared' : null;
      if (key) {
        await this.notifications.notify({ userId: isSeller ? order.buyerId : order.sellerId, type: NotificationType.ORDER, key, params: { ref: order.reference, listing: order.listing.title }, data: { orderId: order.id } });
      }
    }
    return this.present(updated, user.id);
  }

  /** Ce qui attend une action de ma part : pastille sur « Mes commandes ». */
  async pendingCount(userId: string) {
    const [toAnswer, toConfirm, toPay, toReply] = await Promise.all([
      this.prisma.order.count({ where: { sellerId: userId, status: OrderStatus.PENDING } }),
      this.prisma.order.count({ where: { buyerId: userId, status: OrderStatus.DELIVERED } }),
      this.prisma.order.count({ where: { buyerId: userId, status: OrderStatus.ACCEPTED, isProtected: true, escrowStatus: null } }),
      this.prisma.order.count({ where: { buyerId: userId, depositStatus: DepositStatus.CLAIMED } }),
    ]);
    return { selling: toAnswer, buying: toConfirm + toPay + toReply, total: toAnswer + toConfirm + toPay + toReply };
  }

  /** Conversation liée à une commande, ouverte sans envoyer de message (même si l'article est vendu). */
  async conversationFor(user: AuthUser, id: string) {
    const order = await this.get(id);
    if (order.buyerId !== user.id && order.sellerId !== user.id) throw E.forbidden();
    const block = await this.prisma.userBlock.findFirst({
      where: { OR: [{ blockerId: order.buyerId, blockedId: order.sellerId }, { blockerId: order.sellerId, blockedId: order.buyerId }] },
    });
    if (block) throw E.forbidden('errors.message.blocked');
    const conversation = await this.prisma.conversation.upsert({
      where: { listingId_buyerId: { listingId: order.listingId, buyerId: order.buyerId } },
      update: {},
      create: { listingId: order.listingId, buyerId: order.buyerId, sellerId: order.sellerId },
      select: { id: true },
    });
    return { conversationId: conversation.id };
  }

  async list(user: AuthUser, q: ListOrdersDto) {
    const where: Prisma.OrderWhereInput = {
      ...(q.role === 'buyer' ? { buyerId: user.id } : q.role === 'seller' ? { sellerId: user.id } : { OR: [{ buyerId: user.id }, { sellerId: user.id }] }),
      ...(q.status ? { status: q.status } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({ where, include: ORDER_INCLUDE, orderBy: { createdAt: 'desc' }, ...skipTake(q) }),
      this.prisma.order.count({ where }),
    ]);
    const hours = await this.settings.number('orders.pendingExpiryHours');
    return paginate(rows.map((r) => ({ ...this.present(r, user.id), respondBefore: this.respondBefore(r, hours) })), total, q.page, q.limit);
  }

  async one(user: AuthUser, id: string) {
    const order = await this.get(id);
    const staff = user.permissions.includes('orders.view_all') || user.roles.includes('SUPER_ADMIN');
    if (order.buyerId !== user.id && order.sellerId !== user.id && !staff) throw E.notFound('errors.order.notFound');
    // commande ouverte = ses notifications sont lues
    await this.prisma.notification
      .updateMany({ where: { userId: user.id, readAt: null, data: { path: ['orderId'], equals: order.id } }, data: { readAt: new Date() } })
      .catch(() => undefined);
    const hours = await this.settings.number('orders.pendingExpiryHours');
    return { ...this.present(order, user.id), respondBefore: this.respondBefore(order, hours) };
  }

  // ---------------------------------------------------------------- admin
  async adminList(q: AdminOrdersDto) {
    const where: Prisma.OrderWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.q ? { OR: [{ reference: q.q.toUpperCase() }, { listing: { title: { contains: q.q, mode: 'insensitive' } } }] } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({ where, include: ORDER_INCLUDE, orderBy: { createdAt: 'desc' }, ...skipTake(q) }),
      this.prisma.order.count({ where }),
    ]);
    return paginate(rows.map((r) => this.present(r)), total, q.page, q.limit);
  }

  async adminSetStatus(actor: AuthUser, id: string, status: OrderStatus, note?: string) {
    const order = await this.get(id);
    // une commande terminée, annulée ou refusée ne revient pas en arrière (argent et stock déjà réglés)
    if (!ADMIN_TRANSITIONS[order.status].includes(status)) throw E.badRequest('errors.order.invalidTransition');
    let updated: OrderRow;
    if (status === OrderStatus.COMPLETED) {
      this.assertFundsHeld(order);
      await this.complete(order, actor.id);
      updated = await this.get(id);
    } else {
      updated = await this.prisma.$transaction(async (tx) => {
        const stockHeld: OrderStatus[] = [OrderStatus.ACCEPTED, OrderStatus.IN_DELIVERY, OrderStatus.DELIVERED, OrderStatus.DISPUTED];
        const releases: OrderStatus[] = [OrderStatus.CANCELLED, OrderStatus.REJECTED];
        await this.claim(tx, id, [order.status], { status });
        if (stockHeld.includes(order.status) && releases.includes(status)) await this.restoreStock(tx, order);
        return tx.order.update({ where: { id }, data: { status, ...(releases.includes(status) ? { cancelledAt: new Date(), cancelReason: note } : {}) }, include: ORDER_INCLUDE });
      });
      this.realtime.emitToUsers([order.buyerId, order.sellerId], 'order:updated', this.present(updated));
      this.realtime.listingChanged(order.listingId);
      for (const userId of [order.buyerId, order.sellerId]) {
        await this.notifications.notify({ userId, type: NotificationType.ORDER, key: 'order.updatedByStaff', params: { ref: order.reference }, data: { orderId: id } });
      }
      if (status === OrderStatus.CANCELLED || status === OrderStatus.REJECTED) {
        await cancelDelivery(this.pendingDeps(), id, order.status === OrderStatus.DISPUTED, note);
        await this.followUpMoney(updated);
      }
    }
    await this.audit.log({ actorId: actor.id, action: 'order.admin_status', entityType: 'Order', entityId: id, metadata: { from: order.status, to: status, note } });
    return this.present(updated);
  }

  /** Appelé par le planificateur : clôture les commandes livrées non confirmées. */
  async autoComplete(): Promise<number> {
    const days = await this.settings.number('orders.autoCompleteDays');
    const before = new Date(Date.now() - days * 86_400_000);
    const rows = await this.prisma.order.findMany({
      where: { status: OrderStatus.DELIVERED, deliveredAt: { lt: before } },
      include: ORDER_INCLUDE,
      take: 500,
    });
    for (const o of rows) await this.complete(o, null).catch(() => undefined);
    return rows.length;
  }

  /** Appelé par le module livraison : course échouée après retrait → la commande redevient « acceptée » (on peut relancer un livreur). */
  async onCourierFailed(orderId: string): Promise<void> {
    const res = await this.prisma.order.updateMany({ where: { id: orderId, status: OrderStatus.IN_DELIVERY }, data: { status: OrderStatus.ACCEPTED } });
    if (!res.count) return;
    const order = await this.get(orderId);
    this.realtime.emitToUsers([order.buyerId, order.sellerId], 'order:updated', this.present(order));
  }

  /** Appelé par le module livraison quand le livreur valide le code. */
  async onCourierDelivered(orderId: string): Promise<void> {
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, include: ORDER_INCLUDE });
    if (!order) return;
    const deliverable: OrderStatus[] = [OrderStatus.ACCEPTED, OrderStatus.IN_DELIVERY];
    if (!deliverable.includes(order.status)) return;
    await this.transition(order, OrderStatus.DELIVERED, 'order.delivered', order.buyerId, null, { deliveredAt: new Date() });
  }

  async onCourierPickedUp(orderId: string): Promise<void> {
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, include: ORDER_INCLUDE });
    if (!order || order.status !== OrderStatus.ACCEPTED) return;
    await this.transition(order, OrderStatus.IN_DELIVERY, 'order.inDelivery', order.buyerId, null);
  }

  // ---------------------------------------------------------------- achat protégé (séquestre)
  /** Commission Occa’Z Market sur le montant des articles (0 pendant la gratuité). */
  private async escrowFee(itemsTotal: number): Promise<number> {
    if (await isFree(this.settings, 'escrow')) return 0;
    const pct = await this.settings.number('escrow.commissionPct');
    return pct > 0 ? Math.round(itemsTotal * pct) / 100 : 0;
  }

  /** Ce que le vendeur reçoit : total payé moins la commission, et moins la caution tant qu'elle est gardée. */
  private sellerReceives(o: Parameters<typeof sellerShare>[0]): number {
    return sellerShare(o);
  }

  /** Suivi de caution ouvert quand le loyer d'une location protégée est libéré. */
  private async holdDeposit(order: OrderRow): Promise<Prisma.OrderUpdateInput> {
    if (order.kind !== OrderKind.RENTAL || order.escrowStatus !== EscrowStatus.HELD || !platformHoldsDeposit(order)) return {};
    const days = (await this.settings.number('rental.depositClaimDays')) || 3;
    const end = rentalEndsAt(order.handoverAt ?? order.deliveredAt ?? new Date(), order.periods, order.listing.priceUnit);
    return { depositStatus: DepositStatus.HELD, rentalEndsAt: end, depositDueAt: depositDueAt(end, days) };
  }

  private assertFundsHeld(order: { isProtected: boolean; escrowStatus: EscrowStatus | null }): void {
    if (order.isProtected && order.escrowStatus !== EscrowStatus.HELD) throw E.badRequest('errors.escrow.notPaid');
  }

  /** Utilisé par le module livraison : un livreur ne récupère pas un colis dont le paiement n'est pas sécurisé. */
  async assertPickable(orderId: string): Promise<void> {
    const o = await this.prisma.order.findUnique({ where: { id: orderId }, select: { isProtected: true, escrowStatus: true } });
    if (o) this.assertFundsHeld(o);
  }

  /** L'acheteur règle sa commande protégée en ligne (Mobile Money / carte, ou depuis l'étranger : carte, mobile money, virement). */
  async payOnline(buyer: AuthUser, id: string, dto?: PayOrderDto) {
    const order = await this.get(id);
    if (order.buyerId !== buyer.id) throw E.forbidden();
    if (!order.isProtected) throw E.badRequest('errors.escrow.notProtected');
    if (order.status !== OrderStatus.ACCEPTED) throw E.badRequest('errors.order.invalidTransition');
    if (order.escrowStatus) throw E.conflict('errors.escrow.alreadyPaid');
    const user = await this.prisma.user.findUnique({ where: { id: buyer.id }, select: { locale: true } });
    const lang = (user?.locale ?? 'fr') as 'fr' | 'en' | 'pt';
    if (order.isDiaspora) {
      if (!dto?.channel) throw E.badRequest('errors.common.validation', undefined, ['channel']);
      const charge = await this.diaspora.buildCharge(buyer, order, dto.channel);
      const payment = await this.payments.initiate({
        userId: buyer.id,
        purpose: PaymentPurpose.ORDER,
        targetId: order.id,
        orderId: order.id,
        amount: charge.amount,
        currencyCode: charge.currency,
        description: `Occa’Z Market – commande ${order.reference}`,
        lang,
        charge,
      });
      const method = dto.channel === 'BANK_TRANSFER' ? PaymentMethod.BANK_TRANSFER : dto.channel === 'MOBILE_MONEY' ? PaymentMethod.MOBILE_MONEY : PaymentMethod.CARD;
      await this.prisma.order.update({ where: { id }, data: { paymentStatus: PaymentStatus.PENDING, paymentMethod: method } });
      return { payment };
    }
    const payment = await this.payments.initiate({
      userId: buyer.id,
      purpose: PaymentPurpose.ORDER,
      targetId: order.id,
      orderId: order.id,
      amount: toNumber(order.totalAmount)!,
      currencyCode: order.currencyCode,
      description: `Occa’Z Market – commande ${order.reference}`,
    });
    await this.prisma.order.update({ where: { id }, data: { paymentStatus: PaymentStatus.PENDING } });
    return { payment };
  }

  /** Paiement confirmé par CinetPay : les fonds sont gardés jusqu'à la livraison. */
  private async onEscrowPaid(orderId: string, payinId: string): Promise<void> {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) return;
    const payin = await this.prisma.payin.findUnique({ where: { id: payinId } });
    if (order.escrowStatus) {
      // payée deux fois (deux pages de paiement ouvertes) : le second paiement ne doit pas disparaître en silence
      if (payin?.transactionId && payin.transactionId !== order.paymentReference) {
        await this.audit.log({ actorId: order.buyerId, action: 'escrow.duplicatePayment', entityType: 'Order', entityId: orderId, metadata: { transactionId: payin.transactionId } });
        await this.notifications.notify({ userId: order.buyerId, type: NotificationType.ORDER, key: 'order.paidTwice', params: { ref: order.reference }, data: { orderId } });
      }
      return;
    }
    const updated = await this.prisma.order.update({
      where: { id: orderId },
      data: { paymentStatus: PaymentStatus.PAID, escrowStatus: EscrowStatus.HELD, heldAt: new Date(), paymentReference: payin?.transactionId ?? order.paymentReference },
      include: ORDER_INCLUDE,
    });
    // commande annulée pendant le paiement : l'argent reste bloqué (à rembourser), le vendeur ne doit surtout pas expédier
    if (updated.status === OrderStatus.CANCELLED || updated.status === OrderStatus.REJECTED) {
      this.realtime.emitToUsers([updated.buyerId, updated.sellerId], 'order:updated', this.present(updated));
      await this.notifications.notify({ userId: updated.buyerId, type: NotificationType.ORDER, key: 'order.paidAfterCancel', params: { ref: updated.reference }, data: { orderId } });
      return;
    }
    await this.emit(updated, 'order.escrowHeld', updated.sellerId);
    await this.notifications.notify({ userId: updated.buyerId, type: NotificationType.ORDER, key: updated.isDiaspora ? 'order.diasporaPaid' : 'order.escrowPaid', params: { ref: updated.reference }, data: { orderId } });
  }

  /** Planificateur : une commande protégée acceptée mais jamais payée est annulée (le stock est remis en vente). */
  async cancelUnpaidProtected(): Promise<number> {
    const hours = (await this.settings.number('escrow.payWithinHours')) || 48;
    // un virement international prend plus de temps : on laisse au moins le délai du virement + 24 h
    const remoteHours = Math.max(hours, ((await this.settings.number('diaspora.transferValidHours')) || 72) + 24);
    const rows = await this.prisma.order.findMany({
      where: {
        isProtected: true,
        status: OrderStatus.ACCEPTED,
        escrowStatus: null,
        // un virement déclaré par l'acheteur attend la décision du staff : on n'annule pas
        payins: { none: { status: PayinStatus.PENDING, declaredAt: { not: null } } },
        OR: [
          { isDiaspora: false, acceptedAt: { lt: new Date(Date.now() - hours * 3_600_000) } },
          { isDiaspora: true, acceptedAt: { lt: new Date(Date.now() - remoteHours * 3_600_000) } },
        ],
      },
      include: ORDER_INCLUDE,
      take: 200,
    });
    for (const o of rows) {
      const updated = await this.prisma
        .$transaction(async (tx) => {
          // entre-temps payée, expédiée ou annulée : on ne touche à rien
          const res = await tx.order.updateMany({ where: { id: o.id, status: OrderStatus.ACCEPTED, escrowStatus: null }, data: { status: OrderStatus.CANCELLED } });
          if (!res.count) return null;
          await this.restoreStock(tx, o);
          return tx.order.update({ where: { id: o.id }, data: { cancelledAt: new Date(), cancelReason: 'Paiement non effectué à temps' }, include: ORDER_INCLUDE });
        });
      if (!updated) continue;
      this.realtime.listingChanged(o.listingId);
      await this.emit(updated, 'order.cancelled', updated.sellerId);
      await this.notifications.notify({ userId: updated.buyerId, type: NotificationType.ORDER, key: 'order.cancelled', params: { ref: updated.reference, listing: updated.listing.title }, data: { orderId: updated.id } });
    }
    return rows.length;
  }

  // ---------------------------------------------------------------- remise du bien (code)
  /** L'acheteur voit son code de remise : il le donne à la personne sur place, qui le donne au vendeur. */
  async handoverInfo(buyer: AuthUser, id: string) {
    const order = await this.get(id);
    if (order.buyerId !== buyer.id) throw E.forbidden();
    const ready = this.handoverReady(order);
    return {
      orderId: order.id,
      code: ready || order.handoverAt ? this.diaspora.handoverCodeFor(order.id) : null,
      ready,
      done: Boolean(order.handoverAt),
      releaseAfter: order.releaseAfter,
      onSite: { name: order.onSiteName, phone: order.onSitePhone, relation: order.onSiteRelation },
    };
  }

  private handoverReady(o: { isProtected: boolean; escrowStatus: EscrowStatus | null; status: OrderStatus; deliveryMode: DeliveryMode; handoverAt: Date | null }): boolean {
    // tout retrait sur place ; achat protégé : seulement une fois l'argent en lieu sûr
    return o.status === OrderStatus.ACCEPTED && o.deliveryMode === DeliveryMode.PICKUP && !o.handoverAt && (!o.isProtected || o.escrowStatus === EscrowStatus.HELD);
  }

  /** Le vendeur saisit le code : la remise est prouvée. L'acheteur garde un délai pour contester, puis les fonds sont libérés. */
  async confirmHandover(seller: AuthUser, id: string, code: string) {
    const order = await this.get(id);
    if (order.sellerId !== seller.id) throw E.forbidden();
    if (!this.handoverReady(order)) throw E.badRequest('errors.diaspora.handoverNotReady');
    const ok = await this.diaspora.checkHandover(order, code);
    if (!ok) throw E.badRequest('errors.diaspora.handoverInvalid', { left: Math.max(HANDOVER_MAX_ATTEMPTS - order.handoverAttempts - 1, 0) });
    // paiement direct : l'acheteur n'a donné son code qu'avec l'article en main → la vente est terminée
    if (!order.isProtected) {
      await this.complete(order, seller.id);
      const done = await this.prisma.order.update({ where: { id }, data: { handoverAt: new Date() }, include: ORDER_INCLUDE });
      await this.audit.log({ actorId: seller.id, action: 'order.handover', entityType: 'Order', entityId: id });
      this.realtime.emitToUsers([order.buyerId, order.sellerId], 'order:updated', this.present(done));
      return this.present(done, seller.id);
    }
    const hours = (await this.settings.number('diaspora.releaseDelayHours')) || 24;
    const now = new Date();
    await this.claim(this.prisma, id, [OrderStatus.ACCEPTED], { status: OrderStatus.DELIVERED });
    const updated = await this.prisma.order.update({
      where: { id },
      data: { deliveredAt: now, handoverAt: now, releaseAfter: new Date(now.getTime() + hours * 3_600_000) },
      include: ORDER_INCLUDE,
    });
    await this.audit.log({ actorId: seller.id, action: 'order.handover', entityType: 'Order', entityId: id });
    await this.emit(updated, 'order.handedOver', updated.buyerId);
    return this.present(updated, seller.id);
  }

  /** Planificateur : le délai de contestation est écoulé sans litige → les fonds sont libérés au vendeur. */
  async autoReleaseHandover(): Promise<number> {
    const rows = await this.prisma.order.findMany({
      where: { status: OrderStatus.DELIVERED, handoverAt: { not: null }, releaseAfter: { lt: new Date() }, isProtected: true, escrowStatus: EscrowStatus.HELD },
      include: ORDER_INCLUDE,
      take: 200,
    });
    for (const o of rows) await this.complete(o, null).catch(() => undefined);
    return rows.length;
  }

  // ---------------------------------------------------------------- demandes sans réponse
  /**
   * Planificateur : à mi-délai, un rappel au vendeur (un seul) ; au terme, la demande est annulée
   * et l'acheteur, qui n'a rien payé, est libéré. Réglage à 0 = pas d'expiration.
   */
  async expirePending(): Promise<number> {
    const hours = await this.settings.number('orders.pendingExpiryHours');
    if (!(hours > 0)) return 0;
    const now = Date.now();
    const deadline = new Date(now - hours * 3_600_000);

    const late = await this.prisma.order.findMany({
      where: { status: OrderStatus.PENDING, createdAt: { gte: deadline, lt: new Date(now - hours * 1_800_000) } },
      include: ORDER_INCLUDE,
      take: 500,
    });
    for (const o of late) {
      const sent = await this.prisma.notification.findFirst({
        where: { userId: o.sellerId, AND: [{ data: { path: ['orderId'], equals: o.id } }, { data: { path: ['key'], equals: 'order.reminder' } }] },
        select: { id: true },
      });
      if (sent) continue;
      const left = Math.max(1, Math.round((o.createdAt.getTime() + hours * 3_600_000 - now) / 3_600_000));
      await this.notifications.notify({ userId: o.sellerId, type: NotificationType.ORDER, key: 'order.reminder', params: { ref: o.reference, listing: o.listing.title, hours: left }, data: { orderId: o.id } });
    }

    const rows = await this.prisma.order.findMany({ where: { status: OrderStatus.PENDING, createdAt: { lt: deadline } }, include: ORDER_INCLUDE, take: 500 });
    let expired = 0;
    for (const o of rows) {
      // le vendeur a pu répondre à l'instant : on ne touche qu'à une demande encore en attente
      const res = await this.prisma.order.updateMany({ where: { id: o.id, status: OrderStatus.PENDING }, data: { status: OrderStatus.CANCELLED, cancelReason: NO_ANSWER, cancelledAt: new Date() } });
      if (!res.count) continue;
      expired++;
      this.realtime.emitToUsers([o.buyerId, o.sellerId], 'order:updated', { id: o.id, status: OrderStatus.CANCELLED });
      for (const [userId, key] of [[o.buyerId, 'order.expired'], [o.sellerId, 'order.expiredSeller']]) {
        await this.notifications.notify({ userId, type: NotificationType.ORDER, key, params: { ref: o.reference, listing: o.listing.title }, data: { orderId: o.id } });
      }
    }
    return expired;
  }

  /** Planificateur : vente acceptée qui n'avance plus → un rappel (un seul) à chacun, sans rien annuler d'office. */
  async remindStalled(): Promise<number> {
    const days = await this.settings.number('orders.acceptedReminderDays');
    if (!(days > 0)) return 0;
    const rows = await this.prisma.order.findMany({
      where: { status: OrderStatus.ACCEPTED, isProtected: false, acceptedAt: { lt: new Date(Date.now() - days * 86_400_000), gte: new Date(Date.now() - (days + 14) * 86_400_000) } },
      include: ORDER_INCLUDE,
      orderBy: { acceptedAt: 'desc' },
      take: 500,
    });
    let sent = 0;
    for (const o of rows) {
      const done = await this.prisma.notification.findFirst({
        where: { userId: o.buyerId, AND: [{ data: { path: ['orderId'], equals: o.id } }, { data: { path: ['key'], equals: 'order.stalled' } }] },
        select: { id: true },
      });
      if (done) continue;
      for (const userId of [o.buyerId, o.sellerId]) {
        await this.notifications.notify({ userId, type: NotificationType.ORDER, key: 'order.stalled', params: { ref: o.reference, listing: o.listing.title }, data: { orderId: o.id } });
      }
      sent++;
    }
    return sent;
  }

  /** Heure limite de réponse du vendeur (demandes en attente seulement). */
  private respondBefore(o: { status: OrderStatus; createdAt: Date }, hours: number): Date | null {
    return o.status === OrderStatus.PENDING && hours > 0 ? new Date(o.createdAt.getTime() + hours * 3_600_000) : null;
  }

  private escrowWhere(view?: AdminEscrowDto['view']): Prisma.OrderWhereInput {
    const base: Prisma.OrderWhereInput = { isProtected: true, escrowStatus: { not: null } };
    switch (view) {
      case 'held':
        return { ...base, escrowStatus: EscrowStatus.HELD, status: { in: [OrderStatus.ACCEPTED, OrderStatus.IN_DELIVERY, OrderStatus.DELIVERED] } };
      case 'payout':
        return { ...base, escrowStatus: EscrowStatus.RELEASED };
      case 'refund':
        return { ...base, escrowStatus: EscrowStatus.HELD, status: { in: [OrderStatus.CANCELLED, OrderStatus.REJECTED] } };
      case 'dispute':
        return { ...base, escrowStatus: EscrowStatus.HELD, status: OrderStatus.DISPUTED };
      case 'done':
        return { ...base, escrowStatus: { in: [EscrowStatus.PAID_OUT, EscrowStatus.REFUNDED] } };
      case 'deposit':
        return { ...base, depositStatus: { in: STAFF_ACTION } };
      default:
        return base;
    }
  }

  async adminEscrow(q: AdminEscrowDto) {
    const where = this.escrowWhere(q.view);
    const [rows, total, held, toPay, toRefund, disputes, keptInPayout, keptDeposits, deposits] = await Promise.all([
      this.prisma.order.findMany({
        where,
        include: { ...ORDER_INCLUDE, payoutAccount: true, buyer: { select: { id: true, displayName: true, avatarUrl: true, ratingAvg: true, ratingCount: true, phone: true, whatsappNumber: true } }, seller: { select: { id: true, displayName: true, avatarUrl: true, ratingAvg: true, ratingCount: true, phone: true, whatsappNumber: true } } },
        orderBy: { createdAt: 'desc' },
        ...skipTake(q),
      }),
      this.prisma.order.count({ where }),
      this.prisma.order.groupBy({ by: ['currencyCode'], where: this.escrowWhere('held'), _sum: { totalAmount: true }, _count: true }),
      this.prisma.order.groupBy({ by: ['currencyCode'], where: this.escrowWhere('payout'), _sum: { totalAmount: true, platformFee: true }, _count: true }),
      this.prisma.order.count({ where: this.escrowWhere('refund') }),
      this.prisma.order.count({ where: this.escrowWhere('dispute') }),
      this.prisma.order.groupBy({ by: ['currencyCode'], where: { ...this.escrowWhere('payout'), depositStatus: { not: null } }, _sum: { securityDeposit: true } }),
      this.prisma.order.groupBy({ by: ['currencyCode'], where: { depositStatus: { in: UNSETTLED } }, _sum: { securityDeposit: true }, _count: true }),
      this.prisma.order.count({ where: this.escrowWhere('deposit') }),
    ]);
    // « chez nous » = paiements en attente de livraison + cautions de locations en cours
    const heldBy = new Map(held.map((h) => [h.currencyCode, { amount: toNumber(h._sum.totalAmount) ?? 0, count: h._count }]));
    for (const d of keptDeposits) {
      const cur = heldBy.get(d.currencyCode) ?? { amount: 0, count: 0 };
      heldBy.set(d.currencyCode, { amount: cur.amount + (toNumber(d._sum.securityDeposit) ?? 0), count: cur.count + d._count });
    }
    const payins = await this.prisma.payin.findMany({
      where: { orderId: { in: rows.map((r) => r.id) }, status: PayinStatus.PAID },
      select: { orderId: true, provider: true, channel: true, amount: true, currencyCode: true, fxRate: true, feeAmount: true, payerCountryCode: true },
    });
    const items = rows.map((r) => ({
      ...this.present(r as unknown as OrderRow),
      diaspora: r.isDiaspora
        ? {
            payerCountry: r.payerCountryCode,
            payoutAccount: r.payoutAccount
              ? { method: r.payoutAccount.method, holderName: r.payoutAccount.holderName, phone: r.payoutAccount.phone, bankName: r.payoutAccount.bankName, iban: r.payoutAccount.iban, countryCode: r.payoutAccount.countryCode }
              : null,
            paid: (() => {
              const p = payins.find((x) => x.orderId === r.id);
              return p ? { provider: p.provider, channel: p.channel, amount: toNumber(p.amount), currency: p.currencyCode, fxRate: toNumber(p.fxRate), fee: toNumber(p.feeAmount) } : null;
            })(),
          }
        : null,
      buyerContact: (r.buyer as { phone?: string | null; whatsappNumber?: string | null }).whatsappNumber ?? (r.buyer as { phone?: string | null }).phone ?? null,
      sellerContact: (r.seller as { phone?: string | null; whatsappNumber?: string | null }).whatsappNumber ?? (r.seller as { phone?: string | null }).phone ?? null,
      payoutReference: r.payoutReference,
      refundReference: r.refundReference,
    }));
    return {
      ...paginate(items, total, q.page, q.limit),
      summary: {
        held: [...heldBy].map(([currency, v]) => ({ currency, ...v })),
        toPayout: toPay.map((h) => ({ currency: h.currencyCode, amount: (toNumber(h._sum.totalAmount) ?? 0) - (toNumber(h._sum.platformFee) ?? 0) - (toNumber(keptInPayout.find((k) => k.currencyCode === h.currencyCode)?._sum.securityDeposit) ?? 0), fees: toNumber(h._sum.platformFee) ?? 0, count: h._count })),
        toRefund,
        disputes,
        deposits,
      },
    };
  }

  /** Le staff a viré l'argent au vendeur (Mobile Money) : on garde la référence. */
  async adminPayout(actor: AuthUser, id: string, reference?: string) {
    const claimed = await this.prisma.order.updateMany({ where: { id, isProtected: true, escrowStatus: EscrowStatus.RELEASED }, data: { escrowStatus: EscrowStatus.PAID_OUT, payoutAt: new Date(), payoutReference: reference?.trim() || null } });
    if (claimed.count === 0) throw E.badRequest('errors.escrow.invalidState');
    const order = await this.get(id);
    await this.audit.log({ actorId: actor.id, action: 'escrow.payout', entityType: 'Order', entityId: id, metadata: { reference } });
    await this.notifications.notify({ userId: order.sellerId, type: NotificationType.ORDER, key: 'order.escrowPaidOut', params: { ref: order.reference, amount: this.sellerReceives(order), currency: order.currencyCode }, data: { orderId: id } });
    return this.present(order);
  }

  /** Le staff a remboursé l'acheteur : commande annulée (stock remis en vente si besoin). */
  async adminRefund(actor: AuthUser, id: string, reference?: string) {
    const order = await this.get(id);
    const refundable: OrderStatus[] = [OrderStatus.CANCELLED, OrderStatus.REJECTED, OrderStatus.DISPUTED];
    if (!order.isProtected || order.escrowStatus !== EscrowStatus.HELD || !refundable.includes(order.status)) throw E.badRequest('errors.escrow.invalidState');
    const updated = await this.prisma.$transaction(async (tx) => {
      if (order.status === OrderStatus.DISPUTED) await this.restoreStock(tx, order);
      return tx.order.update({
        where: { id },
        data: {
          escrowStatus: EscrowStatus.REFUNDED,
          paymentStatus: PaymentStatus.REFUNDED,
          refundReference: reference?.trim() || null,
          ...(order.status === OrderStatus.DISPUTED ? { status: OrderStatus.CANCELLED, cancelledAt: new Date(), cancelReason: order.cancelReason ?? 'Litige : acheteur remboursé' } : {}),
        },
        include: ORDER_INCLUDE,
      });
    });
    if (order.status === OrderStatus.DISPUTED) this.realtime.listingChanged(order.listingId);
    await this.audit.log({ actorId: actor.id, action: 'escrow.refund', entityType: 'Order', entityId: id, metadata: { reference } });
    await this.notifications.notify({ userId: order.buyerId, type: NotificationType.ORDER, key: 'order.escrowRefunded', params: { ref: order.reference, amount: toNumber(order.totalAmount), currency: order.currencyCode }, data: { orderId: id } });
    this.realtime.emitToUsers([order.buyerId, order.sellerId], 'order:updated', this.present(updated));
    return this.present(updated);
  }

  // ---------------------------------------------------------------- interne
  /** Un livreur externe s'en charge : le vendeur ne peut pas déclarer l'envoi ou la remise à sa place. */
  private assertNoCourier(order: OrderRow): void {
    const active: DeliveryStatus[] = [DeliveryStatus.REQUESTED, DeliveryStatus.ASSIGNED, DeliveryStatus.PICKED_UP];
    if (order.delivery && active.includes(order.delivery.status)) throw E.badRequest('errors.order.courierActive');
  }

  private async complete(order: OrderRow, actorId: string | null) {
    const held = await this.holdDeposit(order);
    // réservation : deux confirmations simultanées (acheteur + planificateur) ne libèrent les fonds qu'une fois
    await this.claim(this.prisma, order.id, [order.status], { status: OrderStatus.COMPLETED });
    const updated = await this.prisma.order.update({
      where: { id: order.id },
      data: {
        completedAt: new Date(),
        cancelReason: null,
        deliveredAt: order.deliveredAt ?? new Date(),
        ...(order.paymentMethod === PaymentMethod.CASH_ON_DELIVERY && order.paymentStatus === PaymentStatus.UNPAID
          ? { paymentStatus: PaymentStatus.PAID }
          : {}),
        // achat protégé : la réception est confirmée → les fonds sont libérés au vendeur
        ...(order.isProtected && order.escrowStatus === EscrowStatus.HELD ? { escrowStatus: EscrowStatus.RELEASED, releasedAt: new Date() } : {}),
        ...held,
      },
      include: ORDER_INCLUDE,
    });
    if (order.isProtected && order.escrowStatus === EscrowStatus.HELD) {
      await this.notifications.notify({
        userId: updated.sellerId,
        type: NotificationType.ORDER,
        key: 'order.escrowReleased',
        params: { ref: updated.reference, amount: this.sellerReceives(updated), currency: updated.currencyCode },
        data: { orderId: updated.id },
      });
    }
    // caution : gardée par Occa’Z Market (achat protégé), sinon versée en direct et à rendre par le propriétaire
    const deposit = toNumber(updated.securityDeposit) ?? 0;
    if (deposit > 0) {
      const params = { ref: updated.reference, listing: updated.listing.title, amount: deposit, currency: updated.currencyCode, date: updated.depositDueAt ? frDay(updated.depositDueAt) : '' };
      const keys = updated.depositStatus
        ? updated.depositDueAt ? ['order.depositKeptOwner', 'order.depositKeptTenant'] : ['order.depositKeptOwnerOpen', 'order.depositKeptTenantOpen']
        : ['order.depositToReturn', 'order.depositHeld'];
      await this.notifications.notify({ userId: updated.sellerId, type: NotificationType.ORDER, key: keys[0], params, data: { orderId: updated.id } });
      await this.notifications.notify({ userId: updated.buyerId, type: NotificationType.ORDER, key: keys[1], params, data: { orderId: updated.id } });
    }
    // « réservé » devient « vendu »
    this.realtime.listingChanged(order.listingId);
    // remise faite mais paiement non pointé : on le rappelle au vendeur
    const unpaid = !updated.isProtected && updated.paymentStatus !== PaymentStatus.PAID;
    await this.emit(updated, unpaid ? 'order.completedUnpaid' : 'order.completed', updated.sellerId);
    await this.notifications.notify({
      userId: updated.buyerId,
      type: NotificationType.ORDER,
      key: 'order.completed',
      params: { ref: updated.reference, listing: updated.listing.title },
      data: { orderId: updated.id },
    });
    void actorId;
    return this.present(updated);
  }

  private async transition(order: OrderRow, status: OrderStatus, key: string, notifyUserId: string, actorId: string | null, extra: Prisma.OrderUpdateInput = {}) {
    await this.claim(this.prisma, order.id, [order.status], { status });
    const updated = await this.prisma.order.update({ where: { id: order.id }, data: extra, include: ORDER_INCLUDE });
    await this.emit(updated, key, notifyUserId);
    return this.present(updated, actorId ?? undefined);
  }

  /** Change l'état seulement s'il est encore celui attendu (protège des actions simultanées). */
  private async claim(db: Prisma.TransactionClient, id: string, from: OrderStatus[], data: Prisma.OrderUpdateManyMutationInput): Promise<void> {
    const res = await db.order.updateMany({ where: { id, status: { in: from } }, data });
    if (!res.count) throw E.conflict('errors.order.invalidTransition');
  }

  private async restoreStock(tx: Prisma.TransactionClient, order: Order) {
    const listing = await tx.listing.findUnique({ where: { id: order.listingId } });
    if (!listing) return;
    await tx.listing.update({
      where: { id: listing.id },
      data: {
        quantity: { increment: order.quantity },
        ...(listing.status === ListingStatus.SOLD && listing.quantity === 0 && !listing.deletedAt
          ? { status: ListingStatus.ACTIVE, soldAt: null }
          : {}),
      },
    });
  }

  private pendingDeps() {
    return { prisma: this.prisma, notifications: this.notifications, realtime: this.realtime };
  }

  private async get(id: string): Promise<OrderRow> {
    const order = await this.prisma.order.findFirst({ where: { OR: [{ id }, { reference: id.toUpperCase() }] }, include: ORDER_INCLUDE });
    if (!order) throw E.notFound('errors.order.notFound');
    return order;
  }

  private async emit(order: OrderRow, key: string, notifyUserId: string) {
    this.realtime.emitToUsers([order.buyerId, order.sellerId], 'order:updated', this.present(order));
    await this.notifications.notify({
      userId: notifyUserId,
      type: NotificationType.ORDER,
      key,
      params: { ref: order.reference, listing: order.listing.title },
      data: { orderId: order.id },
    });
  }

  present(o: OrderRow, viewerId?: string) {
    return {
      id: o.id,
      reference: o.reference,
      role: viewerId ? (o.buyerId === viewerId ? 'BUYER' : o.sellerId === viewerId ? 'SELLER' : 'STAFF') : undefined,
      status: o.status,
      /** j'ai déjà laissé mon avis : le bouton disparaît */
      reviewed: viewerId ? Boolean(o.reviews?.some((r) => r.authorId === viewerId)) : false,
      /** annulée toute seule : le vendeur n'a pas répondu à temps */
      expired: o.cancelReason === NO_ANSWER,
      /** code de remise (retrait sur place) : où en est-on ? */
      handover:
        o.deliveryMode === DeliveryMode.PICKUP
          ? {
              ready: this.handoverReady(o),
              done: Boolean(o.handoverAt),
              attemptsLeft: Math.max(HANDOVER_MAX_ATTEMPTS - o.handoverAttempts, 0),
              releaseAfter: o.releaseAfter,
            }
          : null,
      listing: { id: o.listing.id, reference: o.listing.reference, title: o.listing.title, thumbUrl: o.listing.images[0]?.thumbUrl ?? null },
      buyer: o.buyer,
      seller: o.seller,
      kind: o.kind,
      periods: o.periods,
      securityDeposit: toNumber(o.securityDeposit),
      quantity: o.quantity,
      unitPrice: toNumber(o.unitPrice),
      deliveryFee: toNumber(o.deliveryFee),
      total: toNumber(o.totalAmount),
      currency: o.currencyCode,
      payment: { method: o.paymentMethod, status: o.paymentStatus, reference: o.paymentReference },
      escrow: o.isProtected
        ? {
            status: o.escrowStatus,
            platformFee: toNumber(o.platformFee),
            sellerReceives: this.sellerReceives(o),
            heldAt: o.heldAt,
            releasedAt: o.releasedAt,
            payoutAt: o.payoutAt,
            canPay: o.status === OrderStatus.ACCEPTED && o.escrowStatus === null && o.paymentStatus !== PaymentStatus.PAID,
          }
        : null,
      delivery: {
        mode: o.deliveryMode,
        city: o.deliveryCity,
        neighborhood: o.deliveryNeighborhood,
        landmark: o.deliveryLandmark,
        phone: viewerId && (o.buyerId === viewerId || o.sellerId === viewerId) ? o.deliveryPhone : undefined,
        request: o.delivery,
      },
      remote: o.isDiaspora
        ? {
            payerCountry: o.payerCountryCode,
            onSite: viewerId && (o.buyerId === viewerId || o.sellerId === viewerId) ? { name: o.onSiteName, phone: o.onSitePhone, relation: o.onSiteRelation } : null,
            payoutAccountSet: Boolean(o.payoutAccountId),
            handover: {
              ready: this.handoverReady(o),
              done: Boolean(o.handoverAt),
              attemptsLeft: Math.max(HANDOVER_MAX_ATTEMPTS - o.handoverAttempts, 0),
              releaseAfter: o.releaseAfter,
            },
          }
        : null,
      /** caution gardée par Occa’Z Market : où en est-on ? */
      deposit: platformHoldsDeposit(o)
        ? {
            status: o.depositStatus,
            amount: toNumber(o.securityDeposit) ?? 0,
            retained: toNumber(o.depositRetained) ?? 0,
            rentalEndsAt: o.rentalEndsAt,
            dueAt: o.depositDueAt,
            claimReason: o.depositClaimReason,
            tenantNote: o.depositTenantNote,
            decisionNote: o.depositDecisionNote,
            settledAt: o.depositSettledAt,
          }
        : null,
      /** un colis Occa’Z GO est en route : plus d'annulation, mais la réception peut être confirmée */
      parcelInTransit: parcelMoving(o.goParcel),
      refundOwed: refundOwed(o),
      notes: { buyer: o.buyerNote, seller: o.sellerNote },
      cancelReason: o.cancelReason === NO_ANSWER ? null : o.cancelReason,
      dates: { createdAt: o.createdAt, acceptedAt: o.acceptedAt, deliveredAt: o.deliveredAt, completedAt: o.completedAt, cancelledAt: o.cancelledAt },
    };
  }
}
