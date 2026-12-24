import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ListingStatus, NotificationType, Prisma, PriceUnit, RentalBookingStatus } from '@prisma/client';
import { ClusterLockService } from '../prisma/cluster-lock.service';
import { PrismaService } from '../prisma/prisma.service';
import { CategoriesService } from '../categories/categories.service';
import { CurrenciesService } from '../currencies/currencies.service';
import { NotificationsService } from '../notifications/notifications.service';
import { E } from '../common/errors';
import { humanReference } from '../common/utils/crypto.util';
import type { AuthUser } from '../common/types';
import { CreateRentalBlockDto, CreateRentalBookingDto, QuoteQueryDto, UpsertRentalOfferDto } from './dto/rentals.dto';
import { daysBetween, formatDay, overlaps, parseDay, quoteRental, ratesProblem, today } from './rental.logic';

/** Catégorie racine des annonces de location de véhicules (et ses sous-catégories éventuelles). */
export const RENTAL_CATEGORY_SLUG = 'location-vehicules';
/** Une demande sans réponse du propriétaire expire après 48 h. */
const PENDING_TTL_MS = 48 * 3_600_000;

const num = (v: Prisma.Decimal | number | null | undefined): number | null => (v === null || v === undefined ? null : Number(v));

type OfferRow = Prisma.RentalOfferGetPayload<object>;
type ListingForRental = { id: string; reference: string; title: string; sellerId: string; status: ListingStatus; currencyCode: string; categoryId: string; deletedAt: Date | null };

@Injectable()
export class RentalsService {
  private readonly logger = new Logger(RentalsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly categories: CategoriesService,
    private readonly currencies: CurrenciesService,
    private readonly notifications: NotificationsService,
    @Optional() private readonly lock?: ClusterLockService,
  ) {}

  // ------------------------------------------------------------ utilitaires
  private async listingOf(idOrRef: string): Promise<ListingForRental> {
    const l = await this.prisma.listing.findFirst({
      where: { OR: [{ id: idOrRef }, { reference: idOrRef.toUpperCase() }], deletedAt: null },
      select: { id: true, reference: true, title: true, sellerId: true, status: true, currencyCode: true, categoryId: true, deletedAt: true },
    });
    if (!l) throw E.notFound('errors.listing.notFound');
    return l;
  }

  private presentOffer(o: OfferRow, currency: string) {
    return {
      currency,
      pricePerDay: Number(o.pricePerDay),
      pricePerWeek: num(o.pricePerWeek),
      pricePerMonth: num(o.pricePerMonth),
      securityDeposit: num(o.securityDeposit),
      minDays: o.minDays,
      maxDays: o.maxDays,
      withDriver: o.withDriver,
      mileageLimitKm: o.mileageLimitKm,
      pickupNote: o.pickupNote,
      instantBooking: o.instantBooking,
      isActive: o.isActive,
    };
  }

  /** Dates déjà prises : locations confirmées et dates bloquées par le propriétaire (sans aucune information sur le locataire). */
  private async busyRanges(listingId: string, tx: Prisma.TransactionClient | PrismaService = this.prisma) {
    const from = today();
    const [bookings, blocks] = await Promise.all([
      tx.rentalBooking.findMany({
        where: { listingId, status: RentalBookingStatus.ACCEPTED, endDate: { gt: from } },
        select: { startDate: true, endDate: true },
      }),
      tx.rentalBlock.findMany({ where: { listingId, endDate: { gt: from } }, select: { startDate: true, endDate: true } }),
    ]);
    return [...bookings.map((b) => ({ ...b, kind: 'booked' as const })), ...blocks.map((b) => ({ ...b, kind: 'blocked' as const }))].sort(
      (a, b) => a.startDate.getTime() - b.startDate.getTime(),
    );
  }

  private parseRange(q: QuoteQueryDto): { start: Date; end: Date; days: number } {
    const start = parseDay(q.start);
    const end = parseDay(q.end);
    if (!start || !end) throw E.badRequest('errors.rental.datesInvalid');
    if (start.getTime() < today().getTime()) throw E.badRequest('errors.rental.startInPast');
    const days = daysBetween(start, end);
    if (days < 1) throw E.badRequest('errors.rental.endBeforeStart');
    return { start, end, days };
  }

  private async activeOffer(idOrRef: string) {
    const listing = await this.listingOf(idOrRef);
    const offer = await this.prisma.rentalOffer.findUnique({ where: { listingId: listing.id } });
    if (!offer) throw E.notFound('errors.rental.offerMissing');
    return { listing, offer };
  }

  private assertBookable(listing: ListingForRental, offer: OfferRow, days: number): void {
    if (listing.status !== ListingStatus.ACTIVE || !offer.isActive) throw E.badRequest('errors.rental.unavailable');
    if (days < offer.minDays) throw E.badRequest('errors.rental.tooShort', { min: offer.minDays });
    if (days > offer.maxDays) throw E.badRequest('errors.rental.tooLong', { max: offer.maxDays });
  }

  private quoteFor(offer: OfferRow, days: number) {
    return quoteRental(days, { perDay: Number(offer.pricePerDay), perWeek: num(offer.pricePerWeek), perMonth: num(offer.pricePerMonth) });
  }

  private notify(userId: string, key: string, params: Record<string, string | number>, data: Record<string, unknown>): void {
    void this.notifications.notify({ userId, type: NotificationType.ORDER, key, params, data });
  }

  // ------------------------------------------------------------ propriétaire : conditions de location
  async upsertOffer(user: AuthUser, listingId: string, dto: UpsertRentalOfferDto) {
    const listing = await this.listingOf(listingId);
    if (listing.sellerId !== user.id) throw E.forbidden();
    const root = await this.categories.getBySlug(RENTAL_CATEGORY_SLUG).catch(() => null);
    const allowed = root ? await this.categories.descendantIds(root.id) : [];
    if (!allowed.includes(listing.categoryId)) throw E.badRequest('errors.rental.categoryInvalid');

    const existing = await this.prisma.rentalOffer.findUnique({ where: { listingId: listing.id } });
    const perWeek = dto.pricePerWeek === undefined ? num(existing?.pricePerWeek) : dto.pricePerWeek;
    const perMonth = dto.pricePerMonth === undefined ? num(existing?.pricePerMonth) : dto.pricePerMonth;
    const minDays = dto.minDays ?? existing?.minDays ?? 1;
    const maxDays = dto.maxDays ?? existing?.maxDays ?? 90;
    const problem = ratesProblem({ perDay: dto.pricePerDay, perWeek, perMonth, minDays, maxDays });
    if (problem) throw E.badRequest(problem);

    const data = {
      pricePerDay: dto.pricePerDay,
      pricePerWeek: perWeek,
      pricePerMonth: perMonth,
      securityDeposit: dto.securityDeposit === undefined ? existing?.securityDeposit ?? null : dto.securityDeposit,
      minDays,
      maxDays,
      withDriver: dto.withDriver ?? existing?.withDriver ?? false,
      mileageLimitKm: dto.mileageLimitKm === undefined ? existing?.mileageLimitKm ?? null : dto.mileageLimitKm,
      pickupNote: dto.pickupNote === undefined ? existing?.pickupNote ?? null : dto.pickupNote?.trim() || null,
      instantBooking: dto.instantBooking ?? existing?.instantBooking ?? false,
      isActive: dto.isActive ?? existing?.isActive ?? true,
    };
    const priceInPivot = await this.currencies.toPivot(dto.pricePerDay, listing.currencyCode);
    const [offer] = await this.prisma.$transaction([
      this.prisma.rentalOffer.upsert({ where: { listingId: listing.id }, create: { listingId: listing.id, ...data }, update: data }),
      // la carte de l'annonce affiche « à partir de … / jour » : le prix de l'annonce suit le tarif journalier
      this.prisma.listing.update({ where: { id: listing.id }, data: { priceAmount: dto.pricePerDay, priceInPivot, priceUnit: PriceUnit.PER_DAY } }),
    ]);
    return this.presentOffer(offer, listing.currencyCode);
  }

  /** Conditions + calendrier, pour le propriétaire (édition) comme pour les visiteurs (réservation). */
  async publicOffer(idOrRef: string) {
    const listing = await this.listingOf(idOrRef);
    const offer = await this.prisma.rentalOffer.findUnique({ where: { listingId: listing.id } });
    if (!offer || !offer.isActive || listing.status !== ListingStatus.ACTIVE) return { offer: null, busy: [] };
    const busy = await this.busyRanges(listing.id);
    return {
      offer: this.presentOffer(offer, listing.currencyCode),
      busy: busy.map((b) => ({ start: formatDay(b.startDate), end: formatDay(b.endDate), kind: b.kind })),
    };
  }

  async ownerOffer(user: AuthUser, listingId: string) {
    const listing = await this.listingOf(listingId);
    if (listing.sellerId !== user.id) throw E.forbidden();
    const offer = await this.prisma.rentalOffer.findUnique({ where: { listingId: listing.id } });
    const blocks = await this.prisma.rentalBlock.findMany({ where: { listingId: listing.id, endDate: { gt: today() } }, orderBy: { startDate: 'asc' } });
    return {
      offer: offer ? this.presentOffer(offer, listing.currencyCode) : null,
      blocks: blocks.map((b) => ({ id: b.id, start: formatDay(b.startDate), end: formatDay(b.endDate), note: b.note })),
    };
  }

  // ------------------------------------------------------------ devis
  async quote(idOrRef: string, q: QuoteQueryDto) {
    const { listing, offer } = await this.activeOffer(idOrRef);
    const { start, end, days } = this.parseRange(q);
    this.assertBookable(listing, offer, days);
    const busy = await this.busyRanges(listing.id);
    const available = !busy.some((b) => overlaps(start, end, b.startDate, b.endDate));
    return { available, currency: listing.currencyCode, start: q.start, end: q.end, securityDeposit: num(offer.securityDeposit), ...this.quoteFor(offer, days) };
  }

  // ------------------------------------------------------------ locataire : demande de réservation
  async book(user: AuthUser, idOrRef: string, dto: CreateRentalBookingDto) {
    const { listing, offer } = await this.activeOffer(idOrRef);
    if (listing.sellerId === user.id) throw E.badRequest('errors.rental.ownListing');
    const { start, end, days } = this.parseRange(dto);
    this.assertBookable(listing, offer, days);
    const q = this.quoteFor(offer, days);
    const status = offer.instantBooking ? RentalBookingStatus.ACCEPTED : RentalBookingStatus.PENDING;

    const booking = await this.prisma.$transaction(async (tx) => {
      // verrou sur l'offre : deux demandes simultanées sur les mêmes dates ne peuvent pas toutes deux être confirmées
      await tx.$queryRaw`SELECT "id" FROM "RentalOffer" WHERE "listingId" = ${listing.id} FOR UPDATE`;
      const busy = await this.busyRanges(listing.id, tx);
      if (busy.some((b) => overlaps(start, end, b.startDate, b.endDate))) throw E.conflict('errors.rental.datesTaken');
      const mine = await tx.rentalBooking.findFirst({
        where: { listingId: listing.id, renterId: user.id, status: { in: [RentalBookingStatus.PENDING, RentalBookingStatus.ACCEPTED] }, startDate: { lt: end }, endDate: { gt: start } },
        select: { id: true },
      });
      if (mine) throw E.conflict('errors.rental.alreadyRequested');
      const pending = await tx.rentalBooking.count({ where: { renterId: user.id, status: RentalBookingStatus.PENDING } });
      if (pending >= 10) throw E.tooMany('errors.rental.tooManyPending');
      return tx.rentalBooking.create({
        data: {
          reference: humanReference('LOC', 6),
          listingId: listing.id,
          renterId: user.id,
          ownerId: listing.sellerId,
          startDate: start,
          endDate: end,
          days,
          currencyCode: listing.currencyCode,
          totalAmount: q.total,
          securityDeposit: offer.securityDeposit,
          breakdown: { months: q.months, weeks: q.weeks, days: q.extraDays, perDay: Number(offer.pricePerDay), perWeek: num(offer.pricePerWeek), perMonth: num(offer.pricePerMonth), saving: q.saving },
          status,
          message: dto.message?.trim() || null,
          respondedAt: status === RentalBookingStatus.ACCEPTED ? new Date() : null,
        },
      });
    });

    const renter = await this.prisma.user.findUnique({ where: { id: user.id }, select: { displayName: true } });
    const params = { ref: booking.reference, listing: listing.title, name: renter?.displayName ?? '', start: dto.start, end: dto.end };
    const data = { rentalId: booking.id, listingId: listing.id };
    this.notify(listing.sellerId, status === RentalBookingStatus.ACCEPTED ? 'rental.instant' : 'rental.requested', params, data);
    if (status === RentalBookingStatus.ACCEPTED) this.notify(user.id, 'rental.accepted', params, data);
    return this.one(user, booking.id);
  }

  // ------------------------------------------------------------ réponses et annulation
  private async load(id: string) {
    const b = await this.prisma.rentalBooking.findUnique({ where: { id } });
    if (!b) throw E.notFound('errors.rental.notFound');
    return b;
  }

  private bookingParams(b: { reference: string; startDate: Date; endDate: Date }, title: string) {
    return { ref: b.reference, listing: title, start: formatDay(b.startDate), end: formatDay(b.endDate) };
  }

  async accept(user: AuthUser, id: string) {
    const b = await this.load(id);
    if (b.ownerId !== user.id) throw E.forbidden();
    if (b.status !== RentalBookingStatus.PENDING) throw E.badRequest('errors.rental.notPending');
    if (b.startDate.getTime() < today().getTime()) throw E.badRequest('errors.rental.startInPast');
    if ((await this.listingOf(b.listingId)).status !== ListingStatus.ACTIVE) throw E.badRequest('errors.rental.unavailable');
    const declined = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "RentalOffer" WHERE "listingId" = ${b.listingId} FOR UPDATE`;
      const busy = await this.busyRanges(b.listingId, tx);
      if (busy.some((r) => overlaps(b.startDate, b.endDate, r.startDate, r.endDate))) throw E.conflict('errors.rental.datesTaken');
      await tx.rentalBooking.update({ where: { id }, data: { status: RentalBookingStatus.ACCEPTED, respondedAt: new Date() } });
      // les autres demandes sur les mêmes dates ne sont plus possibles : refusées automatiquement
      const rivals = await tx.rentalBooking.findMany({
        where: { listingId: b.listingId, id: { not: id }, status: RentalBookingStatus.PENDING, startDate: { lt: b.endDate }, endDate: { gt: b.startDate } },
      });
      if (rivals.length)
        await tx.rentalBooking.updateMany({ where: { id: { in: rivals.map((r) => r.id) } }, data: { status: RentalBookingStatus.DECLINED, respondedAt: new Date(), declineReason: 'DATES_TAKEN' } });
      return rivals;
    });
    const listing = await this.listingOf(b.listingId);
    this.notify(b.renterId, 'rental.accepted', this.bookingParams(b, listing.title), { rentalId: b.id, listingId: b.listingId });
    for (const r of declined) this.notify(r.renterId, 'rental.declined', this.bookingParams(r, listing.title), { rentalId: r.id, listingId: r.listingId });
    return this.one(user, id);
  }

  async decline(user: AuthUser, id: string, reason?: string) {
    const b = await this.load(id);
    if (b.ownerId !== user.id) throw E.forbidden();
    if (b.status !== RentalBookingStatus.PENDING) throw E.badRequest('errors.rental.notPending');
    await this.prisma.rentalBooking.update({ where: { id }, data: { status: RentalBookingStatus.DECLINED, respondedAt: new Date(), declineReason: reason?.trim() || null } });
    const listing = await this.listingOf(b.listingId);
    this.notify(b.renterId, 'rental.declined', this.bookingParams(b, listing.title), { rentalId: b.id, listingId: b.listingId });
    return this.one(user, id);
  }

  async cancel(user: AuthUser, id: string, reason?: string) {
    const b = await this.load(id);
    if (b.renterId !== user.id && b.ownerId !== user.id) throw E.forbidden();
    if (b.status !== RentalBookingStatus.PENDING && b.status !== RentalBookingStatus.ACCEPTED) throw E.badRequest('errors.rental.cannotCancel');
    if (b.status === RentalBookingStatus.ACCEPTED && b.startDate.getTime() < today().getTime()) throw E.badRequest('errors.rental.cannotCancel');
    await this.prisma.rentalBooking.update({ where: { id }, data: { status: RentalBookingStatus.CANCELLED, cancelledAt: new Date(), declineReason: reason?.trim() || null } });
    const listing = await this.listingOf(b.listingId);
    const other = b.renterId === user.id ? b.ownerId : b.renterId;
    this.notify(other, 'rental.cancelled', this.bookingParams(b, listing.title), { rentalId: b.id, listingId: b.listingId });
    return this.one(user, id);
  }

  /** Le propriétaire confirme que le véhicule lui a été rendu. */
  async complete(user: AuthUser, id: string) {
    const b = await this.load(id);
    if (b.ownerId !== user.id) throw E.forbidden();
    if (b.status !== RentalBookingStatus.ACCEPTED) throw E.badRequest('errors.rental.notAccepted');
    if (b.startDate.getTime() > today().getTime()) throw E.badRequest('errors.rental.notStarted');
    await this.prisma.rentalBooking.update({ where: { id }, data: { status: RentalBookingStatus.COMPLETED } });
    const listing = await this.listingOf(b.listingId);
    this.notify(b.renterId, 'rental.completed', this.bookingParams(b, listing.title), { rentalId: b.id, listingId: b.listingId });
    return this.one(user, id);
  }

  // ------------------------------------------------------------ lecture
  private present(b: Prisma.RentalBookingGetPayload<{ include: typeof BOOKING_INCLUDE }>, viewerId: string) {
    const isOwner = b.ownerId === viewerId;
    const counterpart = isOwner ? b.renter : b.owner;
    const confirmed = b.status === RentalBookingStatus.ACCEPTED || b.status === RentalBookingStatus.COMPLETED;
    const phone = isOwner ? b.renter.phone : b.listing.contactPhone ?? b.owner.phone;
    return {
      id: b.id,
      reference: b.reference,
      status: b.status,
      role: isOwner ? ('owner' as const) : ('renter' as const),
      start: formatDay(b.startDate),
      end: formatDay(b.endDate),
      days: b.days,
      currency: b.currencyCode,
      total: Number(b.totalAmount),
      securityDeposit: num(b.securityDeposit),
      breakdown: b.breakdown,
      message: b.message,
      declineReason: b.declineReason === 'DATES_TAKEN' ? null : b.declineReason,
      datesTaken: b.declineReason === 'DATES_TAKEN',
      respondedAt: b.respondedAt,
      createdAt: b.createdAt,
      listing: { id: b.listing.id, reference: b.listing.reference, title: b.listing.title, thumbUrl: b.listing.images[0]?.thumbUrl ?? b.listing.images[0]?.url ?? null },
      counterpart: { id: counterpart.id, displayName: counterpart.displayName, avatarUrl: counterpart.avatarUrl },
      // le téléphone n'est communiqué qu'une fois la location confirmée
      contactPhone: confirmed ? phone ?? null : null,
      canAccept: isOwner && b.status === RentalBookingStatus.PENDING,
      canDecline: isOwner && b.status === RentalBookingStatus.PENDING,
      canCancel: (b.status === RentalBookingStatus.PENDING || (b.status === RentalBookingStatus.ACCEPTED && b.startDate.getTime() >= today().getTime())),
      canComplete: isOwner && b.status === RentalBookingStatus.ACCEPTED && b.startDate.getTime() <= today().getTime(),
    };
  }

  async one(user: AuthUser, id: string) {
    const b = await this.prisma.rentalBooking.findUnique({ where: { id }, include: BOOKING_INCLUDE });
    if (!b) throw E.notFound('errors.rental.notFound');
    if (b.renterId !== user.id && b.ownerId !== user.id) throw E.forbidden();
    return this.present(b, user.id);
  }

  async mine(user: AuthUser, role: 'renter' | 'owner' = 'renter') {
    const rows = await this.prisma.rentalBooking.findMany({
      where: role === 'owner' ? { ownerId: user.id } : { renterId: user.id },
      include: BOOKING_INCLUDE,
      orderBy: [{ createdAt: 'desc' }],
      take: 100,
    });
    const rank = (s: RentalBookingStatus) => (s === 'PENDING' ? 0 : s === 'ACCEPTED' ? 1 : 2);
    return rows.map((b) => this.present(b, user.id)).sort((a, b) => rank(a.status) - rank(b.status));
  }

  /** Nombre de demandes en attente de réponse (pastille dans l'application). */
  async pendingCount(user: AuthUser) {
    const pending = await this.prisma.rentalBooking.count({ where: { ownerId: user.id, status: RentalBookingStatus.PENDING } });
    return { pending };
  }

  // ------------------------------------------------------------ dates bloquées par le propriétaire
  async addBlock(user: AuthUser, listingId: string, dto: CreateRentalBlockDto) {
    const listing = await this.listingOf(listingId);
    if (listing.sellerId !== user.id) throw E.forbidden();
    const { start, end } = this.parseRange(dto);
    const block = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "RentalOffer" WHERE "listingId" = ${listing.id} FOR UPDATE`;
      const taken = await tx.rentalBooking.findFirst({
        where: { listingId: listing.id, status: RentalBookingStatus.ACCEPTED, startDate: { lt: end }, endDate: { gt: start } },
        select: { id: true },
      });
      if (taken) throw E.conflict('errors.rental.datesTaken');
      return tx.rentalBlock.create({ data: { listingId: listing.id, startDate: start, endDate: end, note: dto.note?.trim() || null } });
    });
    return { id: block.id, start: formatDay(block.startDate), end: formatDay(block.endDate), note: block.note };
  }

  async removeBlock(user: AuthUser, blockId: string) {
    const block = await this.prisma.rentalBlock.findUnique({ where: { id: blockId }, include: { listing: { select: { sellerId: true } } } });
    if (!block) throw E.notFound('errors.rental.notFound');
    if (block.listing.sellerId !== user.id) throw E.forbidden();
    await this.prisma.rentalBlock.delete({ where: { id: blockId } });
    return { ok: true };
  }

  // ------------------------------------------------------------ tâches planifiées
  /** Demandes restées sans réponse 48 h (ou dont la date de début est passée) : expirées ; locations terminées : clôturées. */
  @Cron(CronExpression.EVERY_HOUR)
  async housekeeping(): Promise<void> {
    if ((process.env.SCHEDULER_ENABLED ?? 'true') !== 'true') return;
    // une seule instance à la fois (verrou PostgreSQL) ; sans verrou injecté (tests), on exécute directement
    if (this.lock) await this.lock.runExclusive('rentals.housekeeping', () => this.runHousekeeping());
    else await this.runHousekeeping();
  }

  private async runHousekeeping(): Promise<void> {
    try {
      const now = new Date();
      const stale = await this.prisma.rentalBooking.findMany({
        where: { status: RentalBookingStatus.PENDING, OR: [{ createdAt: { lt: new Date(now.getTime() - PENDING_TTL_MS) } }, { startDate: { lt: today(now) } }] },
        include: { listing: { select: { title: true } } },
        take: 500,
      });
      if (stale.length) {
        await this.prisma.rentalBooking.updateMany({ where: { id: { in: stale.map((s) => s.id) } }, data: { status: RentalBookingStatus.EXPIRED } });
        for (const s of stale) this.notify(s.renterId, 'rental.expired', this.bookingParams(s, s.listing.title), { rentalId: s.id, listingId: s.listingId });
      }
      // une location confirmée dont la restitution date de plus de 2 jours est considérée comme terminée
      await this.prisma.rentalBooking.updateMany({
        where: { status: RentalBookingStatus.ACCEPTED, endDate: { lt: new Date(today(now).getTime() - 2 * 86_400_000) } },
        data: { status: RentalBookingStatus.COMPLETED },
      });
    } catch (e) {
      this.logger.warn(`Entretien des locations : ${(e as Error).message}`);
    }
  }
}

const BOOKING_INCLUDE = {
  listing: { select: { id: true, reference: true, title: true, contactPhone: true, images: { orderBy: { position: 'asc' }, take: 1, select: { url: true, thumbUrl: true } } } },
  renter: { select: { id: true, displayName: true, avatarUrl: true, phone: true } },
  owner: { select: { id: true, displayName: true, avatarUrl: true, phone: true } },
} satisfies Prisma.RentalBookingInclude;
