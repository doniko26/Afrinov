'use client';
import { useQuery } from '@tanstack/react-query';
import { Lock, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Badge, Button, Card, Checkbox, ConfirmDialog, EmptyState, ErrorState, Field, Input, ListSkeleton, Modal, PageHeader, Textarea } from '@/components/ui';
import { useT, translate, type TKey } from '@/i18n';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { useAuth } from '@/lib/store';
import type { PermissionRow, RoleRow } from '@/lib/types';

export default function RolesPage() {
  const { t } = useT();
  const can = useAuth((s) => s.can);
  const [edit, setEdit] = useState<null | { isNew: boolean; row: Partial<RoleRow> }>(null);
  const [del, setDel] = useState<RoleRow | null>(null);
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api<RoleRow[]>('/admin/roles') });
  const perms = useQuery({ queryKey: ['permissions'], queryFn: () => api<PermissionRow[]>('/admin/roles/permissions') });

  return (
    <>
      <PageHeader title={t('roles.title')} actions={can('roles.manage') ? <Button icon={<Plus className="size-4" />} onClick={() => setEdit({ isNew: true, row: { permissions: [] } })}>{t('roles.new')}</Button> : undefined} />
      {roles.isError ? (
        <ErrorState onRetry={() => roles.refetch()} />
      ) : !roles.data ? (
        <ListSkeleton rows={4} />
      ) : roles.data.length === 0 ? (
        <EmptyState title={t('common.noResult')} />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {roles.data.map((r) => (
            <Card key={r.id} className="anim-rise flex flex-col gap-3">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-extrabold text-ink-strong">{r.name}{r.isSystem ? <Lock className="size-4 text-muted" aria-label={t('roles.system')} /> : null}</div>
                  <div className="text-[11px] font-bold text-muted">{r.key}</div>
                </div>
                {can('roles.manage') ? (
                  <div className="flex gap-1">
                    <Button small variant="ghost" icon={<Pencil className="size-4" />} onClick={() => setEdit({ isNew: false, row: r })}><span className="sr-only">{t('common.edit')}</span></Button>
                    {!r.isSystem ? <Button small variant="ghost" className="text-danger-dark" icon={<Trash2 className="size-4" />} onClick={() => setDel(r)}><span className="sr-only">{t('common.delete')}</span></Button> : null}
                  </div>
                ) : null}
              </div>
              {r.description ? <p className="text-sm text-ink-soft">{r.description}</p> : null}
              <div className="mt-auto flex flex-wrap gap-2">
                <Badge tone="primary">{t('roles.permissions', { n: r.permissions.length })}</Badge>
                <Badge><Users className="size-3.5" />{t('roles.users', { n: r.usersCount })}</Badge>
                {r.isSystem ? <Badge>{t('roles.system')}</Badge> : null}
              </div>
            </Card>
          ))}
        </div>
      )}
      {edit && perms.data ? <RoleModal isNew={edit.isNew} row={edit.row} perms={perms.data} onClose={() => setEdit(null)} /> : null}
      {del ? <ConfirmDialog title={t('roles.deleteConfirm')} body={del.name} onConfirm={() => api(`/admin/roles/${del.id}`, { method: 'DELETE' }).then(() => roles.refetch())} onClose={() => setDel(null)} /> : null}
    </>
  );
}

function RoleModal({ isNew, row, perms, onClose }: { isNew: boolean; row: Partial<RoleRow>; perms: PermissionRow[]; onClose: () => void }) {
  const { t, lang } = useT();
  const [key, setKey] = useState(row.key ?? '');
  const [name, setName] = useState(row.name ?? '');
  const [description, setDescription] = useState(row.description ?? '');
  const [selected, setSelected] = useState<string[]>(row.permissions ?? []);
  const groups = useMemo(() => {
    const m = new Map<string, PermissionRow[]>();
    for (const p of perms) m.set(p.group, [...(m.get(p.group) ?? []), p]);
    return [...m.entries()];
  }, [perms]);
  const save = useAction(() => ({ path: '/admin/roles', method: 'PUT', body: { key, name: name.trim(), description: description.trim() || undefined, permissions: selected } }), { invalidate: [['roles']], success: 'common.saved' });
  const toggle = (k: string, v: boolean) => setSelected((s) => (v ? [...s, k] : s.filter((x) => x !== k)));
  const groupLabel = (g: string) => {
    const k = `roles.group.${g}` as TKey;
    const l = translate(lang, k);
    return l === k ? g : l;
  };
  const valid = /^[A-Z][A-Z0-9_]{2,40}$/.test(key) && name.trim().length >= 2;
  return (
    <Modal wide title={isNew ? t('roles.new') : t('roles.edit')} onClose={onClose} footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button disabled={!valid} loading={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>{t('common.save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('common.key')} hint="MAJUSCULES_ET_TIRETS_BAS"><Input value={key} disabled={!isNew} onChange={(e) => setKey(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ''))} /></Field>
        <Field label={t('common.name')}><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
      </div>
      <Field label={t('roles.description')}><Textarea className="min-h-16" value={description} maxLength={300} onChange={(e) => setDescription(e.target.value)} /></Field>
      <div className="flex gap-2">
        <Button small variant="soft" onClick={() => setSelected(perms.map((p) => p.key))}>{t('roles.selectAll')}</Button>
        <Button small variant="secondary" onClick={() => setSelected([])}>{t('roles.selectNone')}</Button>
      </div>
      <div className="space-y-4">
        {groups.map(([g, items]) => (
          <div key={g} className="rounded-2xl border border-line p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-extrabold text-ink-strong">{groupLabel(g)}</span>
              <button type="button" className="text-xs font-bold text-primary-dark" onClick={() => { const all = items.every((p) => selected.includes(p.key)); setSelected((s) => all ? s.filter((k) => !items.some((p) => p.key === k)) : [...new Set([...s, ...items.map((p) => p.key)])]); }}>
                {items.every((p) => selected.includes(p.key)) ? t('roles.selectNone') : t('roles.selectAll')}
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {items.map((p) => (
                <Checkbox key={p.key} checked={selected.includes(p.key)} onChange={(v) => toggle(p.key, v)} label={<span><b className="text-ink-strong">{p.key}</b><span className="block text-xs text-ink-soft">{p.description}</span></span>} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
