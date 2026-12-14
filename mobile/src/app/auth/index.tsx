import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Location from 'expo-location';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { Easing, FadeInDown, ZoomIn, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Auth } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import { useResidenceCountries } from '@/hooks/useCatalog';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { usePrefs } from '@/store/prefs';
import { signInWithGoogle } from '@/auth/google';
import { useAuthFinish } from '@/hooks/useAuthFinish';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { colors, radius, shadow } from '@/theme';
import { inCountry } from '@/utils/countries';
import type { IconName } from '@/utils/icons';
import { GoogleButton } from '@/components/auth/GoogleButton';
import { AppText, Button, IconButton, Input, Logo, PressableScale, Sheet } from '@/components/ui';

const TILES: { icon: IconName; bg: string; fg: string }[] = [
  { icon: 'home-city-outline', bg: '#CFE7F7', fg: '#3E7CC0' },
  { icon: 'motorbike', bg: '#FFF1CC', fg: '#D39A1E' },
  { icon: 'briefcase-outline', bg: '#E2DBF7', fg: '#7066C9' },
  { icon: 'cellphone', bg: '#F7D4D4', fg: '#D35F5B' },
  { icon: 'sofa-outline', bg: '#D4F0E6', fg: '#2F9C77' },
  { icon: 'car-side', bg: '#FDE0E3', fg: '#D35F7A' },
];
const GAP = 10;

function Tile({ icon, bg, fg, index, height }: { icon: IconName; bg: string; fg: string; index: number; height: number }) {
  const y = useSharedValue(0);
  useEffect(() => {
    y.value = withDelay(index * 220, withRepeat(withSequence(withTiming(-5, { duration: 1800, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 1800, easing: Easing.inOut(Easing.sin) })), -1));
  }, [y, index]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const heart = Math.max(20, Math.min(28, height * 0.24));
  return (
    <Animated.View entering={ZoomIn.delay(index * 60).springify()} style={{ flex: 1 }}>
      <Animated.View style={[{ height, borderRadius: radius.lg, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }, style]}>
        <MaterialCommunityIcons name={icon} size={Math.min(52, height * 0.46)} color={fg} />
        {height >= 76 ? (
          <View style={{ position: 'absolute', top: 8, right: 8, width: heart, height: heart, borderRadius: heart / 2, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
            <MaterialCommunityIcons name="heart-outline" size={heart * 0.55} color={colors.ink} />
          </View>
        ) : null}
      </Animated.View>
    </Animated.View>
  );
}

/** Vitrine animée qui prend exactement la place restante : deux rangées, une seule, ou rien sur un très petit écran. */
function Showcase() {
  const [space, setSpace] = useState(0);
  const rows = space >= 160 ? 2 : space >= 64 ? 1 : 0;
  const height = rows ? Math.min(140, Math.floor((space - 12 - (rows - 1) * GAP) / rows)) : 0;
  return (
    <View style={{ flex: 1, minHeight: 0 }} onLayout={(e) => setSpace(Math.floor(e.nativeEvent.layout.height))}>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', gap: GAP }}>
        {Array.from({ length: rows }, (_, row) => (
          <View key={row} style={{ flexDirection: 'row', gap: GAP, alignItems: 'center' }}>
            {TILES.slice(row * 3, row * 3 + 3).map((tile, i) => (
              <Tile key={tile.icon} {...tile} index={row * 3 + i} height={i === 1 ? height : Math.round(height * 0.88)} />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

/** Étape 1 (comme Leboncoin) : l'e-mail décide connexion ou inscription. Tout tient sur un écran, sans défilement. */
export default function AuthEmail() {
  const { t, lang } = useT();
  const insets = useSafeAreaInsets();
  const kbOpen = useKeyboardVisible();
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const { finish } = useAuthFinish();
  const countries = useResidenceCountries();
  const here = usePrefs((s) => s.countryCode);
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [pickCountry, setPickCountry] = useState(false);
  const chosen = useRef(false);
  const valid = /^\S+@\S+\.\S+$/.test(email.trim());
  const country = countries.data?.find((c) => c.code === here);

  // pays où se trouve la personne : lu sur le GPS uniquement si elle l'a déjà autorisé (aucune demande ici)
  useEffect(() => {
    const list = countries.data;
    if (!list) return;
    let cancelled = false;
    void (async () => {
      try {
        if (!(await Location.getForegroundPermissionsAsync()).granted) return;
        const position = await Location.getLastKnownPositionAsync({ maxAge: 3_600_000 });
        if (!position) return;
        const code = (await Location.reverseGeocodeAsync(position.coords))[0]?.isoCountryCode;
        if (!cancelled && !chosen.current && code && list.some((c) => c.code === code)) usePrefs.getState().set({ countryCode: code });
      } catch {
        // pas de géocodage (web, téléphone sans service) : le choix manuel reste disponible
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [countries.data]);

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
      // nouveau compte : pas de pays tant que le numéro n'est pas donné (écran « Votre pays » juste après)
      const auth = await Auth.google(res.idToken, lang);
      await finish(auth);
    } catch (e) {
      toast.error(errorMessage(e, t('auth.googleFailed')));
    } finally {
      setGoogleLoading(false);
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
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <IconButton icon="close" size={40} onPress={() => router.back()} accessibilityLabel={t('common.close')} />
          <PressableScale onPress={() => setPickCountry(true)} haptic accessibilityRole="button" accessibilityLabel={t('country.choose')} style={{ flexShrink: 1 }}>
            <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.white }, shadow.soft]}>
              <AppText variant="smallStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
                {country ? `${country.flag ?? ''} ${t('country.iAmIn', { at: inCountry(country.code, country.name, lang) })}` : t('country.pick')}
              </AppText>
              <MaterialCommunityIcons name="chevron-down" size={18} color={colors.ink} />
            </View>
          </PressableScale>
        </View>

        <Showcase />

        <Animated.View entering={FadeInDown.delay(200).springify()} style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Logo size={44} />
            <AppText variant="h2" style={{ flex: 1, fontSize: 19, lineHeight: 24 }}>{t('auth.welcomeTitle')}</AppText>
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
          <Button compact label={t('common.continue')} onPress={submit} loading={loading} disabled={!valid} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
            <AppText variant="small">{t('auth.orContinueWith')}</AppText>
            <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
          </View>
          <GoogleButton label={t('auth.google')} onPress={google} loading={googleLoading} disabled={loading} />
        </Animated.View>
      </ScrollView>

      <Sheet visible={pickCountry} onClose={() => setPickCountry(false)} title={t('country.choose')}>
        <View style={{ backgroundColor: colors.white, borderRadius: radius.lg, paddingHorizontal: 16 }}>
          {(countries.data ?? []).map((c) => (
            <PressableScale
              key={c.code}
              scaleTo={0.98}
              accessibilityRole="button"
              onPress={() => {
                chosen.current = true;
                usePrefs.getState().set({ countryCode: c.code });
                setPickCountry(false);
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                <AppText variant="h2">{c.flag}</AppText>
                <AppText variant="bodyStrong" style={{ flex: 1 }}>{c.name}</AppText>
                {c.code === here ? <MaterialCommunityIcons name="check-circle" size={22} color={colors.primary} /> : null}
              </View>
            </PressableScale>
          ))}
        </View>
      </Sheet>
    </KeyboardAvoidingView>
  );
}
