import { useAuth } from '@/store/auth';

/**
 * Pays auquel le compte connecté est limité (annonces, villes, professionnels).
 * null : visiteur sans compte, ou compte d'un pays de la diaspora (il peut consulter les pays d'Afrique).
 */
export function useLockedCountry(): string | null {
  return useAuth((s) => (s.status === 'authed' ? s.user?.lockedCountryCode ?? null : null));
}
