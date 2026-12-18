import { useState } from 'react';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Rentals } from '@/api/rentals';
import { useT } from '@/i18n';
import { radius } from '@/theme';
import { EmptyState, Header, Screen, Segmented, Skeleton } from '@/components/ui';
import { BookingCard } from '@/components/rental/BookingCard';

/** Mes locations : réservations faites (locataire) et demandes reçues (propriétaire). */
export default function RentalsScreen() {
  const { t } = useT();
  const [role, setRole] = useState<'renter' | 'owner'>('renter');
  const q = useQuery({ queryKey: ['rentals', role], queryFn: () => Rentals.mine(role) });
  return (
    <Screen header={<Header back title={t('rental.title')} />} onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <Segmented options={[{ value: 'renter', label: t('rental.asRenter') }, { value: 'owner', label: t('rental.asOwner') }]} value={role} onChange={setRole} />
      {q.isLoading ? [0, 1, 2].map((i) => <Skeleton key={i} height={150} r={radius.lg} />) : null}
      {q.data && !q.data.length ? (
        <EmptyState
          kind="orders"
          title={role === 'renter' ? t('rental.emptyRenterTitle') : t('rental.emptyOwnerTitle')}
          body={role === 'renter' ? t('rental.emptyRenterBody') : t('rental.emptyOwnerBody')}
          action={role === 'renter' ? { label: t('tabs.search'), onPress: () => router.navigate('/search') } : undefined}
        />
      ) : null}
      {(q.data ?? []).map((b, i) => <BookingCard key={b.id} b={b} index={i} />)}
    </Screen>
  );
}
