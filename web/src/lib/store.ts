'use client';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Lang, Me, Tokens } from './types';

interface AuthState {
  tokens: Tokens | null;
  user: Me | null;
  lang: Lang;
  setSession: (tokens: Tokens, user: Me) => void;
  setTokens: (tokens: Tokens) => void;
  setUser: (user: Me) => void;
  setLang: (lang: Lang) => void;
  logout: () => void;
  can: (permission: string) => boolean;
}

export const useAuth = create<AuthState>()(
  persist(
    (set, get) => ({
      tokens: null,
      user: null,
      lang: 'fr',
      setSession: (tokens, user) => set({ tokens, user }),
      setTokens: (tokens) => set({ tokens }),
      setUser: (user) => set({ user }),
      setLang: (lang) => set({ lang }),
      logout: () => set({ tokens: null, user: null }),
      can: (permission) => {
        const perms = get().user?.permissions ?? [];
        return perms.includes(permission) || perms.includes('*');
      },
    }),
    {
      name: 'afrinov.admin',
      partialize: (s) => ({ tokens: s.tokens, user: s.user, lang: s.lang }),
    },
  ),
);

/* ------------------------------------------------------------------ toasts */
export interface ToastItem {
  id: number;
  kind: 'success' | 'error' | 'info';
  text: string;
}
interface ToastState {
  items: ToastItem[];
  push: (kind: ToastItem['kind'], text: string) => void;
  dismiss: (id: number) => void;
}
let seq = 0;
export const useToasts = create<ToastState>((set) => ({
  items: [],
  push: (kind, text) => {
    const id = ++seq;
    set((s) => ({ items: [...s.items.slice(-3), { id, kind, text }] }));
    setTimeout(() => set((s) => ({ items: s.items.filter((i) => i.id !== id) })), 4200);
  },
  dismiss: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
}));
export const toast = {
  success: (t: string) => useToasts.getState().push('success', t),
  error: (t: string) => useToasts.getState().push('error', t),
  info: (t: string) => useToasts.getState().push('info', t),
};

/** Vrai une fois le stockage local relu (côté client uniquement). */
export function useHydrated(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (useAuth.persist.hasHydrated()) setReady(true);
    return useAuth.persist.onFinishHydration(() => setReady(true));
  }, []);
  return ready;
}
