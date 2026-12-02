'use client';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, BarChart3, Bike, FilePlus2, Flag, ListChecks, Megaphone, PartyPopper, ShieldAlert, Sparkles, UserPlus, Wifi } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge, Card, CountUp, ErrorState, Segmented, Skeleton, StatCard, statusTone } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { formatMoney, formatNumber } from '@/lib/format';
import { useAuth } from '@/lib/store';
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

/** Zone de graphique vide : une ligne discrète plutôt qu'un grand cadre blanc. */
function NoData({ text }: { text: string }) {
  return (
    <div className="flex items-center justify-center gap-2 rounded-2xl bg-bg px-4 py-6 text-sm font-semibold text-ink-soft">
      <BarChart3 className="size-5 text-muted" />
      {text}
    </div>
  );
}

export default function DashboardPage() {
  const { t, te, lang } = useT();
  const user = useAuth((s) => s.user);
  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const q = useQuery({ queryKey: ['dashboard', days], queryFn: () => api<Dashboard>('/admin/dashboard', { query: { days } }) });
  const d = q.data;

  const todo = d
    ? [
        { key: 'dash.pendingListings', n: d.todo.pendingListings, href: '/listings?status=PENDING_REVIEW', icon: <ListChecks />, tone: 'warning' as const },
        { key: 'dash.openReports', n: d.todo.openReports, href: '/reports', icon: <Flag />, tone: 'danger' as const },
        { key: 'dash.pendingIdentity', n: d.todo.pendingIdentity, href: '/identity', icon: <BadgeCheck />, tone: 'info' as const },
        { key: 'dash.pendingCouriers', n: d.todo.pendingCouriers, href: '/couriers', icon: <Bike />, tone: 'primary' as const },
        { key: 'dash.pendingPromotions', n: d.todo.pendingPromotions, href: '/promotions', icon: <Megaphone />, tone: 'success' as const },
      ]
    : [];
  const todoTotal = todo.reduce((a, b) => a + b.n, 0);

  const daily = (d?.daily ?? []).map((r) => ({ ...r, label: new Intl.DateTimeFormat(lang, { day: '2-digit', month: 'short' }).format(new Date(r.day)) }));
  const hasDaily = daily.some((r) => r.users > 0 || r.listings > 0);
  const countries = Object.entries(d?.listings.byCountry ?? {})
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);
  const cats = (d?.listings.topCategories ?? []).slice(0, 8);
  const firstName = (user?.displayName ?? '').split(' ')[0] || 'Admin';

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* bandeau d'accueil : dégradé aux couleurs du logo */}
      <section className="anim-rise relative overflow-hidden rounded-[28px] bg-gradient-to-br from-navy via-[#243f8a] to-primary-dark p-4 text-white shadow-[0_18px_40px_-14px_rgba(23,48,107,0.65)] sm:p-6">
        <span className="anim-float pointer-events-none absolute -right-10 -top-12 size-44 rounded-full bg-orange/30 blur-2xl" />
        <span className="pointer-events-none absolute -bottom-16 -left-10 size-44 rounded-full bg-primary/40 blur-2xl" />
        <div className="relative flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-bold text-white/70">
              <Sparkles className="size-3.5 text-orange" />
              {t('dash.subtitle', { days })}
            </div>
            <h2 className="mt-1 truncate text-2xl font-extrabold leading-tight sm:text-3xl">{t('dash.hello', { name: firstName })}</h2>
            {d ? (
              <span className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold ${todoTotal > 0 ? 'bg-orange text-navy' : 'bg-white/15 text-white'}`}>
                {todoTotal > 0 ? <Flag className="size-3.5" /> : <PartyPopper className="size-3.5" />}
                {todoTotal > 0 ? t('dash.todoCount', { n: todoTotal }) : t('dash.allClear')}
              </span>
            ) : null}
          </div>
          <Segmented
            compact
            className="self-start !bg-white/15 backdrop-blur [&_button]:!text-white/80 [&_button.bg-white]:!bg-white [&_button.bg-white]:!text-navy"
            value={days}
            onChange={setDays}
            options={[
              { value: '7', label: t('dash.period.7') },
              { value: '30', label: t('dash.period.30') },
              { value: '90', label: t('dash.period.90') },
            ]}
          />
        </div>
      </section>

      {q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : !d ? (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-28 rounded-card" />
          ))}
        </div>
      ) : (
        <>
          {/* Indicateurs : toujours 2 × 2 sur téléphone */}
          <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <StatCard delay={0} label={t('dash.newUsers')} value={<CountUp value={d.users.new} lang={lang} />} icon={<UserPlus />} tone="primary" />
            <StatCard delay={60} label={t('dash.newListings')} value={<CountUp value={d.listings.new} lang={lang} />} icon={<FilePlus2 />} tone="success" />
            <StatCard delay={120} label={t('dash.online')} value={<CountUp value={d.users.online} lang={lang} />} icon={<Wifi />} tone="info" />
            <StatCard delay={180} label={t('dash.suspended')} value={<CountUp value={d.users.suspended} lang={lang} />} icon={<ShieldAlert />} tone="danger" />
          </section>

          {/* À traiter */}
          <section>
            <h2 className="mb-2 px-1 text-base font-extrabold text-ink-strong sm:mb-3 sm:text-lg">{t('dash.todo')}</h2>
            {todoTotal === 0 ? (
              <Card className="flex items-center gap-3 !p-3">
                <span className="flex size-10 items-center justify-center rounded-2xl bg-success-soft text-success-dark">
                  <PartyPopper className="size-5" />
                </span>
                <span className="text-sm font-bold text-ink-strong">{t('dash.todoEmpty')}</span>
              </Card>
            ) : (
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-5">
                {todo.map((x, i) => (
                  <Link key={x.key} href={x.href} className={`block ${todo.length % 2 === 1 && i === todo.length - 1 ? 'max-lg:col-span-2' : ''}`}>
                    <StatCard delay={i * 50} label={t(x.key as 'dash.openReports')} value={<CountUp value={x.n} lang={lang} />} icon={x.icon} tone={x.n > 0 ? x.tone : 'info'} />
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* Courbe */}
          <Card>
            <h3 className="mb-3 text-sm font-extrabold text-ink-strong sm:text-base">{t('dash.growth')}</h3>
            {hasDaily ? (
              <div className="h-52 w-full sm:h-72">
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
            ) : (
              <NoData text={t('common.noData')} />
            )}
          </Card>

          <div className="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-2">
            <Card>
              <h3 className="mb-3 text-sm font-extrabold text-ink-strong sm:text-base">{t('dash.topCategories')}</h3>
              {cats.length === 0 ? (
                <NoData text={t('common.noData')} />
              ) : (
                <div style={{ height: Math.max(160, cats.length * 38) }}>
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
              )}
            </Card>

            <Card>
              <h3 className="mb-3 text-sm font-extrabold text-ink-strong sm:text-base">{t('dash.byCountry')}</h3>
              {countries.length === 0 ? (
                <NoData text={t('common.noData')} />
              ) : (
                <div style={{ height: Math.max(160, countries.length * 38) }}>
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
              )}
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-2">
            <Card>
              <h3 className="mb-2.5 text-sm font-extrabold text-ink-strong sm:text-base">{t('dash.ordersByStatus')}</h3>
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
              <h3 className="mb-2.5 text-sm font-extrabold text-ink-strong sm:text-base">{t('dash.volume')}</h3>
              {d.orders.completedVolume.length === 0 ? (
                <p className="text-sm text-ink-soft">{t('dash.volumeEmpty')}</p>
              ) : (
                <div className="space-y-2">
                  {d.orders.completedVolume.map((v) => (
                    <div key={v.currency} className="flex items-center justify-between rounded-2xl bg-bg px-4 py-2.5">
                      <span className="text-sm font-semibold text-ink-soft">{t('dash.orders', { n: v.count })}</span>
                      <span className="text-lg font-extrabold text-ink-strong">{formatMoney(v.total, v.currency, lang)}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
