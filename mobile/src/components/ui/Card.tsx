import { ReactNode } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { colors, radius, shadow } from '@/theme';

interface Props {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
  delay?: number;
  animated?: boolean;
}

/** Carte blanche très arrondie à ombre douce (signature visuelle de l'app). */
export function Card({ children, style, padded = true, delay = 0, animated = true }: Props) {
  const base: StyleProp<ViewStyle> = [
    { backgroundColor: colors.card, borderRadius: radius.lg, padding: padded ? 18 : 0, overflow: 'visible' },
    shadow.card,
    style,
  ];
  if (!animated) return <View style={base}>{children}</View>;
  return (
    <Animated.View entering={FadeInDown.delay(delay).springify().damping(18)} style={base}>
      {children}
    </Animated.View>
  );
}
