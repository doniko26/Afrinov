'use client';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Check, KeyRound, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import { Avatar, Badge, Button, Card, Checkbox, EmptyState, ErrorState, InfoBox, ListSkeleton, PageHeader, Pagination, ReasonDialog, Segmented, StatusBadge } from '@/components/ui';
import { SecureImage } from '@/components/secure-image';
import { useT } from '@/i18n';
import type { TKey } from '@/i18n';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { useAuth } from '@/lib/store';
import type { BusinessDoc, IdentityDoc, Paginated, ReviewInfo, Verification } from '@/lib/types';

export default function IdentityPage() {
  const { t } = useT();
  const [tab, setTab] = useState<'identity' | 'business'>('identity');
  const [status, setStatus] = useState<ReviewStatus>('PENDING');
  return (
    <>
      <PageHeader
        title={t('identity.title')}
        actions={<Segmented compact value={tab} onChange={setTab} options={[{ value: 'identity', label: t('identity.tab.people') }, { value: 'business', label: t('identity.tab.business') }]} />}
      />
      <Segmented
        className="mb-4"
        value={status}
        onChange={setStatus}
        options={[
          { value: 'PENDING', label: t('identity.filter.pending') },
          { value: 'VERIFIED', label: t('identity.filter.verified') },
          { value: 'REJECTED', label: t('identity.filter.rejected') },
        ]}
      />
      {/* la clé remet la pagination à la première page quand on change de filtre */}
      {tab === 'identity' ? <PeopleTab key={status} status={status} /> : <BusinessTab key={status} status={status} />}
    </>
  );
}

type ReviewStatus = Exclude<Verification, 'NONE'>;

const CHECKS: { key: string; label: TKey }[] = [
  { key: 'faceMatch', label: 'identity.check.face' },
  { key: 'nameMatch', label: 'identity.check.name' },
  { key: 'documentValid', label: 'identity.check.document' },
];

/** Décision déjà prise : statut, date, responsable et motif de refus. */
function Review({ d }: { d: ReviewInfo }) {
  const { t, lang } = useT();
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-bg p-4 text-sm font-semibold text-ink-soft">
      <StatusBadge group="Verification" value={d.status} />
      {d.reviewedAt ? <span>{t('identity.reviewed', { date: formatDate(d.reviewedAt, lang, true) })}</span> : null}
      {d.reviewedByName ? <span>{t('identity.reviewedBy', { name: d.reviewedByName })}</span> : null}
      {d.status === 'REJECTED' && d.rejectionReason ? <span className="w-full text-danger-dark">{t('identity.reason', { reason: d.rejectionReason })}</span> : null}
    </div>
  );
}

/* ----------------------------------------------------------------- Particuliers */
function PeopleTab({ status }: { status: ReviewStatus }) {
  const { t, lang } = useT();
  const can = useAuth((s) => s.can);
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [rejecting, setRejecting] = useState<IdentityDoc | null>(null);
  const list = useQuery({
    queryKey: ['identity', status, page],
    queryFn: () => api<Paginated<IdentityDoc>>('/admin/users/identity/queue', { query: { page, limit: 10, status } }),
    placeholderData: keepPreviousData,
  });
  const approve = useAction((v: { id: string; checklist: Record<string, boolean> }) => ({ path: `/admin/users/identity/${v.id}/decision`, body: { status: 'VERIFIED', checklist: v.checklist } }), { invalidate: [['identity'], ['dashboard'], ['listings']], success: 'common.done' });

  return (
    <>
      {status === 'PENDING' ? <div className="mb-4"><InfoBox>{t('identity.howTo')}</InfoBox></div> : null}
      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton rows={3} />
      ) : list.data.items.length === 0 ? (
        <EmptyState icon={<ShieldCheck className="size-9" />} title={t(status === 'PENDING' ? 'identity.empty' : 'identity.history.empty')} body={status === 'PENDING' ? t('identity.emptyBody') : undefined} />
      ) : (
        <div className="space-y-4">
          {list.data.items.map((d) => (
            <IdentityCard key={d.id} d={d} lang={lang} canDecide={can('users.verify_identity')} approving={approve.isPending && approve.variables?.id === d.id} onApprove={(checklist) => approve.mutate({ id: d.id, checklist })} onReject={() => setRejecting(d)} />
          ))}
          <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />
        </div>
      )}
      {rejecting ? (
        <ReasonDialog
          title={t('identity.rejectTitle')}
          confirmLabel={t('identity.reject')}
          onSubmit={(reason) => api(`/admin/users/identity/${rejecting.id}/decision`, { method: 'POST', body: { status: 'REJECTED', reason } }).then(() => { void qc.invalidateQueries({ queryKey: ['identity'] }); void qc.invalidateQueries({ queryKey: ['listings'] }); })}
          onClose={() => setRejecting(null)}
        />
      ) : null}
    </>
  );
}

function IdentityCard({ d, lang, canDecide, approving, onApprove, onReject }: { d: IdentityDoc; lang: 'fr' | 'en' | 'pt'; canDecide: boolean; approving: boolean; onApprove: (c: Record<string, boolean>) => void; onReject: () => void }) {
  const { t, te } = useT();
  const checks = d.challengeCode ? [...CHECKS, { key: 'codeVisible', label: 'identity.check.code' as TKey }] : CHECKS;
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const all = checks.every((c) => ticked[c.key]);
  const fullName = [d.user.firstName, d.user.lastName].filter(Boolean).join(' ') || d.user.displayName;
  return (
    <Card className="anim-rise space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Avatar name={d.user.displayName} size={44} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-extrabold text-ink-strong">{fullName}</div>
          <div className="truncate text-xs text-ink-soft">{d.user.email}{d.user.countryCode ? ` · ${d.user.countryCode}` : ''} · {t('identity.submitted', { date: formatDate(d.createdAt, lang, true) })}</div>
        </div>
        <Badge tone="primary">{te('IdentityDocType', d.documentType)}</Badge>
      </div>

      {d.challengeCode ? (
        <div className="flex items-center gap-3 rounded-2xl bg-warning-soft px-4 py-3 text-[#8a5a08]">
          <KeyRound className="size-5 shrink-0" />
          <div className="min-w-0 flex-1 text-sm font-semibold">{t('identity.codeExpected')}</div>
          <div className="rounded-xl bg-white px-3 py-1 font-mono text-xl font-extrabold tracking-[0.3em] text-ink-strong shadow-sm">{d.challengeCode}</div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SecureImage path={`/admin/users/identity/${d.id}/front`} label={t('identity.front')} present={!!d.frontKey} />
        <SecureImage path={`/admin/users/identity/${d.id}/back`} label={t('identity.back')} present={!!d.backKey} />
        <SecureImage path={`/admin/users/identity/${d.id}/selfie`} label={t('identity.selfie')} present={!!d.selfieKey} />
      </div>

      {d.status !== 'PENDING' ? (
        <Review d={d} />
      ) : canDecide ? (
        <>
          <div className="rounded-2xl bg-bg p-4">
            <div className="mb-2 text-sm font-extrabold text-ink-strong">{t('identity.checklist')}</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {checks.map((c) => (
                <Checkbox key={c.key} checked={!!ticked[c.key]} onChange={(v) => setTicked({ ...ticked, [c.key]: v })} label={c.label === 'identity.check.name' ? t(c.label, { name: fullName }) : t(c.label)} />
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
            {!all ? <span className="text-xs font-semibold text-ink-soft sm:mr-auto">{t('identity.checklistRequired')}</span> : null}
            <Button variant="secondary" icon={<X className="size-4" />} onClick={onReject}>{t('identity.reject')}</Button>
            <Button disabled={!all} icon={<Check className="size-4" />} loading={approving} onClick={() => onApprove(Object.fromEntries(checks.map((c) => [c.key, true])))}>{t('identity.approve')}</Button>
          </div>
        </>
      ) : null}
    </Card>
  );
}

/* ------------------------------------------------------------------ Entreprises */
function BusinessTab({ status }: { status: ReviewStatus }) {
  const { t, te, lang } = useT();
  const can = useAuth((s) => s.can);
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [rejecting, setRejecting] = useState<BusinessDoc | null>(null);
  const list = useQuery({
    queryKey: ['business-docs', status, page],
    queryFn: () => api<Paginated<BusinessDoc>>('/admin/verification/business/queue', { query: { page, limit: 10, status } }),
    placeholderData: keepPreviousData,
  });
  const approve = useAction((id: string) => ({ path: `/admin/verification/business/${id}/decision`, body: { status: 'VERIFIED' } }), { invalidate: [['business-docs'], ['dashboard']], success: 'common.done' });

  if (list.isError) return <ErrorState onRetry={() => list.refetch()} />;
  if (!list.data) return <ListSkeleton rows={3} />;
  if (list.data.items.length === 0) return <EmptyState icon={<Building2 className="size-9" />} title={t(status === 'PENDING' ? 'identity.business.empty' : 'identity.history.empty')} body={status === 'PENDING' ? t('identity.business.emptyBody') : undefined} />;
  return (
    <div className="space-y-4">
      {list.data.items.map((d) => (
        <Card key={d.id} className="anim-rise grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,260px)_1fr]">
          <SecureImage path={`/admin/verification/business/${d.id}/file`} label={te('BusinessDocType', d.docType)} present={d.hasFile} />
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="primary">{te('BusinessDocType', d.docType)}</Badge>
              {d.user.identityStatus === 'VERIFIED' ? <Badge tone="success">{t('identity.business.idOk')}</Badge> : <Badge tone="warning">{t('identity.business.idPending')}</Badge>}
            </div>
            <div className="min-w-0">
              <div className="truncate font-extrabold text-ink-strong">{d.user.shop?.name ?? d.user.displayName}</div>
              <div className="truncate text-xs text-ink-soft">{[d.user.firstName, d.user.lastName].filter(Boolean).join(' ') || d.user.displayName} · {d.user.email}</div>
            </div>
            <dl className="grid grid-cols-1 gap-2 rounded-2xl bg-bg p-4 text-sm sm:grid-cols-2">
              <div><dt className="text-xs font-bold uppercase text-ink-soft">{t('identity.business.number')}</dt><dd className="font-mono font-bold text-ink-strong">{d.number || '—'}</dd></div>
              <div><dt className="text-xs font-bold uppercase text-ink-soft">{t('identity.business.shopId')}</dt><dd className="font-mono font-bold text-ink-strong">{d.user.shop?.legalId || '—'}</dd></div>
            </dl>
            <div className="text-xs font-semibold text-ink-soft">{t('identity.submitted', { date: formatDate(d.createdAt, lang, true) })}</div>
            {d.status !== 'PENDING' ? (
              <Review d={d} />
            ) : can('users.verify_identity') ? (
              <div className="mt-auto flex flex-col gap-2 sm:flex-row sm:justify-end">
                <Button variant="secondary" icon={<X className="size-4" />} onClick={() => setRejecting(d)}>{t('identity.reject')}</Button>
                <Button icon={<Check className="size-4" />} loading={approve.isPending && approve.variables === d.id} onClick={() => approve.mutate(d.id)}>{t('identity.approve')}</Button>
              </div>
            ) : null}
          </div>
        </Card>
      ))}
      <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />
      {rejecting ? (
        <ReasonDialog
          title={t('identity.business.rejectTitle')}
          confirmLabel={t('identity.reject')}
          onSubmit={(reason) => api(`/admin/verification/business/${rejecting.id}/decision`, { method: 'POST', body: { status: 'REJECTED', reason } }).then(() => { void qc.invalidateQueries({ queryKey: ['business-docs'] }); })}
          onClose={() => setRejecting(null)}
        />
      ) : null}
    </div>
  );
}
