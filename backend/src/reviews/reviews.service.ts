import { Injectable } from '@nestjs/common';
import { DeliveryStatus, NotificationType, OrderStatus, Prisma, ReviewContext } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ModerationService } from '../moderation/moderation.service';
import { AuditService } from '../audit/audit.service';
import { E } from '../common/errors';
import { paginate, skipTake } from '../common/dto/pagination.dto';
import type { AuthUser } from '../common/types';
import { AdminReviewsDto, CreateReviewDto, ListReviewsDto } from './dto/reviews.dto';

const REVIEW_INCLUDE = {
  author: { select: { id: true, displayName: true, avatarUrl: true } },
  listing: { select: { id: true, title: true } },
} satisfies Prisma.ReviewInclude;

/**
 * Avis à étoiles entre acheteurs, vendeurs et livreurs.
 * Anti-faux avis : un avis n'est possible qu'après une vraie interaction
 * (commande terminée, livraison effectuée, ou conversation réciproque sur une annonce).
 */
@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly moderation: ModerationService,
    private readonly audit: AuditService,
  ) {}

  async create(author: AuthUser, dto: CreateReviewDto) {
    if (dto.targetUserId === author.id) throw E.badRequest('errors.user.cannotTargetSelf');
    const sourceKey = await this.assertEligible(author.id, dto);
    if (await this.prisma.review.findUnique({ where: { authorId_targetId_sourceKey: { authorId: author.id, targetId: dto.targetUserId, sourceKey } } })) {
      throw E.conflict('errors.review.alreadyExists');
    }
    const mod = dto.comment ? await this.moderation.check(dto.comment) : { action: 'NONE' as const, matches: [] };
    if (mod.action === 'REJECT') throw E.badRequest('errors.listing.bannedContent', undefined, mod.matches);

    const review = await this.prisma.review.create({
      data: {
        authorId: author.id,
        targetId: dto.targetUserId,
        context: dto.context,
        sourceKey,
        orderId: dto.orderId,
        deliveryId: dto.deliveryId,
        listingId: dto.listingId,
        rating: dto.rating,
        comment: dto.comment?.trim(),
        isHidden: mod.action === 'FLAG',
      },
      include: REVIEW_INCLUDE,
    });
    await this.recompute(dto.targetUserId);
    const authorRow = await this.prisma.user.findUnique({ where: { id: author.id }, select: { displayName: true } });
    await this.notifications.notify({
      userId: dto.targetUserId,
      type: NotificationType.REVIEW,
      key: 'review.new',
      params: { name: authorRow?.displayName ?? '', rating: dto.rating },
      data: { reviewId: review.id },
    });
    return review;
  }

  /** Avis que l'utilisateur peut encore laisser (écran "À noter"). */
  async pending(userId: string) {
    const [orders, deliveries, existing, hired] = await Promise.all([
      this.prisma.order.findMany({
        where: { status: OrderStatus.COMPLETED, OR: [{ buyerId: userId }, { sellerId: userId }] },
        select: { id: true, reference: true, buyerId: true, sellerId: true, listing: { select: { title: true } } },
        orderBy: { completedAt: 'desc' },
        take: 50,
      }),
      this.prisma.deliveryRequest.findMany({
        where: { status: DeliveryStatus.DELIVERED, requesterId: userId, courierId: { not: null } },
        select: { id: true, reference: true, courier: { select: { userId: true } } },
        orderBy: { deliveredAt: 'desc' },
        take: 50,
      }),
      this.prisma.review.findMany({ where: { authorId: userId }, select: { sourceKey: true, targetId: true } }),
      this.prisma.proRequestTarget.findMany({
        where: { status: 'HIRED', request: { clientId: userId } },
        select: { id: true, proUserId: true, request: { select: { reference: true, title: true } } },
        orderBy: { hiredAt: 'desc' },
        take: 50,
      }),
    ]);
    const done = new Set(existing.map((r) => `${r.sourceKey}|${r.targetId}`));
    const items: { sourceType: string; sourceId: string; reference: string; targetUserId: string; context: ReviewContext; title?: string }[] = [];
    for (const o of orders) {
      const iAmBuyer = o.buyerId === userId;
      const target = iAmBuyer ? o.sellerId : o.buyerId;
      if (!done.has(`order:${o.id}|${target}`)) {
        items.push({ sourceType: 'order', sourceId: o.id, reference: o.reference, targetUserId: target, context: iAmBuyer ? ReviewContext.SELLER : ReviewContext.BUYER, title: o.listing.title });
      }
    }
    for (const d of deliveries) {
      if (d.courier && !done.has(`delivery:${d.id}|${d.courier.userId}`)) {
        items.push({ sourceType: 'delivery', sourceId: d.id, reference: d.reference, targetUserId: d.courier.userId, context: ReviewContext.COURIER });
      }
    }
    for (const h of hired) {
      if (!done.has(`pro:${h.id}|${h.proUserId}`)) {
        items.push({ sourceType: 'pro', sourceId: h.id, reference: h.request.reference, targetUserId: h.proUserId, context: ReviewContext.PRO, title: h.request.title });
      }
    }
    return items;
  }

  async forUser(userId: string, q: ListReviewsDto) {
    const where: Prisma.ReviewWhereInput = { targetId: userId, isHidden: false, ...(q.context ? { context: q.context } : {}) };
    const [rows, total, agg] = await Promise.all([
      this.prisma.review.findMany({ where, include: REVIEW_INCLUDE, orderBy: { createdAt: 'desc' }, ...skipTake(q) }),
      this.prisma.review.count({ where }),
      this.prisma.review.aggregate({ where, _avg: { rating: true } }),
    ]);
    return { ...paginate(rows, total, q.page, q.limit), average: Math.round((agg._avg.rating ?? 0) * 10) / 10 };
  }

  async reply(user: AuthUser, id: string, reply: string) {
    const review = await this.prisma.review.findUnique({ where: { id } });
    if (!review) throw E.notFound('errors.review.notFound');
    if (review.targetId !== user.id) throw E.forbidden();
    if (review.reply) throw E.conflict('errors.review.alreadyReplied');
    return this.prisma.review.update({ where: { id }, data: { reply: reply.trim(), repliedAt: new Date() }, include: REVIEW_INCLUDE });
  }

  // ---------------------------------------------------------------- admin
  async adminList(q: AdminReviewsDto) {
    const where: Prisma.ReviewWhereInput = {
      ...(q.hidden !== undefined ? { isHidden: q.hidden } : {}),
      ...(q.targetId ? { targetId: q.targetId } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.review.findMany({
        where,
        include: { ...REVIEW_INCLUDE, target: { select: { id: true, displayName: true } } },
        orderBy: { createdAt: 'desc' },
        ...skipTake(q),
      }),
      this.prisma.review.count({ where }),
    ]);
    return paginate(rows, total, q.page, q.limit);
  }

  async setHidden(actor: AuthUser, id: string, hidden: boolean) {
    const review = await this.prisma.review.update({ where: { id }, data: { isHidden: hidden } });
    await this.recompute(review.targetId);
    await this.audit.log({ actorId: actor.id, action: hidden ? 'review.hide' : 'review.unhide', entityType: 'Review', entityId: id });
    return review;
  }

  // ---------------------------------------------------------------- interne
  private async assertEligible(authorId: string, dto: CreateReviewDto): Promise<string> {
    if (dto.orderId) {
      const o = await this.prisma.order.findUnique({ where: { id: dto.orderId } });
      const done: OrderStatus[] = [OrderStatus.COMPLETED, OrderStatus.DELIVERED];
      if (!o || !done.includes(o.status)) throw E.forbidden('errors.review.notEligible');
      const ok =
        (dto.context === ReviewContext.SELLER && o.buyerId === authorId && o.sellerId === dto.targetUserId) ||
        (dto.context === ReviewContext.BUYER && o.sellerId === authorId && o.buyerId === dto.targetUserId);
      if (!ok) throw E.forbidden('errors.review.notEligible');
      dto.listingId = o.listingId;
      return `order:${o.id}`;
    }
    if (dto.deliveryId) {
      const d = await this.prisma.deliveryRequest.findUnique({ where: { id: dto.deliveryId }, include: { courier: true, order: true } });
      if (!d || d.status !== DeliveryStatus.DELIVERED || !d.courier || dto.context !== ReviewContext.COURIER) throw E.forbidden('errors.review.notEligible');
      const isClient = d.requesterId === authorId || d.order?.buyerId === authorId;
      if (!isClient || d.courier.userId !== dto.targetUserId) throw E.forbidden('errors.review.notEligible');
      return `delivery:${d.id}`;
    }
    if (dto.proTargetId) {
      // avis sur un artisan : seulement par le client qui l'a retenu pour sa demande
      const t = await this.prisma.proRequestTarget.findUnique({ where: { id: dto.proTargetId }, include: { request: { select: { clientId: true } } } });
      if (!t || t.status !== 'HIRED' || t.request.clientId !== authorId || t.proUserId !== dto.targetUserId || dto.context !== ReviewContext.PRO) {
        throw E.forbidden('errors.review.notEligible');
      }
      return `pro:${t.id}`;
    }
    if (dto.listingId) {
      const conv = await this.prisma.conversation.findFirst({
        where: {
          listingId: dto.listingId,
          OR: [
            { buyerId: authorId, sellerId: dto.targetUserId },
            { buyerId: dto.targetUserId, sellerId: authorId },
          ],
        },
      });
      if (!conv) throw E.forbidden('errors.review.notEligible');
      const expected = conv.buyerId === authorId ? ReviewContext.SELLER : ReviewContext.BUYER;
      if (dto.context !== expected) throw E.forbidden('errors.review.notEligible');
      const minHours = await this.settings.number('reviews.minConversationAgeHours');
      if (Date.now() - conv.createdAt.getTime() < minHours * 3_600_000) throw E.forbidden('errors.review.notEligible');
      const senders = await this.prisma.message.groupBy({ by: ['senderId'], where: { conversationId: conv.id } });
      if (senders.length < 2) throw E.forbidden('errors.review.notEligible'); // échange réciproque obligatoire
      return `listing:${dto.listingId}`;
    }
    throw E.forbidden('errors.review.notEligible');
  }

  /** Recalcule les moyennes (profil + profil livreur + fiche artisan). */
  private async recompute(userId: string): Promise<void> {
    const [all, courier, pro] = await Promise.all([
      this.prisma.review.aggregate({ where: { targetId: userId, isHidden: false }, _avg: { rating: true }, _count: { _all: true } }),
      this.prisma.review.aggregate({ where: { targetId: userId, isHidden: false, context: ReviewContext.COURIER }, _avg: { rating: true }, _count: { _all: true } }),
      this.prisma.review.aggregate({ where: { targetId: userId, isHidden: false, context: ReviewContext.PRO }, _avg: { rating: true }, _count: { _all: true } }),
    ]);
    await this.prisma.user.update({ where: { id: userId }, data: { ratingAvg: all._avg.rating ?? 0, ratingCount: all._count._all } });
    await this.prisma.courierProfile.updateMany({ where: { userId }, data: { ratingAvg: courier._avg.rating ?? 0, ratingCount: courier._count._all } });
    await this.prisma.proProfile.updateMany({ where: { userId }, data: { ratingAvg: pro._avg.rating ?? 0, ratingCount: pro._count._all } });
  }
}
