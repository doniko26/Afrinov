import Svg, { Circle, Path, Rect } from 'react-native-svg';

export const LOGO_NAVY = '#17306B';
export const LOGO_ORANGE = '#F59A23';

/**
 * Logo Occa’Z Market « Horizon » : un « A » blanc, un soleil et une colline orange, sur carré bleu nuit arrondi.
 * `tile="none"` ne dessine que le motif (à poser sur un fond bleu nuit).
 */
export function Logo({ size = 56, tile = 'square' }: { size?: number; tile?: 'square' | 'none' }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024" accessibilityLabel="Occa’Z Market">
      {tile === 'square' ? <Rect width={1024} height={1024} rx={230} fill={LOGO_NAVY} /> : null}
      <Path d="M330 640 L512 240 L694 640" fill="none" stroke="#FFFFFF" strokeWidth={124} strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={512} cy={580} r={64} fill={LOGO_ORANGE} />
      <Path d="M190 812 C350 700 674 700 834 812" fill="none" stroke={LOGO_ORANGE} strokeWidth={84} strokeLinecap="round" />
    </Svg>
  );
}
