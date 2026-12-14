import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pros } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import type { ProAvailability, ProListParams, ProCard, TradeGroup } from '@/api/types';
import { useCountries } from '@/hooks/useCatalog';
import { useProLimits } from '@/hooks/usePros';
import { useT } from '@/i18n';
import { usePrefs } from '@/store/prefs';
import { useLockedCountry } from '@/hooks/useCountryLock';
import { useProSelection } from '@/store/proSelection';
import { toast } from '@/store/toast';
import { colors, radius, shadow } from '@/theme';
import { tradeIcon } from '@/utils/pros';
import { AppText, Button, Chip, EmptyState, Header, IconButton, Input, OptionList, PressableScale, Screen, Sheet, Skeleton, Toggle } from '@/components/ui';
import { LocationPicker } from '@/components/listing/LocationPicker';
import { ProCardView } from '@/components/pros/ProCardView';

type Sort = NonNullable<ProListParams['sort']>;
const SORTS: Sort[] = ['relevance', 'rating', 'experience', 'responsive', 'recent', 'price'];
const AVAILS: (ProAvailability | 'ANY')[] = ['ANY', 'AVAILABLE_NOW', 'THIS_WEEK'];
const RATINGS = [0, 3, 4, 4.5];

/** Annuaire des artisans : métiers en puces, filtres, cartes animées, sélection multiple pour une demande groupée. */
export default function ProsDirectory() {
  const { t } = useT();
  const qc = useQueryClient();
  const p = useLocalSearchParams<{ addTo?: string; trade?: string }>();
  const addTo = p.addTo;
  const prefCountry = usePrefs((s) => s.countryCode);
  const countries = useCountries();
  const { maxBatch } = useProLimits();

  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [groupId, setGroupId] = useState<string | null>(null);
  const [tradeId, setTradeId] = useState<string | null>(p.trade ?? null);
  const [country, setCountry] = useState<string | null>(prefCountry);
  const [city, setCity] = useState<{ id: string; name: string } | null>(null);
  const [availability, setAvailability] = useState<ProAvailability | 'ANY'>('ANY');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [emergency, setEmergency] = useState(false);
  const [minRating, setMinRating] = useState(0);
  const [sort, setSort] = useState<Sort>('relevance');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [locOpen, setLocOpen] = useState(false);
  const [adding, setAdding] = useState(false);

  const sel = useProSelection();
  const lockedCountry = useLockedCountry();
  const countryCode = lockedCountry ?? country ?? countries.data?.[0]?.code ?? undefined;

  const trades = useQuery({ queryKey: ['pro-trades', countryCode, city?.id], queryFn: () => Pros.trades(countryCode, city?.id), staleTime: 5 * 60_000 });
  const groups = trades.data ?? [];
  const activeGroup: TradeGroup | undefined = groups.find((g) => g.id === groupId) ?? groups.find((g) => g.trades.some((x) => x.id === tradeId));

  const params: ProListParams = useMemo(
    () => ({
      tradeId: tradeId ?? groupId ?? undefined,
      countryCode,
      cityId: city?.id,
      q: search || undefined,
      availability: availability === 'ANY' ? undefined : availability,
      verifiedOnly: verifiedOnly || undefined,
      emergency: emergency || undefined,
      minRating: minRating || undefined,
      sort,
      limit: 12,
    }),
    [tradeId, groupId, countryCode, city?.id, search, availability, verifiedOnly, emergency, minRating, sort],
  );
  const list = useInfiniteQuery({
    queryKey: ['pros', params],
    queryFn: ({ pageParam }) => Pros.list({ ...params, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.page < last.meta.totalPages ? last.meta.page + 1 : undefined),
  });
  const items: ProCard[] = list.data?.pages.flatMap((pg) => pg.items) ?? [];
  const total = list.data?.pages[0]?.meta.total ?? 0;
  const activeFilters = (availability !== 'ANY' ? 1 : 0) + (verifiedOnly ? 1 : 0) + (emergency ? 1 : 0) + (minRating ? 1 : 0) + (sort !== 'relevance' ? 1 : 0);

  const toggle = (card: ProCard) => {
    const r = sel.toggle(card, maxBatch);
    if (r === 'full') toast.info(t('pros.maxSelect', { n: maxBatch }));
  };

  const goRequest = () => router.push('/pros/request');
  const addToRequest = async () => {
    if (!addTo) return;
    setAdding(true);
    try {
      await Pros.addTargets(addTo, sel.ids);
      sel.clear();
      void qc.invalidateQueries({ queryKey: ['pro-request', addTo] });
      void qc.invalidateQueries({ queryKey: ['pro-requests'] });
      toast.success(t('pros.request.sent'));
      router.back();
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setAdding(false);
    }
  };

  const resetFilters = () => { setAvailability('ANY'); setVerifiedOnly(false); setEmergency(false); setMinRating(0); setSort('relevance'); };

  return (
    <Screen
      header={<Header back title={t('pros.title')} right={<IconButton icon="tune-variant" bg="transparent" badge={activeFilters || undefined} accessibilityLabel={t('pros.filters')} onPress={() => setFiltersOpen(true)} />} />}
      onRefresh={() => { void list.refetch(); void trades.refetch(); }}
      refreshing={list.isRefetching}
      footer={
        sel.ids.length ? (
          <Animated.View entering={FadeInDown.springify()} style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <AppText variant="smallStrong">{t('pros.selectedCount', { n: sel.ids.length })}</AppText>
              <AppText variant="smallStrong" color={colors.primaryDark} onPress={sel.clear} suppressHighlighting>{t('common.reset')}</AppText>
            </View>
            {addTo ? (
              <Button icon="account-multiple-plus-outline" label={t('pros.request.send', { n: sel.ids.length })} loading={adding} onPress={addToRequest} />
            ) : (
              <Button icon="send-outline" label={t('pros.requestSelected', { n: sel.ids.length })} onPress={goRequest} />
            )}
          </Animated.View>
        ) : undefined
      }
    >
      <Input icon="magnify" placeholder={t('pros.searchPlaceholder')} value={q} onChangeText={setQ} onSubmitEditing={() => setSearch(q.trim())} returnKeyType="search"
        suffix={search ? <MaterialCommunityIcons name="close-circle" size={20} color={colors.muted} onPress={() => { setQ(''); setSearch(''); }} /> : undefined} />

      {addTo ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: 12 }}>
          <MaterialCommunityIcons name="account-multiple-plus-outline" size={20} color={colors.primaryDark} />
          <AppText variant="smallStrong" color={colors.primaryDark} style={{ flex: 1 }}>{t('pros.addingTo')}</AppText>
        </View>
      ) : null}

      {/* groupes de métiers */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 8 }} style={{ marginHorizontal: -16 }} contentInset={{ left: 16 }}>
        <View style={{ width: 8 }} />
        <Chip label={t('pros.allTrades')} icon="view-grid-outline" selected={!groupId && !tradeId} onPress={() => { setGroupId(null); setTradeId(null); }} />
        {trades.isLoading ? [0, 1, 2].map((i) => <Skeleton key={i} width={110} height={40} r={radius.pill} />) : null}
        {groups.map((g) => (
          <Chip key={g.id} label={g.name} icon={tradeIcon(g.icon)} selected={activeGroup?.id === g.id} onPress={() => { setGroupId(g.id); setTradeId(null); }} />
        ))}
      </ScrollView>

      {/* métiers du groupe choisi */}
      {activeGroup ? (
        <Animated.View entering={FadeInDown.springify()} key={activeGroup.id}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }} style={{ marginHorizontal: -16 }}>
            {activeGroup.trades.map((tr) => (
              <PressableScale key={tr.id} onPress={() => setTradeId(tradeId === tr.id ? null : tr.id)} haptic accessibilityRole="button" accessibilityState={{ selected: tradeId === tr.id }}
                style={{ alignItems: 'center', gap: 6, width: 86, paddingVertical: 10, borderRadius: radius.md, backgroundColor: tradeId === tr.id ? colors.primarySoft : colors.white, borderWidth: 1.5, borderColor: tradeId === tr.id ? colors.primary : colors.border }}>
                <MaterialCommunityIcons name={tradeIcon(tr.icon)} size={26} color={tradeId === tr.id ? colors.primaryDark : colors.inkSoft} />
                <AppText variant="tiny" center numberOfLines={2} color={tradeId === tr.id ? colors.primaryDark : colors.ink} style={{ paddingHorizontal: 4 }}>{tr.name}</AppText>
                {tr.count ? <AppText variant="tiny" color={colors.muted}>{tr.count}</AppText> : null}
              </PressableScale>
            ))}
          </ScrollView>
        </Animated.View>
      ) : null}

      {/* lieu + raccourcis */}
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <Chip icon="map-marker-outline" label={city?.name ?? (countries.data?.find((c) => c.code === countryCode)?.name ?? t('pros.anyCity'))} onPress={() => setLocOpen(true)} />
        <Chip icon="flash-outline" label={t('pros.avail.AVAILABLE_NOW')} selected={availability === 'AVAILABLE_NOW'} onPress={() => setAvailability(availability === 'AVAILABLE_NOW' ? 'ANY' : 'AVAILABLE_NOW')} />
        <Chip icon="check-decagram-outline" label={t('pros.verified')} selected={verifiedOnly} onPress={() => setVerifiedOnly(!verifiedOnly)} />
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <MaterialCommunityIcons name="gesture-tap" size={16} color={colors.muted} />
        <AppText variant="caption" style={{ flex: 1 }}>{sel.ids.length ? t('pros.selectedCount', { n: sel.ids.length }) : t('pros.selectHint')}</AppText>
        {list.data ? <AppText variant="caption">{t('common.results', { count: total })}</AppText> : null}
      </View>

      {list.isLoading ? [0, 1, 2].map((i) => <Skeleton key={i} height={230} r={radius.lg} />) : null}
      {list.isError ? <EmptyState kind="search" title={t('common.unknownError')} action={{ label: t('common.retry'), onPress: () => void list.refetch() }} /> : null}
      {list.data && !items.length ? (
        <EmptyState kind="talents" title={t('pros.emptyTitle')} body={t('pros.emptyBody')} action={{ label: t('pros.beFirst'), onPress: () => router.push('/pros/me') }} />
      ) : null}

      {items.map((pro, i) => (
        <ProCardView key={pro.id} pro={pro} index={i} selectable selected={sel.ids.includes(pro.id)} onToggle={() => toggle(pro)} onPress={() => router.push(`/pros/${pro.id}`)} />
      ))}

      {list.hasNextPage ? <Button variant="secondary" label={t('common.seeAll')} loading={list.isFetchingNextPage} onPress={() => void list.fetchNextPage()} /> : null}
      {items.length ? (
        <PressableScale onPress={() => router.push('/pros/me')} accessibilityRole="button" style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.white, borderRadius: radius.lg, padding: 16 }, shadow.card]}>
          <MaterialCommunityIcons name="account-hard-hat-outline" size={28} color={colors.primary} />
          <AppText variant="smallStrong" style={{ flex: 1 }}>{t('pros.beFirst')}</AppText>
          <MaterialCommunityIcons name="chevron-right" size={22} color={colors.mutedSoft} />
        </PressableScale>
      ) : null}

      <LocationPicker
        visible={locOpen}
        onClose={() => setLocOpen(false)}
        countryCode={countryCode ?? null}
        allowAllCities
        onSelect={(c, ci) => { setCountry(c.code); setCity(ci ? { id: ci.id, name: ci.name } : null); setLocOpen(false); }}
      />

      <Sheet visible={filtersOpen} onClose={() => setFiltersOpen(false)} title={t('pros.filters')}
        footer={<View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Button variant="secondary" label={t('pros.resetFilters')} onPress={resetFilters} /></View>
          <View style={{ flex: 1.4 }}><Button label={t('pros.applyFilters')} onPress={() => setFiltersOpen(false)} /></View>
        </View>}>
        <AppText variant="smallStrong">{t('pros.availability')}</AppText>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {AVAILS.map((a) => <Chip key={a} label={a === 'ANY' ? t('pros.anyAvailability') : t(`pros.avail.${a}`)} selected={availability === a} onPress={() => setAvailability(a)} />)}
        </View>
        <AppText variant="smallStrong">{t('pros.minRating')}</AppText>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {RATINGS.map((r) => <Chip key={r} icon={r ? 'star' : undefined} label={r ? `${r}+` : t('pros.anyRating')} selected={minRating === r} onPress={() => setMinRating(r)} />)}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <AppText variant="bodyStrong">{t('pros.verifiedOnly')}</AppText>
          <Toggle value={verifiedOnly} onChange={setVerifiedOnly} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <AppText variant="bodyStrong">{t('pros.emergencyOnly')}</AppText>
          <Toggle value={emergency} onChange={setEmergency} />
        </View>
        <AppText variant="smallStrong">{t('pros.sort')}</AppText>
        <OptionList value={sort} onSelect={setSort} options={SORTS.map((s) => ({ value: s, label: t(`pros.sorts.${s}`) }))} />
      </Sheet>
    </Screen>
  );
}
