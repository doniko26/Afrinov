'use client';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bike, Check, MapPin, PauseCircle, Star, X } from 'lucide-react';
import { useState } from 'react';
import { Avatar, Badge, Button, Card, EmptyState, ErrorState, ListSkeleton, PageHeader, Pagination, ReasonDialog, Segmented, StatusBadge } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { useAuth } from '@/lib/store';
import type { Courier, Paginated } from '@/lib/types';

type Decision = 'APPROVED' | 'REJECTED' | 'SUSPENDED';

export default function CouriersPage() {
  const { t, te, lang } = useT();
  const can = useAuth((s) => s.can);
  const qc = useQueryClient();
  const [status, setStatus] = useState('PENDING');
  const [page, setPage] = useState(1);
  const [ask, setAsk] = useState<{ c: Courier; decision: 'REJECTED' | 'SUSPENDED' } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ['couriers', { status, page }],
    queryFn: () => api<Paginated<Courier>>('/admin/couriers', { query: { status, page, limit: 12 } }),
    placeholderData: keepPreviousData,
  });
  const decide = (id: string, decision: Decision, reason?: string) =>
    api(`/admin/couriers/${id}/decision`, { method: 'POST', body: { status: decision, reason } }).then(() => {
      qc.invalidateQueries({ queryKey: ['couriers'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    });

  return (
    <>
      <PageHeader title={t('couriers.title')} actions={
        <Segmented value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[
          { value: 'PENDING', label: te('CourierStatus', 'PENDING') },
          { value: 'APPROVED', label: te('CourierStatus', 'APPROVED') },
          { value: 'SUSPENDED', label: te('CourierStatus', 'SUSPENDED') },
          { value: 'REJECTED', label: te('CourierStatus', 'REJECTED') },
          { value: '', label: t('common.all') },
        ]} />
      } />
      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton />
      ) : list.data.items.length === 0 ? (
        <EmptyState icon={<Bike className="size-9" />} title={t('common.noResult')} body={t('common.noResultBody')} />
      ) : (
        <div className="space-y-3">
          <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            {list.data.items.map((c) => (
              <Card key={c.id} className="anim-rise flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <Avatar name={c.user.displayName} src={c.user.avatarUrl} size={48} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-extrabold text-ink-strong">{c.user.displayName}</div>
                    <div className="flex items-center gap-1 text-xs font-semibold text-ink-soft"><Star className="size-3.5 fill-warning text-warning" />{c.rating.average.toFixed(1)} ({c.rating.count}) · {t('couriers.completed', { n: c.completedCount })}</div>
                  </div>
                  <StatusBadge group="CourierStatus" value={c.status} />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone="primary"><Bike className="size-3.5" />{te('VehicleType', c.vehicleType)}{c.vehiclePlate ? ` · ${c.vehiclePlate}` : ''}</Badge>
                  <Badge><MapPin className="size-3.5" />{t('couriers.base', { city: c.baseCity.name })}</Badge>
                  <Badge tone={c.isAvailable ? 'success' : 'neutral'}>{c.isAvailable ? t('couriers.available') : t('couriers.unavailable')}</Badge>
                  {c.badges.identityVerified ? <Badge tone="success">ID ✓</Badge> : null}
                  {c.badges.phoneVerified ? <Badge tone="success">Tel ✓</Badge> : null}
                </div>
                {c.zones.length ? <div className="text-xs font-semibold text-ink-soft">{t('couriers.zones')} : {c.zones.map((z) => z.name).join(', ')}</div> : null}
                {c.pricing.basePrice !== null || c.pricing.pricePerKm !== null ? (
                  <div className="text-xs font-semibold text-ink-soft">
                    {c.pricing.basePrice !== null ? formatMoney(c.pricing.basePrice, c.pricing.currency, lang) : ''}{c.pricing.pricePerKm !== null ? ` + ${formatMoney(c.pricing.pricePerKm, c.pricing.currency, lang)}/km` : ''}
                  </div>
                ) : null}
                {c.bio ? <p className="line-clamp-3 text-sm text-ink">{c.bio}</p> : null}
                {c.statusReason ? <div className="rounded-xl bg-danger-soft px-3 py-2 text-xs font-semibold text-danger-dark">{c.statusReason}</div> : null}
                {can('couriers.manage') ? (
                  <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                    {c.status !== 'APPROVED' ? <Button small icon={<Check className="size-4" />} loading={busy === c.id} onClick={async () => { setBusy(c.id); try { await decide(c.id, 'APPROVED'); } finally { setBusy(null); } }}>{t('couriers.approve')}</Button> : null}
                    {c.status === 'PENDING' ? <Button small variant="secondary" icon={<X className="size-4" />} onClick={() => setAsk({ c, decision: 'REJECTED' })}>{t('couriers.reject')}</Button> : null}
                    {c.status === 'APPROVED' ? <Button small variant="secondary" icon={<PauseCircle className="size-4" />} onClick={() => setAsk({ c, decision: 'SUSPENDED' })}>{t('couriers.suspend')}</Button> : null}
                  </div>
                ) : null}
              </Card>
            ))}
          </div>
          <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />
        </div>
      )}
      {ask ? (
        <ReasonDialog
          title={t('couriers.decisionTitle')}
          body={ask.c.user.displayName}
          confirmLabel={ask.decision === 'REJECTED' ? t('couriers.reject') : t('couriers.suspend')}
          onSubmit={(reason) => decide(ask.c.id, ask.decision, reason)}
          onClose={() => setAsk(null)}
        />
      ) : null}
    </>
  );
}
