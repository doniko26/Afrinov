import { ActivityIndicator, StyleProp, View, ViewStyle } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors, radius, shadow } from '@/theme';
import type { IconName } from '@/utils/icons';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

type Variant = 'primary' | 'secondary' | 'indigo' | 'ghost' | 'danger' | 'soft';

interface Props {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  small?: boolean;
  /** texte réduit : deux boutons côte à côte dans une barre du bas, sans « … » */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
  full?: boolean;
}

const PALETTE: Record<Variant, { bg: string; fg: string; border?: string; shadow: boolean }> = {
  primary: { bg: colors.success, fg: colors.white, shadow: true }, // pilule verte "Faire une facture"
  secondary: { bg: colors.white, fg: colors.success, shadow: true }, // pilule blanche texte vert
  indigo: { bg: colors.primary, fg: colors.white, shadow: true },
  ghost: { bg: 'transparent', fg: colors.ink, shadow: false },
  danger: { bg: colors.dangerSoft, fg: colors.dangerDark, shadow: false },
  soft: { bg: colors.primarySoft, fg: colors.primaryDark, shadow: false },
};

export function Button({ label, onPress, variant = 'primary', icon, loading, disabled, small, compact, style, full = true }: Props) {
  const p = PALETTE[variant];
  const inactive = disabled || loading;
  // libellé long (montant, statut…) : police plus petite et deux lignes possibles, jamais « … »
  const long = full && label.length > 22;
  const height = small ? 42 : compact ? 50 : 54;
  return (
    <PressableScale
      onPress={inactive ? undefined : onPress}
      haptic
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={[
        {
          minHeight: height,
          height: long ? undefined : height,
          paddingVertical: long ? 6 : 0,
          paddingHorizontal: compact || long ? 12 : small ? 16 : 24,
          borderRadius: radius.pill,
          backgroundColor: p.bg,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: compact ? 6 : 8,
          opacity: disabled ? 0.5 : 1,
          alignSelf: full ? 'stretch' : 'flex-start',
          borderWidth: p.border ? 1 : 0,
          borderColor: p.border,
        },
        p.shadow ? shadow.button : null,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={p.fg} />
      ) : (
        <>
          {icon ? <MaterialCommunityIcons name={icon} size={small || compact ? 18 : 21} color={p.fg} /> : null}
          {/* le libellé rétrécit au lieu d'être coupé */}
          <AppText
            variant={small ? 'smallStrong' : 'title'}
            color={p.fg}
            numberOfLines={long ? 2 : 1}
            adjustsFontSizeToFit={full}
            minimumFontScale={0.7}
            maxFontSizeMultiplier={1.15}
            style={[{ fontFamily: 'Nunito_800ExtraBold', flexShrink: 1, textAlign: 'center' }, compact || (long && !small) ? { fontSize: 15, lineHeight: 20 } : null]}
          >
            {label}
          </AppText>
        </>
      )}
    </PressableScale>
  );
}

/** Bouton rond (icône seule) — favoris, partage, retour sur photo… */
export function IconButton({
  icon, onPress, color = colors.ink, bg = colors.white, size = 44, badge, accessibilityLabel,
}: { icon: IconName; onPress?: () => void; color?: string; bg?: string; size?: number; badge?: number; accessibilityLabel?: string }) {
  return (
    <PressableScale
      onPress={onPress}
      haptic
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' },
      // pas d'ombre sur un fond translucide : Android la dessine à travers le bouton (octogone visible)
      bg !== 'transparent' && !bg.startsWith('rgba') ? shadow.soft : null]}
    >
      <MaterialCommunityIcons name={icon} size={size * 0.5} color={color} />
      {badge ? (
        <View style={{ position: 'absolute', top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
          <AppText variant="tiny" color={colors.white}>{badge > 99 ? '99+' : badge}</AppText>
        </View>
      ) : null}
    </PressableScale>
  );
}
