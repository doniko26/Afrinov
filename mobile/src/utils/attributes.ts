import type { CategoryAttribute } from '@/api/types';

/** Extrait un nombre d'une saisie libre : « 2 », « 2,5 », « 2 mois », « 1 000 ». */
export function parseAttributeNumber(raw: unknown): number | undefined {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : undefined;
  if (typeof raw !== 'string') return undefined;
  const compact = raw.replace(/[\s  ]/g, '').replace(',', '.');
  const m = compact.match(/-?\d+(?:\.\d+)?/);
  if (!m) return undefined;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : undefined;
}

export type AttributeErrorKind = 'required' | 'invalid';

/**
 * Nettoie les attributs saisis avant envoi : nombres normalisés, valeurs vides retirées,
 * clés inconnues de la catégorie ignorées. Renvoie aussi les erreurs par clé.
 */
export function normalizeAttributes(defs: CategoryAttribute[], attrs: Record<string, unknown>) {
  const clean: Record<string, unknown> = {};
  const errors: Record<string, AttributeErrorKind> = {};
  for (const a of defs) {
    const v = attrs[a.key];
    const empty = v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
    if (empty) {
      if (a.isRequired) errors[a.key] = 'required';
      continue;
    }
    if (a.type === 'NUMBER') {
      const n = parseAttributeNumber(v);
      if (n === undefined || (a.min !== null && n < a.min) || (a.max !== null && n > a.max)) errors[a.key] = 'invalid';
      else clean[a.key] = n;
    } else if (a.type === 'BOOLEAN') {
      clean[a.key] = v === true || v === 'true';
    } else {
      clean[a.key] = v;
    }
  }
  return { clean, errors };
}
