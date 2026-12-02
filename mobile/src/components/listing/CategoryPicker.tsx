import { useState } from 'react';
import { View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeInRight } from 'react-native-reanimated';
import type { CategoryNode } from '@/api/types';
import { useCategories } from '@/hooks/useCatalog';
import { useT } from '@/i18n';
import { colors, radius } from '@/theme';
import { categoryIcon } from '@/utils/icons';
import { AppText, PressableScale, Sheet, Skeleton } from '@/components/ui';

interface Props {
  visible: boolean;
  onClose: () => void;
  onSelect: (c: CategoryNode | null) => void;
  leafOnly?: boolean; // dépôt d'annonce : sous-catégorie obligatoire
  allowAll?: boolean; // recherche : "Toutes catégories"
}

/** Sélecteur hiérarchique (comme l'écran "Catégorie" de Leboncoin). */
export function CategoryPicker({ visible, onClose, onSelect, leafOnly, allowAll }: Props) {
  const { t } = useT();
  const { data, isLoading } = useCategories();
  const [stack, setStack] = useState<CategoryNode[]>([]);
  const current = stack[stack.length - 1];
  const list = current ? current.children : data ?? [];

  const close = () => {
    setStack([]);
    onClose();
  };
  const pick = (c: CategoryNode | null) => {
    onSelect(c);
    close();
  };

  return (
    <Sheet visible={visible} onClose={close} title={current?.name ?? t('search.category')}>
      {current ? (
        <PressableScale onPress={() => setStack((s) => s.slice(0, -1))} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} accessibilityRole="button">
          <MaterialCommunityIcons name="arrow-left" size={24} color={colors.ink} />
          <AppText variant="bodyStrong">{t('common.back')}</AppText>
        </PressableScale>
      ) : null}
      {isLoading ? <Skeleton height={300} r={radius.lg} /> : null}
      <View style={{ backgroundColor: colors.white, borderRadius: radius.lg, paddingHorizontal: 16 }}>
        {allowAll || (current && !leafOnly) ? (
          <Row icon={current ? categoryIcon(current.icon) : 'dots-horizontal'} label={current ? `${t('common.all')} · ${current.name}` : t('search.allCategories')} onPress={() => pick(current ?? null)} />
        ) : null}
        {list.map((c, i) => (
          <Animated.View key={c.id} entering={FadeInRight.delay(i * 25)}>
            <Row
              icon={current ? undefined : categoryIcon(c.icon)}
              label={c.name}
              count={c.listingCount}
              chevron={c.children.length > 0}
              onPress={() => (c.children.length ? setStack((s) => [...s, c]) : pick(c))}
            />
          </Animated.View>
        ))}
      </View>
    </Sheet>
  );
}

function Row({ icon, label, onPress, chevron, count }: { icon?: ReturnType<typeof categoryIcon>; label: string; onPress: () => void; chevron?: boolean; count?: number }) {
  return (
    <PressableScale onPress={onPress} scaleTo={0.98} accessibilityRole="button">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.border }}>
        {icon ? <MaterialCommunityIcons name={icon} size={24} color={colors.ink} /> : null}
        <AppText variant="body" style={{ flex: 1, fontSize: 17 }}>{label}</AppText>
        {count ? <AppText variant="caption">{count}</AppText> : null}
        {chevron ? <MaterialCommunityIcons name="chevron-right" size={26} color={colors.ink} /> : null}
      </View>
    </PressableScale>
  );
}
