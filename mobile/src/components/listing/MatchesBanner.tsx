import { View } from 'react-native';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Listings } from '@/api/endpoints';
import { useT } from '@/i18n';
import { colors, radius, shadow } from '@/theme';
import { AppText, PressableScale } from '@/components/ui';

/** Sur ma demande : combien d'offres correspondent en ce moment, avec accès direct. */
export function MatchesBanner({ listingId }: { listingId: string }) {
  const { t } = useT();
  const q = useQuery({ queryKey: ['matches', listingId], queryFn: () => Listings.matches(listingId) });
  if (!q.data) return null;
  const { total } = q.data;
  return (
    <Animated.View entering={FadeInDown.springify().damping(18)}>
      <PressableScale
        haptic
        scaleTo={0.98}
        accessibilityRole="button"
        onPress={() => router.push(`/matches/${listingId}`)}
        style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.primarySoft, borderRadius: radius.lg, padding: 14 }, shadow.soft]}
      >
        <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
          <MaterialCommunityIcons name={total ? 'bell-ring-outline' : 'bell-outline'} size={24} color={colors.primary} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="bodyStrong" color={colors.inkStrong}>{t('matches.title')}</AppText>
          <AppText variant="caption" color={colors.inkSoft}>{total ? t('matches.count', { n: total }) : t('matches.waiting')}</AppText>
        </View>
        {total ? (
          <Animated.View entering={ZoomIn.delay(200).springify()} style={{ minWidth: 30, height: 30, borderRadius: 15, paddingHorizontal: 8, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
            <AppText variant="smallStrong" color={colors.white}>{total}</AppText>
          </Animated.View>
        ) : null}
        <MaterialCommunityIcons name="chevron-right" size={24} color={colors.ink} />
      </PressableScale>
    </Animated.View>
  );
}
