import { View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useT } from '@/i18n';
import type { RentalBusy, RentalOffer } from '@/api/rentals';
import { colors, radius, shadow } from '@/theme';
import { money } from '@/utils/rental';
import { AppText, Button, Pill } from '@/components/ui';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';

interface Props {
  listingId: string;
  offer: RentalOffer;
  busy: RentalBusy[];
  isOwner: boolean;
  onBook: () => void;
}

/** Fiche de location d'un véhicule : tarifs jour / semaine / mois, conditions, accès au calendrier. */
export function RentalCard({ listingId, offer, busy, isOwner, onBook }: Props) {
  const { t } = useT();
  const tiles: { label: string; value: number | null }[] = [
    { label: t('rental.perDay'), value: offer.pricePerDay },
    { label: t('rental.perWeek'), value: offer.pricePerWeek },
    { label: t('rental.perMonth'), value: offer.pricePerMonth },
  ];
  return (
    <Animated.View entering={FadeInDown.delay(80).springify().damping(18)} style={[{ backgroundColor: colors.card, borderRadius: radius.lg, overflow: 'hidden' }, shadow.card]}>
      <LinearGradient colors={[colors.primary, colors.primaryDark]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 16, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <MaterialCommunityIcons name="car-key" size={22} color={colors.white} />
          <AppText variant="title" color={colors.white}>{t('rental.cardTitle')}</AppText>
        </View>
        <AppText variant="small" color="rgba(255,255,255,0.85)">{t('rental.cardHint')}</AppText>
      </LinearGradient>

      <View style={{ padding: 14, gap: 12 }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {tiles.map((tile, i) => (
            <Animated.View key={tile.label} entering={ZoomIn.delay(120 + i * 70).springify().damping(16)} style={{ flex: 1, backgroundColor: tile.value === null ? colors.bg : colors.blob, borderRadius: radius.md, paddingVertical: 10, paddingHorizontal: 6, alignItems: 'center', opacity: tile.value === null ? 0.55 : 1 }}>
              <AppText variant="tiny">{tile.label}</AppText>
              <AppText variant="smallStrong" color={colors.primaryDark} center adjustsFontSizeToFit numberOfLines={2} style={{ marginTop: 2 }}>
                {tile.value === null ? '—' : money(tile.value, offer.currency)}
              </AppText>
            </Animated.View>
          ))}
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {offer.withDriver ? <Pill label={t('rental.withDriver')} icon="account-tie-hat" /> : null}
          {offer.instantBooking ? <Pill label={t('rental.instant')} icon="flash" color={colors.successDark} bg={colors.successSoft} /> : null}
          <Pill label={offer.mileageLimitKm ? t('rental.kmPerDay', { n: offer.mileageLimitKm }) : t('rental.unlimitedKm')} icon="road-variant" color={colors.ink} bg={colors.blob} />
          {offer.securityDeposit ? <Pill label={t('rental.deposit', { amount: money(offer.securityDeposit, offer.currency) })} icon="shield-lock-outline" color={colors.ink} bg={colors.blob} /> : null}
          <Pill label={t('rental.minDays', { n: offer.minDays })} icon="timer-outline" color={colors.ink} bg={colors.blob} />
          <Pill label={t('rental.maxDays', { n: offer.maxDays })} icon="calendar-range" color={colors.ink} bg={colors.blob} />
        </View>
        {offer.pickupNote ? <AppText variant="small">📍 {t('rental.pickup', { place: offer.pickupNote })}</AppText> : null}
        {busy.length ? <AppText variant="caption">{busy.length} · {t('rental.legendBusy').toLowerCase()}</AppText> : null}

        {isOwner ? (
          <Button variant="soft" icon="cog-outline" label={t('rental.manage')} onPress={() => router.push(`/rental-setup/${listingId}`)} />
        ) : (
          <Button icon="calendar-month-outline" label={t('rental.chooseDates')} onPress={onBook} />
        )}
      </View>
    </Animated.View>
  );
}
