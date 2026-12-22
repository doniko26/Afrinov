import { useEffect } from 'react';
import { View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { Easing, FadeInDown, ZoomIn, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { colors, shadow } from '@/theme';
import { AppText } from '@/components/ui';

export const WHATSAPP = '#25D366';

/** Une bulle de message qui voyage du téléphone vers WhatsApp. */
export function Flight({ done }: { done: boolean }) {
  const x = useSharedValue(0);
  useEffect(() => {
    x.value = withRepeat(withSequence(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.cubic) }), withDelay(350, withTiming(0, { duration: 0 }))), -1);
  }, [x]);
  const bubble = useAnimatedStyle(() => ({
    opacity: x.value < 0.08 || x.value > 0.92 ? 0 : 1,
    transform: [{ translateX: -34 + x.value * 68 }, { translateY: -Math.sin(x.value * Math.PI) * 16 }],
  }));
  const circle = [{ width: 64, height: 64, borderRadius: 32, alignItems: 'center' as const, justifyContent: 'center' as const }, shadow.soft];
  if (done) {
    return (
      <Animated.View entering={ZoomIn.springify().damping(9)} style={{ alignItems: 'center', paddingVertical: 8 }}>
        <View style={[circle, { width: 104, height: 104, borderRadius: 52, backgroundColor: WHATSAPP }]}>
          <MaterialCommunityIcons name="check-bold" size={56} color={colors.white} />
        </View>
      </Animated.View>
    );
  }
  return (
    <Animated.View entering={ZoomIn.springify()} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 4 }}>
      <View style={[circle, { backgroundColor: colors.white }]}>
        <MaterialCommunityIcons name="cellphone" size={32} color={colors.primary} />
      </View>
      <View style={{ width: 92, height: 40, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ position: 'absolute', left: 4, right: 4, height: 2, borderRadius: 1, backgroundColor: colors.borderStrong }} />
        <Animated.View style={bubble}>
          <MaterialCommunityIcons name="message-text" size={26} color={WHATSAPP} />
        </Animated.View>
      </View>
      <View style={[circle, { backgroundColor: WHATSAPP }]}>
        <MaterialCommunityIcons name="whatsapp" size={36} color={colors.white} />
      </View>
    </Animated.View>
  );
}

export function Dot({ delay }: { delay: number }) {
  const o = useSharedValue(0.25);
  useEffect(() => {
    o.value = withDelay(delay, withRepeat(withSequence(withTiming(1, { duration: 450 }), withTiming(0.25, { duration: 450 })), -1));
  }, [o, delay]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ width: 8, height: 8, borderRadius: 4, backgroundColor: WHATSAPP }, style]} />;
}

export function Step({ n, text }: { n: number; text: string }) {
  return (
    <Animated.View entering={FadeInDown.delay(n * 70).springify()} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
      <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <AppText variant="smallStrong" color={colors.primaryDark}>{n}</AppText>
      </View>
      <AppText variant="small" style={{ flex: 1 }}>{text}</AppText>
    </Animated.View>
  );
}
