import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { PhoneAuth } from '@/api/endpoints';
import type { AccountType } from '@/api/types';
import { ApiError, errorMessage } from '@/api/client';
import { useAuthFinish } from '@/hooks/useAuthFinish';
import { useT } from '@/i18n';
import { usePrefs } from '@/store/prefs';
import { toast } from '@/store/toast';
import { colors } from '@/theme';
import { isWeakPin } from '@/utils/pin';
import { AppText, Button, Header, Input, PIN_LENGTH, PinPad, Screen, Segmented } from '@/components/ui';
import { Illustration } from '@/components/illustrations/Illustration';

type Step = 'name' | 'pin' | 'confirm';

/**
 * Le numéro est prouvé : on crée le compte (pseudo + code secret) ou on enregistre le nouveau code secret.
 * Le code se saisit deux fois ; les codes trop faciles (000000, 123456…) sont refusés tout de suite.
 */
export default function PinCreate() {
  const { t, lang } = useT();
  const params = useLocalSearchParams<{ challengeId: string; purpose: 'SIGNUP' | 'RESET'; phone: string; countryCode: string; redirect?: string }>();
  const signup = params.purpose !== 'RESET';
  const { finish } = useAuthFinish();
  const [step, setStep] = useState<Step>(signup ? 'name' : 'pin');
  const [displayName, setDisplayName] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('PERSONAL');
  const [terms, setTerms] = useState(false);
  const [first, setFirst] = useState('');
  const [pin, setPin] = useState('');
  const [shake, setShake] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);
  const nameOk = displayName.trim().length >= 2 && terms;

  const fail = (message: string) => {
    setShake((n) => n + 1);
    setError(message);
  };

  const back = () => {
    setError(null);
    setPin('');
    if (step === 'confirm') setStep('pin');
    else if (step === 'pin' && signup) setStep('name');
    else router.back();
  };

  const submit = async (secret: string) => {
    if (submitting.current) return;
    submitting.current = true;
    setLoading(true);
    try {
      if (signup) {
        const res = await PhoneAuth.register({ challengeId: params.challengeId, pin: secret, displayName: displayName.trim(), accountType, locale: lang });
        usePrefs.getState().set({ countryCode: params.countryCode });
        toast.success(t('pinAuth.welcome'));
        await finish(res);
      } else {
        const res = await PhoneAuth.reset(params.challengeId, secret);
        toast.success(t('pinAuth.resetDone'));
        await finish(res);
      }
    } catch (e) {
      setPin('');
      setFirst('');
      // preuve expirée ou déjà utilisée : il faut recommencer depuis le numéro
      if (e instanceof ApiError && e.code === 'errors.auth.challengeInvalid') {
        toast.error(errorMessage(e, t('common.unknownError')));
        router.replace('/auth');
      } else {
        setStep('pin');
        fail(errorMessage(e, t('common.networkError')));
      }
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  const onPin = (next: string) => {
    setError(null);
    setPin(next);
    if (next.length !== PIN_LENGTH) return;
    if (step === 'pin') {
      if (isWeakPin(next)) {
        setTimeout(() => {
          setPin('');
          fail(t('pinAuth.weak'));
        }, 200);
        return;
      }
      // laisse voir la 6e pastille se remplir avant de passer à la confirmation
      setTimeout(() => {
        setFirst(next);
        setPin('');
        setStep('confirm');
      }, 220);
    } else if (next === first) {
      void submit(next);
    } else {
      setTimeout(() => {
        setPin('');
        setFirst('');
        setStep('pin');
        fail(t('pinAuth.mismatch'));
      }, 220);
    }
  };

  const title = step === 'name' ? t('pinAuth.nameTitle') : step === 'pin' ? t('pinAuth.chooseTitle') : t('pinAuth.confirmTitle');
  const body = step === 'name' ? t('pinAuth.nameBody') : step === 'pin' ? t('pinAuth.chooseBody') : t('pinAuth.confirmBody');

  return (
    <Screen
      keyboard
      bg={colors.white}
      header={<Header back onBack={back} title={signup ? t('pinAuth.createTitle') : t('pinAuth.resetTitle')} />}
      footer={step === 'name' ? <Button label={t('common.continue')} onPress={() => setStep('pin')} disabled={!nameOk} /> : null}
      contentStyle={{ alignItems: 'center', gap: 14 }}
    >
      {step !== 'name' ? <Illustration kind="lock" size={130} /> : null}
      <Animated.View key={step} entering={FadeInDown.springify()} style={{ gap: 4, alignSelf: 'stretch' }}>
        <AppText variant="h1" center style={{ fontSize: 22, lineHeight: 28 }}>{title}</AppText>
        <AppText variant="body" center>{body}</AppText>
      </Animated.View>

      {step === 'name' ? (
        <View style={{ alignSelf: 'stretch', gap: 12 }}>
          <Input label={t('auth.displayName')} required value={displayName} onChangeText={setDisplayName} hint={t('auth.displayNameHint')} maxLength={40} autoFocus />
          <AppText variant="smallStrong">{t('auth.accountType')}</AppText>
          <Segmented options={[{ value: 'PERSONAL', label: t('auth.personal') }, { value: 'PROFESSIONAL', label: t('auth.professional') }]} value={accountType} onChange={setAccountType} />
          <Pressable onPress={() => setTerms((v) => !v)} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }} accessibilityRole="checkbox" accessibilityState={{ checked: terms }}>
            <MaterialCommunityIcons name={terms ? 'checkbox-marked' : 'checkbox-blank-outline'} size={26} color={terms ? colors.success : colors.muted} />
            <AppText variant="body" style={{ flex: 1 }}>{t('auth.acceptTerms')}</AppText>
          </Pressable>
        </View>
      ) : (
        <>
          <PinPad value={pin} shake={shake} disabled={loading} onChange={onPin} />
          <View style={{ minHeight: 40, alignSelf: 'stretch', gap: 4 }}>
            {error ? <AppText variant="smallStrong" center color={colors.dangerDark}>{error}</AppText> : <AppText variant="caption" center>{t('pinAuth.keepSafe')}</AppText>}
          </View>
        </>
      )}
    </Screen>
  );
}
