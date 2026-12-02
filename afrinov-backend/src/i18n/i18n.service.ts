import { Injectable } from '@nestjs/common';
import { Lang, SUPPORTED_LANGS } from '../common/types';
import fr from './locales/fr.json';
import en from './locales/en.json';
import pt from './locales/pt.json';

type Dict = Record<string, unknown>;
const DICTIONARIES: Record<Lang, Dict> = { fr, en, pt };

export type TranslateParams = Record<string, string | number | null | undefined>;

@Injectable()
export class I18nService {
  /** Traduit une clé "a.b.c" ; renvoie la clé si introuvable. */
  t(key: string, lang: Lang = 'fr', params?: TranslateParams): string {
    const raw = this.lookup(DICTIONARIES[lang] ?? DICTIONARIES.fr, key) ?? this.lookup(DICTIONARIES.fr, key);
    if (typeof raw !== 'string') return key;
    return raw.replace(/\{(\w+)\}/g, (_m, p: string) =>
      params && params[p] !== undefined && params[p] !== null ? String(params[p]) : '',
    );
  }

  has(key: string): boolean {
    return typeof this.lookup(DICTIONARIES.fr, key) === 'string';
  }

  /** Renvoie { fr, en, pt } pour une clé (utile pour stocker un libellé multilingue). */
  all(key: string, params?: TranslateParams): Record<Lang, string> {
    return SUPPORTED_LANGS.reduce(
      (acc, l) => ({ ...acc, [l]: this.t(key, l, params) }),
      {} as Record<Lang, string>,
    );
  }

  private lookup(dict: Dict, key: string): unknown {
    return key.split('.').reduce<unknown>((acc, part) => {
      if (acc && typeof acc === 'object') return (acc as Dict)[part];
      return undefined;
    }, dict);
  }
}
