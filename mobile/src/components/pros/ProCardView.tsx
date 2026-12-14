import { View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import Animated, { FadeInDown } from 'react-native-reanimated';
import type { ProCard } from '@/api/types';
import { useT } from '@/i18n';
import { colors, radius, shadow } from '@/theme';
import { proPrice, responseTimeLabel, tradeIcon } from '@/utils/pros';
import { AppText, Avatar, Pill, PressableScale, Stars, VerifiedPhone } from '@/components/ui';
import { AvailabilityBadge } from './ProBits';

interface Props {
  pro: ProCard;
  index?: number;
  /** mode sélection multiple : la case à cocher est visible */
  selectable?: boolean;
  selected?: boolean;
  onToggle?: () => void;
  onPress: () => void;
  /** version compacte (suggestions) */
  compact?: boolean;
}

/** Carte animée d'un artisan : photo de réalisation, note, disponibilité, tarif, case de sélection. */
export function ProCardView({ pro, index = 0, selectable, selected, onToggle, onPress, compact }: Props) {
  const { t } = useT();
  const reply = responseTimeLabel(t, pro.stats.avgResponseMinutes);
  const name = pro.businessName || pro.user.displayName;
  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 55).springify().damping(18)}>
      <PressableScale
        onPress={onPress}
        scaleTo={0.98}
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${pro.trade.name}`}
        style={[
          { backgroundColor: colors.card, borderRadius: radius.lg, overflow: 'hidden', borderWidth: selected ? 2 : 0, borderColor: colors.primary },
          shadow.card,
        ]}
      >
        {!compact && pro.cover ? (
          <View>
            <Image source={{ uri: pro.cover }} style={{ width: '100%', height: 120 }} contentFit="cover" transition={200} />
            {pro.photoCount > 1 ? (
              <View style={{ position: 'absolute', right: 10, bottom: 8, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 }}>
                <MaterialCommunityIcons name="image-multiple-outline" size={13} color={colors.white} />
                <AppText variant="tiny" color={colors.white}>{pro.photoCount}</AppText>
              </View>
            ) : null}
            {pro.featured ? (
              <View style={{ position: 'absolute', left: 10, top: 8 }}>
                <Pill label={t('pros.featured')} icon="star-four-points" color="#8A5A00" bg={colors.warningSoft} />
              </View>
            ) : null}
          </View>
        ) : null}

        <View style={{ padding: 14, gap: 8 }}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <View>
              <Avatar name={pro.user.displayName} url={pro.user.avatarUrl} size={compact ? 46 : 56} />
              {pro.user.identityVerified ? (
                <View style={{ position: 'absolute', right: -3, bottom: -3, backgroundColor: colors.white, borderRadius: 10 }}>
                  <MaterialCommunityIcons name="check-decagram" size={20} color={colors.success} />
                </View>
              ) : null}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="title" numberOfLines={compact ? 1 : 2}>{name}</AppText>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <MaterialCommunityIcons name={tradeIcon(pro.trade.icon)} size={15} color={colors.primaryDark} />
                <AppText variant="smallStrong" color={colors.primaryDark} numberOfLines={1} style={{ flexShrink: 1 }}>{pro.trade.name}</AppText>
              </View>
              {pro.rating.count > 0 ? <Stars value={pro.rating.average} count={pro.rating.count} size={14} /> : <AppText variant="caption">{t('pros.newPro')}</AppText>}
            </View>
            {selectable ? (
              <PressableScale onPress={onToggle} haptic hitSlop={10} accessibilityRole="checkbox" accessibilityState={{ checked: Boolean(selected) }} accessibilityLabel={t('pros.select')}>
                <MaterialCommunityIcons name={selected ? 'checkbox-marked-circle' : 'checkbox-blank-circle-outline'} size={30} color={selected ? colors.primary : colors.mutedSoft} />
              </PressableScale>
            ) : null}
          </View>

          {!compact ? <AppText variant="small" numberOfLines={2}>{pro.headline}</AppText> : null}

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <AvailabilityBadge value={pro.availability} short />
            {pro.user.phoneVerified ? <VerifiedPhone small /> : null}
            {pro.city ? <Pill label={pro.city.name} icon="map-marker-outline" color={colors.inkStrong} bg={colors.blob} /> : null}
            {pro.yearsExperience > 0 ? <Pill label={t('pros.years', { n: pro.yearsExperience })} icon="briefcase-outline" color={colors.inkStrong} bg={colors.blob} /> : null}
            {pro.emergency ? <Pill label={t('pros.emergency')} icon="lightning-bolt" color={colors.dangerDark} bg={colors.dangerSoft} /> : null}
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 }}>
            <AppText variant="price" style={{ fontSize: 15 }}>{proPrice(t, pro.price)}</AppText>
            {reply ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <MaterialCommunityIcons name="timer-outline" size={15} color={colors.muted} />
                <AppText variant="caption">{reply}</AppText>
              </View>
            ) : null}
          </View>
        </View>
      </PressableScale>
    </Animated.View>
  );
}
