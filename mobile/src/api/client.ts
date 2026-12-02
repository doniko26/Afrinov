import Constants from 'expo-constants';
import { useAuth } from '@/store/auth';
import { usePrefs } from '@/store/prefs';
import type { ApiErrorBody, Tokens } from './types';

export const API_URL: string = (
  process.env.EXPO_PUBLIC_API_URL ??
  (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ??
  'http://localhost:4000/api/v1'
).replace(/\/$/, '');

/**
 * Réveille l'API (un hébergeur gratuit l'endort après ~15 min d'inactivité ; le réveil prend ~50 s).
 * Appelée dès l'ouverture de l'appli : toute réponse HTTP, même 404, prouve que le serveur est debout.
 */
export function wakeApi(): void {
  fetch(`${API_URL}/health/ping`, { cache: 'no-store' }).catch(() => undefined);
}

/** Origine du serveur (sans /api/v1) — utilisée par Socket.IO. */
export const API_ORIGIN = API_URL.replace(/\/api\/v\d+$/, '');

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

type Query = Record<string, string | number | boolean | null | undefined | string[]>;

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Query;
  form?: FormData;
  auth?: boolean; // envoie le token si disponible (défaut : oui)
  timeoutMs?: number;
}

function buildQuery(query?: Query): string {
  if (!query) return '';
  const parts: string[] = [];
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === '') continue;
    const value = Array.isArray(v) ? v.join(',') : String(v);
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(value)}`);
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

let refreshing: Promise<boolean> | null = null;

/** Rotation du refresh token — une seule requête à la fois même si plusieurs appels échouent en 401. */
async function refreshTokens(): Promise<boolean> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const tokens = useAuth.getState().tokens;
    if (!tokens?.refreshToken) return false;
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: tokens.refreshToken }),
      });
      if (!res.ok) {
        await useAuth.getState().signOut();
        return false;
      }
      await useAuth.getState().setTokens((await res.json()) as Tokens);
      return true;
    } catch {
      return false;
    } finally {
      setTimeout(() => (refreshing = null), 0);
    }
  })();
  return refreshing;
}

export async function api<T>(path: string, opts: RequestOptions = {}, retried = false): Promise<T> {
  const { lang, currency } = usePrefs.getState();
  const token = useAuth.getState().tokens?.accessToken;
  const headers: Record<string, string> = { 'x-lang': lang, Accept: 'application/json' };
  if (currency) headers['x-currency'] = currency;
  if (opts.auth !== false && token) headers.Authorization = `Bearer ${token}`;
  if (opts.body !== undefined && !opts.form) headers['Content-Type'] = 'application/json';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? (opts.form ? 120_000 : 60_000));
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}${buildQuery(opts.query)}`, {
      method: opts.method ?? (opts.body !== undefined || opts.form ? 'POST' : 'GET'),
      headers,
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
      signal: controller.signal,
    });
  } catch (e) {
    const aborted = (e as Error)?.name === 'AbortError';
    throw new ApiError(0, 'network', aborted ? 'timeout' : (e as Error)?.message ?? 'network', { cause: aborted ? 'timeout' : (e as Error)?.message });
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 401 && token && !retried && path !== '/auth/refresh') {
    if (await refreshTokens()) return api<T>(path, opts, true);
  }

  const text = await res.text();
  let data: unknown;
  try {
    data = text ? (JSON.parse(text) as unknown) : undefined;
  } catch {
    // réponse non JSON (page HTML d'un hébergeur : 502/503/504 quand le serveur plante, redémarre ou se réveille)
    throw new ApiError(res.status, 'server', `Erreur serveur (HTTP ${res.status})`, { cause: `HTTP ${res.status}` });
  }
  if (!res.ok) {
    const err = (data ?? {}) as Partial<ApiErrorBody>;
    throw new ApiError(res.status, err.code ?? 'error', err.message ?? res.statusText, err.details);
  }
  return data as T;
}

/** Fichier local (ImagePicker / DocumentPicker) → partie de FormData. */
export function filePart(file: { uri: string; name?: string | null; mimeType?: string | null; file?: File }): Blob {
  if (file.file) return file.file; // web
  const raw = file.name ?? file.uri.split('/').pop() ?? 'upload.jpg';
  const safe = raw.replace(/[^\w.\-]+/g, '_');
  const name = /\.[a-z0-9]{2,5}$/i.test(safe) ? safe : `${safe}.jpg`;
  return { uri: file.uri, name, type: file.mimeType ?? 'image/jpeg' } as unknown as Blob;
}

export function errorMessage(e: unknown, fallback: string): string {
  if (e instanceof ApiError) {
    if (e.code === 'network') return fallback;
    const details = Array.isArray(e.details) ? ` (${(e.details as string[]).slice(0, 2).join(', ')})` : '';
    return `${e.message}${e.code === 'errors.common.validation' ? details : ''}`;
  }
  return fallback;
}
