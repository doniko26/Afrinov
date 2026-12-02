import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Auth, MeApi } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { colors, fonts } from '@/theme';
import { AppText, Button, Header, Input, Screen } from '@/components/ui';
import { Illustration } from '@/components/illustrations/Illustration';

export default function VerifyEmail() {
  const { t } = useT();
  const { email, redirect } = useLocalSearchParams<{ email: string; redirect?: string }>();
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(60);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const close = () => {
    if (router.canDismiss()) router.dismissAll();
    else router.replace('/');
    if (redirect) setTimeout(() => router.push(redirect), 50);
  };

  const submit = async () => {
    if (code.length !== 6) return;
    setLoading(true);
    try {
      await Auth.verifyEmail(code);
      useAuth.getState().setUser(await MeApi.get());
      toast.success(t('common.saved'));
      close();
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen keyboard bg={colors.white} header={<Header title={t('auth.verifyTitle')} right={<AppText variant="bodyStrong" color={colors.primaryDark} onPress={close}>{t('auth.later')}</AppText>} />}>
      <Illustration kind="messages" size={220} />
      <AppText variant="body" center>{t('auth.verifyBody', { email })}</AppText>
      <Input
        value={code}
        onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        autoFocus
        placeholder="••••••"
        style={{ fontFamily: fonts.extrabold, fontSize: 28, letterSpacing: 10, textAlign: 'center' }}
        onSubmitEditing={submit}
      />
      <Button label={t('auth.verify')} onPress={submit} loading={loading} disabled={code.length !== 6} />
      <Button
        variant="ghost"
        label={cooldown > 0 ? t('auth.resendIn', { s: cooldown }) : t('auth.resend')}
        disabled={cooldown > 0}
        onPress={async () => {
          try {
            await Auth.resendEmail();
            setCooldown(60);
            toast.success(t('common.sendSuccess'));
          } catch (e) {
            toast.error(errorMessage(e, t('common.unknownError')));
          }
        }}
      />
    </Screen>
  );
}
