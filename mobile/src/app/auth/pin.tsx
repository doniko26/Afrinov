import { useRef, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { PhoneAuth } from '@/api/endpoints';
import { ApiError, errorMessage } from '@/api/client';
import { useAuthFinish } from '@/hooks/useAuthFinish';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { colors } from '@/theme';
import { AppText, Button, Header, PIN_LENGTH, PinPad, PressableScale, Screen } from '@/components/ui';
import { Illustration } from '@/components/illustrations/Illustration';

/** Connexion : numéro (écran précédent) + code secret à 6 chiffres. Le 6e chiffre valide tout seul. */
export default function PinLogin() {
  const { t } = useT();
  const params = useLocalSearchParams<{ countryCode: string; phone: string; redirect?: string }>();
  const { finish } = useAuthFinish();
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const submitting = useRef(false);

  const submit = async (value: string) => {
    if (value.length !== PIN_LENGTH || submitting.current) return;
    submitting.current = true;
    setLoading(true);
    setError(null);
    try {
      await finish(await PhoneAuth.login(params.countryCode, params.phone, value));
    } catch (e) {
      setPin('');
      setShake((n) => n + 1);
      // 401 : code faux ; 403 : compte verrouillé après trop d'essais (le serveur dit pour combien de temps)
      setError(e instanceof ApiError && (e.status === 401 || e.status === 403) ? errorMessage(e, t('pinAuth.locked')) : errorMessage(e, t('common.networkError')));
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  const forgot = () => router.push({ pathname: '/auth/phone-verify', params: { countryCode: params.countryCode, phone: params.phone, redirect: params.redirect ?? '', purpose: 'RESET' } });

  return (
    <Screen bg={colors.white} scroll header={<Header back title={t('auth.login')} />} contentStyle={{ alignItems: 'center', gap: 14 }}>
      <Illustration kind="lock" size={150} />
      <Animated.View entering={FadeInDown.springify()} style={{ gap: 4, alignSelf: 'stretch' }}>
        <AppText variant="h1" center style={{ fontSize: 22, lineHeight: 28 }}>{t('pinAuth.loginTitle')}</AppText>
        <AppText variant="body" center>{t('pinAuth.loginBody', { phone: params.phone })}</AppText>
      </Animated.View>
      <PinPad value={pin} shake={shake} disabled={loading} onChange={(next) => { setPin(next); setError(null); if (next.length === PIN_LENGTH) void submit(next); }} />
      <View style={{ minHeight: 22, alignSelf: 'stretch' }}>
        {error ? <AppText variant="smallStrong" center color={colors.dangerDark}>{error}</AppText> : null}
      </View>
      <Button variant="soft" icon="lock-reset" label={t('pinAuth.forgot')} onPress={forgot} disabled={loading} />
      <PressableScale onPress={() => (router.canGoBack() ? router.back() : router.replace('/auth'))} haptic accessibilityRole="button">
        <AppText variant="bodyStrong" color={colors.primaryDark} center style={{ paddingVertical: 4 }}>{t('pinAuth.otherNumber')}</AppText>
      </PressableScale>
      <PressableScale onPress={() => router.push({ pathname: '/auth/email', params: { redirect: params.redirect ?? '' } })} haptic accessibilityRole="button">
        <AppText variant="small" color={colors.inkSoft} center style={{ paddingVertical: 4 }}>{t('pinAuth.useEmail')}</AppText>
      </PressableScale>
    </Screen>
  );
}
