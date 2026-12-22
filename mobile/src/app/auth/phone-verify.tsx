import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { PhoneAuth } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import type { PhoneChallenge } from '@/api/types';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { colors, radius, shadow } from '@/theme';
import { AppText, Button, CodeInput, Header, InfoBox, PressableScale, Screen } from '@/components/ui';
import { Dot, Flight, Step, WHATSAPP } from '@/components/auth/WhatsappProof';

/**
 * Preuve du numéro par WhatsApp AVANT le compte : création (SIGNUP) ou nouveau code secret (RESET).
 * Gratuit : la personne envoie un message déjà écrit, l'appli le voit arriver toute seule.
 * Payant : un code à 6 chiffres arrive sur WhatsApp et se saisit ici.
 */
export default function PhoneVerify() {
  const { t, lang } = useT();
  const params = useLocalSearchParams<{ countryCode: string; phone: string; purpose: 'SIGNUP' | 'RESET'; noPin?: string; redirect?: string }>();
  const purpose = params.purpose === 'RESET' ? 'RESET' : 'SIGNUP';
  const [session, setSession] = useState<PhoneChallenge | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [code, setCode] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [other, setOther] = useState(false);
  const started = useRef(false);
  const submitting = useRef(false);

  const go = useCallback(
    (id: string, phone: string) => {
      setDone(true);
      // le numéro est prouvé : on passe au choix du code secret (la preuve reste valable 30 minutes)
      setTimeout(() => router.replace({ pathname: '/auth/pin-create', params: { challengeId: id, purpose, phone, countryCode: params.countryCode, redirect: params.redirect ?? '' } }), 900);
    },
    [params.countryCode, params.redirect, purpose],
  );

  const start = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await PhoneAuth.challenge(params.countryCode, params.phone, purpose, lang);
      setSession(res);
      setCooldown(res.resendSeconds ?? 0);
      setCode('');
      return res;
    } catch (e) {
      setError(errorMessage(e, t('common.networkError')));
      return null;
    } finally {
      setBusy(false);
    }
  }, [params.countryCode, params.phone, purpose, lang, t]);

  // le message est préparé d'avance pour que le bouton ouvre WhatsApp immédiatement
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void start();
  }, [start]);

  const free = !session || session.mode === 'user_sends';

  // mode gratuit : on guette l'arrivée du message, même pendant que la personne est dans WhatsApp
  const check = useQuery({
    queryKey: ['pin-challenge', session?.id],
    queryFn: () => PhoneAuth.status(session!.id),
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
    if (check.data?.status === 'verified' && session && !done) go(session.id, params.phone);
  }, [check.data, session, done, go, params.phone]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const submitCode = async (value: string) => {
    setCode(value);
    if (value.length !== 6 || !session || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    try {
      await PhoneAuth.confirm(session.id, value);
      go(session.id, params.phone);
    } catch (e) {
      setCode('');
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const openWhatsapp = async () => {
    const s = session ?? (await start());
    if (s?.link) await Linking.openURL(s.link).catch(() => setOther(true));
  };

  const takeSender = async () => {
    if (!session) return;
    setBusy(true);
    try {
      await PhoneAuth.useSenderNumber(session.id);
      go(session.id, check.data?.mismatchPhone ?? params.phone);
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

  const state = check.data;
  const expired = state?.status === 'expired';
  const taken = state?.status === 'taken';

  let footer;
  if (done) footer = null;
  else if (expired || taken)
    footer = taken ? <Button variant="soft" label={t('pinAuth.startOver')} onPress={() => router.back()} /> : <Button label={t('phoneCheck.newCode')} icon="refresh" loading={busy} onPress={() => void start()} />;
  else if (free) footer = <Button label={t('phoneCheck.open')} icon="whatsapp" loading={busy && !session} onPress={() => void openWhatsapp()} style={{ backgroundColor: WHATSAPP }} />;
  else footer = <Button variant="secondary" label={cooldown > 0 ? t('auth.resendIn', { s: cooldown }) : t('auth.resend')} disabled={cooldown > 0} loading={busy} onPress={() => void start()} />;

  return (
    <Screen
      keyboard
      bg={colors.white}
      header={<Header back title={t('pinAuth.verifyTitle')} />}
      footer={
        footer ? (
          <View style={{ gap: 6 }}>
            {footer}
            <Button variant="ghost" small label={t('pinAuth.startOver')} onPress={() => router.back()} />
          </View>
        ) : null
      }
      contentStyle={{ gap: 12 }}
    >
      <Flight done={done} />

      {done ? (
        <Animated.View entering={FadeInDown.springify()} style={{ gap: 6, alignItems: 'center' }}>
          <AppText variant="h2" center>{t('pinAuth.verified')}</AppText>
          <AppText variant="body" center>{params.phone}</AppText>
        </Animated.View>
      ) : (
        <>
          <AppText variant="body" center>{t(purpose === 'RESET' ? 'pinAuth.resetIntro' : 'pinAuth.signupIntro', { phone: params.phone })}</AppText>
          {purpose === 'RESET' && params.noPin === '1' ? <InfoBox text={t('pinAuth.createFirstPin')} /> : null}
          {error ? <InfoBox tone="warning" text={error} /> : null}

          {free && state?.mismatchPhone && !expired ? (
            <Animated.View entering={FadeInDown.springify()} style={[{ backgroundColor: colors.white, borderRadius: radius.lg, padding: 14, gap: 10 }, shadow.soft]}>
              <AppText variant="title" center>{t('phoneCheck.mismatch', { phone: state.mismatchPhone })}</AppText>
              <Button small label={t('phoneCheck.useIt')} loading={busy} onPress={() => void takeSender()} />
              <AppText variant="caption" center>{t('phoneCheck.keep', { phone: params.phone })}</AppText>
            </Animated.View>
          ) : null}
          {state?.needsContact && !expired ? <InfoBox text={t('phoneCheck.needsContact')} /> : null}
          {expired ? <InfoBox tone="warning" text={t('phoneCheck.expired')} /> : null}
          {taken ? <InfoBox tone="warning" text={t('phoneCheck.taken')} /> : null}

          {free && !expired && !taken ? (
            <>
              <View style={{ gap: 10, backgroundColor: colors.bg, borderRadius: radius.lg, padding: 14 }}>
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
                    <Animated.View entering={FadeInDown.springify()} style={{ gap: 8, backgroundColor: colors.bg, borderRadius: radius.lg, padding: 14 }}>
                      <AppText variant="small" center>{t('phoneCheck.otherPhoneHint')}</AppText>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                        <AppText variant="bodyStrong" style={{ flex: 1 }}>{session.businessNumber}</AppText>
                        <Button small full={false} variant="soft" icon="content-copy" label={t('phoneCheck.copy')} onPress={() => void copy(session.businessNumber ?? '')} />
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                        <AppText variant="h2" style={{ flex: 1, letterSpacing: 1 }}>{session.code}</AppText>
                        <Button small full={false} variant="soft" icon="content-copy" label={t('phoneCheck.copy')} onPress={() => void copy(session.code ?? '')} />
                      </View>
                    </Animated.View>
                  ) : null}
                </View>
              ) : null}
            </>
          ) : null}

          {!free && session && !expired ? (
            <>
              <AppText variant="small" center>{t('phoneCheck.sentTo', { phone: session.phone })}</AppText>
              <CodeInput autoFocus value={code} onChange={(next) => void submitCode(next)} hint={t('phoneCheck.pasteHint')} />
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}
