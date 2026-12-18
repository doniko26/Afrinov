'use client';
import { useQuery } from '@tanstack/react-query';
import { Activity, AlertTriangle, CheckCircle2, Cpu, Database, Download, FileSpreadsheet, Flag, HardDrive, ListChecks, RefreshCw, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, ErrorState, Field, Input, KV, PageHeader, Section, Skeleton, StatCard } from '@/components/ui';
import { useT, type TKey } from '@/i18n';
import { api, errorText } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { formatNumber } from '@/lib/format';
import { useAuth } from '@/lib/store';

interface SystemStatus {
  status: 'ok' | 'warning' | 'down';
  time: string;
  uptimeSec: number;
  node: string;
  env: string;
  database: { up: boolean; latencyMs: number };
  memory: { rssMb: number; heapUsedMb: number; heapTotalMb: number };
  scheduler: { enabled: boolean };
  storage: { driver: string };
  queues: { listingsPending: number; reportsOpen: number; identityPending: number; couriersPending: number; flaggedListings: number; rentalsPending: number };
  activity24h: { serverErrors: number; appErrors: number; newUsers: number; newListings: number; orders: number };
  alerts: string[];
}

const KINDS = [
  { kind: 'users', label: 'system.export.users', permission: 'users.view' },
  { kind: 'listings', label: 'system.export.listings', permission: 'listings.view_all' },
  { kind: 'orders', label: 'system.export.orders', permission: 'orders.view_all' },
  { kind: 'rentals', label: 'system.export.rentals', permission: 'orders.view_all' },
] as const;

function duration(sec: number): string {
  const d = Math.floor(sec / 86_400);
  const h = Math.floor((sec % 86_400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return d ? `${d} j ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
}

export default function SystemPage() {
  const { t, lang } = useT();
  const perms = useAuth((s) => s.user?.permissions) ?? [];
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const q = useQuery({ queryKey: ['system'], queryFn: () => api<SystemStatus>('/admin/system'), refetchInterval: 30_000 });
  const s = q.data;

  const run = async (kind: string) => {
    setBusy(kind);
    setMsg(null);
    try {
      await downloadFile(`/admin/exports/${kind}`, { from: from || undefined, to: to || undefined }, `export-${kind}.csv`);
      setMsg({ ok: true, text: t('system.downloaded') });
    } catch (e) {
      setMsg({ ok: false, text: errorText(e, t('system.exportError')) });
    } finally {
      setBusy(null);
    }
  };

  const tone = s?.status === 'ok' ? 'success' : s?.status === 'down' ? 'danger' : 'warning';
  const n = (v: number) => formatNumber(v, lang);

  return (
    <>
      <PageHeader
        title={t('system.title')}
        subtitle={t('system.subtitle')}
        actions={<Button small variant="soft" icon={<RefreshCw className={`size-4 ${q.isFetching ? 'animate-spin' : ''}`} />} onClick={() => q.refetch()}>{t('system.refresh')}</Button>}
      />

      {q.isError ? <ErrorState onRetry={() => q.refetch()} /> : !s ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div>
      ) : (
        <div className="space-y-4">
          <Card className={`anim-rise flex items-center gap-3 !p-4 ${s.status === 'ok' ? '' : 'ring-2 ring-warning/40'}`}>
            {s.status === 'ok' ? <CheckCircle2 className="size-8 shrink-0 text-success-dark" /> : <AlertTriangle className="size-8 shrink-0 text-warning" />}
            <div className="min-w-0 flex-1">
              <div className="text-base font-extrabold text-ink-strong">{t(`system.status.${s.status}` as TKey)}</div>
              <div className="text-xs text-ink-soft">{s.alerts.length ? t('system.alertsCount', { n: s.alerts.length }) : t('system.noAlert')}</div>
            </div>
            <Badge tone={tone}>{s.status.toUpperCase()}</Badge>
          </Card>

          {s.alerts.length ? (
            <div className="space-y-2">
              {s.alerts.map((a, i) => (
                <div key={a} className="anim-rise flex items-start gap-2 rounded-2xl bg-warning-soft px-4 py-3 text-sm font-semibold text-ink-strong" style={{ animationDelay: `${i * 40}ms` }}>
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
                  {t(`system.alert.${a}` as TKey)}
                </div>
              ))}
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label={t('system.database')} value={s.database.up ? `${n(s.database.latencyMs)} ms` : '—'} icon={<Database />} tone={s.database.up ? 'success' : 'danger'} hint={s.database.up ? t('system.up') : t('system.down')} />
            <StatCard label={t('system.memory')} value={`${n(s.memory.rssMb)} Mo`} icon={<Cpu />} tone={s.alerts.includes('memory_high') ? 'warning' : 'info'} hint={`${t('system.uptime')} ${duration(s.uptimeSec)}`} />
            <StatCard label={t('system.a.errors')} value={n(s.activity24h.serverErrors)} icon={<Activity />} tone={s.alerts.includes('errors_high') ? 'danger' : 'primary'} hint={`${t('system.a.appErrors')} : ${n(s.activity24h.appErrors)}`} href="/analytics" />
            <StatCard label={t('system.scheduler')} value={s.scheduler.enabled ? t('system.on') : t('system.off')} icon={<HardDrive />} tone={s.scheduler.enabled ? 'success' : 'warning'} hint={`${t('system.storage')} : ${s.storage.driver}`} />
          </div>

          <Section title={t('system.queues')} icon={<ListChecks className="size-5" />}>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              <StatCard label={t('system.q.listings')} value={n(s.queues.listingsPending)} icon={<ListChecks />} tone={s.alerts.includes('backlog_listings') ? 'warning' : 'primary'} href="/listings" />
              <StatCard label={t('system.q.flagged')} value={n(s.queues.flaggedListings)} icon={<ShieldCheck />} tone="info" href="/listings" />
              <StatCard label={t('system.q.reports')} value={n(s.queues.reportsOpen)} icon={<Flag />} tone={s.alerts.includes('backlog_reports') ? 'warning' : 'primary'} href="/reports" />
              <StatCard label={t('system.q.identity')} value={n(s.queues.identityPending)} icon={<Users />} tone={s.alerts.includes('backlog_identity') ? 'warning' : 'primary'} href="/identity" />
              <StatCard label={t('system.q.couriers')} value={n(s.queues.couriersPending)} icon={<UserPlus />} tone="primary" href="/couriers" />
              <StatCard label={t('system.q.rentals')} value={n(s.queues.rentalsPending)} icon={<ListChecks />} tone="info" />
            </div>
          </Section>

          <Section title={t('system.activity')} icon={<Activity className="size-5" />}>
            <KV label={t('system.a.users')}>{n(s.activity24h.newUsers)}</KV>
            <KV label={t('system.a.listings')}>{n(s.activity24h.newListings)}</KV>
            <KV label={t('system.a.orders')}>{n(s.activity24h.orders)}</KV>
            <KV label="Node · env">{s.node} · {s.env}</KV>
          </Section>
        </div>
      )}

      <div className="mt-4">
        <Section title={t('system.exports')} icon={<FileSpreadsheet className="size-5" />}>
          <p className="mb-3 text-sm text-ink-soft">{t('system.exportsHint')}</p>
          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t('system.from')}><Input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></Field>
            <Field label={t('system.to')}><Input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></Field>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {KINDS.filter((k) => perms.includes(k.permission)).map((k) => (
              <Button key={k.kind} variant="soft" className="w-full justify-between" loading={busy === k.kind} disabled={busy !== null} icon={<Download className="size-4" />} onClick={() => run(k.kind)}>
                {t(k.label as TKey)}
              </Button>
            ))}
          </div>
          {msg ? <p className={`mt-3 text-sm font-semibold ${msg.ok ? 'text-success-dark' : 'text-danger-dark'}`}>{msg.text}</p> : null}
        </Section>
      </div>
    </>
  );
}
