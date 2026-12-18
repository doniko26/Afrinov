import sharp from 'sharp';

/**
 * Empreinte perceptuelle « dHash » 64 bits d'une image : deux photos identiques ou recompressées / redimensionnées
 * ont des empreintes (quasi) identiques. Sert à repérer une photo volée à une autre annonce.
 */
export async function perceptualHash(buffer: Buffer): Promise<string | null> {
  try {
    const { data } = await sharp(buffer, { limitInputPixels: 50_000_000 })
      .rotate()
      .grayscale()
      .resize(9, 8, { fit: 'fill' })
      .raw()
      .toBuffer({ resolveWithObject: true });
    let bits = 0n;
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        bits = (bits << 1n) | (data[y * 9 + x] > data[y * 9 + x + 1] ? 1n : 0n);
      }
    }
    return bits.toString(16).padStart(16, '0');
  } catch {
    return null;
  }
}

/** 4 tranches de 16 bits : si deux empreintes diffèrent de 3 bits au plus, au moins une tranche est identique. */
export function hashBands(hash: string): number[] {
  return [0, 4, 8, 12].map((i) => parseInt(hash.slice(i, i + 4), 16));
}

export function hammingDistance(a: string, b: string): number {
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let n = 0;
  while (x) {
    n += Number(x & 1n);
    x >>= 1n;
  }
  return n;
}

/** Seuil de ressemblance retenu (en bits différents sur 64). */
export const PHOTO_MATCH_MAX_DISTANCE = 3;
