'use client';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Pencil, Plus, Rocket, X } from 'lucide-react';
import { useState } from 'react';
import { LocalizedInput, cleanLocalized } from '@/components/localized';
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Field, Input, ListSkeleton, Modal, PageHeader, Pagination, Segmented, Select, StatusBadge, Switch } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { useAuth } from '@/lib/store';
import type { Localized, Paginated, PromotionPlan, PromotionRow } from '@/lib/types';

export default function PromotionsPage() {
  const { t } = useT();
  const [tab, setTab] = useState<'requests' | 'plans'>('requests');
  return (
    <>
      <PageHeader title={t('promotions.title')} actions={<Segmented value={tab} onChange={setTab} options={[{ value: 'requests', label: t('promotions.tab.requests') }, { value: 'plans', label: t('promotions.tab.plans') }]} />} />
      {tab === 'requests' ? <Requests /> : <Plans />}
    </>
  );
}

function Requests() {
  const { t, te, tl, lang } = useT();
  const can = useAuth((s) => s.can);
  const qc = useQueryClient();
  const [status, setStatus] = useState('PENDING_PAYMENT');
  const [page, setPage] = useState(1);
  const [cancel, setCancel] = useState<PromotionRow | null>(null);
  const list = useQuery({
    queryKey: ['promotions', { status, page }],
    queryFn: () => api<Paginated<PromotionRow>>('/admin/promotions', { query: { status, page, limit: 12 } }),
    placeholderData: keepPreviousData,
  });
  const activate = useAction((id: string) => ({ path: `/admin/promotions/${id}/activate` }), { invalidate: [['promotions'], ['dashboard']], success: 'promotions.updated' });
  return (
    <>
      <div className="mb-4">
        <Segmented value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[
          { value: 'PENDING_PAYMENT', label: te('PromotionStatus', 'PENDING_PAYMENT') },
          { value: 'ACTIVE', label: te('PromotionStatus', 'ACTIVE') },
          { value: 'EXPIRED', label: te('PromotionStatus', 'EXPIRED') },
          { value: 'CANCELLED', label: te('PromotionStatus', 'CANCELLED') },
        ]} />
      </div>
      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton />
      ) : list.data.items.length === 0 ? (
        <EmptyState icon={<Rocket className="size-9" />} title={t('common.noResult')} body={t('common.noResultBody')} />
      ) : (
        <div className="space-y-3">
          <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            {list.data.items.map((p) => (
              <Card key={p.id} className="anim-rise flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <StatusBadge group="PromotionStatus" value={p.status} />
                  <Badge tone="primary">{te('PromotionType', p.plan.type)}</Badge>
                  {p.paymentMethod ? <Badge>{te('PaymentMethod', p.paymentMethod)}</Badge> : null}
                </div>
                <div className="min-w-0">
                  <div className="line-clamp-2 font-extrabold text-ink-strong">{p.listing.title}</div>
                  <div className="text-xs text-ink-soft">{p.listing.reference} · {p.user.displayName}</div>
                </div>
                <div className="flex items-center justify-between rounded-2xl bg-bg px-4 py-3 text-sm">
                  <span className="font-bold text-ink">{tl(p.plan.name)} · {t('promotions.days', { n: p.plan.durationDays })}</span>
                  <span className="font-extrabold text-primary-dark">{formatMoney(Number(p.plan.price), p.plan.currencyCode, lang)}</span>
                </div>
                <div className="text-xs font-semibold text-ink-soft">{formatDate(p.createdAt, lang, true)}{p.endsAt ? ` · ${t('promotions.until', { date: formatDate(p.endsAt, lang) })}` : ''}</div>
                {can('promotions.manage') && p.status === 'PENDING_PAYMENT' ? (
                  <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                    <Button small icon={<Check className="size-4" />} loading={activate.isPending && activate.variables === p.id} onClick={() => activate.mutate(p.id)}>{t('promotions.activate')}</Button>
                    <Button small variant="secondary" icon={<X className="size-4" />} onClick={() => setCancel(p)}>{t('promotions.cancel')}</Button>
                  </div>
                ) : null}
              </Card>
            ))}
          </div>
          <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />
        </div>
      )}
      {cancel ? (
        <ConfirmDialog title={t('promotions.cancel')} body={cancel.listing.title} onConfirm={() => api(`/admin/promotions/${cancel.id}/cancel`, { method: 'POST' }).then(() => qc.invalidateQueries({ queryKey: ['promotions'] }))} onClose={() => setCancel(null)} />
      ) : null}
    </>
  );
}

const EMPTY_PLAN = { key: '', type: 'FEATURED' as PromotionPlan['type'], name: {} as Localized, description: {} as Localized, durationDays: 7, price: 0, currencyCode: 'XOF', isActive: true, sortOrder: 0 };

function Plans() {
  const { t, te, tl, lang } = useT();
  const can = useAuth((s) => s.can);
  const [edit, setEdit] = useState<null | typeof EMPTY_PLAN & { id?: string }>(null);
  const list = useQuery({ queryKey: ['promo-plans'], queryFn: () => api<PromotionPlan[]>('/admin/promotions/plans') });
  return (
    <>
      {can('promotions.manage') ? <div className="mb-4"><Button icon={<Plus className="size-4" />} onClick={() => setEdit({ ...EMPTY_PLAN })}>{t('promotions.plan.new')}</Button></div> : null}
      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton rows={3} />
      ) : list.data.length === 0 ? (
        <EmptyState title={t('common.noResult')} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.data.map((p) => (
            <Card key={p.id} className="anim-rise flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <Badge tone="primary">{te('PromotionType', p.type)}</Badge>
                <Badge tone={p.isActive ? 'success' : 'neutral'}>{p.isActive ? t('common.active') : t('common.inactive')}</Badge>
                <Button small variant="ghost" className="ml-auto" icon={<Pencil className="size-4" />} onClick={() => setEdit({ ...p, price: Number(p.price), description: p.description ?? {} })}><span className="sr-only">{t('common.edit')}</span></Button>
              </div>
              <div className="font-extrabold text-ink-strong">{tl(p.name)}</div>
              {p.description ? <p className="text-sm text-ink-soft">{tl(p.description)}</p> : null}
              <div className="mt-1 flex items-center justify-between text-sm font-bold">
                <span className="text-ink-soft">{t('promotions.days', { n: p.durationDays })}</span>
                <span className="text-lg font-extrabold text-primary-dark">{formatMoney(Number(p.price), p.currencyCode, lang)}</span>
              </div>
              <div className="text-[11px] font-semibold text-muted">{p.key}</div>
            </Card>
          ))}
        </div>
      )}
      {edit ? <PlanModal plan={edit} onClose={() => setEdit(null)} /> : null}
    </>
  );
}

function PlanModal({ plan, onClose }: { plan: typeof EMPTY_PLAN & { id?: string }; onClose: () => void }) {
  const { t, te } = useT();
  const [f, setF] = useState(plan);
  const isNew = !plan.id;
  const save = useAction((v: typeof EMPTY_PLAN) => ({
    path: '/admin/promotions/plans',
    method: 'PUT',
    body: { key: v.key, type: v.type, name: cleanLocalized(v.name), description: cleanLocalized(v.description), durationDays: Number(v.durationDays), price: Number(v.price), currencyCode: v.currencyCode.toUpperCase(), isActive: v.isActive, sortOrder: Number(v.sortOrder) },
  }), { invalidate: [['promo-plans']], success: 'common.saved' });
  const valid = /^[a-z0-9_-]{2,40}$/.test(f.key) && !!f.name.fr?.trim() && f.currencyCode.length === 3 && Number(f.durationDays) >= 1;
  return (
    <Modal title={isNew ? t('promotions.plan.new') : t('promotions.plan.edit')} onClose={onClose} wide footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button disabled={!valid} loading={save.isPending} onClick={() => save.mutate(f, { onSuccess: onClose })}>{t('common.save')}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('common.key')} hint="a-z 0-9 _ -"><Input value={f.key} disabled={!isNew} onChange={(e) => setF({ ...f, key: e.target.value.toLowerCase() })} /></Field>
        <Field label={t('promotions.plan.type')}>
          <Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as typeof f.type })}>
            {(['FEATURED', 'BUMP', 'URGENT'] as const).map((x) => <option key={x} value={x}>{te('PromotionType', x)}</option>)}
          </Select>
        </Field>
        <Field label={t('promotions.plan.duration')}><Input type="number" min={1} value={f.durationDays} onChange={(e) => setF({ ...f, durationDays: Number(e.target.value) })} /></Field>
        <Field label={t('promotions.plan.price')}><Input type="number" min={0} step="any" value={f.price} onChange={(e) => setF({ ...f, price: Number(e.target.value) })} /></Field>
        <Field label={t('promotions.plan.currency')}><Input maxLength={3} value={f.currencyCode} onChange={(e) => setF({ ...f, currencyCode: e.target.value.toUpperCase() })} /></Field>
        <Field label={t('common.order')}><Input type="number" value={f.sortOrder} onChange={(e) => setF({ ...f, sortOrder: Number(e.target.value) })} /></Field>
      </div>
      <LocalizedInput label={t('promotions.plan.name')} value={f.name} onChange={(name) => setF({ ...f, name })} required />
      <LocalizedInput label={t('promotions.plan.description')} value={f.description} onChange={(description) => setF({ ...f, description })} multiline />
      <Switch checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} label={t('common.active')} />
    </Modal>
  );
}
