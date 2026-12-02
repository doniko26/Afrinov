import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors, radius, shadow } from '@/theme';
import { useToast } from '@/store/toast';
import { AppText } from './AppText';

export function ToastHost() {
  const { message, kind, id, hide } = useToast();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(hide, 3200);
    return () => clearTimeout(t);
  }, [id, message, hide]);
  if (!message) return null;
  const tone = { success: [colors.successSoft, colors.successDark, 'check-circle'], error: [colors.dangerSoft, colors.dangerDark, 'alert-circle'], info: [colors.primarySoft, colors.primaryDark, 'information'] } as const;
  const [bg, fg, icon] = tone[kind];
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, zIndex: 999 }}>
      <Animated.View key={id} entering={FadeInUp.springify().damping(16)} exiting={FadeOutUp} style={[{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.white, borderRadius: radius.lg, padding: 14, borderLeftWidth: 6, borderLeftColor: fg }, shadow.card]}>
        <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
          <MaterialCommunityIcons name={icon} size={22} color={fg} />
        </View>
        <AppText variant="bodyStrong" style={{ flex: 1 }} onPress={hide}>{message}</AppText>
      </Animated.View>
    </View>
  );
}
