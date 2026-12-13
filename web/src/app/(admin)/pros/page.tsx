'use client';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, BadgeCheck, Check, ChevronDown, ChevronUp, Image as ImageIcon, MapPin, ShieldAlert, Star, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import { Avatar, Badge, Button, EmptyState, ErrorState, Field, FilterSelect, FilterToggle, Input, ListSkeleton, Modal, PageHeader, Pagination, ReasonDialog, SearchField, Toolbar, cn } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useDebounced } from '@/lib/hooks';
import { useAuth } from '@/lib/store';
import type { AdminProList, AdminProRow, AdminTrade, ProProfileStatus } from '@/lib/types';

const STATUSES: ProProfileStatus[] = ['PENDING_REVIEW', 'PUBLISHED', 'PAUSED', 'REJECTED', 'SUSPENDED', 'DRAFT'];
const TONE: Record<ProProfileStatus, 'success' | 'warning' | 'danger' | 'neutral' | 'info'> = {
  PUBLISHED: 'success', PENDING_REVIEW: 'warning', REJECTED: 'danger', SUSPENDED: 'danger', PAUSED: 'neutral', DRAFT: 'neutral',
};
const ACCENT: Record<ProProfileStatus, string> = {
  PUBLISHED: 'from-success to-success-dark', PENDING_REVIEW: 'from-warning to-[#e8a02b]', REJECTED: 'from-danger to-danger-dark',
  SUSPENDED: 'from-danger to-danger-dark', PAUSED: 'from-segment to-muted', DRAFT: 'from-segment to-muted',
};

/** Modération des fiches artisans : valider, refuser (avec motif), suspendre, mettre à la une. Tout se fait depuis la carte, sur mobile comme sur grand écran. */
export default function ProsAdminPage() {
  const { t, te, tl, lang } = useT();
  const can = useAuth((s) => s.can);
  const qc = useQueryClient();
  const canMod = can('pros.moderate');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string>('PENDING_REVIEW');
  const [tradeId, setTradeId] = useState('');
  const [flagged, setFlagged] = useState(false);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ kind: 'reject' | 'suspend' | 'feature'; row: AdminProRow } | null>(null);
  const [days, setDays] = useState('7');
  const dq = useDebounced(q);

  const trades = useQuery({ queryKey: ['trades'], queryFn: () => api<AdminTrade[]>('/admin/trades'), enabled: can('trades.manage') });
  const list = useQuery({
    queryKey: ['pros-admin', { dq, status, tradeId, flagged, page }],
    queryFn: () => api<AdminProList>('/admin/pros', { query: { q: dq || undefined, status: status || undefined, tradeId: tradeId || undefined, flagged: flagged || undefined, page, limit: 12 } }),
    placeholderData: keepPreviousData,
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['pros-admin'] });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
  };
  const run = async (id: string, action: 'approve' | 'reject' | 'suspend' | 'feature', body: Record<string, unknown> = {}) => {
    await api(`/admin/pros/${id}/${action}`, { method: 'POST', body });
    refresh();
  };
  const quickApprove = async (r: AdminProRow) => {
    setBusy(r.id);
    try { await run(r.id, 'approve'); } finally { setBusy(null); }
  };

  const counts = list.data?.counts ?? {};

  return (
    <>
      <PageHeader title={t('pros.title')} subtitle={t('pros.subtitle')} />

      {/* onglets par statut avec compteurs */}
      <div className="-mx-3 mb-3 flex snap-x gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {[{ v: '', n: Object.values(counts).reduce((a, b) => a + (b ?? 0), 0) }, ...STATUSES.map((s) => ({ v: s as string, n: counts[s] ?? 0 }))].map((s) => (
          <button
            key={s.v || 'all'}
            onClick={() => { setStatus(s.v); setPage(1); }}
            className={cn('flex shrink-0 snap-start items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-bold transition', status === s.v ? 'border-primary bg-primary text-white shadow-md' : 'border-line bg-white text-ink hover:border-primary/40')}
          >
            {s.v ? te('ProProfileStatus', s.v) : t('pros.allStatuses')}
            <span className={cn('rounded-full px-1.5 text-xs', status === s.v ? 'bg-white/25' : 'bg-bg text-ink-soft')}>{s.n}</span>
          </button>
        ))}
      </div>

      <Toolbar>
        <SearchField value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder={t('pros.search')} />
        {trades.data ? (
          <FilterSelect label={t('pros.trade')} allLabel={t('common.all')} value={tradeId} onChange={(v) => { setTradeId(v); setPage(1); }} options={trades.data.filter((x) => x.parentId).map((x) => ({ value: x.id, label: tl(x.name) }))} />
        ) : null}
        <FilterToggle checked={flagged} onChange={(v) => { setFlagged(v); setPage(1); }} label={t('pros.onlyFlagged')} short={t('common.flagged')} />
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
            {list.data.items.map((r, i) => {
              const expanded = open === r.id;
              const featured = r.featuredUntil && new Date(r.featuredUntil) > new Date();
              return (
                <article key={r.id} className="surface anim-rise relative min-w-0 overflow-hidden !rounded-[22px] !p-0" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                  <span className={cn('absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b', ACCENT[r.status])} aria-hidden />
                  <div className="space-y-2.5 p-3 pl-4 sm:p-4 sm:pl-5">
                    <div className="flex items-start gap-3">
                      <Avatar name={r.user.displayName} src={r.user.avatarUrl} size={46} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={TONE[r.status]}>{te('ProProfileStatus', r.status)}</Badge>
                          <Badge>{tl(r.trade.name)}</Badge>
                          {r.isFlagged ? <Badge tone="danger"><AlertTriangle className="size-3.5" /></Badge> : null}
                          {featured ? <Badge tone="info"><Sparkles className="size-3.5" /></Badge> : null}
                        </div>
                        <h3 className="mt-1 line-clamp-2 text-[15px] font-extrabold leading-snug text-ink-strong">{r.businessName || r.user.displayName}</h3>
                        <p className="line-clamp-2 text-sm font-semibold text-ink">{r.headline}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-ink-soft">
                      <span className="flex items-center gap-1"><MapPin className="size-3.5" />{r.city?.name ?? r.countryCode}</span>
                      <span className="flex items-center gap-1"><ImageIcon className="size-3.5" />{r.photos}</span>
                      <span className="flex items-center gap-1"><Star className="size-3.5 text-warning" />{r.rating.count ? `${r.rating.average} (${r.rating.count})` : t('pros.noRating')}</span>
                      <span>{t('pros.by', { name: r.user.email })}</span>
                    </div>
                    <p className="text-xs font-semibold text-ink-soft">{t('pros.stats', { requests: r.requests, hired: r.hired, photos: r.photos })}</p>

                    {r.awaitingIdentity ? <Badge tone="warning"><ShieldAlert className="size-3.5" />{t('pros.awaitingIdentity')}</Badge> : null}
                    {featured ? <p className="text-xs font-bold text-primary-dark">{t('pros.featuredUntil', { date: formatDate(r.featuredUntil!, lang) })}</p> : null}
                    {r.isFlagged && r.flagReasons.length ? <p className="rounded-xl bg-danger-soft px-3 py-2 text-xs font-semibold text-danger-dark">{t('pros.flagReasons', { reasons: r.flagReasons.join(', ') })}</p> : null}
                    {r.rejectionReason ? <p className="rounded-xl bg-danger-soft px-3 py-2 text-xs font-semibold text-danger-dark">{t('pros.rejectionReason', { reason: r.rejectionReason })}</p> : null}

                    <button type="button" onClick={() => setOpen(expanded ? null : r.id)} className="flex items-center gap-1 text-xs font-extrabold text-primary-dark">
                      {expanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}{expanded ? t('pros.showLess') : t('pros.showMore')}
                    </button>
                    {expanded ? <p className="whitespace-pre-line rounded-xl bg-bg px-3 py-2.5 text-sm text-ink">{r.about}</p> : null}
                  </div>

                  {canMod ? (
                    <div className="flex flex-wrap items-center gap-2 border-t border-line bg-bg/60 px-3 py-2 pl-4 sm:px-4 sm:pl-5">
                      {['PENDING_REVIEW', 'REJECTED', 'SUSPENDED'].includes(r.status) ? (
                        <Button small loading={busy === r.id} icon={<Check className="size-4" />} onClick={() => quickApprove(r)}>{t('pros.approve')}</Button>
                      ) : null}
                      {['PENDING_REVIEW', 'PUBLISHED', 'PAUSED'].includes(r.status) ? (
                        <Button small variant="secondary" icon={<X className="size-4" />} onClick={() => setDialog({ kind: r.status === 'PENDING_REVIEW' ? 'reject' : 'suspend', row: r })}>{r.status === 'PENDING_REVIEW' ? t('pros.reject') : t('pros.suspend')}</Button>
                      ) : null}
                      {r.status === 'PUBLISHED' ? (
                        <Button small variant="secondary" icon={<BadgeCheck className="size-4" />} onClick={() => { setDays(featured ? '0' : '7'); setDialog({ kind: 'feature', row: r }); }}>{featured ? t('pros.unfeature') : t('pros.feature')}</Button>
                      ) : null}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
          <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />
        </div>
      )}

      {dialog && dialog.kind !== 'feature' ? (
        <ReasonDialog
          title={dialog.kind === 'reject' ? t('pros.rejectTitle') : t('pros.suspendTitle')}
          body={dialog.kind === 'reject' ? t('pros.rejectBody') : t('pros.suspendBody')}
          confirmLabel={dialog.kind === 'reject' ? t('pros.reject') : t('pros.suspend')}
          onClose={() => setDialog(null)}
          onSubmit={(reason) => run(dialog.row.id, dialog.kind as 'reject' | 'suspend', { reason })}
        />
      ) : null}

      {dialog?.kind === 'feature' ? (
        <Modal
          title={t('pros.featureTitle')}
          onClose={() => setDialog(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setDialog(null)}>{t('common.cancel')}</Button>
              <Button onClick={async () => { await run(dialog.row.id, 'feature', { days: Number(days) || 0 }); setDialog(null); }}>{t('common.confirm')}</Button>
            </>
          }
        >
          <Field label={t('pros.featureDays')} hint={t('pros.featureHint')}>
            <Input type="number" inputMode="numeric" min={0} max={365} value={days} onChange={(e) => setDays(e.target.value)} />
          </Field>
        </Modal>
      ) : null}
    </>
  );
}
