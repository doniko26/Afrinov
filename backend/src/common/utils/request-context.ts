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

/**
 * Adresse du client, sans faire confiance à ce que le client écrit lui-même.
 * `X-Forwarded-For` peut être inventé (Render ne fait qu'ajouter à la liste) : on ne le lit donc jamais.
 * Sur Render (derrière Cloudflare), `CF-Connecting-IP` est réécrit par Cloudflare ; ailleurs on prend `req.ip`
 * (calculé par Express selon « trust proxy »).
 */
export function clientIp(req: Request): string | undefined {
  const cf = process.env.RENDER ? req.headers['cf-connecting-ip'] : undefined;
  if (typeof cf === 'string' && cf.length) return cf.trim();
  return req.ip ?? undefined;
}
