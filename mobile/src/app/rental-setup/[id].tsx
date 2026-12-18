import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Listings } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import { Rentals, type RentalOfferInput } from '@/api/rentals';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { colors, radius, shadow } from '@/theme';
import { parseAmount } from '@/utils/format';
import { fmtDay, money, quoteRental } from '@/utils/rental';
import { AppText, Button, Card, Header, InfoBox, Input, PressableScale, Screen, Sheet, Skeleton, Toggle } from '@/components/ui';
import { RentalCalendar } from '@/components/rental/RentalCalendar';

/** Arrondi « commercial » d'une suggestion de prix (pas de 5 × 10^(chiffres − 2)). */
function nice(n: number): number {
  if (n <= 0) return 0;
  const step = Math.max(1, 5 * 10 ** (Math.floor(Math.log10(n)) - 2));
  return Math.round(n / step) * step;
}

const PREVIEW_DAYS = [1, 3, 7, 14, 30, 45];

/** Tarifs de location d'un véhicule : prix jour / semaine / mois, caution, durées, options, dates bloquées. */
export default function RentalSetup() {
  const { id, first } = useLocalSearchParams<{ id: string; first?: string }>();
  const { t } = useT();
  const qc = useQueryClient();
  const listing = useQuery({ queryKey: ['listing', id], queryFn: () => Listings.detail(id) });
  const manage = useQuery({ queryKey: ['rental-manage', id], queryFn: () => Rentals.manage(id) });
  const pub = useQuery({ queryKey: ['rental', id], queryFn: () => Rentals.offer(id) });

  const [day, setDay] = useState('');
  const [week, setWeek] = useState('');
  const [month, setMonth] = useState('');
  const [deposit, setDeposit] = useState('');
  const [minDays, setMinDays] = useState('1');
  const [maxDays, setMaxDays] = useState('90');
  const [km, setKm] = useState('');
  const [pickup, setPickup] = useState('');
  const [driver, setDriver] = useState(false);
  const [instant, setInstant] = useState(false);
  const [active, setActive] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [blockSheet, setBlockSheet] = useState(false);
  const [bStart, setBStart] = useState<string | null>(null);
  const [bEnd, setBEnd] = useState<string | null>(null);
  const [bNote, setBNote] = useState('');

  const o = manage.data?.offer ?? null;
  useEffect(() => {
    if (!manage.data || loaded) return;
    const off = manage.data.offer;
    if (off) {
      setDay(String(off.pricePerDay));
      setWeek(off.pricePerWeek ? String(off.pricePerWeek) : '');
      setMonth(off.pricePerMonth ? String(off.pricePerMonth) : '');
      setDeposit(off.securityDeposit ? String(off.securityDeposit) : '');
      setMinDays(String(off.minDays));
      setMaxDays(String(off.maxDays));
      setKm(off.mileageLimitKm ? String(off.mileageLimitKm) : '');
      setPickup(off.pickupNote ?? '');
      setDriver(off.withDriver);
      setInstant(off.instantBooking);
      setActive(off.isActive);
    }
    setLoaded(true);
  }, [manage.data, loaded]);

  const currency = o?.currency ?? listing.data?.price?.currency ?? 'GNF';
  const perDay = parseAmount(day);
  const perWeek = parseAmount(week);
  const perMonth = parseAmount(month);
  const suggestWeek = perDay ? nice(perDay * 7 * 0.85) : 0;
  const suggestMonth = perDay ? nice(perDay * 30 * 0.65) : 0;

  const save = useMutation({
    mutationFn: () => {
      const body: RentalOfferInput = {
        pricePerDay: perDay!,
        pricePerWeek: perWeek ?? null,
        pricePerMonth: perMonth ?? null,
        securityDeposit: parseAmount(deposit) ?? null,
        minDays: Math.max(1, Math.floor(Number(minDays) || 1)),
        maxDays: Math.max(1, Math.floor(Number(maxDays) || 90)),
        withDriver: driver,
        mileageLimitKm: km.trim() ? Math.floor(Number(km) || 0) || null : null,
        pickupNote: pickup.trim() || null,
        instantBooking: instant,
        isActive: active,
      };
      return Rentals.save(id, body);
    },
    onSuccess: () => {
      toast.success(t('rental.saved'));
      for (const key of [['rental', id], ['rental-manage', id], ['listing', id], ['my-listings'], ['recent'], ['search']]) void qc.invalidateQueries({ queryKey: key });
      if (first) router.replace(`/listing/${id}`);
      else router.back();
    },
    onError: (e) => toast.error(errorMessage(e, t('common.unknownError'))),
  });

  const addBlock = useMutation({
    mutationFn: () => Rentals.addBlock(id, bStart!, bEnd!, bNote.trim()),
    onSuccess: () => {
      setBlockSheet(false);
      setBStart(null);
      setBEnd(null);
      setBNote('');
      toast.success(t('rental.blockAdded'));
      void qc.invalidateQueries({ queryKey: ['rental-manage', id] });
      void qc.invalidateQueries({ queryKey: ['rental', id] });
    },
    onError: (e) => toast.error(errorMessage(e, t('common.unknownError'))),
  });
  const removeBlock = (blockId: string) =>
    Alert.alert(t('rental.removeBlock'), '', [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('rental.removeBlock'),
        style: 'destructive',
        onPress: async () => {
          try {
            await Rentals.removeBlock(blockId);
            void qc.invalidateQueries({ queryKey: ['rental-manage', id] });
            void qc.invalidateQueries({ queryKey: ['rental', id] });
          } catch (e) {
            toast.error(errorMessage(e, t('common.unknownError')));
          }
        },
      },
    ]);

  const canSave = Boolean(perDay && perDay > 0);
  const busyRanges = (pub.data?.busy ?? []).map((b) => ({ start: b.start, end: b.end }));

  if (manage.isLoading || listing.isLoading) {
    return <Screen header={<Header back title={t('rental.setupTitle')} />}><Skeleton height={300} r={radius.lg} /></Screen>;
  }

  return (
    <Screen
      keyboard
      header={<Header back title={t('rental.setupTitle')} right={first ? <AppText variant="smallStrong" color={colors.primaryDark} onPress={() => router.replace(`/listing/${id}`)}>{t('rental.setupLater')}</AppText> : undefined} />}
      footer={<Button icon="content-save-outline" label={t('common.save')} loading={save.isPending} disabled={!canSave} onPress={() => save.mutate()} />}
    >
      <InfoBox icon="car-key" text={t('rental.setupIntro')} />

      <Card>
        <View style={{ gap: 14 }}>
          <Input label={`${t('rental.pricePerDay')} (${currency})`} required keyboardType="numeric" value={day} onChangeText={setDay} icon="calendar-today" error={day && !canSave ? t('rental.needDay') : null} />
          <View style={{ gap: 6 }}>
            <Input label={`${t('rental.pricePerWeek')} (${currency})`} keyboardType="numeric" value={week} onChangeText={setWeek} icon="calendar-week" />
            {suggestWeek > 0 && !week ? (
              <PressableScale onPress={() => setWeek(String(suggestWeek))} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', paddingLeft: 6 }}>
                <MaterialCommunityIcons name="lightbulb-on-outline" size={16} color={colors.primaryDark} />
                <AppText variant="caption" color={colors.primaryDark}>{t('rental.suggestion', { amount: money(suggestWeek, currency) })} · {t('rental.useSuggestion')}</AppText>
              </PressableScale>
            ) : null}
          </View>
          <View style={{ gap: 6 }}>
            <Input label={`${t('rental.pricePerMonth')} (${currency})`} keyboardType="numeric" value={month} onChangeText={setMonth} icon="calendar-month" />
            {suggestMonth > 0 && !month ? (
              <PressableScale onPress={() => setMonth(String(suggestMonth))} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', paddingLeft: 6 }}>
                <MaterialCommunityIcons name="lightbulb-on-outline" size={16} color={colors.primaryDark} />
                <AppText variant="caption" color={colors.primaryDark}>{t('rental.suggestion', { amount: money(suggestMonth, currency) })} · {t('rental.useSuggestion')}</AppText>
              </PressableScale>
            ) : null}
          </View>
          <Input label={`${t('rental.securityDeposit')} (${currency})`} keyboardType="numeric" value={deposit} onChangeText={setDeposit} icon="shield-lock-outline" />
        </View>
      </Card>

      {canSave ? (
        <Animated.View entering={FadeInDown.springify().damping(18)} style={[{ backgroundColor: colors.white, borderRadius: radius.lg, padding: 14, gap: 8 }, shadow.soft]}>
          <AppText variant="bodyStrong">{t('rental.preview')}</AppText>
          {PREVIEW_DAYS.map((n) => {
            const q = quoteRental(n, perDay!, perWeek, perMonth);
            return (
              <View key={n} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                <AppText variant="small">{t('rental.previewDays', { n })}</AppText>
                <AppText variant="smallStrong" color={colors.primaryDark}>{money(q.total, currency)}</AppText>
              </View>
            );
          })}
        </Animated.View>
      ) : null}

      <Card>
        <View style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Input label={t('rental.minDaysField')} keyboardType="number-pad" value={minDays} onChangeText={setMinDays} /></View>
            <View style={{ flex: 1 }}><Input label={t('rental.maxDaysField')} keyboardType="number-pad" value={maxDays} onChangeText={setMaxDays} /></View>
          </View>
          <Input label={t('rental.mileage')} keyboardType="number-pad" value={km} onChangeText={setKm} icon="road-variant" />
          <Input label={t('rental.pickupField')} value={pickup} onChangeText={setPickup} icon="map-marker-outline" maxLength={300} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <AppText variant="bodyStrong" style={{ flex: 1 }}>{t('rental.withDriverField')}</AppText>
            <Toggle value={driver} onChange={setDriver} />
          </View>
          <View style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <AppText variant="bodyStrong" style={{ flex: 1 }}>{t('rental.instantField')}</AppText>
              <Toggle value={instant} onChange={setInstant} />
            </View>
            <AppText variant="caption">{t('rental.instantHint')}</AppText>
          </View>
          <View style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <AppText variant="bodyStrong" style={{ flex: 1 }}>{t('rental.activeField')}</AppText>
              <Toggle value={active} onChange={setActive} />
            </View>
            <AppText variant="caption">{t('rental.activeHint')}</AppText>
          </View>
        </View>
      </Card>

      <Card>
        <View style={{ gap: 10 }}>
          <AppText variant="title">{t('rental.blocksTitle')}</AppText>
          <AppText variant="small">{t('rental.blocksHint')}</AppText>
          {(manage.data?.blocks ?? []).map((b) => (
            <View key={b.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.dangerSoft, borderRadius: radius.md, padding: 10 }}>
              <MaterialCommunityIcons name="calendar-remove" size={20} color={colors.dangerDark} />
              <View style={{ flex: 1 }}>
                <AppText variant="smallStrong">{fmtDay(b.start)} → {fmtDay(b.end)}</AppText>
                {b.note ? <AppText variant="caption">{b.note}</AppText> : null}
              </View>
              <PressableScale onPress={() => removeBlock(b.id)} accessibilityRole="button" accessibilityLabel={t('rental.removeBlock')}>
                <MaterialCommunityIcons name="close-circle" size={24} color={colors.dangerDark} />
              </PressableScale>
            </View>
          ))}
          <Button variant="soft" icon="calendar-plus" label={t('rental.addBlock')} onPress={() => setBlockSheet(true)} />
        </View>
      </Card>

      <Sheet
        visible={blockSheet}
        onClose={() => setBlockSheet(false)}
        title={t('rental.pickRange')}
        footer={<Button icon="calendar-lock" label={t('rental.addBlock')} loading={addBlock.isPending} disabled={!bStart || !bEnd} onPress={() => addBlock.mutate()} />}
      >
        <RentalCalendar busy={[...busyRanges, ...(manage.data?.blocks ?? []).map((b) => ({ start: b.start, end: b.end }))]} start={bStart} end={bEnd} onChange={(s, e) => { setBStart(s); setBEnd(e); }} />
        <Input compact placeholder={t('rental.blockNote')} value={bNote} onChangeText={setBNote} maxLength={200} />
      </Sheet>
    </Screen>
  );
}
