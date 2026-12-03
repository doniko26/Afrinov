'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Pencil, Percent, Plus, Rocket, Tag, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Field, Input, ListSkeleton, Modal, PageHeader, Select, Switch } from '@/components/ui';
import { useT } from '@/i18n';
import { api, errorText } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { toast, useAuth } from '@/lib/store';
import type { PromoCodeRow } from '@/lib/types';

const KINDS: PromoCodeRow['kind'][] = ['PERCENT', 'FIXED', 'BOOST_CREDITS'];
const toDay = (iso: string | null) => (iso ? iso.slice(0, 10) : '');

export default function PromoCodesPage() {
  const { t, te, lang } = useT();
  const can = useAuth((s) => s.can);
  const qc = useQueryClient();
  const [edit, setEdit] = useState<PromoCodeRow | 'new' | null>(null);
  const [del, setDel] = useState<PromoCodeRow | null>(null);
  const list = useQuery({ queryKey: ['promo-codes'], queryFn: () => api<PromoCodeRow[]>('/admin/promo-codes') });
  const manage = can('promotions.manage');
  const valueLabel = (c: PromoCodeRow) => (c.kind === 'PERCENT' ? `-${c.value}%` : c.kind === 'FIXED' ? `-${formatMoney(c.value, c.currencyCode ?? 'XOF', lang)}` : t('promo.credits', { n: c.value }));

  return (
    <>
      <PageHeader title={t('promo.title')} subtitle={t('promo.subtitle')} actions={manage ? <Button small icon={<Plus className="size-4" />} onClick={() => setEdit('new')}>{t('promo.new')}</Button> : null} />
      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton />
      ) : list.data.length === 0 ? (
        <EmptyState icon={<Tag className="size-9" />} title={t('promo.empty')} body={t('promo.emptyBody')} action={manage ? <Button icon={<Plus className="size-4" />} onClick={() => setEdit('new')}>{t('promo.new')}</Button> : undefined} />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.data.map((c) => {
            const exhausted = c.maxUses != null && c.usedCount >= c.maxUses;
            const expired = c.endsAt != null && new Date(c.endsAt).getTime() < Date.now();
            const pct = c.maxUses ? Math.min(100, (c.usedCount / c.maxUses) * 100) : 0;
            return (
              <Card key={c.id} className="anim-rise flex flex-col gap-3 overflow-hidden">
                <div className="flex items-start gap-3">
                  <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-primary-dark text-white shadow-lg">
                    {c.kind === 'PERCENT' ? <Percent className="size-6" /> : c.kind === 'FIXED' ? <Tag className="size-6" /> : <Rocket className="size-6" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <button type="button" className="flex items-center gap-1.5 font-mono text-lg font-extrabold tracking-wide text-ink-strong" onClick={() => { void navigator.clipboard?.writeText(c.code); toast.success(t('promo.copied')); }}>
                      {c.code}<Copy className="size-3.5 text-ink-soft" />
                    </button>
                    <div className="text-sm font-extrabold text-primary-dark">{valueLabel(c)}</div>
                  </div>
                  <Badge tone={!c.isActive || expired || exhausted ? 'neutral' : 'success'}>{!c.isActive ? t('promo.state.off') : expired ? t('promo.state.expired') : exhausted ? t('promo.state.exhausted') : t('promo.state.on')}</Badge>
                </div>
                <div className="flex flex-wrap gap-1.5"><Badge tone="info">{te('PromoKind', c.kind)}</Badge><Badge>{t('promo.perUser', { n: c.perUserLimit })}</Badge></div>
                <div>
                  <div className="mb-1 flex justify-between text-xs font-bold text-ink-soft"><span>{t('promo.used')}</span><span>{c.usedCount}{c.maxUses ? ` / ${c.maxUses}` : ''}</span></div>
                  <div className="h-2 overflow-hidden rounded-full bg-bg"><div className="h-full rounded-full bg-gradient-to-r from-primary to-primary-dark transition-all" style={{ width: `${c.maxUses ? pct : c.usedCount > 0 ? 100 : 0}%` }} /></div>
                </div>
                {c.startsAt || c.endsAt ? <div className="text-xs font-semibold text-ink-soft">{c.startsAt ? formatDate(c.startsAt, lang) : '…'} → {c.endsAt ? formatDate(c.endsAt, lang) : '…'}</div> : null}
                {c.note ? <div className="text-xs text-ink-soft">{c.note}</div> : null}
                {manage ? (
                  <div className="flex gap-2 border-t border-line pt-3">
                    <Button small variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEdit(c)}>{t('common.edit')}</Button>
                    <Button small variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => setDel(c)}><span className="sr-only">{t('common.delete')}</span></Button>
                  </div>
                ) : null}
              </Card>
            );
          })}
        </div>
      )}
      {edit ? <CodeModal code={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={() => qc.invalidateQueries({ queryKey: ['promo-codes'] })} /> : null}
      {del ? <ConfirmDialog title={t('promo.delete')} body={del.code} onConfirm={() => api(`/admin/promo-codes/${del.id}`, { method: 'DELETE' }).then(() => qc.invalidateQueries({ queryKey: ['promo-codes'] }))} onClose={() => setDel(null)} /> : null}
    </>
  );
}

function CodeModal({ code, onClose, onSaved }: { code: PromoCodeRow | null; onClose: () => void; onSaved: () => void }) {
  const { t, te } = useT();
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    code: code?.code ?? '',
    kind: (code?.kind ?? 'PERCENT') as PromoCodeRow['kind'],
    value: code?.value ?? (10 as number | ''),
    currencyCode: code?.currencyCode ?? 'XOF',
    maxUses: code?.maxUses ?? ('' as number | ''),
    perUserLimit: code?.perUserLimit ?? 1,
    startsAt: toDay(code?.startsAt ?? null),
    endsAt: toDay(code?.endsAt ?? null),
    isActive: code?.isActive ?? true,
    note: code?.note ?? '',
  });
  const valid = /^[A-Za-z0-9_-]{3,30}$/.test(f.code) && f.value !== '' && Number(f.value) > 0 && (f.kind !== 'PERCENT' || Number(f.value) <= 100) && (f.kind !== 'FIXED' || f.currencyCode.length === 3);
  const submit = async () => {
    setBusy(true);
    try {
      await api('/admin/promo-codes', {
        method: 'PUT',
        body: {
          code: f.code.trim().toUpperCase(),
          kind: f.kind,
          value: Number(f.value),
          currencyCode: f.kind === 'FIXED' ? f.currencyCode.toUpperCase() : undefined,
          maxUses: f.maxUses === '' ? undefined : Number(f.maxUses),
          perUserLimit: Number(f.perUserLimit) || 1,
          startsAt: f.startsAt ? new Date(f.startsAt).toISOString() : undefined,
          endsAt: f.endsAt ? new Date(`${f.endsAt}T23:59:59`).toISOString() : undefined,
          isActive: f.isActive,
          note: f.note.trim() || undefined,
        },
      });
      toast.success(t('common.saved'));
      onSaved();
      onClose();
    } catch (e) {
      toast.error(errorText(e, t('common.error')));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={code ? t('promo.edit') : t('promo.new')} onClose={onClose} footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button disabled={!valid} loading={busy} onClick={submit}>{t('common.save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('promo.field.code')} hint={t('promo.field.codeHint')}><Input maxLength={30} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} className="font-mono" /></Field>
        <Field label={t('promo.field.kind')}>
          <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as PromoCodeRow['kind'] })}>
            {KINDS.map((k) => <option key={k} value={k}>{te('PromoKind', k)}</option>)}
          </Select>
        </Field>
        <Field label={f.kind === 'PERCENT' ? t('promo.field.percent') : f.kind === 'FIXED' ? t('promo.field.amount') : t('promo.field.creditsN')}>
          <Input type="number" min={0} step="any" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value === '' ? '' : Number(e.target.value) })} />
        </Field>
        {f.kind === 'FIXED' ? <Field label={t('promotions.plan.currency')}><Input maxLength={3} value={f.currencyCode} onChange={(e) => setF({ ...f, currencyCode: e.target.value.toUpperCase() })} /></Field> : null}
        <Field label={t('promo.field.maxUses')} hint={t('promo.field.maxUsesHint')}><Input type="number" min={1} value={f.maxUses} onChange={(e) => setF({ ...f, maxUses: e.target.value === '' ? '' : Number(e.target.value) })} /></Field>
        <Field label={t('promo.field.perUser')}><Input type="number" min={1} value={f.perUserLimit} onChange={(e) => setF({ ...f, perUserLimit: Number(e.target.value) })} /></Field>
        <Field label={t('promo.field.start')}><Input type="date" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></Field>
        <Field label={t('promo.field.end')}><Input type="date" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field>
      </div>
      <Field label={t('promo.field.note')}><Input maxLength={200} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      <Switch checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} label={t('common.active')} />
    </Modal>
  );
}
