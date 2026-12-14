import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import type { TKey } from '@/i18n';

/**
 * Connexion Google native (Android / iOS) via @react-native-google-signin/google-signin.
 *
 * - Le module natif n'existe PAS dans Expo Go : il faut un build de développement
 *   (`npx expo run:android` ou `eas build --profile development`).
 * - L'idToken renvoyé a pour audience l'ID client « Application Web » : c'est celui
 *   que le backend vérifie (GOOGLE_CLIENT_IDS).
 */

type GoogleModule = typeof import('@react-native-google-signin/google-signin');

const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '';
const IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || undefined;

let mod: GoogleModule | null | undefined;
let configured = false;

/** Charge le module natif seulement s'il est disponible (évite le crash dans Expo Go / web). */
function load(): GoogleModule | null {
  if (mod !== undefined) return mod;
  if (Platform.OS === 'web' || Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    mod = null;
    return mod;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mod = require('@react-native-google-signin/google-signin') as GoogleModule;
  } catch {
    mod = null;
  }
  return mod;
}

function ensureConfigured(m: GoogleModule) {
  if (configured) return;
  m.GoogleSignin.configure({
    webClientId: WEB_CLIENT_ID,
    iosClientId: IOS_CLIENT_ID,
    scopes: ['profile', 'email'],
    offlineAccess: false,
  });
  configured = true;
}

export type GoogleResult =
  | { status: 'success'; idToken: string }
  | { status: 'cancelled' }
  | { status: 'error'; messageKey: TKey };

/** Le bouton Google doit-il être proposé ? (toujours affiché, mais explique quoi faire sinon) */
export const googleConfigured = () => !!WEB_CLIENT_ID;

export async function signInWithGoogle(): Promise<GoogleResult> {
  if (!WEB_CLIENT_ID) return { status: 'error', messageKey: 'auth.googleNotConfigured' };
  const m = load();
  if (!m) return { status: 'error', messageKey: 'auth.googleUnavailable' };
  ensureConfigured(m);
  try {
    if (Platform.OS === 'android') await m.GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    // force le choix du compte à chaque fois (utile sur un téléphone partagé)
    await m.GoogleSignin.signOut().catch(() => undefined);
    const res = await m.GoogleSignin.signIn();
    if (!m.isSuccessResponse(res)) return { status: 'cancelled' };
    const idToken = res.data.idToken;
    if (!idToken) return { status: 'error', messageKey: 'auth.googleNotConfigured' };
    return { status: 'success', idToken };
  } catch (e) {
    if (m.isErrorWithCode(e)) {
      switch (e.code) {
        case m.statusCodes.SIGN_IN_CANCELLED:
        case m.statusCodes.IN_PROGRESS:
          return { status: 'cancelled' };
        case m.statusCodes.PLAY_SERVICES_NOT_AVAILABLE:
          return { status: 'error', messageKey: 'auth.googlePlayServices' };
        default:
          break;
      }
    }
    return { status: 'error', messageKey: 'auth.googleFailed' };
  }
}

/** Bouton officiel Google (couleurs et logo de la marque) ; null sur le web et dans Expo Go. */
export const getGoogleButton = () => load()?.GoogleSigninButton ?? null;

/** Déconnexion Google locale (le compte n'est plus pré-sélectionné). */
export async function signOutGoogle(): Promise<void> {
  const m = load();
  if (!m || !configured) return;
  await m.GoogleSignin.signOut().catch(() => undefined);
}
