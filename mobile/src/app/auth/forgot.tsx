import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Auth } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { colors } from '@/theme';
import { AppText, Button, Header, Input, Screen } from '@/components/ui';
import { Illustration } from '@/components/illustrations/Illustration';

const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;

export default function Forgot() {
  const { t } = useT();
  const params = useLocalSearchParams<{ email?: string; redirect?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const send = async () => {
    setLoading(true);
    try {
      await Auth.forgot(email.trim());
      setSent(true);
      setCooldown(60);
    } catch (e) {
      toast.error(errorMessage(e, t('common.networkError')));
    } finally {
      setLoading(false);
    }
  };

  const reset = async () => {
    setLoading(true);
    try {
      await Auth.reset(email.trim(), code, password);
      toast.success(t('auth.resetDone'));
      router.replace({ pathname: '/auth/login', params: { email: email.trim().toLowerCase(), redirect: params.redirect ?? '' } });
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen keyboard bg={colors.white} header={<Header back title={t('auth.forgotTitle')} />}>
      <Illustration kind="lock" size={220} />
      <AppText variant="body" center>{t('auth.forgotBody')}</AppText>
      <Input label={t('auth.email')} keyboardType="email-address" autoCapitalize="none" value={email} onChangeText={setEmail} editable={!sent} />
      {!sent ? (
        <Button label={t('auth.sendCode')} onPress={send} loading={loading} disabled={!/^\S+@\S+\.\S+$/.test(email)} />
      ) : (
        <>
          <Input label={t('auth.code')} keyboardType="number-pad" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} />
          <Input label={t('auth.newPassword')} secureTextEntry value={password} onChangeText={setPassword} hint={t('auth.passwordRule')} />
          <Button label={t('auth.reset')} onPress={reset} loading={loading} disabled={code.length !== 6 || !PASSWORD_RULE.test(password)} />
          <Button variant="ghost" label={cooldown > 0 ? t('auth.resendIn', { s: cooldown }) : t('auth.resend')} disabled={cooldown > 0 || loading} onPress={send} />
          <AppText variant="caption" center>{t('auth.spamHint')}</AppText>
        </>
      )}
    </Screen>
  );
}
