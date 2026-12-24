'use client';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowDownToLine, Banknote, Hourglass, Phone, Plane, ShieldCheck, Undo2, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, EmptyState, ErrorState, ListSkeleton, PageHeader, Pagination, ReasonDialog, Segmented, StatCard } from '@/components/ui';
import { InspectionDialog } from '@/components/inspection-dialog';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { useAuth } from '@/lib/store';
import type { EscrowOrder, EscrowPage, EscrowView } from '@/lib/types';

const VIEWS: EscrowView[] = ['held', 'payout', 'refund', 'dispute', 'deposit', 'done'];

export default function EscrowPage() {
  const { t, te, lang } = useT();
  const can = useAuth((s) => s.can);
  const qc = useQueryClient();
  const [view, setView] = useState<EscrowView>('payout');
  const [page, setPage] = useState(1);
  const [action, setAction] = useState<{ kind: 'payout' | 'refund'; order: EscrowOrder } | null>(null);
  const list = useQuery({
    queryKey: ['escrow', { view, page }],
    queryFn: () => api<EscrowPage>('/admin/escrow', { query: { view, page, limit: 12 } }),
    placeholderData: keepPreviousData,
  });
  const [depositAction, setDepositAction] = useState<{ kind: 'decide' | 'settle'; order: EscrowOrder } | null>(null);
  const [retained, setRetained] = useState('');
  const [inspect, setInspect] = useState<EscrowOrder | null>(null);
  const manage = can('promotions.manage');
  const sum = list.data?.summary;
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['escrow'] }); };
  const money = (rows: { currency: string; amount: number }[]) => (rows.length ? rows.map((r) => formatMoney(r.amount, r.currency, lang)).join(' · ') : '—');

  return (
    <>
      <PageHeader title={t('escrow.title')} subtitle={t('escrow.subtitle')} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={<ShieldCheck />} label={t('escrow.stat.held')} value={sum ? <span className="text-xl sm:text-2xl">{money(sum.held)}</span> : '…'} tone="info" />
        <StatCard icon={<Banknote />} label={t('escrow.stat.toPayout')} value={sum ? <span className="text-xl sm:text-2xl">{money(sum.toPayout)}</span> : '…'} tone="success" hint={sum && sum.toPayout.length ? t('escrow.stat.fees', { amount: sum.toPayout.map((r) => formatMoney(r.fees, r.currency, lang)).join(' · ') }) : undefined} />
        <StatCard icon={<Undo2 />} label={t('escrow.stat.toRefund')} value={sum?.toRefund ?? '…'} tone="warning" />
        <StatCard icon={<AlertTriangle />} label={t('escrow.stat.disputes')} value={sum?.disputes ?? '…'} tone="danger" />
      </div>
      <div className="mb-4 overflow-x-auto pb-1">
        <Segmented value={view} onChange={(v) => { setView(v as EscrowView); setPage(1); }} options={VIEWS.map((v) => ({ value: v, label: v === 'deposit' && sum?.deposits ? `${t('escrow.view.deposit')} (${sum.deposits})` : t(`escrow.view.${v}` as const) }))} />
      </div>
      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton />
      ) : list.data.items.length === 0 ? (
        <EmptyState icon={<Hourglass className="size-9" />} title={t('escrow.empty')} body={t('escrow.emptyBody')} />
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            {list.data.items.map((o) => (
              <Card key={o.id} className="anim-rise flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  {o.listing.thumbUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={o.listing.thumbUrl} alt="" className="size-14 shrink-0 rounded-2xl object-cover" />
                  ) : (
                    <div className="size-14 shrink-0 rounded-2xl bg-bg" />
                  )}
                  <div className="min-w-0">
                    <div className="truncate font-extrabold text-ink-strong">{o.listing.title}</div>
                    <div className="text-xs text-ink-soft">#{o.reference} · {formatDate(o.dates.createdAt, lang, true)}</div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone="primary">{o.escrow?.status ?? '—'}</Badge>
                  <Badge>{o.status}</Badge>
                  {o.kind && o.kind !== 'PURCHASE' ? <Badge tone="info">{te('OrderKind', o.kind)}</Badge> : null}
                  {o.diaspora ? <Badge tone="success"><Plane className="size-3" />{t('escrow.diaspora.badge')}</Badge> : null}
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-2xl bg-bg px-2 py-2"><div className="text-sm font-extrabold text-ink-strong">{formatMoney(o.total, o.currency, lang)}</div><div className="text-[10px] font-bold uppercase text-ink-soft">{t('escrow.total')}</div></div>
                  <div className="rounded-2xl bg-bg px-2 py-2"><div className="text-sm font-extrabold text-warning">{formatMoney(o.escrow?.platformFee ?? 0, o.currency, lang)}</div><div className="text-[10px] font-bold uppercase text-ink-soft">{t('escrow.fee')}</div></div>
                  <div className="rounded-2xl bg-bg px-2 py-2"><div className="text-sm font-extrabold text-success">{formatMoney(o.escrow?.sellerReceives ?? 0, o.currency, lang)}</div><div className="text-[10px] font-bold uppercase text-ink-soft">{t('escrow.sellerGets')}</div></div>
                </div>
                <div className="space-y-1.5 text-sm">
                  <div className="flex items-center gap-2"><span className="w-20 shrink-0 text-xs font-bold uppercase text-ink-soft">{t('escrow.buyer')}</span><span className="truncate font-bold text-ink">{o.buyer.displayName}</span>{o.buyerContact ? <a href={`tel:${o.buyerContact}`} className="ml-auto inline-flex items-center gap-1 text-xs font-bold text-primary"><Phone className="size-3.5" />{o.buyerContact}</a> : null}</div>
                  <div className="flex items-center gap-2"><span className="w-20 shrink-0 text-xs font-bold uppercase text-ink-soft">{t('escrow.seller')}</span><span className="truncate font-bold text-ink">{o.seller.displayName}</span>{o.sellerContact ? <a href={`tel:${o.sellerContact}`} className="ml-auto inline-flex items-center gap-1 text-xs font-bold text-primary"><Phone className="size-3.5" />{o.sellerContact}</a> : null}</div>
                </div>
                {o.diaspora ? (
                  <div className="space-y-2 rounded-2xl bg-primary-soft/40 p-3 text-sm">
                    <div className="flex items-center gap-2 font-extrabold text-ink-strong"><Plane className="size-4 text-primary" />{t('escrow.diaspora.from', { country: o.diaspora.payerCountry ?? '—' })}</div>
                    {o.diaspora.paid ? (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold text-ink">
                        <span>{t('escrow.diaspora.paid')} : {formatMoney(o.diaspora.paid.amount ?? 0, o.diaspora.paid.currency, lang)}</span>
                        <span className="uppercase text-ink-soft">{o.diaspora.paid.provider ?? ''}{o.diaspora.paid.channel ? ` · ${o.diaspora.paid.channel}` : ''}</span>
                        {o.diaspora.paid.fxRate ? <span>{t('escrow.diaspora.fx', { rate: o.diaspora.paid.fxRate })}</span> : null}
                        {o.diaspora.paid.fee ? <span>{t('escrow.diaspora.fee', { amount: formatMoney(o.diaspora.paid.fee, o.diaspora.paid.currency, lang) })}</span> : null}
                      </div>
                    ) : null}
                    {o.securityDeposit ? <div className="text-xs font-bold text-ink">{t('escrow.diaspora.deposit', { amount: formatMoney(o.securityDeposit, o.currency, lang) })}</div> : null}
                    <div className="rounded-xl bg-white/70 px-3 py-2">
                      <div className="mb-0.5 flex items-center gap-1.5 text-[10px] font-bold uppercase text-ink-soft"><Wallet className="size-3.5" />{t('escrow.diaspora.payout')}</div>
                      {o.diaspora.payoutAccount ? (
                        <div className="text-xs font-bold text-ink-strong">
                          {te('Payout', o.diaspora.payoutAccount.method)} · {o.diaspora.payoutAccount.holderName}
                          <div className="select-all break-all font-mono text-[12px] text-primary-dark">{o.diaspora.payoutAccount.phone ?? [o.diaspora.payoutAccount.bankName, o.diaspora.payoutAccount.iban].filter(Boolean).join(' · ')}</div>
                        </div>
                      ) : (
                        <div className="text-xs font-bold text-danger">{t('escrow.diaspora.noPayout')}</div>
                      )}
                    </div>
                  </div>
                ) : null}
                {o.deposit?.status ? (
                  <div className="space-y-2 rounded-2xl bg-bg p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-ink-strong">{t('escrow.deposit.title')} · {formatMoney(o.deposit.amount, o.currency, lang)}</span>
                      <Badge tone={o.deposit.status === 'DISPUTED' ? 'danger' : o.deposit.status === 'SETTLED' ? 'success' : 'warning'}>{t(`escrow.deposit.status.${o.deposit.status}` as const)}</Badge>
                    </div>
                    {o.deposit.status !== 'HELD' ? (
                      <div className="grid grid-cols-2 gap-2 text-center">
                        <div className="rounded-xl bg-white/80 px-2 py-1.5"><div className="font-extrabold text-ink-strong">{formatMoney(o.deposit.amount - o.deposit.retained, o.currency, lang)}</div><div className="text-[10px] font-bold uppercase text-ink-soft">{t('escrow.deposit.toTenant')}</div></div>
                        <div className="rounded-xl bg-white/80 px-2 py-1.5"><div className="font-extrabold text-ink-strong">{formatMoney(o.deposit.retained, o.currency, lang)}</div><div className="text-[10px] font-bold uppercase text-ink-soft">{t('escrow.deposit.toOwner')}</div></div>
                      </div>
                    ) : null}
                    {o.deposit.claimReason ? <div className="break-words text-xs text-ink"><b>{t('escrow.deposit.ownerSays')}</b> {o.deposit.claimReason}</div> : null}
                    {o.deposit.tenantNote ? <div className="break-words text-xs text-ink"><b>{t('escrow.deposit.tenantSays')}</b> {o.deposit.tenantNote}</div> : null}
                    {o.deposit.decisionNote ? <div className="break-words text-xs text-ink"><b>{t('escrow.deposit.decision')}</b> {o.deposit.decisionNote}</div> : null}
                    <Button small variant="secondary" onClick={() => setInspect(o)}>{t('escrow.inspection.open')}</Button>{' '}
                    {manage && (o.deposit.status === 'CLAIMED' || o.deposit.status === 'DISPUTED') ? <Button small onClick={() => { setRetained(String(o.deposit!.retained)); setDepositAction({ kind: 'decide', order: o }); }}>{t('escrow.deposit.decide')}</Button> : null}
                    {manage && o.deposit.status === 'TO_SETTLE' ? <Button small icon={<ArrowDownToLine className="size-4" />} onClick={() => setDepositAction({ kind: 'settle', order: o })}>{t('escrow.deposit.settle')}</Button> : null}
                  </div>
                ) : null}
                {o.payoutReference || o.refundReference ? <div className="rounded-2xl border border-dashed border-line-strong px-4 py-2 font-mono text-[12px] font-bold text-ink-strong">{o.payoutReference ?? o.refundReference}</div> : null}
                {manage && (view === 'payout' || view === 'refund' || view === 'dispute') ? (
                  <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                    {view !== 'refund' ? <Button small icon={<ArrowDownToLine className="size-4" />} onClick={() => setAction({ kind: 'payout', order: o })}>{t('escrow.payout')}</Button> : null}
                    {view !== 'payout' ? <Button small variant="secondary" icon={<Undo2 className="size-4" />} onClick={() => setAction({ kind: 'refund', order: o })}>{t('escrow.refund')}</Button> : null}
                  </div>
                ) : null}
              </Card>
            ))}
          </div>
          <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />
        </div>
      )}
      {action ? (
        <ReasonDialog
          title={t(action.kind === 'payout' ? 'escrow.payout' : 'escrow.refund')}
          body={t(action.kind === 'payout' ? 'escrow.payoutBody' : 'escrow.refundBody', { amount: formatMoney(action.kind === 'payout' ? action.order.escrow?.sellerReceives ?? 0 : action.order.total, action.order.currency, lang), name: action.kind === 'payout' ? action.order.seller.displayName : action.order.buyer.displayName })}
          confirmLabel={t('common.confirm')}
          tone="primary"
          required={false}
          label={t('escrow.reference')}
          onSubmit={(reference) => api(`/admin/escrow/${action.order.id}/${action.kind}`, { method: 'POST', body: { reference: reference || undefined } }).then(() => { void qc.invalidateQueries({ queryKey: ['escrow'] }); })}
          onClose={() => setAction(null)}
        />
      ) : null}
      {inspect ? <InspectionDialog orderId={inspect.id} title={`${t('escrow.inspection.open')} · #${inspect.reference}`} onClose={() => setInspect(null)} /> : null}
      {depositAction?.kind === 'decide' && depositAction.order.deposit ? (
        <ReasonDialog
          title={t('escrow.deposit.decide')}
          body={t('escrow.deposit.decideBody', { max: formatMoney(depositAction.order.deposit.amount, depositAction.order.currency, lang) })}
          extra={
            <label className="mt-3 block text-sm font-bold text-ink-strong">
              {t('escrow.deposit.retained', { cur: depositAction.order.currency })}
              <input type="number" inputMode="decimal" min={0} max={depositAction.order.deposit.amount} value={retained} onChange={(e) => setRetained(e.target.value)} className="mt-1 w-full rounded-2xl border border-line-strong bg-white px-4 py-3 text-base outline-none focus:border-primary" />
            </label>
          }
          confirmLabel={t('common.confirm')}
          tone="primary"
          required={false}
          label={t('escrow.deposit.note')}
          onSubmit={(note) => api(`/admin/escrow/${depositAction.order.id}/deposit/decide`, { method: 'POST', body: { retained: retained === '' ? 0 : Number(retained), note: note || undefined } }).then(refresh)}
          onClose={() => setDepositAction(null)}
        />
      ) : null}
      {depositAction?.kind === 'settle' && depositAction.order.deposit ? (
        <ReasonDialog
          title={t('escrow.deposit.settle')}
          body={t('escrow.deposit.settleBody', { tenant: formatMoney(depositAction.order.deposit.amount - depositAction.order.deposit.retained, depositAction.order.currency, lang), owner: formatMoney(depositAction.order.deposit.retained, depositAction.order.currency, lang) })}
          confirmLabel={t('common.confirm')}
          tone="primary"
          required={false}
          label={t('escrow.reference')}
          onSubmit={(reference) => api(`/admin/escrow/${depositAction.order.id}/deposit/settle`, { method: 'POST', body: { reference: reference || undefined } }).then(refresh)}
          onClose={() => setDepositAction(null)}
        />
      ) : null}
    </>
  );
}
