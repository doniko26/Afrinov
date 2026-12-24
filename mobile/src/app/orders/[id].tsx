import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Couriers, Deliveries, Orders, PayoutAccounts } from '@/api/endpoints';
import type { OrderStatus } from '@/api/types';
import { errorMessage } from '@/api/client';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { track } from '@/analytics/track';
import { startPayment } from '@/utils/payment';
import { colors, radius } from '@/theme';
import { formatDate, formatMoney, parseAmount } from '@/utils/format';
import { refreshSales } from '@/utils/sale';
import { AppText, Avatar, Button, Card, Header, IconButton, InfoBox, Input, ListRow, Pill, PressableScale, Screen, Sheet, Skeleton, Stars } from '@/components/ui';
import { ORDER_TONE } from '@/components/OrderRow';
import { GoDeliveryOffer } from '@/components/GoDeliveryOffer';
import { GoParcelCard } from '@/components/GoParcelCard';
import { DiasporaPay } from '@/components/diaspora/DiasporaPay';
import { DepositCard } from '@/components/DepositCard';
import { InspectionCard } from '@/components/InspectionCard';
import { BuyerHandoverCard, OnSiteCard, SellerHandoverCard } from '@/components/diaspora/HandoverCards';
import { ResponseCountdown } from '@/components/handover/ResponseCountdown';

const FLOW: OrderStatus[] = ['PENDING', 'ACCEPTED', 'IN_DELIVERY', 'DELIVERED', 'COMPLETED'];
/** Retrait chez le vendeur : pas d'étape « en livraison ». */
const PICKUP_FLOW: OrderStatus[] = ['PENDING', 'ACCEPTED', 'DELIVERED', 'COMPLETED'];

export default function OrderDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, te, lang } = useT();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['orders', 'one', id], queryFn: () => Orders.one(id) });
  const [sheet, setSheet] = useState<'accept' | 'reason' | 'courier' | 'pay' | 'remotePay' | null>(null);
  const [deposit, setDeposit] = useState('');
  const [payoutId, setPayoutId] = useState<string | undefined>();
  const [reasonAction, setReasonAction] = useState<'reject' | 'cancel' | 'dispute'>('reject');
  const [fee, setFee] = useState('');
  const [reason, setReason] = useState('');
  const [payRef, setPayRef] = useState('');
  const [courierId, setCourierId] = useState<string | undefined>();
  const o = q.data;
  const remote = o?.remote ?? null;
  const payoutAccounts = useQuery({ queryKey: ['payout-accounts'], queryFn: PayoutAccounts.list, enabled: Boolean(remote && o?.role === 'SELLER' && o.status === 'PENDING') });
  const couriers = useQuery({ queryKey: ['couriers', o?.delivery.city?.id], queryFn: () => Couriers.list(o?.delivery.city?.id), enabled: sheet === 'courier' });

  // notifications de cette commande lues côté serveur à l'ouverture : la pastille suit
  const loadedId = o?.id;
  useEffect(() => {
    if (!loadedId) return;
    void qc.invalidateQueries({ queryKey: ['unread'] });
    void qc.invalidateQueries({ queryKey: ['notifications'] });
  }, [loadedId, qc]);

  const busy = useRef(false);
  const run = async (fn: () => Promise<unknown>, done?: string) => {
    if (busy.current) return; // double appui
    busy.current = true;
    try {
      await fn();
      setSheet(null);
      setReason('');
      refreshSales(qc);
      toast.success(done ?? t('common.saved'));
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
      void q.refetch(); // la commande a peut-être changé entre-temps
    } finally {
      busy.current = false;
    }
  };

  const ask = (title: string, body: string, onYes: () => void) =>
    Alert.alert(title, body, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.confirm'), onPress: onYes },
    ]);

  if (!o) return <Screen header={<Header back title={t('orders.title')} />}><Skeleton height={300} r={radius.lg} /></Screen>;

  const seller = o.role === 'SELLER';
  const buyer = o.role === 'BUYER';
  const other = seller ? o.buyer : o.seller;
  const [fg, bg] = ORDER_TONE[o.status];
  const pickup = o.delivery.mode === 'PICKUP';
  const flow = pickup ? PICKUP_FLOW : FLOW;
  const step = flow.indexOf(o.status);
  const deliveryActive = o.delivery.request && !['CANCELLED', 'FAILED'].includes(o.delivery.request.status);
  const esc = o.escrow;
  const fundsHeld = !esc || esc.status === 'HELD' || esc.status === 'RELEASED' || esc.status === 'PAID_OUT';
  const payProtected = async () => {
    try {
      const r = await Orders.pay(o.id);
      track('payment_start', { purpose: 'ORDER' });
      startPayment(r.payment);
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    }
  };

  // « et maintenant ? » : une seule phrase selon le rôle et l'étape
  const codeReady = Boolean(o.handover?.ready);
  const hintKey = o.expired ? 'EXPIRED' : o.status === 'ACCEPTED' && esc && !fundsHeld ? 'PAY' : o.status === 'ACCEPTED' && pickup ? 'ACCEPTED_PICKUP' : o.status;
  const role = seller ? 'seller' : 'buyer';

  const contact = async () => {
    try {
      // ouvre la discussion sans renvoyer un message à chaque appui, même si l'article est vendu
      const res = await Orders.conversation(o.id);
      router.push(`/chat/${res.conversationId}`);
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    }
  };

  return (
    <Screen header={<Header back title={t('orders.orderNumber', { ref: o.reference })} />} onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <Card>
        <PressableScale onPress={() => router.push(`/listing/${o.listing.id}`)} scaleTo={0.98} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <View style={{ width: 70, height: 70, borderRadius: 14, overflow: 'hidden', backgroundColor: colors.blob }}>
            {o.listing.thumbUrl ? <Image source={{ uri: o.listing.thumbUrl }} style={{ flex: 1 }} /> : null}
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <AppText variant="title" numberOfLines={2}>{o.listing.title}</AppText>
            <Pill label={te(`orderStatus.${o.status}`)} color={fg} bg={bg} />
          </View>
        </PressableScale>

        {step >= 0 ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 18 }}>
            {flow.map((s, i) => (
              <View key={s} style={{ flex: 1, alignItems: 'center' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', width: '100%' }}>
                  <View style={{ flex: 1, height: 3, backgroundColor: i === 0 ? 'transparent' : i <= step ? colors.success : colors.segment }} />
                  <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: i <= step ? colors.success : colors.segment, alignItems: 'center', justifyContent: 'center' }}>
                    {i <= step ? <MaterialCommunityIcons name="check" size={14} color={colors.white} /> : null}
                  </View>
                  <View style={{ flex: 1, height: 3, backgroundColor: i === flow.length - 1 ? 'transparent' : i < step ? colors.success : colors.segment }} />
                </View>
                <AppText variant="tiny" center style={{ marginTop: 4, fontSize: 10 }} numberOfLines={2}>{pickup && s === 'DELIVERED' ? t('sale.handedOver') : te(`orderStatus.${s}`)}</AppText>
              </View>
            ))}
          </View>
        ) : null}
      </Card>

      {o.status === 'PENDING' && o.respondBefore && o.role !== 'STAFF' ? (
        <ResponseCountdown order={o} text={te(`sale.next.${role}.PENDING`)} />
      ) : (!remote || o.expired) && o.role !== 'STAFF' ? (
        <InfoBox
          tone={['COMPLETED', 'ACCEPTED', 'DELIVERED'].includes(o.status) ? 'success' : ['REJECTED', 'CANCELLED', 'DISPUTED'].includes(o.status) ? 'warning' : undefined}
          icon={o.status === 'COMPLETED' ? 'party-popper' : 'information-outline'}
          text={te(`sale.next.${role}.${hintKey}`)}
        />
      ) : null}

      <Card delay={40}>
        {o.kind === 'RESERVATION' ? (
          <Row label={t('diaspora.reservationLine')} value={formatMoney({ amount: (o.total ?? 0) - (o.deliveryFee ?? 0), currency: o.currency })} />
        ) : (
          <Row label={t('orders.unitPrice')} value={`${formatMoney({ amount: o.unitPrice ?? 0, currency: o.currency })} × ${o.kind === 'RENTAL' ? o.periods : o.quantity}`} />
        )}
        {o.kind === 'RENTAL' && (o.securityDeposit ?? 0) > 0 ? <Row label={t('diaspora.depositLine')} value={formatMoney({ amount: o.securityDeposit ?? 0, currency: o.currency })} /> : null}
        <Row label={t('orders.deliveryFee')} value={formatMoney({ amount: o.deliveryFee ?? 0, currency: o.currency })} />
        <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 8 }} />
        <Row label={t('orders.total')} value={formatMoney({ amount: o.total ?? 0, currency: o.currency })} strong />
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <Pill label={te(`payment.${o.payment.method}`)} icon="cash" />
          {o.kind !== 'PURCHASE' ? <Pill label={t(`diaspora.kind.${o.kind}` as 'diaspora.kind.RENTAL')} icon={o.kind === 'RENTAL' ? 'home-clock-outline' : 'calendar-lock-outline'} /> : null}
          {remote ? <Pill label={t('diaspora.remoteFrom', { country: remote.payerCountry ?? '' })} icon="airplane" color={colors.primaryDark} bg={colors.primarySoft} /> : null}
          <Pill label={te(`paymentStatus.${o.payment.status}`)} color={o.payment.status === 'PAID' ? colors.successDark : colors.inkStrong} bg={o.payment.status === 'PAID' ? colors.successSoft : colors.segment} />
        </View>
        {o.payment.reference ? <AppText variant="caption" style={{ marginTop: 6 }}>{t('orders.paymentReference')} : {o.payment.reference}</AppText> : null}
      </Card>

      {esc ? (
        <Card delay={60} style={{ gap: 10, backgroundColor: esc.status === 'REFUNDED' ? colors.warningSoft : colors.successSoft }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <MaterialCommunityIcons name={esc.status === 'REFUNDED' ? 'cash-refund' : esc.status ? 'shield-check' : 'shield-lock-outline'} size={30} color={esc.status === 'REFUNDED' ? colors.warning : colors.successDark} />
            <View style={{ flex: 1 }}>
              <AppText variant="title">{t('escrow.badge')}</AppText>
              <AppText variant="small">{esc.status ? t(`escrow.state.${esc.status}` as 'escrow.state.HELD') : t('escrow.state.NONE')}</AppText>
            </View>
          </View>
          {seller && esc.sellerReceives !== null ? (
            <View style={{ backgroundColor: colors.white, borderRadius: radius.md, padding: 12 }}>
              <Row label={t('escrow.youReceive')} value={formatMoney({ amount: esc.sellerReceives, currency: o.currency })} strong />
              {esc.platformFee ? <Row label={t('escrow.fee')} value={`- ${formatMoney({ amount: esc.platformFee, currency: o.currency })}`} /> : null}
            </View>
          ) : null}
          {buyer && esc.status === 'HELD' ? <AppText variant="caption">{t('escrow.buyerHint')}</AppText> : null}
          {buyer && esc.canPay ? <Button icon="shield-lock-outline" label={`${t('escrow.payNow')} · ${formatMoney({ amount: o.total ?? 0, currency: o.currency })}`} onPress={remote ? () => setSheet('remotePay') : payProtected} /> : null}
          {seller && o.status === 'ACCEPTED' && !fundsHeld ? <AppText variant="caption">{t('escrow.sellerWaiting')}</AppText> : null}
        </Card>
      ) : null}

      <DepositCard order={o} />
      <InspectionCard order={o} />

      {buyer ? <BuyerHandoverCard order={o} /> : null}
      {seller ? <SellerHandoverCard order={o} /> : null}
      {remote ? <OnSiteCard order={o} /> : null}

      <Card delay={80}>
        <AppText variant="title">{te(`deliveryMode.${o.delivery.mode}`)}</AppText>
        <AppText variant="body" style={{ marginTop: 4 }}>
          {o.delivery.mode === 'PICKUP' ? t('orders.pickup') : t('orders.deliveryTo', { place: [o.delivery.city?.name, o.delivery.neighborhood, o.delivery.landmark].filter(Boolean).join(' · ') })}
        </AppText>
        {o.delivery.phone ? <AppText variant="smallStrong" color={colors.primaryDark} onPress={() => Linking.openURL(`tel:${o.delivery.phone}`)}>☎ {o.delivery.phone}</AppText> : null}
        {o.delivery.request ? (
          <View style={{ marginTop: 10 }}>
            <Button variant="soft" icon="map-marker-path" label={`${t('orders.followDelivery')} · ${te(`deliveryStatus.${o.delivery.request.status}`)}`} onPress={() => router.push(`/delivery/${o.delivery.request!.id}`)} />
          </View>
        ) : null}
      </Card>

      <GoDeliveryOffer orderId={o.id} isBuyer={buyer} />
      <GoParcelCard orderId={o.id} isSeller={seller} eligible={['ACCEPTED', 'IN_DELIVERY'].includes(o.status)} />

      <Card delay={120}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Avatar name={other.displayName} url={other.avatarUrl} size={48} />
          <View style={{ flex: 1 }}>
            <AppText variant="caption">{seller ? t('reviewContext.BUYER') : t('reviewContext.SELLER')}</AppText>
            <AppText variant="title">{other.displayName}</AppText>
            <Stars value={other.ratingAvg} count={other.ratingCount} />
          </View>
          <IconButton icon="message-text-outline" size={46} color={colors.successDark} bg={colors.successSoft} accessibilityLabel={t('orders.contact')} onPress={contact} />
        </View>
        {o.notes.buyer ? <AppText variant="small" style={{ marginTop: 10 }}>💬 {o.notes.buyer}</AppText> : null}
        {o.notes.seller ? <AppText variant="small" style={{ marginTop: 4 }}>🏪 {o.notes.seller}</AppText> : null}
        {o.cancelReason ? <AppText variant="small" color={colors.dangerDark} style={{ marginTop: 4 }}>{t('orders.reason')} : {o.cancelReason}</AppText> : null}
        <AppText variant="caption" style={{ marginTop: 8 }}>{formatDate(lang, o.dates.createdAt, true)}</AppText>
      </Card>

      {/* Actions selon rôle et statut */}
      <View style={{ gap: 12 }}>
        {o.refundOwed && o.role !== 'STAFF' ? <InfoBox tone="warning" icon="cash-refund" text={t(seller ? 'sale.refundSeller' : 'sale.refundBuyer')} /> : null}
        {o.refundOwed && seller ? (
          <Button icon="cash-refund" label={t('sale.refunded')} onPress={() => ask(t('sale.refunded'), t('sale.refundedBody'), () => void run(() => Orders.payment(o.id, 'REFUNDED'), t('sale.toastRefunded')))} />
        ) : null}
        {seller && o.status === 'DISPUTED' ? (
          <Button variant="secondary" icon="package-variant-closed-remove" label={t('sale.takeBack')} onPress={() => ask(t('sale.takeBack'), t('sale.takeBackBody'), () => void run(() => Orders.cancel(o.id), t('sale.toastCancelled')))} />
        ) : null}
        {seller && o.status === 'PENDING' ? (
          <>
            <Button
              label={t('orders.accept')}
              icon="check"
              onPress={() =>
                pickup && !remote && o.kind !== 'RENTAL'
                  ? ask(t('sale.acceptTitle'), t('sale.acceptBody', { name: o.buyer.displayName }), () => void run(() => Orders.accept(o.id), t('sale.toastAccepted')))
                  : setSheet('accept')
              }
            />
            <Button variant="danger" label={t('orders.reject')} onPress={() => { setReasonAction('reject'); setSheet('reason'); }} />
          </>
        ) : null}
        {seller && o.status === 'ACCEPTED' && fundsHeld && o.delivery.mode === 'COURIER' && !deliveryActive ? <Button variant="indigo" icon="moped" label={t('orders.findCourier')} onPress={() => setSheet('courier')} /> : null}
        {seller && o.status === 'ACCEPTED' && fundsHeld && o.delivery.mode === 'SELLER_DELIVERY' ? <Button variant="indigo" icon="truck-fast-outline" label={t('orders.ship')} onPress={() => run(() => Orders.ship(o.id), t('sale.toastShipped'))} /> : null}
        {seller && o.status === 'IN_DELIVERY' && o.delivery.mode === 'SELLER_DELIVERY' ? <Button icon="package-variant-closed-check" label={t('orders.delivered')} onPress={() => run(() => Orders.delivered(o.id), t('sale.toastHandedOver'))} /> : null}
        {seller && !esc && pickup && o.status === 'ACCEPTED' ? (
          <Button variant={codeReady ? 'ghost' : 'indigo'} icon="handshake-outline" label={t(codeReady ? 'handover.noCode' : 'sale.handOver')} onPress={() => ask(t('sale.handOverTitle'), t('sale.handOverBody'), () => void run(() => Orders.delivered(o.id), t('sale.toastHandedOver')))} />
        ) : null}
        {seller && !esc && o.payment.status !== 'PAID' && !['CANCELLED', 'REJECTED', 'PENDING'].includes(o.status) ? (
          <Button variant="secondary" icon="cash-check" label={t('orders.confirmPayment')} onPress={() => ask(t('sale.paidTitle'), t('sale.paidBody'), () => void run(() => Orders.payment(o.id, 'PAID'), t('sale.toastPaid')))} />
        ) : null}

        {buyer && !esc && o.payment.method === 'MOBILE_MONEY' && o.payment.status === 'UNPAID' && ['ACCEPTED', 'IN_DELIVERY', 'DELIVERED'].includes(o.status) ? <Button variant="secondary" icon="cellphone-check" label={t('orders.declarePayment')} onPress={() => setSheet('pay')} /> : null}
        {buyer && fundsHeld && (['DELIVERED', 'IN_DELIVERY', 'DISPUTED'].includes(o.status) || (o.status === 'ACCEPTED' && (pickup || o.parcelInTransit))) ? (
          <Button variant={codeReady || o.status === 'DISPUTED' ? 'secondary' : 'primary'} icon="check-decagram" label={t(o.status === 'DISPUTED' ? 'sale.solved' : 'orders.confirm')} onPress={() => ask(t('sale.receiveTitle'), t(esc ? 'sale.receiveProtected' : 'sale.receiveBody'), () => void run(() => Orders.confirm(o.id), t('sale.toastReceived')))} />
        ) : null}
        {buyer && ['ACCEPTED', 'IN_DELIVERY', 'DELIVERED'].includes(o.status) ? <Button variant="ghost" label={t('orders.dispute')} onPress={() => { setReasonAction('dispute'); setSheet('reason'); }} /> : null}
        {(buyer && o.status === 'PENDING') || ((buyer || seller) && o.status === 'ACCEPTED' && !o.parcelInTransit) ? (
          <Button variant="danger" label={t('orders.cancel')} onPress={() => { setReasonAction('cancel'); setSheet('reason'); }} />
        ) : null}
        {o.status === 'COMPLETED' && !o.reviewed && o.role !== 'STAFF' ? (
          <Button
            variant="secondary"
            icon="star-outline"
            label={t('orders.leaveReview')}
            onPress={() => router.push({ pathname: '/review/new', params: { targetUserId: other.id, context: seller ? 'BUYER' : 'SELLER', orderId: o.id, title: o.listing.title } })}
          />
        ) : null}
      </View>

      <Sheet
        visible={sheet === 'accept'}
        onClose={() => setSheet(null)}
        title={t('orders.accept')}
        footer={
          <View style={{ padding: 16, paddingBottom: 24 }}>
            <Button
              label={t('common.confirm')}
              disabled={Boolean(remote) && !(payoutAccounts.data ?? []).length}
              onPress={() =>
                run(
                  () =>
                    Orders.accept(o.id, {
                      deliveryFee: o.delivery.mode === 'PICKUP' ? undefined : parseAmount(fee),
                      securityDeposit: o.kind === 'RENTAL' ? parseAmount(deposit) : undefined,
                      payoutAccountId: remote ? payoutId ?? (payoutAccounts.data ?? []).find((a) => a.isDefault)?.id ?? payoutAccounts.data?.[0]?.id : undefined,
                    }),
                  t('sale.toastAccepted'),
                )
              }
            />
          </View>
        }
      >
        {o.delivery.mode !== 'PICKUP' ? <Input label={`${t('orders.deliveryFee')} (${o.currency})`} keyboardType="numeric" value={fee} onChangeText={setFee} placeholder="0" /> : null}
        {o.kind === 'RENTAL' ? (
          <>
            <Input label={t('diaspora.deposit', { cur: o.currency })} keyboardType="numeric" value={deposit} onChangeText={setDeposit} placeholder="0" />
            <AppText variant="caption">{t(esc ? 'deposit.acceptHint' : 'diaspora.depositHint')}</AppText>
          </>
        ) : null}
        {remote ? (
          <>
            <AppText variant="title">{t('diaspora.sellerPayoutTitle')}</AppText>
            <AppText variant="small" color={colors.inkSoft}>{t('diaspora.sellerPayoutBody')}</AppText>
            {(payoutAccounts.data ?? []).length ? (
              <Card padded={false} style={{ paddingHorizontal: 16 }} animated={false}>
                {(payoutAccounts.data ?? []).map((a, i, arr) => {
                  const chosen = (payoutId ?? (payoutAccounts.data ?? []).find((x) => x.isDefault)?.id ?? payoutAccounts.data?.[0]?.id) === a.id;
                  return (
                    <ListRow
                      key={a.id}
                      icon={a.method === 'BANK' ? 'bank-outline' : 'cellphone-wireless'}
                      title={te(`payout.method.${a.method}`)}
                      subtitle={`${a.holderName}${a.phone ? ` · ${a.phone}` : a.iban ? ` · ${a.iban}` : ''}`}
                      chevron={false}
                      divider={i < arr.length - 1}
                      right={<MaterialCommunityIcons name={chosen ? 'radiobox-marked' : 'radiobox-blank'} size={24} color={chosen ? colors.primary : colors.mutedSoft} />}
                      onPress={() => setPayoutId(a.id)}
                    />
                  );
                })}
              </Card>
            ) : (
              <InfoBox tone="warning" icon="wallet-outline" text={t('diaspora.sellerPayoutNone')} />
            )}
            <Button variant="secondary" icon="plus" label={t('diaspora.sellerPayoutAdd')} onPress={() => { setSheet(null); router.push('/payout-accounts'); }} />
          </>
        ) : null}
      </Sheet>

      {remote ? <DiasporaPay order={o} visible={sheet === 'remotePay'} onClose={() => setSheet(null)} /> : null}

      <Sheet
        visible={sheet === 'reason'}
        onClose={() => setSheet(null)}
        title={reasonAction === 'dispute' ? t('orders.dispute') : reasonAction === 'reject' ? t('orders.reject') : t('orders.cancel')}
        footer={
          <Button
            variant="danger"
            label={t('common.confirm')}
            disabled={reasonAction === 'dispute' && !reason.trim()}
            onPress={() =>
              run(
                () => (reasonAction === 'reject' ? Orders.reject(o.id, reason || undefined) : reasonAction === 'cancel' ? Orders.cancel(o.id, reason || undefined) : Orders.dispute(o.id, reason || undefined)),
                t(reasonAction === 'reject' ? 'sale.toastRejected' : reasonAction === 'cancel' ? 'sale.toastCancelled' : 'sale.toastDisputed'),
              )
            }
          />
        }
      >
        {reasonAction === 'dispute' ? <AppText variant="small" color={colors.inkSoft}>{t('sale.disputeHint')}</AppText> : null}
        <Input label={t('orders.reason')} multiline value={reason} onChangeText={setReason} />
      </Sheet>

      <Sheet visible={sheet === 'pay'} onClose={() => setSheet(null)} title={t('orders.declarePayment')} footer={<Button label={t('common.send')} disabled={!payRef.trim()} onPress={() => run(() => Orders.payment(o.id, 'PENDING', payRef.trim()), t('sale.toastDeclared'))} />}>
        <Input label={t('orders.paymentReference')} value={payRef} onChangeText={setPayRef} />
      </Sheet>

      <Sheet
        visible={sheet === 'courier'}
        onClose={() => setSheet(null)}
        title={t('courier.chooseCourier')}
        footer={<Button icon="send" label={t('courier.request')} onPress={() => run(() => Deliveries.create({ orderId: o.id, courierId, proposedFee: parseAmount(fee) }), t('orders.courierRequested'))} />}
      >
        <Input label={`${t('courier.proposedFee')} (${o.currency})`} keyboardType="numeric" value={fee} onChangeText={setFee} />
        <Card padded={false} style={{ paddingHorizontal: 16 }} animated={false}>
          <ListRow icon="account-group-outline" title={t('courier.anyCourier')} chevron={false} right={courierId === undefined ? <MaterialCommunityIcons name="radiobox-marked" size={24} color={colors.primary} /> : undefined} onPress={() => setCourierId(undefined)} />
          {(couriers.data?.items ?? []).map((c, i, arr) => (
            <ListRow
              key={c.id}
              left={<Avatar name={c.user.displayName} url={c.user.avatarUrl} size={42} />}
              title={c.user.displayName}
              subtitle={`${te(`vehicle.${c.vehicleType}`)} · ★ ${c.rating.average.toFixed(1)} · ${c.completedCount}${c.pricing.basePrice ? ` · ${formatMoney({ amount: c.pricing.basePrice, currency: c.pricing.currency })}` : ''}`}
              chevron={false}
              divider={i < arr.length - 1}
              right={courierId === c.id ? <MaterialCommunityIcons name="radiobox-marked" size={24} color={colors.primary} /> : undefined}
              onPress={() => setCourierId(c.id)}
            />
          ))}
        </Card>
        <InfoBox text={t('courier.codeHint')} icon="lock-check-outline" />
      </Sheet>
    </Screen>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
      <AppText variant={strong ? 'title' : 'body'}>{label}</AppText>
      <AppText variant={strong ? 'price' : 'bodyStrong'}>{value}</AppText>
    </View>
  );
}

