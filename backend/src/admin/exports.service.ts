import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { realEmail } from '../common/utils/pin.util';
import { toCsv, type CsvCell } from '../common/utils/csv.util';

export const EXPORT_KINDS = ['users', 'listings', 'orders', 'rentals'] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];
export const EXPORT_MAX_ROWS = 50_000;

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : '');

/** Exports CSV pour l'administration (limités en volume, période facultative). */
@Injectable()
export class ExportsService {
  constructor(private readonly prisma: PrismaService) {}

  /** `YYYY-MM-DD` → période [from, to] (to inclus) ; valeurs invalides ignorées. */
  static range(from?: string, to?: string): { gte?: Date; lte?: Date } | undefined {
    const day = /^\d{4}-\d{2}-\d{2}$/;
    const out: { gte?: Date; lte?: Date } = {};
    if (from && day.test(from)) out.gte = new Date(`${from}T00:00:00.000Z`);
    if (to && day.test(to)) out.lte = new Date(`${to}T23:59:59.999Z`);
    return out.gte || out.lte ? out : undefined;
  }

  async build(kind: ExportKind, from?: string, to?: string): Promise<{ csv: string; rows: number }> {
    const createdAt = ExportsService.range(from, to);
    const take = EXPORT_MAX_ROWS;
    const orderBy = { createdAt: 'desc' } as const;
    let headers: string[];
    let rows: CsvCell[][];

    if (kind === 'users') {
      const list = await this.prisma.user.findMany({ where: { ...(createdAt ? { createdAt } : {}) }, orderBy, take });
      headers = ['id', 'email', 'nom_affiche', 'telephone', 'pays', 'type_compte', 'statut', 'identite', 'email_verifie', 'telephone_verifie', 'inscription', 'derniere_connexion'];
      rows = list.map((u) => [u.id, realEmail(u.email) ?? '', u.displayName, u.phone, u.countryCode, u.accountType, u.status, u.identityStatus, Boolean(u.emailVerifiedAt), Boolean(u.phoneVerifiedAt), iso(u.createdAt), iso(u.lastLoginAt)]);
    } else if (kind === 'listings') {
      const list = await this.prisma.listing.findMany({ where: { deletedAt: null, ...(createdAt ? { createdAt } : {}) }, orderBy, take, include: { category: { select: { slug: true } }, seller: { select: { displayName: true } } } });
      headers = ['reference', 'type', 'statut', 'titre', 'categorie', 'pays', 'prix', 'devise', 'vendeur', 'signalee', 'vues', 'creation', 'publication'];
      rows = list.map((l) => [l.reference, l.type, l.status, l.title, l.category.slug, l.countryCode, l.priceAmount === null ? '' : Number(l.priceAmount), l.currencyCode, l.seller.displayName, l.isFlagged, l.viewCount, iso(l.createdAt), iso(l.publishedAt)]);
    } else if (kind === 'orders') {
      const list = await this.prisma.order.findMany({ where: { ...(createdAt ? { createdAt } : {}) }, orderBy, take });
      headers = ['reference', 'statut', 'paiement', 'mode_paiement', 'montant_total', 'devise', 'achat_protege', 'acheteur_id', 'vendeur_id', 'creation'];
      rows = list.map((o) => [o.reference, o.status, o.paymentStatus, o.paymentMethod, Number(o.totalAmount), o.currencyCode, o.isProtected, o.buyerId, o.sellerId, iso(o.createdAt)]);
    } else {
      const list = await this.prisma.rentalBooking.findMany({ where: { ...(createdAt ? { createdAt } : {}) } as Prisma.RentalBookingWhereInput, orderBy, take, include: { listing: { select: { reference: true, title: true } } } });
      headers = ['reference', 'statut', 'annonce', 'titre', 'debut', 'fin', 'jours', 'total', 'devise', 'locataire_id', 'proprietaire_id', 'creation'];
      rows = list.map((r) => [r.reference, r.status, r.listing.reference, r.listing.title, r.startDate.toISOString().slice(0, 10), r.endDate.toISOString().slice(0, 10), r.days, Number(r.totalAmount), r.currencyCode, r.renterId, r.ownerId, iso(r.createdAt)]);
    }
    return { csv: toCsv(headers, rows), rows: rows.length };
  }
}
