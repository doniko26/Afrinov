import { useState } from 'react';
import { View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Pros } from '@/api/endpoints';
import { useRequireAuth } from '@/hooks/useRequireAuth';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { colors, radius, shadow } from '@/theme';
import { timeAgo } from '@/utils/format';
import { REQUEST_TONE, tradeIcon, URGENCY_TONE } from '@/utils/pros';
import { AppText, Button, EmptyState, Header, Pill, PressableScale, Screen, Segmented, Skeleton } from '@/components/ui';
import { ProgressBar } from '@/components/pros/ProBits';

/** Mes demandes envoyées aux artisans : avancement en un coup d'œil (en attente / disponibles). */
export default function MyProRequests() {
  const { t, lang } = useT();
  const status = useAuth((s) => s.status);
  const requireAuth = useRequireAuth();
  const [scope, setScope] = useState<'active' | 'done'>('active');
  const q = useInfiniteQuery({
    queryKey: ['pro-requests', scope],
    queryFn: ({ pageParam }) => Pros.myRequests(scope, pageParam),
    initialPageParam: 1,
    getNextPageParam: (l) => (l.meta.page < l.meta.totalPages ? l.meta.page + 1 : undefined),
    enabled: status === 'authed',
    refetchInterval: scope === 'active' ? 30_000 : false,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];

  if (status !== 'authed') {
    return (
      <Screen header={<Header back title={t('pros.mine.title')} />}>
        <EmptyState kind="lock" title={t('pros.request.loginTitle')} action={{ label: t('common.login'), onPress: () => requireAuth(() => undefined, '/pros/requests') }} />
      </Screen>
    );
  }

  return (
    <Screen
      header={<Header back title={t('pros.mine.title')} />}
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
      footer={<Button icon="account-search-outline" label={t('pros.mine.find')} onPress={() => router.push('/pros')} />}
    >
      <Segmented value={scope} onChange={setScope} options={[{ value: 'active', label: t('pros.mine.active') }, { value: 'done', label: t('pros.mine.done') }]} />
      {q.isLoading ? [0, 1, 2].map((i) => <Skeleton key={i} height={130} r={radius.lg} />) : null}
      {q.data && !items.length ? <EmptyState kind="talents" title={t('pros.mine.emptyTitle')} body={t('pros.mine.emptyBody')} /> : null}

      {items.map((r, i) => {
        const tone = REQUEST_TONE[r.status];
        const answered = r.counts.accepted + r.counts.quoted + r.counts.hired;
        const pct = r.counts.total ? Math.round(((r.counts.total - r.counts.waiting) / r.counts.total) * 100) : 0;
        const urgent = URGENCY_TONE[r.urgency];
        return (
          <Animated.View key={r.id} entering={FadeInDown.delay(Math.min(i, 8) * 50).springify().damping(18)}>
            <PressableScale onPress={() => router.push(`/pros/requests/${r.id}`)} scaleTo={0.98} accessibilityRole="button" style={[{ backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, gap: 10 }, shadow.card]}>
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                  <MaterialCommunityIcons name={tradeIcon(r.trade.icon)} size={24} color={colors.primaryDark} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="bodyStrong" numberOfLines={2}>{r.title}</AppText>
                  <AppText variant="caption">{r.trade.name}{r.city ? ` · ${r.city.name}` : ''} · {timeAgo(lang, r.createdAt)}</AppText>
                </View>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                <Pill label={t(`pros.mine.requestStatus.${r.status}`)} color={tone.fg} bg={tone.bg} />
                {r.urgency === 'URGENT' ? <Pill label={t('pros.mine.urgent')} icon={urgent.icon} color={urgent.fg} bg={urgent.bg} /> : null}
                {answered > 0 ? <Pill label={`${answered} ✓`} icon="check-circle-outline" color={colors.successDark} bg={colors.successSoft} /> : null}
              </View>
              {r.status === 'OPEN' ? (
                <View style={{ gap: 6 }}>
                  <ProgressBar value={pct} color={answered ? colors.success : colors.primary} />
                  <AppText variant="caption">{t('pros.mine.progress', { waiting: r.counts.waiting, positive: answered })}</AppText>
                </View>
              ) : <AppText variant="caption">{t('pros.mine.progressDone', { n: r.counts.total })}</AppText>}
            </PressableScale>
          </Animated.View>
        );
      })}
      {q.hasNextPage ? <Button variant="secondary" label={t('common.seeAll')} loading={q.isFetchingNextPage} onPress={() => void q.fetchNextPage()} /> : null}
    </Screen>
  );
}
