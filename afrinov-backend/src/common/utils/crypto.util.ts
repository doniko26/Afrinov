import { createHash, randomBytes, randomInt, timingSafeEqual } from 'crypto';

/** Hachage déterministe (SHA-256 + poivre) pour refresh tokens et codes OTP. */
export function hashToken(value: string, pepper: string): string {
  return createHash('sha256').update(`${pepper}:${value}`).digest('hex');
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export function randomToken(bytes = 48): string {
  return randomBytes(bytes).toString('base64url');
}

/** Code numérique (OTP, code de livraison). */
export function randomDigits(length = 6): string {
  let code = '';
  for (let i = 0; i < length; i++) code += randomInt(0, 10).toString();
  return code;
}

const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans 0/O/1/I

/** Référence lisible : AFR-7KQ2M9, CMD-…, LIV-… */
export function humanReference(prefix: string, length = 6): string {
  let ref = '';
  for (let i = 0; i < length; i++) ref += REF_ALPHABET[randomInt(0, REF_ALPHABET.length)];
  return `${prefix}-${ref}`;
}
