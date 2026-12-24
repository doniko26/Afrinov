import { Logger } from '@nestjs/common';
import { NotificationType, OrderStatus } from '@prisma/client';
import type { NotificationsService } from '../notifications/notifications.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { RealtimeGateway } from '../realtime/realtime.gateway';

interface Deps {
  prisma: PrismaService;
  notifications: NotificationsService;
  realtime: RealtimeGateway;
}

/**
 * Refuse les demandes en attente qui ne peuvent plus être honorées (article vendu ou retiré)
 * et prévient chaque acheteur : personne ne reste à attendre une réponse qui ne viendra pas.
 * `stockLeft` : les demandes qui tiennent encore dans le stock restant sont conservées.
 */
export async function rejectPendingOrders({ prisma, notifications, realtime }: Deps, listingId: string, stockLeft = 0): Promise<number> {
  let rejected = 0;
  try {
    const rows = await prisma.order.findMany({
      where: { listingId, status: OrderStatus.PENDING, quantity: { gt: stockLeft } },
      select: { id: true, reference: true, buyerId: true, sellerId: true, listing: { select: { title: true } } },
    });
    for (const o of rows) {
      const res = await prisma.order.updateMany({
        where: { id: o.id, status: OrderStatus.PENDING },
        data: { status: OrderStatus.REJECTED, cancelledAt: new Date() },
      });
      if (!res.count) continue;
      rejected++;
      realtime.emitToUsers([o.buyerId, o.sellerId], 'order:updated', { id: o.id, status: OrderStatus.REJECTED });
      await notifications.notify({
        userId: o.buyerId,
        type: NotificationType.ORDER,
        key: 'order.soldToOther',
        params: { ref: o.reference, listing: o.listing.title },
        data: { orderId: o.id },
      });
    }
  } catch (e) {
    // la vente en cours ne doit jamais échouer à cause de ce ménage
    new Logger('PendingOrders').warn(`Demandes en attente non refusées (${listingId}) : ${(e as Error).message}`);
  }
  return rejected;
}

/**
 * Compte supprimé ou banni : ses demandes en attente (achats comme ventes) sont annulées,
 * et la personne en face est prévenue au lieu d'attendre pour rien.
 */
export async function cancelPendingOf({ prisma, notifications, realtime }: Deps, userId: string): Promise<number> {
  let cancelled = 0;
  try {
    const rows = await prisma.order.findMany({
      where: { status: OrderStatus.PENDING, OR: [{ buyerId: userId }, { sellerId: userId }] },
      select: { id: true, reference: true, buyerId: true, sellerId: true, listing: { select: { title: true } } },
    });
    for (const o of rows) {
      const res = await prisma.order.updateMany({ where: { id: o.id, status: OrderStatus.PENDING }, data: { status: OrderStatus.CANCELLED, cancelledAt: new Date() } });
      if (!res.count) continue;
      cancelled++;
      const other = o.buyerId === userId ? o.sellerId : o.buyerId;
      realtime.emitToUsers([other], 'order:updated', { id: o.id, status: OrderStatus.CANCELLED });
      await notifications.notify({ userId: other, type: NotificationType.ORDER, key: 'order.partnerGone', params: { ref: o.reference, listing: o.listing.title }, data: { orderId: o.id } });
    }
  } catch (e) {
    new Logger('PendingOrders').warn(`Demandes en attente non annulées (compte ${userId}) : ${(e as Error).message}`);
  }
  return cancelled;
}
