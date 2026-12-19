import { useState } from 'react';
import { toast } from '@/store/toast';
import { router, useLocalSearchParams } from 'expo-router';
import { Auth } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import { useAuthFinish } from '@/hooks/useAuthFinish';
import { useT } from '@/i18n';
import { colors } from '@/theme';
import { AppText, Button, Header, Input, Screen } from '@/components/ui';
import { Illustration } from '@/components/illustrations/Illustration';

export default function Login() {
  const { t, lang } = useT();
  const { email } = useLocalSearchParams<{ email: string }>();
  const { finish, redirect } = useAuthFinish();
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [codeLoading, setCodeLoading] = useState(false);

  const submit = async () => {
    if (!password) return;
    setLoading(true);
    setError(null);
    try {
      await finish(await Auth.login(email, password));
    } catch (e) {
      setError(errorMessage(e, t('common.networkError')));
    } finally {
      setLoading(false);
    }
  };

  /** Mot de passe oublié ou pas sous la main : un code reçu par e-mail ouvre la session sans mot de passe. */
  const sendCode = async () => {
    if (codeLoading) return;
    setCodeLoading(true);
    try {
      const res = await Auth.loginCodeRequest(email, lang);
      router.push({ pathname: '/auth/code', params: { email, redirect: redirect ?? '', wait: String(res.resendSeconds) } });
    } catch (e) {
      toast.error(errorMessage(e, t('common.networkError')));
    } finally {
      setCodeLoading(false);
    }
  };

  return (
    <Screen keyboard bg={colors.white} header={<Header back title={t('auth.login')} />}>
      <Illustration kind="lock" size={220} />
      <AppText variant="h1" center>{t('auth.welcomeBack')}</AppText>
      <AppText variant="body" center>{email}</AppText>
      <Input label={t('auth.password')} secureTextEntry value={password} onChangeText={setPassword} autoFocus autoComplete="password" onSubmitEditing={submit} error={error} />
      <Button label={t('auth.login')} onPress={submit} loading={loading} disabled={!password} />
      <Button variant="soft" icon="email-fast-outline" label={t('auth.loginWithCode')} onPress={sendCode} loading={codeLoading} />
      <AppText variant="bodyStrong" color={colors.primaryDark} center onPress={() => router.push({ pathname: '/auth/forgot', params: { email, redirect: redirect ?? '' } })}>
        {t('auth.forgot')}
      </AppText>
    </Screen>
  );
}
