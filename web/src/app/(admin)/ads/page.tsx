'use client';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ImagePlus, MousePointerClick, Eye, Pencil, Plus, Trash2, Megaphone, User, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Field, FilterSelect, Input, ListSkeleton, Modal, PageHeader, Pagination, ReasonDialog, Select, StatusBadge, Switch, Textarea, Toolbar } from '@/components/ui';
import { useT } from '@/i18n';
import { api, errorText } from '@/lib/api';
import { formatDate, formatMoney, formatNumber } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { useAuth, toast } from '@/lib/store';
import type { AdPlacement, AdRow, Paginated } from '@/lib/types';

const PLACEMENTS: AdPlacement[] = ['HOME_TOP', 'SEARCH_TOP', 'LISTING_BOTTOM', 'FEED_INLINE'];
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function adState(a: AdRow): 'live' | 'scheduled' | 'ended' | 'inactive' {
  const now = Date.now();
  if (!a.isActive) return 'inactive';
  if (new Date(a.endsAt).getTime() < now) return 'ended';
  if (new Date(a.startsAt).getTime() > now) return 'scheduled';
  return 'live';
}
const STATE_TONE = { live: 'success', scheduled: 'info', ended: 'neutral', inactive: 'warning' } as const;

export default function AdsPage() {
  const { t, te, lang } = useT();
  const can = useAuth((s) => s.can);
  const qc = useQueryClient();
  const [state, setState] = useState('');
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<AdRow | 'new' | null>(null);
  const [del, setDel] = useState<AdRow | null>(null);
  const [rejectAd, setRejectAd] = useState<AdRow | null>(null);
  const list = useQuery({
    queryKey: ['ads', { state, page }],
    queryFn: () => api<Paginated<AdRow>>('/admin/ads', { query: { page, limit: 12, state: state || undefined } }),
    placeholderData: keepPreviousData,
  });
  const manage = can('promotions.manage');
  const approve = useAction((a: AdRow) => ({ path: `/admin/ads/${a.id}/approve` }), { invalidate: [['ads']], success: 'ads.approved' });
  return (
    <>
      <PageHeader title={t('ads.title')} subtitle={t('ads.subtitle')} actions={manage ? <Button small icon={<Plus className="size-4" />} onClick={() => setEdit('new')}>{t('ads.new')}</Button> : null} />
      <Toolbar>
        <FilterSelect className="!max-w-none !flex-1 sm:!flex-none" label={t('ads.state')} value={state} onChange={(v) => { setState(v); setPage(1); }} allLabel={t('common.all')} options={(['pending', 'live', 'scheduled', 'ended', 'inactive'] as const).map((x) => ({ value: x, label: t(`ads.state.${x}` as const) }))} />
      </Toolbar>
      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton />
      ) : list.data.items.length === 0 ? (
        <EmptyState icon={<Megaphone className="size-9" />} title={t('ads.empty')} body={t('ads.emptyBody')} action={manage ? <Button icon={<Plus className="size-4" />} onClick={() => setEdit('new')}>{t('ads.new')}</Button> : undefined} />
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {list.data.items.map((a) => {
              const st = adState(a);
              const ctr = a.impressions > 0 ? (a.clicks / a.impressions) * 100 : 0;
              return (
                <Card key={a.id} className="anim-rise flex flex-col gap-3 !p-0 overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={a.imageUrl} alt={a.title} className="aspect-[16/6] w-full object-cover" />
                  <div className="flex flex-col gap-3 p-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {a.status !== 'ACTIVE' ? <StatusBadge group="AdStatus" value={a.status} /> : <Badge tone={STATE_TONE[st]}>{t(`ads.state.${st}` as const)}</Badge>}
                      <Badge tone="primary">{te('AdPlacement', a.placement)}</Badge>
                      {a.countryCode ? <Badge>{a.countryCode}</Badge> : null}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate font-extrabold text-ink-strong">{a.title}</div>
                      <div className="truncate text-xs text-ink-soft">{a.advertiser}{a.contact ? ` · ${a.contact}` : ''}</div>
                      {a.owner ? <div className="mt-1 inline-flex max-w-full items-center gap-1 truncate rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-bold text-primary-dark"><User className="size-3 shrink-0" />{a.owner.displayName} · {a.owner.email}</div> : null}
                      {a.status === 'REJECTED' && a.rejectionReason ? <div className="mt-1 text-xs font-semibold text-danger">{a.rejectionReason}</div> : null}
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-2xl bg-bg px-2 py-2"><Eye className="mx-auto mb-0.5 size-4 text-ink-soft" /><div className="text-sm font-extrabold text-ink-strong">{formatNumber(a.impressions, lang)}</div><div className="text-[10px] font-bold uppercase text-ink-soft">{t('ads.impressions')}</div></div>
                      <div className="rounded-2xl bg-bg px-2 py-2"><MousePointerClick className="mx-auto mb-0.5 size-4 text-ink-soft" /><div className="text-sm font-extrabold text-ink-strong">{formatNumber(a.clicks, lang)}</div><div className="text-[10px] font-bold uppercase text-ink-soft">{t('ads.clicks')}</div></div>
                      <div className="rounded-2xl bg-bg px-2 py-2"><div className="mb-0.5 text-[15px] font-extrabold leading-4 text-primary">%</div><div className="text-sm font-extrabold text-ink-strong">{ctr.toFixed(1)}</div><div className="text-[10px] font-bold uppercase text-ink-soft">CTR</div></div>
                    </div>
                    <div className="flex items-center justify-between text-xs font-semibold text-ink-soft">
                      <span>{formatDate(a.startsAt, lang)} → {formatDate(a.endsAt, lang)}</span>
                      {a.priceAmount ? <span className="font-extrabold text-primary-dark">{formatMoney(a.priceAmount, a.currencyCode ?? 'XOF', lang)}</span> : null}
                    </div>
                    {manage && a.status === 'PENDING_REVIEW' ? (
                      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                        <Button small icon={<Check className="size-4" />} loading={approve.isPending && approve.variables?.id === a.id} onClick={() => approve.mutate(a)}>{t('ads.approve')}</Button>
                        <Button small variant="secondary" icon={<X className="size-4" />} onClick={() => setRejectAd(a)}>{t('ads.reject')}</Button>
                      </div>
                    ) : null}
                    {manage ? (
                      <div className="flex gap-2 border-t border-line pt-3">
                        <Button small variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEdit(a)}>{t('common.edit')}</Button>
                        <Button small variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => setDel(a)}><span className="sr-only">{t('common.delete')}</span></Button>
                      </div>
                    ) : null}
                  </div>
                </Card>
              );
            })}
          </div>
          <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />
        </div>
      )}
      {edit ? <AdModal ad={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={() => qc.invalidateQueries({ queryKey: ['ads'] })} /> : null}
      {rejectAd ? <ReasonDialog title={t('ads.reject')} body={rejectAd.title} confirmLabel={t('ads.reject')} label={t('ads.rejectReason')} onSubmit={(reason) => api(`/admin/ads/${rejectAd.id}/reject`, { method: 'POST', body: { reason } }).then(() => qc.invalidateQueries({ queryKey: ['ads'] }))} onClose={() => setRejectAd(null)} /> : null}
      {del ? <ConfirmDialog title={t('ads.delete')} body={del.title} onConfirm={() => api(`/admin/ads/${del.id}`, { method: 'DELETE' }).then(() => qc.invalidateQueries({ queryKey: ['ads'] }))} onClose={() => setDel(null)} /> : null}
    </>
  );
}

function AdModal({ ad, onClose, onSaved }: { ad: AdRow | null; onClose: () => void; onSaved: () => void }) {
  const { t, te } = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(ad?.imageUrl ?? null);
  const [busy, setBusy] = useState(false);
  const now = new Date();
  const [f, setF] = useState({
    title: ad?.title ?? '',
    advertiser: ad?.advertiser ?? '',
    contact: ad?.contact ?? '',
    targetUrl: ad?.targetUrl ?? '',
    placement: (ad?.placement ?? 'HOME_TOP') as AdPlacement,
    countryCode: ad?.countryCode ?? '',
    startsAt: toLocalInput(ad?.startsAt ?? now.toISOString()),
    endsAt: toLocalInput(ad?.endsAt ?? new Date(now.getTime() + 30 * 86_400_000).toISOString()),
    isActive: ad?.isActive ?? true,
    priceAmount: ad?.priceAmount ?? ('' as number | ''),
    currencyCode: ad?.currencyCode ?? 'XOF',
    notes: ad?.notes ?? '',
  });
  const valid = f.title.trim() && f.advertiser.trim() && (file || ad) && new Date(f.endsAt) > new Date(f.startsAt) && (!f.countryCode || f.countryCode.length === 2) && (!f.targetUrl || /^https?:\/\//i.test(f.targetUrl));

  const submit = async () => {
    const form = new FormData();
    form.append('title', f.title.trim());
    form.append('advertiser', f.advertiser.trim());
    if (f.contact.trim()) form.append('contact', f.contact.trim());
    if (f.targetUrl.trim()) form.append('targetUrl', f.targetUrl.trim());
    form.append('placement', f.placement);
    if (f.countryCode) form.append('countryCode', f.countryCode.toUpperCase());
    form.append('startsAt', new Date(f.startsAt).toISOString());
    form.append('endsAt', new Date(f.endsAt).toISOString());
    form.append('isActive', String(f.isActive));
    if (f.priceAmount !== '' && Number(f.priceAmount) >= 0) {
      form.append('priceAmount', String(f.priceAmount));
      form.append('currencyCode', f.currencyCode.toUpperCase());
    }
    if (f.notes.trim()) form.append('notes', f.notes.trim());
    if (file) form.append('image', file);
    setBusy(true);
    try {
      await api(ad ? `/admin/ads/${ad.id}` : '/admin/ads', { method: ad ? 'PUT' : 'POST', form });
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
    <Modal title={ad ? t('ads.edit') : t('ads.new')} onClose={onClose} wide footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button disabled={!valid} loading={busy} onClick={submit}>{t('common.save')}</Button></>}>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const x = e.target.files?.[0]; if (x) { setFile(x); setPreview(URL.createObjectURL(x)); } }} />
      <button type="button" onClick={() => fileRef.current?.click()} className="group relative flex aspect-[16/6] w-full items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-line-strong bg-bg transition hover:border-primary">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" className="size-full object-cover" />
        ) : (
          <span className="flex flex-col items-center gap-1 text-sm font-bold text-ink-soft"><ImagePlus className="size-7" />{t('ads.pickImage')}</span>
        )}
        {preview ? <span className="absolute inset-x-0 bottom-0 bg-black/50 py-1.5 text-xs font-bold text-white opacity-0 transition group-hover:opacity-100">{t('ads.changeImage')}</span> : null}
      </button>
      <p className="-mt-2 text-xs text-ink-soft">{t('ads.imageHint')}</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('ads.field.title')}><Input maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label={t('ads.field.advertiser')}><Input maxLength={120} value={f.advertiser} onChange={(e) => setF({ ...f, advertiser: e.target.value })} /></Field>
        <Field label={t('ads.field.contact')}><Input maxLength={120} value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value })} /></Field>
        <Field label={t('ads.field.url')} hint="https://…"><Input type="url" inputMode="url" value={f.targetUrl} onChange={(e) => setF({ ...f, targetUrl: e.target.value })} /></Field>
        <Field label={t('ads.field.placement')}>
          <Select value={f.placement} onChange={(e) => setF({ ...f, placement: e.target.value as AdPlacement })}>
            {PLACEMENTS.map((x) => <option key={x} value={x}>{te('AdPlacement', x)}</option>)}
          </Select>
        </Field>
        <Field label={t('ads.field.country')} hint={t('ads.field.countryHint')}><Input maxLength={2} value={f.countryCode} onChange={(e) => setF({ ...f, countryCode: e.target.value.toUpperCase() })} /></Field>
        <Field label={t('ads.field.start')}><Input type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></Field>
        <Field label={t('ads.field.end')}><Input type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field>
        <Field label={t('ads.field.price')} hint={t('ads.field.priceHint')}><Input type="number" min={0} step="any" value={f.priceAmount} onChange={(e) => setF({ ...f, priceAmount: e.target.value === '' ? '' : Number(e.target.value) })} /></Field>
        <Field label={t('promotions.plan.currency')}><Input maxLength={3} value={f.currencyCode} onChange={(e) => setF({ ...f, currencyCode: e.target.value.toUpperCase() })} /></Field>
      </div>
      <Field label={t('ads.field.notes')}><Textarea maxLength={500} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      <Switch checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} label={t('common.active')} />
    </Modal>
  );
}
