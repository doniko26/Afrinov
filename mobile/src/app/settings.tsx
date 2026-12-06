import { Alert, Linking, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import { useCountries, useCurrencies } from '@/hooks/useCatalog';
import { LANGS, useT } from '@/i18n';
import { usePrefs } from '@/store/prefs';
import { AppText, Card, Header, Logo, OptionList, Screen } from '@/components/ui';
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

export default function Settings() {
  const { t } = useT();
  const prefs = usePrefs();
  const currencies = useCurrencies();
  const countries = useCountries();
  const authed = useAuth((s) => s.status === 'authed');
  const qc = useQueryClient();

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

      <Card animated={false} padded={false} style={{ paddingHorizontal: 18 }}>
        <ListRow icon="shield-check-outline" title={t('settings.privacy')} onPress={() => openLegal('privacy')} />
        <ListRow icon="file-document-outline" title={t('settings.terms')} divider={authed} onPress={() => openLegal('terms')} />
        {authed ? <ListRow icon="delete-outline" title={t('settings.deleteAccount')} danger divider={false} onPress={deleteAccount} /> : null}
      </Card>

      <Card animated={false}>
        <View style={{ alignItems: 'center', gap: 4 }}>
          <Logo size={64} />
          <AppText variant="h2">ARDOLAND</AppText>
          <AppText variant="caption">{t('settings.version', { v: Constants.expoConfig?.version ?? '1.0.0' })}</AppText>
        </View>
      </Card>
    </Screen>
  );
}
