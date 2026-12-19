import { useEffect, useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Auth } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import { useAuthFinish } from '@/hooks/useAuthFinish';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { colors } from '@/theme';
import { AppText, Button, CodeInput, Header, Screen } from '@/components/ui';
import { Illustration } from '@/components/illustrations/Illustration';

const COOLDOWN = 60;

/**
 * Connexion par code reçu par e-mail : l'adresse vient de l'écran précédent, le code est saisi ici.
 * Le 6e chiffre valide tout seul. Adresse nouvelle = compte créé (pays et numéro demandés ensuite, comme avec Google).
 */
export default function LoginCode() {
  const { t, lang } = useT();
  const { email, wait } = useLocalSearchParams<{ email: string; redirect?: string; wait?: string }>();
  const { finish } = useAuthFinish();
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useState(Number(wait) > 0 ? Number(wait) : COOLDOWN);
  const submitting = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const submit = async (value = code) => {
    if (value.length !== 6 || submitting.current) return;
    submitting.current = true;
    setLoading(true);
    try {
      await finish(await Auth.loginCodeVerify(email, value, lang));
    } catch (e) {
      setCode('');
      toast.error(errorMessage(e, t('common.networkError')));
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  const resend = async () => {
    if (sending || cooldown > 0) return;
    setSending(true);
    try {
      const res = await Auth.loginCodeRequest(email, lang);
      setCooldown(res.resendSeconds > 0 ? res.resendSeconds : COOLDOWN);
      toast.success(t('auth.codeSent'));
    } catch (e) {
      toast.error(errorMessage(e, t('common.networkError')));
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen keyboard bg={colors.white} header={<Header back title={t('auth.codeTitle')} />}>
      <Illustration kind="messages" size={200} />
      <AppText variant="body" center>{t('auth.codeBody', { email })}</AppText>
      <CodeInput
        autoFocus
        value={code}
        onChange={(next) => {
          setCode(next);
          if (next.length === 6) void submit(next); // validation automatique au 6e chiffre
        }}
      />
      <Button label={t('auth.login')} onPress={() => void submit()} loading={loading} disabled={code.length !== 6} />
      <Button variant="ghost" label={cooldown > 0 ? t('auth.resendIn', { s: cooldown }) : t('auth.resend')} disabled={cooldown > 0 || sending} loading={sending} onPress={() => void resend()} />
      <AppText variant="caption" center>{t('auth.spamHint')}</AppText>
    </Screen>
  );
}
