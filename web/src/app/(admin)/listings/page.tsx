'use client';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, ChevronRight, Eye, Heart, ImageIcon, MapPin } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { Avatar, Badge, Button, EmptyState, ErrorState, FilterSelect, FilterToggle, ListSkeleton, PageHeader, Pagination, SearchField, StatusBadge, Toolbar, cn } from '@/components/ui';
import { DraftNotice } from '@/components/draft-notice';
import { useT } from '@/i18n';
import { api, assetUrl } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import type { Lang } from '@/lib/types';
import { useDebounced } from '@/lib/hooks';
import { useAuth } from '@/lib/store';
import type { AdminListing, Paginated } from '@/lib/types';

const STATUSES = ['PENDING_REVIEW', 'ACTIVE', 'REJECTED', 'SUSPENDED', 'SOLD', 'EXPIRED', 'ARCHIVED', 'DRAFT'];
type Action = 'approve' | 'reject' | 'suspend' | 'restore';

/** Couleur du liseré d'état à gauche de la carte. */
const ACCENT: Record<string, string> = {
  ACTIVE: 'from-success to-success-dark',
  PENDING_REVIEW: 'from-warning to-[#e8a02b]',
  REJECTED: 'from-danger to-danger-dark',
  SUSPENDED: 'from-danger to-danger-dark',
  SOLD: 'from-primary to-primary-dark',
};

/** Carte d'annonce : entièrement cliquable vers la page de détail (les actions de modération s'y trouvent). */
function ListingCard({ l, index, lang, busy, canApprove, onApprove }: { l: AdminListing; index: number; lang: Lang; busy: boolean; canApprove: boolean; onApprove: () => void }) {
  const { t, te } = useT();
  return (
    <article
      className="surface anim-rise group relative min-w-0 overflow-hidden !rounded-[22px] !p-0"
      style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
    >
      {/* lien étendu : toute la carte ouvre le détail */}
      <Link href={`/listings/${l.id}`} className="absolute inset-0 z-10 rounded-[22px] outline-none focus-visible:ring-2 focus-visible:ring-primary" aria-label={`${t('listings.viewDetail')} — ${l.title}`} />
      <span className={cn('absolute inset-y-0 left-0 z-20 w-1.5 bg-gradient-to-b', ACCENT[l.status] ?? 'from-segment to-muted')} aria-hidden />

      <div className="flex gap-3 p-3 pl-4 sm:gap-4 sm:p-4 sm:pl-5">
        <div className="relative size-24 shrink-0 overflow-hidden rounded-2xl bg-gradient-to-br from-primary-soft to-blob shadow-md ring-1 ring-black/5 sm:size-28">
          {l.cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={assetUrl(l.cover.thumbUrl ?? l.cover.url)} alt="" className="size-full object-cover transition duration-500 group-hover:scale-110" loading="lazy" />
          ) : (
            <div className="flex size-full items-center justify-center text-primary/50"><ImageIcon className="size-8" /></div>
          )}
          <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 to-transparent px-2 pb-1 pt-4 text-[10px] font-bold text-white">{t('listings.photos', { n: l.imagesCount })}</span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge group="ListingStatus" value={l.status} />
            <Badge>{te('ListingType', l.type)}</Badge>
            {l.isFlagged ? <Badge tone="danger"><AlertTriangle className="size-3.5" />{l.reportCount}</Badge> : null}
          </div>
          <h3 className="mt-1.5 line-clamp-2 text-[15px] font-extrabold leading-snug text-ink-strong">{l.title}</h3>
          <div className="mt-0.5 text-base font-extrabold text-primary-dark">{l.price ? formatMoney(l.price.amount, l.price.currency, lang) : t('listings.noPrice')}</div>
          <div className="mt-1 flex min-w-0 items-center gap-1 text-xs font-semibold text-ink-soft">
            <MapPin className="size-3.5 shrink-0" />
            <span className="truncate">{[l.city?.name, l.category.name].filter(Boolean).join(' · ')}</span>
          </div>
        </div>

        <ChevronRight className="my-auto size-5 shrink-0 text-muted transition duration-300 group-hover:translate-x-1 group-hover:text-primary" aria-hidden />
      </div>

      <div className="flex items-center gap-2 border-t border-line bg-bg/60 px-3 py-2 pl-4 text-xs font-semibold text-ink-soft sm:px-4 sm:pl-5">
        <Avatar name={l.seller.displayName} src={l.seller.avatarUrl} size={22} />
        <span className="min-w-0 flex-1 truncate">{t('listings.by', { name: l.seller.displayName })}</span>
        <span className="flex shrink-0 items-center gap-1"><Eye className="size-3.5" />{l.stats.views}</span>
        <span className="flex shrink-0 items-center gap-1"><Heart className="size-3.5" />{l.stats.favorites}</span>
        {l.createdAt ? <span className="hidden shrink-0 sm:inline">{formatDate(l.createdAt, lang)}</span> : null}
        {/* action rapide : au-dessus du lien étendu */}
        {canApprove && l.status === 'PENDING_REVIEW' ? (
          <Button small loading={busy} icon={<Check className="size-4" />} onClick={onApprove} className="relative z-20 !h-8 shrink-0 !px-3">{t('listings.approve')}</Button>
        ) : null}
      </div>
      {l.status === 'DRAFT' ? <DraftNotice listingId={l.id} issues={l.draftIssues ?? []} canRemind={canApprove} /> : null}
      {l.rejectionReason ? <div className="relative border-t border-danger/20 bg-danger-soft px-4 py-2 text-xs font-semibold text-danger-dark">{t('listings.rejection', { reason: l.rejectionReason })}</div> : null}
    </article>
  );
}

function ListingsInner() {
  const { t, te, lang } = useT();
  const can = useAuth((s) => s.can);
  const qc = useQueryClient();
  const params = useSearchParams();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState(params.get('status') ?? '');
  const [flagged, setFlagged] = useState(false);
  const [sellerId, setSellerId] = useState(params.get('sellerId') ?? '');
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);

  const list = useQuery({
    queryKey: ['listings', { dq, status, flagged, sellerId, page }],
    queryFn: () => api<Paginated<AdminListing>>('/admin/listings', { query: { q: dq, status, flagged: flagged || undefined, sellerId: sellerId || undefined, page, limit: 12 } }),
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
      {sellerId ? (
        <div className="mb-3 flex items-center gap-2 rounded-2xl bg-primary-soft px-3.5 py-2.5 text-sm font-bold text-primary-dark">
          <span className="min-w-0 flex-1 truncate">{t('listings.filterSeller')}</span>
          <button type="button" onClick={() => { setSellerId(''); setPage(1); }} className="shrink-0 rounded-full bg-white px-3 py-1 text-xs font-extrabold shadow-sm active:scale-95">{t('listings.clearSeller')}</button>
        </div>
      ) : null}
      <Toolbar>
        <SearchField value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder={t('listings.search')} />
        <FilterSelect label={t('common.status')} allLabel={t('common.all')} value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={STATUSES.map((s) => ({ value: s, label: te('ListingStatus', s) }))} />
        <FilterToggle checked={flagged} onChange={(v) => { setFlagged(v); setPage(1); }} label={t('listings.onlyFlagged')} short={t('common.flagged')} />
      </Toolbar>

      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton />
      ) : list.data.items.length === 0 ? (
        <EmptyState title={t('common.noResult')} body={t('common.noResultBody')} />
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {list.data.items.map((l, i) => (
              <ListingCard key={l.id} l={l} index={i} lang={lang} busy={busyId === l.id} canApprove={can('listings.moderate')} onApprove={() => quick(l, 'approve')} />
            ))}
          </div>
          <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />
        </div>
      )}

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
