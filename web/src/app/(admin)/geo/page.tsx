'use client';
import { useQuery } from '@tanstack/react-query';
import { MapPin, Pencil, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { LocalizedInput, cleanLocalized } from '@/components/localized';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, ListSkeleton, Modal, PageHeader, SearchField, Select, Switch, cn } from '@/components/ui';
import { LANGS, useT } from '@/i18n';
import { api } from '@/lib/api';
import { useAction, useDebounced } from '@/lib/hooks';
import { useAuth } from '@/lib/store';
import type { CityRow, CountryRow, Lang, Localized } from '@/lib/types';

export default function GeoPage() {
  const { t, lang } = useT();
  const can = useAuth((s) => s.can);
  const [selected, setSelected] = useState<string | null>(null);
  const [country, setCountry] = useState<null | { isNew: boolean; row: CountryRow }>(null);
  const countries = useQuery({ queryKey: ['geo-countries'], queryFn: () => api<CountryRow[]>('/admin/geo/countries') });

  useEffect(() => {
    if (!selected && countries.data?.length) setSelected(countries.data[0].code);
  }, [countries.data, selected]);

  const sel = countries.data?.find((c) => c.code === selected) ?? null;

  return (
    <>
      <PageHeader title={t('geo.title')} actions={can('geo.manage') ? <Button small icon={<Plus className="size-4" />} onClick={() => setCountry({ isNew: true, row: { code: '', name: '', names: {}, dialCode: '+', flag: '', currencyCode: 'XOF', defaultLocale: 'fr', phoneRegex: '', isActive: true, sortOrder: 0 } })}>{t('geo.country.new')}</Button> : undefined} />
      {countries.isError ? (
        <ErrorState onRetry={() => countries.refetch()} />
      ) : !countries.data ? (
        <ListSkeleton rows={4} />
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[260px_1fr] lg:gap-4">
          {/* pays : pastilles compactes défilantes sur mobile, colonne sur ordinateur */}
          <div className="-mx-3 flex snap-x gap-2 overflow-x-auto px-3 pb-5 pt-1 -mb-2 lg:mx-0 lg:mb-0 lg:pb-1 lg:flex-col lg:overflow-visible lg:px-0">
            {countries.data.map((c, i) => (
              <button
                key={c.code}
                onClick={() => setSelected(c.code)}
                style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}
                className={cn('surface anim-rise flex min-w-[10.5rem] shrink-0 snap-start items-center gap-2.5 !rounded-2xl p-2.5 text-left lg:min-w-0', selected === c.code ? '!border-primary ring-2 ring-primary/25' : '')}
              >
                <span className="text-2xl leading-none">{c.flag ?? '🏳️'}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-extrabold leading-tight text-ink-strong">{c.names?.[lang as Lang] ?? c.name}</span>
                  <span className="block truncate text-[11px] font-semibold text-ink-soft">{c.dialCode} · {c.currencyCode}</span>
                </span>
                {!c.isActive ? <Badge>{t('common.inactive')}</Badge> : <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-extrabold text-primary-dark" title={t('geo.citiesCount', { n: c._count?.cities ?? 0 })}>{c._count?.cities ?? 0}</span>}
              </button>
            ))}
          </div>

          {sel ? (
            <div className="min-w-0 space-y-3">
              <Card className="flex items-center gap-3 !p-3">
                <span className="text-3xl leading-none">{sel.flag}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-base font-extrabold text-ink-strong">{sel.names?.[lang as Lang] ?? sel.name}</div>
                  <div className="truncate text-xs font-semibold text-ink-soft">{sel.code} · {sel.dialCode} · {sel.currencyCode} · {sel.defaultLocale ?? 'fr'}</div>
                </div>
                {can('geo.manage') ? (
                  <Button variant="secondary" small icon={<Pencil className="size-4" />} onClick={() => setCountry({ isNew: false, row: sel })}>
                    <span className="max-sm:sr-only">{t('common.edit')}</span>
                  </Button>
                ) : null}
              </Card>
              <Cities code={sel.code} />
            </div>
          ) : (
            <EmptyState title={t('geo.selectCountry')} />
          )}
        </div>
      )}
      {country ? <CountryModal isNew={country.isNew} row={country.row} onClose={() => setCountry(null)} /> : null}
    </>
  );
}

function Cities({ code }: { code: string }) {
  const { t } = useT();
  const can = useAuth((s) => s.can);
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [edit, setEdit] = useState<null | { isNew: boolean; row: Partial<CityRow> }>(null);
  const list = useQuery({ queryKey: ['geo-cities', code, dq], queryFn: () => api<CityRow[]>(`/admin/geo/countries/${code}/cities`, { query: { q: dq } }) });
  const toggle = useAction((v: { id: string; isActive: boolean }) => ({ path: `/admin/geo/cities/${v.id}`, method: 'PATCH', body: { isActive: v.isActive } }), { invalidate: [['geo-cities']], success: 'common.saved' });
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <h2 className="shrink-0 text-base font-extrabold text-ink-strong sm:text-lg">{t('geo.cities')}</h2>
        <SearchField value={q} onChange={setQ} className="sm:max-w-xs sm:flex-none sm:basis-64" />
        {can('geo.manage') ? (
          <Button small className="ml-auto !px-3.5 sm:!px-4" icon={<Plus className="size-4" />} onClick={() => setEdit({ isNew: true, row: { isActive: true, sortOrder: 0 } })} aria-label={t('geo.city.new')}>
            <span className="max-sm:sr-only">{t('geo.city.new')}</span>
          </Button>
        ) : null}
      </div>
      {!list.data ? (
        <ListSkeleton rows={4} />
      ) : list.data.length === 0 ? (
        <EmptyState icon={<MapPin className="size-9" />} title={t('common.noResult')} />
      ) : (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
          {list.data.map((c, i) => (
            <Card key={c.id} delay={Math.min(i, 8) * 30} className={cn('flex items-center gap-3 !p-2.5', !c.isActive && 'opacity-60')}>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-dark"><MapPin className="size-[18px]" /></span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-extrabold text-ink-strong">{c.name}</div>
                <div className="truncate text-xs text-ink-soft">{c.region?.name ? `${c.region.name} · ` : ''}{t('geo.listingsCount', { n: c._count?.listings ?? 0 })}</div>
              </div>
              {can('geo.manage') ? (
                <>
                  <Switch checked={c.isActive} onChange={(v) => toggle.mutate({ id: c.id, isActive: v })} />
                  <Button small variant="ghost" className="!px-2.5" icon={<Pencil className="size-4" />} onClick={() => setEdit({ isNew: false, row: c })}><span className="sr-only">{t('common.edit')}</span></Button>
                </>
              ) : null}
            </Card>
          ))}
        </div>
      )}
      {edit ? <CityModal code={code} isNew={edit.isNew} row={edit.row} onClose={() => setEdit(null)} /> : null}
    </div>
  );
}

function CityModal({ code, isNew, row, onClose }: { code: string; isNew: boolean; row: Partial<CityRow>; onClose: () => void }) {
  const { t } = useT();
  const [name, setName] = useState(row.name ?? '');
  const [region, setRegion] = useState(row.region?.name ?? '');
  const [lat, setLat] = useState(row.latitude?.toString() ?? '');
  const [lng, setLng] = useState(row.longitude?.toString() ?? '');
  const [sort, setSort] = useState(row.sortOrder ?? 0);
  const num = (s: string) => (s.trim() === '' ? undefined : Number(s));
  const save = useAction(() => isNew
    ? { path: '/admin/geo/cities', body: { countryCode: code, name: name.trim(), regionName: region.trim() || undefined, latitude: num(lat), longitude: num(lng), sortOrder: Number(sort) } }
    : { path: `/admin/geo/cities/${row.id}`, method: 'PATCH' as const, body: { name: name.trim(), latitude: num(lat), longitude: num(lng), sortOrder: Number(sort) } }, { invalidate: [['geo-cities'], ['geo-countries']], success: 'common.saved' });
  return (
    <Modal title={isNew ? t('geo.city.new') : t('geo.city.edit')} onClose={onClose} footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button disabled={!name.trim()} loading={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>{t('common.save')}</Button></>}>
      <Field label={t('common.name')}><Input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
      {isNew ? <Field label={t('geo.region')}><Input value={region} onChange={(e) => setRegion(e.target.value)} /></Field> : null}
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('geo.lat')}><Input inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} /></Field>
        <Field label={t('geo.lng')}><Input inputMode="decimal" value={lng} onChange={(e) => setLng(e.target.value)} /></Field>
      </div>
      <Field label={t('common.order')}><Input type="number" value={sort} onChange={(e) => setSort(Number(e.target.value))} /></Field>
    </Modal>
  );
}

function CountryModal({ isNew, row, onClose }: { isNew: boolean; row: CountryRow; onClose: () => void }) {
  const { t } = useT();
  const currencies = useQuery({ queryKey: ['currencies-admin'], queryFn: () => api<{ code: string }[]>('/admin/currencies') });
  const [f, setF] = useState({ ...row, names: { ...(row.names ?? {}) } as Localized, phoneRegex: row.phoneRegex ?? '', flag: row.flag ?? '' });
  const save = useAction(() => ({
    path: `/admin/geo/countries/${f.code.toUpperCase()}`,
    method: 'PUT',
    body: { name: cleanLocalized(f.names), dialCode: f.dialCode, flag: f.flag || undefined, currencyCode: f.currencyCode, defaultLocale: f.defaultLocale, phoneRegex: f.phoneRegex || undefined, isActive: f.isActive, sortOrder: Number(f.sortOrder) },
  }), { invalidate: [['geo-countries']], success: 'common.saved' });
  const valid = f.code.length === 2 && !!f.names.fr?.trim() && f.dialCode.length > 1;
  return (
    <Modal wide title={isNew ? t('geo.country.new') : t('geo.country.edit')} onClose={onClose} footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button disabled={!valid} loading={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>{t('common.save')}</Button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label={t('geo.code')}><Input maxLength={2} disabled={!isNew} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field>
        <Field label={t('geo.dial')}><Input value={f.dialCode} onChange={(e) => setF({ ...f, dialCode: e.target.value })} /></Field>
        <Field label={t('geo.flag')}><Input value={f.flag} onChange={(e) => setF({ ...f, flag: e.target.value })} /></Field>
        <Field label={t('geo.currency')}>
          {currencies.data ? (
            <Select value={f.currencyCode} onChange={(e) => setF({ ...f, currencyCode: e.target.value })}>
              {currencies.data.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
            </Select>
          ) : <Input value={f.currencyCode} onChange={(e) => setF({ ...f, currencyCode: e.target.value.toUpperCase() })} maxLength={3} />}
        </Field>
        <Field label={t('geo.locale')}>
          <Select value={f.defaultLocale ?? 'fr'} onChange={(e) => setF({ ...f, defaultLocale: e.target.value as Lang })}>
            {LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </Select>
        </Field>
        <Field label={t('common.order')}><Input type="number" value={f.sortOrder} onChange={(e) => setF({ ...f, sortOrder: Number(e.target.value) })} /></Field>
      </div>
      <LocalizedInput label={t('common.name')} value={f.names} onChange={(names) => setF({ ...f, names })} required />
      <Field label={t('geo.phoneRegex')}><Input value={f.phoneRegex} onChange={(e) => setF({ ...f, phoneRegex: e.target.value })} placeholder="^[0-9]{8,10}$" /></Field>
      <Switch checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} label={t('common.active')} />
    </Modal>
  );
}
