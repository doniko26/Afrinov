import Constants from 'expo-constants';

/** Adresse publique du site (pages d'annonces partageables, aperçus WhatsApp/Facebook). */
export const SITE_URL: string = (
  process.env.EXPO_PUBLIC_SITE_URL ??
  (Constants.expoConfig?.extra as { siteUrl?: string } | undefined)?.siteUrl ??
  ''
).replace(/\/$/, '');

/** Lien public d'une annonce, ou chaîne vide si le site n'est pas configuré. */
export function listingUrl(reference: string): string {
  return SITE_URL ? `${SITE_URL}/a/${encodeURIComponent(reference)}` : '';
}
