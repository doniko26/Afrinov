import { useCallback, useState } from 'react';
import { Linking, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';
import { useT } from '@/i18n';
import { pushPermission, registerForPush, type PushPermission } from '@/notifications/push';
import { colors, radius, shadow } from '@/theme';
import { AppText } from './ui/AppText';
import { Button } from './ui/Button';
import { ListRow } from './ui/ListRow';

function usePushPermission() {
  const [perm, setPerm] = useState<PushPermission>('unsupported');
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void pushPermission().then((p) => alive && setPerm(p));
      return () => {
        alive = false;
      };
    }, []),
  );
  const enable = async () => {
    // refusé définitivement : seul l'écran Réglages du téléphone permet de réactiver
    if (perm === 'denied') {
      const again = await registerForPush(true);
      if (again !== 'granted') await Linking.openSettings().catch(() => undefined);
      setPerm(await pushPermission());
      return;
    }
    setPerm(await registerForPush(true));
  };
  return { perm, enable };
}

/** Carte d'incitation affichée tant que les notifications push ne sont pas autorisées. */
export function PushBanner() {
  const { t } = useT();
  const { perm, enable } = usePushPermission();
  if (perm === 'granted' || perm === 'unsupported') return null;
  return (
    <Animated.View entering={FadeInDown.springify()} exiting={FadeOut} style={[{ backgroundColor: colors.primarySoft, borderRadius: radius.lg, padding: 16, gap: 12 }, shadow.soft]}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
          <MaterialCommunityIcons name="bell-ring-outline" size={26} color={colors.primary} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="bodyStrong">{t('notifications.pushOffTitle')}</AppText>
          <AppText variant="small" color={colors.ink}>{t('notifications.pushOffBody')}</AppText>
        </View>
      </View>
      <Button variant="indigo" small icon="bell-outline" label={t('notifications.enable')} onPress={enable} />
    </Animated.View>
  );
}

/** Ligne de réglage (écran Préférences) : état des push sur cet appareil. */
export function PushSettingRow() {
  const { t } = useT();
  const { perm, enable } = usePushPermission();
  if (perm === 'unsupported') return null;
  const on = perm === 'granted';
  return (
    <ListRow
      icon={on ? 'bell-check-outline' : 'bell-off-outline'}
      title={t('notifications.push')}
      subtitle={on ? t('notifications.pushOn') : t('notifications.pushOff')}
      onPress={on ? () => void Linking.openSettings().catch(() => undefined) : enable}
      divider={false}
    />
  );
}
