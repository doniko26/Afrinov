// web/src/components/admin-redirect.tsx
//
// [17/12/2026] v1 — « / » est désormais la page d'accueil PUBLIQUE d'Occa’Z Market (référencement Google). Un administrateur déjà connecté
// qui ouvre « / » est envoyé au tableau de bord, comme avant. Les visiteurs ne voient rien de différent : aucune session, aucune redirection.
'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAuth, useHydrated } from '@/lib/store';

export function AdminRedirect() {
  const router = useRouter();
  const hydrated = useHydrated();
  const tokens = useAuth((s) => s.tokens);
  useEffect(() => {
    if (hydrated && tokens) router.replace('/dashboard');
  }, [hydrated, tokens, router]);
  return null;
}
