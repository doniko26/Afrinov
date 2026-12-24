import { Logger } from '@nestjs/common';
import { DeliveryStatus, NotificationType } from '@prisma/client';
import type { NotificationsService } from '../notifications/notifications.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { RealtimeGateway } from '../realtime/realtime.gateway';

interface Deps {
  prisma: PrismaService;
  notifications: NotificationsService;
  realtime: RealtimeGateway;
}

/**
 * La commande est annulée : la course du livreur s'arrête aussi, et il est prévenu (sinon il se déplaçait pour rien).
 * `evenPickedUp` : retour convenu après un litige, le colis est déjà revenu au vendeur.
 */
export async function cancelDelivery({ prisma, notifications, realtime }: Deps, orderId: string, evenPickedUp = false, reason?: string): Promise<void> {
  try {
    const statuses: DeliveryStatus[] = [DeliveryStatus.OPEN, DeliveryStatus.REQUESTED, DeliveryStatus.ASSIGNED];
    if (evenPickedUp) statuses.push(DeliveryStatus.PICKED_UP);
    const d = await prisma.deliveryRequest.findFirst({
      where: { orderId, status: { in: statuses } },
      select: { id: true, reference: true, requesterId: true, courier: { select: { userId: true } } },
    });
    if (!d) return;
    const res = await prisma.deliveryRequest.updateMany({
      where: { id: d.id, status: { in: statuses } },
      data: { status: DeliveryStatus.CANCELLED, cancelledAt: new Date(), cancelReason: reason },
    });
    if (!res.count) return;
    await prisma.deliveryEvent.create({ data: { deliveryId: d.id, status: DeliveryStatus.CANCELLED, note: reason } });
    const users = [d.requesterId, ...(d.courier ? [d.courier.userId] : [])];
    realtime.emitToUsers(users, 'delivery:updated', { id: d.id, status: DeliveryStatus.CANCELLED });
    if (d.courier) {
      await notifications.notify({ userId: d.courier.userId, type: NotificationType.DELIVERY, key: 'delivery.cancelled', params: { ref: d.reference }, data: { deliveryId: d.id } });
    }
  } catch (e) {
    // l'annulation de la commande ne doit jamais échouer à cause de la course
    new Logger('DeliveryCancel').warn(`Course non annulée (commande ${orderId}) : ${(e as Error).message}`);
  }
}
