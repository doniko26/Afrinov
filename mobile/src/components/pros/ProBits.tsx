import { useEffect } from 'react';
import { View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import type { ProAvailability, ProTargetStatus } from '@/api/types';
import { useT } from '@/i18n';
import { colors, radius } from '@/theme';
import { AVAILABILITY_TONE, TARGET_TONE } from '@/utils/pros';
import { AppText } from '@/components/ui';

/** Point de disponibilité : il « respire » quand l'artisan est disponible maintenant. */
export function AvailabilityDot({ value, size = 10 }: { value: ProAvailability; size?: number }) {
  const pulse = useSharedValue(0);
  useEffect(() => {
    if (value !== 'AVAILABLE_NOW') return;
    pulse.value = withRepeat(withSequence(withTiming(1, { duration: 900, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 900 })), -1);
  }, [value, pulse]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.45 * (1 - pulse.value), transform: [{ scale: 1 + pulse.value * 1.6 }] }));
  const tone = AVAILABILITY_TONE[value].fg;
  return (
    <View style={{ width: size * 2.2, height: size * 2.2, alignItems: 'center', justifyContent: 'center' }}>
      {value === 'AVAILABLE_NOW' ? <Animated.View style={[{ position: 'absolute', width: size, height: size, borderRadius: size, backgroundColor: tone }, ring]} /> : null}
      <View style={{ width: size, height: size, borderRadius: size, backgroundColor: tone }} />
    </View>
  );
}

/** Pastille « Disponible maintenant » / « Libre cette semaine » / « Occupé ». */
export function AvailabilityBadge({ value, short }: { value: ProAvailability; short?: boolean }) {
  const { t } = useT();
  const tone = AVAILABILITY_TONE[value];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingRight: 10, paddingLeft: 2, paddingVertical: 1, borderRadius: radius.pill, backgroundColor: tone.bg, alignSelf: 'flex-start' }}>
      <AvailabilityDot value={value} size={8} />
      <AppText variant="tiny" color={tone.fg}>{short ? t(`pros.availShort.${value}`) : t(`pros.avail.${value}`)}</AppText>
    </View>
  );
}

/** Statut d'une demande envoyée à un artisan (Envoyée, Vue, Disponible, Devis reçu, Retenu…). */
export function TargetStatusPill({ status }: { status: ProTargetStatus }) {
  const { t } = useT();
  const tone = TARGET_TONE[status];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: tone.bg, alignSelf: 'flex-start' }}>
      <MaterialCommunityIcons name={tone.icon} size={13} color={tone.fg} />
      <AppText variant="tiny" color={tone.fg}>{t(`pros.mine.targetStatus.${status}`)}</AppText>
    </View>
  );
}

/** Petite statistique (valeur + libellé) en tuile. */
export function StatTile({ value, label, icon, tint = colors.primaryDark, bg = colors.primarySoft }: { value: string; label: string; icon: React.ComponentProps<typeof MaterialCommunityIcons>['name']; tint?: string; bg?: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: bg, borderRadius: radius.md, paddingVertical: 10, paddingHorizontal: 7, gap: 2, alignItems: 'flex-start' }}>
      <MaterialCommunityIcons name={icon} size={18} color={tint} />
      <AppText variant="title" color={tint} numberOfLines={1} adjustsFontSizeToFit style={value.length > 4 ? { fontSize: 13.5 } : undefined}>{value}</AppText>
      <AppText variant="tiny" numberOfLines={2} style={{ fontSize: 10 }}>{label}</AppText>
    </View>
  );
}

/** Barre de progression animée (complétude de la fiche). */
export function ProgressBar({ value, color = colors.success }: { value: number; color?: string }) {
  const w = useSharedValue(0);
  useEffect(() => {
    w.value = withTiming(Math.max(0, Math.min(100, value)), { duration: 700, easing: Easing.out(Easing.cubic) });
  }, [value, w]);
  const style = useAnimatedStyle(() => ({ width: `${w.value}%` }));
  return (
    <View style={{ height: 10, borderRadius: 6, backgroundColor: colors.blob, overflow: 'hidden' }}>
      <Animated.View style={[{ height: 10, borderRadius: 6, backgroundColor: color }, style]} />
    </View>
  );
}
