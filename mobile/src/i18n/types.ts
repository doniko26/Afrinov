import type { fr } from './fr';

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
/** Toutes les langues doivent fournir exactement les mêmes clés que le français. */
export type Dictionary = Widen<typeof fr>;

type Leaves<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];

export type TKey = Leaves<typeof fr>;
export type Lang = 'fr' | 'en' | 'pt';
export type TParams = Record<string, string | number | null | undefined>;
