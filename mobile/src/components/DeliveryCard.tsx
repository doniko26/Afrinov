import { View } from 'react-native';
import { router } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import type { Delivery } from '@/api/types';
import { useT } from '@/i18n';
import { colors, radius, shadow } from '@/theme';
import { formatMoney, timeAgo } from '@/utils/format';
import { AppText, Pill, PressableScale } from '@/components/ui';

export function DeliveryCard({ d, index, action }: { d: Delivery; index: number; action?: React.ReactNode }) {
  const { t, te, lang } = useT();
  const fee = d.fee.agreed ?? d.fee.proposed;
  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 10) * 50).springify()}>
      <PressableScale onPress={() => router.push(`/delivery/${d.id}`)} scaleTo={0.98} style={[{ backgroundColor: colors.white, borderRadius: radius.lg, padding: 16, gap: 10 }, shadow.soft]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Pill label={te(`deliveryStatus.${d.status}`)} />
          <AppText variant="caption">{d.reference} · {timeAgo(lang, d.dates.createdAt)}</AppText>
        </View>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ alignItems: 'center', paddingTop: 4 }}>
            <MaterialCommunityIcons name="circle-slice-8" size={16} color={colors.primary} />
            <View style={{ width: 2, flex: 1, backgroundColor: colors.segment, marginVertical: 2 }} />
            <MaterialCommunityIcons name="map-marker" size={18} color={colors.coral} />
          </View>
          <View style={{ flex: 1, gap: 10 }}>
            <View>
              <AppText variant="caption">{t('common.from')}</AppText>
              <AppText variant="bodyStrong">{d.pickup.city.name}{d.pickup.address && d.pickup.address !== '-' ? ` · ${d.pickup.address}` : ''}</AppText>
            </View>
            <View>
              <AppText variant="caption">{t('common.to')}</AppText>
              <AppText variant="bodyStrong">{d.dropoff.city.name}{d.dropoff.address ? ` · ${d.dropoff.address}` : ''}</AppText>
            </View>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <AppText variant="small" numberOfLines={1} style={{ flex: 1 }}>📦 {d.package.description}</AppText>
          {fee !== null ? <AppText variant="price" color={colors.successDark}>{formatMoney({ amount: fee, currency: d.fee.currency })}</AppText> : null}
        </View>
        {action}
      </PressableScale>
    </Animated.View>
  );
}
