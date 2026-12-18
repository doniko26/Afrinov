import { usePrefs } from '@/store/prefs';

/** Fichier prêt à être envoyé (même forme que celle attendue par l'API d'envoi de photos). */
export interface UploadFile {
  uri: string;
  name?: string | null;
  mimeType?: string | null;
  file?: File;
}

interface PickedAsset extends UploadFile {
  width?: number;
  height?: number;
  fileName?: string | null;
}

/** Plus grand côté (px) et qualité JPEG des photos envoyées en mode économie de données. */
export const SAVER_MAX_SIDE = 1280;
export const SAVER_QUALITY = 0.6;

/** Qualité demandée au sélecteur de photos : plus basse en mode économie de données. */
export const pickerQuality = (normal: number): number => (usePrefs.getState().dataSaver ? Math.min(normal, SAVER_QUALITY) : normal);

/** Taille cible (px) d'une image : réduite seulement si elle dépasse `max`, proportions conservées. */
export function targetSize(width: number | undefined, height: number | undefined, max = SAVER_MAX_SIDE): { width: number } | { height: number } | null {
  if (!width || !height) return null;
  if (Math.max(width, height) <= max) return null;
  return width >= height ? { width: max } : { height: max };
}

/**
 * Module natif optionnel : s'il n'est pas installé dans l'application, on envoie l'image d'origine
 * (le mode économie de données se limite alors à la qualité du sélecteur). Aucun plantage possible.
 */
function loadManipulator(): any | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-image-manipulator');
  } catch {
    return null;
  }
}

/** En mode économie de données : redimensionne (1280 px) et recompresse (JPEG 60 %). Sinon, renvoie l'image telle quelle. */
export async function prepareImage(asset: PickedAsset): Promise<UploadFile> {
  const base: UploadFile = { uri: asset.uri, name: asset.fileName ?? asset.name, mimeType: asset.mimeType, file: asset.file };
  if (!usePrefs.getState().dataSaver) return base;
  const mod = loadManipulator();
  if (!mod) return base;
  try {
    const size = targetSize(asset.width, asset.height);
    const format = mod.SaveFormat?.JPEG ?? 'jpeg';
    let uri: string | undefined;
    if (typeof mod.manipulate === 'function') {
      const ctx = mod.manipulate(asset.uri);
      if (size) ctx.resize(size);
      const img = await ctx.renderAsync();
      uri = (await img.saveAsync({ compress: SAVER_QUALITY, format })).uri;
    } else if (typeof mod.manipulateAsync === 'function') {
      uri = (await mod.manipulateAsync(asset.uri, size ? [{ resize: size }] : [], { compress: SAVER_QUALITY, format })).uri;
    }
    if (!uri) return base;
    const name = (base.name ?? `photo_${Date.now()}.jpg`).replace(/\.\w+$/, '') + '.jpg';
    return { uri, name, mimeType: 'image/jpeg' };
  } catch {
    return base; // jamais bloquer un envoi à cause de la compression
  }
}
