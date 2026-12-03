import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Billing, Listings, Orders } from '@/api/endpoints';
import type { City, DeliveryMode, PaymentMethod } from '@/api/types';
import { errorMessage } from '@/api/client';
import { usePublicSettings } from '@/hooks/useCatalog';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { colors, radius } from '@/theme';
import { formatMoney } from '@/utils/format';
import { AppText, Button, Card, Chip, EmptyState, Header, IconButton, InfoBox, Input, ListRow, OptionList, Screen, Skeleton, Toggle } from '@/components/ui';
import { track } from '@/analytics/track';
import { LocationPicker } from '@/components/listing/LocationPicker';

export default function Checkout() {
  const { id, offerMessageId, offerAmount } = useLocalSearchParams<{ id: string; offerMessageId?: string; offerAmount?: string }>();
  const { t, te } = useT();
  const qc = useQueryClient();
  const user = useAuth((s) => s.user);
  const settings = usePublicSettings();
  const listing = useQuery({ queryKey: ['listing', id], queryFn: () => Listings.detail(id) });
  const billing = useQuery({ queryKey: ['billing-config'], queryFn: Billing.config, staleTime: 60_000 });
  const l = listing.data;

  const [qty, setQty] = useState(1);
  const [method, setMethod] = useState<PaymentMethod>('CASH_ON_DELIVERY');
  const [mode, setMode] = useState<DeliveryMode>('PICKUP');
  const [city, setCity] = useState<City | null>(null);
  const [neighborhood, setNeighborhood] = useState('');
  const [landmark, setLandmark] = useState('');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [note, setNote] = useState('');
  const [picker, setPicker] = useState(false);
  const [loading, setLoading] = useState(false);
  const [doneId, setDoneId] = useState<string | null>(null);
  const [secured, setSecured] = useState(false);
  const escrowOn = Boolean(billing.data?.escrow.enabled && billing.data.onlinePayment);

  const methods = (settings.data?.['payments.methods'] as PaymentMethod[] | undefined) ?? ['CASH_ON_DELIVERY', 'MOBILE_MONEY'];
  const providers = (settings.data?.['payments.mobileMoneyProviders'] as string[] | undefined) ?? [];
  const deliveryEnabled = settings.data?.['delivery.enabled'] !== false;
  const modes: DeliveryMode[] = ['PICKUP', ...(l?.deliveryAvailable ? (['SELLER_DELIVERY'] as DeliveryMode[]) : []), ...(deliveryEnabled ? (['COURIER'] as DeliveryMode[]) : [])];

  useEffect(() => {
    if (l && !city) setCity({ id: l.location.city.id, name: l.location.city.name, slug: '', latitude: null, longitude: null, regionId: null, region: null });
  }, [l, city]);

  if (doneId) {
    return (
      <Screen header={<Header />}>
        <EmptyState kind="orders" title={t('checkout.successTitle')} body={secured && escrowOn ? t('escrow.successBody') : t('checkout.successBody')} action={{ label: t('orders.title'), onPress: () => router.replace(`/orders/${doneId}`) }} />
      </Screen>
    );
  }
  if (!l) return <Screen header={<Header back title={t('checkout.title')} />}><Skeleton height={260} r={radius.lg} /></Screen>;

  const unit = offerAmount ? Number(offerAmount) : l.price?.amount ?? 0;
  const currency = l.price?.currency ?? 'XOF';
  const needsAddress = mode !== 'PICKUP';

  const submit = async () => {
    if (needsAddress && (!city || !phone.trim())) return toast.error(t('publish.fillRequired'));
    setLoading(true);
    try {
      const order = await Orders.create({
        listingId: l.id,
        quantity: qty,
        paymentMethod: secured && escrowOn ? 'MOBILE_MONEY' : method,
        protected: secured && escrowOn ? true : undefined,
        deliveryMode: mode,
        deliveryCityId: needsAddress ? city?.id : undefined,
        deliveryNeighborhood: needsAddress ? neighborhood || undefined : undefined,
        deliveryLandmark: needsAddress ? landmark || undefined : undefined,
        deliveryPhone: needsAddress ? phone.trim() : undefined,
        buyerNote: note || undefined,
        offerMessageId: offerMessageId || undefined,
      });
      void qc.invalidateQueries({ queryKey: ['orders'] });
      track('order_start', { protected: secured && escrowOn });
      setDoneId(order.id);
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen keyboard header={<Header back title={t('checkout.title')} />} footer={<Button icon="cart-check" label={`${t('checkout.placeOrder')} · ${formatMoney({ amount: unit * qty, currency })}`} loading={loading} onPress={submit} />}>
      <Card>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <View style={{ width: 72, height: 72, borderRadius: 14, overflow: 'hidden', backgroundColor: colors.blob }}>
            {l.images[0] ? <Image source={{ uri: l.images[0].thumbUrl }} style={{ flex: 1 }} /> : null}
          </View>
          <View style={{ flex: 1 }}>
            <AppText variant="title" numberOfLines={2}>{l.title}</AppText>
            <AppText variant="price" color={colors.primaryDark}>{formatMoney({ amount: unit, currency })}</AppText>
            {offerAmount ? <AppText variant="caption" color={colors.successDark}>{t('checkout.offerPrice')}</AppText> : null}
          </View>
        </View>
        {l.quantity > 1 ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 }}>
            <AppText variant="bodyStrong">{t('checkout.quantity')}</AppText>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <IconButton icon="minus" size={38} onPress={() => setQty((q) => Math.max(1, q - 1))} />
              <AppText variant="h2">{qty}</AppText>
              <IconButton icon="plus" size={38} onPress={() => setQty((q) => Math.min(l.quantity, q + 1))} />
            </View>
          </View>
        ) : null}
      </Card>

      <AppText variant="title">{t('checkout.deliveryMode')}</AppText>
      <OptionList options={modes.map((m) => ({ value: m, label: te(`deliveryMode.${m}`) }))} value={mode} onSelect={setMode} />
      {needsAddress ? (
        <View style={{ gap: 12 }}>
          <Card padded={false} style={{ paddingHorizontal: 16 }} animated={false}>
            <ListRow icon="map-marker-outline" title={city?.name ?? t('checkout.city')} subtitle={t('checkout.city')} divider={false} onPress={() => setPicker(true)} />
          </Card>
          <Input label={t('checkout.neighborhood')} value={neighborhood} onChangeText={setNeighborhood} />
          <Input label={t('checkout.landmark')} value={landmark} onChangeText={setLandmark} placeholder={t('publish.landmarkPlaceholder')} />
          <Input label={t('checkout.phone')} required keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
        </View>
      ) : null}

      {escrowOn ? (
        <Card animated={false} style={{ gap: 10, borderWidth: 2, borderColor: secured ? colors.successDark : 'transparent' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: colors.successSoft, alignItems: 'center', justifyContent: 'center' }}>
              <MaterialCommunityIcons name="shield-lock-outline" size={26} color={colors.successDark} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="title">{t('escrow.optionTitle')}</AppText>
              <AppText variant="caption">{t('escrow.optionBody')}</AppText>
            </View>
            <Toggle value={secured} onChange={setSecured} />
          </View>
          {secured ? <InfoBox tone="success" icon="check-decagram" text={t('escrow.howItWorks')} /> : null}
        </Card>
      ) : null}

      <AppText variant="title">{t('checkout.payment')}</AppText>
      {secured && escrowOn ? <InfoBox icon="cellphone-check" text={t('escrow.paidOnline')} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, display: secured && escrowOn ? 'none' : 'flex' }}>
        {methods.map((m) => <Chip key={m} label={te(`payment.${m}`)} selected={method === m} onPress={() => setMethod(m)} icon={m === 'MOBILE_MONEY' ? 'cellphone' : m === 'CASH_ON_DELIVERY' ? 'cash' : 'bank-outline'} />)}
      </View>
      {method === 'MOBILE_MONEY' && providers.length && !(secured && escrowOn) ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {providers.map((p) => (
            <View key={p} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.white, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 8 }}>
              <MaterialCommunityIcons name="cellphone-wireless" size={16} color={colors.primary} />
              <AppText variant="caption" color={colors.ink}>{p}</AppText>
            </View>
          ))}
        </ScrollView>
      ) : null}

      <Input label={t('checkout.note')} multiline value={note} onChangeText={setNote} />

      <LocationPicker
        visible={picker}
        onClose={() => setPicker(false)}
        countryCode={l.location.country.code}
        onSelect={(_c, ci) => {
          setCity(ci);
          setPicker(false);
        }}
      />
    </Screen>
  );
}
