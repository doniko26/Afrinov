import { View } from 'react-native';
import { colors } from '@/theme';
import { AppText } from './AppText';

export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
      <AppText variant="h1" style={{ fontSize: 23 }}>{title}</AppText>
      {action ? (
        <AppText variant="bodyStrong" color={colors.primaryDark} onPress={onAction} suppressHighlighting>
          {action}
        </AppText>
      ) : null}
    </View>
  );
}
