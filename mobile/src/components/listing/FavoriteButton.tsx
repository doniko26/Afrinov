import { useEffect, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring } from 'react-native-reanimated';
import { useQueryClient } from '@tanstack/react-query';
import { Pressable } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Listings } from '@/api/endpoints';
import { colors, shadow } from '@/theme';
import { useRequireAuth } from '@/hooks/useRequireAuth';

/** Cœur blanc rond sur les cartes : animation "pop" + mise à jour optimiste. */
export function FavoriteButton({ listingId, initial, size = 42 }: { listingId: string; initial: boolean; size?: number }) {
  const [on, setOn] = useState(initial);
  const requireAuth = useRequireAuth();
  const qc = useQueryClient();
  const scale = useSharedValue(1);
  useEffect(() => setOn(initial), [initial]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  const toggle = () =>
    requireAuth(async () => {
      const next = !on;
      setOn(next);
      scale.value = withSequence(withSpring(1.3, { damping: 6 }), withSpring(1));
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      try {
        await Listings.favorite(listingId, next);
        void qc.invalidateQueries({ queryKey: ['favorites'] });
      } catch {
        setOn(!next);
      }
    });

  return (
    <Pressable onPress={toggle} hitSlop={8} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel="favorite">
      <Animated.View style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }, shadow.soft, style]}>
        <MaterialCommunityIcons name={on ? 'heart' : 'heart-outline'} size={size * 0.55} color={on ? colors.danger : colors.ink} />
      </Animated.View>
    </Pressable>
  );
}
