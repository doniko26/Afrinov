'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MailCheck, MailWarning, RefreshCw, Send } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, InfoBox, Input, Skeleton } from '@/components/ui';
import { useT, type TKey } from '@/i18n';
import { api, errorText } from '@/lib/api';
import { toast, useAuth } from '@/lib/store';

type Name = 'resend' | 'gmail' | 'brevo' | 'smtp';
interface Status {
  ready: boolean;
  providers: { name: Name; from: string; ok: boolean; error?: string; problem?: string }[];
  lastSuccessAt: string | null;
  lastFailure: { at: string; provider: Name | null; error: string; problem: string } | null;
}
interface TestResult { ok: boolean; to: string; provider: Name | 'console' | null; error?: string; problem?: string }

const NAMES: Record<Name, string> = { resend: 'Resend', gmail: 'Gmail', brevo: 'Brevo', smtp: 'SMTP' };

/** Diagnostic des e-mails : état de chaque service d'envoi + e-mail de test. */
export function MailCard() {
  const { t } = useT();
  const qc = useQueryClient();
  const user = useAuth((s) => s.user);
  const [to, setTo] = useState('');
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const status = useQuery({ queryKey: ['mail-status'], queryFn: () => api<Status>('/admin/mail/status') });
  const data = status.data;

  const help = (problem?: string) => t(`mail.problem.${problem ?? 'unknown'}` as TKey);

  const recheck = async () => {
    setChecking(true);
    try {
      qc.setQueryData(['mail-status'], await api<Status>('/admin/mail/status', { query: { force: true } }));
    } catch (e) {
      toast.error(errorText(e, t('common.error')));
    } finally {
      setChecking(false);
    }
  };

  const test = async () => {
    setSending(true);
    setResult(null);
    try {
      const res = await api<TestResult>('/admin/mail/test', { method: 'POST', body: to.trim() ? { to: to.trim() } : {} });
      setResult(res);
      void status.refetch();
    } catch (e) {
      toast.error(errorText(e, t('common.error')));
    } finally {
      setSending(false);
    }
  };

  return (
    <Card className="mb-4">
      <div className="flex flex-wrap items-center gap-2">
        {data && !data.ready ? <MailWarning className="size-5 shrink-0 text-danger" /> : <MailCheck className="size-5 shrink-0 text-success" />}
        <h2 className="min-w-0 flex-[1_1_9rem] font-extrabold text-ink-strong">{t('mail.title')}</h2>
        {data ? <Badge tone={data.ready ? 'success' : 'danger'}>{data.ready ? t('mail.ready') : t('mail.down')}</Badge> : null}
        <Button small variant="ghost" loading={checking} icon={<RefreshCw className="size-4" />} onClick={recheck}>{t('mail.recheck')}</Button>
      </div>

      {status.isLoading ? <Skeleton className="mt-3 h-16 w-full rounded-2xl" /> : null}
      {status.isError ? <div className="mt-3"><InfoBox tone="warning">{errorText(status.error, t('common.error'))}</InfoBox></div> : null}
      {data && data.providers.length === 0 ? <div className="mt-3"><InfoBox tone="warning">{t('mail.none')}</InfoBox></div> : null}

      {data?.providers.length ? (
        <ul className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
          {data.providers.map((p) => (
            <li key={p.name} className="anim-rise min-w-0 rounded-2xl bg-bg p-3">
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-ink-strong">{NAMES[p.name]}</span>
                <Badge tone={p.ok ? 'success' : 'danger'}>{p.ok ? t('mail.ok') : t('mail.ko')}</Badge>
              </div>
              <div className="break-all text-xs text-ink-soft">{p.from}</div>
              {!p.ok ? (
                <>
                  <p className="mt-2 text-sm font-semibold text-danger-dark">{help(p.problem)}</p>
                  <code className="mt-1 block break-all text-xs text-ink-soft">{p.error}</code>
                </>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <Input type="email" className="sm:flex-1" value={to} onChange={(e) => setTo(e.target.value)} placeholder={user?.email ?? t('mail.to')} aria-label={t('mail.to')} />
        <Button loading={sending} icon={<Send className="size-4" />} onClick={test}>{t('mail.test')}</Button>
      </div>
      {result ? (
        <div className="mt-3">
          <InfoBox tone={result.ok ? 'info' : 'warning'}>
            {result.ok ? t('mail.sent', { to: result.to }) : `${help(result.problem)} — ${result.error ?? ''}`}
          </InfoBox>
        </div>
      ) : null}
    </Card>
  );
}
