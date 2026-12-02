'use client';
import { useCallback } from 'react';
import { useAuth } from '@/lib/store';
import type { Lang } from '@/lib/types';
import { en } from './en';
import { fr, type TKey } from './fr';
import { pt } from './pt';

export type { TKey };
export const LANGS: { code: Lang; label: string; flag: string }[] = [
  { code: 'fr', label: 'Français', flag: '🇫🇷' },
  { code: 'en', label: 'English', flag: '🇬🇧' },
  { code: 'pt', label: 'Português', flag: '🇵🇹' },
];

const DICTS: Record<Lang, Record<TKey, string>> = { fr, en, pt };

function interpolate(text: string, params?: Record<string, string | number>): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (_, k: string) => (params[k] !== undefined ? String(params[k]) : `{${k}}`));
}

export function translate(lang: Lang, key: TKey, params?: Record<string, string | number>): string {
  return interpolate(DICTS[lang][key] ?? fr[key] ?? key, params);
}

/** Libellé d'une valeur d'énumération de l'API (ex. te('ListingStatus', 'ACTIVE')). */
export function translateEnum(lang: Lang, group: string, value: string | null | undefined): string {
  if (!value) return '—';
  const key = `${group}.${value}` as TKey;
  return DICTS[lang][key] ?? fr[key] ?? value;
}

export function useT() {
  const lang = useAuth((s) => s.lang);
  const t = useCallback((key: TKey, params?: Record<string, string | number>) => translate(lang, key, params), [lang]);
  const te = useCallback((group: string, value: string | null | undefined) => translateEnum(lang, group, value), [lang]);
  /** Texte traduit d'un objet { fr, en, pt } renvoyé par l'API. */
  const tl = useCallback((v: Partial<Record<Lang, string>> | null | undefined) => (v ? (v[lang] ?? v.fr ?? Object.values(v)[0] ?? '') : ''), [lang]);
  return { t, te, tl, lang };
}
