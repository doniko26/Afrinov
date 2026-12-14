import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming, ZoomIn } from 'react-native-reanimated';
import { useT } from '@/i18n';
import { colors, radius } from '@/theme';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';
import { Sheet } from './Sheet';
import { Button } from './Button';
import { InfoBox } from './InfoBox';

/** Vert foncé : le libellé reste lisible sur le fond vert pâle, même en petit. */
const INK = '#2E7A3E';

/** Onde discrète derrière l'icône : attire l'œil deux fois puis s'arrête. */
function Ripple({ size }: { size: number }) {
  const v = useSharedValue(0);
  useEffect(() => {
    v.value = withDelay(500, withRepeat(withTiming(1, { duration: 1300 }), 2, false));
  }, [v]);
  const style = useAnimatedStyle(() => ({ opacity: v.value === 0 ? 0 : 0.45 * (1 - v.value), transform: [{ scale: 1 + v.value * 0.9 }] }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size, borderRadius: size / 2, backgroundColor: colors.success }, style]} />;
}

/**
 * Badge « Numéro vérifié ».
 * `small` pour les cartes ; `explain` ouvre une explication au toucher
 * (à ne pas utiliser à l'intérieur d'une carte déjà cliquable).
 */
export function VerifiedPhone({ small, explain }: { small?: boolean; explain?: boolean }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const dot = small ? 15 : 22;
  const badge = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: small ? 4 : 7,
        paddingLeft: 3,
        paddingRight: small ? 8 : 12,
        paddingVertical: 3,
        borderRadius: radius.pill,
        backgroundColor: colors.successSoft,
        borderWidth: small ? 0 : 1,
        borderColor: colors.success,
      }}
    >
      <View style={{ width: dot, height: dot, alignItems: 'center', justifyContent: 'center' }}>
        {small ? null : <Ripple size={dot} />}
        <Animated.View entering={ZoomIn.delay(200).springify().damping(11)} style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: colors.successDark, alignItems: 'center', justifyContent: 'center' }}>
          <MaterialCommunityIcons name="phone-check" size={small ? 10 : 14} color={colors.white} />
        </Animated.View>
      </View>
      <AppText variant={small ? 'tiny' : 'smallStrong'} color={INK} numberOfLines={1} maxFontSizeMultiplier={1.2}>{t('verified.phone')}</AppText>
      {explain && !small ? <MaterialCommunityIcons name="information-outline" size={15} color={INK} /> : null}
    </View>
  );
  if (!explain) return badge;
  return (
    <>
      <PressableScale onPress={() => setOpen(true)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('verified.phone')} style={{ alignSelf: 'flex-start' }}>
        {badge}
      </PressableScale>
      <Sheet visible={open} onClose={() => setOpen(false)} title={t('verified.phone')} footer={<Button label={t('verified.ok')} onPress={() => setOpen(false)} />}>
        <AppText variant="body">{t('verified.body')}</AppText>
        <InfoBox text={t('verified.warning')} icon="shield-alert-outline" tone="warning" />
      </Sheet>
    </>
  );
}
