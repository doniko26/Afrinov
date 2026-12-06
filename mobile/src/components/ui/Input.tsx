import { ComponentRef, ReactNode, Ref, useState } from 'react';
import { TextInput, TextInputProps, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors, fonts, radius } from '@/theme';
import type { IconName } from '@/utils/icons';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

interface Props extends Omit<TextInputProps, 'ref'> {
  inputRef?: Ref<ComponentRef<typeof TextInput>>;
  label?: string;
  hint?: string;
  error?: string | null;
  icon?: IconName;
  suffix?: ReactNode;
  required?: boolean;
  /** champ fermé : affichage seul, aucun clavier tant que l'utilisateur n'a pas appuyé sur « Modifier » */
  locked?: boolean;
  /** version resserrée (profil, formulaires longs) */
  compact?: boolean;
}

/** Champ pilule arrondi (style écran de connexion) avec libellé, aide et erreur. */
export function Input({ label, hint, error, icon, suffix, secureTextEntry, required, multiline, style, inputRef, locked, compact, ...rest }: Props) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(Boolean(secureTextEntry));
  const border = error ? colors.danger : locked ? colors.border : focused ? colors.primary : colors.borderStrong;
  return (
    <View style={{ gap: compact ? 4 : 6 }}>
      {label ? (
        <AppText variant="smallStrong">
          {label}
          {required ? <AppText variant="smallStrong" color={colors.danger}> *</AppText> : null}
        </AppText>
      ) : null}
      <View
        style={{
          flexDirection: 'row',
          alignItems: multiline ? 'flex-start' : 'center',
          borderWidth: 1.5,
          borderColor: border,
          borderRadius: multiline ? radius.md : radius.pill,
          backgroundColor: locked ? colors.bg : colors.white,
          paddingHorizontal: 18,
          minHeight: multiline ? (compact ? 84 : 120) : compact ? 48 : 56,
          gap: 10,
        }}
      >
        {icon ? <MaterialCommunityIcons name={icon} size={22} color={focused ? colors.primary : colors.muted} style={{ marginTop: multiline ? (compact ? 12 : 16) : 0 }} /> : null}
        <TextInput
          ref={inputRef}
          {...rest}
          placeholderTextColor={colors.muted}
          editable={locked ? false : rest.editable}
          focusable={locked ? false : undefined}
          pointerEvents={locked ? 'none' : undefined}
          placeholder={locked && !rest.value ? '—' : rest.placeholder}
          secureTextEntry={hidden}
          multiline={multiline}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          style={[
            { flex: 1, fontFamily: fonts.regular, fontSize: compact ? 16 : 17, color: colors.inkStrong, paddingVertical: multiline ? (compact ? 10 : 14) : 0, textAlignVertical: multiline ? 'top' : 'center', minHeight: multiline ? (compact ? 74 : 110) : undefined },
            style,
          ]}
        />
        {suffix}
        {secureTextEntry ? (
          <PressableScale onPress={() => setHidden((h) => !h)} accessibilityRole="button">
            <MaterialCommunityIcons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={22} color={colors.muted} />
          </PressableScale>
        ) : null}
      </View>
      {error ? <AppText variant="caption" color={colors.dangerDark}>{error}</AppText> : hint ? <AppText variant="caption">{hint}</AppText> : null}
    </View>
  );
}
