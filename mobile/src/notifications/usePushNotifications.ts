import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Notifications as NotificationsApi } from '@/api/endpoints';
import { useAuth } from '@/store/auth';
import { clearLastNotificationResponse, useLastNotificationResponse } from './lastResponse';
import { ExpoNotifications, hrefFromData, pushSupported, registerForPush, setBadge, type PushData } from './push';

/**
 * Branche les notifications push sur l'application :
 * - enregistre le jeton après connexion (et à chaque retour au premier plan, au cas où il change) ;
 * - ouvre le bon écran quand on touche une notification (application ouverte, en arrière-plan ou fermée) ;
 * - rafraîchit les données et le badge de l'icône quand une notification arrive.
 */
export function usePushNotifications() {
  const qc = useQueryClient();
  const status = useAuth((s) => s.status);
  const userId = useAuth((s) => s.user?.id);
  const authed = status === 'authed';
  const handled = useRef(new Set<string>());

  // 1) enregistrement du jeton
  useEffect(() => {
    if (!authed || !pushSupported()) return;
    void registerForPush(true);
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') void registerForPush(false);
    });
    return () => sub.remove();
  }, [authed, userId]);

  // 2) notification reçue au premier plan → données fraîches
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = ExpoNotifications.addNotificationReceivedListener((n) => {
      const data = (n.request.content.data ?? {}) as PushData;
      void qc.invalidateQueries({ queryKey: ['unread'] });
      void qc.invalidateQueries({ queryKey: ['notifications'] });
      if (data.conversationId) {
        void qc.invalidateQueries({ queryKey: ['conversations'] });
        void qc.invalidateQueries({ queryKey: ['messages', data.conversationId] });
      }
      if (data.orderId) void qc.invalidateQueries({ queryKey: ['orders'] });
      if (data.rentalId) void qc.invalidateQueries({ queryKey: ['rentals'] });
      if (data.deliveryId) void qc.invalidateQueries({ queryKey: ['deliveries'] });
    });
    return () => sub.remove();
  }, [qc]);

  // 3) toucher une notification → deep link (y compris démarrage à froid)
  const last = useLastNotificationResponse();
  useEffect(() => {
    if (!last || !authed) return;
    if (last.actionIdentifier !== ExpoNotifications.DEFAULT_ACTION_IDENTIFIER) return;
    const id = last.notification.request.identifier;
    if (handled.current.has(id)) return;
    handled.current.add(id);
    const href = hrefFromData(last.notification.request.content.data as PushData) ?? '/notifications';
    // laisse le temps à la navigation de se monter (démarrage à froid)
    const timer = setTimeout(() => router.push(href), 60);
    clearLastNotificationResponse();
    return () => clearTimeout(timer);
  }, [last, authed]);

  // 4) badge de l'icône = notifications + messages non lus
  const unread = useQuery({ queryKey: ['unread'], queryFn: NotificationsApi.unread, enabled: authed, refetchInterval: 60_000 });
  useEffect(() => {
    if (!authed) {
      void setBadge(0);
      return;
    }
    if (unread.data) void setBadge(unread.data.notifications + unread.data.messages);
  }, [authed, unread.data]);
}
