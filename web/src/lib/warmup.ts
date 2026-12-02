'use client';
import { useEffect, useState } from 'react';
import { API_URL } from './api';

/**
 * L'API gratuite d'un hébergeur (ex. Render) s'endort après 15 min d'inactivité et met ~50 s à se réveiller.
 * `pingApi` la réveille avec une requête légère (sans base de données). Toute réponse HTTP, même 404,
 * prouve que le serveur est debout : seule une absence de réponse est un échec.
 */
export async function pingApi(timeoutMs = 90_000): Promise<boolean> {
  try {
    await fetch(`${API_URL}/health/ping`, { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
    return true;
  } catch {
    return false;
  }
}

export type ApiState = 'checking' | 'waking' | 'ready' | 'down';

/** Réveille l'API dès l'ouverture et indique l'état ('waking' si la réponse tarde plus de 1,5 s). */
export function useApiWakeup(): ApiState {
  const [state, setState] = useState<ApiState>('checking');
  useEffect(() => {
    let alive = true;
    const slow = setTimeout(() => alive && setState((s) => (s === 'checking' ? 'waking' : s)), 1500);
    void pingApi().then((ok) => {
      if (alive) setState(ok ? 'ready' : 'down');
    });
    return () => {
      alive = false;
      clearTimeout(slow);
    };
  }, []);
  return state;
}
