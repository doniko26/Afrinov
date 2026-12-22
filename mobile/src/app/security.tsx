import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { PhoneAuth } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { colors } from '@/theme';
import { isWeakPin } from '@/utils/pin';
import { AppText, Button, Card, CodeInput, Header, Input, ListRow, PIN_LENGTH, PinPad, Screen } from '@/components/ui';
import { Illustration } from '@/components/illustrations/Illustration';

type View_ = 'home' | 'pin' | 'email';
type PinStep = 'current' | 'new' | 'confirm';

/** Connexion et sécurité : code secret à 6 chiffres (connexion par numéro) et adresse e-mail facultative. */
export default function Security() {
  const { t } = useT();
  const user = useAuth((s) => s.user);
  const [view, setView] = useState<View_>('home');

  useEffect(() => {
    if (!user) router.replace('/');
  }, [user]);
  if (!user) return null;

  const done = () => setView('home');
  return (
    <Screen bg={colors.bg} header={<Header back onBack={view === 'home' ? undefined : done} title={t('pinAuth.secTitle')} />} contentStyle={{ gap: 14 }}>
      {view === 'home' ? <Home onPin={() => setView('pin')} onEmail={() => setView('email')} /> : null}
      {view === 'pin' ? <PinFlow onDone={done} /> : null}
      {view === 'email' ? <EmailFlow onDone={done} /> : null}
    </Screen>
  );
}

function Home({ onPin, onEmail }: { onPin: () => void; onEmail: () => void }) {
  const { t } = useT();
  const user = useAuth((s) => s.user)!;
  const hasEmail = Boolean(user.email);

  const pin = () => {
    if (!user.phone || !user.phoneVerified) {
      toast.error(t('pinAuth.verifyPhoneFirst'));
      router.push('/verify-phone');
      return;
    }
    onPin();
  };

  return (
    <Animated.View entering={FadeInDown.springify()} style={{ gap: 14 }}>
      <Card padded={false} style={{ paddingHorizontal: 18 }}>
        <ListRow
          icon={user.phoneVerified ? 'phone-check' : 'phone-alert-outline'}
          iconBg={user.phoneVerified ? colors.successSoft : colors.warningSoft}
          iconColor={user.phoneVerified ? colors.successDark : colors.warning}
          title={t('pinAuth.secPhone')}
          subtitle={user.phone ?? '—'}
          onPress={() => router.push('/verify-phone')}
        />
        <ListRow
          icon="lock-outline"
          iconBg={user.hasPin ? colors.successSoft : colors.warningSoft}
          iconColor={user.hasPin ? colors.successDark : colors.warning}
          title={t('pinAuth.secPin')}
          subtitle={user.hasPin ? t('pinAuth.pinSet') : t('pinAuth.pinNone')}
          onPress={pin}
        />
        <ListRow
          icon="email-outline"
          title={t('pinAuth.secEmail')}
          subtitle={hasEmail ? user.email ?? '' : t('pinAuth.emailNone')}
          chevron={!hasEmail}
          divider={false}
          onPress={hasEmail ? undefined : onEmail}
        />
      </Card>
      <Button variant="soft" icon="lock-outline" label={user.hasPin ? t('pinAuth.changePin') : t('pinAuth.setPin')} onPress={pin} />
      <AppText variant="small" center>{t('pinAuth.pinWhy')}</AppText>
      {!hasEmail ? <Button variant="ghost" icon="email-plus-outline" label={t('pinAuth.emailAdd')} onPress={onEmail} /> : null}
      {!hasEmail ? <AppText variant="caption" center>{t('pinAuth.emailHint')}</AppText> : null}
    </Animated.View>
  );
}

/** Code actuel (s'il existe) → nouveau code → confirmation. */
function PinFlow({ onDone }: { onDone: () => void }) {
  const { t } = useT();
  const user = useAuth((s) => s.user)!;
  const [step, setStep] = useState<PinStep>(user.hasPin ? 'current' : 'new');
  const [current, setCurrent] = useState('');
  const [first, setFirst] = useState('');
  const [pin, setPin] = useState('');
  const [shake, setShake] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);

  const fail = (message: string) => {
    setShake((n) => n + 1);
    setError(message);
  };

  const save = async (secret: string) => {
    if (submitting.current) return;
    submitting.current = true;
    setLoading(true);
    try {
      const res = await PhoneAuth.setPin(secret, current || undefined);
      useAuth.getState().setUser(res.user);
      toast.success(t('pinAuth.pinSaved'));
      onDone();
    } catch (e) {
      // ancien code faux : on recommence depuis le début
      setPin('');
      setFirst('');
      setCurrent('');
      setStep(user.hasPin ? 'current' : 'new');
      fail(errorMessage(e, t('common.networkError')));
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  const onChange = (next: string) => {
    setError(null);
    setPin(next);
    if (next.length !== PIN_LENGTH) return;
    if (step === 'current') {
      setTimeout(() => {
        setCurrent(next);
        setPin('');
        setStep('new');
      }, 220);
    } else if (step === 'new') {
      if (isWeakPin(next)) {
        setTimeout(() => {
          setPin('');
          fail(t('pinAuth.weak'));
        }, 200);
        return;
      }
      setTimeout(() => {
        setFirst(next);
        setPin('');
        setStep('confirm');
      }, 220);
    } else if (next === first) {
      void save(next);
    } else {
      setTimeout(() => {
        setPin('');
        setFirst('');
        setStep('new');
        fail(t('pinAuth.mismatch'));
      }, 220);
    }
  };

  const title = step === 'current' ? t('pinAuth.currentPin') : step === 'new' ? t('pinAuth.newPin') : t('pinAuth.confirmTitle');
  return (
    <Animated.View entering={FadeInDown.springify()} style={{ alignItems: 'center', gap: 14 }}>
      <Illustration kind="lock" size={120} />
      <AppText variant="h1" center style={{ fontSize: 22, lineHeight: 28 }}>{title}</AppText>
      {step === 'new' ? <AppText variant="body" center>{t('pinAuth.chooseBody')}</AppText> : null}
      <PinPad value={pin} shake={shake} disabled={loading} onChange={onChange} />
      <View style={{ minHeight: 40, alignSelf: 'stretch' }}>
        {error ? <AppText variant="smallStrong" center color={colors.dangerDark}>{error}</AppText> : <AppText variant="caption" center>{t('pinAuth.keepSafe')}</AppText>}
      </View>
    </Animated.View>
  );
}

/** Ajout facultatif d'une adresse : un code à 6 chiffres est envoyé pour la confirmer. */
function EmailFlow({ onDone }: { onDone: () => void }) {
  const { t } = useT();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const submitting = useRef(false);
  const address = email.trim().toLowerCase();
  const valid = /^\S+@\S+\.\S+$/.test(address);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const send = async () => {
    if (!valid || loading) return;
    setLoading(true);
    try {
      const res = await PhoneAuth.addEmail(address);
      setSent(true);
      setCooldown(res.resendSeconds > 0 ? res.resendSeconds : 60);
      toast.success(t('pinAuth.emailSentTo', { email: address }));
    } catch (e) {
      toast.error(errorMessage(e, t('common.networkError')));
    } finally {
      setLoading(false);
    }
  };

  const confirm = async (value: string) => {
    setCode(value);
    if (value.length !== 6 || submitting.current) return;
    submitting.current = true;
    setLoading(true);
    try {
      const res = await PhoneAuth.confirmEmail(address, value);
      useAuth.getState().setUser(res.user);
      toast.success(t('pinAuth.emailAdded'));
      onDone();
    } catch (e) {
      setCode('');
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  return (
    <Animated.View entering={FadeInDown.springify()} style={{ gap: 14 }}>
      <Illustration kind="messages" size={150} />
      <AppText variant="body" center>{t('pinAuth.emailHint')}</AppText>
      <Input label={t('auth.email')} keyboardType="email-address" autoCapitalize="none" autoComplete="email" value={email} onChangeText={setEmail} editable={!sent} onSubmitEditing={send} />
      {!sent ? (
        <Button label={t('pinAuth.emailSend')} onPress={send} loading={loading} disabled={!valid} />
      ) : (
        <>
          <AppText variant="small" center>{t('auth.verifyBody', { email: address })}</AppText>
          <CodeInput autoFocus value={code} onChange={(next) => void confirm(next)} />
          <Button label={t('pinAuth.emailConfirm')} onPress={() => void confirm(code)} loading={loading} disabled={code.length !== 6} />
          <Button variant="ghost" label={cooldown > 0 ? t('auth.resendIn', { s: cooldown }) : t('auth.resend')} disabled={cooldown > 0 || loading} onPress={send} />
          <AppText variant="caption" center>{t('auth.spamHint')}</AppText>
        </>
      )}
    </Animated.View>
  );
}
