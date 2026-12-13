import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Listings } from '@/api/endpoints';
import { useT } from '@/i18n';
import { errorMessage } from '@/api/client';
import { ListingGrid } from '@/components/listing/ListingCard';
import { EmptyState, Header, InfoBox, Screen } from '@/components/ui';

/** Offres qui correspondent à ma demande (ouvert depuis la fiche, la notification ou l'e-mail). */
export default function Matches() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useT();
  const q = useQuery({ queryKey: ['matches', id], queryFn: () => Listings.matches(id) });
  return (
    <Screen header={<Header back title={t('matches.title')} />} onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      {q.error ? <InfoBox tone="warning" icon="alert" text={errorMessage(q.error, t('common.unknownError'))} /> : null}
      {q.data ? <InfoBox icon="bell-ring-outline" text={t('matches.hint')} /> : null}
      {q.data && !q.data.items.length ? (
        <EmptyState kind="search" title={t('matches.emptyTitle')} body={t('matches.emptyBody')} action={{ label: t('matches.manage'), onPress: () => router.push('/saved-searches') }} />
      ) : null}
      {q.data?.items.length ? <ListingGrid items={q.data.items} /> : null}
    </Screen>
  );
}
