import { Alert, Linking, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import { useCountries, useCurrencies } from '@/hooks/useCatalog';
import { LANGS, useT } from '@/i18n';
import { usePrefs } from '@/store/prefs';
import { AppText, Button, Card, Chip, Header, Logo, Screen, Toggle } from '@/components/ui';
import { router } from 'expo-router';
import { useLockedCountry } from '@/hooks/useCountryLock';
import { PushSettingRow } from '@/components/PushBanner';
import { useAuth } from '@/store/auth';
import { MeApi } from '@/api/endpoints';
import { ListRow } from '@/components/ui';
import { unregisterPush } from '@/notifications/push';
import { signOutGoogle } from '@/auth/google';
import { disconnectRealtime } from '@/realtime/socket';
import { toast } from '@/store/toast';

const WEB = (process.env.EXPO_PUBLIC_LEGAL_URL ?? 'https://afrinov-phi.vercel.app').replace(/\/$/, '');

/**
 * Pages légales dans le navigateur intégré : « Retour » revient à l'application.
 * Un lien externe (Linking) pourrait être capturé par la PWA « Admin » installée sur le téléphone,
 * qui partage le même domaine.
 */
function openLegal(path: 'privacy' | 'terms') {
  const url = `${WEB}/${path}`;
  void WebBrowser.openBrowserAsync(url, { createTask: false, showTitle: true }).catch(() => Linking.openURL(url));
}

const wrap = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } as const;

export default function Settings() {
  const { t } = useT();
  const prefs = usePrefs();
  const currencies = useCurrencies();
  const countries = useCountries();
  const authed = useAuth((s) => s.status === 'authed');
  const qc = useQueryClient();
  const lock = useLockedCountry();

  const deleteAccount = () =>
    Alert.alert(t('settings.deleteTitle'), t('settings.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('settings.deleteConfirm'),
        style: 'destructive',
        onPress: async () => {
          try {
            await MeApi.deleteAccount();
          } catch {
            toast.error(t('settings.deleteFailed'));
            return;
          }
          await unregisterPush().catch(() => undefined);
          await signOutGoogle();
          disconnectRealtime();
          await useAuth.getState().signOut();
          qc.clear();
        },
      },
    ]);
  return (
    <Screen header={<Header back title={t('settings.title')} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="title">{t('settings.dataSaver')}</AppText>
          <AppText variant="small">{t('settings.dataSaverHint')}</AppText>
        </View>
        <Toggle value={prefs.dataSaver} onChange={(v) => prefs.set({ dataSaver: v })} />
      </View>

      <AppText variant="title">{t('settings.language')}</AppText>
      <AppText variant="small">{t('settings.languageHint')}</AppText>
      <View style={wrap}>
        {LANGS.map((l) => (
          <Chip key={l.code} label={`${l.flag} ${l.label}`} selected={prefs.lang === l.code} onPress={() => prefs.set({ lang: l.code })} />
        ))}
      </View>

      <AppText variant="title">{t('settings.currency')}</AppText>
      <View style={wrap}>
        {(currencies.data ?? []).map((c) => (
          <Chip key={c.code} label={c.symbol && c.symbol !== c.code ? `${c.code} · ${c.symbol}` : c.code} selected={prefs.currency === c.code} onPress={() => prefs.set({ currency: c.code })} />
        ))}
      </View>
      {/* le nom complet de la devise choisie reste lisible */}
      <AppText variant="caption">{currencies.data?.find((c) => c.code === prefs.currency)?.name ?? ''}</AppText>

      <AppText variant="title">{t('settings.country')}</AppText>
      <View style={wrap}>
        {(countries.data ?? []).filter((c) => !lock || c.code === lock).map((c) => (
          <Chip key={c.code} label={`${c.flag ?? ''} ${c.name}`} selected={prefs.countryCode === c.code} onPress={lock ? undefined : () => prefs.set({ countryCode: c.code })} />
        ))}
      </View>
      {lock ? <AppText variant="caption">{t('country.locked')}</AppText> : null}
      {authed ? <Button variant="soft" small full={false} icon="airplane" label={t('country.moved')} onPress={() => router.push({ pathname: '/country', params: { mode: 'change' } })} /> : null}

      {authed ? (
        <Card animated={false} style={{ paddingVertical: 0 }}>
          <PushSettingRow />
        </Card>
      ) : null}

      <Card animated={false} padded={false} style={{ paddingHorizontal: 18 }}>
        <ListRow icon="shield-check-outline" title={t('settings.privacy')} onPress={() => openLegal('privacy')} />
        <ListRow icon="file-document-outline" title={t('settings.terms')} divider={authed} onPress={() => openLegal('terms')} />
        {authed ? <ListRow icon="delete-outline" title={t('settings.deleteAccount')} danger divider={false} onPress={deleteAccount} /> : null}
      </Card>

      <Card animated={false}>
        <View style={{ alignItems: 'center', gap: 4 }}>
          <Logo size={64} />
          <AppText variant="h2">Occa’Z Market</AppText>
          <AppText variant="caption">{t('settings.version', { v: Constants.expoConfig?.version ?? '1.0.0' })}</AppText>
        </View>
      </Card>
    </Screen>
  );
}
