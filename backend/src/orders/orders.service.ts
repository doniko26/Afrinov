import { Injectable, Logger } from '@nestjs/common';
import {
  DeliveryMode,
  DeliveryStatus,
  ListingStatus,
  ListingType,
  MessageType,
  NotificationType,
  OfferStatus,
  Order,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { AuditService } from '../audit/audit.service';
import { GeoService } from '../geo/geo.service';
import { E } from '../common/errors';
import { humanReference } from '../common/utils/crypto.util';
import { normalizePhone } from '../common/utils/text.util';
import { toNumber } from '../common/utils/decimal.util';
import { paginate, skipTake } from '../common/dto/pagination.dto';
import type { AuthUser } from '../common/types';
import { AcceptOrderDto, AdminOrdersDto, CreateOrderDto, ListOrdersDto, PaymentUpdateDto } from './dto/orders.dto';

const ORDER_INCLUDE = {
  listing: {
    select: {
      id: true, reference: true, title: true, status: true, cityId: true,
      images: { orderBy: { position: 'asc' }, take: 1, select: { thumbUrl: true } },
    },
  },
  buyer: { select: { id: true, displayName: true, avatarUrl: true, ratingAvg: true, ratingCount: true } },
  seller: { select: { id: true, displayName: true, avatarUrl: true, ratingAvg: true, ratingCount: true } },
  deliveryCity: { select: { id: true, name: true } },
  delivery: { select: { id: true, reference: true, status: true, courierId: true } },
} satisfies Prisma.OrderInclude;

type OrderRow = Prisma.OrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
    private readonly audit: AuditService,
    private readonly geo: GeoService,
  ) {}

  async create(buyer: AuthUser, dto: CreateOrderDto) {
    if (!(await this.settings.bool('orders.enabled'))) throw E.badRequest('errors.order.notPurchasable');
    const listing = await this.prisma.listing.findFirst({ where: { id: dto.listingId, deletedAt: null } });
    if (!listing || listing.status !== ListingStatus.ACTIVE) throw E.badRequest('errors.listing.notActive');
    if (listing.type !== ListingType.SALE || listing.priceAmount === null) throw E.badRequest('errors.order.notPurchasable');
    if (listing.sellerId === buyer.id) throw E.badRequest('errors.listing.ownListing');
    const quantity = dto.quantity ?? 1;
    if (quantity > listing.quantity) throw E.badRequest('errors.order.outOfStock');

    const methods = (await this.settings.get<string[]>('payments.methods')) ?? [];
    if (methods.length && !methods.includes(dto.paymentMethod)) throw E.badRequest('errors.common.validation', undefined, ['paymentMethod']);

    let deliveryPhone: string | undefined;
    if (dto.deliveryMode !== DeliveryMode.PICKUP) {
      if (!dto.deliveryCityId || !dto.deliveryPhone) throw E.badRequest('errors.common.validation', undefined, ['deliveryCityId', 'deliveryPhone']);
      const city = await this.geo.getCity(dto.deliveryCityId);
      const country = await this.geo.getCountry(city.countryCode);
      deliveryPhone = normalizePhone(dto.deliveryPhone, country.dialCode);
    }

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
        totalAmount: unitPrice.mul(quantity),
        currencyCode: listing.currencyCode,
        paymentMethod: dto.paymentMethod,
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
    return this.present(order, buyer.id);
  }

  async accept(seller: AuthUser, id: string, dto: AcceptOrderDto) {
    const order = await this.get(id);
    if (order.sellerId !== seller.id) throw E.forbidden();
    if (order.status !== OrderStatus.PENDING) throw E.badRequest('errors.order.invalidTransition');
    const fee = new Prisma.Decimal(dto.deliveryFee ?? 0);

    const updated = await this.prisma.$transaction(async (tx) => {
      const listing = await tx.listing.findUniqueOrThrow({ where: { id: order.listingId } });
      if (listing.quantity < order.quantity || listing.status !== ListingStatus.ACTIVE) throw E.badRequest('errors.order.outOfStock');
      const remaining = listing.quantity - order.quantity;
      await tx.listing.update({
        where: { id: listing.id },
        data: { quantity: remaining, ...(remaining === 0 ? { status: ListingStatus.SOLD, soldAt: new Date() } : {}) },
      });
      return tx.order.update({
        where: { id },
        data: {
          status: OrderStatus.ACCEPTED,
          acceptedAt: new Date(),
          deliveryFee: fee,
          totalAmount: new Prisma.Decimal(order.unitPrice).mul(order.quantity).add(fee),
          sellerNote: dto.sellerNote,
        },
        include: ORDER_INCLUDE,
      });
    });
    await this.emit(updated, 'order.accepted', updated.buyerId);
    return this.present(updated, seller.id);
  }

  async reject(seller: AuthUser, id: string, reason?: string) {
    const order = await this.get(id);
    if (order.sellerId !== seller.id) throw E.forbidden();
    if (order.status !== OrderStatus.PENDING) throw E.badRequest('errors.order.invalidTransition');
    const updated = await this.prisma.order.update({
      where: { id },
      data: { status: OrderStatus.REJECTED, cancelReason: reason, cancelledAt: new Date() },
      include: ORDER_INCLUDE,
    });
    await this.emit(updated, 'order.rejected', updated.buyerId);
    return this.present(updated, seller.id);
  }

  async cancel(user: AuthUser, id: string, reason?: string) {
    const order = await this.get(id);
    const isBuyer = order.buyerId === user.id;
    const isSeller = order.sellerId === user.id;
    if (!isBuyer && !isSeller) throw E.forbidden();
    const allowed: OrderStatus[] = isBuyer ? [OrderStatus.PENDING, OrderStatus.ACCEPTED] : [OrderStatus.ACCEPTED];
    if (!allowed.includes(order.status)) throw E.badRequest('errors.order.invalidTransition');

    const updated = await this.prisma.$transaction(async (tx) => {
      if (order.status === OrderStatus.ACCEPTED) await this.restoreStock(tx, order);
      if (order.delivery) {
        const cancellable: DeliveryStatus[] = [DeliveryStatus.OPEN, DeliveryStatus.REQUESTED, DeliveryStatus.ASSIGNED];
        if (cancellable.includes(order.delivery.status)) {
          await tx.deliveryRequest.update({
            where: { id: order.delivery.id },
            data: { status: DeliveryStatus.CANCELLED, cancelledAt: new Date(), cancelReason: reason },
          });
        }
      }
      return tx.order.update({
        where: { id },
        data: { status: OrderStatus.CANCELLED, cancelReason: reason, cancelledAt: new Date() },
        include: ORDER_INCLUDE,
      });
    });
    await this.emit(updated, 'order.cancelled', isBuyer ? updated.sellerId : updated.buyerId);
    return this.present(updated, user.id);
  }

  /** Le vendeur (ou son livreur) a pris la route. */
  async ship(seller: AuthUser, id: string) {
    const order = await this.get(id);
    if (order.sellerId !== seller.id) throw E.forbidden();
    if (order.status !== OrderStatus.ACCEPTED || order.deliveryMode === DeliveryMode.PICKUP) throw E.badRequest('errors.order.invalidTransition');
    return this.transition(order, OrderStatus.IN_DELIVERY, 'order.inDelivery', order.buyerId, seller.id);
  }

  async markDelivered(seller: AuthUser, id: string) {
    const order = await this.get(id);
    if (order.sellerId !== seller.id) throw E.forbidden();
    if (order.status !== OrderStatus.IN_DELIVERY) throw E.badRequest('errors.order.invalidTransition');
    return this.transition(order, OrderStatus.DELIVERED, 'order.delivered', order.buyerId, seller.id, { deliveredAt: new Date() });
  }

  /** L'acheteur confirme la réception → commande terminée (et ouverture des avis). */
  async confirm(buyer: AuthUser, id: string) {
    const order = await this.get(id);
    if (order.buyerId !== buyer.id) throw E.forbidden();
    const ok =
      order.status === OrderStatus.DELIVERED ||
      order.status === OrderStatus.IN_DELIVERY ||
      (order.status === OrderStatus.ACCEPTED && order.deliveryMode === DeliveryMode.PICKUP);
    if (!ok) throw E.badRequest('errors.order.invalidTransition');
    return this.complete(order, buyer.id);
  }

  async dispute(buyer: AuthUser, id: string, reason?: string) {
    const order = await this.get(id);
    if (order.buyerId !== buyer.id) throw E.forbidden();
    const allowed: OrderStatus[] = [OrderStatus.IN_DELIVERY, OrderStatus.DELIVERED, OrderStatus.ACCEPTED];
    if (!allowed.includes(order.status)) throw E.badRequest('errors.order.invalidTransition');
    await this.audit.log({ actorId: buyer.id, action: 'order.dispute', entityType: 'Order', entityId: id, metadata: { reason } });
    return this.transition(order, OrderStatus.DISPUTED, 'order.disputed', order.sellerId, buyer.id, { buyerNote: reason ?? order.buyerNote });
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
    if (isBuyer && dto.paymentStatus !== PaymentStatus.PENDING) throw E.forbidden();
    const updated = await this.prisma.order.update({
      where: { id },
      data: { paymentStatus: dto.paymentStatus, paymentReference: dto.paymentReference ?? order.paymentReference },
      include: ORDER_INCLUDE,
    });
    this.realtime.emitToUsers([order.buyerId, order.sellerId], 'order:updated', this.present(updated));
    return this.present(updated, user.id);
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
    return paginate(rows.map((r) => this.present(r, user.id)), total, q.page, q.limit);
  }

  async one(user: AuthUser, id: string) {
    const order = await this.get(id);
    const staff = user.permissions.includes('orders.view_all') || user.roles.includes('SUPER_ADMIN');
    if (order.buyerId !== user.id && order.sellerId !== user.id && !staff) throw E.notFound('errors.order.notFound');
    return this.present(order, user.id);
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
    let updated: OrderRow;
    if (status === OrderStatus.COMPLETED) {
      await this.complete(order, actor.id);
      updated = await this.get(id);
    } else {
      updated = await this.prisma.$transaction(async (tx) => {
        const stockHeld: OrderStatus[] = [OrderStatus.ACCEPTED, OrderStatus.IN_DELIVERY, OrderStatus.DELIVERED, OrderStatus.DISPUTED];
        const releases: OrderStatus[] = [OrderStatus.CANCELLED, OrderStatus.REJECTED];
        if (stockHeld.includes(order.status) && releases.includes(status)) await this.restoreStock(tx, order);
        return tx.order.update({ where: { id }, data: { status, ...(releases.includes(status) ? { cancelledAt: new Date(), cancelReason: note } : {}) }, include: ORDER_INCLUDE });
      });
      this.realtime.emitToUsers([order.buyerId, order.sellerId], 'order:updated', this.present(updated));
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
    for (const o of rows) await this.complete(o, null);
    return rows.length;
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

  // ---------------------------------------------------------------- interne
  private async complete(order: OrderRow, actorId: string | null) {
    const updated = await this.prisma.order.update({
      where: { id: order.id },
      data: {
        status: OrderStatus.COMPLETED,
        completedAt: new Date(),
        deliveredAt: order.deliveredAt ?? new Date(),
        ...(order.paymentMethod === PaymentMethod.CASH_ON_DELIVERY && order.paymentStatus === PaymentStatus.UNPAID
          ? { paymentStatus: PaymentStatus.PAID }
          : {}),
      },
      include: ORDER_INCLUDE,
    });
    await this.emit(updated, 'order.completed', updated.sellerId);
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
    const updated = await this.prisma.order.update({ where: { id: order.id }, data: { status, ...extra }, include: ORDER_INCLUDE });
    await this.emit(updated, key, notifyUserId);
    return this.present(updated, actorId ?? undefined);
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
      listing: { id: o.listing.id, reference: o.listing.reference, title: o.listing.title, thumbUrl: o.listing.images[0]?.thumbUrl ?? null },
      buyer: o.buyer,
      seller: o.seller,
      quantity: o.quantity,
      unitPrice: toNumber(o.unitPrice),
      deliveryFee: toNumber(o.deliveryFee),
      total: toNumber(o.totalAmount),
      currency: o.currencyCode,
      payment: { method: o.paymentMethod, status: o.paymentStatus, reference: o.paymentReference },
      delivery: {
        mode: o.deliveryMode,
        city: o.deliveryCity,
        neighborhood: o.deliveryNeighborhood,
        landmark: o.deliveryLandmark,
        phone: viewerId && (o.buyerId === viewerId || o.sellerId === viewerId) ? o.deliveryPhone : undefined,
        request: o.delivery,
      },
      notes: { buyer: o.buyerNote, seller: o.sellerNote },
      cancelReason: o.cancelReason,
      dates: { createdAt: o.createdAt, acceptedAt: o.acceptedAt, deliveredAt: o.deliveredAt, completedAt: o.completedAt, cancelledAt: o.cancelledAt },
    };
  }
}
