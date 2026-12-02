'use client';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronDown, ScrollText } from 'lucide-react';
import { useState } from 'react';
import { Avatar, Card, EmptyState, ErrorState, Input, ListSkeleton, PageHeader, Pagination, Toolbar } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useDebounced } from '@/lib/hooks';
import type { AuditEntry, Paginated } from '@/lib/types';

export default function AuditPage() {
  const { t, lang } = useT();
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const dAction = useDebounced(action);
  const dEntity = useDebounced(entityType);
  const list = useQuery({
    queryKey: ['audit', { dAction, dEntity, page }],
    queryFn: () => api<Paginated<AuditEntry>>('/admin/audit-logs', { query: { action: dAction, entityType: dEntity, page, limit: 20 } }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <PageHeader title={t('audit.title')} />
      <Toolbar>
        <Input value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} placeholder={t('audit.action')} className="sm:w-64" />
        <Input value={entityType} onChange={(e) => { setEntityType(e.target.value); setPage(1); }} placeholder={t('audit.entity')} className="sm:w-56" />
      </Toolbar>
      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton />
      ) : list.data.items.length === 0 ? (
        <EmptyState icon={<ScrollText className="size-9" />} title={t('common.noResult')} body={t('common.noResultBody')} />
      ) : (
        <div className="space-y-2">
          {list.data.items.map((a) => {
            const isOpen = open === a.id;
            return (
              <Card key={a.id} onClick={() => setOpen(isOpen ? null : a.id)} className="anim-rise !p-3 sm:!p-4">
                <div className="flex items-center gap-3">
                  <Avatar name={a.actor?.displayName ?? 'S'} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="break-all text-sm font-extrabold text-ink-strong">{a.action}</div>
                    <div className="truncate text-xs text-ink-soft">{a.actor?.displayName ?? t('audit.system')}{a.entityType ? ` · ${a.entityType}` : ''} · {formatDate(a.createdAt, lang, true)}</div>
                  </div>
                  <ChevronDown className={`size-5 shrink-0 text-muted transition ${isOpen ? 'rotate-180' : ''}`} />
                </div>
                {isOpen ? (
                  <div className="mt-3 border-t border-line pt-3">
                    {a.entityId ? <div className="mb-1 break-all text-xs font-semibold text-ink-soft">ID : {a.entityId}{a.ip ? ` · IP ${a.ip}` : ''}</div> : null}
                    <div className="mb-1 text-xs font-extrabold uppercase text-ink-soft">{t('audit.metadata')}</div>
                    <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-bg p-3 text-xs text-ink">{JSON.stringify(a.metadata ?? {}, null, 2)}</pre>
                  </div>
                ) : null}
              </Card>
            );
          })}
          <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />
        </div>
      )}
    </>
  );
}
