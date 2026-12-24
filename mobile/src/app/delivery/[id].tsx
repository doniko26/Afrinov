import { useCallback, useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Deliveries } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import { useRealtime } from '@/realtime/socket';
import { currentPosition } from '@/hooks/useLocation';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { colors, fonts, radius } from '@/theme';
import { formatDate, formatMoney } from '@/utils/format';
import { AppText, Avatar, Button, Card, Header, IconButton, InfoBox, Input, Screen, Sheet, Skeleton, Stars } from '@/components/ui';

export default function DeliveryDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, te, lang } = useT();
  const qc = useQueryClient();
  const me = useAuth((s) => s.user);
  const q = useQuery({ queryKey: ['deliveries', 'one', id], queryFn: () => Deliveries.one(id) });
  const [live, setLive] = useState<{ latitude: number; longitude: number } | null>(null);
  const [codeOpen, setCodeOpen] = useState(false);
  const [failOpen, setFailOpen] = useState(false);
  const [why, setWhy] = useState('');
  const [code, setCode] = useState('');
  const [shownCode, setShownCode] = useState<string | null>(null);

  useRealtime('delivery:location', useCallback((p: { deliveryId: string; latitude: number; longitude: number }) => {
    if (p.deliveryId === id) setLive({ latitude: p.latitude, longitude: p.longitude });
  }, [id]));

  const d = q.data;
  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      setCodeOpen(false);
      setFailOpen(false);
      void qc.invalidateQueries({ queryKey: ['deliveries'] });
      void qc.invalidateQueries({ queryKey: ['orders'] });
      toast.success(t('common.saved'));
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    }
  };

  if (!d) return <Screen header={<Header back title={t('courier.track')} />}><Skeleton height={300} r={radius.lg} /></Screen>;

  const isCourier = d.courier?.userId === me?.id;
  const isRequester = d.requester.id === me?.id;
  const pos = live ?? d.tracking;
  const fee = d.fee.agreed ?? d.fee.proposed;

  return (
    <Screen header={<Header back title={d.reference} />} onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <Card>
        <AppText variant="h2">{te(`deliveryStatus.${d.status}`)}</AppText>
        <View style={{ marginTop: 12, gap: 10 }}>
          {d.timeline.map((e, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: i === d.timeline.length - 1 ? colors.success : colors.primaryTint }} />
              <AppText variant="bodyStrong" style={{ flex: 1 }}>{te(`deliveryStatus.${e.status}`)}</AppText>
              <AppText variant="caption">{formatDate(lang, e.at, true)}</AppText>
            </View>
          ))}
        </View>
      </Card>

      <Card delay={40}>
        <AppText variant="caption">{t('common.from')}</AppText>
        <AppText variant="bodyStrong">{d.pickup.city.name} · {d.pickup.address}</AppText>
        {d.pickup.contactPhone ? <AppText variant="smallStrong" color={colors.primaryDark} onPress={() => Linking.openURL(`tel:${d.pickup.contactPhone}`)}>☎ {d.pickup.contactPhone}</AppText> : null}
        <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 10 }} />
        <AppText variant="caption">{t('common.to')}</AppText>
        <AppText variant="bodyStrong">{d.dropoff.city.name}{d.dropoff.address ? ` · ${d.dropoff.address}` : ''}</AppText>
        {d.dropoff.contactName ? <AppText variant="small">{d.dropoff.contactName}</AppText> : null}
        {d.dropoff.contactPhone ? <AppText variant="smallStrong" color={colors.primaryDark} onPress={() => Linking.openURL(`tel:${d.dropoff.contactPhone}`)}>☎ {d.dropoff.contactPhone}</AppText> : null}
        <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 10 }} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
          <AppText variant="body" style={{ flexShrink: 1 }}>📦 {d.package.description}</AppText>
          {fee !== null ? <AppText variant="price" color={colors.successDark}>{formatMoney({ amount: fee, currency: d.fee.currency })}</AppText> : null}
        </View>
      </Card>

      {d.courier ? (
        <Card delay={80}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Avatar name={d.courier.displayName} url={d.courier.avatarUrl} size={50} />
            <View style={{ flex: 1 }}>
              <AppText variant="title">{d.courier.displayName}</AppText>
              <AppText variant="small">{te(`vehicle.${d.courier.vehicleType}`)}</AppText>
              <Stars value={d.courier.rating.average} count={d.courier.rating.count} />
            </View>
            {d.courier.phone ? <IconButton icon="phone" size={46} color={colors.white} bg={colors.success} accessibilityLabel={t('listing.call')} onPress={() => Linking.openURL(`tel:${d.courier!.phone}`)} /> : null}
          </View>
          {pos?.latitude ? (
            <Button
              variant="soft"
              icon="map-marker-radius"
              label={t('courier.track')}
              style={{ marginTop: 12 }}
              onPress={() => Linking.openURL(`https://maps.google.com/?q=${pos.latitude},${pos.longitude}`)}
            />
          ) : null}
        </Card>
      ) : null}

      {!isCourier && ['OPEN', 'REQUESTED', 'ASSIGNED', 'PICKED_UP'].includes(d.status) ? <InfoBox icon="lock-check-outline" text={t('courier.codeHint')} /> : null}
      {d.status === 'FAILED' ? <InfoBox tone="warning" icon="alert-circle-outline" text={t(d.dates.pickedUpAt ? 'courier.failedParcel' : 'courier.failedBody')} /> : null}
      {shownCode ? (
        <Card>
          <AppText variant="caption" center>{t('courier.code')}</AppText>
          <AppText center style={{ fontFamily: fonts.extrabold, fontSize: 38, letterSpacing: 8, color: colors.primaryDark }}>{shownCode}</AppText>
        </Card>
      ) : null}

      <View style={{ gap: 12 }}>
        {isCourier && d.status === 'ASSIGNED' ? <Button icon="package-variant" label={t('courier.pickup')} onPress={() => run(() => Deliveries.pickup(d.id))} /> : null}
        {isCourier && d.status === 'PICKED_UP' ? <Button icon="check-decagram" label={t('courier.deliver')} onPress={() => setCodeOpen(true)} /> : null}
        {isCourier && ['ASSIGNED', 'PICKED_UP'].includes(d.status) ? (
          <>
            <Button variant="secondary" icon="crosshairs-gps" label={t('courier.shareLocation')} onPress={async () => {
              const p = await currentPosition();
              if (!p) return;
              try {
                await Deliveries.location(d.id, p.lat, p.lng);
                toast.success(t('courier.locationShared'));
              } catch (e) { toast.error(errorMessage(e, t('common.unknownError'))); }
            }} />
            <Button variant="ghost" label={t('courier.fail')} onPress={() => setFailOpen(true)} />
          </>
        ) : null}
        {!isCourier && !isRequester && d.status === 'OPEN' ? <Button label={t('courier.accept')} onPress={() => run(() => Deliveries.accept(d.id))} /> : null}
        {(isRequester || (!isCourier && d.order)) && ['OPEN', 'REQUESTED', 'ASSIGNED', 'PICKED_UP'].includes(d.status) ? (
          <Button variant="secondary" icon="message-lock-outline" label={t('courier.resendCode')} onPress={async () => {
            try {
              const r = await Deliveries.resendCode(d.id);
              if (r.confirmationCode) setShownCode(r.confirmationCode);
              toast.success(t('common.sendSuccess'));
            } catch (e) { toast.error(errorMessage(e, t('common.unknownError'))); }
          }} />
        ) : null}
        {isRequester && ['OPEN', 'REQUESTED', 'ASSIGNED'].includes(d.status) ? <Button variant="danger" label={t('courier.cancel')} onPress={() => Alert.alert(t('courier.cancel'), t('courier.cancelBody'), [
          { text: t('common.back'), style: 'cancel' },
          { text: t('common.confirm'), style: 'destructive', onPress: () => void run(() => Deliveries.cancel(d.id)) },
        ])} /> : null}
        {!isCourier && d.status === 'DELIVERED' && d.courier ? (
          <Button variant="secondary" icon="star-outline" label={t('orders.leaveReview')} onPress={() => router.push({ pathname: '/review/new', params: { targetUserId: d.courier!.userId, context: 'COURIER', deliveryId: d.id, title: d.reference } })} />
        ) : null}
      </View>

      <Sheet visible={failOpen} onClose={() => setFailOpen(false)} title={t('courier.fail')} footer={<Button variant="danger" label={t('common.confirm')} disabled={!why.trim()} onPress={() => run(() => Deliveries.fail(d.id, why.trim()))} />}>
        {d.status === 'PICKED_UP' ? <InfoBox tone="warning" icon="package-variant" text={t('courier.failReturn')} /> : null}
        <Input label={t('courier.failReason')} multiline value={why} onChangeText={setWhy} />
      </Sheet>

      <Sheet visible={codeOpen} onClose={() => setCodeOpen(false)} title={t('courier.enterCode')} footer={<Button label={t('courier.deliver')} disabled={code.length !== 6} onPress={() => run(() => Deliveries.deliver(d.id, code))} />}>
        <Input value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" autoFocus placeholder="••••••" style={{ fontFamily: fonts.extrabold, fontSize: 28, letterSpacing: 10, textAlign: 'center' }} />
        <MaterialCommunityIcons name="shield-lock-outline" size={40} color={colors.primary} style={{ alignSelf: 'center' }} />
      </Sheet>
    </Screen>
  );
}
