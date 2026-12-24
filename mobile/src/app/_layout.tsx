import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { router, Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { focusManager, QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { Nunito_400Regular, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold, useFonts } from '@expo-google-fonts/nunito';
import { ApiError, setApiErrorReporter, setPhoneRequiredHandler, wakeApi } from '@/api/client';
import { track, trackError } from '@/analytics/track';
import { MeApi } from '@/api/endpoints';
import { deviceLang } from '@/i18n';
import { useLockedCountry } from '@/hooks/useCountryLock';
import { useAuth } from '@/store/auth';
import { usePrefs } from '@/store/prefs';
import { useRealtime, useRealtimeConnection } from '@/realtime/socket';
import { usePushNotifications } from '@/notifications/usePushNotifications';
import { pushPermission } from '@/notifications/push';
import { toast } from '@/store/toast';
import { refreshSales } from '@/utils/sale';
import { colors } from '@/theme';
import { ToastHost } from '@/components/ui';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
    },
  },
});

/** Effets globaux : temps réel, synchronisation profil ↔ préférences. */
function AppEffects() {
  const qc = useQueryClient();
  const status = useAuth((s) => s.status);
  const lang = usePrefs((s) => s.lang);
  const lockedCountry = useLockedCountry();
  const prefCountry = usePrefs((s) => s.countryCode);
  useRealtimeConnection();
  usePushNotifications();

  // retour dans l'application : les listes périmées se rechargent (un article vendu entre-temps disparaît)
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (st) => focusManager.setFocused(st === 'active'));
    return () => sub.remove();
  }, []);

  // réveille le serveur dès l'ouverture, pendant que l'utilisateur voit encore l'écran d'accueil
  useEffect(() => {
    wakeApi();
    track('app_open');
    setApiErrorReporter((message, props) => {
      if (props?.path !== '/events') trackError(message, { source: 'api', ...props }); // jamais de boucle sur l'envoi des mesures
    });
    // erreurs JavaScript non rattrapées : on les mesure puis on laisse le comportement normal
    const g = globalThis as { ErrorUtils?: { getGlobalHandler: () => (e: Error, fatal?: boolean) => void; setGlobalHandler: (h: (e: Error, fatal?: boolean) => void) => void } };
    const previous = g.ErrorUtils?.getGlobalHandler();
    g.ErrorUtils?.setGlobalHandler((error, fatal) => {
      trackError(error?.message ?? 'js_error', { source: 'js', fatal: Boolean(fatal) });
      previous?.(error, fatal);
    });
  }, []);

  // action refusée faute de numéro vérifié : on propose la vérification (une seule fois à la fois)
  const pathname = usePathname();
  const path = useRef(pathname);
  path.current = pathname;
  useEffect(() => {
    let last = 0;
    setPhoneRequiredHandler(() => {
      if (path.current === '/verify-phone' || Date.now() - last < 2000) return;
      last = Date.now();
      router.push('/verify-phone');
    });
    return () => setPhoneRequiredHandler(null);
  }, []);

  // vrai seulement quand l'application s'ouvre déjà connectée (après une connexion, c'est useAuthFinish qui guide)
  const openedSignedIn = useRef(useAuth.getState().status === 'authed');

  useEffect(() => {
    if (status !== 'authed') return;
    const atStart = openedSignedIn.current;
    openedSignedIn.current = false;
    MeApi.get()
      .then((me) => {
        useAuth.getState().setUser(me);
        const prefs = usePrefs.getState();
        if (!prefs.currency && me.preferredCurrencyCode) prefs.set({ currency: me.preferredCurrencyCode });
        if (!me.lockedCountryCode && !prefs.countryCode && me.countryCode) prefs.set({ countryCode: me.countryCode });
        // compte sans pays (ancienne inscription Google) : à compléter avant de continuer
        if (atStart && !me.countryCode && me.emailVerified) router.push({ pathname: '/country', params: { mode: 'complete' } });
        // vérification devenue obligatoire : proposée à l'ouverture (« Plus tard » laisse consulter)
        else if (atStart && me.phoneVerificationRequired && me.emailVerified && path.current !== '/verify-phone') router.push('/verify-phone');
      })
      .catch(() => undefined);
  }, [status]);

  // compte lié à un pays : c'est lui qui fixe le pays affiché partout (et la devise au moment du rattachement)
  useEffect(() => {
    if (!lockedCountry || prefCountry === lockedCountry) return;
    const currency = useAuth.getState().user?.preferredCurrencyCode;
    usePrefs.getState().set({ countryCode: lockedCountry, ...(currency ? { currency } : {}) });
    void qc.invalidateQueries();
  }, [lockedCountry, prefCountry, qc]);

  // la langue de l'app pilote aussi celle des notifications et e-mails
  useEffect(() => {
    const user = useAuth.getState().user;
    if (status === 'authed' && user && user.locale !== lang) {
      MeApi.update({ locale: lang }).then((me) => useAuth.getState().setUser(me)).catch(() => undefined);
    }
    void qc.invalidateQueries();
  }, [lang, status, qc]);

  const onMessage = useCallback(
    (p: { conversationId: string }) => {
      void qc.invalidateQueries({ queryKey: ['conversations'] });
      void qc.invalidateQueries({ queryKey: ['unread'] });
      void qc.invalidateQueries({ queryKey: ['messages', p?.conversationId] });
    },
    [qc],
  );
  const onNotification = useCallback(
    (n?: { type?: string; title?: string }) => {
      void qc.invalidateQueries({ queryKey: ['notifications'] });
      void qc.invalidateQueries({ queryKey: ['unread'] });
      // commande acceptée, refusée… : sans bannière push active, on le dit tout de même à l'écran
      if (n?.type !== 'ORDER' || !n.title) return;
      const title = n.title;
      void pushPermission()
        .then((p) => { if (p !== 'granted') toast.info(title); })
        .catch(() => undefined);
    },
    [qc],
  );
  const onOrder = useCallback(() => refreshSales(qc), [qc]);
  const onListing = useCallback(() => refreshSales(qc), [qc]);
  const onDelivery = useCallback(() => void qc.invalidateQueries({ queryKey: ['deliveries'] }), [qc]);
  useRealtime('message:new', onMessage);
  useRealtime('message:updated', onMessage);
  useRealtime('notification:new', onNotification);
  useRealtime('order:updated', onOrder);
  useRealtime('listing:updated', onListing);
  useRealtime('delivery:updated', onDelivery);
  return null;
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Nunito_400Regular, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold });
  const prefsReady = usePrefs((s) => s.hydrated);
  const authStatus = useAuth((s) => s.status);
  const [started] = useState(() => {
    void usePrefs.getState().hydrate(deviceLang());
    void useAuth.getState().hydrate();
    return true;
  });
  const ready = started && fontsLoaded && prefsReady && authStatus !== 'loading';

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <AppEffects />
          <StatusBar style="dark" />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'slide_from_right' }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="auth" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="publish/new" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="country" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="verify-phone" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="review/new" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="payment/[id]" options={{ gestureEnabled: false }} />
          </Stack>
          <ToastHost />
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
