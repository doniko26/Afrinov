'use client';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowDown, Package } from 'lucide-react';
import { useState } from 'react';
import { Badge, Card, EmptyState, ErrorState, ListSkeleton, PageHeader, Pagination, Select, StatusBadge } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import type { Delivery, Paginated } from '@/lib/types';

const STATUSES = ['OPEN', 'REQUESTED', 'ASSIGNED', 'PICKED_UP', 'DELIVERED', 'CANCELLED', 'FAILED'];

export default function DeliveriesPage() {
  const { t, te, lang } = useT();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const list = useQuery({
    queryKey: ['deliveries', { status, page }],
    queryFn: () => api<Paginated<Delivery>>('/admin/deliveries', { query: { status, page, limit: 12 } }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <PageHeader title={t('deliveries.title')} actions={
        <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="w-52">
          <option value="">{t('common.status')} : {t('common.all')}</option>
          {STATUSES.map((s) => <option key={s} value={s}>{te('DeliveryStatus', s)}</option>)}
        </Select>
      } />
      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton />
      ) : list.data.items.length === 0 ? (
        <EmptyState title={t('common.noResult')} body={t('common.noResultBody')} />
      ) : (
        <div className="space-y-3">
          <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            {list.data.items.map((d) => {
              const fee = d.fee.agreed ?? d.fee.proposed;
              return (
                <Card key={d.id} className="anim-rise flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge group="DeliveryStatus" value={d.status} />
                    <Badge>{d.reference}</Badge>
                    {d.order ? <Badge tone="primary">{d.order.reference}</Badge> : null}
                    <span className="ml-auto text-xs font-semibold text-ink-soft">{formatDate(d.dates.createdAt, lang)}</span>
                  </div>
                  <div className="rounded-2xl bg-bg p-3 text-sm">
                    <div className="flex items-start gap-2"><span className="mt-1 size-2.5 shrink-0 rounded-full bg-primary" /><div className="min-w-0"><div className="text-xs font-extrabold uppercase text-ink-soft">{t('deliveries.pickup')}</div><div className="break-words font-bold text-ink-strong">{d.pickup.city.name} — {d.pickup.address}</div></div></div>
                    <ArrowDown className="my-1 ml-0 size-4 text-muted" />
                    <div className="flex items-start gap-2"><span className="mt-1 size-2.5 shrink-0 rounded-full bg-success" /><div className="min-w-0"><div className="text-xs font-extrabold uppercase text-ink-soft">{t('deliveries.dropoff')}</div><div className="break-words font-bold text-ink-strong">{d.dropoff.city.name}{d.dropoff.address ? ` — ${d.dropoff.address}` : ''}</div></div></div>
                  </div>
                  <div className="flex items-start gap-2 text-sm text-ink"><Package className="mt-0.5 size-4 shrink-0 text-ink-soft" /><span className="break-words">{d.package.description} <span className="text-ink-soft">({te('PackageSize', d.package.size)})</span></span></div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-sm">
                    <span className="font-semibold text-ink-soft">{t('deliveries.courier')} : <b className="text-ink-strong">{d.courier ? `${d.courier.displayName}` : t('deliveries.noCourier')}</b></span>
                    <span className="font-extrabold text-primary-dark">{fee !== null ? formatMoney(fee, d.fee.currency, lang) : '—'}</span>
                  </div>
                  {d.cancelReason ? <div className="rounded-xl bg-danger-soft px-3 py-2 text-xs font-semibold text-danger-dark">{d.cancelReason}</div> : null}
                </Card>
              );
            })}
          </div>
          <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />
        </div>
      )}
    </>
  );
}
