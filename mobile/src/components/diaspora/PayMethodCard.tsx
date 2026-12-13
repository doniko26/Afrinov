import { View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useEffect } from 'react';
import { colors, radius, shadow } from '@/theme';
import type { IconName } from '@/utils/icons';
import { AppText, PressableScale } from '@/components/ui';

interface Props {
  icon: IconName;
  title: string;
  subtitle: string;
  amount?: string;
  note?: string;
  selected?: boolean;
  disabled?: boolean;
  badge?: string;
  delay?: number;
  onPress?: () => void;
}

/** Carte d'un moyen de paiement : icône, texte, montant dans la monnaie du payeur, anneau animé à la sélection. */
export function PayMethodCard({ icon, title, subtitle, amount, note, selected, disabled, badge, delay = 0, onPress }: Props) {
  const ring = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    ring.value = withSpring(selected ? 1 : 0, { damping: 14, stiffness: 220 });
  }, [selected, ring]);
  const ringStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 + ring.value * 0.012 }], opacity: 1 }));
  return (
    <Animated.View entering={FadeInDown.delay(delay).springify().damping(18)} style={ringStyle}>
      <PressableScale
        onPress={disabled ? undefined : onPress}
        haptic
        accessibilityRole="button"
        accessibilityState={{ selected, disabled }}
        style={[
          {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            padding: 14,
            borderRadius: radius.lg,
            backgroundColor: colors.white,
            borderWidth: 2,
            borderColor: selected ? colors.primary : 'transparent',
            opacity: disabled ? 0.55 : 1,
          },
          shadow.card,
        ]}
      >
        <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: selected ? colors.primarySoft : colors.blob, alignItems: 'center', justifyContent: 'center' }}>
          <MaterialCommunityIcons name={icon} size={26} color={selected ? colors.primaryDark : colors.inkSoft} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <AppText variant="title">{title}</AppText>
            {badge ? (
              <View style={{ backgroundColor: colors.warningSoft, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 }}>
                <AppText variant="tiny" color={colors.inkStrong}>{badge}</AppText>
              </View>
            ) : null}
          </View>
          <AppText variant="caption">{subtitle}</AppText>
          {note ? <AppText variant="tiny" color={colors.inkSoft}>{note}</AppText> : null}
        </View>
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          {amount ? <AppText variant="bodyStrong" color={colors.primaryDark}>{amount}</AppText> : null}
          <MaterialCommunityIcons name={selected ? 'radiobox-marked' : 'radiobox-blank'} size={24} color={selected ? colors.primary : colors.mutedSoft} />
        </View>
      </PressableScale>
    </Animated.View>
  );
}

export const CHANNEL_ICON: Record<'CARD' | 'MOBILE_MONEY' | 'BANK_TRANSFER', IconName> = {
  CARD: 'credit-card-outline',
  MOBILE_MONEY: 'cellphone-wireless',
  BANK_TRANSFER: 'bank-outline',
};
