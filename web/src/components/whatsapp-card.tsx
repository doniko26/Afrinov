'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, MessageCircle, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, InfoBox, Skeleton, Switch } from '@/components/ui';
import { useT, type TKey } from '@/i18n';
import { api, errorText } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { toast } from '@/lib/store';

type Mode = 'user_sends' | 'business_sends';
interface Status {
  enabled: boolean;
  mode: Mode;
  missing: Record<Mode, string[]>;
  businessNumber: string | null;
  webhookUrl: string;
  lastWebhookAt: string | null;
  lastError: { at: string; message: string } | null;
  users: { verified: number; unverified: number };
}

const MODES: Mode[] = ['user_sends', 'business_sends'];

/** Vérification du numéro par WhatsApp : activation, méthode et état de la configuration. */
export function WhatsappCard() {
  const { t, lang } = useT();
  const qc = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const status = useQuery({ queryKey: ['whatsapp-status'], queryFn: () => api<Status>('/admin/whatsapp/status'), refetchInterval: 20_000 });
  const data = status.data;
  const missing = data?.missing[data.mode] ?? [];

  const set = async (key: string, value: unknown) => {
    setSaving(true);
    try {
      await api(`/admin/settings/${key}`, { method: 'PATCH', body: { value } });
      toast.success(t('settings.saved'));
    } catch (e) {
      toast.error(errorText(e, t('common.error')));
    } finally {
      await Promise.all([qc.invalidateQueries({ queryKey: ['whatsapp-status'] }), qc.invalidateQueries({ queryKey: ['settings'] })]);
      setSaving(false);
    }
  };

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* presse-papiers refusé : l'adresse reste sélectionnable */
    }
  };

  return (
    <Card className="mb-4">
      <div className="flex flex-wrap items-center gap-2">
        <MessageCircle className={`size-5 shrink-0 ${data && missing.length === 0 ? 'text-success' : 'text-ink-soft'}`} />
        <h2 className="min-w-0 flex-[1_1_11rem] font-extrabold text-ink-strong">{t('wa.title')}</h2>
        {data ? (
          <Badge tone={data.enabled && !missing.length ? 'success' : missing.length ? 'warning' : 'neutral'}>
            {missing.length ? t('wa.toConfigure') : data.enabled ? t('wa.on') : t('wa.off')}
          </Badge>
        ) : null}
        <Button small variant="ghost" icon={<RefreshCw className="size-4" />} loading={status.isFetching && !status.isLoading} onClick={() => status.refetch()}>{t('mail.recheck')}</Button>
      </div>

      {status.isLoading ? <Skeleton className="mt-3 h-24 w-full rounded-2xl" /> : null}
      {status.isError ? <div className="mt-3"><InfoBox tone="warning">{errorText(status.error, t('common.error'))}</InfoBox></div> : null}

      {data ? (
        <>
          <div className="mt-3 rounded-2xl bg-bg p-3">
            <Switch checked={data.enabled} disabled={saving || (!data.enabled && missing.length > 0)} onChange={(v) => set('account.phoneVerification', v)} label={t('wa.require')} />
            <p className="mt-1 text-xs text-ink-soft">{t('wa.requireHint')}</p>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2" role="radiogroup" aria-label={t('wa.method')}>
            {MODES.map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={data.mode === m}
                disabled={saving}
                onClick={() => (data.mode === m ? undefined : set('account.phoneVerificationMode', m))}
                className={`anim-rise min-w-0 rounded-2xl border-2 p-3 text-left transition ${data.mode === m ? 'border-primary bg-primary-soft' : 'border-transparent bg-bg hover:border-primary/40'}`}
              >
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-extrabold text-ink-strong">{t(`wa.${m}` as TKey)}</span>
                  <Badge tone={m === 'user_sends' ? 'success' : 'warning'}>{t(m === 'user_sends' ? 'wa.free' : 'wa.paid')}</Badge>
                </span>
                <span className="mt-1 block text-xs text-ink-soft">{t(`wa.${m}Hint` as TKey)}</span>
              </button>
            ))}
          </div>

          {missing.length ? (
            <div className="mt-3">
              <InfoBox tone="warning">
                {t('wa.missing')}
                <span className="mt-1 flex flex-wrap gap-1">
                  {missing.map((v) => <code key={v} className="break-all rounded-lg bg-white/70 px-1.5 py-0.5 text-xs font-bold">{v}</code>)}
                </span>
              </InfoBox>
            </div>
          ) : null}

          <div className="mt-3 rounded-2xl bg-bg p-3">
            <div className="text-xs font-bold text-ink-soft">{t('wa.webhook')}</div>
            <div className="mt-1 flex items-center gap-2">
              <code className="min-w-0 flex-1 break-all text-xs font-semibold text-ink-strong">{data.webhookUrl}</code>
              <Button small variant="ghost" icon={copied ? <Check className="size-4" /> : <Copy className="size-4" />} onClick={() => copy(data.webhookUrl)}>
                <span className="sr-only">{t('wa.copy')}</span>
              </Button>
            </div>
          </div>

          <dl className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
            {[
              [t('wa.number'), data.businessNumber ?? '—'],
              [t('wa.lastMessage'), data.lastWebhookAt ? formatDate(data.lastWebhookAt, lang, true) : t('wa.never')],
              [t('wa.verified'), String(data.users.verified)],
              [t('wa.unverified'), String(data.users.unverified)],
            ].map(([label, value]) => (
              <div key={label} className="min-w-0 rounded-2xl bg-bg p-3">
                <dt className="text-xs text-ink-soft">{label}</dt>
                <dd className="break-words font-extrabold text-ink-strong">{value}</dd>
              </div>
            ))}
          </dl>
          {data.lastError ? <code className="mt-2 block break-all text-xs text-danger">{data.lastError.message}</code> : null}
          <p className="mt-2 text-xs text-ink-soft">{t('wa.manual')}</p>
        </>
      ) : null}
    </Card>
  );
}
