'use client';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, Bike, Flag, ListChecks, Megaphone, PartyPopper, ShieldAlert, UserPlus, Wifi, FilePlus2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, ErrorState, PageHeader, Segmented, Skeleton, StatCard, Badge, statusTone } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { formatMoney, formatNumber } from '@/lib/format';
import type { Dashboard } from '@/lib/types';

// palette catégorielle validée (écart daltonisme OK) : indigo + orange
const C1 = '#6A70E8';
const C2 = '#D9822B';
const GRID = '#EFF0F2';
const AXIS = '#6B7A96';

function ChartTip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-2xl border border-line bg-white px-3 py-2 text-xs shadow-pop">
      <div className="mb-1 font-extrabold text-ink-strong">{label}</div>
      {payload.map((p) => (
        <div key={p.name} className="flex items-center gap-2 font-semibold text-ink">
          <span className="size-2.5 rounded-full" style={{ background: p.color }} />
          {p.name} : <b className="text-ink-strong">{p.value}</b>
        </div>
      ))}
    </div>
  );
}

export default function DashboardPage() {
  const { t, te, lang } = useT();
  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const q = useQuery({ queryKey: ['dashboard', days], queryFn: () => api<Dashboard>('/admin/dashboard', { query: { days } }) });
  const d = q.data;

  const todo = d
    ? [
        { key: 'dash.pendingListings', n: d.todo.pendingListings, href: '/listings?status=PENDING_REVIEW', icon: <ListChecks className="size-6" />, tone: 'warning' as const },
        { key: 'dash.openReports', n: d.todo.openReports, href: '/reports', icon: <Flag className="size-6" />, tone: 'danger' as const },
        { key: 'dash.pendingIdentity', n: d.todo.pendingIdentity, href: '/identity', icon: <BadgeCheck className="size-6" />, tone: 'info' as const },
        { key: 'dash.pendingCouriers', n: d.todo.pendingCouriers, href: '/couriers', icon: <Bike className="size-6" />, tone: 'primary' as const },
        { key: 'dash.pendingPromotions', n: d.todo.pendingPromotions, href: '/promotions', icon: <Megaphone className="size-6" />, tone: 'success' as const },
      ]
    : [];
  const todoTotal = todo.reduce((a, b) => a + b.n, 0);

  const daily = (d?.daily ?? []).map((r) => ({ ...r, label: new Intl.DateTimeFormat(lang, { day: '2-digit', month: 'short' }).format(new Date(r.day)) }));
  const countries = Object.entries(d?.listings.byCountry ?? {})
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);
  const cats = (d?.listings.topCategories ?? []).slice(0, 8);

  return (
    <>
      <PageHeader
        title={t('dash.title')}
        subtitle={t('dash.subtitle', { days })}
        actions={
          <Segmented
            value={days}
            onChange={setDays}
            options={[
              { value: '7', label: t('dash.period.7') },
              { value: '30', label: t('dash.period.30') },
              { value: '90', label: t('dash.period.90') },
            ]}
          />
        }
      />

      {q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : !d ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-24 rounded-card" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {/* À traiter */}
          <section>
            <h2 className="mb-3 text-lg font-extrabold text-ink-strong">{t('dash.todo')}</h2>
            {todoTotal === 0 ? (
              <Card className="flex items-center gap-4">
                <span className="flex size-12 items-center justify-center rounded-2xl bg-success-soft text-success-dark">
                  <PartyPopper className="size-6" />
                </span>
                <span className="font-bold text-ink-strong">{t('dash.todoEmpty')}</span>
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
                {todo.map((x) => (
                  <Link key={x.key} href={x.href} className="block">
                    <StatCard label={t(x.key as 'dash.openReports')} value={formatNumber(x.n, lang)} icon={x.icon} tone={x.n > 0 ? x.tone : 'info'} />
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* Indicateurs */}
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label={t('dash.newUsers')} value={formatNumber(d.users.new, lang)} icon={<UserPlus className="size-6" />} tone="primary" />
            <StatCard label={t('dash.newListings')} value={formatNumber(d.listings.new, lang)} icon={<FilePlus2 className="size-6" />} tone="success" />
            <StatCard label={t('dash.online')} value={formatNumber(d.users.online, lang)} icon={<Wifi className="size-6" />} tone="info" />
            <StatCard label={t('dash.suspended')} value={formatNumber(d.users.suspended, lang)} icon={<ShieldAlert className="size-6" />} tone="danger" />
          </section>

          {/* Courbe */}
          <Card>
            <h3 className="mb-4 text-base font-extrabold text-ink-strong">{t('dash.growth')}</h3>
            <div className="h-64 w-full sm:h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={daily} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke={GRID} vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: AXIS, fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={24} />
                  <YAxis allowDecimals={false} tick={{ fill: AXIS, fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip content={<ChartTip />} cursor={{ stroke: '#A0ABBD', strokeDasharray: '3 3' }} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12, fontWeight: 700, color: AXIS }} />
                  <Line type="monotone" dataKey="users" name={t('dash.users')} stroke={C1} strokeWidth={2.5} dot={false} activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }} />
                  <Line type="monotone" dataKey="listings" name={t('dash.listings')} stroke={C2} strokeWidth={2.5} dot={false} activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <h3 className="mb-4 text-base font-extrabold text-ink-strong">{t('dash.topCategories')}</h3>
              <div style={{ height: Math.max(180, cats.length * 38) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={cats.map((c) => ({ name: c.name, count: c.count }))} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke={GRID} horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fill: AXIS, fontSize: 11 }} tickLine={false} axisLine={false} />
                    <YAxis type="category" dataKey="name" width={110} tick={{ fill: AXIS, fontSize: 12, fontWeight: 700 }} tickLine={false} axisLine={false} />
                    <Tooltip content={<ChartTip />} cursor={{ fill: '#EEF0FE' }} />
                    <Bar dataKey="count" name={t('dash.listings')} fill={C1} radius={[0, 6, 6, 0]} barSize={16} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card>
              <h3 className="mb-4 text-base font-extrabold text-ink-strong">{t('dash.byCountry')}</h3>
              <div style={{ height: Math.max(180, countries.length * 38) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={countries} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke={GRID} horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fill: AXIS, fontSize: 11 }} tickLine={false} axisLine={false} />
                    <YAxis type="category" dataKey="name" width={50} tick={{ fill: AXIS, fontSize: 12, fontWeight: 700 }} tickLine={false} axisLine={false} />
                    <Tooltip content={<ChartTip />} cursor={{ fill: '#EEF0FE' }} />
                    <Bar dataKey="value" name={t('dash.listings')} fill={C1} radius={[0, 6, 6, 0]} barSize={16} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <h3 className="mb-3 text-base font-extrabold text-ink-strong">{t('dash.ordersByStatus')}</h3>
              <div className="flex flex-wrap gap-2">
                {Object.entries(d.orders.byStatus).map(([s, n]) => (
                  <Badge key={s} tone={statusTone(s)} className="px-3 py-1.5 text-sm">
                    {te('OrderStatus', s)} · {formatNumber(n, lang)}
                  </Badge>
                ))}
                {Object.keys(d.orders.byStatus).length === 0 ? <span className="text-sm text-ink-soft">—</span> : null}
              </div>
            </Card>
            <Card>
              <h3 className="mb-3 text-base font-extrabold text-ink-strong">{t('dash.volume')}</h3>
              {d.orders.completedVolume.length === 0 ? (
                <p className="text-sm text-ink-soft">{t('dash.volumeEmpty')}</p>
              ) : (
                <div className="space-y-2">
                  {d.orders.completedVolume.map((v) => (
                    <div key={v.currency} className="flex items-center justify-between rounded-2xl bg-bg px-4 py-3">
                      <span className="text-sm font-semibold text-ink-soft">{t('dash.orders', { n: v.count })}</span>
                      <span className="text-lg font-extrabold text-ink-strong">{formatMoney(v.total, v.currency, lang)}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
