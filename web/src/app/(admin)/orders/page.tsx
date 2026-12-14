'use client';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Truck } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, EmptyState, ErrorState, Field, FilterSelect, ListSkeleton, Modal, PageHeader, Pagination, SearchField, Select, StatusBadge, Textarea, Toolbar } from '@/components/ui';
import { useT } from '@/i18n';
import { api, assetUrl } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { useAction, useDebounced } from '@/lib/hooks';
import { useAuth } from '@/lib/store';
import type { Order, Paginated } from '@/lib/types';

const STATUSES = ['PENDING', 'ACCEPTED', 'IN_DELIVERY', 'DELIVERED', 'COMPLETED', 'DISPUTED', 'CANCELLED', 'REJECTED'];

/** Mêmes règles que l'API : une commande terminée, annulée ou refusée ne change plus. */
const NEXT_STATUSES: Record<string, string[]> = {
  PENDING: ['CANCELLED', 'REJECTED'],
  ACCEPTED: ['IN_DELIVERY', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'DISPUTED'],
  IN_DELIVERY: ['DELIVERED', 'COMPLETED', 'CANCELLED', 'DISPUTED'],
  DELIVERED: ['COMPLETED', 'CANCELLED', 'DISPUTED'],
  DISPUTED: ['DELIVERED', 'COMPLETED', 'CANCELLED'],
};

export default function OrdersPage() {
  const { t, te, lang } = useT();
  const can = useAuth((s) => s.can);
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<Order | null>(null);
  const dq = useDebounced(q);
  const list = useQuery({
    queryKey: ['orders', { dq, status, page }],
    queryFn: () => api<Paginated<Order>>('/admin/orders', { query: { q: dq, status, page, limit: 12 } }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader title={t('orders.title')} />
      <Toolbar>
        <SearchField value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder={t('orders.search')} />
        <FilterSelect label={t('common.status')} allLabel={t('common.all')} value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={STATUSES.map((s) => ({ value: s, label: te('OrderStatus', s) }))} />
      </Toolbar>
      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton />
      ) : list.data.items.length === 0 ? (
        <EmptyState title={t('common.noResult')} body={t('common.noResultBody')} />
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {list.data.items.map((o) => (
              <Card key={o.id} className="anim-rise flex flex-col gap-3">
                <div className="flex gap-3">
                  <div className="size-16 shrink-0 overflow-hidden rounded-2xl bg-blob">
                    {o.listing.thumbUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={assetUrl(o.listing.thumbUrl)} alt="" className="size-full object-cover" loading="lazy" />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge group="OrderStatus" value={o.status} />
                      <Badge>{o.reference}</Badge>
                    </div>
                    <div className="mt-1 line-clamp-2 font-extrabold leading-snug text-ink-strong">{o.listing.title}</div>
                    <div className="text-sm font-bold text-primary-dark">{formatMoney(o.total, o.currency, lang)} <span className="font-semibold text-ink-soft">· {t('orders.qty', { n: o.quantity })}</span></div>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <span className="min-w-0 truncate">{o.buyer.displayName}</span>
                  <ArrowRight className="size-4 shrink-0 text-muted" />
                  <span className="min-w-0 truncate">{o.seller.displayName}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-ink-soft">
                  <Badge>{te('PaymentMethod', o.payment.method)}</Badge>
                  <StatusBadge group="PaymentStatus" value={o.payment.status} />
                  <Badge><Truck className="size-3.5" />{te('DeliveryMode', o.delivery.mode)}{o.delivery.city ? ` · ${o.delivery.city.name}` : ''}</Badge>
                  <span className="ml-auto">{formatDate(o.dates.createdAt, lang)}</span>
                </div>
                {o.cancelReason ? <div className="rounded-xl bg-danger-soft px-3 py-2 text-xs font-semibold text-danger-dark">{o.cancelReason}</div> : null}
                {can('promotions.manage') && NEXT_STATUSES[o.status] ? (
                  <div className="border-t border-line pt-3">
                    <Button small variant="secondary" onClick={() => setEdit(o)}>{t('orders.setStatus')}</Button>
                  </div>
                ) : null}
              </Card>
            ))}
          </div>
          <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />
        </div>
      )}
      {edit ? <StatusModal order={edit} onClose={() => setEdit(null)} onDone={() => qc.invalidateQueries({ queryKey: ['orders'] })} /> : null}
    </>
  );
}

function StatusModal({ order, onClose, onDone }: { order: Order; onClose: () => void; onDone: () => void }) {
  const { t, te } = useT();
  const [status, setStatus] = useState(order.status as string);
  const [note, setNote] = useState('');
  const save = useAction((v: { status: string; note: string }) => ({ path: `/admin/orders/${order.id}/status`, method: 'PATCH', body: { status: v.status, note: v.note || undefined } }), { success: 'orders.updated' });
  return (
    <Modal
      title={t('orders.setStatusTitle')}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button loading={save.isPending} disabled={status === order.status} onClick={() => save.mutate({ status, note }, { onSuccess: () => { onDone(); onClose(); } })}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="text-sm font-bold text-ink-strong">{order.reference} — {order.listing.title}</div>
      <Field label={t('common.status')}>
        <Select value={status} onChange={(e) => setStatus(e.target.value)}>
          {[order.status as string, ...(NEXT_STATUSES[order.status] ?? [])].map((s) => <option key={s} value={s}>{te('OrderStatus', s)}</option>)}
        </Select>
      </Field>
      <Field label={t('orders.note')}>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </Field>
    </Modal>
  );
}
