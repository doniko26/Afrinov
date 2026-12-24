import { Injectable } from '@nestjs/common';
import { InspectionPhase, NotificationType, OrderKind, OrderStatus, PriceUnit, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { thumbKeyOf } from '../storage/private-doc';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { E } from '../common/errors';
import { MAX_PHOTOS, REMOVE_WINDOW_MS, canAddPhotos, suggestedPhase, zonesFor } from './inspection.logic';
import { rentalEndsAt } from './deposit.logic';
import type { AuthUser } from '../common/types';

const SELECT = {
  id: true, reference: true, buyerId: true, sellerId: true, kind: true, status: true, completedAt: true, depositStatus: true,
  periods: true, rentalEndsAt: true, handoverAt: true, deliveredAt: true,
  listing: { select: { title: true, priceUnit: true, category: { select: { slug: true, parent: { select: { slug: true } } } } } },
} satisfies Prisma.OrderSelect;

type Span = { periods: number; rentalEndsAt: Date | null; handoverAt: Date | null; deliveredAt: Date | null; completedAt: Date | null; listing: { priceUnit: PriceUnit | null } };

/** Début et fin prévue de la location (la fin n'est enregistrée que pour les cautions gardées : sinon on la calcule). */
function span(o: Span): { start: Date | null; end: Date | null } {
  const start = o.handoverAt ?? o.deliveredAt ?? o.completedAt ?? null;
  return { start, end: o.rentalEndsAt ?? (start ? rentalEndsAt(start, o.periods, o.listing.priceUnit) : null) };
}

/** Conservation des photos après la fin de l'affaire. */
const KEEP_AFTER_SETTLED_DAYS = 180;
const KEEP_AFTER_DIRECT_DAYS = 365;

/**
 * État des lieux : photos privées (intérieurs d'un logement…), visibles seulement par le locataire,
 * le propriétaire et l'équipe, par des liens signés qui expirent. La date fait foi : elle vient du serveur.
 */
@Injectable()
export class InspectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  private async order(user: AuthUser, id: string, staffAllowed = false) {
    const o = await this.prisma.order.findFirst({ where: { OR: [{ id }, { reference: id.toUpperCase() }] }, select: SELECT });
    const party = o && (o.buyerId === user.id || o.sellerId === user.id);
    const staff = staffAllowed && (user.permissions.includes('orders.view_all') || user.roles.includes('SUPER_ADMIN'));
    if (!o || (!party && !staff)) throw E.notFound('errors.order.notFound');
    if (o.kind !== OrderKind.RENTAL) throw E.badRequest('errors.inspection.notRental');
    return o;
  }

  async list(user: AuthUser, id: string) {
    const o = await this.order(user, id, true);
    const party = o.buyerId === user.id || o.sellerId === user.id;
    const rows = await this.prisma.orderInspectionPhoto.findMany({ where: { orderId: o.id }, orderBy: { createdAt: 'asc' } });
    const open = { IN: canAddPhotos(o, InspectionPhase.IN), OUT: canAddPhotos(o, InspectionPhase.OUT) };
    const mine = (phase: InspectionPhase) => rows.filter((r) => r.authorId === user.id && r.phase === phase).length;
    const { start, end } = span(o);
    return {
      max: MAX_PHOTOS,
      zones: this.zones(o),
      suggested: suggestedPhase(o, start, end),
      canAdd: { IN: party && open.IN && mine(InspectionPhase.IN) < MAX_PHOTOS, OUT: party && open.OUT && mine(InspectionPhase.OUT) < MAX_PHOTOS },
      photos: rows.map((r) => ({
        id: r.id,
        phase: r.phase,
        zone: r.zone,
        by: r.authorId === o.sellerId ? ('OWNER' as const) : ('TENANT' as const),
        mine: r.authorId === user.id,
        url: this.storage.signedImageUrl(r.key),
        thumbUrl: this.storage.signedImageUrl(thumbKeyOf(r.key)),
        createdAt: r.createdAt,
        removable: r.authorId === user.id && open[r.phase] && Date.now() - r.createdAt.getTime() < REMOVE_WINDOW_MS,
      })),
    };
  }

  async add(user: AuthUser, id: string, phase: InspectionPhase, file?: Express.Multer.File, zone?: string) {
    const o = await this.order(user, id);
    if (!canAddPhotos(o, phase)) throw E.badRequest('errors.inspection.closed');
    if (!file) throw E.badRequest('errors.upload.missing');
    const count = await this.prisma.orderInspectionPhoto.count({ where: { orderId: o.id, authorId: user.id, phase } });
    if (count >= MAX_PHOTOS) throw E.badRequest('errors.inspection.tooMany', { max: MAX_PHOTOS });
    const key = await this.storage.savePrivatePhoto(file.buffer, `inspections/${o.id}`);
    await this.prisma.orderInspectionPhoto.create({ data: { orderId: o.id, authorId: user.id, phase, key, zone: zone && this.zones(o).includes(zone) ? zone : null } });
    const other = o.buyerId === user.id ? o.sellerId : o.buyerId;
    // première photo de cette personne à ce moment-là : l'autre est invité à faire les siennes (un seul message)
    if (count === 0) {
      await this.notifications.notify({
        userId: other,
        type: NotificationType.ORDER,
        key: phase === InspectionPhase.IN ? 'order.inspectionIn' : 'order.inspectionOut',
        params: { ref: o.reference, listing: o.listing.title },
        data: { orderId: o.id },
      });
    }
    this.realtime.emitToUsers([o.buyerId, o.sellerId], 'order:updated', { id: o.id });
    return this.list(user, o.id);
  }

  async remove(user: AuthUser, id: string, photoId: string) {
    const o = await this.order(user, id);
    const photo = await this.prisma.orderInspectionPhoto.findFirst({ where: { id: photoId, orderId: o.id, authorId: user.id } });
    if (!photo) throw E.notFound();
    if (!canAddPhotos(o, photo.phase) || Date.now() - photo.createdAt.getTime() >= REMOVE_WINDOW_MS) throw E.badRequest('errors.inspection.locked');
    await this.prisma.orderInspectionPhoto.delete({ where: { id: photo.id } });
    await this.storage.deleteImage(photo.key); // l'image et sa miniature
    this.realtime.emitToUsers([o.buyerId, o.sellerId], 'order:updated', { id: o.id });
    return this.list(user, o.id);
  }

  private zones(o: { listing: { category?: { slug: string; parent: { slug: string } | null } | null } }): string[] {
    return zonesFor(o.listing.category?.slug, o.listing.category?.parent?.slug);
  }

  /** Planificateur : les photos d'un logement ne sont pas gardées indéfiniment. */
  async purge(now = Date.now()): Promise<number> {
    const ago = (days: number) => new Date(now - days * 86_400_000);
    const rows = await this.prisma.orderInspectionPhoto.findMany({
      where: {
        order: {
          OR: [
            { depositSettledAt: { lt: ago(KEEP_AFTER_SETTLED_DAYS) } },
            {
              depositStatus: null,
              status: OrderStatus.COMPLETED,
              completedAt: { lt: ago(KEEP_AFTER_DIRECT_DAYS) },
              // des photos récentes (sortie ajoutée tard) : on garde aussi celles d'entrée, pour pouvoir comparer
              inspection: { none: { createdAt: { gte: ago(KEEP_AFTER_SETTLED_DAYS) } } },
            },
            { depositStatus: null, status: { in: [OrderStatus.CANCELLED, OrderStatus.REJECTED] }, cancelledAt: { lt: ago(KEEP_AFTER_SETTLED_DAYS) } },
          ],
        },
      },
      include: { order: { select: SELECT } },
      orderBy: { createdAt: 'asc' },
    });
    // caution payée en direct : une longue location (bail de deux ans…) garde ses photos jusqu'à un an après sa FIN
    const expired = rows.filter((r) => {
      if (r.order.depositStatus || r.order.status !== OrderStatus.COMPLETED) return true;
      const { end } = span(r.order);
      return !end || end < ago(KEEP_AFTER_DIRECT_DAYS);
    });
    const batch = expired.slice(0, 500);
    for (const r of batch) {
      await this.prisma.orderInspectionPhoto.delete({ where: { id: r.id } });
      await this.storage.deleteImage(r.key);
    }
    return batch.length;
  }
}
