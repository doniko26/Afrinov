import { View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors } from '@/theme';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

export function Stars({ value, count, size = 16, showValue = true }: { value: number; count?: number; size?: number; showValue?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <MaterialCommunityIcons key={i} name={value >= i ? 'star' : value >= i - 0.5 ? 'star-half-full' : 'star-outline'} size={size} color={colors.yellow} />
      ))}
      {showValue && count !== undefined ? (
        <AppText variant="caption" color={colors.inkSoft} numberOfLines={1} style={{ marginLeft: 4 }}>
          {count > 0 ? `${value.toFixed(1)} (${count})` : '—'}
        </AppText>
      ) : null}
    </View>
  );
}

export function StarInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <PressableScale key={i} onPress={() => onChange(i)} haptic scaleTo={0.8} accessibilityRole="button" accessibilityLabel={`${i}`}>
          <MaterialCommunityIcons name={value >= i ? 'star' : 'star-outline'} size={46} color={colors.yellow} />
        </PressableScale>
      ))}
    </View>
  );
}
