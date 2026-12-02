'use client';
import { useQuery } from '@tanstack/react-query';
import { Coins, Pencil, Plus, Save } from 'lucide-react';
import { useState } from 'react';
import { LocalizedInput, cleanLocalized } from '@/components/localized';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, InfoBox, ListSkeleton, Modal, PageHeader, Switch } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { useAuth } from '@/lib/store';
import type { CurrencyRow, Localized } from '@/lib/types';

export default function CurrenciesPage() {
  const { t, tl, lang } = useT();
  const can = useAuth((s) => s.can);
  const [edit, setEdit] = useState<null | { isNew: boolean; row: CurrencyRow }>(null);
  const list = useQuery({ queryKey: ['currencies-admin'], queryFn: () => api<CurrencyRow[]>('/admin/currencies') });
  const pivot = list.data?.find((c) => c.isPivot)?.code ?? 'EUR';

  return (
    <>
      <PageHeader title={t('currencies.title')} actions={can('currencies.manage') ? <Button icon={<Plus className="size-4" />} onClick={() => setEdit({ isNew: true, row: { code: '', names: {}, symbol: '', decimals: 0, isActive: true, isPivot: false, rateToPivot: null, rateUpdatedAt: null, rateSource: null } })}>{t('currencies.new')}</Button> : undefined} />
      <div className="mb-4"><InfoBox>{t('currencies.hint')}</InfoBox></div>
      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton rows={4} />
      ) : list.data.length === 0 ? (
        <EmptyState icon={<Coins className="size-9" />} title={t('common.noResult')} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.data.map((c) => (
            <CurrencyCard key={c.code} c={c} pivot={pivot} name={tl(c.names)} lang={lang} canEdit={can('currencies.manage')} onEdit={() => setEdit({ isNew: false, row: c })} />
          ))}
        </div>
      )}
      {edit ? <CurrencyModal isNew={edit.isNew} row={edit.row} onClose={() => setEdit(null)} /> : null}
    </>
  );
}

function CurrencyCard({ c, pivot, name, lang, canEdit, onEdit }: { c: CurrencyRow; pivot: string; name: string; lang: 'fr' | 'en' | 'pt'; canEdit: boolean; onEdit: () => void }) {
  const { t } = useT();
  const [rate, setRate] = useState(c.rateToPivot?.toString() ?? '');
  const save = useAction((r: number) => ({ path: `/admin/currencies/${c.code}/rate`, method: 'PUT', body: { rate: r, source: 'admin' } }), { invalidate: [['currencies-admin']], success: 'currencies.rateSaved' });
  const changed = rate !== (c.rateToPivot?.toString() ?? '') && Number(rate) > 0;
  return (
    <Card className={`anim-rise flex flex-col gap-3 ${c.isActive ? '' : 'opacity-60'}`}>
      <div className="flex items-center gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-lg font-extrabold text-primary-dark">{c.symbol}</span>
        <div className="min-w-0 flex-1">
          <div className="font-extrabold text-ink-strong">{c.code} <span className="font-semibold text-ink-soft">· {name}</span></div>
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {c.isPivot ? <Badge tone="success">{t('currencies.pivot')}</Badge> : null}
            {!c.isActive ? <Badge>{t('common.inactive')}</Badge> : null}
          </div>
        </div>
        {canEdit ? <Button small variant="ghost" icon={<Pencil className="size-4" />} onClick={onEdit}><span className="sr-only">{t('common.edit')}</span></Button> : null}
      </div>
      {c.isPivot ? (
        <div className="rounded-2xl bg-bg px-4 py-3 text-sm font-semibold text-ink-soft">1 {c.code} = 1 {c.code}</div>
      ) : (
        <div className="space-y-2">
          <Field label={t('currencies.rate', { pivot })}>
            <div className="flex gap-2">
              <Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value.replace(',', '.'))} disabled={!canEdit} placeholder={t('currencies.noRate')} />
              {canEdit ? <Button disabled={!changed} loading={save.isPending} icon={<Save className="size-4" />} onClick={() => save.mutate(Number(rate))}><span className="sr-only">{t('common.save')}</span></Button> : null}
            </div>
          </Field>
          <div className="text-xs font-semibold text-ink-soft">{c.rateUpdatedAt ? t('currencies.rateUpdated', { date: formatDate(c.rateUpdatedAt, lang, true) }) : t('currencies.noRate')}</div>
        </div>
      )}
    </Card>
  );
}

function CurrencyModal({ isNew, row, onClose }: { isNew: boolean; row: CurrencyRow; onClose: () => void }) {
  const { t } = useT();
  const [f, setF] = useState({ code: row.code, names: { ...row.names } as Localized, symbol: row.symbol, decimals: row.decimals, isActive: row.isActive });
  const save = useAction(() => ({ path: `/admin/currencies/${f.code.toUpperCase()}`, method: 'PUT', body: { name: cleanLocalized(f.names), symbol: f.symbol, decimals: Number(f.decimals), isActive: f.isActive } }), { invalidate: [['currencies-admin']], success: 'common.saved' });
  const valid = f.code.length === 3 && !!f.names.fr?.trim() && !!f.symbol.trim();
  return (
    <Modal title={isNew ? t('currencies.new') : t('currencies.edit')} onClose={onClose} footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button disabled={!valid} loading={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>{t('common.save')}</Button></>}>
      <div className="grid grid-cols-3 gap-3">
        <Field label={t('common.key')}><Input maxLength={3} disabled={!isNew} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field>
        <Field label={t('currencies.symbol')}><Input maxLength={8} value={f.symbol} onChange={(e) => setF({ ...f, symbol: e.target.value })} /></Field>
        <Field label={t('currencies.decimals')}><Input type="number" min={0} max={4} value={f.decimals} onChange={(e) => setF({ ...f, decimals: Number(e.target.value) })} /></Field>
      </div>
      <LocalizedInput label={t('common.name')} value={f.names} onChange={(names) => setF({ ...f, names })} required />
      <Switch checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} label={t('common.active')} />
    </Modal>
  );
}
