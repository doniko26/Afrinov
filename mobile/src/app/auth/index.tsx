import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PhoneAuth } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import { useResidenceCountries } from '@/hooks/useCatalog';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { useT } from '@/i18n';
import { usePrefs } from '@/store/prefs';
import { toast } from '@/store/toast';
import { colors, fonts, radius } from '@/theme';
import { AuthTopBar, Showcase } from '@/components/auth/AuthShell';
import { AppText, Button, Logo } from '@/components/ui';

/**
 * Étape 1 : le numéro de téléphone décide connexion (code secret) ou création de compte (preuve par WhatsApp).
 * L'e-mail reste une option, en bas de l'écran. Tout tient sur un écran, sans défilement.
 */
export default function AuthPhone() {
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const kbOpen = useKeyboardVisible();
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const countries = useResidenceCountries();
  const here = usePrefs((s) => s.countryCode);
  const [phone, setPhone] = useState('');
  const [focused, setFocused] = useState(false);
  const [loading, setLoading] = useState(false);
  const country = countries.data?.find((c) => c.code === here);
  const digits = phone.replace(/\D/g, '').length;
  const valid = Boolean(country) && digits >= 8;

  const submit = async () => {
    if (!country || !valid || loading) return;
    setLoading(true);
    try {
      const number = phone.trim();
      const res = await PhoneAuth.check(country.code, number);
      const params = { countryCode: country.code, phone: number, redirect: redirect ?? '' };
      if (res.exists && res.hasPin) router.push({ pathname: '/auth/pin', params });
      // compte sans code secret (créé avec l'e-mail) : le numéro est prouvé par WhatsApp, puis le code choisi
      else router.push({ pathname: '/auth/phone-verify', params: { ...params, purpose: res.exists ? 'RESET' : 'SIGNUP', noPin: res.exists ? '1' : '' } });
    } catch (e) {
      toast.error(errorMessage(e, t('common.networkError')));
    } finally {
      setLoading(false);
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
        <AuthTopBar onBack={() => router.back()} />

        <Showcase />

        <Animated.View entering={FadeInDown.delay(200).springify()} style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Logo size={44} />
            <View style={{ flex: 1 }}>
              <AppText variant="h2" style={{ fontSize: 19, lineHeight: 24 }}>{t('pinAuth.welcomeTitle')}</AppText>
              <AppText variant="small">{t('pinAuth.welcomeBody')}</AppText>
            </View>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ height: 48, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.borderStrong, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 }}>
              <AppText style={{ fontSize: 18, lineHeight: 24 }}>{country?.flag ?? '🌍'}</AppText>
              <AppText variant="bodyStrong">{country?.dialCode ?? '+'}</AppText>
            </View>
            <View style={{ flex: 1, height: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, borderRadius: radius.pill, borderWidth: 1.5, borderColor: focused ? colors.primary : colors.borderStrong, backgroundColor: colors.white }}>
              <MaterialCommunityIcons name="phone-outline" size={22} color={focused ? colors.primary : colors.muted} />
              <TextInput
                value={phone}
                onChangeText={setPhone}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                onSubmitEditing={submit}
                keyboardType="phone-pad"
                autoComplete="tel"
                textContentType="telephoneNumber"
                returnKeyType="go"
                maxLength={20}
                placeholder={t('pinAuth.phonePlaceholder')}
                placeholderTextColor={colors.muted}
                accessibilityLabel={t('pinAuth.phone')}
                style={{ flex: 1, fontFamily: fonts.regular, fontSize: 16, color: colors.inkStrong, paddingVertical: 0 }}
              />
            </View>
          </View>

          <Button compact icon="whatsapp" label={t('common.continue')} onPress={submit} loading={loading} disabled={!valid} />
          <AppText variant="caption" center>{t('pinAuth.whatsappHint')}</AppText>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
            <AppText variant="small">{t('auth.orContinueWith')}</AppText>
            <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
          </View>
          <Button compact variant="secondary" icon="email-outline" label={t('pinAuth.useEmail')} onPress={() => router.push({ pathname: '/auth/email', params: { redirect: redirect ?? '' } })} disabled={loading} />
        </Animated.View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
