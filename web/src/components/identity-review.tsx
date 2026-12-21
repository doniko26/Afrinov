'use client';
// Décision sur une pièce d'identité (contrôles obligatoires + Valider / Refuser avec motif).
// Utilisé directement dans la fiche utilisateur : plus besoin de passer par la page « Identité ».
import { useQueryClient } from '@tanstack/react-query';
import { Check, KeyRound, X } from 'lucide-react';
import { useState } from 'react';
import { Button, Checkbox, ReasonDialog } from '@/components/ui';
import { useT } from '@/i18n';
import type { TKey } from '@/i18n';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';

const CHECKS: { key: string; label: TKey }[] = [
  { key: 'faceMatch', label: 'identity.check.face' },
  { key: 'nameMatch', label: 'identity.check.name' },
  { key: 'documentValid', label: 'identity.check.document' },
];

/** Listes à rafraîchir après une décision : fiche, liste, file d'identité, tableau de bord et annonces libérées. */
const REFRESH = [['user'], ['users'], ['identity'], ['dashboard'], ['listings']];

export function IdentityDecision({ docId, challengeCode, fullName }: { docId: string; challengeCode: string | null; fullName: string }) {
  const { t } = useT();
  const qc = useQueryClient();
  const checks = challengeCode ? [...CHECKS, { key: 'codeVisible', label: 'identity.check.code' as TKey }] : CHECKS;
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [rejecting, setRejecting] = useState(false);
  const all = checks.every((c) => ticked[c.key]);
  const approve = useAction(
    () => ({ path: `/admin/users/identity/${docId}/decision`, body: { status: 'VERIFIED', checklist: Object.fromEntries(checks.map((c) => [c.key, true])) } }),
    { invalidate: REFRESH, success: 'common.done' },
  );

  return (
    <div className="space-y-3 rounded-2xl border border-warning/40 bg-warning-soft/40 p-3.5">
      {challengeCode ? (
        <div className="flex items-center gap-3 rounded-2xl bg-warning-soft px-3 py-2.5 text-[#8a5a08]">
          <KeyRound className="size-5 shrink-0" />
          <div className="min-w-0 flex-1 text-xs font-semibold">{t('identity.codeExpected')}</div>
          <div className="rounded-xl bg-white px-2.5 py-1 font-mono text-lg font-extrabold tracking-[0.25em] text-ink-strong shadow-sm">{challengeCode}</div>
        </div>
      ) : null}
      <div>
        <div className="mb-2 text-sm font-extrabold text-ink-strong">{t('identity.checklist')}</div>
        <div className="space-y-2">
          {checks.map((c) => (
            <Checkbox key={c.key} checked={!!ticked[c.key]} onChange={(v) => setTicked({ ...ticked, [c.key]: v })} label={c.label === 'identity.check.name' ? t(c.label, { name: fullName }) : t(c.label)} />
          ))}
        </div>
      </div>
      {!all ? <p className="text-xs font-semibold text-ink-soft">{t('identity.checklistRequired')}</p> : null}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" icon={<X className="size-4" />} onClick={() => setRejecting(true)}>{t('identity.reject')}</Button>
        <Button disabled={!all} icon={<Check className="size-4" />} loading={approve.isPending} onClick={() => approve.mutate()}>{t('identity.approve')}</Button>
      </div>
      {rejecting ? (
        <ReasonDialog
          title={t('identity.rejectTitle')}
          confirmLabel={t('identity.reject')}
          onSubmit={(reason) =>
            api(`/admin/users/identity/${docId}/decision`, { method: 'POST', body: { status: 'REJECTED', reason } }).then(() => {
              for (const key of REFRESH) void qc.invalidateQueries({ queryKey: key });
            })
          }
          onClose={() => setRejecting(false)}
        />
      ) : null}
    </div>
  );
}
