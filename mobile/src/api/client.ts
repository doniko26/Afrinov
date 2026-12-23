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

let reporter: ((message: string, props?: Record<string, unknown>) => void) | null = null;
/** Branche la remontée des erreurs serveur inattendues (5xx) vers la mesure d'usage. */
export function setApiErrorReporter(fn: typeof reporter): void {
  reporter = fn;
}

let phoneRequired: (() => void) | null = null;
/** Action refusée faute de numéro vérifié : l'application ouvre l'écran de vérification. */
export function setPhoneRequiredHandler(fn: typeof phoneRequired): void {
  phoneRequired = fn;
}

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

interface Transport {
  status: number;
  ok: boolean;
  statusText: string;
  text: string;
}

async function fetchJson(url: string, method: string, headers: Record<string, string>, body: string | undefined, timeoutMs: number): Promise<Transport> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method, headers, body, signal: controller.signal });
    return { status: res.status, ok: res.ok, statusText: res.statusText, text: await res.text() };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Envoi multipart (photos, avatar…) via XMLHttpRequest.
 * Depuis Expo SDK 55+, le fetch global (expo/fetch) refuse les fichiers locaux `{ uri, name, type }`
 * ("Unsupported FormDataPart implementation") : XHR, lui, les lit nativement et diffuse le fichier sans le charger en mémoire JS.
 */
function xhrUpload(url: string, method: string, headers: Record<string, string>, form: FormData, timeoutMs: number): Promise<Transport> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.timeout = timeoutMs;
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v); // pas de Content-Type : la frontière multipart est posée automatiquement
    xhr.onload = () => resolve({ status: xhr.status, ok: xhr.status >= 200 && xhr.status < 300, statusText: xhr.statusText, text: xhr.responseText ?? '' });
    xhr.onerror = () => reject(new Error('network'));
    xhr.ontimeout = () => reject(Object.assign(new Error('timeout'), { name: 'AbortError' }));
    xhr.onabort = () => reject(Object.assign(new Error('abort'), { name: 'AbortError' }));
    xhr.send(form as unknown as XMLHttpRequestBodyInit);
  });
}

/** Délais entre deux essais quand le serveur se réveille (≈ 50 s au total : la durée d'un réveil). */
const WAKE_DELAYS_MS = [2_000, 4_000, 6_000, 8_000, 10_000, 10_000, 10_000];
const NETWORK_RETRIES = 2;
const WAKING_STATUSES = new Set([502, 503, 504]);
/** Appels POST sans effet de bord : on peut les rejouer sans risque. */
const WAKE_SAFE_POST = new Set(['/auth/check-email', '/auth/login', '/auth/google', '/auth/refresh', '/auth/phone-login/check', '/auth/phone-login/login']);
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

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
        // Seul un refus définitif (jeton invalide, expiré ou révoqué) déconnecte. Un serveur qui se réveille (502/503/504), une limite de
        // débit (429) ou une erreur passagère (5xx) ne doivent PAS faire perdre la session : on garde le jeton et on réessaiera.
        if (res.status === 400 || res.status === 401 || res.status === 403) await useAuth.getState().signOut();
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

  const url = `${API_URL}${path}${buildQuery(opts.query)}`;
  const method = opts.method ?? (opts.body !== undefined || opts.form ? 'POST' : 'GET');
  const timeoutMs = opts.timeoutMs ?? (opts.form ? 120_000 : 60_000);
  // Serveur en réveil (hébergeur gratuit) : 502/503/504 = la requête n'a pas atteint l'application, on réessaie
  // quelques secondes plus tard au lieu d'afficher une erreur. Réservé aux lectures et aux appels de connexion sans effet de bord.
  const retryable = !opts.form && (method === 'GET' || WAKE_SAFE_POST.has(path.split('?')[0]));
  let res!: Transport;
  for (let attempt = 0; ; attempt++) {
    try {
      res = opts.form
        ? await xhrUpload(url, method, headers, opts.form, timeoutMs)
        : await fetchJson(url, method, headers, opts.body !== undefined ? JSON.stringify(opts.body) : undefined, timeoutMs);
    } catch (e) {
      const aborted = (e as Error)?.name === 'AbortError';
      if (retryable && !aborted && attempt < NETWORK_RETRIES) {
        await sleep(WAKE_DELAYS_MS[attempt]);
        continue;
      }
      throw new ApiError(0, 'network', aborted ? 'timeout' : (e as Error)?.message ?? 'network', { cause: aborted ? 'timeout' : (e as Error)?.message });
    }
    if (retryable && WAKING_STATUSES.has(res.status) && attempt < WAKE_DELAYS_MS.length) {
      await sleep(WAKE_DELAYS_MS[attempt]);
      continue;
    }
    break;
  }

  if (res.status === 401 && token && !retried && path !== '/auth/refresh') {
    if (await refreshTokens()) return api<T>(path, opts, true);
  }

  const text = res.text;
  let data: unknown;
  try {
    data = text ? (JSON.parse(text) as unknown) : undefined;
  } catch {
    // réponse non JSON (page HTML d'un hébergeur : 502/503/504 quand le serveur plante, redémarre ou se réveille)
    reporter?.(`HTTP ${res.status}`, { path: path.split('?')[0], status: res.status });
    throw new ApiError(res.status, 'server', `Erreur serveur (HTTP ${res.status})`, { cause: `HTTP ${res.status}` });
  }
  if (!res.ok) {
    const err = (data ?? {}) as Partial<ApiErrorBody>;
    if (err.code === 'errors.auth.phoneNotVerified') phoneRequired?.();
    if (res.status >= 500) reporter?.(err.code ?? `HTTP ${res.status}`, { path: path.split('?')[0], status: res.status });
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
