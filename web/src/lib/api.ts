import { useAuth } from './store';
import type { Tokens } from './types';

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

type Query = Record<string, string | number | boolean | null | undefined>;

interface Options {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  form?: FormData;
  query?: Query;
  auth?: boolean;
  /** Jeton à utiliser sans l'enregistrer dans la session (contrôle des droits à la connexion). */
  token?: string;
}

export function qs(query?: Query): string {
  if (!query) return '';
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}

let refreshing: Promise<boolean> | null = null;

/** Rotation du refresh token : une seule requête à la fois même si plusieurs appels échouent en 401. */
async function refresh(): Promise<boolean> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const { tokens, setTokens, logout } = useAuth.getState();
    if (!tokens?.refreshToken) return false;
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: tokens.refreshToken }),
      });
      if (!res.ok) {
        // Seul un refus définitif déconnecte : un serveur qui se réveille (502/503/504), une limite (429) ou une erreur passagère gardent la session.
        if (res.status === 400 || res.status === 401 || res.status === 403) logout();
        return false;
      }
      setTokens((await res.json()) as Tokens);
      return true;
    } catch {
      return false;
    } finally {
      setTimeout(() => (refreshing = null), 0);
    }
  })();
  return refreshing;
}

export async function api<T>(path: string, opts: Options = {}, retried = false): Promise<T> {
  const { tokens, lang } = useAuth.getState();
  const headers: Record<string, string> = { Accept: 'application/json', 'x-lang': lang };
  const bearer = opts.token ?? (opts.auth !== false ? tokens?.accessToken : undefined);
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  if (opts.body !== undefined && !opts.form) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}${qs(opts.query)}`, {
      method: opts.method ?? (opts.body !== undefined || opts.form ? 'POST' : 'GET'),
      headers,
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    });
  } catch {
    throw new ApiError(0, 'network', 'network');
  }
  if (res.status === 401 && tokens && !retried && path !== '/auth/refresh' && opts.auth !== false && !opts.token) {
    if (await refresh()) return api<T>(path, opts, true);
  }
  const text = await res.text();
  let data: unknown;
  try {
    data = text ? (JSON.parse(text) as unknown) : undefined;
  } catch {
    // page HTML d'un hébergeur (502/503 pendant un réveil ou un redéploiement) : erreur claire plutôt qu'un plantage
    throw new ApiError(res.status, 'server', `HTTP ${res.status}`);
  }
  if (!res.ok) {
    const e = (data ?? {}) as { code?: string; message?: string; details?: unknown };
    throw new ApiError(res.status, e.code ?? 'error', e.message ?? res.statusText, e.details);
  }
  return data as T;
}

/** Télécharge un fichier protégé (pièces d'identité) et renvoie une URL d'objet affichable. */
export async function fetchBlobUrl(path: string): Promise<string> {
  const { tokens } = useAuth.getState();
  const res = await fetch(`${API_URL}${path}`, { headers: tokens ? { Authorization: `Bearer ${tokens.accessToken}` } : {} });
  if (!res.ok) throw new ApiError(res.status, 'error', res.statusText);
  return URL.createObjectURL(await res.blob());
}

export function errorText(e: unknown, fallback: string): string {
  if (e instanceof ApiError) {
    if (e.code === 'network') return fallback;
    const d = Array.isArray(e.details) ? ` (${(e.details as string[]).slice(0, 2).join(', ')})` : '';
    return `${e.message}${d}`;
  }
  return fallback;
}

/** URL absolue d'un média renvoyé par l'API (les chemins relatifs sont résolus sur l'origine de l'API). */
export function assetUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  if (/^(https?:|data:|blob:)/.test(url)) return url;
  try {
    return new URL(url, API_URL).toString();
  } catch {
    return url;
  }
}
