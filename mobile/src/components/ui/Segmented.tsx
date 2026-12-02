import { useEffect, useState } from 'react';
import { LayoutChangeEvent, Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { colors, radius } from '@/theme';
import { AppText } from './AppText';

interface Props<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}

/** Contrôle segmenté avec pastille grise animée (style "Rapide | Complet | Électronique"). */
export function Segmented<T extends string>({ options, value, onChange }: Props<T>) {
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const x = useSharedValue(0);
  const segment = width / options.length;
  useEffect(() => {
    x.value = withSpring(index * segment, { damping: 18, stiffness: 220 });
  }, [index, segment, x]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width - 8)}
      style={{ flexDirection: 'row', backgroundColor: colors.white, borderRadius: radius.pill, padding: 4, borderWidth: 1, borderColor: colors.border }}
    >
      {width > 0 ? (
        <Animated.View style={[{ position: 'absolute', top: 4, left: 4, bottom: 4, width: segment, borderRadius: radius.pill, backgroundColor: colors.segment }, pill]} />
      ) : null}
      {options.map((o) => (
        <Pressable key={o.value} onPress={() => onChange(o.value)} style={{ flex: 1, paddingVertical: 11, alignItems: 'center' }} accessibilityRole="tab" accessibilityState={{ selected: o.value === value }}>
          <AppText variant="bodyStrong" color={o.value === value ? colors.inkStrong : colors.inkSoft} numberOfLines={1}>
            {o.label}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}
