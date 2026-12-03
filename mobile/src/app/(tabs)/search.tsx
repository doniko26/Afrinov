import { ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { MeApi, Listings, SearchParams } from '@/api/endpoints';
import type { AccountType, ItemCondition, ListingType } from '@/api/types';
import { findCategory, useCategories, useCountries } from '@/hooks/useCatalog';
import { useRequireAuth } from '@/hooks/useRequireAuth';
import { currentPosition } from '@/hooks/useLocation';
import { useT } from '@/i18n';
import { usePrefs } from '@/store/prefs';
import { toast } from '@/store/toast';
import { errorMessage } from '@/api/client';
import { colors, fonts, radius, shadow } from '@/theme';
import { AppText, Button, CardGridSkeleton, Chip, EmptyState, IconButton, Input, OptionList, Sheet, Toggle } from '@/components/ui';
import { CategoryPicker } from '@/components/listing/CategoryPicker';
import { LocationPicker } from '@/components/listing/LocationPicker';
import { AttributeField } from '@/components/listing/AttributeField';
import { ListingCard } from '@/components/listing/ListingCard';
import { parseAmount } from '@/utils/format';
import { AdBanner } from '@/components/AdBanner';
import { Ads } from '@/api/endpoints';
import { track } from '@/analytics/track';

type Sort = NonNullable<SearchParams['sort']>;

interface Filters {
  type?: ListingType;
  minPrice?: number;
  maxPrice?: number;
  condition?: ItemCondition[];
  sellerType?: AccountType;
  deliveryAvailable?: boolean;
  urgent?: boolean;
  negotiable?: boolean;
  attrs: Record<string, unknown>;
}

export default function Search() {
  const { t, te } = useT();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ category?: string; q?: string; cityId?: string; cityName?: string; near?: string; focus?: string }>();
  const prefs = usePrefs();
  const categories = useCategories();
  const countries = useCountries();
  const requireAuth = useRequireAuth();
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const [q, setQ] = useState(params.q ?? '');
  const [submittedQ, setSubmittedQ] = useState(params.q ?? '');
  const [category, setCategory] = useState<string | undefined>(params.category);
  const [city, setCity] = useState<{ id: string; name: string } | null>(params.cityId ? { id: params.cityId, name: params.cityName ?? '' } : null);
  const [near, setNear] = useState<{ lat: number; lng: number; radiusKm: number } | null>(null);
  const [sort, setSort] = useState<Sort>('recent');
  const [filters, setFilters] = useState<Filters>({ attrs: {} });
  const [draft, setDraft] = useState<Filters>({ attrs: {} });
  const [sheet, setSheet] = useState<'filters' | 'sort' | 'category' | 'location' | null>(null);

  // paramètres reçus depuis l'accueil
  useEffect(() => {
    if (params.category !== undefined) setCategory(params.category || undefined);
    if (params.cityId) setCity({ id: params.cityId, name: params.cityName ?? '' });
    if (params.q !== undefined) {
      setQ(params.q);
      setSubmittedQ(params.q);
    }
    if (params.focus) setTimeout(() => inputRef.current?.focus(), 350);
    if (params.near) void locateMe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.category, params.cityId, params.q, params.focus, params.near]);

  const cat = findCategory(categories.data, category);
  const country = countries.data?.find((c) => c.code === prefs.countryCode);
  const filterableAttrs = useMemo(() => (cat?.attributes ?? []).filter((a) => a.isFilterable && a.type !== 'TEXT'), [cat]);

  const query: SearchParams = {
    q: submittedQ || undefined,
    category,
    countryCode: near ? undefined : prefs.countryCode ?? undefined,
    cityId: near ? undefined : city?.id,
    lat: near?.lat,
    lng: near?.lng,
    radiusKm: near?.radiusKm,
    sort,
    type: filters.type,
    minPrice: filters.minPrice,
    maxPrice: filters.maxPrice,
    priceCurrency: prefs.currency ?? country?.currencyCode,
    condition: filters.condition?.length ? filters.condition : undefined,
    sellerType: filters.sellerType,
    deliveryAvailable: filters.deliveryAvailable || undefined,
    urgent: filters.urgent || undefined,
    negotiable: filters.negotiable || undefined,
    filters: Object.keys(filters.attrs).length ? JSON.stringify(filters.attrs) : undefined,
    limit: 20,
  };

  const results = useInfiniteQuery({
    queryKey: ['search', query],
    queryFn: ({ pageParam }) => Listings.search({ ...query, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.page < last.meta.totalPages ? last.meta.page + 1 : undefined),
  });
  const items = results.data?.pages.flatMap((p) => p.items) ?? [];
  const total = results.data?.pages[0]?.meta.total ?? 0;

  // publicités « dans la liste » : une ligne sponsorisée toutes les 3 lignes de résultats (même clé de cache que la bannière)
  const feedAds = useQuery({ queryKey: ['ads', 'FEED_INLINE', prefs.countryCode], queryFn: () => Ads.serve('FEED_INLINE', prefs.countryCode ?? undefined), staleTime: 5 * 60_000, retry: false });
  const hasFeedAds = (feedAds.data?.length ?? 0) > 0;
  const rows = useMemo(() => {
    const out: ({ kind: 'pair'; key: string; items: typeof items; first: number } | { kind: 'ad'; key: string; slot: number })[] = [];
    for (let i = 0; i < items.length; i += 2) {
      out.push({ kind: 'pair', key: items[i].id, items: items.slice(i, i + 2), first: i });
      const rowNo = i / 2 + 1;
      if (hasFeedAds && rowNo % 3 === 0) out.push({ kind: 'ad', key: `ad-${rowNo}`, slot: rowNo / 3 - 1 });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results.data, hasFeedAds]);

  // mesure : une recherche = une requête saisie (pas chaque page de résultats)
  useEffect(() => {
    if (submittedQ) track('search', { q: submittedQ.slice(0, 60) });
  }, [submittedQ]);

  async function locateMe() {
    const pos = await currentPosition();
    if (!pos) return toast.error(t('common.unknownError'));
    setNear({ ...pos, radiusKm: 15 });
    setSort('nearest');
  }

  const activeFilterCount =
    [filters.type, filters.minPrice, filters.maxPrice, filters.sellerType, filters.deliveryAvailable, filters.urgent, filters.negotiable].filter((v) => v !== undefined && v !== false).length +
    (filters.condition?.length ? 1 : 0) +
    Object.keys(filters.attrs).length;

  const saveAlert = () =>
    requireAuth(async () => {
      try {
        const name = [submittedQ, cat?.name, city?.name ?? country?.name].filter(Boolean).join(' · ') || t('search.allCategories');
        const { limit: _l, priceCurrency: _p, ...rest } = query;
        await MeApi.saveSearch(name, rest as Record<string, unknown>);
        toast.success(t('search.searchSaved'));
      } catch (e) {
        toast.error(errorMessage(e, t('common.unknownError')));
      }
    });

  const sortOptions: { value: Sort; label: string }[] = [
    { value: 'recent', label: t('search.sortRecent') },
    { value: 'price_asc', label: t('search.sortPriceAsc') },
    { value: 'price_desc', label: t('search.sortPriceDesc') },
    { value: 'popular', label: t('search.sortPopular') },
    ...(near ? [{ value: 'nearest' as Sort, label: t('search.sortNearest') }] : []),
  ];

  const header = (
    <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 12, backgroundColor: colors.bg, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={[{ flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white, borderRadius: radius.pill, height: 54, paddingHorizontal: 18, gap: 10 }, shadow.soft]}>
          <MaterialCommunityIcons name="magnify" size={24} color={colors.ink} />
          <TextInput
            ref={inputRef}
            value={q}
            onChangeText={setQ}
            onSubmitEditing={() => setSubmittedQ(q.trim())}
            returnKeyType="search"
            placeholder={t('search.placeholder')}
            placeholderTextColor={colors.muted}
            style={{ flex: 1, fontFamily: fonts.regular, fontSize: 17, color: colors.inkStrong }}
          />
          {q ? <MaterialCommunityIcons name="close-circle" size={20} color={colors.muted} onPress={() => { setQ(''); setSubmittedQ(''); }} /> : null}
        </View>
        <IconButton icon="bell-plus-outline" onPress={saveAlert} accessibilityLabel={t('search.saveSearch')} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        <Chip icon="tune-variant" label={activeFilterCount ? `${t('search.filters')} · ${activeFilterCount}` : t('search.filters')} selected={activeFilterCount > 0} onPress={() => { setDraft(filters); setSheet('filters'); }} />
        <Chip icon="shape-outline" label={cat?.name ?? t('search.allCategories')} selected={Boolean(cat)} onPress={() => setSheet('category')} onRemove={cat ? () => { setCategory(undefined); setFilters((f) => ({ ...f, attrs: {} })); } : undefined} />
        <Chip
          icon={near ? 'crosshairs-gps' : 'map-marker-outline'}
          label={near ? t('search.radius', { n: near.radiusKm }) : city?.name ?? (country ? `${country.flag ?? ''} ${country.name}` : t('search.location'))}
          selected={Boolean(near || city)}
          onPress={() => setSheet('location')}
          onRemove={near || city ? () => { setNear(null); setCity(null); if (sort === 'nearest') setSort('recent'); } : undefined}
        />
        <Chip icon="sort" label={sortOptions.find((s) => s.value === sort)?.label ?? t('search.sort')} onPress={() => setSheet('sort')} />
      </ScrollView>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {header}
      {results.isLoading ? (
        <View style={{ padding: 16 }}><CardGridSkeleton count={6} /></View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => r.key}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32, rowGap: 20 }}
          ListHeaderComponent={<View style={{ gap: 12 }}><AdBanner placement="SEARCH_TOP" /><AppText variant="smallStrong" color={colors.inkSoft}>{t('common.results', { count: total })}</AppText></View>}
          renderItem={({ item: row }) =>
            row.kind === 'ad' ? (
              <AdBanner placement="FEED_INLINE" startAt={row.slot} />
            ) : (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                {row.items.map((it, k) => <ListingCard key={it.id} item={it} index={(row.first + k) % 20} />)}
                {row.items.length === 1 ? <View style={{ width: '48%' }} /> : null}
              </View>
            )
          }
          onEndReachedThreshold={0.4}
          onEndReached={() => results.hasNextPage && !results.isFetchingNextPage && results.fetchNextPage()}
          refreshing={results.isRefetching && !results.isFetchingNextPage}
          onRefresh={() => results.refetch()}
          ListFooterComponent={results.isFetchingNextPage ? <ActivityIndicator color={colors.primary} style={{ marginTop: 12 }} /> : undefined}
          ListEmptyComponent={
            results.isError ? (
              <EmptyState kind="search" title={t('common.unknownError')} body={errorMessage(results.error, t('common.networkError'))} action={{ label: t('common.retry'), onPress: () => results.refetch() }} />
            ) : (
              <EmptyState kind="search" title={t('search.emptyTitle')} body={t('search.emptyBody')} />
            )
          }
        />
      )}

      <CategoryPicker visible={sheet === 'category'} onClose={() => setSheet(null)} allowAll onSelect={(c) => { setCategory(c?.slug); setFilters((f) => ({ ...f, attrs: {} })); }} />

      <LocationPicker
        visible={sheet === 'location'}
        onClose={() => setSheet(null)}
        countryCode={prefs.countryCode}
        allowAllCities
        onSelect={(c, ci) => {
          prefs.set({ countryCode: c.code });
          setCity(ci ? { id: ci.id, name: ci.name } : null);
          setNear(null);
          setSheet(null);
        }}
      />

      <Sheet visible={sheet === 'sort'} onClose={() => setSheet(null)} title={t('search.sort')}>
        <OptionList options={sortOptions} value={sort} onSelect={(v) => { setSort(v); setSheet(null); }} />
        <Button variant="secondary" icon="crosshairs-gps" label={t('search.nearMe')} onPress={() => { setSheet(null); void locateMe(); }} />
      </Sheet>

      <Sheet
        visible={sheet === 'filters'}
        onClose={() => setSheet(null)}
        title={t('search.filters')}
        footer={
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1 }}><Button variant="secondary" label={t('common.reset')} onPress={() => setDraft({ attrs: {} })} /></View>
            <View style={{ flex: 1.4 }}><Button label={t('search.showResults')} onPress={() => { setFilters(draft); setSheet(null); }} /></View>
          </View>
        }
      >
        <AppText variant="smallStrong">{t('search.type')}</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(cat?.listingTypes ?? (['SALE', 'RENT', 'SERVICE', 'JOB_OFFER', 'JOB_SEEKING', 'WANTED'] as ListingType[])).map((ty) => (
            <Chip key={ty} label={te(`listingType.${ty}`)} selected={draft.type === ty} onPress={() => setDraft((d) => ({ ...d, type: d.type === ty ? undefined : ty }))} />
          ))}
        </View>

        <AppText variant="smallStrong">{t('search.price')} {prefs.currency ?? country?.currencyCode ? `(${prefs.currency ?? country?.currencyCode})` : ''}</AppText>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Input placeholder={t('search.min')} keyboardType="numeric" value={draft.minPrice?.toString() ?? ''} onChangeText={(v) => setDraft((d) => ({ ...d, minPrice: parseAmount(v) }))} /></View>
          <View style={{ flex: 1 }}><Input placeholder={t('search.max')} keyboardType="numeric" value={draft.maxPrice?.toString() ?? ''} onChangeText={(v) => setDraft((d) => ({ ...d, maxPrice: parseAmount(v) }))} /></View>
        </View>

        <AppText variant="smallStrong">{t('search.condition')}</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(['NEW', 'LIKE_NEW', 'GOOD', 'FAIR', 'FOR_PARTS'] as ItemCondition[]).map((c) => {
            const on = draft.condition?.includes(c) ?? false;
            return <Chip key={c} label={te(`condition.${c}`)} selected={on} onPress={() => setDraft((d) => ({ ...d, condition: on ? d.condition?.filter((x) => x !== c) : [...(d.condition ?? []), c] }))} />;
          })}
        </View>

        <AppText variant="smallStrong">{t('search.sellerType')}</AppText>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Chip label={t('search.private')} selected={draft.sellerType === 'PERSONAL'} onPress={() => setDraft((d) => ({ ...d, sellerType: d.sellerType === 'PERSONAL' ? undefined : 'PERSONAL' }))} />
          <Chip label={t('search.pro')} selected={draft.sellerType === 'PROFESSIONAL'} onPress={() => setDraft((d) => ({ ...d, sellerType: d.sellerType === 'PROFESSIONAL' ? undefined : 'PROFESSIONAL' }))} />
        </View>

        {([['deliveryAvailable', 'search.delivery'], ['urgent', 'search.urgent'], ['negotiable', 'search.negotiable']] as const).map(([k, label]) => (
          <View key={k} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <AppText variant="bodyStrong">{t(label)}</AppText>
            <Toggle value={Boolean(draft[k])} onChange={(v) => setDraft((d) => ({ ...d, [k]: v || undefined }))} />
          </View>
        ))}

        {filterableAttrs.length ? (
          <View style={{ gap: 14, marginTop: 6 }}>
            <AppText variant="title">{t('search.moreFilters')}</AppText>
            {filterableAttrs.map((a) => (
              <AttributeField
                key={a.key}
                attr={a}
                filter
                value={draft.attrs[a.key]}
                onChange={(v) =>
                  setDraft((d) => {
                    const attrs = { ...d.attrs };
                    if (v === undefined) delete attrs[a.key];
                    else attrs[a.key] = v;
                    return { ...d, attrs };
                  })
                }
              />
            ))}
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}
