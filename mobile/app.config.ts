/// <reference types="node" />
import { existsSync } from 'node:fs';
import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Configuration dynamique : complète app.json avec les réglages qui dépendent
 * de vos identifiants (Google, EAS, Firebase). Rien n'est codé en dur : tout vient de l'environnement.
 *
 *  - EAS_PROJECT_ID                     → identifiant du projet EAS (push). `eas init` l'affiche.
 *  - EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID   → active le schéma d'URL Google sur iOS.
 *  - GOOGLE_SERVICES_JSON               → variable EAS de type « fichier » (builds dans le cloud) :
 *        eas env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json \
 *          --environment preview --environment production --visibility secret
 *  - ./google-services.json             → repli local (builds sur votre PC). Ignoré par git,
 *                                         donc jamais envoyé à EAS : d'où la variable ci-dessus.
 *  Sans l'un des deux, l'appli Android se construit mais ne reçoit AUCUNE notification push.
 *  - ARDO_FULL_BUILD=1                  → désactive l'allègement de l'APK (voir plus bas) si un build se comporte mal.
 */

const LOCAL_GOOGLE_SERVICES = './google-services.json';

/** Chemin de google-services.json : variable EAS (fichier) en priorité, sinon fichier local. */
function resolveGoogleServicesFile(): string | undefined {
  const fromEnv = process.env.GOOGLE_SERVICES_JSON?.trim();
  if (fromEnv) return fromEnv;
  if (existsSync(LOCAL_GOOGLE_SERVICES)) return LOCAL_GOOGLE_SERVICES;
  // Sur EAS, on prévient dans les logs du build plutôt que de produire une appli muette en silence.
  if (process.env.EAS_BUILD === 'true' && process.env.EAS_BUILD_PLATFORM === 'android') {
    console.warn(
      '[ardo] google-services.json introuvable : les notifications push Android ne fonctionneront pas. ' +
        'Créez la variable EAS GOOGLE_SERVICES_JSON (type fichier).',
    );
  }
  return undefined;
}

/** Le module « expo-build-properties » est-il installé ? (`npx expo install expo-build-properties`) */
function hasBuildProperties(): boolean {
  try {
    require.resolve('expo-build-properties', { paths: [process.cwd()] });
    return true;
  } catch {
    return false;
  }
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
  const iosUrlScheme =
    process.env.GOOGLE_IOS_URL_SCHEME?.trim() ||
    (iosClientId ? `com.googleusercontent.apps.${iosClientId.replace('.apps.googleusercontent.com', '')}` : undefined);

  const extra = (config.extra ?? {}) as Record<string, unknown> & { eas?: { projectId?: string } };
  const projectId = process.env.EAS_PROJECT_ID?.trim() || extra.eas?.projectId;
  const googleServicesFile = resolveGoogleServicesFile();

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
    // APK allégé pour les téléphones et réseaux modestes (téléchargement plus court, moins de données) — uniquement pour les builds dans
    // le cloud EAS (le développement local garde tous les processeurs, émulateur compris) :
    //  · seulement arm64-v8a (téléphones récents) et armeabi-v7a (anciens téléphones) : sans x86/x86_64, qui ne servent qu'aux émulateurs ;
    //  · code Java réduit (R8) et ressources inutilisées retirées ;
    //  · bibliothèques natives et code JavaScript compressés dans l'APK (installation un peu plus grosse, téléchargement plus petit).
    ...(process.env.EAS_BUILD === 'true' && process.env.ARDO_FULL_BUILD !== '1' && hasBuildProperties()
      ? [
          [
            'expo-build-properties',
            {
              android: {
                // profil « production » (AAB du Play Store, déjà découpé par Google selon le téléphone) : tous les processeurs sont gardés
                ...(process.env.EAS_BUILD_PROFILE === 'production' ? {} : { buildArchs: ['arm64-v8a', 'armeabi-v7a'] }),
                enableMinifyInReleaseBuilds: true,
                enableShrinkResourcesInReleaseBuilds: true,
                useLegacyPackaging: true,
                enableBundleCompression: true,
              },
            },
          ] as [string, unknown],
        ]
      : []),
    // Android n'a besoin d'aucun plugin pour Google Sign-In (empreinte SHA-1 à déclarer dans Google Cloud) ;
    // iOS a besoin du schéma d'URL inversé de l'ID client iOS.
    ...(iosUrlScheme ? [['@react-native-google-signin/google-signin', { iosUrlScheme }] as [string, unknown]] : []),
  ];

  return {
    ...config,
    name: config.name ?? 'Occa’Z Market',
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
