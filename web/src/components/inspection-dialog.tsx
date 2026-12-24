'use client';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, ListSkeleton, Modal } from '@/components/ui';
import { useT, type TKey } from '@/i18n';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import type { InspectionPhoto } from '@/lib/types';

/** État des lieux d'une location, entrée et sortie côte à côte par zone, pour trancher une retenue de caution. */
export function InspectionDialog({ orderId, title, onClose }: { orderId: string; title: string; onClose: () => void }) {
  const { t, lang } = useT();
  // les liens des photos expirent : on les redemande à chaque ouverture
  const q = useQuery({ queryKey: ['inspection', orderId], queryFn: () => api<{ zones?: string[]; photos: InspectionPhoto[] }>(`/orders/${orderId}/inspection`), gcTime: 0 });
  const zones = q.data?.zones ?? [];
  const groups = [...zones, null]
    .map((zone) => ({ zone, photos: q.data?.photos.filter((p) => (p.zone && zones.includes(p.zone) ? p.zone : null) === zone) ?? [] }))
    .filter((g) => g.photos.length);
  return (
    <Modal title={title} onClose={onClose} wide>
      {q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : !q.data ? (
        <ListSkeleton />
      ) : !groups.length ? (
        <p className="text-sm text-ink-soft">{t('escrow.inspection.empty')}</p>
      ) : (
        groups.map((g) => (
          <section key={g.zone ?? 'none'} className="anim-rise">
            <h3 className="mb-2 font-extrabold text-ink-strong">{g.zone ? t(`escrow.inspection.zone.${g.zone}` as TKey) : t('escrow.inspection.otherPhotos')}</h3>
            <div className="grid grid-cols-2 gap-3">
              {(['IN', 'OUT'] as const).map((phase) => {
                const photos = g.photos.filter((p) => p.phase === phase);
                return (
                  <div key={phase} className="min-w-0">
                    <div className="mb-1 text-xs font-extrabold text-ink-soft">{t(`escrow.inspection.${phase}` as const)} · {photos.length}</div>
                    {photos.length ? (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {photos.map((p) => (
                          <a key={p.id} href={p.url} target="_blank" rel="noreferrer" className="block">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={p.thumbUrl ?? p.url} alt="" loading="lazy" className="aspect-square w-full rounded-2xl bg-bg object-cover" />
                            <div className="mt-1 break-words text-[11px] font-bold text-ink-soft">{t(`escrow.inspection.${p.by}` as const)} · {formatDate(p.createdAt, lang, true)}</div>
                          </a>
                        ))}
                      </div>
                    ) : (
                      <p className="rounded-2xl border border-dashed border-ink-soft/40 p-4 text-center text-xs text-ink-soft">{t('escrow.inspection.noPhoto')}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))
      )}
    </Modal>
  );
}
