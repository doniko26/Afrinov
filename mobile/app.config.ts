/// <reference types="node" />
import { existsSync } from 'node:fs';
import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Configuration dynamique : complète app.json avec les réglages qui dépendent
 * de vos identifiants (Google, EAS, Firebase). Rien n'est codé en dur : tout vient du .env.
 *
 *  - EAS_PROJECT_ID                     → identifiant du projet EAS (push). `eas init` l'affiche.
 *  - EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID   → active le schéma d'URL Google sur iOS.
 *  - ./google-services.json             → requis sur Android pour recevoir les push (FCM).
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
  const iosUrlScheme =
    process.env.GOOGLE_IOS_URL_SCHEME?.trim() ||
    (iosClientId ? `com.googleusercontent.apps.${iosClientId.replace('.apps.googleusercontent.com', '')}` : undefined);

  const extra = (config.extra ?? {}) as Record<string, unknown> & { eas?: { projectId?: string } };
  const projectId = process.env.EAS_PROJECT_ID?.trim() || extra.eas?.projectId;
  const googleServicesFile = existsSync('./google-services.json') ? './google-services.json' : undefined;

  const plugins: ExpoConfig['plugins'] = [
    ...(config.plugins ?? []),
    [
      'expo-notifications',
      {
        icon: './assets/notification-icon.png',
        color: '#17306B',
        defaultChannel: 'default',
      },
    ],
    // Android n'a besoin d'aucun plugin pour Google Sign-In (empreinte SHA-1 à déclarer dans Google Cloud) ;
    // iOS a besoin du schéma d'URL inversé de l'ID client iOS.
    ...(iosUrlScheme ? [['@react-native-google-signin/google-signin', { iosUrlScheme }] as [string, unknown]] : []),
  ];

  return {
    ...config,
    name: config.name ?? 'AFRINOV',
    slug: config.slug ?? 'afrinov',
    plugins,
    android: {
      ...config.android,
      ...(googleServicesFile ? { googleServicesFile } : {}),
    },
    extra: {
      ...extra,
      ...(projectId ? { eas: { ...extra.eas, projectId } } : {}),
    },
  };
};
