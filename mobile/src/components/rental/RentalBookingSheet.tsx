import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '@/api/client';
import { Rentals, type RentalBusy, type RentalOffer } from '@/api/rentals';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { colors, radius, shadow } from '@/theme';
import { fmtDay, money } from '@/utils/rental';
import { AppText, Button, InfoBox, Input, Sheet, Skeleton } from '@/components/ui';
import { RentalCalendar } from './RentalCalendar';

interface Props {
  visible: boolean;
  onClose: () => void;
  listingId: string;
  offer: RentalOffer;
  busy: RentalBusy[];
}

/** Feuille de réservation : calendrier, prix calculé par le serveur (meilleure formule jour / semaine / mois), message, envoi. */
export function RentalBookingSheet({ visible, onClose, listingId, offer, busy }: Props) {
  const { t } = useT();
  const qc = useQueryClient();
  const [start, setStart] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!visible) {
      setStart(null);
      setEnd(null);
      setMessage('');
    }
  }, [visible]);

  const quote = useQuery({
    queryKey: ['rental-quote', listingId, start, end],
    queryFn: () => Rentals.quote(listingId, start!, end!),
    enabled: visible && Boolean(start && end),
    retry: false,
  });
  const q = quote.data;

  const book = useMutation({
    mutationFn: () => Rentals.book(listingId, start!, end!, message.trim()),
    onSuccess: (b) => {
      onClose();
      toast.success(b.status === 'ACCEPTED' ? t('rental.booked') : t('rental.requestSent'));
      void qc.invalidateQueries({ queryKey: ['rental', listingId] });
      void qc.invalidateQueries({ queryKey: ['rentals'] });
      router.push(`/rentals/${b.id}`);
    },
    onError: (e) => {
      toast.error(errorMessage(e, t('common.unknownError')));
      void qc.invalidateQueries({ queryKey: ['rental', listingId] });
    },
  });

  const parts = q
    ? [q.months ? t('rental.month1', { n: q.months }) : '', q.weeks ? t('rental.week1', { n: q.weeks }) : '', q.extraDays ? t('rental.day1', { n: q.extraDays }) : ''].filter(Boolean).join(' + ')
    : '';

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('rental.sheetTitle')}
      footer={
        <Button
          icon={offer.instantBooking ? 'flash' : 'calendar-check'}
          label={offer.instantBooking ? t('rental.bookNow') : t('rental.sendRequest')}
          loading={book.isPending}
          disabled={!q?.available}
          onPress={() => book.mutate()}
        />
      }
    >
      <RentalCalendar busy={busy} start={start} end={end} onChange={(s, e) => { setStart(s); setEnd(e); }} minDays={offer.minDays} maxDays={offer.maxDays} />

      {start ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1, backgroundColor: colors.white, borderRadius: radius.md, padding: 12 }}>
            <AppText variant="caption">{t('rental.start')}</AppText>
            <AppText variant="bodyStrong">{fmtDay(start)}</AppText>
          </View>
          <View style={{ flex: 1, backgroundColor: colors.white, borderRadius: radius.md, padding: 12 }}>
            <AppText variant="caption">{t('rental.end')}</AppText>
            <AppText variant="bodyStrong">{end ? fmtDay(end) : '—'}</AppText>
          </View>
        </View>
      ) : null}

      {start && end && quote.isLoading ? <Skeleton height={96} r={radius.lg} /> : null}
      {start && end && quote.isError ? <InfoBox tone="warning" icon="alert-circle-outline" text={errorMessage(quote.error, t('common.unknownError'))} /> : null}
      {q ? (
        <Animated.View entering={FadeInDown.springify().damping(18)} style={[{ backgroundColor: colors.white, borderRadius: radius.lg, padding: 16, gap: 6 }, shadow.soft]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <AppText variant="caption">{t('rental.total')} · {t('rental.days', { n: q.days })}</AppText>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <MaterialCommunityIcons name={q.available ? 'check-circle' : 'close-circle'} size={16} color={q.available ? colors.successDark : colors.dangerDark} />
              <AppText variant="tiny" color={q.available ? colors.successDark : colors.dangerDark}>{q.available ? t('rental.available') : t('rental.taken')}</AppText>
            </View>
          </View>
          <AppText variant="display" color={colors.primaryDark} style={{ fontSize: 26 }}>{money(q.total, q.currency)}</AppText>
          {parts ? <AppText variant="small">{t('rental.breakdown', { parts })}</AppText> : null}
          {q.saving > 0 ? <AppText variant="smallStrong" color={colors.successDark}>🎉 {t('rental.saving', { amount: money(q.saving, q.currency) })}</AppText> : null}
          {q.securityDeposit ? <AppText variant="small">{t('rental.depositNote', { amount: money(q.securityDeposit, q.currency) })}</AppText> : null}
        </Animated.View>
      ) : null}

      {q?.available ? (
        <>
          <Input multiline compact placeholder={t('rental.messagePlaceholder')} value={message} onChangeText={setMessage} maxLength={500} />
          <InfoBox icon="cash-multiple" text={t('rental.payNote')} />
        </>
      ) : null}
    </Sheet>
  );
}
