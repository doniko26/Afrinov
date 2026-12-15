const NAVY = '#17306B';
const ORANGE = '#F59A23';

/** Logo Occa’Z Market « Horizon » (carré bleu nuit arrondi, « A » blanc, soleil et colline orange). */
export function Logo({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 1024 1024" role="img" aria-label="Occa’Z Market" className={className}>
      <rect width="1024" height="1024" rx="230" fill={NAVY} />
      <path d="M330 640 L512 240 L694 640" fill="none" stroke="#fff" strokeWidth="124" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="512" cy="580" r="64" fill={ORANGE} />
      <path d="M190 812 C350 700 674 700 834 812" fill="none" stroke={ORANGE} strokeWidth="84" strokeLinecap="round" />
    </svg>
  );
}
