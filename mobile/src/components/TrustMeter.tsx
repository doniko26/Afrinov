import { useEffect } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { TrustInfo } from '@/api/types';
import { useT } from '@/i18n';
import { colors, radius, shadow } from '@/theme';
import { AppText, Pill, PressableScale } from '@/components/ui';

const TONE: Record<TrustInfo['level'], { fg: string; bg: string; icon: 'shield-outline' | 'shield-half-full' | 'shield-check-outline' | 'shield-star' }> = {
  NEW: { fg: colors.inkSoft, bg: colors.segment, icon: 'shield-outline' },
  GROWING: { fg: '#B7791F', bg: colors.warningSoft, icon: 'shield-half-full' },
  TRUSTED: { fg: colors.successDark, bg: colors.successSoft, icon: 'shield-check-outline' },
  EXCELLENT: { fg: colors.primaryDark, bg: colors.primarySoft, icon: 'shield-star' },
};

/** Pastille discrète sur la fiche annonce : masquée pour un nouveau vendeur (on ne stigmatise pas). */
export function TrustPill({ trust }: { trust?: TrustInfo }) {
  const { te, t } = useT();
  if (!trust || trust.level === 'NEW') return null;
  const tone = TONE[trust.level];
  return <Pill label={t('trust.pill', { level: te(`trust.level.${trust.level}`), n: trust.score })} icon={tone.icon} color={tone.fg} bg={tone.bg} />;
}

const TODO_ROUTE: Record<string, () => void> = {
  identity: () => router.push('/verification'),
  phone: () => router.push('/verify-phone'),
  email: () => router.push('/profile-edit'),
};

/** Carte « Mon score de confiance » : jauge animée, critères remplis et prochaines étapes. */
export function TrustCard({ trust }: { trust?: TrustInfo }) {
  const { te, t } = useT();
  const w = useSharedValue(0);
  useEffect(() => {
    w.value = withTiming(trust?.score ?? 0, { duration: 700 });
  }, [trust?.score, w]);
  const bar = useAnimatedStyle(() => ({ width: `${w.value}%` }));
  if (!trust) return null;
  const tone = TONE[trust.level];
  return (
    <Animated.View entering={FadeInDown.springify().damping(18)} style={[{ backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, gap: 12 }, shadow.card]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: tone.bg, alignItems: 'center', justifyContent: 'center' }}>
          <MaterialCommunityIcons name={tone.icon} size={26} color={tone.fg} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="bodyStrong">{t('trust.title')}</AppText>
          <AppText variant="small" color={tone.fg}>{te(`trust.level.${trust.level}`)}</AppText>
        </View>
        <AppText variant="h2" color={tone.fg}>{t('trust.score', { n: trust.score })}</AppText>
      </View>

      <View style={{ height: 10, borderRadius: 5, backgroundColor: colors.segment, overflow: 'hidden' }}>
        <Animated.View style={[{ height: 10, borderRadius: 5, overflow: 'hidden' }, bar]}>
          <LinearGradient colors={[colors.primary, colors.success]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }} />
        </Animated.View>
      </View>
      <AppText variant="caption">{t('trust.hint')}</AppText>

      {trust.signals.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {trust.signals.map((s) => <Pill key={s} label={te(`trust.signals.${s}`)} icon="check-circle" color={colors.successDark} bg={colors.successSoft} />)}
        </View>
      ) : null}

      {trust.todo.length ? (
        <View style={{ gap: 6 }}>
          <AppText variant="smallStrong">{t('trust.next')}</AppText>
          {trust.todo.map((s) => (
            <PressableScale key={s} onPress={TODO_ROUTE[s]} scaleTo={0.98} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.blob, borderRadius: radius.md, padding: 12 }}>
              <MaterialCommunityIcons name="plus-circle-outline" size={20} color={colors.primaryDark} />
              <AppText variant="smallStrong" style={{ flex: 1 }}>{te(`trust.todo.${s}`)}</AppText>
              <MaterialCommunityIcons name="chevron-right" size={22} color={colors.ink} />
            </PressableScale>
          ))}
        </View>
      ) : null}
    </Animated.View>
  );
}
