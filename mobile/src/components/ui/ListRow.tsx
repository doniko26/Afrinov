import { ReactNode } from 'react';
import { View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors } from '@/theme';
import type { IconName } from '@/utils/icons';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

interface Props {
  title: string;
  subtitle?: string;
  icon?: IconName;
  iconColor?: string;
  iconBg?: string;
  left?: ReactNode;
  right?: ReactNode;
  chevron?: boolean;
  onPress?: () => void;
  divider?: boolean;
  danger?: boolean;
  badge?: number;
  compact?: boolean;
}

/** Ligne cliquable des écrans de paramètres (titre gras + chevron). */
export function ListRow({ title, subtitle, icon, iconColor = colors.primary, iconBg = colors.primarySoft, left, right, chevron = true, onPress, divider = true, danger, badge, compact }: Props) {
  const content = (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: compact ? 8 : 11, gap: 12, borderBottomWidth: divider ? 1 : 0, borderBottomColor: colors.border }}>
      {left ??
        (icon ? (
          <View style={{ width: compact ? 34 : 38, height: compact ? 34 : 38, borderRadius: compact ? 17 : 19, backgroundColor: danger ? colors.dangerSoft : iconBg, alignItems: 'center', justifyContent: 'center' }}>
            <MaterialCommunityIcons name={icon} size={22} color={danger ? colors.dangerDark : iconColor} />
          </View>
        ) : null)}
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="title" color={danger ? colors.dangerDark : colors.ink} numberOfLines={2}>
          {title}
        </AppText>
        {subtitle ? <AppText variant="small" numberOfLines={2}>{subtitle}</AppText> : null}
      </View>
      {badge ? (
        <View style={{ minWidth: 24, height: 24, borderRadius: 12, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
          <AppText variant="tiny" color={colors.white}>{badge}</AppText>
        </View>
      ) : null}
      {right}
      {chevron && onPress ? <MaterialCommunityIcons name="chevron-right" size={26} color={colors.ink} /> : null}
    </View>
  );
  if (!onPress) return content;
  return (
    <PressableScale onPress={onPress} scaleTo={0.98} accessibilityRole="button">
      {content}
    </PressableScale>
  );
}
