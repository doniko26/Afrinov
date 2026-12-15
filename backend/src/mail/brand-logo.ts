import sharp from 'sharp';

const NAVY = '#17306B';
const ORANGE = '#F59A23';

/** Logo Occa’Z Market « Horizon » — même dessin que l'application. */
const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<rect width="1024" height="1024" rx="230" fill="${NAVY}"/>
<path d="M330 640 L512 240 L694 640" fill="none" stroke="#FFFFFF" stroke-width="124" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="512" cy="580" r="64" fill="${ORANGE}"/>
<path d="M190 812 C350 700 674 700 834 812" fill="none" stroke="${ORANGE}" stroke-width="84" stroke-linecap="round"/></svg>`;

let cached: Promise<Buffer | null> | null = null;

/**
 * PNG du logo (192 px, affiché à 48 px pour rester net sur écrans Retina), joint à l'e-mail en pièce « inline » :
 * Gmail ne lit pas le SVG et bloque souvent les images distantes.
 */
export function brandLogoPng(): Promise<Buffer | null> {
  cached ??= sharp(Buffer.from(LOGO_SVG)).resize(192, 192).png({ compressionLevel: 9 }).toBuffer().catch(() => null);
  return cached;
}
