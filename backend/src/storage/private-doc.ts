import { createHmac, timingSafeEqual } from 'crypto';

/** Durée de validité d'un lien de PDF privé (CV, candidatures) : assez pour ouvrir une liste, trop court pour circuler. */
export const PRIVATE_DOC_TTL_SECONDS = 2 * 3600;

/** Seuls les PDF de CV et de candidatures passent par ce chemin (jamais les pièces d'identité, qui ont leur propre accès). */
export const PRIVATE_DOC_KEY = /^private\/(cv|applications)\/[\w./-]+\.pdf$/i;

export const isPrivateDocKey = (key: string): boolean => PRIVATE_DOC_KEY.test(key) && !key.includes('..');

/** Photos d'état des lieux : mêmes liens signés et temporaires. */
export const PRIVATE_PHOTO_KEY = /^private\/inspections\/[\w./-]+\.webp$/i;
export const isPrivatePhotoKey = (key: string): boolean => PRIVATE_PHOTO_KEY.test(key) && !key.includes('..');
/** Miniature d'une photo (même convention que les images publiques : `<nom>_thumb.webp`). */
export const thumbKeyOf = (key: string): string => key.replace(/\.webp$/, '_thumb.webp');

const mac = (key: string, expires: number, secret: string) => createHmac('sha256', secret).update(`doc:${key}:${expires}`).digest('hex');

/** Jeton signé : `expires` en secondes Unix. */
export function signPrivateDoc(key: string, secret: string, now = Date.now(), ttl = PRIVATE_DOC_TTL_SECONDS): { expires: number; sig: string } {
  const expires = Math.floor(now / 1000) + ttl;
  return { expires, sig: mac(key, expires, secret) };
}

export function verifyPrivateDoc(key: string, expires: number, sig: string, secret: string, now = Date.now()): boolean {
  if (!secret || !(isPrivateDocKey(key) || isPrivatePhotoKey(key)) || !Number.isFinite(expires) || expires < Math.floor(now / 1000)) return false;
  const expected = Buffer.from(mac(key, expires, secret), 'hex');
  const given = Buffer.from(/^[0-9a-f]{64}$/i.test(sig) ? sig : '', 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}
