import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Billing, Diaspora, Listings, Orders } from '@/api/endpoints';
import type { City, DeliveryMode, OrderKind, PaymentMethod } from '@/api/types';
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
import { CHANNEL_ICON, PayMethodCard } from '@/components/diaspora/PayMethodCard';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { availabilityOf, isOpenOrder, refreshSales, saleLabelKey } from '@/utils/sale';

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
  // ── paiement depuis l'étranger (diaspora) ──
  const payerCountries = useQuery({ queryKey: ['payer-countries'], queryFn: Diaspora.payerCountries, staleTime: 5 * 60_000 });
  const [remote, setRemote] = useState(false);
  const [payer, setPayer] = useState<string | null>(null);
  const [kind, setKind] = useState<OrderKind | null>(null);
  const [periods, setPeriods] = useState(1);
  const [onSiteName, setOnSiteName] = useState('');
  const [onSitePhone, setOnSitePhone] = useState('');
  const [onSiteRelation, setOnSiteRelation] = useState('');
  const escrowOn = Boolean(billing.data?.escrow.enabled && billing.data.onlinePayment);

  const methods = (settings.data?.['payments.methods'] as PaymentMethod[] | undefined) ?? ['CASH_ON_DELIVERY', 'MOBILE_MONEY'];
  const providers = (settings.data?.['payments.mobileMoneyProviders'] as string[] | undefined) ?? [];
  const deliveryEnabled = settings.data?.['delivery.enabled'] !== false;
  const modes: DeliveryMode[] = ['PICKUP', ...(l?.deliveryAvailable ? (['SELLER_DELIVERY'] as DeliveryMode[]) : []), ...(deliveryEnabled ? (['COURIER'] as DeliveryMode[]) : [])];

  const payerList = payerCountries.data ?? [];
  const isRent = l?.type === 'RENT';
  // un habitant d'un pays « payeur » (France, USA…) qui regarde un bien d'ailleurs : on propose le paiement à distance
  useEffect(() => {
    if (!l || payer || !payerList.length) return;
    const mine = payerList.find((c) => c.code === user?.countryCode);
    setPayer((mine ?? payerList[0]).code);
    if (mine && mine.code !== l.location.country.code) setRemote(true);
  }, [l, payer, payerList, user?.countryCode]);

  const effKind: OrderKind = kind ?? (isRent ? 'RENTAL' : 'PURCHASE');
  const kindOptions: OrderKind[] = remote ? (isRent ? ['RENTAL', 'RESERVATION'] : ['PURCHASE', 'RESERVATION']) : [isRent ? 'RENTAL' : 'PURCHASE'];
  const kindValue: OrderKind = kindOptions.includes(effKind) ? effKind : kindOptions[0]!;
  const estimate = useQuery({
    queryKey: ['diaspora-estimate', id, payer, kindValue, periods, qty],
    queryFn: () => Diaspora.estimate({ listingId: id, payer: payer!, kind: kindValue, periods: kindValue === 'RENTAL' ? periods : undefined, quantity: qty }),
    enabled: remote && Boolean(payer) && Boolean(l),
  });

  useEffect(() => {
    if (l && !city) setCity({ id: l.location.city.id, name: l.location.city.name, slug: '', latitude: null, longitude: null, regionId: null, region: null });
  }, [l, city]);

  if (doneId) {
    return (
      <Screen header={<Header />}>
        <EmptyState kind="orders" title={t('checkout.successTitle')} body={remote ? t('diaspora.sentBody') : secured && escrowOn ? t('escrow.successBody') : t('checkout.successBody')} action={{ label: t('orders.title'), onPress: () => router.replace(`/orders/${doneId}`) }} />
      </Screen>
    );
  }
  if (!l) return <Screen header={<Header back title={t('checkout.title')} />}><Skeleton height={260} r={radius.lg} /></Screen>;

  // déjà commandé, vendu ou retiré : pas de second achat
  if (isOpenOrder(l.myOrder?.status)) {
    return (
      <Screen header={<Header back title={t('checkout.title')} />}>
        <EmptyState kind="orders" title={t('sale.follow')} body={t('sale.myOrderOpen', { ref: l.myOrder!.reference })} action={{ label: t('sale.view'), onPress: () => router.replace(`/orders/${l.myOrder!.id}`) }} />
      </Screen>
    );
  }
  if (l.status !== 'ACTIVE') {
    const availability = availabilityOf(l);
    const key = saleLabelKey(availability, l.type);
    return (
      <Screen header={<Header back title={t('checkout.title')} />}>
        <EmptyState kind="search" title={key ? t(key) : t('listing.notFound')} body={t(availability === 'RESERVED' ? 'sale.reservedBanner' : key === 'sale.rented' ? 'sale.rentedBanner' : key ? 'sale.soldBanner' : 'sale.goneBanner')} action={{ label: t('sale.findSimilar'), onPress: () => router.navigate('/search') }} />
      </Screen>
    );
  }
  const unit = offerAmount ? Number(offerAmount) : l.price?.amount ?? 0;
  const currency = l.price?.currency ?? 'XOF';
  const needsAddress = mode !== 'PICKUP' && !remote;
  const localTotal = kindValue === 'RENTAL' ? unit * periods : unit * qty;
  const est = estimate.data;
  const headline = remote && est ? est.base.amount : localTotal;
  const unitLabel = l.priceUnit && l.priceUnit !== 'TOTAL' && l.priceUnit !== 'ON_QUOTE' ? te(`priceUnit.${l.priceUnit}`) : '';

  const submit = async () => {
    if (needsAddress && (!city || !phone.trim())) return toast.error(t('publish.fillRequired'));
    if (remote && (!payer || !onSiteName.trim() || !onSitePhone.trim())) return toast.error(t('publish.fillRequired'));
    if (remote && est && !est.available) return toast.error(t('diaspora.unavailable'));
    setLoading(true);
    try {
      const order = await Orders.create({
        listingId: l.id,
        quantity: kindValue === 'RENTAL' ? 1 : qty,
        kind: kindValue,
        periods: kindValue === 'RENTAL' ? periods : undefined,
        payerCountryCode: remote ? payer ?? undefined : undefined,
        onSiteName: remote ? onSiteName.trim() : undefined,
        onSitePhone: remote ? onSitePhone.trim() : undefined,
        onSiteRelation: remote ? onSiteRelation.trim() || undefined : undefined,
        paymentMethod: remote ? 'CARD' : secured && escrowOn ? 'MOBILE_MONEY' : method,
        protected: remote || (secured && escrowOn) ? true : undefined,
        deliveryMode: remote ? 'PICKUP' : mode,
        deliveryCityId: needsAddress ? city?.id : undefined,
        deliveryNeighborhood: needsAddress ? neighborhood || undefined : undefined,
        deliveryLandmark: needsAddress ? landmark || undefined : undefined,
        deliveryPhone: needsAddress ? phone.trim() : undefined,
        buyerNote: note || undefined,
        offerMessageId: offerMessageId || undefined,
      });
      refreshSales(qc);
      toast.success(t('sale.toastOrdered'));
      track('order_start', { protected: remote || (secured && escrowOn), remote });
      setDoneId(order.id);
    } catch (e) {
      toast.error(t('sale.orderFailed', { reason: errorMessage(e, t('common.unknownError')) }));
      // vendu entre-temps ou déjà commandé : l'écran se met à jour
      void qc.invalidateQueries({ queryKey: ['listing', id] });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen keyboard header={<Header back title={t(isRent ? 'diaspora.checkoutRent' : 'checkout.title')} />} footer={<Button icon="cart-check" label={`${t(remote ? 'diaspora.sendRequest' : 'checkout.placeOrder')} · ${formatMoney({ amount: headline, currency })}`} loading={loading} onPress={submit} />}>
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
        {l.quantity > 1 && kindValue !== 'RENTAL' ? (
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

      {payerList.length ? (
        <Card animated={false} style={{ gap: 12, borderWidth: 2, borderColor: remote ? colors.primary : 'transparent' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <MaterialCommunityIcons name="airplane" size={26} color={colors.primaryDark} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="title">{t('diaspora.toggleTitle')}</AppText>
              <AppText variant="caption">{t('diaspora.toggleBody')}</AppText>
            </View>
            <Toggle value={remote} onChange={(v) => { setRemote(v); if (v) setMode('PICKUP'); }} />
          </View>
          {remote ? (
            <Animated.View entering={FadeInDown.springify().damping(18)} style={{ gap: 12 }}>
              <AppText variant="smallStrong" color={colors.inkSoft}>{t('diaspora.payerCountry')}</AppText>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {payerList.map((c) => <Chip key={c.code} label={`${c.flag ?? ''} ${c.name}`.trim()} selected={payer === c.code} onPress={() => setPayer(c.code)} />)}
              </ScrollView>
              {kindOptions.length > 1 ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {kindOptions.map((k) => <Chip key={k} label={t(`diaspora.kind.${k}` as 'diaspora.kind.RENTAL')} selected={kindValue === k} onPress={() => setKind(k)} icon={k === 'RESERVATION' ? 'calendar-lock-outline' : k === 'RENTAL' ? 'home-clock-outline' : 'cart-outline'} />)}
                </View>
              ) : null}
              <AppText variant="caption">
                {kindValue === 'RESERVATION' ? t('diaspora.reservationHint', { pct: est?.reservationPct ?? '' }) : t(`diaspora.kindHint.${kindValue}` as 'diaspora.kindHint.RENTAL')}
              </AppText>
            </Animated.View>
          ) : null}
        </Card>
      ) : null}

      {kindValue === 'RENTAL' ? (
        <Card animated={false} style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <AppText variant="bodyStrong">{t('diaspora.periods')}</AppText>
              <AppText variant="caption">{t('diaspora.periodsLine', { n: periods, price: `${formatMoney({ amount: unit, currency })}${unitLabel}` })}</AppText>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <IconButton icon="minus" size={38} onPress={() => setPeriods((n) => Math.max(1, n - 1))} />
              <AppText variant="h2">{periods}</AppText>
              <IconButton icon="plus" size={38} onPress={() => setPeriods((n) => Math.min(60, n + 1))} />
            </View>
          </View>
        </Card>
      ) : null}

      {remote ? (
        <Card animated={false} style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <MaterialCommunityIcons name="account-check-outline" size={26} color={colors.primaryDark} />
            <AppText variant="title" style={{ flex: 1 }}>{t('diaspora.onSiteTitle')}</AppText>
          </View>
          <AppText variant="small" color={colors.inkSoft}>{t('diaspora.onSiteBody')}</AppText>
          <Input label={t('diaspora.onSiteName')} required value={onSiteName} onChangeText={setOnSiteName} icon="account-outline" />
          <Input label={t('diaspora.onSitePhone')} required keyboardType="phone-pad" value={onSitePhone} onChangeText={setOnSitePhone} icon="phone-outline" />
          <Input label={t('diaspora.onSiteRelation')} value={onSiteRelation} onChangeText={setOnSiteRelation} icon="account-heart-outline" />
        </Card>
      ) : null}

      {remote ? (
        <View style={{ gap: 10 }}>
          <AppText variant="title">{t('diaspora.estimateTitle')}</AppText>
          {estimate.isLoading ? <Skeleton height={84} r={radius.lg} /> : null}
          {est && !est.available ? <InfoBox tone="warning" icon="alert-outline" text={t('diaspora.unavailable')} /> : null}
          {est?.available ? est.options.map((o, i) => (
            <PayMethodCard
              key={o.channel}
              delay={i * 70}
              icon={CHANNEL_ICON[o.channel]}
              title={t(`diaspora.channel.${o.channel}` as 'diaspora.channel.CARD')}
              subtitle={t(`diaspora.channelHint.${o.channel}` as 'diaspora.channelHint.CARD')}
              amount={o.available ? formatMoney({ amount: o.total, currency: o.currency }) : undefined}
              note={o.available && o.fee > 0 ? `${t('diaspora.fee')} ${formatMoney({ amount: o.fee, currency: o.currency })}` : undefined}
              disabled={!o.available}
              badge={!o.available ? t('diaspora.soon') : undefined}
            />
          )) : null}
          {est?.available ? <AppText variant="caption">{t('diaspora.estimateNote')}</AppText> : null}
          <InfoBox tone="success" icon="shield-lock-outline" text={t('diaspora.protectedNote')} />
        </View>
      ) : (
        <>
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

      {escrowOn && !remote ? (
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

        </>
      )}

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
