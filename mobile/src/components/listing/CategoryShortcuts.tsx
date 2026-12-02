import { View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { ZoomIn } from 'react-native-reanimated';
import type { CategoryNode } from '@/api/types';
import { colors } from '@/theme';
import { categoryIcon } from '@/utils/icons';
import { AppText, Card, PressableScale } from '@/components/ui';

/** Carte "Raccourcis" : grands cercles bleu marine + libellés sur deux lignes. */
export function CategoryShortcuts({ categories, onSelect, title }: { categories: CategoryNode[]; onSelect: (c: CategoryNode) => void; title?: string }) {
  return (
    <Card style={{ paddingVertical: 20, paddingHorizontal: 8 }}>
      {title ? <AppText variant="title" style={{ paddingHorizontal: 10, marginBottom: 6 }}>{title}</AppText> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 18 }}>
        {categories.map((c, i) => (
          <Animated.View key={c.id} entering={ZoomIn.delay(i * 40).springify()} style={{ width: '25%', alignItems: 'center' }}>
            <PressableScale onPress={() => onSelect(c)} haptic style={{ alignItems: 'center', gap: 8 }} accessibilityRole="button" accessibilityLabel={c.name}>
              <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: c.color ?? colors.primaryTint }}>
                <MaterialCommunityIcons name={categoryIcon(c.icon)} size={28} color={colors.white} />
              </View>
              <AppText variant="smallStrong" center numberOfLines={2} style={{ fontSize: 13, lineHeight: 16, maxWidth: 84 }}>{c.name}</AppText>
            </PressableScale>
          </Animated.View>
        ))}
      </View>
    </Card>
  );
}
