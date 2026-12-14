'use client';
import { useQuery } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Badge, Button, Card, EmptyState, ErrorState, Field, ListSkeleton, Modal, PageHeader, InfoBox, SearchField, Switch, Textarea, Toolbar } from '@/components/ui';
import { MailCard } from '@/components/mail-card';
import { WhatsappCard } from '@/components/whatsapp-card';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useAction } from '@/lib/hooks';
import { useAuth } from '@/lib/store';
import type { SettingRow } from '@/lib/types';

const preview = (v: unknown) => {
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > 90 ? `${s.slice(0, 90)}…` : s;
};

export default function SettingsPage() {
  const { t, lang } = useT();
  const can = useAuth((s) => s.can);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<SettingRow | null>(null);
  const list = useQuery({ queryKey: ['settings'], queryFn: () => api<SettingRow[]>('/admin/settings') });
  const quick = useAction((v: { key: string; value: unknown }) => ({ path: `/admin/settings/${encodeURIComponent(v.key)}`, method: 'PATCH', body: { value: v.value } }), { invalidate: [['settings']], success: 'settings.saved' });

  // regroupe par préfixe (« listings.maxImages » → « listings »)
  const groups = useMemo(() => {
    const m = new Map<string, SettingRow[]>();
    // la vérification WhatsApp a sa propre carte ci-dessus
    for (const s of (list.data ?? []).filter((x) => !x.key.startsWith('account.phoneVerification') && (x.key.toLowerCase().includes(q.toLowerCase()) || (x.description ?? '').toLowerCase().includes(q.toLowerCase())))) {
      const g = s.key.split('.')[0];
      m.set(g, [...(m.get(g) ?? []), s]);
    }
    return [...m.entries()];
  }, [list.data, q]);

  return (
    <>
      <PageHeader title={t('settings.title')} />
      {can('settings.manage') ? (
        <>
          <WhatsappCard />
          <MailCard />
        </>
      ) : null}
      <Toolbar>
        <SearchField value={q} onChange={setQ} placeholder={t('settings.search')} />
      </Toolbar>
      <div className="mb-3"><InfoBox>{t('settings.hint')}</InfoBox></div>
      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton />
      ) : groups.length === 0 ? (
        <EmptyState title={t('common.noResult')} />
      ) : (
        <div className="space-y-6">
          {groups.map(([g, items]) => (
            <section key={g}>
              <h2 className="mb-2 text-sm font-extrabold uppercase tracking-widest text-ink-soft">{g}</h2>
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {items.map((s) => (
                  <Card key={s.key} className="anim-rise flex flex-col gap-2 !p-4">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="break-all font-extrabold text-ink-strong">{s.key}</div>
                        {s.description ? <div className="text-xs text-ink-soft">{s.description}</div> : null}
                      </div>
                      {typeof s.value === 'boolean' && can('settings.manage') ? <Switch checked={s.value} onChange={(v) => quick.mutate({ key: s.key, value: v })} /> : null}
                      {can('settings.manage') ? <Button small variant="ghost" icon={<Pencil className="size-4" />} onClick={() => setEdit(s)}><span className="sr-only">{t('common.edit')}</span></Button> : null}
                    </div>
                    {typeof s.value !== 'boolean' ? <code className="block break-all rounded-xl bg-bg px-3 py-2 text-xs font-semibold text-ink">{preview(s.value)}</code> : null}
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <Badge tone={s.isDefault ? 'neutral' : 'primary'}>{s.isDefault ? t('settings.default') : t('settings.customized')}</Badge>
                      {s.isPublic ? <Badge tone="info">{t('settings.public')}</Badge> : null}
                      {s.updatedAt ? <span className="ml-auto text-ink-soft">{formatDate(s.updatedAt, lang)}</span> : null}
                    </div>
                  </Card>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      {edit ? <SettingModal row={edit} onClose={() => setEdit(null)} /> : null}
    </>
  );
}

function SettingModal({ row, onClose }: { row: SettingRow; onClose: () => void }) {
  const { t } = useT();
  const [text, setText] = useState(JSON.stringify(row.value, null, 2));
  const [isPublic, setPublic] = useState(row.isPublic);
  let parsed: unknown;
  let error = false;
  try {
    parsed = JSON.parse(text);
  } catch {
    error = true;
  }
  const save = useAction(() => ({ path: `/admin/settings/${encodeURIComponent(row.key)}`, method: 'PATCH', body: { value: parsed, isPublic } }), { invalidate: [['settings']], success: 'settings.saved' });
  return (
    <Modal wide title={t('settings.editTitle')} onClose={onClose} footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button disabled={error} loading={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>{t('common.save')}</Button></>}>
      <div><div className="break-all font-extrabold text-ink-strong">{row.key}</div>{row.description ? <div className="text-sm text-ink-soft">{row.description}</div> : null}</div>
      <Field label={t('settings.value')} hint={error ? t('settings.invalidJson') : undefined}>
        <Textarea spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} className={`min-h-48 font-mono text-[13px] ${error ? 'border-danger focus:border-danger focus:ring-danger/20' : ''}`} />
      </Field>
      <Switch checked={isPublic} onChange={setPublic} label={t('settings.exposed')} />
    </Modal>
  );
}
