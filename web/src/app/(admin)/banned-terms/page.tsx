'use client';
import { useQuery } from '@tanstack/react-query';
import { Plus, ShieldBan, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Input, InfoBox, ListSkeleton, PageHeader, Select, Switch } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { useAuth } from '@/lib/store';
import type { BannedTerm } from '@/lib/types';

export default function BannedTermsPage() {
  const { t, te } = useT();
  const can = useAuth((s) => s.can);
  const [term, setTerm] = useState('');
  const [action, setAction] = useState<'FLAG' | 'REJECT'>('FLAG');
  const [del, setDel] = useState<BannedTerm | null>(null);
  const list = useQuery({ queryKey: ['banned-terms'], queryFn: () => api<BannedTerm[]>('/admin/banned-terms') });
  const upsert = useAction((v: { term: string; action: string; isActive: boolean }) => ({ path: '/admin/banned-terms', body: v }), { invalidate: [['banned-terms']], success: 'terms.added' });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!term.trim()) return;
    upsert.mutate({ term: term.trim(), action, isActive: true }, { onSuccess: () => setTerm('') });
  }

  return (
    <>
      <PageHeader title={t('terms.title')} />
      <div className="mb-4"><InfoBox>{t('terms.hint')}</InfoBox></div>
      {can('banned_terms.manage') ? (
        <form onSubmit={submit} className="mb-5 flex flex-col gap-3 sm:flex-row">
          <Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t('terms.term')} className="sm:flex-1" />
          <Select value={action} onChange={(e) => setAction(e.target.value as 'FLAG' | 'REJECT')} className="sm:w-56">
            <option value="FLAG">{t('terms.action.FLAG')}</option>
            <option value="REJECT">{t('terms.action.REJECT')}</option>
          </Select>
          <Button type="submit" icon={<Plus className="size-4" />} loading={upsert.isPending} disabled={!term.trim()}>{t('common.add')}</Button>
        </form>
      ) : null}
      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton rows={4} />
      ) : list.data.length === 0 ? (
        <EmptyState icon={<ShieldBan className="size-9" />} title={t('common.noResult')} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.data.map((b) => (
            <Card key={b.id} className={`anim-rise flex items-center gap-3 !p-4 ${b.isActive ? '' : 'opacity-60'}`}>
              <div className="min-w-0 flex-1">
                <div className="truncate font-extrabold text-ink-strong">{b.term}</div>
                <Badge tone={b.action === 'REJECT' ? 'danger' : 'warning'} className="mt-1">{te('terms.action', b.action)}</Badge>
              </div>
              {can('banned_terms.manage') ? (
                <>
                  <Switch checked={b.isActive} onChange={(v) => upsert.mutate({ term: b.term, action: b.action, isActive: v })} />
                  <Button small variant="ghost" className="text-danger-dark" icon={<Trash2 className="size-4" />} onClick={() => setDel(b)}><span className="sr-only">{t('common.delete')}</span></Button>
                </>
              ) : null}
            </Card>
          ))}
        </div>
      )}
      {del ? <ConfirmDialog title={t('common.delete')} body={`« ${del.term} » — ${t('common.confirmDelete')}`} onConfirm={() => api(`/admin/banned-terms/${del.id}`, { method: 'DELETE' }).then(() => list.refetch())} onClose={() => setDel(null)} /> : null}
    </>
  );
}
