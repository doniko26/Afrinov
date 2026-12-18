'use client';
import { useQuery } from '@tanstack/react-query';
import { Bot, CreditCard, Gift, Megaphone, Save, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge, Button, Field, InfoBox, Input, Section, Switch } from '@/components/ui';
import { useT } from '@/i18n';
import type { TKey } from '@/i18n';
import { api } from '@/lib/api';

type SetFn = (v: { key: string; value: unknown }) => void;

interface Props {
  map: Map<string, unknown>;
  canEdit: boolean;
  set: SetFn;
  saving: boolean;
}

const PLACEMENTS = ['HOME_TOP', 'SEARCH_TOP', 'LISTING_BOTTOM', 'FEED_INLINE'] as const;
/** Champ numérique + bouton « Enregistrer » (n'écrit que si la valeur change). */
function NumberSetting({ label, hint, value, min = 0, max, step, onSave, disabled, saving }: { label: string; hint?: string; value: number; min?: number; max?: number; step?: string; onSave: (n: number) => void; disabled: boolean; saving: boolean }) {
  const { t } = useT();
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  const n = Number(v);
  const valid = v !== '' && Number.isFinite(n) && n >= min && (max === undefined || n <= max);
  return (
    <div className="flex items-end gap-2">
      <Field className="flex-1" label={label} hint={hint}>
        <Input type="number" inputMode="decimal" min={min} max={max} step={step} value={v} disabled={disabled} onChange={(e) => setV(e.target.value)} />
      </Field>
      <Button small disabled={disabled || !valid || n === value} loading={saving} icon={<Save className="size-4" />} onClick={() => onSave(n)}>{t('common.save')}</Button>
    </div>
  );
}

function SwitchSetting({ k, label, hint, map, canEdit, set, saving, fallback = true }: { k: string; label: TKey; hint?: TKey; map: Map<string, unknown>; canEdit: boolean; set: SetFn; saving: boolean; fallback?: boolean }) {
  const { t } = useT();
  const v = typeof map.get(k) === 'boolean' ? (map.get(k) as boolean) : fallback;
  return (
    <div>
      <Switch checked={v} disabled={!canEdit || saving} onChange={(x) => set({ key: k, value: x })} label={t(label)} />
      {hint ? <p className="ml-[60px] text-xs text-ink-soft">{t(hint)}</p> : null}
    </div>
  );
}

export function GrowthSettings({ map, canEdit, set, saving }: Props) {
  const { t, te } = useT();
  const cfg = useQuery({ queryKey: ['billing-config'], queryFn: () => api<{ onlinePayment: boolean; onlinePaymentConfigured: boolean }>('/billing/config') });
  const num = (k: string, fb: number) => (typeof map.get(k) === 'number' ? (map.get(k) as number) : fb);
  const save = (key: string) => (value: number) => set({ key, value });
  const prices = (map.get('ads.pricePerDay') as Record<string, number> | undefined) ?? {};
  const [draft, setDraft] = useState<Record<string, string>>({});
  useEffect(() => setDraft(Object.fromEntries(PLACEMENTS.map((p) => [p, String(prices[p] ?? 0)]))), [map.get('ads.pricePerDay')]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = PLACEMENTS.some((p) => Number(draft[p] ?? 0) !== (prices[p] ?? 0));
  const currency = typeof map.get('ads.currency') === 'string' ? (map.get('ads.currency') as string) : 'XOF';
  const [cur, setCur] = useState(currency);
  useEffect(() => setCur(currency), [currency]);

  return (
    <div className="space-y-4">
      <Section title={t('monet2.onlineTitle')} icon={<CreditCard className="size-5" />}>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {cfg.data ? (
              cfg.data.onlinePaymentConfigured ? <Badge tone="success">{t('monet2.keysOk')}</Badge> : <Badge tone="warning">{t('monet2.keysMissing')}</Badge>
            ) : null}
            {cfg.data?.onlinePayment ? <Badge tone="primary">{t('monet2.onlineActive')}</Badge> : null}
          </div>
          {cfg.data && !cfg.data.onlinePaymentConfigured ? <InfoBox tone="warning">{t('monet2.keysHelp')}</InfoBox> : <InfoBox>{t('monet2.onlineHelp')}</InfoBox>}
          <SwitchSetting k="payments.auto.enabled" label="monet2.onlineSwitch" hint="monet2.onlineSwitchHint" map={map} canEdit={canEdit} set={set} saving={saving} />
        </div>
      </Section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Section title={t('monet2.escrowTitle')} icon={<ShieldCheck className="size-5" />}>
          <div className="space-y-4">
            <SwitchSetting k="escrow.enabled" label="monet2.escrowSwitch" hint="monet2.escrowSwitchHint" map={map} canEdit={canEdit} set={set} saving={saving} />
            <NumberSetting label={t('monet2.escrowPct')} hint={t('monet2.escrowPctHint')} value={num('escrow.commissionPct', 5)} max={50} step="0.5" onSave={save('escrow.commissionPct')} disabled={!canEdit} saving={saving} />
            <NumberSetting label={t('monet2.escrowHours')} hint={t('monet2.escrowHoursHint')} value={num('escrow.payWithinHours', 48)} min={1} max={720} onSave={save('escrow.payWithinHours')} disabled={!canEdit} saving={saving} />
          </div>
        </Section>

        <Section title={t('monet2.growthTitle')} icon={<Gift className="size-5" />}>
          <div className="space-y-4">
            <NumberSetting label={t('monet2.trialDays')} hint={t('monet2.trialDaysHint')} value={num('monetization.trialDays', 14)} max={90} onSave={save('monetization.trialDays')} disabled={!canEdit} saving={saving} />
            <NumberSetting label={t('monet2.referral')} hint={t('monet2.referralHint')} value={num('referral.rewardCredits', 2)} max={50} onSave={save('referral.rewardCredits')} disabled={!canEdit} saving={saving} />
          </div>
        </Section>
      </div>

      <Section
        title={t('monet2.adsTitle')}
        icon={<Megaphone className="size-5" />}
        action={canEdit ? <Button small disabled={!dirty && cur === currency} loading={saving} icon={<Save className="size-4" />} onClick={() => {
          if (dirty) set({ key: 'ads.pricePerDay', value: Object.fromEntries(PLACEMENTS.map((p) => [p, Math.max(0, Number(draft[p] ?? 0))])) });
          if (cur !== currency && /^[A-Za-z]{3}$/.test(cur)) set({ key: 'ads.currency', value: cur.toUpperCase() });
        }}>{t('common.save')}</Button> : null}
      >
        <div className="space-y-4">
          <SwitchSetting k="ads.selfService.enabled" label="monet2.adsSelf" hint="monet2.adsSelfHint" map={map} canEdit={canEdit} set={set} saving={saving} />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {PLACEMENTS.map((p) => (
              <Field key={p} label={te('AdPlacement', p)} hint={t('monet2.perDay')}>
                <Input type="number" min={0} inputMode="numeric" value={draft[p] ?? ''} disabled={!canEdit} onChange={(e) => setDraft({ ...draft, [p]: e.target.value })} />
              </Field>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t('monet2.adsCurrency')}><Input maxLength={3} value={cur} disabled={!canEdit} onChange={(e) => setCur(e.target.value.toUpperCase())} /></Field>
            <NumberSetting label={t('monet2.adsMaxDays')} value={num('ads.maxDays', 30)} min={1} max={365} onSave={save('ads.maxDays')} disabled={!canEdit} saving={saving} />
          </div>
        </div>
      </Section>

      <Section title={t('monet2.autoTitle')} icon={<Bot className="size-5" />}>
        <div className="space-y-4">
          <SwitchSetting k="nudges.enabled" label="monet2.nudges" hint="monet2.nudgesHint" map={map} canEdit={canEdit} set={set} saving={saving} />
          <SwitchSetting k="moderation.flagPhoneInText" label="monet2.flagPhone" hint="monet2.flagPhoneHint" map={map} canEdit={canEdit} set={set} saving={saving} />
          <SwitchSetting k="moderation.flagDuplicates" label="monet2.flagDup" hint="monet2.flagDupHint" map={map} canEdit={canEdit} set={set} saving={saving} />
          <SwitchSetting k="moderation.flagPhotoReuse" label="monet2.flagPhoto" hint="monet2.flagPhotoHint" map={map} canEdit={canEdit} set={set} saving={saving} />
          <SwitchSetting k="moderation.flagPrice" label="monet2.flagPrice" hint="monet2.flagPriceHint" map={map} canEdit={canEdit} set={set} saving={saving} />
          <SwitchSetting k="analytics.enabled" label="monet2.analytics" hint="monet2.analyticsHint" map={map} canEdit={canEdit} set={set} saving={saving} />
        </div>
      </Section>
    </div>
  );
}
