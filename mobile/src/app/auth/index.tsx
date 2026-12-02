import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Auth } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { usePrefs } from '@/store/prefs';
import { signInWithGoogle } from '@/auth/google';
import { useAuthFinish } from '@/hooks/useAuthFinish';
import { colors, radius } from '@/theme';
import type { IconName } from '@/utils/icons';
import { AppText, Button, IconButton, Input, Logo } from '@/components/ui';

const TILES: { icon: IconName; bg: string; fg: string }[] = [
  { icon: 'home-city-outline', bg: '#CFE7F7', fg: '#3E7CC0' },
  { icon: 'motorbike', bg: '#FFF1CC', fg: '#D39A1E' },
  { icon: 'briefcase-outline', bg: '#E2DBF7', fg: '#7066C9' },
  { icon: 'cellphone', bg: '#F7D4D4', fg: '#D35F5B' },
  { icon: 'sofa-outline', bg: '#D4F0E6', fg: '#2F9C77' },
  { icon: 'car-side', bg: '#FDE0E3', fg: '#D35F7A' },
];

function Tile({ icon, bg, fg, index }: { icon: IconName; bg: string; fg: string; index: number }) {
  const y = useSharedValue(0);
  useEffect(() => {
    y.value = withDelay(index * 220, withRepeat(withSequence(withTiming(-8, { duration: 1800, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 1800, easing: Easing.inOut(Easing.sin) })), -1));
  }, [y, index]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <Animated.View entering={FadeInDown.delay(index * 70).springify()} style={[{ width: '48%', height: index % 3 === 1 ? 150 : 118, borderRadius: radius.lg, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }, style]}>
      <MaterialCommunityIcons name={icon} size={58} color={fg} />
      <View style={{ position: 'absolute', top: 10, right: 10, width: 34, height: 34, borderRadius: 17, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
        <MaterialCommunityIcons name="heart-outline" size={18} color={colors.ink} />
      </View>
    </Animated.View>
  );
}

/** Étape 1 (comme Leboncoin) : l'e-mail décide connexion ou inscription. */
export default function AuthEmail() {
  const { t, lang } = useT();
  const insets = useSafeAreaInsets();
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const { finish } = useAuthFinish();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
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

  /** Google : idToken natif → vérifié par l'API → compte créé ou lié automatiquement. */
  const google = async () => {
    if (googleLoading) return;
    setGoogleLoading(true);
    try {
      const res = await signInWithGoogle();
      if (res.status === 'cancelled') return;
      if (res.status === 'error') return toast.error(t(res.messageKey));
      const auth = await Auth.google(res.idToken, lang, usePrefs.getState().countryCode ?? undefined);
      await finish(auth);
    } catch (e) {
      toast.error(errorMessage(e, t('auth.googleFailed')));
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.white }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14 }}>
        {TILES.map((tile, i) => <Tile key={tile.icon} {...tile} index={i} />)}
        <View style={{ position: 'absolute', top: insets.top + 8, right: 16 }}>
          <IconButton icon="close" onPress={() => router.back()} accessibilityLabel={t('common.close')} />
        </View>
      </View>
      <Animated.View entering={FadeInDown.delay(250).springify()} style={{ padding: 22, gap: 18 }}>
        <Logo size={60} />
        <AppText variant="display">{t('auth.welcomeTitle')}</AppText>
        <Input
          placeholder={`${t('auth.email')} *`}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          value={email}
          onChangeText={setEmail}
          onSubmitEditing={submit}
          returnKeyType="next"
        />
        <Button label={t('common.continue')} onPress={submit} loading={loading} disabled={!valid} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
          <AppText variant="body">{t('auth.orContinueWith')}</AppText>
          <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
        </View>
        <Button variant="secondary" icon="google" label={t('auth.google')} onPress={google} loading={googleLoading} disabled={loading} />
      </Animated.View>
    </ScrollView>
  );
}
