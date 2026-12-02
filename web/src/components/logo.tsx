const NAVY = '#17306B';
const ORANGE = '#F59A23';
const SWOOSH = 'M206 766 C338 520 612 384 856 374 C668 458 520 606 364 802 C300 806 238 794 206 766 Z';

/** Logo AFRINOV (losange bleu nuit, « A » blanc, courbe orange). */
export function Logo({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 1024 1024" role="img" aria-label="AFRINOV" className={className}>
      <g transform="rotate(45 512 512)">
        <rect x="140" y="140" width="744" height="744" rx="210" fill={NAVY} />
      </g>
      <g transform="translate(512 520) scale(.78) translate(-512 -512)">
        <path d="M366 650 L512 238 L706 792" fill="none" stroke="#fff" strokeWidth="140" strokeLinecap="round" strokeLinejoin="round" />
        <path d={SWOOSH} fill={NAVY} stroke={NAVY} strokeWidth="52" strokeLinejoin="round" />
        <path d={SWOOSH} fill={ORANGE} />
      </g>
    </svg>
  );
}
