const NAVY = '#17306B';
const ORANGE = '#F59A23';
const LIGHT = '#EEF1FB';

/**
 * Logo Occa’Z Market « Repère » : repère de carte bleu nuit contenant un « A », cercles orange à sa pointe, sur carré clair arrondi.
 * Dessiné dans un carré de 120 unités (même dessin que l'icône de l'application et du site).
 */
export function Logo({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label="Occa’Z Market" className={className}>
      <rect width="120" height="120" rx="28" fill={LIGHT} />
      <rect x="1" y="1" width="118" height="118" rx="27" fill="none" stroke={NAVY} strokeOpacity="0.15" strokeWidth="2" />
      <ellipse cx="60" cy="99" rx="32" ry="9" fill="none" stroke={ORANGE} strokeOpacity="0.45" strokeWidth="2" />
      <ellipse cx="60" cy="99" rx="21" ry="5.5" fill="none" stroke={ORANGE} strokeWidth="2" />
      <path d="M60 94 C52 82 32 68 32 50 A28 28 0 1 1 88 50 C88 68 68 82 60 94 Z" fill={NAVY} />
      <circle cx="60" cy="50" r="17" fill="#fff" />
      <path d="M50 61 L60 38 L70 61" fill="none" stroke={NAVY} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M54 54 H66" stroke={ORANGE} strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
