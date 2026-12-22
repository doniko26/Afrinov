import { useEffect } from 'react';
import { View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useT } from '@/i18n';
import { colors, fonts, radius } from '@/theme';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

export const PIN_LENGTH = 6;

function Dot({ filled }: { filled: boolean }) {
  const scale = useSharedValue(1);
  useEffect(() => {
    if (filled) scale.value = withSequence(withTiming(1.35, { duration: 90 }), withSpring(1));
  }, [filled, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View
      style={[
        { width: 15, height: 15, borderRadius: 8, borderWidth: 2, borderColor: filled ? colors.primary : colors.borderStrong, backgroundColor: filled ? colors.primary : colors.white },
        style,
      ]}
    />
  );
}

function Key({ label, icon, onPress, disabled, a11y }: { label?: string; icon?: 'backspace-outline'; onPress?: () => void; disabled?: boolean; a11y: string }) {
  if (!label && !icon) return <View style={{ flex: 1, height: 54 }} />;
  return (
    <View style={{ flex: 1, height: 54 }}>
      <PressableScale onPress={disabled ? undefined : onPress} haptic scaleTo={0.9} accessibilityRole="button" accessibilityLabel={a11y} style={{ flex: 1 }}>
        <View style={{ flex: 1, borderRadius: radius.lg, backgroundColor: label ? colors.bg : 'transparent', alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.45 : 1 }}>
          {label ? <AppText style={{ fontFamily: fonts.bold, fontSize: 22, lineHeight: 28, color: colors.inkStrong }}>{label}</AppText> : <MaterialCommunityIcons name={icon!} size={24} color={colors.ink} />}
        </View>
      </PressableScale>
    </View>
  );
}

/**
 * Code secret à 6 chiffres : six pastilles qui se remplissent et un clavier numérique à l'écran.
 * Pas de champ de saisie système : aucun clavier tiers, aucune suggestion, aucun historique ne voit le code.
 * `shake` change à chaque erreur : les pastilles tremblent.
 */
export function PinPad({ value, onChange, shake = 0, disabled }: { value: string; onChange: (pin: string) => void; shake?: number; disabled?: boolean }) {
  const { t } = useT();
  const x = useSharedValue(0);
  useEffect(() => {
    if (shake > 0) x.value = withSequence(withTiming(-10, { duration: 50 }), withTiming(10, { duration: 70 }), withTiming(-8, { duration: 60 }), withTiming(8, { duration: 60 }), withTiming(0, { duration: 50 }));
  }, [shake, x]);
  const row = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  const press = (digit: string) => {
    if (disabled || value.length >= PIN_LENGTH) return;
    onChange(value + digit);
  };
  const rows = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9']];
  return (
    <View style={{ gap: 18, alignItems: 'center' }}>
      <Animated.View style={[{ flexDirection: 'row', gap: 14, height: 24, alignItems: 'center', justifyContent: 'center' }, row]} accessibilityLabel={t('pinAuth.digitsEntered', { n: value.length })}>
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <Dot key={i} filled={i < value.length} />
        ))}
      </Animated.View>
      <View style={{ maxWidth: 320, width: '100%', gap: 8, alignSelf: 'center' }}>
        {rows.map((r) => (
          <View key={r[0]} style={{ flexDirection: 'row', gap: 8 }}>
            {r.map((d) => (
              <Key key={d} label={d} a11y={d} disabled={disabled} onPress={() => press(d)} />
            ))}
          </View>
        ))}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Key a11y="" />
          <Key label="0" a11y="0" disabled={disabled} onPress={() => press('0')} />
          <Key icon="backspace-outline" a11y={t('pinAuth.erase')} disabled={disabled || !value.length} onPress={() => onChange(value.slice(0, -1))} />
        </View>
      </View>
    </View>
  );
}
