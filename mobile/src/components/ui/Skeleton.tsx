import { useEffect } from 'react';
import { DimensionValue, StyleProp, View, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { colors, radius } from '@/theme';

export function Skeleton({ width = '100%', height = 16, style, r = radius.sm }: { width?: DimensionValue; height?: number; style?: StyleProp<ViewStyle>; r?: number }) {
  const o = useSharedValue(0.5);
  useEffect(() => {
    o.value = withRepeat(withTiming(1, { duration: 750 }), -1, true);
  }, [o]);
  const a = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ width, height, borderRadius: r, backgroundColor: colors.blob }, a, style]} />;
}

export function CardGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} style={{ width: '47%', gap: 8 }}>
          <Skeleton height={170} r={radius.lg} />
          <Skeleton width="80%" />
          <Skeleton width="50%" />
        </View>
      ))}
    </View>
  );
}
