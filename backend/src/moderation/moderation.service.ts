import { Injectable } from '@nestjs/common';
import { BannedTerm, BannedTermAction } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { E } from '../common/errors';
import { escapeRegExp } from '../common/utils/text.util';
import { hammingDistance, PHOTO_MATCH_MAX_DISTANCE } from './image-hash';
import { isSuspiciousLowPrice } from './price-check.logic';

const SEP = '[\\s.\\-]?';
/** Numéro de téléphone saisi dans le texte (international, ou 10 chiffres groupés par 2) — pas un prix. */
const PHONE_RES = [
  /(?:\+|(?<!\d)00)\d{1,3}(?:[\s.\-]?\d){8,10}(?!\d)/,
  new RegExp(`(?<!\\d)0\\d(?:${SEP}\\d{2}){4}(?!\\d)`),
  /(?<!\d)\d{2}(?:[\s.\-]\d{2}){3,4}(?!\d)/,
  /(?<!\d)\d{3}[\s.\-]\d{3}[\s.\-]\d{3,4}(?!\d)/,
  /(?<!\d)\d{2}[\s.\-]\d{3}[\s.\-]\d{2}[\s.\-]\d{2}(?!\d)/,
];
const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.]{2,}/;

/** Coordonnées écrites dans le texte (pour contourner la messagerie / la vérification) : détection pure, testable. */
export function contactInText(text: string): 'phone' | 'email' | null {
  if (EMAIL_RE.test(text)) return 'email';
  if (PHONE_RES.some((re) => re.test(text))) return 'phone';
  return null;
}

export interface ModerationResult {
  action: 'NONE' | 'FLAG' | 'REJECT';
  matches: string[];
}

/** Détection anti-arnaque / contenu interdit à partir de la table BannedTerm (gérée par l'admin). */
@Injectable()
export class ModerationService {
  private terms: { term: BannedTerm; re: RegExp }[] = [];
  private loadedAt = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  private async load(): Promise<void> {
    if (Date.now() - this.loadedAt < 60_000) return;
    const rows = await this.prisma.bannedTerm.findMany({ where: { isActive: true } });
    this.terms = rows.map((term) => ({
      term,
      re: new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(this.normalize(term.term))}($|[^\\p{L}\\p{N}])`, 'iu'),
    }));
    this.loadedAt = Date.now();
  }

  private normalize(s: string): string {
    return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }

  async check(...texts: (string | null | undefined)[]): Promise<ModerationResult> {
    await this.load();
    const content = this.normalize(texts.filter(Boolean).join(' \n '));
    const matches = this.terms.filter((t) => t.re.test(content));
    if (!matches.length) return { action: 'NONE', matches: [] };
    const reject = matches.some((m) => m.term.action === BannedTermAction.REJECT);
    return { action: reject ? 'REJECT' : 'FLAG', matches: matches.map((m) => m.term.term) };
  }

  /**
   * Contrôles automatiques complémentaires (réglables dans les paramètres) : coordonnées dans le texte,
   * annonce en doublon, description copiée d'un autre vendeur. Renvoie les motifs (vide = rien à signaler).
   */
  async autoFlags(l: { id?: string; sellerId: string; title: string; description: string; categoryId: string }): Promise<string[]> {
    const reasons: string[] = [];
    if (await this.settings.bool('moderation.flagPhoneInText')) {
      const found = contactInText(`${l.title}\n${l.description}`);
      if (found) reasons.push(`contact_${found}`);
    }
    if (await this.settings.bool('moderation.flagDuplicates')) {
      const since = new Date(Date.now() - 30 * 86_400_000);
      const live = { deletedAt: null, createdAt: { gte: since }, status: { in: ['ACTIVE', 'PENDING_REVIEW'] as ('ACTIVE' | 'PENDING_REVIEW')[] } };
      const notSelf = l.id ? { NOT: { id: l.id } } : {};
      const dup = await this.prisma.listing.count({
        where: { ...live, ...notSelf, sellerId: l.sellerId, categoryId: l.categoryId, title: { equals: l.title.trim(), mode: 'insensitive' } },
      });
      if (dup > 0) reasons.push('duplicate');
      if (l.description.trim().length >= 80) {
        const copied = await this.prisma.listing.count({
          where: { ...live, ...notSelf, sellerId: { not: l.sellerId }, description: { equals: l.description.trim(), mode: 'insensitive' } },
        });
        if (copied > 0) reasons.push('copied');
      }
    }
    return reasons;
  }

  /**
   * Contrôles anti-arnaque complémentaires (réglables) : photo déjà utilisée par un autre vendeur
   * (`photo_reused`) et prix très inférieur à celui de la catégorie (`price_low`). Un échec du contrôle ne bloque jamais.
   */
  async mediaFlags(l: { id: string; sellerId: string; categoryId: string; type: string; countryCode: string; priceInPivot: unknown }): Promise<string[]> {
    const reasons: string[] = [];
    try {
      if (await this.settings.bool('moderation.flagPhotoReuse')) {
        const mine = await this.prisma.listingImage.findMany({ where: { listingId: l.id, phash: { not: null } }, select: { phash: true, phashBands: true } });
        const bands = [...new Set(mine.flatMap((i) => i.phashBands))];
        if (bands.length) {
          const others = await this.prisma.listingImage.findMany({
            where: {
              phashBands: { hasSome: bands },
              listing: { sellerId: { not: l.sellerId }, deletedAt: null, status: { in: ['ACTIVE', 'PENDING_REVIEW', 'SOLD'] } },
            },
            select: { phash: true },
            take: 400,
          });
          const hashes = others.map((o) => o.phash).filter((h): h is string => Boolean(h));
          const reused = mine.some((m) => m.phash && hashes.some((h) => hammingDistance(m.phash!, h) <= PHOTO_MATCH_MAX_DISTANCE));
          if (reused) reasons.push('photo_reused');
        }
      }
      if (l.priceInPivot !== null && l.priceInPivot !== undefined && (await this.settings.bool('moderation.flagPrice')) && ['SALE', 'RENT'].includes(l.type)) {
        const rows = await this.prisma.listing.findMany({
          where: { categoryId: l.categoryId, countryCode: l.countryCode, type: l.type as 'SALE' | 'RENT', status: 'ACTIVE', deletedAt: null, priceInPivot: { gt: 0 }, NOT: { id: l.id } },
          select: { priceInPivot: true },
          orderBy: { createdAt: 'desc' },
          take: 60,
        });
        if (isSuspiciousLowPrice(Number(l.priceInPivot), rows.map((r) => Number(r.priceInPivot)))) reasons.push('price_low');
      }
    } catch {
      /* un contrôle complémentaire en échec ne doit jamais empêcher une publication */
    }
    return reasons;
  }

  // ---------------------------------------------------------------- admin
  list() {
    return this.prisma.bannedTerm.findMany({ orderBy: { term: 'asc' } });
  }

  async upsert(term: string, action: BannedTermAction, isActive = true) {
    const t = term.trim().toLowerCase();
    if (!t) throw E.badRequest('errors.common.validation');
    const row = await this.prisma.bannedTerm.upsert({
      where: { term: t },
      update: { action, isActive },
      create: { term: t, action, isActive },
    });
    this.loadedAt = 0;
    return row;
  }

  async remove(id: string) {
    await this.prisma.bannedTerm.delete({ where: { id } });
    this.loadedAt = 0;
    return { success: true };
  }
}
