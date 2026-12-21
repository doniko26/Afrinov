'use client';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Eye, ExternalLink, MessageSquare, Star, Trash2, User, FileText, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, FilterSelect, ListSkeleton, PageHeader, Pagination, ReasonDialog, StatusBadge, Toolbar } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useAuth } from '@/lib/store';
import type { Paginated, Report } from '@/lib/types';

const TARGET_ICON = { LISTING: FileText, USER: User, MESSAGE: MessageSquare, REVIEW: Star } as const;

export default function ReportsPage() {
  const { t, te, lang } = useT();
  const can = useAuth((s) => s.can);
  const qc = useQueryClient();
  const [status, setStatus] = useState('OPEN');
  const [targetType, setTargetType] = useState('');
  const [page, setPage] = useState(1);
  const [closing, setClosing] = useState<{ r: Report; status: 'RESOLVED' | 'DISMISSED' } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Report | null>(null);

  const list = useQuery({
    queryKey: ['reports', { status, targetType, page }],
    queryFn: () => api<Paginated<Report>>('/admin/reports', { query: { status, targetType, page, limit: 12 } }),
    placeholderData: keepPreviousData,
  });

  const update = (id: string, body: { status: string; resolution?: string }) =>
    api(`/admin/reports/${id}`, { method: 'PATCH', body }).then(() => {
      qc.invalidateQueries({ queryKey: ['reports'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    });

  return (
    <>
      <PageHeader title={t('reports.title')} />
      <Toolbar>
        <FilterSelect
          className="!max-w-none !flex-1 sm:!flex-none"
          label={t('common.status')}
          allLabel={t('common.all')}
          value={status}
          onChange={(v) => { setStatus(v); setPage(1); }}
          options={(['OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED'] as const).map((x) => ({ value: x, label: te('ReportStatus', x) }))}
        />
        <FilterSelect
          className="!max-w-none !flex-1 sm:!flex-none"
          label={t('reports.target')}
          allLabel={t('common.all')}
          value={targetType}
          onChange={(v) => { setTargetType(v); setPage(1); }}
          options={(['LISTING', 'USER', 'MESSAGE', 'REVIEW'] as const).map((x) => ({ value: x, label: te('ReportTarget', x) }))}
        />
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
            {list.data.items.map((r) => {
              const Icon = TARGET_ICON[r.targetType];
              const active = r.status === 'OPEN' || r.status === 'IN_REVIEW';
              return (
                <Card key={r.id} className="anim-rise flex flex-col gap-3">
                  <div className="flex items-start gap-3">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-danger-soft text-danger-dark"><Icon className="size-5" /></span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone="danger">{te('ReportReason', r.reason)}</Badge>
                        <Badge>{te('ReportTarget', r.targetType)}</Badge>
                        <StatusBadge group="ReportStatus" value={r.status} />
                      </div>
                      <div className="mt-1 text-xs text-ink-soft">{t('reports.by', { name: r.reporter.displayName })} · {formatDate(r.createdAt, lang, true)}</div>
                    </div>
                  </div>

                  {r.details ? <p className="rounded-2xl bg-bg p-3 text-sm leading-relaxed text-ink">{r.details}</p> : null}

                  <div className="space-y-1 rounded-2xl border border-line p-3 text-sm">
                    {r.listing ? <div className="font-bold text-ink-strong">{r.listing.title} <span className="font-semibold text-ink-soft">({r.listing.reference})</span> <StatusBadge group="ListingStatus" value={r.listing.status} /></div> : null}
                    {r.reportedUser ? <div className="font-bold text-ink-strong">{r.reportedUser.displayName} <StatusBadge group="UserStatus" value={r.reportedUser.status} /></div> : null}
                    {r.message ? <div><div className="text-xs font-extrabold uppercase text-ink-soft">{t('reports.message')}</div><div className="break-words text-ink">{r.message.body ?? '—'}</div></div> : null}
                    {r.review ? <div><div className="text-xs font-extrabold uppercase text-ink-soft">{t('reports.review')}</div><div className="break-words text-ink">{'★'.repeat(r.review.rating)} {r.review.comment ?? t('reviews.noComment')}</div></div> : null}
                  </div>

                  {r.resolution ? <div className="rounded-xl bg-success-soft px-3 py-2 text-xs font-semibold text-success-dark">{r.resolution}</div> : null}

                  {/* annonce signalée : l'ouvrir, ou la supprimer d'un geste (le signalement est alors clôturé) */}
                  {r.listing && active ? (
                    <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                      <Link href={`/listings/${r.listing.id}`} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary-soft px-3 text-sm font-extrabold text-primary-dark transition active:scale-95">
                        <ExternalLink className="size-4" /> {t('reports.viewListing')}
                      </Link>
                      {can('listings.delete') ? (
                        <Button small variant="danger" icon={<Trash2 className="size-4" />} onClick={() => setDeleting(r)}>{t('reports.deleteListing')}</Button>
                      ) : null}
                    </div>
                  ) : null}

                  {can('reports.handle') && active ? (
                    <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                      {r.status === 'OPEN' ? (
                        <Button small variant="soft" loading={busy === r.id} icon={<Eye className="size-4" />} onClick={async () => { setBusy(r.id); try { await update(r.id, { status: 'IN_REVIEW' }); } finally { setBusy(null); } }}>{t('reports.takeCharge')}</Button>
                      ) : null}
                      <Button small icon={<Check className="size-4" />} onClick={() => setClosing({ r, status: 'RESOLVED' })}>{t('reports.resolve')}</Button>
                      <Button small variant="secondary" icon={<XCircle className="size-4" />} onClick={() => setClosing({ r, status: 'DISMISSED' })}>{t('reports.dismiss')}</Button>
                    </div>
                  ) : null}
                </Card>
              );
            })}
          </div>
          <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />
        </div>
      )}

      {deleting?.listing ? (
        <ConfirmDialog
          title={t('reports.deleteListing')}
          body={t('reports.deleteListingBody', { title: deleting.listing.title })}
          onConfirm={() =>
            api(`/admin/listings/${deleting.listing!.id}`, { method: 'DELETE' }).then(async () => {
              await update(deleting.id, { status: 'RESOLVED', resolution: t('reports.listingDeleted') }).catch(() => undefined);
              qc.invalidateQueries({ queryKey: ['listings'] });
            })
          }
          onClose={() => setDeleting(null)}
        />
      ) : null}

      {closing ? (
        <ReasonDialog
          title={t('reports.resolveTitle')}
          label={t('reports.resolution')}
          required={false}
          tone="primary"
          confirmLabel={closing.status === 'RESOLVED' ? t('reports.resolve') : t('reports.dismiss')}
          onSubmit={(resolution) => update(closing.r.id, { status: closing.status, resolution: resolution || undefined })}
          onClose={() => setClosing(null)}
        />
      ) : null}
    </>
  );
}
