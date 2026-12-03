import { useCallback, useEffect, useState } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { Nunito_400Regular, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold, useFonts } from '@expo-google-fonts/nunito';
import { ApiError, setApiErrorReporter, wakeApi } from '@/api/client';
import { track, trackError } from '@/analytics/track';
import { MeApi } from '@/api/endpoints';
import { deviceLang } from '@/i18n';
import { useAuth } from '@/store/auth';
import { usePrefs } from '@/store/prefs';
import { useRealtime, useRealtimeConnection } from '@/realtime/socket';
import { usePushNotifications } from '@/notifications/usePushNotifications';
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
  useRealtimeConnection();
  usePushNotifications();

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

  useEffect(() => {
    if (status !== 'authed') return;
    MeApi.get()
      .then((me) => {
        useAuth.getState().setUser(me);
        const prefs = usePrefs.getState();
        if (!prefs.currency && me.preferredCurrencyCode) prefs.set({ currency: me.preferredCurrencyCode });
        if (!prefs.countryCode && me.countryCode) prefs.set({ countryCode: me.countryCode });
      })
      .catch(() => undefined);
  }, [status]);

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
  const onNotification = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ['notifications'] });
    void qc.invalidateQueries({ queryKey: ['unread'] });
  }, [qc]);
  const onOrder = useCallback(() => void qc.invalidateQueries({ queryKey: ['orders'] }), [qc]);
  const onDelivery = useCallback(() => void qc.invalidateQueries({ queryKey: ['deliveries'] }), [qc]);
  useRealtime('message:new', onMessage);
  useRealtime('message:updated', onMessage);
  useRealtime('notification:new', onNotification);
  useRealtime('order:updated', onOrder);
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
            <Stack.Screen name="review/new" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <Stack.Screen name="payment/[id]" options={{ gestureEnabled: false }} />
          </Stack>
          <ToastHost />
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
