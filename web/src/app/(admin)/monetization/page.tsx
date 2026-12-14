'use client';
import { useQuery } from '@tanstack/react-query';
import { BadgeDollarSign, Crown, Megaphone, Package, Pencil, PanelTop, Plus, Rocket, Save, ShieldCheck, Sparkles, Truck, Users2, Wallet } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { LocalizedInput, cleanLocalized } from '@/components/localized';
import { Badge, Button, Card, cn, EmptyState, ErrorState, EditToggle, Field, InfoBox, Input, ListSkeleton, Modal, PageHeader, Section, Segmented, Select, StatCard, Switch } from '@/components/ui';
import { useT } from '@/i18n';
import type { TKey } from '@/i18n';
import { api } from '@/lib/api';
import { formatMoney, formatNumber } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { useAuth } from '@/lib/store';
import { GrowthSettings } from './growth-settings';
import type { Localized, PlanKind, RevenueSummary, SettingRow, SubscriptionPlanRow } from '@/lib/types';

type Operators = Record<string, { number: string; holder: string }>;

const FEATURES: { key: string; icon: typeof Rocket; label: TKey; hint: TKey }[] = [
  { key: 'monetization.free.promotions', icon: Rocket, label: 'monet.feature.promotions', hint: 'monet.feature.promotionsHint' },
  { key: 'monetization.free.proAccounts', icon: Crown, label: 'monet.feature.proAccounts', hint: 'monet.feature.proAccountsHint' },
  { key: 'monetization.free.recruiters', icon: Users2, label: 'monet.feature.recruiters', hint: 'monet.feature.recruitersHint' },
  { key: 'monetization.free.delivery', icon: Truck, label: 'monet.feature.delivery', hint: 'monet.feature.deliveryHint' },
  { key: 'monetization.free.escrow', icon: ShieldCheck, label: 'monet2.feature.escrow', hint: 'monet2.feature.escrowHint' },
  { key: 'monetization.free.ads', icon: PanelTop, label: 'monet2.feature.ads', hint: 'monet2.feature.adsHint' },
];

export default function MonetizationPage() {
  const { t } = useT();
  const [tab, setTab] = useState<'settings' | 'plans'>('settings');
  return (
    <>
      <PageHeader
        title={t('monet.title')}
        subtitle={t('monet.subtitle')}
        actions={<Segmented compact value={tab} onChange={setTab} options={[{ value: 'settings', label: t('monet.tab.settings') }, { value: 'plans', label: t('monet.tab.plans') }]} />}
      />
      {tab === 'settings' ? <SettingsTab /> : <PlansTab />}
    </>
  );
}

/* ------------------------------------------------------------------ Réglages */
function SettingsTab() {
  const { t, lang } = useT();
  const can = useAuth((s) => s.can);
  const canManage = can('settings.manage');
  // champs fermés par défaut : interrupteurs, montants et numéros ne changent qu'après « Modifier »
  const [editing, setEditing] = useState(false);
  const canEdit = canManage && editing;
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api<SettingRow[]>('/admin/settings') });
  const revenue = useQuery({ queryKey: ['billing-revenue'], queryFn: () => api<RevenueSummary>('/admin/billing/revenue') });
  const set = useAction((v: { key: string; value: unknown }) => ({ path: `/admin/settings/${encodeURIComponent(v.key)}`, method: 'PATCH', body: { value: v.value } }), { invalidate: [['settings'], ['billing-revenue']], success: 'settings.saved' });

  const map = useMemo(() => new Map((settings.data ?? []).map((r) => [r.key, r.value])), [settings.data]);
  const bool = (k: string, fallback = false) => (typeof map.get(k) === 'boolean' ? (map.get(k) as boolean) : fallback);
  const num = (k: string, fallback: number) => (typeof map.get(k) === 'number' ? (map.get(k) as number) : fallback);

  if (settings.isError) return <ErrorState onRetry={() => settings.refetch()} />;
  if (!settings.data) return <ListSkeleton rows={4} />;

  const free = bool('monetization.freeMode', true);
  const totals = revenue.data?.byCurrency ?? [];

  return (
    <div className="space-y-4">
      {canManage ? (
        <div className="anim-rise flex items-center justify-between gap-3 rounded-[22px] border border-line bg-white px-4 py-3 shadow-sm">
          <span className="min-w-0 text-sm font-semibold text-ink-soft">{editing ? t('monet.editingHint') : t('monet.readOnlyHint')}</span>
          <EditToggle editing={editing} onEdit={() => setEditing(true)} onDone={() => setEditing(false)} label={t('common.edit')} doneLabel={t('monet.editFinish')} icon={<Pencil className="size-4" />} />
        </div>
      ) : null}
      {/* Interrupteur principal */}
      <div className={cn('anim-rise relative overflow-hidden rounded-[28px] p-5 text-white shadow-pop sm:p-7', free ? 'bg-gradient-to-br from-[#4f7a1f] via-[#6f9a35] to-[#9bbd4f]' : 'bg-gradient-to-br from-[#12307a] via-[#1f4bb0] to-[#3b82f6]')}>
        <span className="pointer-events-none absolute -right-10 -top-10 size-44 rounded-full bg-white/10 blur-2xl" />
        <span className="pointer-events-none absolute -bottom-12 left-1/3 size-40 rounded-full bg-white/10 blur-2xl" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-white/20 backdrop-blur">{free ? <Sparkles className="size-7" /> : <BadgeDollarSign className="size-7" />}</div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold uppercase tracking-widest text-white/80">{t('monet.freeMode')}</div>
              <div className="text-2xl font-extrabold leading-tight sm:text-3xl">{free ? t('monet.freeOn') : t('monet.freeOff')}</div>
              <p className="mt-1 max-w-xl text-sm text-white/85">{free ? t('monet.freeOnBody') : t('monet.freeOffBody')}</p>
            </div>
          </div>
          <div className="shrink-0 rounded-full bg-white/15 px-4 py-3 backdrop-blur">
            <Switch checked={free} disabled={!canEdit || set.isPending} onChange={(v) => set.mutate({ key: 'monetization.freeMode', value: v })} label={free ? t('monet.freeSwitchOn') : t('monet.freeSwitchOff')} />
          </div>
        </div>
      </div>

      {/* Revenus */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t('monet.pending')} value={formatNumber(revenue.data?.pendingPayments ?? 0, lang)} icon={<Wallet />} tone="warning" href="/payments" />
        <StatCard label={t('monet.activeSubs')} value={formatNumber(revenue.data?.activeSubscriptions ?? 0, lang)} icon={<Crown />} tone="primary" delay={60} />
        {totals.slice(0, 2).map((r, i) => (
          <StatCard key={r.currency} label={t('monet.revenue', { currency: r.currency })} value={formatMoney(r.total, r.currency, lang)} icon={<BadgeDollarSign />} tone="success" delay={120 + i * 60} />
        ))}
      </div>
      {totals.length > 0 ? (
        <Section title={t('monet.revenueDetail')}>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {totals.map((r) => (
              <div key={r.currency} className="rounded-2xl bg-bg p-4">
                <div className="mb-2 text-sm font-extrabold text-ink-strong">{r.currency}</div>
                <dl className="space-y-1.5 text-sm">
                  {([['monet.rev.promotions', r.promotions], ['monet.rev.subscriptions', r.subscriptions], ['monet.rev.ads', r.ads], ['monet.rev.delivery', r.deliveryCommission], ['monet2.rev.escrow', r.escrow]] as [TKey, number][]).map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between gap-3">
                      <dt className="text-ink-soft">{t(k)}</dt>
                      <dd className="font-bold text-ink-strong">{formatMoney(v, r.currency, lang)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      {/* Fonctionnalités qui restent gratuites */}
      <Section title={t('monet.perFeature')}>
        <p className="mb-3 text-sm text-ink-soft">{free ? t('monet.perFeatureOn') : t('monet.perFeatureOff')}</p>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {FEATURES.map((f) => {
            const Icon = f.icon;
            const stays = bool(f.key);
            return (
              <div key={f.key} className={cn('flex items-start gap-3 rounded-2xl border p-4 transition', stays ? 'border-[#cfe3a8] bg-[#f6fbe9]' : 'border-line bg-white')}>
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary"><Icon className="size-5" /></div>
                <div className="min-w-0 flex-1">
                  <div className="font-extrabold text-ink-strong">{t(f.label)}</div>
                  <p className="mb-2 text-xs text-ink-soft">{t(f.hint)}</p>
                  <Switch checked={stays} disabled={!canEdit || set.isPending} onChange={(v) => set.mutate({ key: f.key, value: v })} label={stays ? t('monet.staysFree') : t('monet.billed')} />
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Numbers canEdit={canEdit} commission={num('monetization.deliveryCommissionPct', 10)} proMax={num('monetization.freeProMaxActive', 10)} onSave={(key, value) => set.mutate({ key, value })} saving={set.isPending} />
        <Section title={t('monet.verifTitle')}>
          <div className="space-y-4">
            {([
              ['verification.requiredToPublish', 'monet.verif.required', 'monet.verif.requiredHint'],
              ['verification.requireSelfie', 'monet.verif.selfie', 'monet.verif.selfieHint'],
              ['verification.requireBusinessDocsForPro', 'monet.verif.business', 'monet.verif.businessHint'],
              ['ads.enabled', 'monet.adsEnabled', 'monet.adsEnabledHint'],
            ] as [string, TKey, TKey][]).map(([k, label, hint]) => (
              <div key={k}>
                <Switch checked={bool(k, true)} disabled={!canEdit || set.isPending} onChange={(v) => set.mutate({ key: k, value: v })} label={t(label)} />
                <p className="ml-[60px] text-xs text-ink-soft">{t(hint)}</p>
              </div>
            ))}
          </div>
        </Section>
      </div>

      <GrowthSettings map={map} canEdit={canEdit} set={(v) => set.mutate(v)} saving={set.isPending} />

      <PaymentInstructions canEdit={canEdit} value={map.get('monetization.paymentInstructions') as Operators | undefined} onSave={(value) => set.mutate({ key: 'monetization.paymentInstructions', value })} saving={set.isPending} />
    </div>
  );
}

function Numbers({ commission, proMax, canEdit, onSave, saving }: { commission: number; proMax: number; canEdit: boolean; onSave: (key: string, value: number) => void; saving: boolean }) {
  const { t } = useT();
  const [c, setC] = useState(String(commission));
  const [m, setM] = useState(String(proMax));
  useEffect(() => setC(String(commission)), [commission]);
  useEffect(() => setM(String(proMax)), [proMax]);
  const cValid = c !== '' && Number(c) >= 0 && Number(c) <= 100;
  const mValid = m !== '' && Number.isInteger(Number(m)) && Number(m) >= 1;
  return (
    <Section title={t('monet.numbersTitle')}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-end gap-2">
          <Field className="min-w-0 flex-[1_1_10rem]" label={t('monet.commission')} hint={t('monet.commissionHint')}>
            <Input type="number" inputMode="decimal" min={0} max={100} step="0.5" value={c} disabled={!canEdit} onChange={(e) => setC(e.target.value)} />
          </Field>
          <Button small disabled={!canEdit || !cValid || Number(c) === commission} loading={saving} icon={<Save className="size-4" />} onClick={() => onSave('monetization.deliveryCommissionPct', Number(c))}>{t('common.save')}</Button>
        </div>
        <div className="flex flex-wrap items-end justify-end gap-2">
          <Field className="min-w-0 flex-[1_1_10rem]" label={t('monet.proMax')} hint={t('monet.proMaxHint')}>
            <Input type="number" inputMode="numeric" min={1} value={m} disabled={!canEdit} onChange={(e) => setM(e.target.value)} />
          </Field>
          <Button small disabled={!canEdit || !mValid || Number(m) === proMax} loading={saving} icon={<Save className="size-4" />} onClick={() => onSave('monetization.freeProMaxActive', Number(m))}>{t('common.save')}</Button>
        </div>
      </div>
    </Section>
  );
}

const OPERATORS = ['Orange Money', 'Wave', 'MTN MoMo', 'Moov Money'];

function PaymentInstructions({ value, canEdit, onSave, saving }: { value?: Operators; canEdit: boolean; onSave: (v: Operators) => void; saving: boolean }) {
  const { t } = useT();
  const [draft, setDraft] = useState<Operators>({});
  useEffect(() => {
    const base: Operators = {};
    const names = [...new Set([...OPERATORS, ...Object.keys(value ?? {})])];
    for (const n of names) base[n] = { number: value?.[n]?.number ?? '', holder: value?.[n]?.holder ?? '' };
    setDraft(base);
  }, [value]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(Object.fromEntries(Object.keys(draft).map((n) => [n, { number: value?.[n]?.number ?? '', holder: value?.[n]?.holder ?? '' }])));
  return (
    <Section title={t('monet.momoTitle')} action={canEdit ? <Button small disabled={!dirty} loading={saving} icon={<Save className="size-4" />} onClick={() => onSave(draft)}>{t('common.save')}</Button> : null}>
      <div className="mb-3"><InfoBox>{t('monet.momoInfo')}</InfoBox></div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {Object.keys(draft).map((name) => (
          <div key={name} className="space-y-2 rounded-2xl bg-bg p-4">
            <div className="flex items-center gap-2 font-extrabold text-ink-strong"><Wallet className="size-4 text-primary" />{name}{draft[name].number ? <Badge tone="success">{t('monet.configured')}</Badge> : null}</div>
            <Input aria-label={`${name} — ${t('monet.number')}`} placeholder={t('monet.number')} inputMode="tel" disabled={!canEdit} value={draft[name].number} onChange={(e) => setDraft({ ...draft, [name]: { ...draft[name], number: e.target.value } })} />
            <Input aria-label={`${name} — ${t('monet.holder')}`} placeholder={t('monet.holder')} disabled={!canEdit} value={draft[name].holder} onChange={(e) => setDraft({ ...draft, [name]: { ...draft[name], holder: e.target.value } })} />
          </div>
        ))}
      </div>
    </Section>
  );
}

/* --------------------------------------------------------------------- Offres */
const EMPTY_PLAN = { key: '', kind: 'PRO' as PlanKind, name: {} as Localized, description: {} as Localized, durationDays: 30, price: 0, currencyCode: 'XOF', maxActiveListings: '' as number | '', includedBoosts: 0, isActive: true, sortOrder: 0 };
type PlanDraft = typeof EMPTY_PLAN & { id?: string };

function PlansTab() {
  const { t, te, tl, lang } = useT();
  const can = useAuth((s) => s.can);
  const [edit, setEdit] = useState<PlanDraft | null>(null);
  const list = useQuery({ queryKey: ['sub-plans'], queryFn: () => api<SubscriptionPlanRow[]>('/admin/billing/plans') });
  return (
    <>
      {can('promotions.manage') ? <div className="mb-4"><Button icon={<Plus className="size-4" />} onClick={() => setEdit({ ...EMPTY_PLAN })}>{t('monet.plan.new')}</Button></div> : null}
      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton rows={3} />
      ) : list.data.length === 0 ? (
        <EmptyState icon={<Crown className="size-9" />} title={t('common.noResult')} />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.data.map((p) => (
            <Card key={p.id} className="anim-rise flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={p.kind === 'PRO' ? 'primary' : p.kind === 'BOOST_PACK' ? 'warning' : 'info'}>{p.kind === 'BOOST_PACK' ? <Package className="mr-1 inline size-3" /> : null}{te('PlanKind', p.kind)}</Badge>
                <Badge tone={p.isActive ? 'success' : 'neutral'}>{p.isActive ? t('common.active') : t('common.inactive')}</Badge>
                {can('promotions.manage') ? (
                  <Button small variant="ghost" className="ml-auto" icon={<Pencil className="size-4" />} onClick={() => setEdit({ ...p, price: Number(p.price), description: p.description ?? {}, maxActiveListings: p.maxActiveListings ?? '', includedBoosts: p.includedBoosts ?? 0 })}><span className="sr-only">{t('common.edit')}</span></Button>
                ) : null}
              </div>
              <div className="font-extrabold text-ink-strong">{tl(p.name)}</div>
              {p.description ? <p className="text-sm text-ink-soft">{tl(p.description)}</p> : null}
              <div className="mt-1 flex items-center justify-between text-sm font-bold">
                <span className="text-ink-soft">{p.kind === 'BOOST_PACK' ? t('monet2.plan.credits', { n: p.includedBoosts }) : t('promotions.days', { n: p.durationDays })}{p.maxActiveListings ? ` · ${t('monet.plan.upTo', { n: p.maxActiveListings })}` : ''}{p.kind !== 'BOOST_PACK' && p.includedBoosts > 0 ? ` · ${t('monet2.plan.includes', { n: p.includedBoosts })}` : ''}</span>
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

function PlanModal({ plan, onClose }: { plan: PlanDraft; onClose: () => void }) {
  const { t, te } = useT();
  const [f, setF] = useState(plan);
  const isNew = !plan.id;
  const save = useAction((v: PlanDraft) => ({
    path: '/admin/billing/plans',
    method: 'PUT',
    body: {
      key: v.key,
      kind: v.kind,
      name: cleanLocalized(v.name),
      description: cleanLocalized(v.description),
      durationDays: Number(v.durationDays),
      price: Number(v.price),
      currencyCode: v.currencyCode.toUpperCase(),
      ...(v.kind === 'PRO' && v.maxActiveListings !== '' ? { maxActiveListings: Number(v.maxActiveListings) } : {}),
      includedBoosts: Number(v.includedBoosts) || 0,
      isActive: v.isActive,
      sortOrder: Number(v.sortOrder),
    },
  }), { invalidate: [['sub-plans']], success: 'common.saved' });
  const valid = /^[a-z0-9_-]{2,40}$/.test(f.key) && !!f.name.fr?.trim() && f.currencyCode.length === 3 && Number(f.durationDays) >= 1;
  return (
    <Modal title={isNew ? t('monet.plan.new') : t('monet.plan.edit')} onClose={onClose} wide footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button disabled={!valid} loading={save.isPending} onClick={() => save.mutate(f, { onSuccess: onClose })}>{t('common.save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('common.key')} hint="a-z 0-9 _ -"><Input value={f.key} disabled={!isNew} onChange={(e) => setF({ ...f, key: e.target.value.toLowerCase() })} /></Field>
        <Field label={t('monet.plan.kind')}>
          <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as PlanKind })}>
            {(['PRO', 'RECRUITER', 'BOOST_PACK'] as const).map((x) => <option key={x} value={x}>{te('PlanKind', x)}</option>)}
          </Select>
        </Field>
        <Field label={t('monet2.plan.boosts')} hint={f.kind === 'BOOST_PACK' ? t('monet2.plan.boostsPackHint') : t('monet2.plan.boostsHint')}><Input type="number" min={0} value={f.includedBoosts} onChange={(e) => setF({ ...f, includedBoosts: Number(e.target.value) })} /></Field>
        <Field label={t('promotions.plan.duration')}><Input type="number" min={1} value={f.durationDays} onChange={(e) => setF({ ...f, durationDays: Number(e.target.value) })} /></Field>
        <Field label={t('promotions.plan.price')}><Input type="number" min={0} step="any" value={f.price} onChange={(e) => setF({ ...f, price: Number(e.target.value) })} /></Field>
        <Field label={t('promotions.plan.currency')}><Input maxLength={3} value={f.currencyCode} onChange={(e) => setF({ ...f, currencyCode: e.target.value.toUpperCase() })} /></Field>
        <Field label={t('common.order')}><Input type="number" value={f.sortOrder} onChange={(e) => setF({ ...f, sortOrder: Number(e.target.value) })} /></Field>
        {f.kind === 'PRO' ? (
          <Field label={t('monet.plan.maxListings')} hint={t('monet.plan.maxListingsHint')} className="sm:col-span-2">
            <Input type="number" min={1} value={f.maxActiveListings} onChange={(e) => setF({ ...f, maxActiveListings: e.target.value === '' ? '' : Number(e.target.value) })} />
          </Field>
        ) : null}
      </div>
      <LocalizedInput label={t('promotions.plan.name')} value={f.name} onChange={(name) => setF({ ...f, name })} required />
      <LocalizedInput label={t('promotions.plan.description')} value={f.description} onChange={(description) => setF({ ...f, description })} multiline />
      <Switch checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} label={t('common.active')} />
    </Modal>
  );
}
