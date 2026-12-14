import { ReactNode } from 'react';
import { Pressable, PressableProps, StyleProp, StyleSheet, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';

interface Props extends Omit<PressableProps, 'style' | 'children'> {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  scaleTo?: number;
  haptic?: boolean;
}

/** Pressable avec léger "rebond" (micro-animation sur toutes les cartes et boutons). */
export function PressableScale({ style, children, scaleTo = 0.96, haptic, onPressIn, onPressOut, onPress, ...rest }: Props) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  // le partage de largeur doit s'appliquer au conteneur tactile, sinon « flex: 1 » est sans effet dans une rangée
  const { flex, flexGrow, flexShrink, flexBasis } = StyleSheet.flatten(style) ?? {};
  return (
    <Pressable
      {...rest}
      style={{ flex, flexGrow, flexShrink, flexBasis }}
      onPressIn={(e) => {
        scale.value = withSpring(scaleTo, { damping: 18, stiffness: 320 });
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.value = withSpring(1, { damping: 14, stiffness: 260 });
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (haptic) void Haptics.selectionAsync().catch(() => undefined);
        onPress?.(e);
      }}
    >
      <Animated.View style={[style, animated]}>{children}</Animated.View>
    </Pressable>
  );
}
