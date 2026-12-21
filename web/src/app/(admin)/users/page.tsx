'use client';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, CheckCircle2, ListChecks, LogOut, MapPin, PauseCircle, ShieldAlert, ShieldCheck, Star, Trash2, UserCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Avatar, Badge, Button, Card, Checkbox, ConfirmDialog, DataTable, Drawer, EmptyState, ErrorState, Field, FilterSelect, Input, KV, ListSkeleton, PageHeader, Pagination, ReasonDialog, SearchField, Section, StatusBadge, Toolbar, type Column } from '@/components/ui';
import { SecureImage } from '@/components/secure-image';
import { IdentityDecision } from '@/components/identity-review';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { formatDate, relativeTime } from '@/lib/format';
import { useAction, useDebounced } from '@/lib/hooks';
import { useAuth } from '@/lib/store';
import type { AdminUser, AdminUserDetail, Paginated, RoleRow } from '@/lib/types';

const STATUSES = ['ACTIVE', 'PENDING_VERIFICATION', 'SUSPENDED', 'BANNED'];

export default function UsersPage() {
  const { t, te, lang } = useT();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [accountType, setAccountType] = useState('');
  const [role, setRole] = useState('');
  const [identity, setIdentity] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const dq = useDebounced(q);

  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api<RoleRow[]>('/admin/roles') });
  const list = useQuery({
    queryKey: ['users', { dq, status, accountType, role, identity, page }],
    queryFn: () => api<Paginated<AdminUser>>('/admin/users', { query: { q: dq, status, accountType, role, identityStatus: identity, page, limit: 20 } }),
    placeholderData: keepPreviousData,
  });

  const cols: Column<AdminUser>[] = [
    {
      key: 'user',
      header: t('nav.users'),
      cell: (u) => (
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={u.displayName} src={u.avatarUrl} size={40} />
          <div className="min-w-0">
            <div className="truncate font-extrabold text-ink-strong">{u.displayName}</div>
            <div className="truncate text-xs text-ink-soft">{u.email}</div>
          </div>
        </div>
      ),
    },
    { key: 'type', header: t('users.accountType'), cell: (u) => te('AccountType', u.accountType) },
    { key: 'roles', header: t('users.role'), cell: (u) => (u.roles.length ? <div className="flex flex-wrap gap-1">{u.roles.map((r) => <Badge key={r} tone="primary">{r}</Badge>)}</div> : '—') },
    { key: 'status', header: t('common.status'), cell: (u) => <StatusBadge group="UserStatus" value={u.status} /> },
    { key: 'identity', header: t('users.identity'), cell: (u) => <StatusBadge group="Verification" value={u.identityStatus} /> },
    { key: 'listings', header: t('nav.listings'), cell: (u) => u._count.listings },
    { key: 'joined', header: t('common.date'), cell: (u) => formatDate(u.createdAt, lang) },
  ];

  return (
    <>
      <PageHeader title={t('users.title')} />
      <Toolbar>
        <SearchField value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder={t('users.search')} />
        <FilterSelect label={t('common.status')} allLabel={t('common.all')} value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={STATUSES.map((s) => ({ value: s, label: te('UserStatus', s) }))} />
        <FilterSelect label={t('common.type')} allLabel={t('common.all')} value={accountType} onChange={(v) => { setAccountType(v); setPage(1); }} options={[{ value: 'PERSONAL', label: te('AccountType', 'PERSONAL') }, { value: 'PROFESSIONAL', label: te('AccountType', 'PROFESSIONAL') }]} />
        <FilterSelect label={t('users.role')} allLabel={t('common.all')} value={role} onChange={(v) => { setRole(v); setPage(1); }} options={(roles.data ?? []).map((r) => ({ value: r.key, label: r.name }))} />
        <FilterSelect label={t('users.identity')} allLabel={t('common.all')} value={identity} onChange={(v) => { setIdentity(v); setPage(1); }} options={['PENDING', 'VERIFIED', 'REJECTED', 'NONE'].map((s) => ({ value: s, label: te('Verification', s) }))} />
      </Toolbar>

      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton />
      ) : list.data.items.length === 0 ? (
        <EmptyState title={t('common.noResult')} body={t('common.noResultBody')} />
      ) : (
        <div className="space-y-3">
          <DataTable
            rows={list.data.items}
            columns={cols}
            rowKey={(u) => u.id}
            onRowClick={(u) => setOpenId(u.id)}
            card={(u) => (
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <Avatar name={u.displayName} src={u.avatarUrl} size={46} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-extrabold text-ink-strong">{u.displayName}</div>
                    <div className="truncate text-xs text-ink-soft">{u.email}</div>
                  </div>
                  <StatusBadge group="UserStatus" value={u.status} />
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-ink-soft">
                  <Badge>{te('AccountType', u.accountType)}</Badge>
                  <StatusBadge group="Verification" value={u.identityStatus} />
                  {u.roles.map((r) => <Badge key={r} tone="primary">{r}</Badge>)}
                  <span className="ml-auto">{t('users.listings', { n: u._count.listings })}</span>
                </div>
              </div>
            )}
          />
          <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />
        </div>
      )}

      {openId ? <UserDrawer id={openId} onClose={() => setOpenId(null)} /> : null}
    </>
  );
}

function UserDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { t, te, lang } = useT();
  const can = useAuth((s) => s.can);
  const me = useAuth((s) => s.user);
  const qc = useQueryClient();
  const detail = useQuery({ queryKey: ['user', id], queryFn: () => api<AdminUserDetail>(`/admin/users/${id}`) });
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api<RoleRow[]>('/admin/roles'), enabled: can('users.roles') });
  const [dialog, setDialog] = useState<null | 'suspend' | 'ban' | 'delete'>(null);
  const [until, setUntil] = useState('');
  const [selectedRoles, setSelectedRoles] = useState<string[] | null>(null);
  const u = detail.data;
  const refresh = [['user', id], ['users']];

  const reactivate = useAction(() => ({ path: `/admin/users/${id}/reactivate` }), { invalidate: refresh, success: 'users.status.update' });
  const revoke = useAction(() => ({ path: `/admin/users/${id}/revoke-sessions` }), { invalidate: refresh, success: 'users.revoked' });
  const saveRoles = useAction((r: string[]) => ({ path: `/admin/users/${id}/roles`, method: 'PUT', body: { roles: r } }), { invalidate: refresh, success: 'users.rolesSaved' });
  const patch = useAction((body: Record<string, unknown>) => ({ path: `/admin/users/${id}`, method: 'PATCH', body }), { invalidate: refresh, success: 'common.saved' });

  const isSelf = me?.id === id;
  const pendingDoc = u?.identityDocuments.some((d) => d.status === 'PENDING') ?? false;
  const waitingListings = u?.listingsByStatus?.PENDING_REVIEW ?? 0;
  const currentRoles = selectedRoles ?? u?.roles ?? [];
  const rolesChanged = u && selectedRoles && [...selectedRoles].sort().join() !== [...u.roles].sort().join();

  return (
    <Drawer title={u?.displayName ?? t('common.loading')} onClose={onClose}>
      {!u ? (
        <ListSkeleton rows={4} />
      ) : (
        <>
          <Card className="flex items-center gap-4">
            <Avatar name={u.displayName} src={u.avatarUrl} size={64} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-lg font-extrabold text-ink-strong">{u.displayName}</div>
              <div className="truncate text-sm text-ink-soft">{u.email}</div>
              {u.phone ? <div className="truncate text-sm text-ink-soft">{u.phone}</div> : null}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <StatusBadge group="UserStatus" value={u.status} />
                <Badge><Star className="size-3.5 fill-warning text-warning" /> {u.ratingAvg.toFixed(1)} ({u.ratingCount})</Badge>
              </div>
            </div>
          </Card>

          {u.status === 'SUSPENDED' || u.status === 'BANNED' ? (
            <div className="rounded-2xl bg-danger-soft p-4 text-sm font-semibold text-danger-dark">
              {u.suspendedUntil ? <div>{t('users.suspendedUntil', { date: formatDate(u.suspendedUntil, lang) })}</div> : null}
              {u.statusReason ? <div>{t('users.reasonShown', { reason: u.statusReason })}</div> : null}
            </div>
          ) : null}

          {isSelf ? (
            <Link href="/profile" className="flex items-center gap-3 rounded-2xl bg-primary-soft p-3.5 text-sm font-extrabold text-primary-dark shadow-sm transition active:scale-[0.98]">
              <UserCircle2 className="size-5" /> {t('users.openMyProfile')}
            </Link>
          ) : null}

          {/* actions */}
          {!isSelf ? (
            <div className="flex flex-wrap gap-2">
              {can('users.suspend') && u.status === 'ACTIVE' ? <Button variant="secondary" small icon={<PauseCircle className="size-4" />} onClick={() => setDialog('suspend')}>{t('users.suspend')}</Button> : null}
              {can('users.suspend') && (u.status === 'SUSPENDED' || u.status === 'BANNED') ? <Button small icon={<CheckCircle2 className="size-4" />} loading={reactivate.isPending} onClick={() => reactivate.mutate()}>{t('users.reactivate')}</Button> : null}
              {can('users.ban') && u.status !== 'BANNED' ? <Button variant="danger" small icon={<Ban className="size-4" />} onClick={() => setDialog('ban')}>{t('users.ban')}</Button> : null}
              {can('users.manage') ? <Button variant="secondary" small icon={<LogOut className="size-4" />} loading={revoke.isPending} onClick={() => revoke.mutate()}>{t('users.revoke')}</Button> : null}
              {can('users.delete') ? <Button variant="ghost" small icon={<Trash2 className="size-4" />} className="text-danger-dark" onClick={() => setDialog('delete')}>{t('users.delete')}</Button> : null}
            </div>
          ) : null}

          {/* pièces d'identité : consultables ET à valider/refuser ici même par les personnes habilitées */}
          {can('users.verify_identity') && u.identityDocuments.length ? (
            <Section title={t('users.identityDocs')}>
              {pendingDoc ? (
                <div className="mb-4 flex items-start gap-3 rounded-2xl bg-warning-soft p-3.5 text-[#8a5a08]">
                  <ShieldAlert className="mt-0.5 size-5 shrink-0" />
                  <div className="min-w-0 text-sm font-semibold">
                    <div className="font-extrabold">{t('users.identityPendingTitle')}</div>
                    <div className="mt-0.5">{waitingListings > 0 ? t('users.identityPendingBody', { n: waitingListings }) : t('users.identityPendingBodyNone')}</div>
                  </div>
                </div>
              ) : null}
              <div className="space-y-5">
                {u.identityDocuments.map((d) => (
                  <div key={d.id} className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-ink-soft">
                      <span className="text-sm font-extrabold text-ink-strong">{te('IdentityDocType', d.documentType)}</span>
                      <StatusBadge group="Verification" value={d.status} />
                      <span>{formatDate(d.createdAt, lang)}</span>
                    </div>
                    {d.status === 'REJECTED' && d.rejectionReason ? <p className="text-xs font-semibold text-danger-dark">{t('identity.reason', { reason: d.rejectionReason })}</p> : null}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <SecureImage path={`/admin/users/identity/${d.id}/front`} label={t('identity.front')} present={!!d.frontKey} />
                      <SecureImage path={`/admin/users/identity/${d.id}/back`} label={t('identity.back')} present={!!d.backKey} />
                      <SecureImage path={`/admin/users/identity/${d.id}/selfie`} label={t('identity.selfie')} present={!!d.selfieKey} />
                    </div>
                    {d.status === 'PENDING' && !isSelf ? <IdentityDecision docId={d.id} challengeCode={d.challengeCode} fullName={[u.firstName, u.lastName].filter(Boolean).join(' ') || u.displayName} /> : null}
                  </div>
                ))}
              </div>
            </Section>
          ) : null}

          {/* annonces de ce vendeur : accès direct à leur modération */}
          {u._count.listings > 0 && can('listings.moderate') ? (
            <Link href={`/listings?sellerId=${id}`} className="flex items-center gap-3 rounded-2xl bg-primary-soft p-3.5 text-sm font-extrabold text-primary-dark shadow-sm transition active:scale-[0.98]">
              <ListChecks className="size-5 shrink-0" />
              <span className="min-w-0 flex-1">{waitingListings > 0 ? t('users.reviewListingsN', { n: waitingListings }) : t('users.viewListings', { n: u._count.listings })}</span>
            </Link>
          ) : null}

          <Section title={t('users.verifications')}>
            <div className="space-y-3">
              <Checkbox checked={!!u.emailVerifiedAt} onChange={(v) => can('users.manage') && patch.mutate({ emailVerified: v })} label={t('users.emailVerified')} />
              <Checkbox checked={!!u.phoneVerifiedAt} onChange={(v) => can('users.manage') && patch.mutate({ phoneVerified: v })} label={t('users.phoneVerified')} />
              {u.shop ? <Checkbox checked={u.shop.isVerified} onChange={(v) => can('users.manage') && patch.mutate({ shopVerified: v })} label={`${t('users.shopVerified')} — ${u.shop.name}`} /> : null}
            </div>
            <div className="mt-3 divide-y divide-line">
              <KV label={t('users.identity')}><StatusBadge group="Verification" value={u.identityStatus} /></KV>
              {u.courierProfile ? <KV label={t('users.courier')}><StatusBadge group="CourierStatus" value={u.courierProfile.status} /></KV> : null}
            </div>
          </Section>

          <Section title={t('users.contact')}>
            <div className="divide-y divide-line">
              <KV label={t('users.phone')}>{u.phone ?? '—'}</KV>
              <KV label={t('users.whatsapp')}>{u.whatsappNumber ?? '—'}</KV>
              {u.jobTitle ? <KV label={t('users.jobTitle')}>{u.jobTitle}</KV> : null}
            </div>
          </Section>

          <Section title={t('users.address')}>
            {u.addressLine || u.neighborhood || u.postalCode || u.city || u.countryCode ? (
              <div className="flex items-start gap-3 text-sm font-bold leading-relaxed text-ink-strong">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-dark">
                  <MapPin className="size-[18px]" />
                </span>
                <div className="min-w-0 break-words">
                  {u.addressLine ? <div>{u.addressLine}</div> : null}
                  {u.neighborhood ? <div className="font-semibold text-ink-soft">{u.neighborhood}</div> : null}
                  <div>{[u.postalCode, u.city?.name].filter(Boolean).join(' ')}{u.countryCode ? `${u.postalCode || u.city ? ', ' : ''}${u.countryCode}` : ''}</div>
                </div>
              </div>
            ) : (
              <p className="text-sm font-semibold text-ink-soft">{t('users.noAddress')}</p>
            )}
          </Section>

          <Section title={t('common.details')}>
            <div className="divide-y divide-line">
              <KV label={t('users.accountType')}>{te('AccountType', u.accountType)}</KV>
              <KV label={t('common.country')}>{u.countryCode ?? '—'}</KV>
              <KV label={t('users.sessions')}>{u.activeSessions}</KV>
              <KV label={t('users.lastLogin')}>{u.lastLoginAt ? relativeTime(u.lastLoginAt, lang) : t('common.never')}</KV>
              <KV label={t('common.date')}>{formatDate(u.createdAt, lang)}</KV>
              <KV label={t('nav.listings')}>{u._count.listings}</KV>
              <KV label={t('nav.reports')}>{u._count.reportsAgainst}</KV>
              <KV label={t('nav.orders')}>{u._count.buyerOrders + u._count.sellerOrders}</KV>
            </div>
            {Object.keys(u.listingsByStatus).length ? (
              <div className="mt-3">
                <div className="mb-2 text-xs font-extrabold uppercase tracking-wide text-ink-soft">{t('users.listingsByStatus')}</div>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(u.listingsByStatus).map(([s, n]) => <Badge key={s}>{te('ListingStatus', s)} · {n}</Badge>)}
                </div>
              </div>
            ) : null}
          </Section>

          {can('users.roles') && roles.data ? (
            <Section
              title={t('users.roles')}
              action={rolesChanged ? <Button small loading={saveRoles.isPending} onClick={() => saveRoles.mutate(currentRoles, { onSuccess: () => setSelectedRoles(null) })}>{t('common.save')}</Button> : undefined}
            >
              <div className="space-y-3">
                {roles.data.map((r) => (
                  <Checkbox
                    key={r.key}
                    checked={currentRoles.includes(r.key)}
                    onChange={(v) => setSelectedRoles(v ? [...currentRoles, r.key] : currentRoles.filter((k) => k !== r.key))}
                    label={<span><b className="text-ink-strong">{r.name}</b>{r.description ? <span className="block text-xs text-ink-soft">{r.description}</span> : null}</span>}
                  />
                ))}
              </div>
            </Section>
          ) : null}

          <Section title={t('users.recent')}>
            {u.recentAudit.length === 0 ? (
              <p className="text-sm text-ink-soft">{t('users.noActivity')}</p>
            ) : (
              <ul className="space-y-3">
                {u.recentAudit.slice(0, 10).map((a) => (
                  <li key={a.id} className="flex items-start gap-3 text-sm">
                    <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
                    <div className="min-w-0">
                      <div className="break-words font-bold text-ink-strong">{a.action}</div>
                      <div className="text-xs text-ink-soft">{formatDate(a.createdAt, lang, true)}{a.actor ? ` · ${a.actor.displayName}` : ''}</div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}

      {dialog === 'suspend' ? (
        <ReasonDialog
          title={t('users.suspendTitle')}
          body={t('users.suspendBody')}
          confirmLabel={t('users.suspend')}
          extra={<Field label={t('users.until')}><Input type="datetime-local" value={until} onChange={(e) => setUntil(e.target.value)} /></Field>}
          onSubmit={(reason) =>
            api(`/admin/users/${id}/suspend`, { method: 'POST', body: { reason, until: until ? new Date(until).toISOString() : undefined } }).then(() => {
              qc.invalidateQueries({ queryKey: ['user', id] });
              qc.invalidateQueries({ queryKey: ['users'] });
            })
          }
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === 'ban' ? (
        <ReasonDialog
          title={t('users.banTitle')}
          body={t('users.banBody')}
          confirmLabel={t('users.ban')}
          onSubmit={(reason) =>
            api(`/admin/users/${id}/ban`, { method: 'POST', body: { reason } }).then(() => {
              qc.invalidateQueries({ queryKey: ['user', id] });
              qc.invalidateQueries({ queryKey: ['users'] });
            })
          }
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === 'delete' ? (
        <ConfirmDialog
          title={t('users.delete')}
          body={t('common.confirmDelete')}
          onConfirm={() =>
            api(`/admin/users/${id}`, { method: 'DELETE' }).then(() => {
              qc.invalidateQueries({ queryKey: ['users'] });
              onClose();
            })
          }
          onClose={() => setDialog(null)}
        />
      ) : null}
    </Drawer>
  );
}
