import type { ProAvailability, ProTargetStatus } from '@prisma/client';

/**
 * Logique pure des fiches métiers (sans accès base) : complétude de la fiche, classement de
 * l'annuaire, statistiques de réponse, transitions de statut. Testée dans test/pros.logic.test.ts.
 */

export interface CompletenessInput {
  headline?: string | null;
  about?: string | null;
  primaryTradeId?: string | null;
  cityId?: string | null;
  yearsExperience?: number | null;
  skills?: string[];
  services?: string[];
  photos?: number;
  experiences?: number;
  certifications?: number;
  priceFrom?: number | null;
  priceUnit?: string | null;
  whatsapp?: string | null;
  languages?: string[];
  avatar?: boolean;
}

/** Champs sans lesquels la fiche ne peut pas être publiée. */
export type MissingKey = 'trade' | 'headline' | 'about' | 'city' | 'skills' | 'photos' | 'experiences' | 'price' | 'whatsapp' | 'languages' | 'certifications' | 'avatar';

export const PUBLISH_REQUIRED: MissingKey[] = ['trade', 'headline', 'about', 'city', 'skills'];

const WEIGHTS: Record<MissingKey, number> = {
  trade: 15, headline: 10, about: 15, city: 10, skills: 10, photos: 15, experiences: 10, price: 5, whatsapp: 3, languages: 2, certifications: 3, avatar: 2,
};

/** Score de complétude (0-100) + liste de ce qui manque : alimente l'assistant « améliorez votre fiche ». */
export function completeness(p: CompletenessInput): { score: number; missing: MissingKey[]; canPublish: boolean } {
  const ok: Record<MissingKey, boolean> = {
    trade: Boolean(p.primaryTradeId),
    headline: (p.headline?.trim().length ?? 0) >= 8,
    about: (p.about?.trim().length ?? 0) >= 60,
    city: Boolean(p.cityId),
    skills: (p.skills?.length ?? 0) + (p.services?.length ?? 0) >= 2,
    photos: (p.photos ?? 0) >= 3,
    experiences: (p.experiences ?? 0) >= 1,
    price: Boolean(p.priceUnit && (p.priceUnit === 'QUOTE' || (p.priceFrom ?? 0) > 0)),
    whatsapp: Boolean(p.whatsapp),
    languages: (p.languages?.length ?? 0) >= 1,
    certifications: (p.certifications ?? 0) >= 1,
    avatar: Boolean(p.avatar),
  };
  let score = 0;
  const missing: MissingKey[] = [];
  for (const k of Object.keys(WEIGHTS) as MissingKey[]) {
    if (ok[k]) score += WEIGHTS[k];
    else missing.push(k);
  }
  return { score, missing, canPublish: PUBLISH_REQUIRED.every((k) => ok[k]) };
}

export interface RankInput {
  featured: boolean;
  availability: ProAvailability;
  ratingAvg: number;
  ratingCount: number;
  responseRate: number; // 0..1
  avgResponseMinutes: number | null;
  hiredCount: number;
  yearsExperience: number;
  identityVerified: boolean;
  photos: number;
  sameCity: boolean;
  lastActiveDaysAgo: number;
}

/**
 * Score de pertinence de l'annuaire. Favorise : les artisans disponibles, bien notés (note lissée
 * pour ne pas avantager un unique 5★), qui répondent vite, vérifiés et actifs récemment.
 */
export function rankScore(r: RankInput): number {
  // note bayésienne : 3,8 comme a priori, pondérée par 5 avis fictifs
  const prior = 3.8;
  const w = 5;
  const rating = (r.ratingAvg * r.ratingCount + prior * w) / (r.ratingCount + w);
  let s = rating * 10; // 0..50
  s += r.responseRate * 12;
  if (r.avgResponseMinutes !== null) s += r.avgResponseMinutes <= 60 ? 8 : r.avgResponseMinutes <= 360 ? 4 : r.avgResponseMinutes <= 1440 ? 1 : 0;
  s += r.availability === 'AVAILABLE_NOW' ? 10 : r.availability === 'THIS_WEEK' ? 4 : -12;
  s += Math.min(r.hiredCount, 20) * 0.5;
  s += Math.min(r.yearsExperience, 20) * 0.3;
  s += r.identityVerified ? 6 : 0;
  s += Math.min(r.photos, 6);
  s += r.sameCity ? 8 : 0;
  s += r.lastActiveDaysAgo <= 3 ? 4 : r.lastActiveDaysAgo <= 14 ? 2 : r.lastActiveDaysAgo > 60 ? -6 : 0;
  s += r.featured ? 25 : 0;
  return Math.round(s * 100) / 100;
}

/** Taux de réponse (0..1) ; un artisan sans demande reçue n'est pas pénalisé (valeur neutre 0,8). */
export function responseRate(requestCount: number, respondedCount: number): number {
  if (requestCount < 3) return 0.8;
  return Math.min(1, respondedCount / requestCount);
}

/** Nouvelle moyenne du délai de réponse (minutes), calculée en continu. */
export function nextAvgResponse(prevAvg: number | null, prevResponded: number, minutes: number): number {
  const m = Math.max(0, Math.round(minutes));
  if (prevAvg === null || prevResponded <= 0) return m;
  return Math.round((prevAvg * prevResponded + m) / (prevResponded + 1));
}

/** Statuts pour lesquels l'artisan peut encore répondre / modifier son devis. */
export const RESPONDABLE: ProTargetStatus[] = ['SENT', 'VIEWED', 'ACCEPTED', 'QUOTED'];
/** Statuts « en cours » d'une demande envoyée à un artisan. */
export const ACTIVE_TARGET: ProTargetStatus[] = ['SENT', 'VIEWED', 'ACCEPTED', 'QUOTED'];
/** Statuts pour lesquels le client peut retenir l'artisan. */
export const HIREABLE: ProTargetStatus[] = ['ACCEPTED', 'QUOTED'];
/** Statuts à partir desquels les coordonnées (WhatsApp) de l'artisan sont communiquées au client. */
export const CONTACT_REVEALED: ProTargetStatus[] = ['ACCEPTED', 'QUOTED', 'HIRED'];

export function canRespond(status: ProTargetStatus): boolean {
  return RESPONDABLE.includes(status);
}
export function canHire(status: ProTargetStatus): boolean {
  return HIREABLE.includes(status);
}

/** Nettoie une liste saisie (compétences, langues…) : trim, dédoublonnage insensible à la casse, plafond. */
export function cleanList(list: string[] | undefined, max: number, maxLen = 60): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list ?? []) {
    const v = raw.replace(/\s+/g, ' ').trim().slice(0, maxLen);
    const k = v.toLocaleLowerCase();
    if (!v || seen.has(k)) continue;
    seen.add(k);
    out.push(v);
    if (out.length >= max) break;
  }
  return out;
}

/** Assemble les phrases non vides de la présentation générée. */
export function composeBio(parts: (string | null | false | undefined)[]): string {
  return parts.filter((p): p is string => Boolean(p && p.trim())).map((p) => p.trim()).join(' ');
}

/** Référence lisible d'une demande : PR-7K3M9Q. */
export function requestReference(rand: () => number = Math.random): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += alphabet[Math.floor(rand() * alphabet.length)];
  return `PR-${s}`;
}

/** Une photo jointe à une demande doit venir du dossier de stockage du client (pas d'URL externe). */
export function isOwnRequestPhoto(url: string, userId: string): boolean {
  return url.includes(`pro-requests/${userId}/`);
}
