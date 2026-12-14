import { ReactNode } from 'react';
import { View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/theme';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

interface Props {
  title?: string;
  back?: boolean;
  /** remplace le retour par défaut (router.back) */
  onBack?: () => void;
  left?: ReactNode;
  right?: ReactNode;
  brand?: boolean; // bandeau indigo (accueil)
  transparent?: boolean;
}

/** En-tête centré façon référence : chevron à gauche, titre bleu ardoise au centre. */
export function Header({ title, back, onBack, left, right, brand, transparent }: Props) {
  const insets = useSafeAreaInsets();
  const fg = brand ? colors.white : colors.ink;
  return (
    <View
      style={{
        paddingTop: insets.top + 6,
        paddingBottom: 10,
        paddingHorizontal: 16,
        backgroundColor: transparent ? 'transparent' : brand ? colors.primary : colors.bg,
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: insets.top + 60,
      }}
    >
      <View style={{ width: 52, alignItems: 'flex-start' }}>
        {back ? (
          <PressableScale onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))} accessibilityRole="button" accessibilityLabel="back" style={{ padding: 6 }}>
            <MaterialCommunityIcons name="chevron-left" size={34} color={fg} />
          </PressableScale>
        ) : (
          left
        )}
      </View>
      <View style={{ flex: 1, alignItems: 'center', paddingHorizontal: 8 }}>
        {title ? (
          <AppText variant="h2" color={fg} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[{ fontFamily: 'Nunito_700Bold' }, title.length > 16 ? { fontSize: 18 } : null]}>
            {title}
          </AppText>
        ) : null}
      </View>
      <View style={{ minWidth: 52, alignItems: 'flex-end', flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>{right}</View>
    </View>
  );
}
