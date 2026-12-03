import sharp from 'sharp';

const NAVY = '#17306B';
const ORANGE = '#F59A23';
const SWOOSH = 'M206 766 C338 520 612 384 856 374 C668 458 520 606 364 802 C300 806 238 794 206 766 Z';

/** Logo AFRINOV (losange bleu nuit, « A » blanc, courbe orange) — même dessin que l'application. */
const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<g transform="rotate(45 512 512)"><rect x="140" y="140" width="744" height="744" rx="210" fill="${NAVY}"/></g>
<g transform="translate(512 520) scale(.78) translate(-512 -512)">
<path d="M366 650 L512 238 L706 792" fill="none" stroke="#FFFFFF" stroke-width="140" stroke-linecap="round" stroke-linejoin="round"/>
<path d="${SWOOSH}" fill="${NAVY}" stroke="${NAVY}" stroke-width="52" stroke-linejoin="round"/>
<path d="${SWOOSH}" fill="${ORANGE}"/></g></svg>`;

let cached: Promise<Buffer | null> | null = null;

/**
 * PNG du logo (192 px, affiché à 48 px pour rester net sur écrans Retina), joint à l'e-mail en pièce « inline » :
 * Gmail ne lit pas le SVG et bloque souvent les images distantes.
 */
export function brandLogoPng(): Promise<Buffer | null> {
  cached ??= sharp(Buffer.from(LOGO_SVG)).resize(192, 192).png({ compressionLevel: 9 }).toBuffer().catch(() => null);
  return cached;
}
