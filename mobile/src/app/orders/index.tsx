import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Orders } from '@/api/endpoints';
import { useT } from '@/i18n';
import { radius } from '@/theme';
import { EmptyState, Header, Screen, Segmented, Skeleton } from '@/components/ui';
import { OrderRow } from '@/components/OrderRow';

export default function OrdersScreen() {
  const { t } = useT();
  const params = useLocalSearchParams<{ role?: string }>();
  const [role, setRole] = useState<'buyer' | 'seller'>(params.role === 'seller' ? 'seller' : 'buyer');
  const q = useQuery({ queryKey: ['orders', role], queryFn: () => Orders.list(role) });
  const pending = useQuery({ queryKey: ['orders', 'pending'], queryFn: Orders.pendingCount });
  const count = (label: string, n?: number) => (n ? `${label} (${n})` : label);
  return (
    <Screen header={<Header back title={t('orders.title')} />} onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <Segmented options={[{ value: 'buyer', label: count(t('orders.asBuyer'), pending.data?.buying) }, { value: 'seller', label: count(t('orders.asSeller'), pending.data?.selling) }]} value={role} onChange={setRole} />
      {q.isLoading ? [0, 1, 2].map((i) => <Skeleton key={i} height={92} r={radius.lg} />) : null}
      {q.data && !q.data.items.length ? (
        <EmptyState kind="orders" title={t('orders.emptyTitle')} body={t('orders.emptyBody')} action={{ label: t('tabs.search'), onPress: () => router.navigate('/search') }} />
      ) : null}
      {(q.data?.items ?? []).map((o, i) => <OrderRow key={o.id} o={o} index={i} />)}
    </Screen>
  );
}
