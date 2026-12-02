import type { NotificationResponse } from 'expo-notifications';

/** Pas de notifications push sur le web : rien à ouvrir. */
export const useLastNotificationResponse = (): NotificationResponse | null | undefined => null;
export const clearLastNotificationResponse = () => undefined;
