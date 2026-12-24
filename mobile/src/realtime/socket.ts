import { useEffect } from 'react';
import { io, Socket } from 'socket.io-client';
import { API_ORIGIN } from '@/api/client';
import { useAuth } from '@/store/auth';

type Handler = (payload: any) => void; // eslint-disable-line @typescript-eslint/no-explicit-any

let socket: Socket | null = null;
let currentToken: string | null = null;
const listeners = new Map<string, Set<Handler>>();

const EVENTS = [
  'message:new', 'message:updated', 'conversation:read', 'conversation:typing',
  'notification:new', 'order:updated', 'listing:updated', 'delivery:updated', 'delivery:location',
];

/** Ouvre (ou rouvre) la connexion temps réel avec le token courant. */
export function connectRealtime(token: string | null): void {
  if (token === currentToken && socket) return;
  disconnectRealtime();
  if (!token) return;
  currentToken = token;
  socket = io(`${API_ORIGIN}/realtime`, {
    transports: ['websocket'],
    auth: { token },
    reconnection: true,
    reconnectionDelayMax: 10_000,
  });
  for (const ev of EVENTS) socket.on(ev, (payload: unknown) => listeners.get(ev)?.forEach((h) => h(payload)));
  socket.on('error', () => {
    // token expiré : le client HTTP le renouvellera, on se reconnectera avec le nouveau
  });
}

export function disconnectRealtime(): void {
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = null;
  currentToken = null;
}

export function emitRealtime(event: string, payload: unknown): void {
  socket?.emit(event, payload);
}

export function onRealtime(event: string, handler: Handler): () => void {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event)!.add(handler);
  return () => listeners.get(event)?.delete(handler);
}

export function useRealtime(event: string, handler: Handler): void {
  useEffect(() => onRealtime(event, handler), [event, handler]);
}

/** Garde la connexion alignée sur la session (connexion, rotation du token, déconnexion). */
export function useRealtimeConnection(): void {
  const token = useAuth((s) => s.tokens?.accessToken ?? null);
  useEffect(() => {
    connectRealtime(token);
  }, [token]);
  useEffect(() => () => disconnectRealtime(), []);
}
