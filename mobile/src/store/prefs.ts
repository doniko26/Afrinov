import { create } from 'zustand';
import type { Lang } from '@/i18n/types';
import { storage } from './storage';

const KEY = 'afrinov.prefs';

interface PrefsState {
  lang: Lang;
  currency: string | null; // devise d'affichage (en-tête x-currency)
  countryCode: string | null; // pays de recherche par défaut
  hydrated: boolean;
  hydrate: (fallbackLang: Lang) => Promise<void>;
  set: (patch: Partial<Pick<PrefsState, 'lang' | 'currency' | 'countryCode'>>) => void;
}

export const usePrefs = create<PrefsState>((set, get) => ({
  lang: 'fr',
  currency: null,
  countryCode: null,
  hydrated: false,
  async hydrate(fallbackLang) {
    const saved = await storage.getJSON<Partial<PrefsState>>(KEY);
    set({
      lang: saved?.lang ?? fallbackLang,
      currency: saved?.currency ?? null,
      countryCode: saved?.countryCode ?? null,
      hydrated: true,
    });
  },
  set(patch) {
    set(patch);
    const { lang, currency, countryCode } = { ...get(), ...patch };
    void storage.setJSON(KEY, { lang, currency, countryCode });
  },
}));
