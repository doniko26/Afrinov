import { create } from 'zustand';
import type { Me, Tokens } from '@/api/types';
import { storage } from './storage';

const KEY = 'afrinov.session';

type Status = 'loading' | 'guest' | 'authed';

interface AuthState {
  status: Status;
  tokens: Tokens | null;
  user: Me | null;
  hydrate: () => Promise<void>;
  signIn: (tokens: Tokens, user: Me) => Promise<void>;
  setTokens: (tokens: Tokens) => Promise<void>;
  setUser: (user: Me) => void;
  signOut: () => Promise<void>;
}

export const useAuth = create<AuthState>((set, get) => ({
  status: 'loading',
  tokens: null,
  user: null,
  async hydrate() {
    const saved = await storage.getJSON<{ tokens: Tokens; user: Me }>(KEY);
    if (saved?.tokens?.refreshToken) set({ status: 'authed', tokens: saved.tokens, user: saved.user });
    else set({ status: 'guest' });
  },
  async signIn(tokens, user) {
    set({ status: 'authed', tokens, user });
    await storage.setJSON(KEY, { tokens, user });
  },
  async setTokens(tokens) {
    set({ tokens });
    await storage.setJSON(KEY, { tokens, user: get().user });
  },
  setUser(user) {
    set({ user });
    void storage.setJSON(KEY, { tokens: get().tokens, user });
  },
  async signOut() {
    set({ status: 'guest', tokens: null, user: null });
    await storage.remove(KEY);
  },
}));

export const isAuthed = () => useAuth.getState().status === 'authed';
