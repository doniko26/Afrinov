import { Injectable } from '@nestjs/common';
import { DepositStatus, NotificationType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { AuditService } from '../audit/audit.service';
import { E } from '../common/errors';
import { toNumber } from '../common/utils/decimal.util';
import { round2 } from '../packs/pack.logic';
import { frDay } from './deposit.logic';
import type { AuthUser } from '../common/types';

const SELECT = {
  id: true, reference: true, buyerId: true, sellerId: true, currencyCode: true, securityDeposit: true,
  depositStatus: true, depositDueAt: true, rentalEndsAt: true, depositRetained: true,
  listing: { select: { title: true } },
} satisfies Prisma.OrderSelect;

type Row = Prisma.OrderGetPayload<{ select: typeof SELECT }>;

/**
 * Caution d'une location payée en achat protégé.
 *   HELD ──(rien à signaler à l'échéance, ou le propriétaire rend tout)──▶ TO_SETTLE
 *   HELD ──(le propriétaire demande une retenue)──▶ CLAIMED ──accord──▶ TO_SETTLE
 *                                                   CLAIMED ──contestation──▶ DISPUTED ──équipe──▶ TO_SETTLE
 *   TO_SETTLE ──(virements faits par l'équipe)──▶ SETTLED
 * Une retenue n'est jamais appliquée sans l'accord du locataire ou la décision de l'équipe.
 */
@Injectable()
export class DepositsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  private async load(id: string): Promise<Row> {
    const o = await this.prisma.order.findFirst({ where: { OR: [{ id }, { reference: id.toUpperCase() }] }, select: SELECT });
    if (!o) throw E.notFound('errors.order.notFound');
    if (!o.depositStatus) throw E.badRequest('errors.deposit.none');
    return o;
  }

  /** Change l'état seulement s'il est encore celui attendu (deux actions simultanées, ou planificateur). */
  private async move(id: string, from: DepositStatus[], data: Prisma.OrderUpdateManyMutationInput): Promise<void> {
    const res = await this.prisma.order.updateMany({ where: { id, depositStatus: { in: from } }, data });
    if (!res.count) throw E.conflict('errors.deposit.invalidState');
  }

  private amounts(o: Row, retained = toNumber(o.depositRetained) ?? 0) {
    const deposit = toNumber(o.securityDeposit) ?? 0;
    return { deposit, retained, back: Math.max(round2(deposit - retained), 0) };
  }

  private tell(o: Row, userId: string, key: string, extra: Record<string, string | number> = {}) {
    return this.notifications.notify({
      userId,
      type: NotificationType.ORDER,
      key: `order.${key}`,
      params: { ref: o.reference, listing: o.listing.title, currency: o.currencyCode, ...extra },
      data: { orderId: o.id },
    });
  }

  private async announce(o: Row, key: string, extra: Record<string, string | number>) {
    await this.tell(o, o.buyerId, key, extra);
    await this.tell(o, o.sellerId, key, extra);
  }

  private refresh(o: Row): { id: string } {
    this.realtime.emitToUsers([o.buyerId, o.sellerId], 'order:updated', { id: o.id });
    return { id: o.id };
  }

  private log(actorId: string, action: string, id: string, metadata?: Record<string, unknown>) {
    return this.audit.log({ actorId, action, entityType: 'Order', entityId: id, metadata });
  }

  // ------------------------------------------------------------ propriétaire
  /** Le propriétaire rend toute la caution (y compris pendant une retenue qu'il abandonne). */
  async release(user: AuthUser, id: string) {
    const o = await this.load(id);
    if (o.sellerId !== user.id) throw E.forbidden();
    await this.move(o.id, [DepositStatus.HELD, DepositStatus.CLAIMED, DepositStatus.DISPUTED], { depositStatus: DepositStatus.TO_SETTLE, depositRetained: 0 });
    await this.log(user.id, 'deposit.release', o.id);
    const a = this.amounts(o, 0);
    await this.announce(o, 'depositReleased', { back: a.back, retained: a.retained });
    return this.refresh(o);
  }

  async claim(user: AuthUser, id: string, amount: number, reason: string) {
    const o = await this.load(id);
    if (o.sellerId !== user.id) throw E.forbidden();
    const { deposit } = this.amounts(o);
    const kept = round2(amount);
    if (!(kept > 0) || kept > deposit) throw E.badRequest('errors.deposit.amountInvalid', { max: deposit });
    if (!reason.trim()) throw E.badRequest('errors.deposit.reasonRequired');
    if (o.depositDueAt && o.depositDueAt.getTime() <= Date.now()) throw E.badRequest('errors.deposit.tooLate');
    await this.move(o.id, [DepositStatus.HELD], { depositStatus: DepositStatus.CLAIMED, depositRetained: kept, depositClaimReason: reason.trim() });
    await this.log(user.id, 'deposit.claim', o.id, { amount: kept });
    await this.tell(o, o.buyerId, 'depositClaimed', { amount: kept, reason: reason.trim() });
    return this.refresh(o);
  }

  // ------------------------------------------------------------ locataire
  async accept(user: AuthUser, id: string) {
    const o = await this.load(id);
    if (o.buyerId !== user.id) throw E.forbidden();
    await this.move(o.id, [DepositStatus.CLAIMED], { depositStatus: DepositStatus.TO_SETTLE });
    await this.log(user.id, 'deposit.accept', o.id);
    const a = this.amounts(o);
    await this.announce(o, 'depositReleased', { back: a.back, retained: a.retained });
    return this.refresh(o);
  }

  async contest(user: AuthUser, id: string, note: string) {
    const o = await this.load(id);
    if (o.buyerId !== user.id) throw E.forbidden();
    if (!note.trim()) throw E.badRequest('errors.deposit.reasonRequired');
    await this.move(o.id, [DepositStatus.CLAIMED], { depositStatus: DepositStatus.DISPUTED, depositTenantNote: note.trim() });
    await this.log(user.id, 'deposit.contest', o.id);
    await this.tell(o, o.sellerId, 'depositContested', { reason: note.trim() });
    return this.refresh(o);
  }

  /** Durée inconnue (forfait…) : le locataire signale la restitution, ce qui ouvre le délai du propriétaire. */
  async declareReturn(user: AuthUser, id: string) {
    const o = await this.load(id);
    if (o.buyerId !== user.id) throw E.forbidden();
    if (o.depositStatus !== DepositStatus.HELD || o.depositDueAt) throw E.badRequest('errors.deposit.invalidState');
    const days = await this.claimDays();
    const due = new Date(Date.now() + days * 86_400_000);
    const res = await this.prisma.order.updateMany({ where: { id: o.id, depositStatus: DepositStatus.HELD, depositDueAt: null }, data: { depositDueAt: due } });
    if (!res.count) throw E.conflict('errors.deposit.invalidState');
    await this.log(user.id, 'deposit.returnDeclared', o.id);
    await this.tell(o, o.sellerId, 'depositReturnDeclared', { date: frDay(due) });
    return this.refresh(o);
  }

  // ------------------------------------------------------------ équipe
  async decide(actor: AuthUser, id: string, retained: number, note?: string) {
    const o = await this.load(id);
    const { deposit } = this.amounts(o);
    const kept = round2(retained);
    if (kept < 0 || kept > deposit) throw E.badRequest('errors.deposit.amountInvalid', { max: deposit });
    await this.move(o.id, [DepositStatus.CLAIMED, DepositStatus.DISPUTED], { depositStatus: DepositStatus.TO_SETTLE, depositRetained: kept, depositDecisionNote: note?.trim() || null });
    await this.log(actor.id, 'deposit.decide', o.id, { retained: kept, note: note ?? null });
    const a = this.amounts(o, kept);
    await this.announce(o, 'depositReleased', { back: a.back, retained: a.retained });
    return this.refresh(o);
  }

  /** Les virements sont faits (au locataire, et au propriétaire s'il y a une retenue). */
  async settle(actor: AuthUser, id: string, reference?: string) {
    const o = await this.load(id);
    await this.move(o.id, [DepositStatus.TO_SETTLE], { depositStatus: DepositStatus.SETTLED, depositReference: reference?.trim() || null, depositSettledAt: new Date() });
    await this.log(actor.id, 'deposit.settle', o.id, { reference: reference ?? null });
    const a = this.amounts(o);
    if (a.back > 0) await this.tell(o, o.buyerId, 'depositSettled', { amount: a.back });
    if (a.retained > 0) await this.tell(o, o.sellerId, 'depositSettled', { amount: a.retained });
    return this.refresh(o);
  }

  // ------------------------------------------------------------ planificateur
  private async claimDays(): Promise<number> {
    return Math.max((await this.settings.number('rental.depositClaimDays')) || 3, 1);
  }

  /** Location terminée : rappel au propriétaire ; délai écoulé sans demande de retenue : la caution repart au locataire. */
  async run(): Promise<{ reminded: number; released: number }> {
    const now = new Date();
    const due = await this.prisma.order.findMany({ where: { depositStatus: DepositStatus.HELD, depositDueAt: { lte: now } }, select: SELECT, take: 200 });
    let released = 0;
    for (const o of due) {
      const res = await this.prisma.order.updateMany({ where: { id: o.id, depositStatus: DepositStatus.HELD }, data: { depositStatus: DepositStatus.TO_SETTLE, depositRetained: 0 } });
      if (!res.count) continue;
      released++;
      const a = this.amounts(o, 0);
      await this.announce(o, 'depositReleased', { back: a.back, retained: 0 });
      this.refresh(o);
    }

    const ended = await this.prisma.order.findMany({
      where: { depositStatus: DepositStatus.HELD, rentalEndsAt: { lte: now }, depositDueAt: { gt: now } },
      select: SELECT,
      take: 500,
    });
    let reminded = 0;
    for (const o of ended) {
      const sent = await this.prisma.notification.findFirst({
        where: { userId: o.sellerId, AND: [{ data: { path: ['orderId'], equals: o.id } }, { data: { path: ['key'], equals: 'order.depositCheck' } }] },
        select: { id: true },
      });
      if (sent) continue;
      await this.tell(o, o.sellerId, 'depositCheck', { date: frDay(o.depositDueAt!) });
      reminded++;
    }
    return { reminded, released };
  }
}
