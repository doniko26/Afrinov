import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Rentals } from '@/api/rentals';
import { useT } from '@/i18n';
import { radius } from '@/theme';
import { Button, EmptyState, Header, Screen, Skeleton } from '@/components/ui';
import { BookingCard } from '@/components/rental/BookingCard';

/** Détail d'une réservation (ouvert aussi depuis les notifications). */
export default function RentalDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useT();
  const q = useQuery({ queryKey: ['rentals', 'one', id], queryFn: () => Rentals.one(id) });
  return (
    <Screen header={<Header back title={t('rental.title')} />} onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      {q.isLoading ? <Skeleton height={260} r={radius.lg} /> : null}
      {q.isError ? <EmptyState kind="search" title={t('common.unknownError')} action={{ label: t('common.back'), onPress: () => router.back() }} /> : null}
      {q.data ? (
        <>
          <BookingCard b={q.data} detail />
          <Button variant="secondary" icon="car-side" label={t('rental.viewListing')} onPress={() => router.push(`/listing/${q.data!.listing.id}`)} />
        </>
      ) : null}
    </Screen>
  );
}
