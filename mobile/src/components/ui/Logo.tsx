import Svg, { G, Path, Rect } from 'react-native-svg';

export const LOGO_NAVY = '#17306B';
export const LOGO_ORANGE = '#F59A23';

const SWOOSH = 'M206 766 C338 520 612 384 856 374 C668 458 520 606 364 802 C300 806 238 794 206 766 Z';

/**
 * Logo AFRINOV : un « A » blanc traversé d'une courbe orange, sur losange bleu nuit.
 * `tile="none"` ne dessine que le A + la courbe (à poser sur un fond bleu nuit).
 */
export function Logo({ size = 56, tile = 'diamond' }: { size?: number; tile?: 'diamond' | 'none' }) {
  const glyph = (
    <>
      <Path d="M366 650 L512 238 L706 792" fill="none" stroke="#FFFFFF" strokeWidth={140} strokeLinecap="round" strokeLinejoin="round" />
      <Path d={SWOOSH} fill={LOGO_NAVY} stroke={LOGO_NAVY} strokeWidth={52} strokeLinejoin="round" />
      <Path d={SWOOSH} fill={LOGO_ORANGE} />
    </>
  );
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024" accessibilityLabel="AFRINOV">
      {tile === 'diamond' ? (
        <>
          <G transform="rotate(45 512 512)">
            <Rect x={140} y={140} width={744} height={744} rx={210} fill={LOGO_NAVY} />
          </G>
          <G transform="translate(512 520) scale(0.78) translate(-512 -512)">{glyph}</G>
        </>
      ) : (
        glyph
      )}
    </Svg>
  );
}