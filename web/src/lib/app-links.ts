// web/src/lib/app-links.ts
//
// [21/12/2026] v1 — Liens de téléchargement de l'application Occa’Z Market, renseignés dans les variables d'environnement du site (Vercel),
// puis redéploiement (elles sont intégrées au build) :
//   NEXT_PUBLIC_APK_URL         lien de l'APK Android (page d'installation Expo, ou fichier .apk) — voir LISEZMOI-INSTALLATION-APP.txt
//   NEXT_PUBLIC_PLAY_STORE_URL  https://play.google.com/store/apps/details?id=sarl.occaz.market   (quand la fiche est publiée)
//   NEXT_PUBLIC_APP_STORE_URL   https://apps.apple.com/app/idXXXXXXXXXX                            (quand la fiche est publiée)
// Un lien vide ou qui ne commence pas par https:// est ignoré : le bouton affiche alors « Bientôt disponible » au lieu d'un lien mort.

const clean = (value: string | undefined): string => {
  const v = value?.trim() ?? '';
  return v.startsWith('https://') ? v : '';
};

export const APK_URL = clean(process.env.NEXT_PUBLIC_APK_URL);
export const PLAY_STORE_URL = clean(process.env.NEXT_PUBLIC_PLAY_STORE_URL);
export const APP_STORE_URL = clean(process.env.NEXT_PUBLIC_APP_STORE_URL);

/** Meilleur lien pour Android : la boutique d'abord, sinon l'APK. */
export const ANDROID_URL = PLAY_STORE_URL || APK_URL;
