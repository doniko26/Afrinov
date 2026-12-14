import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useQuery } from '@tanstack/react-query';
import { Stats } from '@/api/endpoints';
import type { SellerStats } from '@/api/types';
import { useT } from '@/i18n';
import { colors, radius, shadow } from '@/theme';
import { formatDate, groupDigits } from '@/utils/format';
import { AppText, Button, Card, EmptyState, Header, InfoBox, ListRow, PressableScale, Screen, Segmented, Skeleton } from '@/components/ui';

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

function Trend({ value, light }: { value: number | null; light?: boolean }) {
  if (value === null) return null;
  const up = value >= 0;
  const fg = light ? colors.white : up ? colors.successDark : colors.dangerDark;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: light ? 'rgba(255,255,255,0.22)' : up ? colors.successSoft : colors.dangerSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, alignSelf: light ? 'center' : 'flex-start' }}>
      <MaterialCommunityIcons name={up ? 'trending-up' : 'trending-down'} size={14} color={fg} />
      <AppText variant="tiny" color={fg}>{up ? '+' : ''}{value}%</AppText>
    </View>
  );
}

function Bars({ series }: { series: SellerStats['series'] }) {
  const max = Math.max(1, ...series.map((d) => d.views));
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: series.length > 14 ? 2 : 5, height: 120 }}>
        {series.map((d, i) => (
          <Animated.View key={d.day} entering={FadeInUp.delay(i * 18).springify().damping(16)} style={{ flex: 1, height: `${Math.max(4, (d.views / max) * 100)}%`, borderRadius: 6, backgroundColor: d.views > 0 ? colors.primary : colors.segment }} />
        ))}
      </View>
    </View>
  );
}

export default function StatsScreen() {
  const { t, lang } = useT();
  const [days, setDays] = useState<'7' | '30'>('7');
  const q = useQuery({ queryKey: ['seller-stats', days], queryFn: () => Stats.mine(Number(days)) });
  const s = q.data;
  const n = (v: number) => groupDigits(v);

  const tiles: { icon: IconName; label: string; value: string; trend: number | null; color: string; bg: string }[] = s
    ? [
        { icon: 'message-text-outline', label: t('stats.contacts'), value: n(s.totals.contacts), trend: s.trend.contacts, color: colors.successDark, bg: colors.successSoft },
        { icon: 'heart-outline', label: t('stats.favorites'), value: n(s.totals.favorites), trend: s.trend.favorites, color: colors.dangerDark, bg: colors.dangerSoft },
        { icon: 'phone-outline', label: t('stats.phoneReveals'), value: n(s.totals.phoneReveals), trend: null, color: colors.primaryDark, bg: colors.primarySoft },
        { icon: 'percent-outline', label: t('stats.conversion'), value: `${s.conversionPct}%`, trend: null, color: '#A9740C', bg: colors.warningSoft },
      ]
    : [];

  return (
    <Screen header={<Header back title={t('stats.title')} />} onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <Segmented value={days} onChange={setDays} options={[{ value: '7', label: t('stats.days', { n: 7 }) }, { value: '30', label: t('stats.days', { n: 30 }) }]} />

      {q.isLoading ? <><Skeleton height={150} r={radius.xl} /><Skeleton height={190} r={radius.lg} /></> : null}
      {q.isError ? <EmptyState kind="search" title={t('common.unknownError')} body={t('common.networkError')} action={{ label: t('common.retry'), onPress: () => q.refetch() }} /> : null}

      {s ? (
        <>
          <Animated.View entering={FadeInDown.springify().damping(18)}>
            <LinearGradient colors={['#17306B', '#2C4FA8', '#6A70E8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[{ borderRadius: radius.xl, padding: 20, gap: 6 }, shadow.card]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <MaterialCommunityIcons name="eye-outline" size={20} color="rgba(255,255,255,0.85)" />
                <AppText variant="smallStrong" color="rgba(255,255,255,0.9)" style={{ flex: 1 }}>{t('stats.viewsPeriod', { n: s.days })}</AppText>
                <Trend value={s.trend.views} light />
              </View>
              <AppText variant="display" color={colors.white}>{n(s.totals.views)}</AppText>
              <AppText variant="small" color="rgba(255,255,255,0.85)">{t('stats.activeListings', { n: s.activeListings })} · {t('stats.lifetime', { n: n(s.lifetime.views) })}</AppText>
            </LinearGradient>
          </Animated.View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {tiles.map((x, i) => (
              <Animated.View key={x.label} entering={FadeInDown.delay(80 + i * 60).springify()} style={[{ width: '48%', flexGrow: 1, backgroundColor: colors.white, borderRadius: radius.lg, padding: 12, gap: 4 }, shadow.soft]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: x.bg, alignItems: 'center', justifyContent: 'center' }}>
                    <MaterialCommunityIcons name={x.icon} size={20} color={x.color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText variant="h2" numberOfLines={1} adjustsFontSizeToFit>{x.value}</AppText>
                    <AppText variant="caption" numberOfLines={2}>{x.label}</AppText>
                  </View>
                </View>
                <Trend value={x.trend} />
              </Animated.View>
            ))}
          </View>

          <Card delay={200}>
            <AppText variant="title" style={{ marginBottom: 12 }}>{t('stats.viewsPerDay')}</AppText>
            {s.totals.views === 0 && s.totals.contacts === 0 ? <AppText variant="small" color={colors.inkSoft}>{t('stats.empty')}</AppText> : <Bars series={s.series} />}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
              <AppText variant="tiny">{formatDate(lang, s.series[0]?.day)}</AppText>
              <AppText variant="tiny">{formatDate(lang, s.series[s.series.length - 1]?.day)}</AppText>
            </View>
          </Card>

          {s.detailed ? (
            s.top.length ? (
              <Card padded={false} style={{ paddingHorizontal: 18 }} delay={240}>
                <AppText variant="title" style={{ paddingTop: 16 }}>{t('stats.top')}</AppText>
                {s.top.map((x, i, arr) => (
                  <ListRow
                    key={x.id}
                    left={<View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}><AppText variant="smallStrong" color={colors.primaryDark}>{i + 1}</AppText></View>}
                    title={x.title}
                    subtitle={t('stats.rowDetail', { views: n(x.views), contacts: n(x.contacts), favorites: n(x.favorites) })}
                    divider={i < arr.length - 1}
                    onPress={() => router.push(`/listing/${x.id}`)}
                  />
                ))}
              </Card>
            ) : null
          ) : (
            <Animated.View entering={FadeInDown.delay(260)} style={{ gap: 10 }}>
              <InfoBox tone="warning" icon="lock-outline" text={t('stats.proLocked')} />
              <Button icon="crown-outline" variant="indigo" label={t('stats.seePro')} onPress={() => router.push('/plans')} />
            </Animated.View>
          )}
          {s.detailed ? <InfoBox icon="lightbulb-on-outline" text={s.conversionPct < 3 ? t('stats.tipLowConv') : t('stats.tipGood')} /> : null}
          <PressableScale onPress={() => router.push('/my-listings')} style={{ alignSelf: 'center', paddingVertical: 8 }}>
            <AppText variant="smallStrong" color={colors.primary}>{t('account.myListings')}</AppText>
          </PressableScale>
        </>
      ) : null}
    </Screen>
  );
}
