import { Platform, TextStyle, ViewStyle } from 'react-native';

/**
 * Design system Occa’Z Market — inspiré des écrans de référence :
 * bandeau indigo doux, textes bleu ardoise, boutons pilule verts,
 * cartes blanches très arrondies, illustrations pastel.
 */
export const colors = {
  primary: '#8288F6',
  primaryDark: '#6A70E8',
  primarySoft: '#EEF0FE',
  primaryTint: '#D4D5FF',

  ink: '#4A5E7F',
  inkStrong: '#3B4C6B',
  inkSoft: '#6B7A96',
  muted: '#A0ABBD',
  mutedSoft: '#B8C0CD',

  bg: '#F7F8FA',
  card: '#FFFFFF',
  border: '#EFF0F2',
  borderStrong: '#E1E5EC',
  segment: '#DDE0E7',
  blob: '#EDF0F5',
  info: '#EDF1F4',

  success: '#63C070',
  successDark: '#59A066',
  successSoft: '#E4F6E7',
  toggle: '#7A9E3A',

  danger: '#EF7F7B',
  dangerDark: '#D9605C',
  dangerSoft: '#FDECEB',
  warning: '#F4BD58',
  warningSoft: '#FDF3DD',

  coral: '#F08D6D',
  yellow: '#F4BD58',
  pink: '#F2A3AE',
  mint: '#7ADBC4',
  lavender: '#C2C4F4',
  sky: '#C1DAF8',
  peach: '#F8D8A9',
  navy: '#4E6285',

  white: '#FFFFFF',
  overlay: 'rgba(43, 55, 82, 0.45)',
} as const;

export const fonts = {
  regular: 'Nunito_400Regular',
  semibold: 'Nunito_600SemiBold',
  bold: 'Nunito_700Bold',
  extrabold: 'Nunito_800ExtraBold',
} as const;

export const type = {
  display: { fontFamily: fonts.extrabold, fontSize: 28, lineHeight: 34, color: colors.ink },
  h1: { fontFamily: fonts.extrabold, fontSize: 24, lineHeight: 31, color: colors.ink },
  h2: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 26, color: colors.ink },
  title: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 24, color: colors.ink },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 23, color: colors.ink },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 23, color: colors.ink },
  small: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  smallStrong: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20, color: colors.ink },
  caption: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 17, color: colors.muted },
  tiny: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, color: colors.inkSoft },
  price: { fontFamily: fonts.extrabold, fontSize: 17, lineHeight: 22, color: colors.inkStrong },
} satisfies Record<string, TextStyle>;

export type TypeVariant = keyof typeof type;

export const radius = { xs: 8, sm: 12, md: 16, lg: 20, xl: 26, pill: 999 } as const;
export const space = { xxs: 4, xs: 8, sm: 12, md: 16, lg: 20, xl: 24, xxl: 32 } as const;

export const shadow = {
  card: Platform.select<ViewStyle>({
    ios: { shadowColor: '#4A5E7F', shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } },
    android: { elevation: 3, shadowColor: '#4A5E7F' },
    default: { boxShadow: '0px 8px 24px rgba(74, 94, 127, 0.10)' } as ViewStyle,
  }),
  soft: Platform.select<ViewStyle>({
    ios: { shadowColor: '#4A5E7F', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
    android: { elevation: 2, shadowColor: '#4A5E7F' },
    default: { boxShadow: '0px 4px 14px rgba(74, 94, 127, 0.08)' } as ViewStyle,
  }),
  button: Platform.select<ViewStyle>({
    ios: { shadowColor: '#4A5E7F', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
    android: { elevation: 4, shadowColor: '#4A5E7F' },
    default: { boxShadow: '0px 6px 16px rgba(74, 94, 127, 0.14)' } as ViewStyle,
  }),
};

/** Couleurs pastel des cartes (repli si la catégorie n'a pas de couleur). */
export const pastel = ['#CFE7F7', '#F7D4D4', '#FFF1CC', '#E2DBF7', '#D4F0E6', '#FDE0E3', '#FFE5C7', '#DDF2D6'];
export const pastelFor = (seed: string) => {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return pastel[h % pastel.length];
};
