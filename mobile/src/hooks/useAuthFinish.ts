import { router, useLocalSearchParams } from 'expo-router';
import type { Me, Tokens } from '@/api/types';
import { useAuth } from '@/store/auth';
import { usePrefs } from '@/store/prefs';

/** Après connexion : enregistre la session puis ferme le parcours ou demande la vérification d'e-mail. */
export function useAuthFinish() {
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const close = () => {
    if (router.canDismiss()) router.dismissAll();
    else router.replace('/');
    if (redirect) setTimeout(() => router.push(redirect), 50);
  };
  const finish = async (res: { user: Me; tokens: Tokens; emailSent?: boolean }) => {
    await useAuth.getState().signIn(res.tokens, res.user);
    const prefs = usePrefs.getState();
    if (!prefs.countryCode && res.user.countryCode) prefs.set({ countryCode: res.user.countryCode });
    if (!prefs.currency && res.user.preferredCurrencyCode) prefs.set({ currency: res.user.preferredCurrencyCode });
    if (!res.user.emailVerified) {
      // inscription : le serveur dit si le code est parti ; connexion : aucun code n'a été envoyé, l'écran le demande
      const send = res.emailSent === true ? 'sent' : res.emailSent === false ? 'failed' : 'request';
      router.replace({ pathname: '/auth/verify', params: { email: res.user.email, redirect: redirect ?? '', send } });
    } else close();
  };
  return { finish, close, redirect };
}
