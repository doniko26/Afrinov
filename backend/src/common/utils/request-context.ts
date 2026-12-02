import type { Request } from 'express';
import { Lang, SUPPORTED_LANGS } from '../types';

/** Langue de la requête : en-tête x-lang, sinon Accept-Language, sinon fr. */
export function resolveLang(req: Request): Lang {
  const explicit = String(req.headers['x-lang'] ?? '').toLowerCase().slice(0, 2);
  if (SUPPORTED_LANGS.includes(explicit as Lang)) return explicit as Lang;
  const accept = String(req.headers['accept-language'] ?? '').toLowerCase();
  for (const part of accept.split(',')) {
    const code = part.trim().slice(0, 2);
    if (SUPPORTED_LANGS.includes(code as Lang)) return code as Lang;
  }
  return 'fr';
}

/** Devise d'affichage souhaitée par le client (x-currency), ex : XOF, GNF, NGN. */
export function resolveCurrency(req: Request): string | undefined {
  const value = String(req.headers['x-currency'] ?? '').toUpperCase().trim();
  return /^[A-Z]{3}$/.test(value) ? value : undefined;
}

export function clientIp(req: Request): string | undefined {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length) return fwd.split(',')[0].trim();
  return req.ip ?? undefined;
}
