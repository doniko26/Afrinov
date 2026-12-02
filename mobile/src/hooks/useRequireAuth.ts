import { useCallback } from 'react';
import { router } from 'expo-router';
import { useAuth } from '@/store/auth';

/**
 * Les visiteurs naviguent librement ; une action protégée (publier, écrire, acheter…)
 * ouvre l'écran de connexion puis revient automatiquement à la page d'origine.
 */
export function useRequireAuth() {
  const status = useAuth((s) => s.status);
  return useCallback(
    (action: () => void, redirect?: string) => {
      if (status === 'authed') return action();
      router.push({ pathname: '/auth', params: redirect ? { redirect } : {} });
    },
    [status],
  );
}
