import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Auth } from '@/api/endpoints';
import type { AccountType } from '@/api/types';
import { errorMessage } from '@/api/client';
import { useAuthFinish } from '@/hooks/useAuthFinish';
import { useResidenceCountries } from '@/hooks/useCatalog';
import { useT } from '@/i18n';
import { usePrefs } from '@/store/prefs';
import { colors } from '@/theme';
import { AppText, Button, Chip, Header, Input, Screen, Segmented } from '@/components/ui';

const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;

export default function Register() {
  const { t, lang } = useT();
  const { email } = useLocalSearchParams<{ email: string }>();
  const { finish } = useAuthFinish();
  const countries = useResidenceCountries();
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('PERSONAL');
  const [countryCode, setCountryCode] = useState<string | null>(usePrefs.getState().countryCode);
  const [phone, setPhone] = useState('');
  const [terms, setTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const country = countries.data?.find((c) => c.code === countryCode);
  // chaque compte est rattaché à un pays et à un numéro de ce pays
  const phoneOk = phone.replace(/\D/g, '').length >= 8;
  const valid = displayName.trim().length >= 2 && PASSWORD_RULE.test(password) && Boolean(country) && phoneOk && terms;

  const submit = async () => {
    if (!valid) return;
    setLoading(true);
    setError(null);
    try {
      const res = await Auth.register({
        email,
        password,
        displayName: displayName.trim(),
        accountType,
        countryCode: countryCode ?? undefined,
        phone: phone.trim(),
        locale: lang,
        acceptTerms: true,
      });
      if (countryCode) usePrefs.getState().set({ countryCode });
      await finish(res);
    } catch (e) {
      setError(errorMessage(e, t('common.networkError')));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen keyboard bg={colors.white} header={<Header back title={t('auth.createTitle')} />} footer={<Button label={t('auth.register')} onPress={submit} loading={loading} disabled={!valid} />}>
      <AppText variant="body">{email}</AppText>
      <Input label={t('auth.displayName')} required value={displayName} onChangeText={setDisplayName} hint={t('auth.displayNameHint')} maxLength={40} />
      <Input label={t('auth.password')} required secureTextEntry value={password} onChangeText={setPassword} hint={t('auth.passwordRule')} error={password && !PASSWORD_RULE.test(password) ? t('auth.passwordRule') : null} autoComplete="new-password" />
      <AppText variant="smallStrong">{t('auth.accountType')}</AppText>
      <Segmented options={[{ value: 'PERSONAL', label: t('auth.personal') }, { value: 'PROFESSIONAL', label: t('auth.professional') }]} value={accountType} onChange={setAccountType} />
      <AppText variant="smallStrong">{t('auth.country')} *</AppText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {(countries.data ?? []).map((c) => <Chip key={c.code} label={`${c.flag ?? ''} ${c.name}`} selected={c.code === countryCode} onPress={() => setCountryCode(c.code)} />)}
      </ScrollView>
      <Input label={t('auth.phone')} required keyboardType="phone-pad" autoComplete="tel" value={phone} onChangeText={setPhone} placeholder={country?.dialCode ?? '+224'} hint={country ? t('country.phoneHint', { dialCode: country.dialCode }) : undefined} />
      <Pressable onPress={() => setTerms((v) => !v)} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }} accessibilityRole="checkbox" accessibilityState={{ checked: terms }}>
        <MaterialCommunityIcons name={terms ? 'checkbox-marked' : 'checkbox-blank-outline'} size={26} color={terms ? colors.success : colors.muted} />
        <AppText variant="body" style={{ flex: 1 }}>{t('auth.acceptTerms')}</AppText>
      </Pressable>
      {error ? <AppText variant="smallStrong" color={colors.dangerDark}>{error}</AppText> : null}
      <View style={{ height: 8 }} />
    </Screen>
  );
}
