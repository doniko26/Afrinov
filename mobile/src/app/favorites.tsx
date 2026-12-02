import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { MeApi } from '@/api/endpoints';
import { useT } from '@/i18n';
import { CardGridSkeleton, EmptyState, Header, Screen } from '@/components/ui';
import { ListingGrid } from '@/components/listing/ListingCard';

export default function Favorites() {
  const { t } = useT();
  const q = useQuery({ queryKey: ['favorites'], queryFn: () => MeApi.favorites(1) });
  return (
    <Screen header={<Header back title={t('account.favorites')} />} onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      {q.isLoading ? (
        <CardGridSkeleton />
      ) : q.data?.items.length ? (
        <ListingGrid items={q.data.items} />
      ) : (
        <EmptyState kind="favorites" title={t('account.favorites')} body={t('search.emptyBody')} action={{ label: t('tabs.search'), onPress: () => router.navigate('/search') }} />
      )}
    </Screen>
  );
}
