import * as Notifications from 'expo-notifications';

/** Dernière notification touchée (natif). Voir lastResponse.web.ts pour le web. */
export const useLastNotificationResponse = Notifications.useLastNotificationResponse;
export const clearLastNotificationResponse = () => Notifications.clearLastNotificationResponse();
