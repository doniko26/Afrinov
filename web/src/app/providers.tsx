'use client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { InstallPrompt, PwaRegister } from '@/components/pwa';
import { ToastHost } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useAuth, useHydrated } from '@/lib/store';

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            refetchOnWindowFocus: false,
            retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
          },
        },
      }),
  );
  const lang = useAuth((s) => s.lang);
  const hydrated = useHydrated();
  // pages publiques (annonces partagées) : pas d'invitation à installer l'application d'administration
  const pathname = usePathname();
  const isPublic = /^\/(a|c|v)\//.test(pathname ?? '') || pathname === '/' || pathname === '/installer';

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  // les données sont localisées côté API : on repart de zéro quand la langue change
  useEffect(() => {
    if (hydrated) client.invalidateQueries();
  }, [lang, hydrated, client]);

  return (
    <QueryClientProvider client={client}>
      {children}
      <ToastHost />
      {isPublic ? null : <PwaRegister />}
      {isPublic ? null : <InstallPrompt />}
    </QueryClientProvider>
  );
}
