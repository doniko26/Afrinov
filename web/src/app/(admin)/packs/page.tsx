'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Globe2, PauseCircle, PlayCircle, Plane, ShieldCheck } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Badge, Button, Card, Checkbox, EditToggle, EmptyState, ErrorState, Field, Input, InfoBox, ListSkeleton, LockFields, Modal, PageHeader, Select, Switch, Textarea, cn } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { useAuth } from '@/lib/store';
import type { PackDetail, PackListRow, PackStatus, PackView, PayChannel } from '@/lib/types';

const CHANNELS: PayChannel[] = ['CARD', 'MOBILE_MONEY', 'BANK_TRANSFER'];
const PAYOUTS = ['ORANGE_MONEY', 'MTN_MOMO', 'WAVE', 'MOOV_MONEY', 'BANK', 'OTHER'];
const tone = (s: PackStatus) => (s === 'ACTIVE' ? 'success' : s === 'SUSPENDED' ? 'danger' : 'warning') as 'success' | 'danger' | 'warning';

export default function PacksPage() {
  const { t, te } = useT();
  const [selected, setSelected] = useState<string | null>(null);
  const list = useQuery({ queryKey: ['packs'], queryFn: () => api<PackListRow[]>('/admin/packs') });

  useEffect(() => {
    if (!selected && list.data?.length) setSelected(list.data[0].country.code);
  }, [list.data, selected]);

  return (
    <>
      <PageHeader title={t('packs.title')} subtitle={t('packs.subtitle')} />
      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton rows={4} />
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[280px_1fr] lg:gap-4">
          <div className="-mx-3 -mb-2 flex snap-x gap-2 overflow-x-auto px-3 pb-5 pt-1 lg:mx-0 lg:mb-0 lg:flex-col lg:overflow-visible lg:px-0 lg:pb-1">
            {list.data.map((r, i) => (
              <button
                key={r.country.code}
                onClick={() => setSelected(r.country.code)}
                style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}
                className={cn('surface anim-rise flex min-w-[12rem] shrink-0 snap-start items-center gap-2.5 !rounded-2xl p-2.5 text-left lg:min-w-0', selected === r.country.code ? '!border-primary ring-2 ring-primary/25' : '')}
              >
                <span className="text-2xl leading-none">{r.country.flag ?? '🏳️'}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-extrabold leading-tight text-ink-strong">{r.country.name}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-1">
                    <Badge tone={r.pack.implicit ? 'neutral' : tone(r.pack.status)}>{r.pack.implicit ? '—' : te('PackStatus', r.pack.status)}</Badge>
                    {r.pack.payFromEnabled ? <Plane className="size-3.5 text-primary" /> : null}
                    {r.pack.pending.length > 0 ? <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-warning"><AlertTriangle className="size-3" />{r.pack.pending.length}</span> : null}
                  </span>
                </span>
              </button>
            ))}
          </div>
          {selected ? <PackEditor key={selected} code={selected} /> : <EmptyState icon={<Globe2 className="size-9" />} title={t('packs.selectCountry')} />}
        </div>
      )}
    </>
  );
}

function PackEditor({ code }: { code: string }) {
  const { t, te, lang } = useT();
  const can = useAuth((s) => s.can);
  const qc = useQueryClient();
  const canEdit = can('geo.manage');
  const detail = useQuery({ queryKey: ['pack', code], queryFn: () => api<PackDetail>(`/admin/packs/${code}`) });
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState<PackView | null>(null);
  const [status, setStatus] = useState<PackStatus | null>(null);
  const [ack, setAck] = useState(false);

  useEffect(() => {
    if (detail.data && !editing) setF(structuredClone(detail.data.pack));
  }, [detail.data, editing]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['packs'] });
    void qc.invalidateQueries({ queryKey: ['pack', code] });
  };
  const save = useAction(
    (v: PackView) => ({
      path: `/admin/packs/${code}`,
      method: 'PATCH',
      body: {
        listingEnabled: v.listingEnabled,
        residenceEnabled: v.residenceEnabled,
        payFromEnabled: v.payFromEnabled,
        payToEnabled: v.payToEnabled,
        chargeCurrency: v.chargeCurrency || undefined,
        payChannels: v.payChannels,
        provider: v.provider || undefined,
        payoutMethods: v.payoutMethods,
        escrowMode: v.escrowMode,
        minPaymentPivot: Number(v.minPaymentPivot),
        maxPaymentPivot: Number(v.maxPaymentPivot),
        kycThresholdPivot: Number(v.kycThresholdPivot),
        diasporaFeePct: Number(v.diasporaFeePct),
        fxMarkupPct: Number(v.fxMarkupPct),
        reservationPct: Number(v.reservationPct),
        identityToPublish: v.identityToPublish,
        selfieRequired: v.selfieRequired,
        businessDocsRequired: v.businessDocsRequired,
        legal: v.legal,
        compliance: v.compliance,
        notes: v.notes ?? '',
      },
    }),
    { invalidate: [['packs'], ['pack', code]], success: 'common.saved' },
  );
  const changeStatus = useAction((v: { status: PackStatus; acknowledge: boolean }) => ({ path: `/admin/packs/${code}/status`, body: v }), { invalidate: [['packs'], ['pack', code]], success: 'common.saved' });

  const d = detail.data;
  const pending = useMemo(() => (f ? f.compliance.filter((c) => !c.done).length : 0), [f]);
  if (detail.isError) return <ErrorState onRetry={() => detail.refetch()} />;
  if (!d || !f) return <ListSkeleton rows={4} />;

  const set = <K extends keyof PackView>(k: K, v: PackView[K]) => setF((x) => (x ? { ...x, [k]: v } : x));
  const toggleIn = <T extends string>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const tri = (v: boolean | null) => (v === null ? 'inherit' : v ? 'yes' : 'no');
  const fromTri = (s: string) => (s === 'inherit' ? null : s === 'yes');
  const TriSelect = ({ value, onChange }: { value: boolean | null; onChange: (v: boolean | null) => void }) => (
    <Select value={tri(value)} onChange={(e) => onChange(fromTri(e.target.value))}>
      <option value="inherit">{t('packs.tri.inherit')}</option>
      <option value="yes">{t('packs.tri.yes')}</option>
      <option value="no">{t('packs.tri.no')}</option>
    </Select>
  );

  return (
    <div className="min-w-0 space-y-3">
      <Card className="flex flex-wrap items-center gap-3 !p-3">
        <span className="text-3xl leading-none">{d.country.flag}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-extrabold text-ink-strong">{d.country.name}</div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-ink-soft">
            <Badge tone={d.pack.implicit ? 'neutral' : tone(d.pack.status)}>{d.pack.implicit ? t('packs.implicit') : te('PackStatus', d.pack.status)}</Badge>
            {d.pack.activatedAt ? <span>{t('packs.activatedAt', { date: formatDate(d.pack.activatedAt, lang) })}</span> : null}
          </div>
        </div>
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-2">
            {!editing && d.pack.status !== 'ACTIVE' ? <Button small icon={<PlayCircle className="size-4" />} onClick={() => { setAck(false); setStatus('ACTIVE'); }}>{t('packs.activate')}</Button> : null}
            {!editing && d.pack.status === 'ACTIVE' ? <Button small variant="secondary" icon={<PauseCircle className="size-4" />} onClick={() => setStatus('SUSPENDED')}>{t('packs.suspend')}</Button> : null}
            {editing ? <Button small loading={save.isPending} onClick={() => save.mutate(f, { onSuccess: () => setEditing(false) })}>{t('common.save')}</Button> : null}
            <EditToggle editing={editing} onEdit={() => setEditing(true)} onDone={() => { setF(structuredClone(d.pack)); setEditing(false); }} label={t('common.edit')} doneLabel={t('common.cancel')} />
          </div>
        ) : null}
      </Card>
      {!editing && canEdit ? <p className="px-1 text-xs font-semibold text-ink-soft">{t('packs.locked')}</p> : null}

      <LockFields locked={!editing} className="space-y-3">
        <Card className="space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide text-ink-soft"><Globe2 className="size-4" />{t('packs.section.access')}</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Switch checked={f.listingEnabled} onChange={(v) => set('listingEnabled', v)} label={t('packs.flag.listing')} />
            <Switch checked={f.residenceEnabled} onChange={(v) => set('residenceEnabled', v)} label={t('packs.flag.residence')} />
            <Switch checked={f.payFromEnabled} onChange={(v) => set('payFromEnabled', v)} label={t('packs.flag.payFrom')} />
            <Switch checked={f.payToEnabled} onChange={(v) => set('payToEnabled', v)} label={t('packs.flag.payTo')} />
          </div>
        </Card>

        <Card className="space-y-4">
          <h3 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide text-ink-soft"><Plane className="size-4" />{t('packs.section.payment')}</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label={t('packs.chargeCurrency')}><Input maxLength={3} value={f.chargeCurrency ?? ''} onChange={(e) => set('chargeCurrency', e.target.value.toUpperCase())} /></Field>
            <Field label={t('packs.provider')}>
              <Select value={f.provider ?? ''} onChange={(e) => set('provider', e.target.value || null)}>
                <option value="">—</option>
                <option value="stripe">Stripe</option>
                <option value="cinetpay">CinetPay</option>
              </Select>
            </Field>
            <Field label={t('packs.escrowMode')}>
              <Select value={f.escrowMode} onChange={(e) => set('escrowMode', e.target.value as PackView['escrowMode'])}>
                {(['DISABLED', 'PLATFORM', 'PROVIDER'] as const).map((m) => <option key={m} value={m}>{te('EscrowMode', m)}</option>)}
              </Select>
            </Field>
          </div>
          <Field label={t('packs.channels')}>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {CHANNELS.map((c) => <Checkbox key={c} checked={f.payChannels.includes(c)} onChange={() => set('payChannels', toggleIn(f.payChannels, c))} label={t(`packs.channel.${c}` as const)} />)}
            </div>
          </Field>
          <Field label={t('packs.payoutMethods')}>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {PAYOUTS.map((m) => <Checkbox key={m} checked={f.payoutMethods.includes(m)} onChange={() => set('payoutMethods', toggleIn(f.payoutMethods, m))} label={m.replace('_', ' ')} />)}
            </div>
          </Field>
        </Card>

        <Card className="space-y-3">
          <h3 className="text-sm font-extrabold uppercase tracking-wide text-ink-soft">{t('packs.section.limits')}</h3>
          <p className="text-xs font-semibold text-ink-soft">{t('packs.pivotHint')}</p>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Field label={t('packs.min')}><Input type="number" inputMode="decimal" value={f.minPaymentPivot} onChange={(e) => set('minPaymentPivot', Number(e.target.value))} /></Field>
            <Field label={t('packs.max')}><Input type="number" inputMode="decimal" value={f.maxPaymentPivot} onChange={(e) => set('maxPaymentPivot', Number(e.target.value))} /></Field>
            <Field label={t('packs.kyc')}><Input type="number" inputMode="decimal" value={f.kycThresholdPivot} onChange={(e) => set('kycThresholdPivot', Number(e.target.value))} /></Field>
            <Field label={t('packs.feePct')}><Input type="number" step="0.1" inputMode="decimal" value={f.diasporaFeePct} onChange={(e) => set('diasporaFeePct', Number(e.target.value))} /></Field>
            <Field label={t('packs.fxPct')}><Input type="number" step="0.1" inputMode="decimal" value={f.fxMarkupPct} onChange={(e) => set('fxMarkupPct', Number(e.target.value))} /></Field>
            <Field label={t('packs.reservationPct')}><Input type="number" inputMode="decimal" value={f.reservationPct} onChange={(e) => set('reservationPct', Number(e.target.value))} /></Field>
          </div>
        </Card>

        <Card className="space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide text-ink-soft"><ShieldCheck className="size-4" />{t('packs.section.identity')}</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label={t('packs.identityToPublish')}><TriSelect value={f.identityToPublish} onChange={(v) => set('identityToPublish', v)} /></Field>
            <Field label={t('packs.selfie')}><TriSelect value={f.selfieRequired} onChange={(v) => set('selfieRequired', v)} /></Field>
            <Field label={t('packs.businessDocs')}><TriSelect value={f.businessDocsRequired} onChange={(v) => set('businessDocsRequired', v)} /></Field>
          </div>
        </Card>

        <Card className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-extrabold uppercase tracking-wide text-ink-soft">{t('packs.section.compliance')}</h3>
            {pending > 0 ? <Badge tone="warning">{t('packs.pending', { n: pending })}</Badge> : <Badge tone="success"><CheckCircle2 className="size-3" />{t('packs.allDone')}</Badge>}
          </div>
          <InfoBox tone="warning">{t('packs.disclaimer')}</InfoBox>
          <div className="space-y-2.5">
            {f.compliance.map((c, i) => (
              <div key={c.key} className={cn('rounded-2xl border border-line p-3', c.done && 'bg-success-soft/40')}>
                <Checkbox
                  checked={c.done}
                  onChange={(v) => set('compliance', f.compliance.map((x, j) => (j === i ? { ...x, done: v } : x)))}
                  label={<span className="font-bold text-ink-strong">{d.complianceLabels[c.key] ?? c.key}</span>}
                />
                <Input className="mt-2" placeholder={t('packs.complianceNote')} maxLength={300} value={c.note ?? ''} onChange={(e) => set('compliance', f.compliance.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))} />
              </div>
            ))}
          </div>
        </Card>

        <Card className="space-y-3">
          <h3 className="text-sm font-extrabold uppercase tracking-wide text-ink-soft">{t('packs.section.legal')}</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label={t('packs.legal.entity')}><Input value={f.legal.entity ?? ''} onChange={(e) => set('legal', { ...f.legal, entity: e.target.value })} /></Field>
            <Field label={t('packs.legal.authority')}><Input value={f.legal.authority ?? ''} onChange={(e) => set('legal', { ...f.legal, authority: e.target.value })} /></Field>
            <Field label={t('packs.legal.mediator')}><Input value={f.legal.mediator ?? ''} onChange={(e) => set('legal', { ...f.legal, mediator: e.target.value })} /></Field>
          </div>
          <Field label={t('packs.notes')}><Textarea rows={3} maxLength={2000} value={f.notes ?? ''} onChange={(e) => set('notes', e.target.value)} /></Field>
        </Card>
      </LockFields>

      {status ? (
        <Modal
          title={status === 'ACTIVE' ? t('packs.activateTitle', { name: d.country.name }) : t('packs.suspend')}
          onClose={() => setStatus(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setStatus(null)}>{t('common.cancel')}</Button>
              <Button
                variant={status === 'ACTIVE' ? 'primary' : 'danger'}
                loading={changeStatus.isPending}
                disabled={status === 'ACTIVE' && d.pack.pending.length > 0 && !ack}
                onClick={() => changeStatus.mutate({ status, acknowledge: ack }, { onSuccess: () => { setStatus(null); refresh(); } })}
              >
                {status === 'ACTIVE' ? t('packs.activate') : t('packs.suspend')}
              </Button>
            </>
          }
        >
          <p className="text-sm font-semibold text-ink">{status === 'ACTIVE' ? t('packs.activateBody') : t('packs.suspendBody')}</p>
          {status === 'ACTIVE' && d.pack.pending.length > 0 ? (
            <>
              <ul className="list-disc space-y-1 pl-5 text-sm text-ink">
                {d.pack.pending.map((k) => <li key={k}>{d.complianceLabels[k] ?? k}</li>)}
              </ul>
              <Checkbox checked={ack} onChange={setAck} label={t('packs.ackLabel', { n: d.pack.pending.length })} />
            </>
          ) : null}
        </Modal>
      ) : null}
    </div>
  );
}
