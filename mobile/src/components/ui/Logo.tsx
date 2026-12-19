import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';

export const LOGO_NAVY = '#17306B';
export const LOGO_ORANGE = '#F59A23';
export const LOGO_LIGHT = '#EEF1FB';

/**
 * Logo Occa’Z Market « Repère » : repère de carte bleu nuit contenant un « A », cercles orange à sa pointe, sur carré clair arrondi.
 * `tile="none"` ne dessine que le motif, en version claire (à poser sur un fond bleu nuit).
 */
export function Logo({ size = 56, tile = 'square' }: { size?: number; tile?: 'square' | 'none' }) {
  const onDark = tile === 'none';
  const pin = onDark ? '#FFFFFF' : LOGO_NAVY;
  const hole = onDark ? LOGO_NAVY : '#FFFFFF';
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120" accessibilityLabel="Occa’Z Market">
      {onDark ? null : <Rect width={120} height={120} rx={28} fill={LOGO_LIGHT} />}
      {onDark ? null : <Rect x={1} y={1} width={118} height={118} rx={27} fill="none" stroke={LOGO_NAVY} strokeOpacity={0.15} strokeWidth={2} />}
      <Ellipse cx={60} cy={99} rx={32} ry={9} fill="none" stroke={LOGO_ORANGE} strokeOpacity={0.45} strokeWidth={2} />
      <Ellipse cx={60} cy={99} rx={21} ry={5.5} fill="none" stroke={LOGO_ORANGE} strokeWidth={2} />
      <Path d="M60 94 C52 82 32 68 32 50 A28 28 0 1 1 88 50 C88 68 68 82 60 94 Z" fill={pin} />
      <Circle cx={60} cy={50} r={17} fill={hole} />
      <Path d="M50 61 L60 38 L70 61" fill="none" stroke={onDark ? '#FFFFFF' : LOGO_NAVY} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M54 54 H66" stroke={LOGO_ORANGE} strokeWidth={4} strokeLinecap="round" />
    </Svg>
  );
}
