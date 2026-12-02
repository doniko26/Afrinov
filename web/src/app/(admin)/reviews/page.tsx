'use client';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Eye, EyeOff, Star } from 'lucide-react';
import { useState } from 'react';
import { FilterSelect, Avatar, Badge, Button, Card, EmptyState, ErrorState, ListSkeleton, PageHeader, Pagination } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { useAuth } from '@/lib/store';
import type { AdminReview, Paginated } from '@/lib/types';

function Stars({ n }: { n: number }) {
  return (
    <span className="inline-flex gap-0.5" aria-label={`${n}/5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={i <= n ? 'size-4 fill-warning text-warning' : 'size-4 text-segment'} />
      ))}
    </span>
  );
}

export default function ReviewsPage() {
  const { t, te, lang } = useT();
  const can = useAuth((s) => s.can);
  const [hidden, setHidden] = useState<'' | 'true' | 'false'>('');
  const [page, setPage] = useState(1);
  const list = useQuery({
    queryKey: ['reviews', { hidden, page }],
    queryFn: () => api<Paginated<AdminReview>>('/admin/reviews', { query: { hidden, page, limit: 12 } }),
    placeholderData: keepPreviousData,
  });
  const toggle = useAction((v: { id: string; hidden: boolean }) => ({ path: `/admin/reviews/${v.id}/visibility`, method: 'PATCH', body: { hidden: v.hidden } }), { invalidate: [['reviews']], success: 'reviews.updated' });

  return (
    <>
      <PageHeader title={t('reviews.title')} actions={
        <FilterSelect label={t('reviews.visibility')} allLabel={t('common.all')} value={hidden} onChange={(v) => { setHidden(v as '' | 'true' | 'false'); setPage(1); }} options={[
          { value: 'false', label: t('reviews.visible') },
          { value: 'true', label: t('reviews.hidden') },
        ]} />
      } />
      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton />
      ) : list.data.items.length === 0 ? (
        <EmptyState title={t('common.noResult')} body={t('common.noResultBody')} />
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {list.data.items.map((r) => (
              <Card key={r.id} className="anim-rise flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <Avatar name={r.author.displayName} src={r.author.avatarUrl} size={42} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-extrabold text-ink-strong">{r.author.displayName}</div>
                    <div className="truncate text-xs text-ink-soft">{t('reviews.about', { name: r.target.displayName })} · {formatDate(r.createdAt, lang)}</div>
                  </div>
                  <Badge tone={r.isHidden ? 'danger' : 'neutral'}>{r.isHidden ? t('reviews.hidden') : te('ReviewContext', r.context)}</Badge>
                </div>
                <Stars n={r.rating} />
                <p className={`break-words text-sm leading-relaxed ${r.comment ? 'text-ink' : 'italic text-muted'}`}>{r.comment ?? t('reviews.noComment')}</p>
                {r.listing ? <div className="truncate text-xs font-semibold text-ink-soft">{r.listing.title}</div> : null}
                {can('reviews.moderate') ? (
                  <div className="border-t border-line pt-3">
                    <Button small variant={r.isHidden ? 'soft' : 'secondary'} loading={toggle.isPending && toggle.variables?.id === r.id} icon={r.isHidden ? <Eye className="size-4" /> : <EyeOff className="size-4" />} onClick={() => toggle.mutate({ id: r.id, hidden: !r.isHidden })}>
                      {r.isHidden ? t('reviews.unhide') : t('reviews.hide')}
                    </Button>
                  </div>
                ) : null}
              </Card>
            ))}
          </div>
          <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />
        </div>
      )}
    </>
  );
}
