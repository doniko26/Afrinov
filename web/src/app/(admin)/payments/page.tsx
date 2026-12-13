'use client';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, Check, CreditCard, Crown, Hash, Rocket, Wallet, X } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, FilterSelect, FilterToggle, InfoBox, ListSkeleton, PageHeader, Pagination, Segmented, StatCard, StatusBadge, Toolbar } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { useAuth } from '@/lib/store';
import type { Paginated, PaymentRow, PayinRow, PayinsPage } from '@/lib/types';

export default function PaymentsPage() {
  const { t } = useT();
  const [tab, setTab] = useState<'manual' | 'online' | 'transfers'>('manual');
  return (
    <>
      <PageHeader title={t('payments.title')} subtitle={t('payments.subtitle')} />
      <div className="mb-4">
        <Segmented
          value={tab}
          onChange={(v) => setTab(v as 'manual' | 'online' | 'transfers')}
          options={[
            { value: 'manual', label: t('payments.tab.manual') },
            { value: 'online', label: t('payments.tab.online') },
            { value: 'transfers', label: t('payments.tab.transfers') },
          ]}
        />
      </div>
      {tab === 'manual' ? <ManualPayments /> : tab === 'online' ? <OnlinePayments /> : <TransferPayments />}
    </>
  );
}

function OnlinePayments() {
  const { t, te, lang } = useT();
  const [status, setStatus] = useState('');
  const [purpose, setPurpose] = useState('');
  const [provider, setProvider] = useState('');
  const [page, setPage] = useState(1);
  const list = useQuery({
    queryKey: ['payins', { status, purpose, provider, page }],
    queryFn: () => api<PayinsPage>('/admin/payins', { query: { status: status || undefined, purpose: purpose || undefined, provider: provider || undefined, page, limit: 12 } }),
    placeholderData: keepPreviousData,
  });
  const tone = (s: PayinRow['status']) => (s === 'PAID' ? 'success' : s === 'PENDING' ? 'warning' : 'danger') as 'success' | 'warning' | 'danger';
  return (
    <>
      {list.data && !list.data.configured ? <div className="mb-3"><InfoBox tone="warning">{t('payments.online.notConfigured')}</InfoBox></div> : null}
      {list.data && list.data.paidTotals.length > 0 ? (
        <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {list.data.paidTotals.map((x) => (
            <StatCard key={x.currency} icon={<CreditCard className="size-5" />} label={t('payments.online.collected', { currency: x.currency })} value={formatMoney(x.amount, x.currency, lang)} hint={t('payments.online.count', { n: x.count })} />
          ))}
        </div>
      ) : null}
      <Toolbar>
        <FilterSelect className="!max-w-none !flex-1 sm:!flex-none" label={t('common.status')} value={status} onChange={(v) => { setStatus(v); setPage(1); }} allLabel={t('common.all')} options={(['PENDING', 'PAID', 'FAILED', 'CANCELLED'] as const).map((x) => ({ value: x, label: te('PayinStatus', x) }))} />
        <FilterSelect className="!max-w-none !flex-1 sm:!flex-none" label={t('payments.provider')} value={provider} onChange={(v) => { setProvider(v); setPage(1); }} allLabel={t('common.all')} options={[{ value: 'cinetpay', label: 'CinetPay' }, { value: 'stripe', label: 'Stripe' }, { value: 'manual', label: 'SEPA / ACH' }]} />
        <FilterSelect className="!max-w-none !flex-1 sm:!flex-none" label={t('payments.online.purpose')} value={purpose} onChange={(v) => { setPurpose(v); setPage(1); }} allLabel={t('common.all')} options={(['PROMOTION', 'SUBSCRIPTION', 'ORDER', 'AD'] as const).map((x) => ({ value: x, label: te('PaymentPurpose', x) }))} />
      </Toolbar>
      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton />
      ) : list.data.items.length === 0 ? (
        <EmptyState icon={<CreditCard className="size-9" />} title={t('payments.online.empty')} body={t('payments.online.emptyBody')} />
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            {list.data.items.map((p) => (
              <Card key={p.id} className="anim-rise flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={tone(p.status)}>{te('PayinStatus', p.status)}</Badge>
                  <Badge tone="primary">{te('PaymentPurpose', p.purpose)}</Badge>
                  {p.method ? <Badge>{p.method}</Badge> : null}
                  {p.provider ? <Badge tone="info">{p.provider}{p.channel ? ` · ${p.channel}` : ''}</Badge> : null}
                </div>
                <div className="min-w-0 text-xs text-ink-soft">
                  <div className="truncate font-extrabold text-sm text-ink-strong">{p.user.displayName}</div>
                  {p.user.email}
                </div>
                <div className="flex items-center justify-between rounded-2xl bg-bg px-4 py-3 text-sm">
                  <span className="font-bold text-ink">{formatDate(p.paidAt ?? p.createdAt, lang, true)}</span>
                  <span className="font-extrabold text-primary-dark">{formatMoney(p.amount, p.currencyCode, lang)}</span>
                </div>
                <div className="flex items-center gap-2 rounded-2xl border border-dashed border-line-strong px-4 py-2.5 text-sm">
                  <Hash className="size-4 shrink-0 text-ink-soft" />
                  <span className="ml-auto select-all break-all font-mono text-[12px] font-bold text-ink-strong">{p.transactionId}</span>
                </div>
                {p.failureReason ? <div className="text-xs font-semibold text-danger">{p.failureReason}</div> : null}
              </Card>
            ))}
          </div>
          <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />
        </div>
      )}
    </>
  );
}

function ManualPayments() {
  const { t, te, tl, lang } = useT();
  const can = useAuth((s) => s.can);
  const qc = useQueryClient();
  const [status, setStatus] = useState('PENDING_PAYMENT');
  const [page, setPage] = useState(1);
  const [reject, setReject] = useState<PaymentRow | null>(null);
  const list = useQuery({
    queryKey: ['payments', { status, page }],
    queryFn: () => api<Paginated<PaymentRow>>('/admin/billing/payments', { query: { status, page, limit: 12 } }),
    placeholderData: keepPreviousData,
  });
  const validate = useAction((r: PaymentRow) => ({ path: `/admin/billing/payments/${r.kind}/${r.id}/validate` }), { invalidate: [['payments'], ['billing-revenue'], ['promotions'], ['dashboard']], success: 'payments.validated' });

  return (
    <>
      <Toolbar>
        <FilterSelect className="!max-w-none !flex-1 sm:!flex-none" label={t('common.status')} value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={(['PENDING_PAYMENT', 'ACTIVE', 'EXPIRED', 'CANCELLED'] as const).map((x) => ({ value: x, label: te('PromotionStatus', x) }))} />
      </Toolbar>
      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton />
      ) : list.data.items.length === 0 ? (
        <EmptyState icon={<Wallet className="size-9" />} title={t('payments.empty')} body={t('payments.emptyBody')} />
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            {list.data.items.map((p) => {
              const free = p.amount === 0;
              return (
                <Card key={`${p.kind}-${p.id}`} className="anim-rise flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge group="PromotionStatus" value={p.status} />
                    <Badge tone={p.kind === 'PROMOTION' ? 'primary' : 'info'}>
                      {p.kind === 'PROMOTION' ? <Rocket className="size-3" /> : <Crown className="size-3" />}
                      {t(p.kind === 'PROMOTION' ? 'payments.kind.promotion' : 'payments.kind.subscription')}
                    </Badge>
                    {free ? <Badge tone="success">{t('payments.free')}</Badge> : null}
                  </div>
                  <div className="min-w-0">
                    <div className="line-clamp-2 font-extrabold text-ink-strong">{tl(p.planName)}</div>
                    <div className="text-xs text-ink-soft">{p.listing ? `${p.listing.title} · ${p.listing.reference} · ` : ''}{p.user.displayName} · {p.user.email}</div>
                  </div>
                  <div className="flex items-center justify-between rounded-2xl bg-bg px-4 py-3 text-sm">
                    <span className="font-bold text-ink">{p.paymentMethod ? te('PaymentMethod', p.paymentMethod) : '—'}</span>
                    <span className="font-extrabold text-primary-dark">{formatMoney(p.amount, p.currencyCode, lang)}</span>
                  </div>
                  {p.paymentReference ? (
                    <div className="flex items-center gap-2 rounded-2xl border border-dashed border-line-strong px-4 py-2.5 text-sm">
                      <Hash className="size-4 shrink-0 text-ink-soft" />
                      <span className="text-ink-soft">{t('payments.reference')}</span>
                      <span className="ml-auto select-all break-all font-mono text-[13px] font-bold text-ink-strong">{p.paymentReference}</span>
                    </div>
                  ) : null}
                  <div className="text-xs font-semibold text-ink-soft">{formatDate(p.createdAt, lang, true)}{p.endsAt ? ` · ${t('promotions.until', { date: formatDate(p.endsAt, lang) })}` : ''}</div>
                  {can('promotions.manage') && p.status === 'PENDING_PAYMENT' ? (
                    <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                      <Button small icon={<Check className="size-4" />} loading={validate.isPending && validate.variables?.id === p.id} onClick={() => validate.mutate(p)}>{t('payments.validate')}</Button>
                      <Button small variant="secondary" icon={<X className="size-4" />} onClick={() => setReject(p)}>{t('payments.reject')}</Button>
                    </div>
                  ) : null}
                </Card>
              );
            })}
          </div>
          <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />
        </div>
      )}
      {reject ? (
        <ConfirmDialog
          title={t('payments.reject')}
          body={`${tl(reject.planName)} — ${reject.user.displayName}`}
          onConfirm={() => api(`/admin/billing/payments/${reject.kind}/${reject.id}/reject`, { method: 'POST' }).then(() => { void qc.invalidateQueries({ queryKey: ['payments'] }); void qc.invalidateQueries({ queryKey: ['promotions'] }); })}
          onClose={() => setReject(null)}
        />
      ) : null}
    </>
  );
}

function TransferPayments() {
  const { t, te, lang } = useT();
  const can = useAuth((s) => s.can);
  const qc = useQueryClient();
  const [declared, setDeclared] = useState(false);
  const [status, setStatus] = useState('PENDING');
  const [page, setPage] = useState(1);
  const [confirm, setConfirm] = useState<PayinRow | null>(null);
  const [reject, setReject] = useState<PayinRow | null>(null);
  const list = useQuery({
    queryKey: ['payins', 'transfers', { status, declared, page }],
    queryFn: () => api<PayinsPage>('/admin/payins', { query: { provider: 'manual', status, declared: declared || undefined, page, limit: 12 } }),
    placeholderData: keepPreviousData,
  });
  const done = () => { void qc.invalidateQueries({ queryKey: ['payins'] }); void qc.invalidateQueries({ queryKey: ['escrow'] }); void qc.invalidateQueries({ queryKey: ['dashboard'] }); };
  const manage = can('promotions.manage');
  return (
    <>
      <Toolbar>
        <FilterSelect className="!max-w-none !flex-1 sm:!flex-none" label={t('common.status')} value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={(['PENDING', 'PAID', 'FAILED'] as const).map((x) => ({ value: x, label: te('PayinStatus', x) }))} />
        <FilterToggle checked={declared} onChange={(v) => { setDeclared(v); setPage(1); }} label={t('payments.transfer.onlyDeclared')} />
      </Toolbar>
      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton />
      ) : list.data.items.length === 0 ? (
        <EmptyState icon={<Banknote className="size-9" />} title={t('payments.transfer.empty')} body={t('payments.transfer.emptyBody')} />
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            {list.data.items.map((p) => (
              <Card key={p.id} className="anim-rise flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={p.status === 'PAID' ? 'success' : p.status === 'PENDING' ? 'warning' : 'danger'}>{te('PayinStatus', p.status)}</Badge>
                  <Badge tone={p.declaredAt ? 'success' : 'neutral'}>{p.declaredAt ? t('payments.transfer.declared') : t('payments.transfer.notDeclared')}</Badge>
                  {p.payerCountryCode ? <Badge tone="info">{p.payerCountryCode}</Badge> : null}
                </div>
                <div className="min-w-0 text-xs text-ink-soft">
                  <div className="truncate text-sm font-extrabold text-ink-strong">{p.user.displayName}</div>
                  {p.user.email}
                </div>
                <div className="flex items-center justify-between rounded-2xl bg-bg px-4 py-3 text-sm">
                  <span className="font-bold text-ink">{formatDate(p.declaredAt ?? p.createdAt, lang, true)}</span>
                  <span className="font-extrabold text-primary-dark">{formatMoney(p.amount, p.currencyCode, lang)}</span>
                </div>
                <div className="space-y-1.5 rounded-2xl border border-dashed border-line-strong px-4 py-2.5 text-sm">
                  <div className="flex items-center gap-2"><Hash className="size-4 shrink-0 text-ink-soft" /><span className="text-xs font-bold text-ink-soft">{t('payments.transfer.reference')}</span><span className="ml-auto select-all break-all font-mono text-[13px] font-bold text-ink-strong">{p.transactionId}</span></div>
                  {p.proofRef ? <div className="flex items-center gap-2 text-xs"><span className="font-bold text-ink-soft">{t('payments.transfer.proof')}</span><span className="ml-auto select-all break-all font-mono font-bold text-ink-strong">{p.proofRef}</span></div> : null}
                </div>
                {p.failureReason ? <div className="text-xs font-semibold text-danger">{p.failureReason}</div> : null}
                {manage && p.status === 'PENDING' ? (
                  <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                    <Button small icon={<Check className="size-4" />} onClick={() => setConfirm(p)}>{t('payments.transfer.confirm')}</Button>
                    <Button small variant="secondary" icon={<X className="size-4" />} onClick={() => setReject(p)}>{t('payments.transfer.reject')}</Button>
                  </div>
                ) : null}
              </Card>
            ))}
          </div>
          <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />
        </div>
      )}
      {confirm ? (
        <ConfirmDialog
          tone="primary"
          title={t('payments.transfer.confirm')}
          body={t('payments.transfer.confirmBody', { amount: formatMoney(confirm.amount, confirm.currencyCode, lang), ref: confirm.transactionId })}
          onConfirm={() => api(`/admin/payins/${confirm.id}/confirm-transfer`, { method: 'POST', body: {} }).then(done)}
          onClose={() => setConfirm(null)}
        />
      ) : null}
      {reject ? (
        <ConfirmDialog
          title={t('payments.transfer.reject')}
          body={t('payments.transfer.rejectBody')}
          onConfirm={() => api(`/admin/payins/${reject.id}/reject-transfer`, { method: 'POST', body: {} }).then(done)}
          onClose={() => setReject(null)}
        />
      ) : null}
    </>
  );
}
