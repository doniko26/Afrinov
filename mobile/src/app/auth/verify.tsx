import { useCallback, useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Auth, MeApi } from '@/api/endpoints';
import { ApiError, errorMessage } from '@/api/client';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { colors, fonts } from '@/theme';
import { AppText, Button, Header, InfoBox, Input, Screen } from '@/components/ui';
import { Illustration } from '@/components/illustrations/Illustration';

const COOLDOWN = 60;

/** « sent » : code déjà parti · « failed » : envoi raté à l'inscription · « request » : à demander à l'ouverture */
type SendState = 'sent' | 'failed' | 'request' | 'sending';

export default function VerifyEmail() {
  const { t } = useT();
  const { email, redirect, send } = useLocalSearchParams<{ email: string; redirect?: string; send?: SendState }>();
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [state, setState] = useState<SendState>(send ?? 'sent');
  const [cooldown, setCooldown] = useState(send === 'failed' || send === 'request' ? 0 : COOLDOWN);
  const requested = useRef(false);
  const submitting = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const close = useCallback(() => {
    if (router.canDismiss()) router.dismissAll();
    else router.replace('/');
    if (redirect) setTimeout(() => router.push(redirect), 50);
  }, [redirect]);

  const requestCode = useCallback(
    async (manual: boolean) => {
      setState('sending');
      try {
        const res = await Auth.resendEmail();
        if (res.alreadyVerified) {
          useAuth.getState().setUser(await MeApi.get());
          close();
          return;
        }
        setState('sent');
        setCooldown(COOLDOWN);
        if (manual) toast.success(t('auth.codeSent'));
      } catch (e) {
        // 429 : un code vient déjà d'être envoyé, ce n'est pas une panne
        const recent = e instanceof ApiError && e.status === 429;
        setState(recent ? 'sent' : 'failed');
        if (recent) setCooldown(COOLDOWN);
        if (manual || !recent) toast.error(errorMessage(e, t('common.networkError')));
      }
    },
    [close, t],
  );

  useEffect(() => {
    if (send !== 'request' || requested.current) return;
    requested.current = true;
    void requestCode(false);
  }, [send, requestCode]);

  const submit = async (value = code) => {
    if (value.length !== 6 || submitting.current) return;
    submitting.current = true;
    setLoading(true);
    try {
      await Auth.verifyEmail(value);
      useAuth.getState().setUser(await MeApi.get());
      toast.success(t('common.saved'));
      close();
    } catch (e) {
      setCode('');
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  return (
    <Screen keyboard bg={colors.white} header={<Header title={t('auth.verifyTitle')} right={<AppText variant="bodyStrong" color={colors.primaryDark} onPress={close}>{t('auth.later')}</AppText>} />}>
      <Illustration kind="messages" size={200} />
      {state === 'failed' ? (
        <Animated.View entering={FadeInDown.springify()}>
          <InfoBox tone="warning" icon="email-alert-outline" text={t('auth.sendFailed', { email })} />
        </Animated.View>
      ) : (
        <AppText variant="body" center>{state === 'sending' ? t('auth.sending') : t('auth.verifyBody', { email })}</AppText>
      )}
      <Input
        value={code}
        onChangeText={(v) => {
          const next = v.replace(/\D/g, '').slice(0, 6);
          setCode(next);
          if (next.length === 6) void submit(next); // validation automatique au 6e chiffre
        }}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        autoFocus
        placeholder="••••••"
        style={{ fontFamily: fonts.extrabold, fontSize: 28, letterSpacing: 10, textAlign: 'center' }}
        onSubmitEditing={() => void submit()}
      />
      <Button label={t('auth.verify')} onPress={() => void submit()} loading={loading} disabled={code.length !== 6} />
      <Button
        variant="ghost"
        label={cooldown > 0 ? t('auth.resendIn', { s: cooldown }) : t('auth.resend')}
        disabled={cooldown > 0 || state === 'sending'}
        onPress={() => void requestCode(true)}
      />
      {state === 'sent' ? <AppText variant="caption" center>{t('auth.spamHint')}</AppText> : null}
    </Screen>
  );
}
