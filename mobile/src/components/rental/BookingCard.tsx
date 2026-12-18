import { useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '@/api/client';
import { Rentals, type RentalBooking, type RentalStatus } from '@/api/rentals';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { colors, radius, shadow } from '@/theme';
import { fmtDay, money } from '@/utils/rental';
import { AppText, Avatar, Button, InfoBox, Input, Pill, PressableScale, Sheet } from '@/components/ui';

export const RENTAL_TONE: Record<RentalStatus, [string, string]> = {
  PENDING: ['#B7791F', colors.warningSoft],
  ACCEPTED: [colors.successDark, colors.successSoft],
  DECLINED: [colors.dangerDark, colors.dangerSoft],
  CANCELLED: [colors.dangerDark, colors.dangerSoft],
  COMPLETED: [colors.primaryDark, colors.primarySoft],
  EXPIRED: [colors.inkSoft, colors.segment],
};

interface Props {
  b: RentalBooking;
  index?: number;
  /** vue détaillée : message, motif, téléphone et actions toujours visibles */
  detail?: boolean;
}

/** Carte de réservation (locataire ou propriétaire) avec ses actions selon le statut. */
export function BookingCard({ b, index = 0, detail }: Props) {
  const { t, te } = useT();
  const qc = useQueryClient();
  const [sheet, setSheet] = useState<'decline' | 'cancel' | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [fg, bg] = RENTAL_TONE[b.status];
  const owner = b.role === 'owner';

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      setSheet(null);
      setReason('');
      toast.success(t('rental.done'));
      void qc.invalidateQueries({ queryKey: ['rentals'] });
      void qc.invalidateQueries({ queryKey: ['rental'] });
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setBusy(false);
    }
  };
  const confirmComplete = () =>
    Alert.alert(t('rental.complete'), t('rental.confirmComplete'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.continue'), onPress: () => void run(() => Rentals.complete(b.id)) },
    ]);

  const open = () => (detail ? undefined : router.push(`/rentals/${b.id}`));
  const parts = [
    b.breakdown.months ? t('rental.month1', { n: b.breakdown.months }) : '',
    b.breakdown.weeks ? t('rental.week1', { n: b.breakdown.weeks }) : '',
    b.breakdown.days ? t('rental.day1', { n: b.breakdown.days }) : '',
  ].filter(Boolean).join(' + ');

  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 50).springify().damping(18)}>
      <PressableScale disabled={detail} onPress={open} scaleTo={0.985} style={[{ backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, gap: 12 }, shadow.card]}>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <View style={{ width: 64, height: 64, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.blob, alignItems: 'center', justifyContent: 'center' }}>
            {b.listing.thumbUrl ? <Image source={{ uri: b.listing.thumbUrl }} style={{ width: 64, height: 64 }} contentFit="cover" /> : <MaterialCommunityIcons name="car-side" size={30} color={colors.muted} />}
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <AppText variant="bodyStrong" numberOfLines={2}>{b.listing.title}</AppText>
            <AppText variant="small">{fmtDay(b.start)} → {fmtDay(b.end)} · {t('rental.days', { n: b.days })}</AppText>
            <Pill label={te(`rental.status.${b.status}`)} color={fg} bg={bg} />
          </View>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
            <Avatar name={b.counterpart.displayName} url={b.counterpart.avatarUrl} size={30} />
            <View style={{ flex: 1 }}>
              <AppText variant="tiny">{owner ? t('rental.renter') : t('rental.owner')}</AppText>
              <AppText variant="smallStrong" numberOfLines={1}>{b.counterpart.displayName}</AppText>
            </View>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <AppText variant="price" color={colors.primaryDark}>{money(b.total, b.currency)}</AppText>
            {parts ? <AppText variant="caption">{parts}</AppText> : null}
          </View>
        </View>

        {detail ? (
          <>
            <AppText variant="caption">{t('rental.reference', { ref: b.reference })}</AppText>
            {b.message ? <InfoBox icon="message-text-outline" text={b.message} /> : null}
            {b.datesTaken ? <InfoBox tone="warning" icon="calendar-remove" text={t('rental.datesTakenAuto')} /> : null}
            {b.declineReason ? <InfoBox tone="warning" icon="information-outline" text={b.declineReason} /> : null}
            {b.securityDeposit ? <InfoBox icon="shield-lock-outline" text={t('rental.depositNote', { amount: money(b.securityDeposit, b.currency) })} /> : null}
            {b.status === 'ACCEPTED' || b.status === 'PENDING' ? <InfoBox icon="cash-multiple" text={t('rental.payNote')} /> : null}
          </>
        ) : null}

        {b.contactPhone && (detail || b.status === 'ACCEPTED') ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Button small variant="secondary" icon="phone" label={t('rental.call')} onPress={() => void Linking.openURL(`tel:${b.contactPhone}`)} /></View>
            <View style={{ flex: 1 }}><Button small variant="secondary" icon="whatsapp" label={t('rental.whatsapp')} onPress={() => void Linking.openURL(`https://wa.me/${b.contactPhone!.replace(/[^\d]/g, '')}`)} /></View>
          </View>
        ) : null}

        {b.canAccept || b.canComplete || b.canCancel ? (
          <View style={{ gap: 8 }}>
            {b.canAccept ? (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}><Button small variant="danger" icon="close" label={t('rental.decline')} onPress={() => setSheet('decline')} /></View>
                <View style={{ flex: 1 }}><Button small icon="check" label={t('rental.accept')} loading={busy} onPress={() => void run(() => Rentals.accept(b.id))} /></View>
              </View>
            ) : null}
            {b.canComplete ? <Button small variant="indigo" icon="car-arrow-left" label={t('rental.complete')} loading={busy} onPress={confirmComplete} /> : null}
            {b.canCancel && !b.canAccept ? <Button small variant="danger" icon="calendar-remove" label={t('rental.cancel')} onPress={() => setSheet('cancel')} /> : null}
          </View>
        ) : null}
      </PressableScale>

      <Sheet
        visible={sheet !== null}
        onClose={() => setSheet(null)}
        title={sheet === 'decline' ? t('rental.confirmDecline') : t('rental.confirmCancel')}
        footer={
          <Button
            variant="danger"
            label={sheet === 'decline' ? t('rental.decline') : t('rental.cancel')}
            loading={busy}
            onPress={() => void run(() => (sheet === 'decline' ? Rentals.decline(b.id, reason.trim()) : Rentals.cancel(b.id, reason.trim())))}
          />
        }
      >
        <Input multiline compact placeholder={t('rental.reasonPlaceholder')} value={reason} onChangeText={setReason} maxLength={500} />
      </Sheet>
    </Animated.View>
  );
}
