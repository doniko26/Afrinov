import Constants from 'expo-constants';

/** Site par défaut : sans lui, le partage WhatsApp n'envoyait que le texte, sans lien (un `||` et non un `??` : une variable vide ne compte pas). */
const DEFAULT_SITE_URL = 'https://market.occaz.sarl';

/** Adresse publique du site (pages d'annonces partageables, aperçus WhatsApp/Facebook). */
export const SITE_URL: string = (
  process.env.EXPO_PUBLIC_SITE_URL ||
  (Constants.expoConfig?.extra as { siteUrl?: string } | undefined)?.siteUrl ||
  DEFAULT_SITE_URL
).replace(/\/$/, '');

/** Lien public d'une annonce : s'ouvre dans le navigateur (aperçu photo + prix dans WhatsApp), puis propose l'appli. */
export function listingUrl(reference: string): string {
  return SITE_URL ? `${SITE_URL}/a/${encodeURIComponent(reference)}` : '';
}
