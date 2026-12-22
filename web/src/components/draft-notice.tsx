'use client';
import { useQueryClient } from '@tanstack/react-query';
import { BellRing, FilePen } from 'lucide-react';
import { useState } from 'react';
import { Button, cn } from '@/components/ui';
import { useT } from '@/i18n';
import { api, errorText } from '@/lib/api';
import { toast } from '@/lib/store';
import type { DraftIssue } from '@/lib/types';

/**
 * Brouillon : dit au staff pourquoi l'annonce n'est pas en ligne (photo, prix, champ obligatoire…) et permet de relancer le vendeur.
 * Seul le propriétaire peut publier : le staff ne peut que le prévenir.
 */
export function DraftNotice({ listingId, issues, canRemind, className }: { listingId: string; issues: DraftIssue[]; canRemind: boolean; className?: string }) {
  const { t } = useT();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const remind = async () => {
    setBusy(true);
    try {
      await api(`/admin/listings/${listingId}/remind-draft`, { method: 'POST', body: {} });
      setSent(true);
      toast.success(t('listings.reminded'));
      qc.invalidateQueries({ queryKey: ['listings'] });
    } catch (e) {
      toast.error(errorText(e, t('common.error')));
    } finally {
      setBusy(false);
    }
  };

  const label = (i: DraftIssue) => (i.code === 'photos' ? t('listings.issue.photos', { n: i.count }) : i.code === 'price' ? t('listings.issue.price') : t('listings.issue.attr', { attr: i.attr }));

  return (
    <div className={cn('relative z-20 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-warning/25 bg-warning-soft px-3 py-2.5 pl-4 text-xs font-semibold text-ink sm:px-4 sm:pl-5', className)}>
      <FilePen className="size-4 shrink-0 text-warning" aria-hidden />
      <div className="min-w-0 flex-1 basis-40">
        <div className="font-extrabold text-ink-strong">{t('listings.draftWhy')}</div>
        {issues.length ? (
          <ul className="mt-0.5 space-y-0.5">
            {issues.map((i, k) => (
              <li key={k} className="break-words">• {label(i)}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-0.5 break-words">{t('listings.issue.none')}</p>
        )}
      </div>
      {canRemind ? (
        <Button small variant="secondary" loading={busy} disabled={sent} icon={<BellRing className="size-4" />} onClick={remind} className="relative z-20 !h-8 shrink-0 !px-3">
          {sent ? t('listings.reminded') : t('listings.remind')}
        </Button>
      ) : null}
    </div>
  );
}
