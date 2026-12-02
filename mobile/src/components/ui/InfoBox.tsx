import { View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors, radius } from '@/theme';
import type { IconName } from '@/utils/icons';
import { AppText } from './AppText';

/** Encadré d'information gris-bleu avec pastille "i". */
export function InfoBox({ text, icon = 'information', tone = 'info' }: { text: string; icon?: IconName; tone?: 'info' | 'warning' | 'success' }) {
  const palette = {
    info: { bg: colors.info, fg: colors.ink, ic: colors.navy },
    warning: { bg: colors.warningSoft, fg: colors.inkStrong, ic: colors.warning },
    success: { bg: colors.successSoft, fg: colors.inkStrong, ic: colors.successDark },
  }[tone];
  return (
    <View style={{ flexDirection: 'row', gap: 12, backgroundColor: palette.bg, borderRadius: radius.lg, padding: 16, alignItems: 'flex-start' }}>
      <MaterialCommunityIcons name={icon} size={26} color={palette.ic} />
      <AppText variant="bodyStrong" color={palette.fg} style={{ flex: 1 }}>{text}</AppText>
    </View>
  );
}
