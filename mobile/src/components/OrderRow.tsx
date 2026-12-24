import { View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import Animated, { FadeInDown } from 'react-native-reanimated';
import type { Order, OrderStatus } from '@/api/types';
import { useT } from '@/i18n';
import { colors, radius, shadow } from '@/theme';
import { formatMoney, timeAgo } from '@/utils/format';
import { hoursLeft } from '@/utils/handover';
import { AppText, Pill, PressableScale } from '@/components/ui';

export const ORDER_TONE: Record<OrderStatus, [string, string]> = {
  PENDING: [colors.warning, colors.warningSoft],
  ACCEPTED: [colors.primaryDark, colors.primarySoft],
  IN_DELIVERY: [colors.primaryDark, colors.primarySoft],
  DELIVERED: [colors.successDark, colors.successSoft],
  COMPLETED: [colors.successDark, colors.successSoft],
  REJECTED: [colors.dangerDark, colors.dangerSoft],
  CANCELLED: [colors.dangerDark, colors.dangerSoft],
  DISPUTED: [colors.dangerDark, colors.dangerSoft],
};

export function OrderRow({ o, index }: { o: Order; index: number }) {
  const { te, lang } = useT();
  const [fg, bg] = ORDER_TONE[o.status];
  const other = o.role === 'SELLER' ? o.buyer : o.seller;
  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 10) * 40).springify()}>
      <PressableScale onPress={() => router.push(`/orders/${o.id}`)} scaleTo={0.98} style={[{ flexDirection: 'row', gap: 12, backgroundColor: colors.white, borderRadius: radius.lg, padding: 14, alignItems: 'center' }, shadow.soft]}>
        <View style={{ width: 64, height: 64, borderRadius: 14, backgroundColor: colors.blob, overflow: 'hidden' }}>
          {o.listing.thumbUrl ? <Image source={{ uri: o.listing.thumbUrl }} style={{ flex: 1 }} contentFit="cover" /> : null}
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <AppText variant="bodyStrong" numberOfLines={2}>{o.listing.title}</AppText>
          <AppText variant="caption" numberOfLines={1}>{timeAgo(lang, o.dates.createdAt)} · {other.displayName}{o.status === 'PENDING' && o.respondBefore ? ` · ⏳ ${hoursLeft(o.respondBefore)} h` : ''}</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
            <Pill label={te(`orderStatus.${o.status}`)} color={fg} bg={bg} />
            <AppText variant="price" style={{ fontSize: 15 }}>{o.total !== null ? formatMoney({ amount: o.total, currency: o.currency }) : ''}</AppText>
          </View>
        </View>
      </PressableScale>
    </Animated.View>
  );
}
