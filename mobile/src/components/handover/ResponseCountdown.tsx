import { useEffect } from 'react';
import { View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { Order } from '@/api/types';
import { useT } from '@/i18n';
import { colors } from '@/theme';
import { formatDate } from '@/utils/format';
import { hoursLeft } from '@/utils/handover';
import { AppText, Card } from '@/components/ui';

/** Demande en attente : temps qu'il reste au vendeur pour répondre, avec une jauge qui se vide. */
export function ResponseCountdown({ order, text }: { order: Order; text: string }) {
  const { t, lang } = useT();
  const end = order.respondBefore!;
  const total = new Date(end).getTime() - new Date(order.dates.createdAt).getTime();
  const ratio = Math.min(1, Math.max(0, (new Date(end).getTime() - Date.now()) / (total || 1)));
  const n = hoursLeft(end);
  const urgent = n <= 12;
  const tone = urgent ? colors.warning : colors.primaryDark;

  const width = useSharedValue(1);
  useEffect(() => {
    width.value = withTiming(ratio, { duration: 900 });
  }, [ratio, width]);
  const bar = useAnimatedStyle(() => ({ width: `${width.value * 100}%` }));

  return (
    <Card delay={30} style={{ gap: 8, backgroundColor: urgent ? colors.warningSoft : colors.primarySoft }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <MaterialCommunityIcons name="timer-sand" size={22} color={tone} />
        <AppText variant="title" color={tone} style={{ flex: 1 }}>{n ? t('deadline.left', { n }) : t('deadline.over')}</AppText>
      </View>
      <AppText variant="small" color={colors.ink}>{text}</AppText>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.white, overflow: 'hidden' }}>
        <Animated.View style={[{ height: 8, borderRadius: 4, backgroundColor: tone }, bar]} />
      </View>
      <AppText variant="caption">{t('deadline.before', { date: formatDate(lang, end, true) })}</AppText>
    </Card>
  );
}
