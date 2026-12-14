import type { Lang } from '@/i18n/types';

// en français : « la Guinée », « en Guinée » ; « le Sénégal », « au Sénégal »
const FR: Record<string, [article: string, at: string]> = {
  BF: ['le ', 'au '], BJ: ['le ', 'au '], CI: ['la ', 'en '], CM: ['le ', 'au '], CV: ['le ', 'au '], FR: ['la ', 'en '],
  GA: ['le ', 'au '], GH: ['le ', 'au '], GM: ['la ', 'en '], GN: ['la ', 'en '], GW: ['la ', 'en '], LR: ['le ', 'au '],
  MA: ['le ', 'au '], ML: ['le ', 'au '], MR: ['la ', 'en '], NE: ['le ', 'au '], NG: ['le ', 'au '], SL: ['la ', 'en '],
  SN: ['le ', 'au '], TG: ['le ', 'au '], US: ['les ', 'aux '],
};

/** Nom du pays avec son article : « la Guinée ». */
export function theCountry(code: string, name: string, lang: Lang): string {
  return lang === 'fr' && FR[code] ? `${FR[code][0]}${name}` : name;
}

/** Nom du pays avec sa préposition de lieu : « au Sénégal ». */
export function inCountry(code: string, name: string, lang: Lang): string {
  if (lang === 'fr') return FR[code] ? `${FR[code][1]}${name}` : `dans ce pays (${name})`;
  return `${lang === 'pt' ? 'em' : 'in'} ${name}`;
}
