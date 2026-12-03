import { AppState, Platform } from 'react-native';
import { Analytics } from '@/api/endpoints';
import { storage } from '@/store/storage';

/**
 * Mesure d'usage anonyme (entonnoir de publication, recherches, erreurs) : les événements sont
 * regroupés puis envoyés par lots. Aucun échec ne doit jamais gêner l'utilisateur.
 */
type Event = { name: string; props?: Record<string, unknown> };

const ANON_KEY = 'afrinov.anon';
const FLUSH_MS = 12_000;
const MAX_QUEUE = 100;

let queue: Event[] = [];
let anonId: string | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let started = false;
let enabled = true;

async function ensureAnon(): Promise<string> {
  if (anonId) return anonId;
  let id = await storage.get(ANON_KEY).catch(() => null);
  if (!id) {
    id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
    await storage.set(ANON_KEY, id).catch(() => undefined);
  }
  anonId = id;
  return id;
}

export async function flushEvents(): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!queue.length) return;
  const batch = queue.splice(0, 20);
  try {
    await Analytics.send(batch, await ensureAnon(), Platform.OS);
  } catch {
    /* on abandonne ce lot : mieux vaut perdre une mesure que ralentir l'appli */
  }
  if (queue.length) timer = setTimeout(() => void flushEvents(), 1500);
}

/** Enregistre un événement (envoi différé). `name` : minuscules, chiffres, « _ » et « . ». */
export function track(name: string, props?: Record<string, unknown>): void {
  if (!enabled) return;
  start();
  if (queue.length >= MAX_QUEUE) queue.shift();
  queue.push({ name, props });
  if (queue.length >= 15) void flushEvents();
  else if (!timer) timer = setTimeout(() => void flushEvents(), FLUSH_MS);
}

/** Erreur d'écran ou d'API inattendue (hors erreurs métier attendues). */
export function trackError(message: string, props?: Record<string, unknown>): void {
  track('app_error', { message: String(message).slice(0, 180), ...props });
}

export function setAnalyticsEnabled(on: boolean): void {
  enabled = on;
  if (!on) queue = [];
}

function start(): void {
  if (started) return;
  started = true;
  AppState.addEventListener('change', (s) => {
    if (s !== 'active') void flushEvents();
  });
}
