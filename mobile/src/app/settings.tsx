import { View } from 'react-native';
import Constants from 'expo-constants';
import { useCountries, useCurrencies } from '@/hooks/useCatalog';
import { LANGS, useT } from '@/i18n';
import { usePrefs } from '@/store/prefs';
import { AppText, Card, Header, Logo, OptionList, Screen } from '@/components/ui';
import { PushSettingRow } from '@/components/PushBanner';
import { useAuth } from '@/store/auth';

export default function Settings() {
  const { t } = useT();
  const prefs = usePrefs();
  const currencies = useCurrencies();
  const countries = useCountries();
  const authed = useAuth((s) => s.status === 'authed');
  return (
    <Screen header={<Header back title={t('settings.title')} />}>
      <AppText variant="title">{t('settings.language')}</AppText>
      <AppText variant="small">{t('settings.languageHint')}</AppText>
      <OptionList options={LANGS.map((l) => ({ value: l.code, label: `${l.flag}  ${l.label}` }))} value={prefs.lang} onSelect={(v) => prefs.set({ lang: v })} />

      <AppText variant="title">{t('settings.currency')}</AppText>
      <OptionList
        options={(currencies.data ?? []).map((c) => ({ value: c.code, label: `${c.code} · ${c.name}`, hint: c.symbol }))}
        value={prefs.currency}
        onSelect={(v) => prefs.set({ currency: v })}
      />

      <AppText variant="title">{t('settings.country')}</AppText>
      <OptionList options={(countries.data ?? []).map((c) => ({ value: c.code, label: `${c.flag ?? ''}  ${c.name}` }))} value={prefs.countryCode} onSelect={(v) => prefs.set({ countryCode: v })} />

      {authed ? (
        <Card animated={false} style={{ paddingVertical: 0 }}>
          <PushSettingRow />
        </Card>
      ) : null}

      <Card animated={false}>
        <View style={{ alignItems: 'center', gap: 4 }}>
          <Logo size={64} />
          <AppText variant="h2">AFRINOV</AppText>
          <AppText variant="caption">{t('settings.version', { v: Constants.expoConfig?.version ?? '1.0.0' })}</AppText>
        </View>
      </Card>
    </Screen>
  );
}
