import { View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors, radius } from '@/theme';
import type { IconName } from '@/utils/icons';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

export function Chip({ label, selected, onPress, icon, onRemove, fill }: { label: string; selected?: boolean; onPress?: () => void; icon?: IconName; onRemove?: () => void; /** part de la ligne occupée : les pastilles d'une rangée se partagent la largeur */ fill?: number }) {
  const chip = (
    <PressableScale
      onPress={onPress}
      haptic
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingHorizontal: fill ? 8 : 14,
        height: 40,
        borderRadius: radius.pill,
        backgroundColor: selected ? colors.primarySoft : colors.white,
        borderWidth: 1.5,
        borderColor: selected ? colors.primary : colors.borderStrong,
      }}
    >
      {icon ? <MaterialCommunityIcons name={icon} size={18} color={selected ? colors.primaryDark : colors.inkSoft} /> : null}
      <AppText
        variant="smallStrong"
        color={selected ? colors.primaryDark : colors.ink}
        numberOfLines={fill ? 1 : undefined}
        adjustsFontSizeToFit={Boolean(fill)}
        minimumFontScale={0.8}
        maxFontSizeMultiplier={fill ? 1.15 : 1.35}
        style={fill ? { flexShrink: 1, fontSize: 13.5 } : undefined}
      >
        {label}
      </AppText>
      {onRemove ? <MaterialCommunityIcons name="close" size={16} color={colors.primaryDark} onPress={onRemove} /> : null}
    </PressableScale>
  );
  return fill ? <View style={{ flexGrow: fill, flexShrink: 1 }}>{chip}</View> : chip;
}

/** Petite étiquette colorée (statuts, badges). */
export function Pill({ label, color = colors.primaryDark, bg = colors.primarySoft, icon }: { label: string; color?: string; bg?: string; icon?: IconName }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: bg, alignSelf: 'flex-start' }}>
      {icon ? <MaterialCommunityIcons name={icon} size={13} color={color} /> : null}
      <AppText variant="tiny" color={color}>{label}</AppText>
    </View>
  );
}
