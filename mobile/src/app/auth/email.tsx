import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Auth } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { colors } from '@/theme';
import { AuthTopBar, Showcase } from '@/components/auth/AuthShell';
import { AppText, Button, Input, Logo, PressableScale } from '@/components/ui';

/** Connexion par e-mail : option offerte à côté du numéro de téléphone. L'e-mail décide connexion ou inscription (comme Leboncoin). */
export default function AuthEmail() {
  const { t, lang } = useT();
  const insets = useSafeAreaInsets();
  const kbOpen = useKeyboardVisible();
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [codeLoading, setCodeLoading] = useState(false);
  const valid = /^\S+@\S+\.\S+$/.test(email.trim());

  const submit = async () => {
    if (!valid) return;
    setLoading(true);
    try {
      const res = await Auth.checkEmail(email.trim());
      const params = { email: email.trim().toLowerCase(), redirect: redirect ?? '' };
      router.push({ pathname: res.exists ? '/auth/login' : '/auth/register', params });
    } catch (e) {
      toast.error(errorMessage(e, t('common.networkError')));
    } finally {
      setLoading(false);
    }
  };

  /** Sans mot de passe : un code à 6 chiffres part par e-mail ; compte créé automatiquement si l'adresse est nouvelle (pays et numéro demandés juste après). */
  const sendCode = async () => {
    if (!valid || codeLoading) return;
    setCodeLoading(true);
    try {
      const res = await Auth.loginCodeRequest(email.trim(), lang);
      router.push({ pathname: '/auth/code', params: { email: email.trim().toLowerCase(), redirect: redirect ?? '', wait: String(res.resendSeconds) } });
    } catch (e) {
      toast.error(errorMessage(e, t('common.networkError')));
    } finally {
      setCodeLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.white }} behavior="padding">
      {/* le défilement ne sert qu'en dernier recours (très grande police, tout petit écran) */}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        bounces={false}
        contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 6, paddingBottom: (kbOpen ? 0 : insets.bottom) + 12, paddingHorizontal: 20, gap: 10 }}
      >
        <AuthTopBar icon="arrow-left" onBack={() => (router.canGoBack() ? router.back() : router.replace('/auth'))} />

        <Showcase />

        <Animated.View entering={FadeInDown.delay(200).springify()} style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Logo size={44} />
            <View style={{ flex: 1 }}>
              <AppText variant="h2" style={{ fontSize: 19, lineHeight: 24 }}>{t('pinAuth.emailTitle')}</AppText>
              <AppText variant="small">{t('pinAuth.emailBody')}</AppText>
            </View>
          </View>
          <Input
            compact
            placeholder={`${t('auth.email')} *`}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            value={email}
            onChangeText={setEmail}
            onSubmitEditing={submit}
            returnKeyType="next"
          />
          <Button compact label={t('common.continue')} onPress={submit} loading={loading} disabled={!valid || codeLoading} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
            <AppText variant="small">{t('auth.orContinueWith')}</AppText>
            <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
          </View>
          <Button compact variant="secondary" icon="email-fast-outline" label={t('auth.emailCode')} onPress={sendCode} loading={codeLoading} disabled={!valid || loading} />
          <PressableScale onPress={() => (router.canGoBack() ? router.back() : router.replace('/auth'))} haptic accessibilityRole="button" style={{ alignSelf: 'center' }}>
            <AppText variant="bodyStrong" color={colors.primaryDark} center style={{ paddingVertical: 6 }}>{t('pinAuth.usePhone')}</AppText>
          </PressableScale>
        </Animated.View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
