'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, FolderTree, ListPlus, Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { LocalizedInput, cleanLocalized } from '@/components/localized';
import { Badge, Button, Card, Checkbox, ConfirmDialog, Drawer, EmptyState, ErrorState, Field, Input, ListSkeleton, Modal, PageHeader, Section, Select, Switch, cn } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { useAuth } from '@/lib/store';
import type { AttributeRow, CategoryRow, ListingType, Localized } from '@/lib/types';

const LISTING_TYPES: ListingType[] = ['SALE', 'RENT', 'SERVICE', 'JOB_OFFER', 'JOB_SEEKING', 'WANTED'];
const ATTR_TYPES = ['TEXT', 'NUMBER', 'SELECT', 'MULTI_SELECT', 'BOOLEAN', 'DATE'] as const;

export default function CategoriesPage() {
  const { t, tl } = useT();
  const can = useAuth((s) => s.can);
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState<null | { isNew: boolean; id?: string; parentId?: string | null }>(null);
  const list = useQuery({ queryKey: ['categories-admin'], queryFn: () => api<CategoryRow[]>('/admin/categories') });

  const tree = useMemo(() => {
    const all = list.data ?? [];
    const roots = all.filter((c) => !c.parentId).sort((a, b) => a.sortOrder - b.sortOrder);
    return roots.map((r) => ({ root: r, children: all.filter((c) => c.parentId === r.id).sort((a, b) => a.sortOrder - b.sortOrder) }));
  }, [list.data]);

  return (
    <>
      <PageHeader title={t('categories.title')} actions={can('categories.manage') ? <Button icon={<Plus className="size-4" />} onClick={() => setEdit({ isNew: true, parentId: null })}>{t('categories.new')}</Button> : undefined} />
      {list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data ? (
        <ListSkeleton />
      ) : tree.length === 0 ? (
        <EmptyState icon={<FolderTree className="size-9" />} title={t('common.noResult')} />
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {tree.map(({ root, children }) => {
            const isOpen = open === root.id;
            return (
              <Card key={root.id} className={cn('anim-rise !p-0 overflow-hidden', !root.isActive && 'opacity-60')}>
                <div className="flex items-center gap-2 p-3 sm:gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl text-base font-extrabold text-white" style={{ background: root.color ?? '#8288F6' }}>{tl(root.name).slice(0, 1)}</span>
                  <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(isOpen ? null : root.id)}>
                    <div className="flex items-center gap-2"><span className="break-words font-extrabold leading-tight text-ink-strong">{tl(root.name)}</span>{!root.isActive ? <Badge>{t('common.inactive')}</Badge> : null}</div>
                    <div className="text-xs font-semibold text-ink-soft">{t('categories.children', { n: children.length })} · {t('categories.listings', { n: root.listingCount })}{root.attributes?.length ? ` · ${root.attributes.length} attr.` : ''}</div>
                  </button>
                  {can('categories.manage') ? <Button small variant="ghost" icon={<Pencil className="size-4" />} onClick={() => setEdit({ isNew: false, id: root.id })}><span className="sr-only">{t('common.edit')}</span></Button> : null}
                  <button onClick={() => setOpen(isOpen ? null : root.id)} aria-label="toggle" className="rounded-full p-2 hover:bg-blob"><ChevronRight className={cn('size-5 text-muted transition', isOpen && 'rotate-90')} /></button>
                </div>
                {isOpen ? (
                  <div className="space-y-1 border-t border-line bg-bg/60 p-3">
                    {children.map((c) => (
                      <button key={c.id} onClick={() => can('categories.manage') && setEdit({ isNew: false, id: c.id })} className={cn('flex w-full items-center gap-3 rounded-2xl bg-white px-3 py-2.5 text-left transition hover:bg-primary-soft', !c.isActive && 'opacity-60')}>
                        <span className="size-3 shrink-0 rounded-full" style={{ background: c.color ?? root.color ?? '#8288F6' }} />
                        <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink-strong">{tl(c.name)}</span>
                        <span className="text-xs font-semibold text-ink-soft">{c.listingCount}</span>
                      </button>
                    ))}
                    {can('categories.manage') ? <Button small variant="soft" className="mt-1 w-full" icon={<Plus className="size-4" />} onClick={() => setEdit({ isNew: true, parentId: root.id })}>{t('categories.new')}</Button> : null}
                  </div>
                ) : null}
              </Card>
            );
          })}
        </div>
      )}
      {edit ? <CategoryDrawer isNew={edit.isNew} id={edit.id} parentId={edit.parentId ?? null} all={list.data ?? []} onClose={() => setEdit(null)} /> : null}
    </>
  );
}

function CategoryDrawer({ isNew, id, parentId, all, onClose }: { isNew: boolean; id?: string; parentId: string | null; all: CategoryRow[]; onClose: () => void }) {
  const { t, te, tl } = useT();
  const qc = useQueryClient();
  const queryRefetch = () => qc.invalidateQueries({ queryKey: ['categories-admin'] });
  const current = id ? all.find((c) => c.id === id) : undefined;
  const [f, setF] = useState({
    parentId: current?.parentId ?? parentId,
    slug: current?.slug ?? '',
    name: { ...(current?.name ?? {}) } as Localized,
    description: { ...(current?.description ?? {}) } as Localized,
    icon: current?.icon ?? '',
    color: current?.color ?? '#8288F6',
    listingTypes: current?.listingTypes ?? (['SALE'] as ListingType[]),
    minImages: current?.minImages ?? 1,
    priceRequired: current?.priceRequired ?? true,
    isActive: current?.isActive ?? true,
    sortOrder: current?.sortOrder ?? 0,
  });
  const [attr, setAttr] = useState<null | Partial<AttributeRow>>(null);
  const [delAttr, setDelAttr] = useState<AttributeRow | null>(null);
  const [delCat, setDelCat] = useState(false);

  const save = useAction(() => {
    const body = { slug: f.slug, name: cleanLocalized(f.name), description: cleanLocalized(f.description), icon: f.icon || undefined, color: f.color, listingTypes: f.listingTypes, minImages: Number(f.minImages), priceRequired: f.priceRequired, isActive: f.isActive, sortOrder: Number(f.sortOrder) };
    return isNew
      ? { path: '/admin/categories', body: { ...body, parentId: f.parentId ?? undefined } }
      : { path: `/admin/categories/${id}`, method: 'PATCH' as const, body: { ...body, parentId: f.parentId } };
  }, { invalidate: [['categories-admin']], success: 'common.saved' });

  const valid = /^[a-z0-9-]{2,80}$/.test(f.slug) && !!f.name.fr?.trim() && f.listingTypes.length > 0;
  const parents = all.filter((c) => !c.parentId && c.id !== id);
  const toggleType = (ty: ListingType, v: boolean) => setF((s) => ({ ...s, listingTypes: v ? [...s.listingTypes, ty] : s.listingTypes.filter((x) => x !== ty) }));

  return (
    <Drawer
      title={isNew ? t('categories.new') : t('categories.edit')}
      onClose={onClose}
      footer={
        <>
          {!isNew ? <Button variant="ghost" className="mr-auto text-danger-dark" icon={<Trash2 className="size-4" />} onClick={() => setDelCat(true)}>{t('common.delete')}</Button> : null}
          <Button variant="secondary" onClick={onClose}>{t('common.close')}</Button>
          <Button disabled={!valid} loading={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: isNew ? onClose : undefined })}>{t('common.save')}</Button>
        </>
      }
    >
      <Section title={t('common.details')}>
        <div className="space-y-4">
          <LocalizedInput label={t('common.name')} value={f.name} onChange={(name) => setF({ ...f, name })} required />
          <LocalizedInput label={t('roles.description')} value={f.description} onChange={(description) => setF({ ...f, description })} multiline />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t('categories.slug')}><Input value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} /></Field>
            <Field label={t('categories.parent')}>
              <Select value={f.parentId ?? ''} onChange={(e) => setF({ ...f, parentId: e.target.value || null })}>
                <option value="">{t('categories.root')}</option>
                {parents.map((p) => <option key={p.id} value={p.id}>{tl(p.name)}</option>)}
              </Select>
            </Field>
            <Field label={t('categories.icon')}><Input value={f.icon} onChange={(e) => setF({ ...f, icon: e.target.value })} placeholder="car" /></Field>
            <Field label={t('categories.color')}>
              <div className="flex gap-2"><input type="color" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} className="h-11 w-14 shrink-0 cursor-pointer rounded-2xl border border-line-strong bg-white p-1" aria-label={t('categories.color')} /><Input value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} /></div>
            </Field>
            <Field label={t('categories.minImages')}><Input type="number" min={0} value={f.minImages} onChange={(e) => setF({ ...f, minImages: Number(e.target.value) })} /></Field>
            <Field label={t('common.order')}><Input type="number" value={f.sortOrder} onChange={(e) => setF({ ...f, sortOrder: Number(e.target.value) })} /></Field>
          </div>
          <div>
            <div className="mb-2 text-sm font-bold text-ink">{t('categories.types')}</div>
            <div className="grid grid-cols-2 gap-2">{LISTING_TYPES.map((ty) => <Checkbox key={ty} checked={f.listingTypes.includes(ty)} onChange={(v) => toggleType(ty, v)} label={te('ListingType', ty)} />)}</div>
          </div>
          <Switch checked={f.priceRequired} onChange={(priceRequired) => setF({ ...f, priceRequired })} label={t('categories.priceRequired')} />
          <Switch checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} label={t('common.active')} />
        </div>
      </Section>

      {!isNew && current ? (
        <Section title={t('categories.attributes')} action={<Button small variant="soft" icon={<ListPlus className="size-4" />} onClick={() => setAttr({ type: 'TEXT', label: {}, options: [], isRequired: false, isFilterable: true, showOnCard: false, sortOrder: (current.attributes?.length ?? 0) + 1 })}>{t('categories.attributes.add')}</Button>}>
          {(current.attributes?.length ?? 0) === 0 ? (
            <p className="text-sm text-ink-soft">{t('categories.noAttributes')}</p>
          ) : (
            <ul className="space-y-2">
              {[...current.attributes].sort((a, b) => a.sortOrder - b.sortOrder).map((a) => (
                <li key={a.key} className="flex items-center gap-3 rounded-2xl bg-bg px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-extrabold text-ink-strong">{tl(a.label)} <span className="font-semibold text-muted">· {a.key}</span></div>
                    <div className="flex flex-wrap gap-1 pt-1">
                      <Badge tone="primary">{te('AttributeType', a.type)}</Badge>
                      {a.isRequired ? <Badge tone="danger">{t('categories.attr.required')}</Badge> : null}
                      {a.isFilterable ? <Badge tone="info">{t('categories.attr.filterable')}</Badge> : null}
                      {a.showOnCard ? <Badge tone="success">{t('categories.attr.showOnCard')}</Badge> : null}
                    </div>
                  </div>
                  <Button small variant="ghost" icon={<Pencil className="size-4" />} onClick={() => setAttr(a)}><span className="sr-only">{t('common.edit')}</span></Button>
                  <Button small variant="ghost" className="text-danger-dark" icon={<Trash2 className="size-4" />} onClick={() => setDelAttr(a)}><span className="sr-only">{t('common.delete')}</span></Button>
                </li>
              ))}
            </ul>
          )}
        </Section>
      ) : null}

      {attr && id ? <AttributeModal categoryId={id} row={attr} onClose={() => setAttr(null)} /> : null}
      {delAttr && id ? <ConfirmDialog title={t('common.delete')} body={tl(delAttr.label)} onConfirm={() => api(`/admin/categories/${id}/attributes/${delAttr.key}`, { method: 'DELETE' }).then(() => queryRefetch())} onClose={() => setDelAttr(null)} /> : null}
      {delCat ? <ConfirmDialog title={t('common.delete')} body={`${t('categories.deleteBlocked')}`} onConfirm={() => api(`/admin/categories/${id}`, { method: 'DELETE' }).then(() => { queryRefetch(); onClose(); })} onClose={() => setDelCat(false)} /> : null}
    </Drawer>
  );
}


function AttributeModal({ categoryId, row, onClose }: { categoryId: string; row: Partial<AttributeRow>; onClose: () => void }) {
  const { t, te } = useT();
  const isNew = !row.key;
  const [f, setF] = useState({
    key: row.key ?? '',
    label: { ...(row.label ?? {}) } as Localized,
    type: (row.type ?? 'TEXT') as AttributeRow['type'],
    options: (row.options ?? []).map((o) => ({ value: o.value, label: { ...o.label } as Localized })),
    unit: row.unit ?? '',
    min: row.min?.toString() ?? '',
    max: row.max?.toString() ?? '',
    isRequired: row.isRequired ?? false,
    isFilterable: row.isFilterable ?? true,
    showOnCard: row.showOnCard ?? false,
    sortOrder: row.sortOrder ?? 0,
  });
  const hasOptions = f.type === 'SELECT' || f.type === 'MULTI_SELECT';
  const num = (v: string) => (v.trim() === '' ? undefined : Number(v));
  const save = useAction(() => ({
    path: `/admin/categories/${categoryId}/attributes`,
    method: 'PUT',
    body: {
      key: f.key,
      label: cleanLocalized(f.label),
      type: f.type,
      options: hasOptions ? f.options.filter((o) => o.value.trim()).map((o) => ({ value: o.value.trim(), label: cleanLocalized(o.label) })) : undefined,
      unit: f.unit || undefined,
      min: f.type === 'NUMBER' ? num(f.min) : undefined,
      max: f.type === 'NUMBER' ? num(f.max) : undefined,
      isRequired: f.isRequired,
      isFilterable: f.isFilterable,
      showOnCard: f.showOnCard,
      sortOrder: Number(f.sortOrder),
    },
  }), { invalidate: [['categories-admin']], success: 'common.saved' });
  const valid = /^[a-z][a-z0-9_]{1,40}$/.test(f.key) && !!f.label.fr?.trim() && (!hasOptions || f.options.some((o) => o.value.trim()));
  const setOpt = (i: number, patch: Partial<{ value: string; label: Localized }>) => setF((s) => ({ ...s, options: s.options.map((o, k) => (k === i ? { ...o, ...patch } : o)) }));

  return (
    <Modal wide title={t('categories.attr.edit')} onClose={onClose} footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button disabled={!valid} loading={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>{t('common.save')}</Button></>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t('common.key')} hint="a-z 0-9 _"><Input value={f.key} disabled={!isNew} onChange={(e) => setF({ ...f, key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') })} /></Field>
        <Field label={t('categories.attr.type')}>
          <Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as AttributeRow['type'] })}>
            {ATTR_TYPES.map((x) => <option key={x} value={x}>{te('AttributeType', x)}</option>)}
          </Select>
        </Field>
        <Field label={t('categories.attr.unit')}><Input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} /></Field>
        <Field label={t('common.order')}><Input type="number" value={f.sortOrder} onChange={(e) => setF({ ...f, sortOrder: Number(e.target.value) })} /></Field>
        {f.type === 'NUMBER' ? (
          <>
            <Field label="Min"><Input inputMode="decimal" value={f.min} onChange={(e) => setF({ ...f, min: e.target.value })} /></Field>
            <Field label="Max"><Input inputMode="decimal" value={f.max} onChange={(e) => setF({ ...f, max: e.target.value })} /></Field>
          </>
        ) : null}
      </div>
      <LocalizedInput label={t('common.name')} value={f.label} onChange={(label) => setF({ ...f, label })} required />

      {hasOptions ? (
        <div className="space-y-3">
          <div className="text-sm font-bold text-ink">{t('categories.attr.options')}</div>
          {f.options.map((o, i) => (
            <div key={i} className="space-y-2 rounded-2xl border border-line p-3">
              <div className="flex items-center gap-2">
                <Input value={o.value} placeholder={t('categories.value')} onChange={(e) => setOpt(i, { value: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') })} />
                <Button small variant="ghost" className="text-danger-dark" icon={<Trash2 className="size-4" />} onClick={() => setF((s) => ({ ...s, options: s.options.filter((_, k) => k !== i) }))}><span className="sr-only">{t('common.delete')}</span></Button>
              </div>
              <LocalizedInput label={t('categories.translations')} value={o.label} onChange={(label) => setOpt(i, { label })} />
            </div>
          ))}
          <Button small variant="soft" icon={<Plus className="size-4" />} onClick={() => setF((s) => ({ ...s, options: [...s.options, { value: '', label: {} }] }))}>{t('categories.attr.option.add')}</Button>
        </div>
      ) : null}

      <div className="space-y-3">
        <Switch checked={f.isRequired} onChange={(isRequired) => setF({ ...f, isRequired })} label={t('categories.attr.required')} />
        <Switch checked={f.isFilterable} onChange={(isFilterable) => setF({ ...f, isFilterable })} label={t('categories.attr.filterable')} />
        <Switch checked={f.showOnCard} onChange={(showOnCard) => setF({ ...f, showOnCard })} label={t('categories.attr.showOnCard')} />
      </div>
    </Modal>
  );
}
