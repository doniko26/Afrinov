'use client';
import { useQuery } from '@tanstack/react-query';
import { Bug, CreditCard, FilePlus2, ShoppingBag, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge, Card, EmptyState, ErrorState, PageHeader, Section, Segmented, Skeleton, StatCard } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { formatDate, formatNumber } from '@/lib/format';
import type { FunnelData } from '@/lib/types';

const C1 = '#6A70E8';
const GRID = '#EFF0F2';
const AXIS = '#6B7A96';

export default function AnalyticsPage() {
  const { t, lang } = useT();
  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const q = useQuery({ queryKey: ['analytics', days], queryFn: () => api<FunnelData>('/admin/analytics/funnel', { query: { days } }) });
  const d = q.data;
  const max = Math.max(1, ...(d?.funnel.map((f) => f.users) ?? [1]));
  const chart = (d?.funnel ?? []).map((f) => ({ name: t(`analytics.step.${f.name}` as never), users: f.users, events: f.events }));

  return (
    <>
      <PageHeader title={t('analytics.title')} subtitle={t('analytics.subtitle')} actions={<Segmented compact value={days} onChange={(v) => setDays(v as '7' | '30' | '90')} options={[{ value: '7', label: '7j' }, { value: '30', label: '30j' }, { value: '90', label: '90j' }]} />} />
      {q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : !d ? (
        <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-72" /></div>
      ) : (
        <div className="space-y-4 sm:space-y-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard icon={<UserPlus />} label={t('analytics.kpi.users')} value={formatNumber(d.kpis.newUsers, lang)} />
            <StatCard icon={<FilePlus2 />} label={t('analytics.kpi.listings')} value={formatNumber(d.kpis.newListings, lang)} tone="info" delay={60} />
            <StatCard icon={<ShoppingBag />} label={t('analytics.kpi.orders')} value={formatNumber(d.kpis.orders, lang)} tone="success" delay={120} />
            <StatCard icon={<CreditCard />} label={t('analytics.kpi.payments')} value={formatNumber(d.kpis.paidPayments, lang)} tone="warning" delay={180} />
          </div>

          <Section title={t('analytics.funnel')}>
            {d.funnel.every((f) => f.events === 0) ? (
              <EmptyState icon={<Bug className="size-9" />} title={t('analytics.noEvents')} body={t('analytics.noEventsBody')} />
            ) : (
              <>
                <div className="space-y-2.5">
                  {d.funnel.map((f, i) => {
                    const prev = i > 0 ? d.funnel[i - 1].users : 0;
                    const conv = i > 0 && prev > 0 ? Math.round((f.users / prev) * 100) : null;
                    return (
                      <div key={f.name}>
                        <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                          <span className="font-bold text-ink-strong">{t(`analytics.step.${f.name}` as never)}</span>
                          <span className="flex items-center gap-2 text-xs font-semibold text-ink-soft">
                            {conv !== null ? <Badge tone={conv >= 50 ? 'success' : conv >= 20 ? 'warning' : 'danger'}>{conv}%</Badge> : null}
                            <b className="text-ink-strong">{formatNumber(f.users, lang)}</b> · {formatNumber(f.events, lang)} {t('analytics.events')}
                          </span>
                        </div>
                        <div className="h-3 overflow-hidden rounded-full bg-bg">
                          <div className="h-full rounded-full bg-gradient-to-r from-primary to-primary-dark transition-all duration-700" style={{ width: `${Math.max(2, (f.users / max) * 100)}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-5 h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chart} margin={{ left: -16, right: 8, top: 8 }}>
                      <CartesianGrid stroke={GRID} vertical={false} />
                      <XAxis dataKey="name" tick={{ fill: AXIS, fontSize: 10 }} interval={0} angle={-25} textAnchor="end" height={60} tickLine={false} axisLine={false} />
                      <YAxis tick={{ fill: AXIS, fontSize: 11 }} tickLine={false} axisLine={false} allowDecimals={false} />
                      <Tooltip cursor={{ fill: '#F4F5F7' }} />
                      <Bar dataKey="users" name={t('analytics.users')} fill={C1} radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </>
            )}
          </Section>

          <Section title={t('analytics.errors')}>
            {d.errors.length === 0 ? (
              <p className="rounded-2xl bg-success-soft px-4 py-3 text-sm font-bold text-success">{t('analytics.noErrors')}</p>
            ) : (
              <div className="space-y-2">
                {d.errors.map((e, i) => (
                  <Card key={i} className="!p-3 sm:!p-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="danger">{e.source}</Badge>
                      {e.platform ? <Badge>{e.platform}</Badge> : null}
                      <Badge tone="warning">×{e.count}</Badge>
                      <span className="ml-auto text-xs font-semibold text-ink-soft">{formatDate(e.lastAt, lang, true)}</span>
                    </div>
                    <div className="mt-2 break-words text-sm font-bold text-ink-strong">{e.message}</div>
                    {e.path ? <div className="mt-0.5 break-all font-mono text-xs text-ink-soft">{e.path}</div> : null}
                  </Card>
                ))}
              </div>
            )}
          </Section>
        </div>
      )}
    </>
  );
}
