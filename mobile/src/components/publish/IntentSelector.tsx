import { View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ListingType } from '@/api/types';
import { useT } from '@/i18n';
import { colors, radius, shadow } from '@/theme';
import { AppText, Chip, PressableScale } from '@/components/ui';

interface Props {
  /** Types autorisés par la catégorie, dans l'ordre de la base. */
  types: ListingType[];
  value: ListingType | null;
  onChange: (type: ListingType) => void;
}

/**
 * Première question du dépôt d'annonce : « Je propose » ou « Je cherche ».
 * Les catégories sans demande (emploi, location de véhicules…) gardent de simples pastilles.
 */
export function IntentSelector({ types, value, onChange }: Props) {
  const { t, te } = useT();
  const offers = types.filter((x) => x !== 'WANTED');
  const canSeek = types.includes('WANTED');

  const chips = (list: ListingType[]) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {list.map((ty) => (
        <Chip key={ty} label={te(`listingType.${ty}`)} selected={value === ty} onPress={() => onChange(ty)} />
      ))}
    </View>
  );

  if (!canSeek || !offers.length) {
    return (
      <View style={{ gap: 10 }}>
        <AppText variant="title">{t('publish.chooseType')}</AppText>
        {chips(types)}
      </View>
    );
  }

  const seeking = value === 'WANTED';
  const options = [
    { key: 'offer', icon: 'tag-plus-outline', title: t('publish.iOffer'), hint: t('publish.iOfferHint'), selected: !seeking, onPress: () => (seeking || !value ? onChange(offers[0]) : undefined) },
    { key: 'seek', icon: 'magnify', title: t('publish.iSeek'), hint: t('publish.iSeekHint'), selected: seeking, onPress: () => onChange('WANTED') },
  ] as const;

  return (
    <View style={{ gap: 12 }}>
      <AppText variant="title">{t('publish.chooseType')}</AppText>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {options.map((o) => (
          <View key={o.key} style={{ flex: 1 }}>
            <PressableScale
              haptic
              onPress={o.onPress}
              accessibilityRole="radio"
              accessibilityState={{ selected: o.selected }}
              style={[{ minHeight: 150, borderRadius: radius.lg, borderWidth: 2, borderColor: o.selected ? colors.primary : colors.border, backgroundColor: o.selected ? colors.primarySoft : colors.white, padding: 14, gap: 8 }, shadow.soft]}
            >
              <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: o.selected ? colors.primary : colors.blob }}>
                <MaterialCommunityIcons name={o.icon} size={24} color={o.selected ? colors.white : colors.ink} />
              </View>
              <AppText variant="bodyStrong" color={colors.inkStrong}>{o.title}</AppText>
              <AppText variant="caption" color={colors.inkSoft}>{o.hint}</AppText>
              {o.selected ? (
                <Animated.View entering={ZoomIn.springify()} style={{ position: 'absolute', top: 10, right: 10 }}>
                  <MaterialCommunityIcons name="check-circle" size={22} color={colors.primary} />
                </Animated.View>
              ) : null}
            </PressableScale>
          </View>
        ))}
      </View>
      {!seeking && offers.length > 1 ? chips(offers) : null}
    </View>
  );
}
