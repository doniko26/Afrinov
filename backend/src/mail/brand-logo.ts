import sharp from 'sharp';

const NAVY = '#17306B';
const ORANGE = '#F59A23';

/** Logo Occa’Z Market « Repère » — même dessin que l'application (carré clair, repère de carte bleu nuit avec un « A »). */
const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 120 120">
<rect width="120" height="120" rx="28" fill="#EEF1FB"/>
<rect x="1" y="1" width="118" height="118" rx="27" fill="none" stroke="${NAVY}" stroke-opacity="0.15" stroke-width="2"/>
<ellipse cx="60" cy="99" rx="32" ry="9" fill="none" stroke="${ORANGE}" stroke-opacity="0.45" stroke-width="2"/>
<ellipse cx="60" cy="99" rx="21" ry="5.5" fill="none" stroke="${ORANGE}" stroke-width="2"/>
<path d="M60 94 C52 82 32 68 32 50 A28 28 0 1 1 88 50 C88 68 68 82 60 94 Z" fill="${NAVY}"/>
<circle cx="60" cy="50" r="17" fill="#FFFFFF"/>
<path d="M50 61 L60 38 L70 61" fill="none" stroke="${NAVY}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M54 54 H66" stroke="${ORANGE}" stroke-width="4" stroke-linecap="round"/></svg>`;

let cached: Promise<Buffer | null> | null = null;

/**
 * PNG du logo (192 px, affiché à 48 px pour rester net sur écrans Retina), joint à l'e-mail en pièce « inline » :
 * Gmail ne lit pas le SVG et bloque souvent les images distantes.
 */
export function brandLogoPng(): Promise<Buffer | null> {
  cached ??= sharp(Buffer.from(LOGO_SVG)).resize(192, 192).png({ compressionLevel: 9 }).toBuffer().catch(() => null);
  return cached;
}
