import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Billing, Couriers, Deliveries } from '@/api/endpoints';
import type { City, Country, VehicleType } from '@/api/types';
import { ApiError, errorMessage } from '@/api/client';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { colors, radius } from '@/theme';
import { parseAmount } from '@/utils/format';
import { AppText, Button, Card, Chip, EmptyState, Header, InfoBox, Input, ListRow, Screen, Segmented, Skeleton, Stars, Toggle } from '@/components/ui';
import { LocationPicker } from '@/components/listing/LocationPicker';
import { DeliveryCard } from '@/components/DeliveryCard';

const VEHICLES: VehicleType[] = ['MOTORBIKE', 'TRICYCLE', 'BICYCLE', 'CAR', 'VAN', 'TRUCK', 'ON_FOOT'];

export default function CourierSpace() {
  const { t, te } = useT();
  const qc = useQueryClient();
  const user = useAuth((s) => s.user);
  const me = useQuery({ queryKey: ['courier-me'], queryFn: Couriers.me, retry: false });
  const approved = me.data?.status === 'APPROVED';
  const [tab, setTab] = useState<'available' | 'mine'>('available');
  const billing = useQuery({ queryKey: ['billing-config'], queryFn: Billing.config, staleTime: 60_000 });
  const available = useQuery({ queryKey: ['deliveries', 'available'], queryFn: Deliveries.available, enabled: approved && tab === 'available', refetchInterval: 30_000 });
  const mine = useQuery({ queryKey: ['deliveries', 'courier'], queryFn: () => Deliveries.list('courier'), enabled: approved && tab === 'mine' });

  // formulaire de candidature
  const [vehicle, setVehicle] = useState<VehicleType>('MOTORBIKE');
  const [place, setPlace] = useState<{ country: Country; city: City } | null>(null);
  const [price, setPrice] = useState('');
  const [plate, setPlate] = useState('');
  const [bio, setBio] = useState('');
  const [picker, setPicker] = useState(false);
  const [loading, setLoading] = useState(false);

  const notFound = me.error instanceof ApiError && me.error.status === 404;

  const apply = async () => {
    if (!place) return toast.error(t('publish.fillRequired'));
    setLoading(true);
    try {
      await Couriers.apply({ vehicleType: vehicle, baseCityId: place.city.id, basePrice: parseAmount(price), currencyCode: place.country.currencyCode, vehiclePlate: plate || undefined, bio: bio || undefined });
      void me.refetch();
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setLoading(false);
    }
  };

  const accept = async (id: string) => {
    try {
      await Deliveries.accept(id);
      toast.success(t('common.saved'));
      void qc.invalidateQueries({ queryKey: ['deliveries'] });
      router.push(`/delivery/${id}`);
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    }
  };

  // numéro vérifié exigé seulement quand la vérification WhatsApp est disponible (sinon la candidature serait impossible)
  const phoneOk = Boolean(user?.phoneVerified) || user?.phoneVerificationAvailable === false;

  if (me.isLoading) return <Screen header={<Header back title={t('courier.title')} />}><Skeleton height={300} r={radius.lg} /></Screen>;

  if (notFound) {
    return (
      <Screen keyboard header={<Header back title={t('courier.title')} />} footer={phoneOk ? <Button icon="send" label={t('courier.apply')} loading={loading} onPress={apply} /> : undefined}>
        <EmptyState kind="delivery" title={t('courier.applyTitle')} body={t('courier.applyBody')} />
        {!phoneOk ? (
          <>
            <InfoBox tone="warning" icon="phone-alert-outline" text={t('courier.phoneRequired')} />
            <Button variant="indigo" label={t('profile.verifyPhone')} onPress={() => router.push('/verify-phone')} />
          </>
        ) : (
          <>
            <AppText variant="smallStrong">{t('courier.vehicle')}</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {VEHICLES.map((v) => <Chip key={v} label={te(`vehicle.${v}`)} selected={vehicle === v} onPress={() => setVehicle(v)} />)}
            </View>
            <Card padded={false} style={{ paddingHorizontal: 16 }} animated={false}>
              <ListRow icon="map-marker-outline" title={place?.city.name ?? t('courier.baseCity')} subtitle={place ? `${place.country.flag ?? ''} ${place.country.name}` : undefined} divider={false} onPress={() => setPicker(true)} />
            </Card>
            <Input label={`${t('courier.basePrice')}${place ? ` (${place.country.currencyCode})` : ''}`} keyboardType="numeric" value={price} onChangeText={setPrice} />
            <Input label={t('courier.plate')} value={plate} onChangeText={setPlate} autoCapitalize="characters" />
            <Input label={t('courier.bio')} multiline value={bio} onChangeText={setBio} />
          </>
        )}
        <LocationPicker visible={picker} onClose={() => setPicker(false)} countryCode={user?.countryCode ?? null} onSelect={(country, city) => { if (city) setPlace({ country, city }); setPicker(false); }} />
      </Screen>
    );
  }

  if (!me.data) return <Screen header={<Header back title={t('courier.title')} />}><EmptyState kind="delivery" title={t('common.unknownError')} action={{ label: t('common.retry'), onPress: () => me.refetch() }} /></Screen>;

  if (me.data.status === 'PENDING' || me.data.status === 'REJECTED' || me.data.status === 'SUSPENDED') {
    return (
      <Screen header={<Header back title={t('courier.title')} />} onRefresh={() => me.refetch()} refreshing={me.isRefetching}>
        <EmptyState kind="delivery" title={me.data.status === 'PENDING' ? t('courier.pendingTitle') : t('courier.rejectedTitle')} body={me.data.status === 'PENDING' ? t('courier.pendingBody') : me.data.statusReason ?? ''} />
      </Screen>
    );
  }

  const list = tab === 'available' ? available : mine;
  return (
    <Screen header={<Header back title={t('courier.title')} />} onRefresh={() => { void me.refetch(); void list.refetch(); }} refreshing={list.isRefetching}>
      <Card style={{ backgroundColor: me.data.isAvailable ? colors.successSoft : colors.white }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="h2">{me.data.isAvailable ? t('courier.available') : t('courier.unavailable')}</AppText>
            <AppText variant="small">{te(`vehicle.${me.data.vehicleType}`)} · {me.data.baseCity.name} · {me.data.completedCount} ✓</AppText>
            <Stars value={me.data.rating.average} count={me.data.rating.count} />
          </View>
          <Toggle value={me.data.isAvailable} onChange={async (v) => { await Couriers.availability(v); void me.refetch(); }} />
        </View>
      </Card>
      {(billing.data?.deliveryCommissionPct ?? 0) > 0 ? <InfoBox icon="percent-outline" text={t('plans.courierCommission', { pct: billing.data!.deliveryCommissionPct })} /> : null}
      <Segmented options={[{ value: 'available', label: t('courier.availableJobs') }, { value: 'mine', label: t('courier.myJobs') }]} value={tab} onChange={setTab} />
      {list.isLoading ? <Skeleton height={160} r={radius.lg} /> : null}
      {list.data && !list.data.items.length ? <EmptyState kind="delivery" title={t('courier.emptyJobs')} body={t('courier.emptyJobsBody')} /> : null}
      {(list.data?.items ?? []).map((d, i) => (
        <DeliveryCard
          key={d.id}
          d={d}
          index={i}
          action={tab === 'available' ? <Button small label={t('courier.accept')} icon="check" onPress={() => accept(d.id)} /> : undefined}
        />
      ))}
    </Screen>
  );
}
