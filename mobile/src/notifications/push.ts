import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import type { Href } from 'expo-router';
import { Notifications as NotificationsApi } from '@/api/endpoints';
import { storage } from '@/store/storage';
import { colors } from '@/theme';

/**
 * Notifications push (service Expo → FCM / APNs).
 * - nécessite un vrai téléphone + un build de développement ou de production
 *   (Expo Go ne reçoit plus les push distants sur Android depuis le SDK 53) ;
 * - le jeton est enregistré côté API (POST /notifications/push-tokens) après connexion
 *   et supprimé à la déconnexion.
 */

const TOKEN_KEY = 'afrinov.pushToken';
let activeConversationId: string | null = null;

/** L'écran de discussion déclare la conversation ouverte : pas de bannière pour celle-ci. */
export function setActiveConversation(id: string | null) {
  activeConversationId = id;
}

export const pushSupported = () =>
  Platform.OS !== 'web' && Device.isDevice && !(Platform.OS === 'android' && Constants.executionEnvironment === ExecutionEnvironment.StoreClient);

// Affichage quand l'application est au premier plan
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async (n) => {
      const data = (n.request.content.data ?? {}) as PushData;
      const sameChat = !!data.conversationId && data.conversationId === activeConversationId;
      return {
        shouldShowBanner: !sameChat,
        shouldShowList: !sameChat,
        shouldPlaySound: !sameChat,
        shouldSetBadge: true,
      };
    },
  });
}

export interface PushData {
  key?: string;
  type?: string;
  conversationId?: string;
  orderId?: string;
  /** location de véhicule : réservation */
  rentalId?: string;
  deliveryId?: string;
  listingId?: string;
  savedSearchId?: string;
  /** alerte de demande : offres correspondant à mon annonce « je recherche » */
  matchesFor?: string;
  reviewId?: string;
  applicationId?: string;
  /** fiches métiers : demande du client, ligne reçue par l'artisan, fiche artisan */
  requestId?: string;
  targetId?: string;
  profileId?: string;
  /** écran direct : referral | my-ads | plans | stats | verification */
  screen?: string;
}

/** Écran à ouvrir quand on touche une notification (push ou ligne de la liste). */
export function hrefFromData(data: PushData | undefined | null): Href | null {
  if (!data) return null;
  if (data.key?.startsWith('pros.')) {
    const k = data.key.slice(5);
    if (['approved', 'rejected', 'suspended'].includes(k)) return '/pros/me';
    // côté artisan : nouvelle demande, relance, retenu, non retenu, annulée
    if (['newRequest', 'reminder', 'hired', 'notRetained', 'cancelled'].includes(k) && data.targetId) return `/pros/inbox/${data.targetId}`;
    if (data.requestId) return `/pros/requests/${data.requestId}`;
  }
  if (data.conversationId) return `/chat/${data.conversationId}`;
  if (data.orderId) return `/orders/${data.orderId}`;
  if (data.rentalId) return `/rentals/${data.rentalId}`;
  if (data.deliveryId) return `/delivery/${data.deliveryId}`;
  if (data.matchesFor) return `/matches/${data.matchesFor}`;
  if (data.listingId) return `/listing/${data.listingId}`;
  if (data.savedSearchId) return '/saved-searches';
  if (data.screen === 'referral') return '/referral';
  if (data.screen === 'my-ads') return '/my-ads';
  if (data.screen === 'plans') return '/plans';
  if (data.screen === 'stats') return '/stats';
  if (data.screen === 'verification') return '/verification';
  return null;
}

async function ensureChannels() {
  if (Platform.OS !== 'android') return;
  const base = { importance: Notifications.AndroidImportance.HIGH, vibrationPattern: [0, 200, 120, 200], lightColor: colors.primary };
  await Promise.all([
    Notifications.setNotificationChannelAsync('default', { name: 'Occa’Z Market', ...base, importance: Notifications.AndroidImportance.DEFAULT }),
    Notifications.setNotificationChannelAsync('messages', { name: 'Messages', ...base }),
    Notifications.setNotificationChannelAsync('orders', { name: 'Commandes & livraisons', ...base }),
  ]);
}

export type PushPermission = 'granted' | 'denied' | 'undetermined' | 'unsupported';

export async function pushPermission(): Promise<PushPermission> {
  if (!pushSupported()) return 'unsupported';
  const { status } = await Notifications.getPermissionsAsync();
  return status as PushPermission;
}

function projectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? undefined;
}

/**
 * Demande l'autorisation (si `ask`), récupère le jeton Expo et l'enregistre côté API.
 * Silencieux en cas d'échec : l'application reste utilisable sans push.
 */
export async function registerForPush(ask = true): Promise<PushPermission> {
  if (!pushSupported()) return 'unsupported';
  try {
    await ensureChannels();
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted' && ask) ({ status } = await Notifications.requestPermissionsAsync());
    if (status !== 'granted') return status as PushPermission;
    const pid = projectId();
    if (!pid) {
      console.warn('[push] projectId EAS manquant : lancez `eas init` (voir README).');
      return 'granted';
    }
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: pid });
    await NotificationsApi.registerPushToken(token, Platform.OS === 'ios' ? 'ios' : 'android');
    await storage.set(TOKEN_KEY, token);
    return 'granted';
  } catch (e) {
    console.warn('[push] enregistrement impossible', e);
    return 'denied';
  }
}

/** À appeler AVANT la déconnexion (la requête a besoin de la session). */
export async function unregisterPush(): Promise<void> {
  if (Platform.OS === 'web') return;
  const token = await storage.get(TOKEN_KEY);
  if (!token) return;
  await NotificationsApi.removePushToken(token).catch(() => undefined);
  await storage.remove(TOKEN_KEY);
  await Notifications.setBadgeCountAsync(0).catch(() => undefined);
}

export async function setBadge(count: number) {
  if (Platform.OS === 'web') return;
  await Notifications.setBadgeCountAsync(Math.max(0, count)).catch(() => undefined);
}

export { Notifications as ExpoNotifications };
