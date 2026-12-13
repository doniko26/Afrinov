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
import { formatMoney, timeAgo } from '@/utils/format';
import { tradeIcon, URGENCY_TONE } from '@/utils/pros';
import { AppText, Avatar, Button, EmptyState, Header, Pill, PressableScale, Screen, Segmented, Skeleton } from '@/components/ui';
import { TargetStatusPill } from '@/components/pros/ProBits';

type Scope = 'new' | 'active' | 'done';

/** Demandes reçues par l'artisan : nouvelles, en cours, terminées. */
export default function ProInbox() {
  const { t, lang } = useT();
  const status = useAuth((s) => s.status);
  const requireAuth = useRequireAuth();
  const [scope, setScope] = useState<Scope>('new');
  const q = useInfiniteQuery({
    queryKey: ['pro-inbox', scope],
    queryFn: ({ pageParam }) => Pros.inbox(scope, pageParam),
    initialPageParam: 1,
    getNextPageParam: (l) => (l.meta.page < l.meta.totalPages ? l.meta.page + 1 : undefined),
    enabled: status === 'authed',
    refetchInterval: 30_000,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const newCount = q.data?.pages[0]?.newCount ?? 0;

  if (status !== 'authed') {
    return (
      <Screen header={<Header back title={t('pros.inbox.title')} />}>
        <EmptyState kind="lock" title={t('pros.me.createTitle')} action={{ label: t('common.login'), onPress: () => requireAuth(() => undefined, '/pros/inbox') }} />
      </Screen>
    );
  }

  return (
    <Screen header={<Header back title={t('pros.inbox.title')} />} onRefresh={() => void q.refetch()} refreshing={q.isRefetching}>
      <Segmented value={scope} onChange={setScope} options={[
        { value: 'new', label: newCount ? `${t('pros.inbox.new')} (${newCount})` : t('pros.inbox.new') },
        { value: 'active', label: t('pros.inbox.active') },
        { value: 'done', label: t('pros.inbox.done') },
      ]} />
      {q.isLoading ? [0, 1, 2].map((i) => <Skeleton key={i} height={120} r={radius.lg} />) : null}
      {q.data && !items.length ? <EmptyState kind="talents" title={t('pros.inbox.emptyTitle')} body={t('pros.inbox.emptyBody')} action={{ label: t('pros.me.title'), onPress: () => router.push('/pros/me') }} /> : null}

      {items.map((it, i) => {
        const r = it.request;
        const urgent = URGENCY_TONE[r.urgency];
        return (
          <Animated.View key={it.id} entering={FadeInDown.delay(Math.min(i, 8) * 50).springify().damping(18)}>
            <PressableScale onPress={() => router.push(`/pros/inbox/${it.id}`)} scaleTo={0.98} accessibilityRole="button" style={[{ backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, gap: 10, borderLeftWidth: it.status === 'SENT' ? 4 : 0, borderLeftColor: colors.primary }, shadow.card]}>
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <Avatar name={r.client.displayName} url={r.client.avatarUrl} size={46} />
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="bodyStrong" numberOfLines={2}>{r.title}</AppText>
                  <AppText variant="caption" numberOfLines={1}>{t('pros.inbox.from', { name: r.client.displayName })} · {timeAgo(lang, it.createdAt)}</AppText>
                </View>
                {it.status === 'SENT' ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary }} /> : null}
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                <Pill label={r.trade.name} icon={tradeIcon(r.trade.icon)} />
                {r.city ? <Pill label={r.city.name} icon="map-marker-outline" color={colors.inkStrong} bg={colors.blob} /> : null}
                {r.urgency === 'URGENT' ? <Pill label={t('pros.mine.urgent')} icon={urgent.icon} color={urgent.fg} bg={urgent.bg} /> : null}
                {r.budgetMax ? <Pill label={formatMoney({ amount: r.budgetMax, currency: r.currencyCode ?? '' })} icon="cash" color={colors.inkStrong} bg={colors.blob} /> : null}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <TargetStatusPill status={it.status} />
                <MaterialCommunityIcons name="chevron-right" size={22} color={colors.mutedSoft} />
              </View>
            </PressableScale>
          </Animated.View>
        );
      })}
      {q.hasNextPage ? <Button variant="secondary" label={t('common.seeAll')} loading={q.isFetchingNextPage} onPress={() => void q.fetchNextPage()} /> : null}
    </Screen>
  );
}
