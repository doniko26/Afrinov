import { useState } from 'react';
import { ScrollView } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { MeApi } from '@/api/endpoints';
import type { ListingStatus } from '@/api/types';
import { useT } from '@/i18n';
import { CardGridSkeleton, Chip, EmptyState, Header, IconButton, Screen } from '@/components/ui';
import { ListingGrid } from '@/components/listing/ListingCard';

const FILTERS: (ListingStatus | undefined)[] = [undefined, 'ACTIVE', 'PENDING_REVIEW', 'DRAFT', 'EXPIRED', 'SOLD', 'REJECTED', 'ARCHIVED'];

export default function MyListings() {
  const { t, te } = useT();
  const [status, setStatus] = useState<ListingStatus | undefined>();
  const q = useQuery({ queryKey: ['my-listings', status ?? 'ALL'], queryFn: () => MeApi.listings(status) });
  return (
    <Screen
      header={<Header back title={t('account.myListings')} right={<IconButton icon="plus" onPress={() => router.push('/publish/new')} />} />}
      onRefresh={() => q.refetch()}
      refreshing={q.isRefetching}
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {FILTERS.map((s) => (
          <Chip key={s ?? 'all'} label={s ? te(`status.${s}`) : t('common.all')} selected={status === s} onPress={() => setStatus(s)} />
        ))}
      </ScrollView>
      {q.isLoading ? (
        <CardGridSkeleton />
      ) : q.data?.items.length ? (
        <ListingGrid items={q.data.items} showStatus />
      ) : (
        <EmptyState kind="publish" title={t('publish.heroTitle')} body={t('publish.heroBody')} action={{ label: t('publish.start'), onPress: () => router.push('/publish/new') }} />
      )}
    </Screen>
  );
}
