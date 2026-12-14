import { useEffect, useState } from 'react';
import { BackHandler, ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { Easing, FadeInDown, ZoomIn, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { MeApi } from '@/api/endpoints';
import type { Country } from '@/api/types';
import { errorMessage } from '@/api/client';
import { usePublicSettings, useResidenceCountries } from '@/hooks/useCatalog';
import { useT } from '@/i18n';
import { disconnectRealtime } from '@/realtime/socket';
import { unregisterPush } from '@/notifications/push';
import { signOutGoogle } from '@/auth/google';
import { useAuth } from '@/store/auth';
import { usePrefs } from '@/store/prefs';
import { toast } from '@/store/toast';
import { colors, radius, shadow } from '@/theme';
import { inCountry, theCountry } from '@/utils/countries';
import { rememberStayed } from '@/utils/stayed';
import type { IconName } from '@/utils/icons';
import { AppText, Button, Chip, Header, Input, Screen } from '@/components/ui';

/**
 * Pays du compte.
 * - confirm  : connexion depuis un autre pays (« Êtes-vous au Sénégal maintenant ? »)
 * - change   : « J'ai changé de pays » depuis les préférences ou le profil
 * - complete : compte sans pays ou sans numéro (inscription avec Google)
 */
type Mode = 'confirm' | 'change' | 'complete';

function Flag({ flag, dim }: { flag?: string | null; dim?: boolean }) {
  return (
    <View style={[{ width: 84, height: 84, borderRadius: 42, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', opacity: dim ? 0.55 : 1 }, shadow.soft]}>
      <AppText style={{ fontSize: 44, lineHeight: 56 }}>{flag ?? '🌍'}</AppText>
    </View>
  );
}

/** Deux drapeaux et un avion qui fait la navette. */
function Journey({ from, to }: { from?: Country; to?: Country }) {
  const x = useSharedValue(0);
  useEffect(() => {
    x.value = withRepeat(withSequence(withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 1400, easing: Easing.inOut(Easing.sin) })), -1);
  }, [x]);
  const plane = useAnimatedStyle(() => ({ transform: [{ translateX: -14 + x.value * 28 }, { translateY: -Math.sin(x.value * Math.PI) * 10 }] }));
  return (
    <Animated.View entering={ZoomIn.springify()} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, paddingVertical: 6 }}>
      {from ? <Flag flag={from.flag} dim={Boolean(to)} /> : null}
      {from && to ? (
        <Animated.View style={[{ width: 56, alignItems: 'center' }, plane]}>
          <MaterialCommunityIcons name="airplane" size={30} color={colors.primary} style={{ transform: [{ rotate: '90deg' }] }} />
        </Animated.View>
      ) : null}
      {to ? <Flag flag={to.flag} /> : null}
      {!from && !to ? <Flag /> : null}
    </Animated.View>
  );
}

function Point({ icon, text, index }: { icon: IconName; text: string; index: number }) {
  return (
    <Animated.View entering={FadeInDown.delay(index * 80).springify()} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: colors.white, borderRadius: radius.md, padding: 12 }}>
      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <MaterialCommunityIcons name={icon} size={20} color={colors.primaryDark} />
      </View>
      <AppText variant="small" style={{ flex: 1 }}>{text}</AppText>
    </Animated.View>
  );
}

export default function CountryScreen() {
  const { t, lang } = useT();
  const params = useLocalSearchParams<{ mode?: Mode; to?: string }>();
  const mode: Mode = params.mode ?? 'change';
  const user = useAuth((s) => s.user);
  const countries = useResidenceCountries();
  const settings = usePublicSettings();
  const qc = useQueryClient();

  const [target, setTarget] = useState<string | null>(params.to || (mode === 'complete' ? user?.countryCode ?? null : null));
  const [step, setStep] = useState<'ask' | 'phone'>(mode === 'confirm' ? 'ask' : 'phone');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const list = countries.data ?? [];
  const current = list.find((c) => c.code === user?.countryCode);
  const next = list.find((c) => c.code === target);
  const moving = Boolean(user?.countryCode && next && next.code !== user.countryCode);
  const choices = list.filter((c) => mode === 'complete' || c.code !== user?.countryCode);
  const days = Number((settings.data as Record<string, unknown> | undefined)?.['account.countryChangeDays'] ?? 30);
  const phoneOk = phone.replace(/\D/g, '').length >= 8;

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  // compte incomplet : le bouton retour d'Android ne permet pas de passer outre
  useEffect(() => {
    if (mode !== 'complete') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, [mode]);

  useEffect(() => {
    // plus de compte, ou pays détecté où l'on ne peut pas encore s'inscrire : rien à demander
    if (!user) close();
    else if (mode === 'confirm' && countries.data && !countries.data.some((c) => c.code === params.to)) close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, countries.data]);

  if (!user) return null;

  const stay = async () => {
    if (target) await rememberStayed(user.id, target);
    close();
  };

  const signOut = async () => {
    await unregisterPush().catch(() => undefined);
    await signOutGoogle();
    disconnectRealtime();
    await useAuth.getState().signOut();
    qc.clear();
    router.replace('/');
  };

  const submit = async () => {
    if (!next || !phoneOk) return;
    setSaving(true);
    setError(null);
    try {
      const me = await MeApi.changeCountry(next.code, phone.trim());
      // déménagement : rien ne change tant que le nouveau numéro n'est pas prouvé par WhatsApp
      if (me.pendingVerification) {
        router.replace({ pathname: '/verify-phone', params: me.pendingVerification });
        return;
      }
      useAuth.getState().setUser(me);
      usePrefs.getState().set({ countryCode: next.code, currency: next.currencyCode });
      void qc.invalidateQueries();
      toast.success(t('country.done', { at: inCountry(next.code, next.name, lang) }));
      if (me.phoneVerificationRequired) router.replace('/verify-phone');
      else close();
    } catch (e) {
      setError(errorMessage(e, t('common.networkError')));
    } finally {
      setSaving(false);
    }
  };

  const title = mode === 'complete' ? t('country.completeTitle') : t('country.changeTitle');

  return (
    <Screen
      keyboard
      header={<Header back={mode !== 'complete'} title={title} />}
      footer={
        step === 'ask' ? (
          <View style={{ gap: 10 }}>
            <Button label={next ? t('country.yes', { at: inCountry(next.code, next.name, lang) }) : t('common.continue')} disabled={!next} onPress={() => setStep('phone')} />
            <Button variant="secondary" label={current ? t('country.no', { at: inCountry(current.code, current.name, lang) }) : t('common.cancel')} onPress={stay} />
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            <Button label={moving ? t('country.confirm') : t('country.save')} onPress={submit} loading={saving} disabled={!next || !phoneOk} />
            {mode === 'complete' ? <Button variant="ghost" small label={t('common.logout')} onPress={signOut} /> : null}
          </View>
        )
      }
    >
      <Stack.Screen options={{ gestureEnabled: mode !== 'complete' }} />
      <Journey from={current} to={next && next.code !== current?.code ? next : undefined} />

      {step === 'ask' && current && next ? (
        <Animated.View entering={FadeInDown.springify()} style={{ gap: 8 }}>
          <AppText variant="h2" center>{t('country.current', { country: theCountry(current.code, current.name, lang) })}</AppText>
          <AppText variant="body" center>{t('country.question', { at: inCountry(next.code, next.name, lang) })}</AppText>
        </Animated.View>
      ) : null}

      {step === 'phone' ? (
        <>
          <AppText variant="body" center>{mode === 'complete' ? t('country.completeBody') : t('country.changeBody')}</AppText>
          {mode !== 'confirm' ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ flexGrow: 0 }}>
              {choices.map((c) => (
                <Chip key={c.code} label={`${c.flag ?? ''} ${c.name}`} selected={c.code === target} onPress={() => { setTarget(c.code); setError(null); }} />
              ))}
            </ScrollView>
          ) : null}
          {next ? (
            <>
              <Input
                label={t('country.phone', { at: inCountry(next.code, next.name, lang) })}
                required
                icon="phone-outline"
                keyboardType="phone-pad"
                autoComplete="tel"
                value={phone}
                onChangeText={(v) => { setPhone(v); setError(null); }}
                placeholder={next.dialCode}
                hint={t('country.phoneHint', { dialCode: next.dialCode })}
                error={error}
              />
              {moving ? (
                <View style={{ gap: 8 }}>
                  <Point index={0} icon="eye-outline" text={t('country.seeOnly', { at: inCountry(next.code, next.name, lang) })} />
                  <Point index={1} icon="tag-outline" text={t('country.oldAds')} />
                  <Point index={2} icon="account-hard-hat-outline" text={t('country.paused')} />
                  {days > 0 ? <Point index={3} icon="calendar-clock" text={t('country.cooldown', { days })} /> : null}
                </View>
              ) : null}
            </>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}
