import { useEffect } from 'react';
import { Pressable } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { colors, shadow } from '@/theme';

/** Interrupteur vert olive animé. */
export function Toggle({ value, onChange, disabled }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const p = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    p.value = withTiming(value ? 1 : 0, { duration: 180 });
  }, [value, p]);
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(p.value, [0, 1], [colors.segment, colors.toggle]) }));
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: withSpring(p.value * 22, { damping: 16 }) }] }));
  return (
    <Pressable
      disabled={disabled}
      onPress={() => {
        void Haptics.selectionAsync().catch(() => undefined);
        onChange(!value);
      }}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      hitSlop={8}
      style={{ opacity: disabled ? 0.5 : 1 }}
    >
      <Animated.View style={[{ width: 56, height: 34, borderRadius: 17, padding: 3, justifyContent: 'center' }, track]}>
        <Animated.View style={[{ width: 28, height: 28, borderRadius: 14, backgroundColor: colors.white }, shadow.soft, knob]} />
      </Animated.View>
    </Pressable>
  );
}
