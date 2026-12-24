import { Injectable } from '@nestjs/common';
import { Conversation, ListingStatus, ListingType, Message, MessageType, NotificationType, OfferStatus, OrderStatus, Prisma } from '@prisma/client';
import { PacksService } from '../packs/packs.service';
import { PrismaService } from '../prisma/prisma.service';
import { StatsService } from '../stats/stats.service';
import { ModerationService } from '../moderation/moderation.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { StorageService } from '../storage/storage.service';
import { CurrenciesService } from '../currencies/currencies.service';
import { E } from '../common/errors';
import { IN_PROGRESS_STATUSES, availabilityOf } from '../orders/order.logic';
import { paginate } from '../common/dto/pagination.dto';
import { toNumber } from '../common/utils/decimal.util';
import type { AuthUser } from '../common/types';
import { ListConversationsDto, ListMessagesDto, StartConversationDto } from './dto/messaging.dto';

const PARTY_SELECT = { id: true, displayName: true, avatarUrl: true, ratingAvg: true, ratingCount: true, lastSeenAt: true, phoneVerifiedAt: true } as const;

const CONVERSATION_INCLUDE = {
  buyer: { select: PARTY_SELECT },
  seller: { select: PARTY_SELECT },
  listing: {
    select: {
      id: true, title: true, status: true, type: true, priceAmount: true, currencyCode: true, reference: true,
      category: { select: { slug: true, parent: { select: { slug: true } } } },
      images: { orderBy: { position: 'asc' }, take: 1, select: { thumbUrl: true } },
      orders: {
        where: { status: { notIn: [OrderStatus.CANCELLED, OrderStatus.REJECTED] } },
        orderBy: { createdAt: 'desc' },
        select: { id: true, status: true, buyerId: true },
      },
    },
  },
} satisfies Prisma.ConversationInclude;

type ConversationWithParties = Prisma.ConversationGetPayload<{ include: typeof CONVERSATION_INCLUDE }>;

@Injectable()
export class MessagingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly moderation: ModerationService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
    private readonly storage: StorageService,
    private readonly currencies: CurrenciesService,
    private readonly stats: StatsService,
    private readonly packs: PacksService,
  ) {}

  // ---------------------------------------------------------------- conversations
  /** `silent` : pas de notification « nouveau message » (l'appelant envoie sa propre notification). */
  async start(user: AuthUser, dto: StartConversationDto, opts: { silent?: boolean } = {}) {
    let sellerId: string;
    let listingId: string | null = null;
    if (dto.listingId) {
      const listing = await this.prisma.listing.findFirst({ where: { id: dto.listingId, deletedAt: null } });
      if (!listing) throw E.badRequest('errors.listing.notActive');
      // vendue ou retirée : seuls ceux qui ont déjà un échange ou une commande peuvent encore écrire
      if (listing.status !== ListingStatus.ACTIVE) {
        const [talk, order] = await Promise.all([
          this.prisma.conversation.count({ where: { listingId: listing.id, buyerId: user.id } }),
          this.prisma.order.count({ where: { listingId: listing.id, buyerId: user.id } }),
        ]);
        if (!talk && !order) throw E.badRequest('errors.listing.notActive');
      }
      if (!listing.allowMessages) throw E.forbidden('errors.message.notAllowed');
      if (listing.sellerId === user.id) throw E.badRequest('errors.listing.ownListing');
      // nouvelle conversation : seulement dans son pays (une conversation déjà ouverte reste utilisable)
      if (!(await this.prisma.conversation.findUnique({ where: { listingId_buyerId: { listingId: listing.id, buyerId: user.id } } }))) {
        await this.packs.assertSameCountry(user.id, listing.countryCode);
      }
      sellerId = listing.sellerId;
      listingId = listing.id;
    } else if (dto.recipientId) {
      if (dto.recipientId === user.id) throw E.badRequest('errors.user.cannotTargetSelf');
      const recipient = await this.prisma.user.findUnique({ where: { id: dto.recipientId }, select: { id: true, status: true } });
      if (!recipient || recipient.status !== 'ACTIVE') throw E.notFound('errors.user.notFound');
      sellerId = recipient.id;
    } else {
      throw E.badRequest('errors.common.validation');
    }
    await this.assertNotBlocked(user.id, sellerId);

    let conversation = listingId
      ? await this.prisma.conversation.findUnique({ where: { listingId_buyerId: { listingId, buyerId: user.id } } })
      : await this.prisma.conversation.findFirst({
          where: {
            listingId: null,
            OR: [
              { buyerId: user.id, sellerId },
              { buyerId: sellerId, sellerId: user.id },
            ],
          },
        });
    if (!conversation) {
      conversation = await this.prisma.conversation.create({ data: { listingId, buyerId: user.id, sellerId } });
      if (listingId) {
        await this.prisma.listing.update({ where: { id: listingId }, data: { contactCount: { increment: 1 } } });
        this.stats.track(listingId, 'contacts');
      }
    }
    const message = await this.post(user, conversation, MessageType.TEXT, { body: dto.body }, !opts.silent);
    return { conversationId: conversation.id, message };
  }

  async list(user: AuthUser, q: ListConversationsDto) {
    const archived = q.archived ?? false;
    const where: Prisma.ConversationWhereInput = {
      OR: [
        { buyerId: user.id, buyerArchived: archived },
        { sellerId: user.id, sellerArchived: archived },
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.conversation.findMany({
        where,
        orderBy: { lastMessageAt: 'desc' },
        skip: (q.page - 1) * q.limit,
        take: q.limit,
        include: CONVERSATION_INCLUDE,
      }),
      this.prisma.conversation.count({ where }),
    ]);
    return paginate(rows.map((c) => this.presentConversation(c, user.id)), total, q.page, q.limit);
  }

  /** Une conversation (ouverture depuis une notification push, même si elle est ancienne). */
  async get(user: AuthUser, conversationId: string) {
    await this.member(user.id, conversationId);
    const c = await this.prisma.conversation.findUniqueOrThrow({ where: { id: conversationId }, include: CONVERSATION_INCLUDE });
    return this.presentConversation(c, user.id);
  }

  private presentConversation(c: ConversationWithParties, userId: string) {
    const iAmBuyer = c.buyerId === userId;
    const { phoneVerifiedAt, ...other } = iAmBuyer ? c.seller : c.buyer;
    const orders = c.listing?.orders ?? [];
    const order = orders.find((o) => o.buyerId === c.buyerId);
    return {
      id: c.id,
      role: iAmBuyer ? 'BUYER' : 'SELLER',
      other: { ...other, phoneVerified: Boolean(phoneVerifiedAt), isOnline: this.realtime.isOnline(other.id) },
      listing: c.listing
        ? {
            id: c.listing.id,
            reference: c.listing.reference,
            title: c.listing.title,
            status: c.listing.status,
            availability: availabilityOf(c.listing.status, orders.filter((o) => IN_PROGRESS_STATUSES.includes(o.status)).length),
            type: c.listing.type,
            // catégorie racine (immobilier, emploi…) : sert aux réponses rapides adaptées
            rootCategorySlug: c.listing.category.parent?.slug ?? c.listing.category.slug,
            price: toNumber(c.listing.priceAmount) === null ? null : { amount: toNumber(c.listing.priceAmount), currency: c.listing.currencyCode },
            thumbUrl: c.listing.images[0]?.thumbUrl ?? null,
          }
        : null,
      /** commande de l'acheteur de cette conversation (les messages rapides s'y adaptent) */
      order: order ? { id: order.id, status: order.status } : null,
      lastMessage: c.lastMessage,
      lastMessageAt: c.lastMessageAt,
      unread: iAmBuyer ? c.buyerUnread : c.sellerUnread,
    };
  }

  async messages(user: AuthUser, conversationId: string, q: ListMessagesDto) {
    const conv = await this.member(user.id, conversationId);
    let cursorDate: Date | undefined;
    if (q.before) {
      const ref = await this.prisma.message.findFirst({ where: { id: q.before, conversationId }, select: { createdAt: true } });
      cursorDate = ref?.createdAt;
    }
    const rows = await this.prisma.message.findMany({
      where: { conversationId, deletedAt: null, ...(cursorDate ? { createdAt: { lt: cursorDate } } : {}) },
      orderBy: { createdAt: 'desc' },
      take: q.limit + 1,
    });
    const hasMore = rows.length > q.limit;
    const items = rows.slice(0, q.limit).reverse().map((m) => this.present(m, user.id));
    await this.markRead(user, conv.id);
    return { items, hasMore, nextCursor: hasMore ? items[0]?.id : null };
  }

  async send(user: AuthUser, conversationId: string, body: string) {
    const conv = await this.member(user.id, conversationId);
    await this.assertNotBlocked(conv.buyerId, conv.sellerId);
    return this.post(user, conv, MessageType.TEXT, { body });
  }

  async sendImage(user: AuthUser, conversationId: string, file?: Express.Multer.File) {
    if (!file) throw E.badRequest('errors.upload.missing');
    const conv = await this.member(user.id, conversationId);
    await this.assertNotBlocked(conv.buyerId, conv.sellerId);
    const img = await this.storage.saveImage(file.buffer, `messages/${conversationId}`, 1280);
    return this.post(user, conv, MessageType.IMAGE, { attachmentUrl: img.url });
  }

  // ---------------------------------------------------------------- offres de prix
  async makeOffer(user: AuthUser, conversationId: string, amount: number, note?: string) {
    const conv = await this.member(user.id, conversationId);
    if (conv.buyerId !== user.id || !conv.listingId) throw E.badRequest('errors.message.offerInvalid');
    const listing = await this.prisma.listing.findUnique({ where: { id: conv.listingId } });
    if (!listing || listing.status !== ListingStatus.ACTIVE) throw E.badRequest('errors.listing.notActive');
    // on ne « propose pas un prix » sur une demande : celui qui répond est le vendeur
    if (listing.type === ListingType.WANTED) throw E.badRequest('errors.message.offerInvalid');
    await this.assertNotBlocked(conv.buyerId, conv.sellerId);
    const message = await this.post(user, conv, MessageType.OFFER, {
      body: note ?? null,
      offerAmount: new Prisma.Decimal(this.currencies.round(amount, listing.currencyCode)),
      offerCurrency: listing.currencyCode,
      offerStatus: OfferStatus.PENDING,
    }, false);
    await this.notifications.notify({
      userId: conv.sellerId,
      type: NotificationType.OFFER,
      key: 'offer.new',
      params: { name: await this.displayName(user.id), amount: `${amount} ${listing.currencyCode}`, listing: listing.title },
      data: { conversationId, messageId: message.id, listingId: listing.id },
    });
    return message;
  }

  async respondOffer(user: AuthUser, messageId: string, accept: boolean) {
    const msg = await this.prisma.message.findUnique({ where: { id: messageId }, include: { conversation: { include: { listing: true } } } });
    if (!msg || msg.type !== MessageType.OFFER || msg.offerStatus !== OfferStatus.PENDING) throw E.badRequest('errors.message.offerInvalid');
    if (msg.conversation.sellerId !== user.id) throw E.forbidden();
    // accepter un prix sur un article déjà vendu promettrait un achat impossible
    if (accept && msg.conversation.listing && msg.conversation.listing.status !== ListingStatus.ACTIVE) throw E.badRequest('errors.listing.notActive');
    const status = accept ? OfferStatus.ACCEPTED : OfferStatus.DECLINED;
    // une seule offre acceptée à la fois : les autres offres en attente sont refusées
    if (accept) {
      await this.prisma.message.updateMany({
        where: { conversationId: msg.conversationId, type: MessageType.OFFER, offerStatus: OfferStatus.PENDING, NOT: { id: messageId } },
        data: { offerStatus: OfferStatus.DECLINED },
      });
    }
    const updated = await this.prisma.message.update({ where: { id: messageId }, data: { offerStatus: status } });
    this.realtime.emitToUsers([msg.conversation.buyerId, msg.conversation.sellerId], 'message:updated', this.present(updated));
    await this.notifications.notify({
      userId: msg.conversation.buyerId,
      type: NotificationType.OFFER,
      key: accept ? 'offer.accepted' : 'offer.declined',
      params: { listing: msg.conversation.listing?.title ?? '' },
      data: { conversationId: msg.conversationId, messageId, listingId: msg.conversation.listingId },
    });
    return this.present(updated, user.id);
  }

  // ---------------------------------------------------------------- lecture / archivage
  async markRead(user: AuthUser, conversationId: string) {
    const conv = await this.member(user.id, conversationId);
    const iAmBuyer = conv.buyerId === user.id;
    const res = await this.prisma.message.updateMany({
      where: { conversationId, senderId: { not: user.id }, readAt: null },
      data: { readAt: new Date() },
    });
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: iAmBuyer ? { buyerUnread: 0 } : { sellerUnread: 0 },
    });
    if (res.count) {
      this.realtime.emitToUser(iAmBuyer ? conv.sellerId : conv.buyerId, 'conversation:read', { conversationId, readerId: user.id, at: new Date() });
    }
    return { read: res.count };
  }

  async archive(user: AuthUser, conversationId: string, archived: boolean) {
    const conv = await this.member(user.id, conversationId);
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: conv.buyerId === user.id ? { buyerArchived: archived } : { sellerArchived: archived },
    });
    return { archived };
  }

  // ---------------------------------------------------------------- interne
  private async post(
    user: AuthUser,
    conv: Conversation,
    type: MessageType,
    data: Partial<Pick<Message, 'body' | 'attachmentUrl' | 'offerAmount' | 'offerCurrency' | 'offerStatus'>>,
    notify = true,
  ) {
    const body = data.body?.trim() ?? null;
    if (type === MessageType.TEXT && !body) throw E.badRequest('errors.message.empty');
    let isFlagged = false;
    if (body) {
      const mod = await this.moderation.check(body);
      if (mod.action === 'REJECT') throw E.badRequest('errors.listing.bannedContent', undefined, mod.matches);
      isFlagged = mod.action === 'FLAG';
    }
    const iAmBuyer = conv.buyerId === user.id;
    const recipientId = iAmBuyer ? conv.sellerId : conv.buyerId;
    const preview = type === MessageType.IMAGE ? '📷' : type === MessageType.OFFER ? `💰 ${toNumber(data.offerAmount ?? null)} ${data.offerCurrency}` : body!.slice(0, 120);

    const [message] = await this.prisma.$transaction([
      this.prisma.message.create({
        data: { conversationId: conv.id, senderId: user.id, type, isFlagged, ...data, body },
      }),
      this.prisma.conversation.update({
        where: { id: conv.id },
        data: {
          lastMessage: preview,
          lastMessageAt: new Date(),
          ...(iAmBuyer ? { sellerUnread: { increment: 1 }, sellerArchived: false } : { buyerUnread: { increment: 1 }, buyerArchived: false }),
        },
      }),
    ]);
    const payload = { conversationId: conv.id, message: this.present(message) };
    this.realtime.emitToUsers([recipientId, user.id], 'message:new', payload);

    if (notify) {
      // Hors ligne : notification dans la cloche + push.
      // En ligne : push uniquement (l'application masque la bannière si la conversation est déjà ouverte).
      const online = this.realtime.isOnline(recipientId);
      await this.notifications.notify({
        userId: recipientId,
        type: NotificationType.MESSAGE,
        key: 'message.new',
        params: { name: await this.displayName(user.id), preview },
        data: { conversationId: conv.id, ...(conv.listingId ? { listingId: conv.listingId } : {}) },
        persist: !online,
      });
    }
    return this.present(message, user.id);
  }

  private present(m: Message, viewerId?: string) {
    return {
      id: m.id,
      conversationId: m.conversationId,
      senderId: m.senderId,
      isMine: viewerId ? m.senderId === viewerId : undefined,
      type: m.type,
      body: m.body,
      attachmentUrl: m.attachmentUrl,
      offer: m.type === MessageType.OFFER ? { amount: toNumber(m.offerAmount), currency: m.offerCurrency, status: m.offerStatus } : null,
      readAt: m.readAt,
      createdAt: m.createdAt,
    };
  }

  private async member(userId: string, conversationId: string): Promise<Conversation> {
    const conv = await this.prisma.conversation.findUnique({ where: { id: conversationId } });
    if (!conv || (conv.buyerId !== userId && conv.sellerId !== userId)) throw E.notFound('errors.message.conversationNotFound');
    return conv;
  }

  private async assertNotBlocked(a: string, b: string): Promise<void> {
    const block = await this.prisma.userBlock.findFirst({
      where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] },
    });
    if (block) throw E.forbidden('errors.message.blocked');
  }

  private async displayName(userId: string): Promise<string> {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { displayName: true } });
    return u?.displayName ?? '';
  }
}
