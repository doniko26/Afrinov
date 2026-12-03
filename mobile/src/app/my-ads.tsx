import { View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useQuery } from '@tanstack/react-query';
import { Ads, Billing } from '@/api/endpoints';
import type { MyAdStatus } from '@/api/types';
import { useT } from '@/i18n';
import { colors, radius, shadow } from '@/theme';
import { formatDate, formatMoney, groupDigits } from '@/utils/format';
import { AppText, Button, EmptyState, Header, IconButton, InfoBox, Pill, Screen, Skeleton } from '@/components/ui';

const TONE: Record<MyAdStatus, { fg: string; bg: string; icon: 'clock-outline' | 'shield-search' | 'check-circle-outline' | 'close-circle-outline' }> = {
  PENDING_PAYMENT: { fg: '#A9740C', bg: colors.warningSoft, icon: 'clock-outline' },
  PENDING_REVIEW: { fg: colors.primaryDark, bg: colors.primarySoft, icon: 'shield-search' },
  ACTIVE: { fg: colors.successDark, bg: colors.successSoft, icon: 'check-circle-outline' },
  REJECTED: { fg: colors.dangerDark, bg: colors.dangerSoft, icon: 'close-circle-outline' },
};

/** Mes publicités : bannières achetées en libre-service, avec leur état et leurs résultats. */
export default function MyAds() {
  const { t, te, lang } = useT();
  const q = useQuery({ queryKey: ['my-ads'], queryFn: Ads.mine });
  const config = useQuery({ queryKey: ['billing-config'], queryFn: Billing.config, staleTime: 60_000 });
  const enabled = Boolean(config.data?.adsSelfService.enabled);
  return (
    <Screen
      header={<Header back title={t('myAds.title')} right={enabled ? <IconButton icon="plus" onPress={() => router.push('/ads/new')} /> : undefined} />}
      onRefresh={() => q.refetch()}
      refreshing={q.isRefetching}
    >
      {config.data && !enabled ? <InfoBox tone="warning" icon="information-outline" text={t('myAds.off')} /> : null}
      {q.isLoading ? <Skeleton height={200} r={radius.lg} /> : null}
      {q.data && !q.data.length ? (
        <EmptyState kind="publish" title={t('myAds.emptyTitle')} body={t('myAds.emptyBody')} action={enabled ? { label: t('myAds.create'), onPress: () => router.push('/ads/new') } : undefined} />
      ) : null}
      {(q.data ?? []).map((a, i) => {
        const tone = TONE[a.status];
        const ctr = a.impressions > 0 ? (a.clicks / a.impressions) * 100 : 0;
        return (
          <Animated.View key={a.id} entering={FadeInDown.delay(i * 60).springify().damping(18)} style={[{ backgroundColor: colors.white, borderRadius: radius.lg, overflow: 'hidden' }, shadow.card]}>
            <Image source={{ uri: a.imageUrl }} style={{ width: '100%', aspectRatio: 1400 / 520 }} contentFit="cover" />
            <View style={{ padding: 16, gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Pill label={te(`myAds.status.${a.status}`)} color={tone.fg} bg={tone.bg} icon={tone.icon} />
                <Pill label={te(`adPlacement.${a.placement}`)} />
              </View>
              <AppText variant="title" numberOfLines={2}>{a.title}</AppText>
              <AppText variant="caption">{formatDate(lang, a.startsAt)} → {formatDate(lang, a.endsAt)}{a.price?.amount ? ` · ${formatMoney({ amount: a.price.amount, currency: a.price.currency ?? 'XOF' })}` : ''}</AppText>
              {a.status === 'REJECTED' && a.rejectionReason ? <AppText variant="small" color={colors.dangerDark}>{a.rejectionReason}</AppText> : null}
              {a.status === 'PENDING_REVIEW' ? <AppText variant="small" color={colors.inkSoft}>{t('myAds.reviewHint')}</AppText> : null}
              {a.status === 'ACTIVE' ? (
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  {[
                    { icon: 'eye-outline' as const, v: groupDigits(a.impressions), l: t('myAds.impressions') },
                    { icon: 'cursor-default-click-outline' as const, v: groupDigits(a.clicks), l: t('myAds.clicks') },
                    { icon: 'percent-outline' as const, v: `${ctr.toFixed(1)}%`, l: 'CTR' },
                  ].map((x) => (
                    <View key={x.l} style={{ flex: 1, backgroundColor: colors.bg, borderRadius: radius.md, padding: 10, alignItems: 'center' }}>
                      <MaterialCommunityIcons name={x.icon} size={18} color={colors.inkSoft} />
                      <AppText variant="bodyStrong">{x.v}</AppText>
                      <AppText variant="tiny">{x.l}</AppText>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          </Animated.View>
        );
      })}
      {enabled && q.data?.length ? <Button icon="plus" label={t('myAds.create')} onPress={() => router.push('/ads/new')} /> : null}
    </Screen>
  );
}
