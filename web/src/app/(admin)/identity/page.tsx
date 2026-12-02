'use client';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Check, ImageOff, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Avatar, Badge, Button, Card, EmptyState, ErrorState, ListSkeleton, PageHeader, Pagination, ReasonDialog, Skeleton } from '@/components/ui';
import { useT } from '@/i18n';
import { api, fetchBlobUrl } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { useAuth } from '@/lib/store';
import type { IdentityDoc, Paginated } from '@/lib/types';

/** Les pièces d'identité sont protégées : on les télécharge avec le jeton puis on les affiche. */
function SecureImage({ docId, side, label, present }: { docId: string; side: 'front' | 'back' | 'selfie'; label: string; present: boolean }) {
  const { t } = useT();
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(!present);
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    if (!present) return;
    let url: string | null = null;
    let alive = true;
    fetchBlobUrl(`/admin/users/identity/${docId}/${side}`)
      .then((u) => {
        url = u;
        if (alive) setSrc(u);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [docId, side, present]);

  return (
    <div>
      <div className="mb-1.5 text-xs font-extrabold uppercase tracking-wide text-ink-soft">{label}</div>
      <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-2xl bg-blob">
        {failed ? (
          <div className="flex flex-col items-center gap-1 text-xs font-semibold text-muted">
            <ImageOff className="size-6" />
            {present ? t('identity.loadError') : t('identity.noFile')}
          </div>
        ) : src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={label} onClick={() => setZoom(true)} className="size-full cursor-zoom-in object-cover transition hover:scale-105" />
        ) : (
          <Skeleton className="size-full rounded-none" />
        )}
      </div>
      {zoom && src ? (
        <div className="fixed inset-0 z-[70] flex cursor-zoom-out items-center justify-center bg-black/80 p-4" onClick={() => setZoom(false)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={label} className="max-h-full max-w-full rounded-2xl object-contain" />
        </div>
      ) : null}
    </div>
  );
}

export default function IdentityPage() {
  const { t, lang } = useT();
  const can = useAuth((s) => s.can);
  const [page, setPage] = useState(1);
  const [rejecting, setRejecting] = useState<IdentityDoc | null>(null);
  const list = useQuery({
    queryKey: ['identity', page],
    queryFn: () => api<Paginated<IdentityDoc>>('/admin/users/identity/queue', { query: { page, limit: 10 } }),
    placeholderData: keepPreviousData,
  });
  const approve = useAction((id: string) => ({ path: `/admin/users/identity/${id}/decision`, body: { status: 'VERIFIED' } }), { invalidate: [['identity'], ['dashboard']], success: 'common.done' });

  return (
    <>
      <PageHeader title={t('identity.title')} />
      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton rows={3} />
      ) : list.data.items.length === 0 ? (
        <EmptyState title={t('identity.empty')} body={t('identity.emptyBody')} />
      ) : (
        <div className="space-y-4">
          {list.data.items.map((d) => (
            <Card key={d.id} className="anim-rise space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <Avatar name={d.user.displayName} size={44} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-extrabold text-ink-strong">{[d.user.firstName, d.user.lastName].filter(Boolean).join(' ') || d.user.displayName}</div>
                  <div className="truncate text-xs text-ink-soft">{d.user.email} · {t('identity.submitted', { date: formatDate(d.createdAt, lang, true) })}</div>
                </div>
                <Badge tone="primary">{d.type}</Badge>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <SecureImage docId={d.id} side="front" label={t('identity.front')} present={!!d.frontKey} />
                <SecureImage docId={d.id} side="back" label={t('identity.back')} present={!!d.backKey} />
                <SecureImage docId={d.id} side="selfie" label={t('identity.selfie')} present={!!d.selfieKey} />
              </div>
              {can('users.verify_identity') ? (
                <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                  <Button variant="secondary" icon={<X className="size-4" />} onClick={() => setRejecting(d)}>{t('identity.reject')}</Button>
                  <Button icon={<Check className="size-4" />} loading={approve.isPending && approve.variables === d.id} onClick={() => approve.mutate(d.id)}>{t('identity.approve')}</Button>
                </div>
              ) : null}
            </Card>
          ))}
          <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />
        </div>
      )}
      {rejecting ? (
        <ReasonDialog
          title={t('identity.rejectTitle')}
          confirmLabel={t('identity.reject')}
          onSubmit={(reason) =>
            api(`/admin/users/identity/${rejecting.id}/decision`, { method: 'POST', body: { status: 'REJECTED', reason } }).then(() => {
              // rafraîchit la file
              void list.refetch();
            })
          }
          onClose={() => setRejecting(null)}
        />
      ) : null}
    </>
  );
}
