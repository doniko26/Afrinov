import { Href, router, useLocalSearchParams, useNavigation } from 'expo-router';
import type { Me, Tokens } from '@/api/types';
import { useAuth } from '@/store/auth';
import { usePrefs } from '@/store/prefs';
import { hasStayed } from '@/utils/stayed';

/** Après connexion : enregistre la session puis ferme le parcours ou demande la vérification d'e-mail. */
export function useAuthFinish() {
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const navigation = useNavigation();
  const close = (next?: Href) => {
    // on ferme toute la fenêtre de connexion (la pile parente), pas seulement ses écrans internes,
    // pour revenir là où la personne était
    const parent = navigation.getParent();
    if (parent?.canGoBack()) parent.goBack();
    else router.replace('/');
    if (redirect) setTimeout(() => router.push(redirect), 50);
    if (next) setTimeout(() => router.push(next), 80);
  };
  const finish = async (res: { user: Me; tokens: Tokens; emailSent?: boolean; isNew?: boolean }) => {
    // pays choisi avant de se connecter (là où se trouve la personne) : à lire avant que le compte ne le remplace
    const here = usePrefs.getState().countryCode;
    await useAuth.getState().signIn(res.tokens, res.user);
    const user = res.user;
    const prefs = usePrefs.getState();
    if (!user.lockedCountryCode && !prefs.countryCode && user.countryCode) prefs.set({ countryCode: user.countryCode });
    if (!prefs.currency && user.preferredCurrencyCode) prefs.set({ currency: user.preferredCurrencyCode });
    if (!user.emailVerified) {
      // inscription : le serveur dit si le code est parti ; connexion : aucun code n'a été envoyé, l'écran le demande
      const send = res.emailSent === true ? 'sent' : res.emailSent === false ? 'failed' : 'request';
      router.replace({ pathname: '/auth/verify', params: { email: user.email, redirect: redirect ?? '', send } });
      return;
    }
    let next: Href | undefined;
    if (!user.countryCode || (res.isNew && !user.phone)) {
      // compte créé avec Google : il manque le pays ou le numéro
      next = { pathname: '/country', params: { mode: 'complete', to: here ?? '' } };
    } else if (user.lockedCountryCode && here && here !== user.lockedCountryCode && !(await hasStayed(user.id, here))) {
      // même e-mail, autre pays : a-t-on déménagé ?
      next = { pathname: '/country', params: { mode: 'confirm', to: here } };
    } else if (user.phoneVerificationRequired) {
      next = '/verify-phone';
    }
    close(next);
  };
  return { finish, close, redirect };
}
