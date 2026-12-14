import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import Animated, { Easing, FadeIn, FadeInDown, ZoomIn, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { Catalog, PhoneApi } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import type { PhoneSession, PhoneStatus } from '@/api/types';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { usePrefs } from '@/store/prefs';
import { toast } from '@/store/toast';
import { colors, radius, shadow } from '@/theme';
import { AppText, Button, CodeInput, Header, InfoBox, Input, PressableScale, Screen } from '@/components/ui';

const WHATSAPP = '#25D366';

/** Une bulle de message qui voyage du téléphone vers WhatsApp. */
function Flight({ done }: { done: boolean }) {
  const x = useSharedValue(0);
  useEffect(() => {
    x.value = withRepeat(withSequence(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.cubic) }), withDelay(350, withTiming(0, { duration: 0 }))), -1);
  }, [x]);
  const bubble = useAnimatedStyle(() => ({
    opacity: x.value < 0.08 || x.value > 0.92 ? 0 : 1,
    transform: [{ translateX: -34 + x.value * 68 }, { translateY: -Math.sin(x.value * Math.PI) * 16 }],
  }));
  const circle = [{ width: 64, height: 64, borderRadius: 32, alignItems: 'center' as const, justifyContent: 'center' as const }, shadow.soft];
  if (done) {
    return (
      <Animated.View entering={ZoomIn.springify().damping(9)} style={{ alignItems: 'center', paddingVertical: 8 }}>
        <View style={[circle, { width: 104, height: 104, borderRadius: 52, backgroundColor: WHATSAPP }]}>
          <MaterialCommunityIcons name="check-bold" size={56} color={colors.white} />
        </View>
      </Animated.View>
    );
  }
  return (
    <Animated.View entering={ZoomIn.springify()} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 4 }}>
      <View style={[circle, { backgroundColor: colors.white }]}>
        <MaterialCommunityIcons name="cellphone" size={32} color={colors.primary} />
      </View>
      <View style={{ width: 92, height: 40, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ position: 'absolute', left: 4, right: 4, height: 2, borderRadius: 1, backgroundColor: colors.borderStrong }} />
        <Animated.View style={bubble}>
          <MaterialCommunityIcons name="message-text" size={26} color={WHATSAPP} />
        </Animated.View>
      </View>
      <View style={[circle, { backgroundColor: WHATSAPP }]}>
        <MaterialCommunityIcons name="whatsapp" size={36} color={colors.white} />
      </View>
    </Animated.View>
  );
}

function Dot({ delay }: { delay: number }) {
  const o = useSharedValue(0.25);
  useEffect(() => {
    o.value = withDelay(delay, withRepeat(withSequence(withTiming(1, { duration: 450 }), withTiming(0.25, { duration: 450 })), -1));
  }, [o, delay]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ width: 8, height: 8, borderRadius: 4, backgroundColor: WHATSAPP }, style]} />;
}

function Step({ n, text }: { n: number; text: string }) {
  return (
    <Animated.View entering={FadeInDown.delay(n * 70).springify()} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
      <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <AppText variant="smallStrong" color={colors.primaryDark}>{n}</AppText>
      </View>
      <AppText variant="small" style={{ flex: 1 }}>{text}</AppText>
    </Animated.View>
  );
}

export default function VerifyPhone() {
  const { t } = useT();
  const params = useLocalSearchParams<{ phone?: string; countryCode?: string }>();
  const user = useAuth((s) => s.user);
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: ['settings'], queryFn: Catalog.settings, staleTime: 0 });
  const mode = settings.data?.['account.phoneVerificationMode' as keyof typeof settings.data] === 'business_sends' ? 'business_sends' : 'user_sends';
  const move = params.countryCode || undefined;

  const [phone, setPhone] = useState(params.phone ?? user?.phone ?? '');
  const [draft, setDraft] = useState(phone);
  // numéro déjà enregistré : champ fermé, il ne s'ouvre qu'avec « Modifier »
  const [editing, setEditing] = useState(!phone);
  const [session, setSession] = useState<PhoneSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [code, setCode] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [other, setOther] = useState(false);
  const prepared = useRef<string | null>(null);
  const submitting = useRef(false);

  const available = user?.phoneVerificationAvailable !== false;
  const alreadyVerified = Boolean(user?.phoneVerified && !move && phone === user.phone && !session && !done);
  const close = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/')), []);

  useEffect(() => {
    if (!user) close();
  }, [user, close]);

  const finish = useCallback(
    (res: PhoneStatus) => {
      if (!res.user) return;
      useAuth.getState().setUser(res.user);
      if (move && res.user.countryCode === move) {
        usePrefs.getState().set({ countryCode: move, ...(res.user.preferredCurrencyCode ? { currency: res.user.preferredCurrencyCode } : {}) });
      }
      void qc.invalidateQueries();
      setDone(true);
      toast.success(t('phoneCheck.success'));
    },
    [move, qc, t],
  );

  const start = useCallback(
    async (number: string) => {
      setBusy(true);
      setError(null);
      try {
        const res = await PhoneApi.start(number, move);
        setPhone(res.phone);
        setDraft(res.phone);
        if (res.status === 'verified') finish({ status: 'verified', user: res.user });
        else {
          setSession(res);
          setCooldown(res.resendSeconds ?? 0);
          setCode('');
        }
        return res;
      } catch (e) {
        setError(errorMessage(e, t('common.networkError')));
        return null;
      } finally {
        setBusy(false);
      }
    },
    [move, finish, t],
  );

  // mode gratuit : le message est préparé d'avance pour que le bouton ouvre WhatsApp immédiatement
  useEffect(() => {
    if (!settings.data || mode !== 'user_sends' || !available || editing || !phone || alreadyVerified || session || done) return;
    if (prepared.current === phone) return;
    prepared.current = phone;
    void start(phone);
  }, [settings.data, mode, available, editing, phone, alreadyVerified, session, done, start]);

  // mode gratuit : on guette l'arrivée du message, même pendant que la personne est dans WhatsApp
  const check = useQuery({
    queryKey: ['phone-check', session?.id],
    queryFn: () => PhoneApi.status(session!.id),
    enabled: Boolean(session && session.mode === 'user_sends' && !done),
    refetchInterval: 3000,
    staleTime: 0,
    gcTime: 0,
  });
  const { refetch } = check;
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && session && !done) void refetch();
    });
    return () => sub.remove();
  }, [refetch, session, done]);
  useEffect(() => {
    if (check.data?.status === 'verified' && !done) finish(check.data);
  }, [check.data, done, finish]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  if (!user) return null;

  const applyNumber = () => {
    const value = draft.trim();
    if (value.replace(/\D/g, '').length < 8) return;
    prepared.current = null;
    setSession(null);
    setError(null);
    setPhone(value);
    setEditing(false);
  };

  const submitCode = async (value: string) => {
    setCode(value);
    if (value.length !== 6 || !session || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    try {
      finish(await PhoneApi.confirm(session.id, value));
    } catch (e) {
      setCode('');
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const openWhatsapp = async () => {
    const s = session ?? (await start(phone));
    if (s?.link) await Linking.openURL(s.link).catch(() => setOther(true));
  };

  const takeSender = async () => {
    if (!session) return;
    setBusy(true);
    try {
      finish(await PhoneApi.useSenderNumber(session.id));
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setBusy(false);
    }
  };

  const copy = async (value: string) => {
    await Clipboard.setStringAsync(value);
    toast.success(t('phoneCheck.copied'));
  };

  const askSupport = () => {
    const email = String((settings.data as Record<string, unknown> | undefined)?.['platform.supportEmail'] ?? '');
    if (email) void Linking.openURL(`mailto:${email}?subject=${encodeURIComponent(`${t('phoneCheck.noWhatsapp')} — ${user.email}`)}`);
  };

  const state = check.data;
  const expired = state?.status === 'expired';
  const free = mode === 'user_sends';

  let footer;
  if (done || alreadyVerified) footer = <Button label={t('phoneCheck.done')} onPress={close} />;
  else
    footer = (
      <View style={{ gap: 6 }}>
        {!available ? null : editing ? (
          <Button label={t('phoneCheck.save')} onPress={applyNumber} disabled={draft.replace(/\D/g, '').length < 8} />
        ) : expired ? (
          <Button label={t('phoneCheck.newCode')} icon="refresh" loading={busy} onPress={() => void start(phone)} />
        ) : free ? (
          <Button label={t('phoneCheck.open')} icon="whatsapp" loading={busy && !session} onPress={() => void openWhatsapp()} style={{ backgroundColor: WHATSAPP }} />
        ) : !session ? (
          <Button label={t('phoneCheck.send')} icon="whatsapp" loading={busy} onPress={() => void start(phone)} style={{ backgroundColor: WHATSAPP }} />
        ) : (
          <Button variant="secondary" label={cooldown > 0 ? t('auth.resendIn', { s: cooldown }) : t('auth.resend')} disabled={cooldown > 0} loading={busy} onPress={() => void start(phone)} />
        )}
        <Button variant="ghost" small label={move ? t('common.cancel') : t('phoneCheck.later')} onPress={close} />
      </View>
    );

  return (
    <Screen keyboard header={<Header back title={t('phoneCheck.title')} />} footer={footer} contentStyle={{ gap: 12 }}>
      <Stack.Screen options={{ title: t('phoneCheck.title') }} />
      <Flight done={done || alreadyVerified} />

      {done || alreadyVerified ? (
        <Animated.View entering={FadeInDown.springify()} style={{ gap: 8, alignItems: 'center' }}>
          <AppText variant="h2" center>{t('phoneCheck.success')}</AppText>
          <AppText variant="body" center>{user.phone}</AppText>
          {alreadyVerified && available ? <Button variant="soft" small full={false} icon="pencil" label={t('phoneCheck.change')} onPress={() => { setDraft(''); setPhone(''); setEditing(true); }} /> : null}
        </Animated.View>
      ) : (
        <>
          <AppText variant="body" center>{free ? t('phoneCheck.intro') : t('phoneCheck.introSend')}</AppText>
          {move ? <InfoBox text={t('phoneCheck.moveNote')} /> : null}
          {!available ? <InfoBox tone="warning" text={t('phoneCheck.unavailable')} /> : null}

          <View style={{ gap: 6 }}>
            <Input
              label={t('phoneCheck.phone')}
              icon="phone-outline"
              keyboardType="phone-pad"
              autoComplete="tel"
              locked={!editing}
              value={editing ? draft : phone}
              onChangeText={(v) => { setDraft(v); setError(null); }}
              onSubmitEditing={applyNumber}
              error={error}
            />
            {!editing && available ? (
              <Button variant="ghost" small full={false} icon="pencil" label={t('phoneCheck.edit')} onPress={() => { setDraft(phone); setEditing(true); setSession(null); setError(null); }} style={{ alignSelf: 'flex-end', height: 34, minHeight: 34 }} />
            ) : null}
          </View>

          {!editing && free && state?.mismatchPhone && !expired ? (
            <Animated.View entering={FadeInDown.springify()} style={[{ backgroundColor: colors.white, borderRadius: radius.lg, padding: 14, gap: 10 }, shadow.soft]}>
              <AppText variant="title" center>{t('phoneCheck.mismatch', { phone: state.mismatchPhone })}</AppText>
              <Button small label={t('phoneCheck.useIt')} loading={busy} onPress={() => void takeSender()} />
              <AppText variant="caption" center>{t('phoneCheck.keep', { phone })}</AppText>
            </Animated.View>
          ) : null}
          {!editing && state?.needsContact && !expired ? <InfoBox text={t('phoneCheck.needsContact')} /> : null}
          {expired ? <InfoBox tone="warning" text={t('phoneCheck.expired')} /> : null}
          {state?.status === 'taken' ? <InfoBox tone="warning" text={t('phoneCheck.taken')} /> : null}

          {!editing && free && available && !expired ? (
            <>
              <View style={{ gap: 10, backgroundColor: colors.white, borderRadius: radius.lg, padding: 14 }}>
                <Step n={1} text={t('phoneCheck.step1')} />
                <Step n={2} text={t('phoneCheck.step2')} />
                <Step n={3} text={t('phoneCheck.step3')} />
              </View>
              {session ? (
                <Animated.View entering={FadeIn} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                  <Dot delay={0} />
                  <Dot delay={150} />
                  <Dot delay={300} />
                  <AppText variant="smallStrong" style={{ marginLeft: 6 }}>{t('phoneCheck.waiting')}</AppText>
                </Animated.View>
              ) : null}
              {session?.code ? (
                <View style={{ gap: 8 }}>
                  <PressableScale onPress={() => setOther((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: other }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 4, paddingVertical: 4 }}>
                      <AppText variant="small" color={colors.primaryDark}>{t('phoneCheck.otherPhone')}</AppText>
                      <MaterialCommunityIcons name={other ? 'chevron-up' : 'chevron-down'} size={18} color={colors.primaryDark} />
                    </View>
                  </PressableScale>
                  {other ? (
                    <Animated.View entering={FadeInDown} style={{ gap: 8, backgroundColor: colors.white, borderRadius: radius.lg, padding: 14 }}>
                      <AppText variant="caption" center>{t('phoneCheck.otherPhoneHint')}</AppText>
                      {[session.businessNumber!, session.code].map((value) => (
                        <View key={value} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <AppText variant="h2" selectable numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1 }}>{value}</AppText>
                          <Button variant="soft" small full={false} icon="content-copy" label={t('phoneCheck.copy')} onPress={() => void copy(value)} />
                        </View>
                      ))}
                    </Animated.View>
                  ) : null}
                </View>
              ) : null}
            </>
          ) : null}

          {!editing && !free && session ? (
            <Animated.View entering={FadeInDown.springify()} style={{ gap: 10 }}>
              <AppText variant="smallStrong" center>{t('phoneCheck.sentTo', { phone })}</AppText>
              <CodeInput value={code} onChange={(v) => void submitCode(v)} autoFocus hint={t('phoneCheck.pasteHint')} />
            </Animated.View>
          ) : null}

          <PressableScale onPress={askSupport} accessibilityRole="link">
            <AppText variant="caption" center style={{ textDecorationLine: 'underline' }}>{t('phoneCheck.noWhatsapp')}</AppText>
          </PressableScale>
        </>
      )}
    </Screen>
  );
}
