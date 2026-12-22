'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, BadgeCheck, Check, Eye, Flag, Heart, ImageIcon, MapPin, MessageCircle, PauseCircle, RotateCcw, ShieldAlert, Star, Tag, Trash2, Truck, X, Zap } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { ReactNode, useEffect, useState } from 'react';
import { Avatar, Badge, Button, Card, ConfirmDialog, ErrorState, ReasonDialog, StatusBadge, cn } from '@/components/ui';
import { DraftNotice } from '@/components/draft-notice';
import { useT } from '@/i18n';
import { ApiError, api, assetUrl } from '@/lib/api';
import { formatDate, formatMoney, formatNumber } from '@/lib/format';
import { useAuth, toast } from '@/lib/store';
import type { AdminListingDetail } from '@/lib/types';

type Action = 'approve' | 'reject' | 'suspend' | 'restore';

/** Bloc de page : carte ombrée avec titre à icône. */
function Section({ title, icon, children, delay = 0, className }: { title: string; icon?: ReactNode; children: ReactNode; delay?: number; className?: string }) {
  return (
    <Card delay={delay} className={cn('min-w-0', className)}>
      <h2 className="mb-3 flex items-center gap-2 text-[15px] font-extrabold text-ink-strong">
        {icon ? <span className="flex size-7 items-center justify-center rounded-xl bg-primary-soft text-primary-dark">{icon}</span> : null}
        {title}
      </h2>
      {children}
    </Card>
  );
}

/** Ligne « libellé : valeur » alignée sur deux colonnes. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-2 last:border-0">
      <dt className="shrink-0 text-[13px] font-semibold text-ink-soft">{label}</dt>
      <dd className="min-w-0 text-right text-[13px] font-bold text-ink-strong [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function StatTile({ icon, label, value, tone }: { icon: ReactNode; label: string; value: ReactNode; tone: string }) {
  return (
    <div className={cn('flex flex-col items-center gap-1 rounded-2xl px-2 py-3 text-center', tone)}>
      {icon}
      <div className="text-xl font-extrabold leading-none text-ink-strong">{value}</div>
      <div className="text-[11px] font-bold text-ink-soft">{label}</div>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-3">
      <div className="surface surface-static aspect-[4/3] animate-pulse !bg-blob sm:aspect-[16/9]" />
      <div className="surface surface-static h-32 animate-pulse !bg-blob" />
      <div className="surface surface-static h-24 animate-pulse !bg-blob" />
    </div>
  );
}

export default function ListingDetailPage() {
  const { t, te, lang } = useT();
  const router = useRouter();
  const qc = useQueryClient();
  const can = useAuth((s) => s.can);
  const { id } = useParams<{ id: string }>();
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [reason, setReason] = useState<'reject' | 'suspend' | null>(null);
  const [del, setDel] = useState(false);
  const [photoToDelete, setPhotoToDelete] = useState<string | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);

  const q = useQuery({
    queryKey: ['listing', id],
    queryFn: () => api<AdminListingDetail>(`/admin/listings/${id}`),
    enabled: Boolean(id),
    retry: (n, e) => !(e instanceof ApiError && e.status === 404) && n < 2,
  });
  const l = q.data;

  // fermeture du plein écran avec Échap
  useEffect(() => {
    if (!zoom) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setZoom(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoom]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['listing', id] });
    qc.invalidateQueries({ queryKey: ['listings'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };
  const run = async (action: Action, body?: { reason?: string }) => {
    await api(`/admin/listings/${id}/${action}`, { method: 'POST', body: body ?? {} });
    toast.success(t('listings.updated'));
    refresh();
  };
  const quick = async (a: Action) => {
    setBusy(a);
    try {
      await run(a);
    } catch {
      toast.error(t('common.error'));
    } finally {
      setBusy(null);
    }
  };

  const back = (
    <button
      onClick={() => (window.history.length > 1 ? router.back() : router.push('/listings'))}
      className="anim-rise mb-3 inline-flex h-10 items-center gap-2 rounded-full bg-white px-4 text-sm font-bold text-ink shadow-card transition active:scale-95 hover:shadow-card-hover"
    >
      <ArrowLeft className="size-4" />
      {t('common.back')}
    </button>
  );

  if (q.isError) {
    const notFound = q.error instanceof ApiError && q.error.status === 404;
    return (
      <>
        {back}
        {notFound ? (
          <Card className="py-10 text-center">
            <div className="mx-auto mb-3 flex size-14 items-center justify-center rounded-full bg-blob text-muted">
              <ImageIcon className="size-7" />
            </div>
            <div className="font-extrabold text-ink-strong">{t('listings.notFound')}</div>
          </Card>
        ) : (
          <ErrorState onRetry={() => q.refetch()} />
        )}
      </>
    );
  }
  if (!l) return <>{back}<DetailSkeleton /></>;

  const images = l.images;
  const current = images[Math.min(active, Math.max(images.length - 1, 0))];
  const canModerate = can('listings.moderate');
  const canDelete = can('listings.delete');
  const mod = l.moderation;
  const regionName = typeof l.location.region === 'string' ? l.location.region : l.location.region?.name;
  const place = [l.location.neighborhood, l.location.city.name, regionName, l.location.country.name].filter(Boolean).join(', ');
  const moderationActions =
    canModerate && (l.status === 'PENDING_REVIEW' || l.status === 'REJECTED' || l.status === 'ACTIVE' || l.status === 'SUSPENDED');

  return (
    <>
      {back}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-5">
        {/* ------------------------------------------------ colonne gauche : photos + description */}
        <div className="min-w-0 space-y-3 lg:space-y-5">
          <Card className="overflow-hidden !p-0" delay={0}>
            <div className="relative">
              <button
                type="button"
                disabled={!current}
                onClick={() => setZoom(true)}
                className="group relative block aspect-[4/3] w-full overflow-hidden bg-gradient-to-br from-primary-soft to-blob sm:aspect-[16/9]"
                aria-label={t('listings.gallery')}
              >
                {current ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={current.id} src={assetUrl(current.url)} alt={l.title} className="anim-pop size-full object-cover transition duration-500 group-hover:scale-[1.04]" />
                ) : (
                  <div className="flex size-full flex-col items-center justify-center gap-2 text-muted">
                    <ImageIcon className="size-12" />
                    <span className="text-sm font-bold">{t('listings.noPhoto')}</span>
                  </div>
                )}
                <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/35 to-transparent" />
                <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
                  <StatusBadge group="ListingStatus" value={l.status} />
                  {l.badges.featured ? <Badge tone="warning"><Star className="size-3.5" />Premium</Badge> : null}
                  {l.badges.urgent ? <Badge tone="danger"><Zap className="size-3.5" />Urgent</Badge> : null}
                </div>
                {images.length ? <span className="absolute bottom-3 right-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-bold text-white backdrop-blur">{Math.min(active, images.length - 1) + 1} / {images.length}</span> : null}
              </button>
              {current && canModerate ? (
                <button
                  type="button"
                  onClick={() => setPhotoToDelete(current.id)}
                  className="absolute right-3 top-3 flex size-10 items-center justify-center rounded-full bg-white text-danger-dark shadow-card transition active:scale-95 hover:shadow-card-hover"
                  aria-label={t('listings.deletePhoto')}
                  title={t('listings.deletePhoto')}
                >
                  <Trash2 className="size-5" />
                </button>
              ) : null}
            </div>
            {images.length > 1 ? (
              <div className="flex gap-2 overflow-x-auto p-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {images.map((im, i) => (
                  <button
                    key={im.id}
                    type="button"
                    onClick={() => setActive(i)}
                    className={cn('relative size-16 shrink-0 overflow-hidden rounded-xl ring-2 ring-offset-2 transition sm:size-20', i === active ? 'ring-primary' : 'opacity-70 ring-transparent hover:opacity-100')}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={assetUrl(im.thumbUrl)} alt="" className="size-full object-cover" loading="lazy" />
                  </button>
                ))}
              </div>
            ) : null}
          </Card>

          <Section title={t('listings.description')} delay={60}>
            <p className="whitespace-pre-line text-sm leading-relaxed text-ink [overflow-wrap:anywhere]">{l.description}</p>
          </Section>

          {l.attributes.length ? (
            <Section title={t('listings.characteristics')} icon={<Tag className="size-4" />} delay={90}>
              <div className="flex flex-wrap gap-2">
                {l.attributes.map((a) => (
                  <span key={a.key} className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1.5 text-xs font-bold text-primary-dark">
                    <span className="text-ink-soft">{a.label}</span>
                    <span className="truncate">{a.display}</span>
                  </span>
                ))}
              </div>
            </Section>
          ) : null}
        </div>

        {/* ------------------------------------------------ colonne droite : infos + actions */}
        <div className="min-w-0 space-y-3 lg:space-y-5">
          <Card delay={30} className="relative overflow-hidden">
            <div className="pointer-events-none absolute -right-10 -top-10 size-40 rounded-full bg-gradient-to-br from-primary/15 to-transparent" />
            <div className="relative">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="primary">{te('ListingType', l.type)}</Badge>
                {mod.isFlagged ? <Badge tone="danger"><AlertTriangle className="size-3.5" />{t('listings.reportsCount', { n: mod.reportCount })}</Badge> : null}
                <span className="ml-auto rounded-full bg-blob px-2.5 py-1 font-mono text-[11px] font-bold text-ink-soft">{l.reference}</span>
              </div>
              <h1 className="mt-2.5 text-xl font-extrabold leading-snug text-ink-strong [overflow-wrap:anywhere] sm:text-2xl">{l.title}</h1>
              <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2">
                <span className="bg-gradient-to-r from-primary-dark to-primary bg-clip-text text-2xl font-extrabold text-transparent">
                  {l.price ? formatMoney(l.price.amount, l.price.currency, lang) : t('listings.noPrice')}
                </span>
                {l.price ? <span className="text-xs font-bold text-ink-soft">{te('PriceUnit', l.priceUnit)}</span> : null}
                {l.isNegotiable ? <Badge tone="success">{t('listings.negotiable')}</Badge> : null}
              </div>
              <div className="mt-2 flex items-start gap-1.5 text-[13px] font-semibold text-ink-soft">
                <MapPin className="mt-0.5 size-4 shrink-0 text-primary" />
                <span className="[overflow-wrap:anywhere]">{place}</span>
              </div>
              <div className="mt-3 grid grid-cols-4 gap-2">
                <StatTile icon={<Eye className="size-4 text-info" />} label={t('listings.viewsLabel')} value={formatNumber(l.stats.views, lang)} tone="bg-info-soft" />
                <StatTile icon={<Heart className="size-4 text-danger" />} label={t('listings.favoritesLabel')} value={formatNumber(l.stats.favorites, lang)} tone="bg-danger-soft" />
                <StatTile icon={<MessageCircle className="size-4 text-success-dark" />} label={t('listings.contacts')} value={formatNumber(l.stats.contacts ?? 0, lang)} tone="bg-success-soft" />
                <StatTile icon={<Flag className="size-4 text-warning" />} label={t('listings.reportsLabel')} value={formatNumber(mod.reportCount, lang)} tone="bg-warning-soft" />
              </div>
            </div>
          </Card>

          {l.status === 'DRAFT' ? (
            <div className="overflow-hidden rounded-[22px] border border-warning/25">
              <DraftNotice listingId={l.id} issues={mod.draftIssues ?? []} canRemind={canModerate} className="!border-t-0" />
            </div>
          ) : null}

          {mod.rejectionReason || mod.reportCount > 0 || (mod.flagReasons?.length ?? 0) > 0 ? (
            <Section title={t('listings.moderation')} icon={<ShieldAlert className="size-4" />} delay={60}>
              <div className="space-y-2">
                {mod.rejectionReason ? <div className="rounded-xl bg-danger-soft px-3 py-2 text-[13px] font-semibold text-danger-dark">{t('listings.rejection', { reason: mod.rejectionReason })}</div> : null}
                {mod.flagReasons?.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {mod.flagReasons.map((r) => (
                      <Badge key={r} tone="warning">{r.startsWith('term:') ? t('listings.flag.term', { term: r.slice(5) }) : t(`listings.flag.${r}` as never)}</Badge>
                    ))}
                  </div>
                ) : null}
                <div className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                  <Flag className="size-4 text-warning" />
                  {mod.reportCount ? `${t('listings.reportsCount', { n: mod.reportCount })} · ${t('listings.openReports', { n: mod.openReports })}` : t('listings.noReports')}
                </div>
              </div>
            </Section>
          ) : null}

          {canModerate ? (
            <Section title={t('listings.actions')} icon={<Check className="size-4" />} delay={90}>
              {moderationActions ? (
                <div className="flex flex-wrap gap-2">
                  {(l.status === 'PENDING_REVIEW' || l.status === 'REJECTED') && (
                    <Button loading={busy === 'approve'} icon={<Check className="size-4" />} onClick={() => quick('approve')}>{t('listings.approve')}</Button>
                  )}
                  {l.status === 'PENDING_REVIEW' && (
                    <Button variant="secondary" icon={<X className="size-4" />} onClick={() => setReason('reject')}>{t('listings.reject')}</Button>
                  )}
                  {l.status === 'ACTIVE' && (
                    <Button variant="secondary" icon={<PauseCircle className="size-4" />} onClick={() => setReason('suspend')}>{t('listings.suspend')}</Button>
                  )}
                  {l.status === 'SUSPENDED' && (
                    <Button variant="soft" loading={busy === 'restore'} icon={<RotateCcw className="size-4" />} onClick={() => quick('restore')}>{t('listings.restore')}</Button>
                  )}
                </div>
              ) : (
                <p className="text-[13px] text-ink-soft">{t('listings.nothingToDo')}</p>
              )}
            </Section>
          ) : null}

          <Section title={t('listings.info')} delay={120}>
            <dl>
              <Row label={t('listings.category')}>{l.breadcrumb.length ? l.breadcrumb.map((b) => b.name).join(' › ') : l.category.name}</Row>
              {l.condition ? <Row label={t('listings.condition')}>{te('ItemCondition', l.condition)}</Row> : null}
              {l.type === 'SALE' ? <Row label={t('listings.quantity')}>{l.quantity}</Row> : null}
              <Row label={t('listings.delivery')}>
                {l.deliveryAvailable ? <span className="inline-flex items-center gap-1 text-success-dark"><Truck className="size-3.5" />{t('listings.yes')}</span> : t('listings.no')}
              </Row>
              <Row label={t('listings.location')}>{place}</Row>
              {l.location.landmark ? <Row label={t('listings.landmark')}>{l.location.landmark}</Row> : null}
              <Row label={t('listings.published')}>{formatDate(l.publishedAt, lang, true)}</Row>
              <Row label={t('listings.expires')}>{formatDate(l.expiresAt, lang)}</Row>
              <Row label={t('listings.updatedAt')}>{formatDate(l.updatedAt, lang, true)}</Row>
            </dl>
          </Section>

          <Section title={t('listings.seller')} delay={150}>
            <div className="flex items-center gap-3">
              <Avatar name={l.seller.displayName} src={l.seller.avatarUrl} size={48} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 font-extrabold text-ink-strong">
                  <span className="truncate">{l.seller.displayName}</span>
                  {l.seller.badges.identityVerified ? <BadgeCheck className="size-4 shrink-0 text-success" aria-label={t('listings.verified')} /> : null}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs font-semibold text-ink-soft">
                  <span className="inline-flex items-center gap-1"><Star className="size-3.5 fill-warning text-warning" />{l.seller.rating.count ? `${l.seller.rating.average} (${l.seller.rating.count})` : '—'}</span>
                  <span>{t('listings.memberSince', { date: formatDate(l.seller.memberSince, lang) })}</span>
                </div>
              </div>
            </div>
          </Section>

          {canDelete ? (
            <Card delay={180} className="!border-danger/30 !bg-danger-soft/40">
              <h2 className="mb-1 flex items-center gap-2 text-[15px] font-extrabold text-danger-dark">
                <AlertTriangle className="size-4" />
                {t('listings.dangerZone')}
              </h2>
              <p className="mb-3 text-[13px] text-ink-soft">{t('listings.dangerBody')}</p>
              <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => setDel(true)}>{t('common.delete')}</Button>
            </Card>
          ) : null}
        </div>
      </div>

      {/* plein écran de la photo */}
      {zoom && current ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-3" onClick={() => setZoom(false)} role="dialog" aria-modal="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={assetUrl(current.url)} alt={l.title} className="anim-pop max-h-full max-w-full rounded-2xl object-contain" />
          <button className="absolute right-4 top-4 flex size-11 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur" aria-label={t('common.close')}>
            <X className="size-6" />
          </button>
          {images.length > 1 ? (
            <div className="absolute bottom-5 flex gap-2" onClick={(e) => e.stopPropagation()}>
              {images.map((im, i) => (
                <button key={im.id} onClick={() => setActive(i)} aria-label={`${i + 1}`} className={cn('size-2.5 rounded-full transition', i === active ? 'scale-125 bg-white' : 'bg-white/40')} />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {reason ? (
        <ReasonDialog
          title={reason === 'reject' ? t('listings.rejectTitle') : t('listings.suspendTitle')}
          body={l.title}
          confirmLabel={reason === 'reject' ? t('listings.reject') : t('listings.suspend')}
          onSubmit={(r) => run(reason, { reason: r })}
          onClose={() => setReason(null)}
        />
      ) : null}
      {photoToDelete ? (
        <ConfirmDialog
          title={t('listings.deletePhoto')}
          body={`${l.title} — ${t('listings.deletePhotoConfirm')}`}
          confirmLabel={t('common.delete')}
          onConfirm={async () => {
            // l.id et non le paramètre d'URL, qui peut être la référence de l'annonce
            await api(`/listings/${l.id}/images/${photoToDelete}`, { method: 'DELETE' });
            toast.success(t('listings.photoDeleted'));
            setActive((i) => Math.max(0, Math.min(i, l.images.length - 2)));
            refresh();
          }}
          onClose={() => setPhotoToDelete(null)}
        />
      ) : null}
      {del ? (
        <ConfirmDialog
          title={t('common.delete')}
          body={`${l.title} — ${t('listings.deleteConfirm')}`}
          onConfirm={async () => {
            await api(`/admin/listings/${id}`, { method: 'DELETE' });
            toast.success(t('listings.deleted'));
            qc.removeQueries({ queryKey: ['listing', id] });
            qc.invalidateQueries({ queryKey: ['listings'] });
            qc.invalidateQueries({ queryKey: ['dashboard'] });
            router.replace('/listings');
          }}
          onClose={() => setDel(false)}
        />
      ) : null}
    </>
  );
}
