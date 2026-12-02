'use client';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, Eye, Heart, ImageIcon, PauseCircle, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Avatar, Badge, Button, Card, Checkbox, ConfirmDialog, EmptyState, ErrorState, Input, ListSkeleton, PageHeader, Pagination, ReasonDialog, Select, StatusBadge, Toolbar } from '@/components/ui';
import { useT } from '@/i18n';
import { api, assetUrl } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { useDebounced } from '@/lib/hooks';
import { useAuth } from '@/lib/store';
import type { AdminListing, Paginated } from '@/lib/types';

const STATUSES = ['PENDING_REVIEW', 'ACTIVE', 'REJECTED', 'SUSPENDED', 'SOLD', 'EXPIRED', 'ARCHIVED', 'DRAFT'];
type Action = 'approve' | 'reject' | 'suspend' | 'restore';

function ListingsInner() {
  const { t, te, lang } = useT();
  const can = useAuth((s) => s.can);
  const qc = useQueryClient();
  const params = useSearchParams();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState(params.get('status') ?? '');
  const [flagged, setFlagged] = useState(false);
  const [page, setPage] = useState(1);
  const [reason, setReason] = useState<{ l: AdminListing; action: 'reject' | 'suspend' } | null>(null);
  const [del, setDel] = useState<AdminListing | null>(null);
  const dq = useDebounced(q);

  const list = useQuery({
    queryKey: ['listings', { dq, status, flagged, page }],
    queryFn: () => api<Paginated<AdminListing>>('/admin/listings', { query: { q: dq, status, flagged: flagged || undefined, page, limit: 12 } }),
    placeholderData: keepPreviousData,
  });

  const run = (id: string, action: Action, body?: { reason?: string }) =>
    api(`/admin/listings/${id}/${action}`, { method: 'POST', body: body ?? {} }).then(() => {
      qc.invalidateQueries({ queryKey: ['listings'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    });
  const [busyId, setBusyId] = useState<string | null>(null);
  const quick = async (l: AdminListing, a: Action) => {
    setBusyId(l.id);
    try {
      await run(l.id, a);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <PageHeader title={t('listings.title')} />
      <Toolbar>
        <div className="relative min-w-0 flex-1 sm:min-w-72">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder={t('listings.search')} className="pl-12" />
        </div>
        <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="sm:w-52">
          <option value="">{t('common.status')} : {t('common.all')}</option>
          {STATUSES.map((s) => <option key={s} value={s}>{te('ListingStatus', s)}</option>)}
        </Select>
        <div className="rounded-2xl border border-line-strong bg-white px-4 py-3">
          <Checkbox checked={flagged} onChange={(v) => { setFlagged(v); setPage(1); }} label={t('listings.onlyFlagged')} />
        </div>
      </Toolbar>

      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton />
      ) : list.data.items.length === 0 ? (
        <EmptyState title={t('common.noResult')} body={t('common.noResultBody')} />
      ) : (
        <div className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {list.data.items.map((l, i) => (
              <Card key={l.id} className="anim-rise flex flex-col gap-3 !p-3 sm:!p-4" >
                <div className="flex gap-3" style={{ animationDelay: `${Math.min(i, 8) * 25}ms` }}>
                  <div className="relative size-24 shrink-0 overflow-hidden rounded-2xl bg-blob sm:size-28">
                    {l.cover ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={assetUrl(l.cover.thumbUrl ?? l.cover.url)} alt="" className="size-full object-cover" loading="lazy" />
                    ) : (
                      <div className="flex size-full items-center justify-center text-muted"><ImageIcon className="size-7" /></div>
                    )}
                    <span className="absolute bottom-1 left-1 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-bold text-white">{t('listings.photos', { n: l.imagesCount })}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge group="ListingStatus" value={l.status} />
                      <Badge>{te('ListingType', l.type)}</Badge>
                      {l.isFlagged ? <Badge tone="danger"><AlertTriangle className="size-3.5" />{t('listings.reportsCount', { n: l.reportCount })}</Badge> : null}
                    </div>
                    <div className="mt-1.5 line-clamp-2 font-extrabold leading-snug text-ink-strong">{l.title}</div>
                    <div className="mt-0.5 text-sm font-bold text-primary-dark">{l.price ? formatMoney(l.price.amount, l.price.currency, lang) : t('listings.noPrice')}</div>
                    <div className="mt-1 truncate text-xs text-ink-soft">{l.category.name}{l.city ? ` · ${l.city.name}` : ''} · {l.reference}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs font-semibold text-ink-soft">
                  <Avatar name={l.seller.displayName} src={l.seller.avatarUrl} size={22} />
                  <span className="truncate">{t('listings.by', { name: l.seller.displayName })}</span>
                  <span className="ml-auto flex shrink-0 items-center gap-3">
                    <span className="flex items-center gap-1"><Eye className="size-3.5" />{l.stats.views}</span>
                    <span className="flex items-center gap-1"><Heart className="size-3.5" />{l.stats.favorites}</span>
                    {l.createdAt ? <span>{formatDate(l.createdAt, lang)}</span> : null}
                  </span>
                </div>
                {l.rejectionReason ? <div className="rounded-xl bg-danger-soft px-3 py-2 text-xs font-semibold text-danger-dark">{t('listings.rejection', { reason: l.rejectionReason })}</div> : null}
                {can('listings.moderate') || can('listings.delete') ? (
                  <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                    {can('listings.moderate') && (l.status === 'PENDING_REVIEW' || l.status === 'REJECTED') ? <Button small loading={busyId === l.id} icon={<Check className="size-4" />} onClick={() => quick(l, 'approve')}>{t('listings.approve')}</Button> : null}
                    {can('listings.moderate') && l.status === 'PENDING_REVIEW' ? <Button small variant="secondary" icon={<X className="size-4" />} onClick={() => setReason({ l, action: 'reject' })}>{t('listings.reject')}</Button> : null}
                    {can('listings.moderate') && l.status === 'ACTIVE' ? <Button small variant="secondary" icon={<PauseCircle className="size-4" />} onClick={() => setReason({ l, action: 'suspend' })}>{t('listings.suspend')}</Button> : null}
                    {can('listings.moderate') && l.status === 'SUSPENDED' ? <Button small variant="soft" loading={busyId === l.id} icon={<RotateCcw className="size-4" />} onClick={() => quick(l, 'restore')}>{t('listings.restore')}</Button> : null}
                    {can('listings.delete') ? <Button small variant="ghost" className="ml-auto text-danger-dark" icon={<Trash2 className="size-4" />} onClick={() => setDel(l)}><span className="sr-only">{t('common.delete')}</span></Button> : null}
                  </div>
                ) : null}
              </Card>
            ))}
          </div>
          <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />
        </div>
      )}

      {reason ? (
        <ReasonDialog
          title={reason.action === 'reject' ? t('listings.rejectTitle') : t('listings.suspendTitle')}
          body={reason.l.title}
          confirmLabel={reason.action === 'reject' ? t('listings.reject') : t('listings.suspend')}
          onSubmit={(r) => run(reason.l.id, reason.action, { reason: r })}
          onClose={() => setReason(null)}
        />
      ) : null}
      {del ? (
        <ConfirmDialog
          title={t('common.delete')}
          body={`${del.title} — ${t('listings.deleteConfirm')}`}
          onConfirm={() =>
            api(`/admin/listings/${del.id}`, { method: 'DELETE' }).then(() => {
              qc.invalidateQueries({ queryKey: ['listings'] });
            })
          }
          onClose={() => setDel(null)}
        />
      ) : null}
    </>
  );
}

export default function ListingsPage() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <ListingsInner />
    </Suspense>
  );
}
