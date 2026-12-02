import { useCallback } from 'react';
import { getLocales } from 'expo-localization';
import { usePrefs } from '@/store/prefs';
import { fr } from './fr';
import { en } from './en';
import { pt } from './pt';
import type { Dictionary, Lang, TKey, TParams } from './types';

export type { Lang, TKey, TParams };

const DICTS: Record<Lang, Dictionary> = { fr, en, pt };
export const LANGS: { code: Lang; label: string; flag: string }[] = [
  { code: 'fr', label: 'Français', flag: '🇫🇷' },
  { code: 'en', label: 'English', flag: '🇬🇧' },
  { code: 'pt', label: 'Português', flag: '🇵🇹' },
];

export function deviceLang(): Lang {
  const code = getLocales()[0]?.languageCode ?? 'fr';
  return code === 'en' || code === 'pt' ? code : 'fr';
}

export function translate(lang: Lang, key: TKey | string, params?: TParams): string {
  const lookup = (d: Dictionary) =>
    key.split('.').reduce<unknown>((acc, k) => (acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[k] : undefined), d);
  const raw = lookup(DICTS[lang]) ?? lookup(fr);
  if (typeof raw !== 'string') return key;
  return raw.replace(/\{(\w+)\}/g, (_m, p: string) => (params?.[p] ?? '') + '');
}

/** Listes traduites (ex. réponses rapides de la messagerie). */
export function translateList(lang: Lang, key: string): string[] {
  const lookup = (d: Dictionary) =>
    key.split('.').reduce<unknown>((acc, k) => (acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[k] : undefined), d);
  const raw = lookup(DICTS[lang]) ?? lookup(fr);
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
}

/** Hook de traduction : `const { t, lang } = useT(); t('home.recent')` */
export function useT() {
  const lang = usePrefs((s) => s.lang);
  const t = useCallback((key: TKey, params?: TParams) => translate(lang, key, params), [lang]);
  /** clés dynamiques (enums renvoyés par l'API) */
  const te = useCallback((key: string, params?: TParams) => translate(lang, key, params), [lang]);
  const tl = useCallback((key: string) => translateList(lang, key), [lang]);
  return { t, te, tl, lang };
}
