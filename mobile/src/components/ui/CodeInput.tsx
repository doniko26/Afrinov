import { ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { colors, fonts } from '@/theme';
import { AppText } from './AppText';
import { Button } from './Button';

const LENGTH = 6;

function Box({ digit, active }: { digit?: string; active: boolean }) {
  const scale = useSharedValue(1);
  useEffect(() => {
    if (digit) scale.value = withSequence(withTiming(1.12, { duration: 90 }), withSpring(1));
  }, [digit, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View
      style={[
        { flex: 1, height: 58, borderRadius: 16, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
        { borderColor: active || digit ? colors.primary : colors.borderStrong, backgroundColor: digit ? colors.bg : colors.white },
        style,
      ]}
    >
      <AppText style={{ fontFamily: fonts.extrabold, fontSize: 26, lineHeight: 32, color: colors.inkStrong }}>{digit ?? (active ? '|' : '')}</AppText>
    </Animated.View>
  );
}

/**
 * Saisie d'un code à 6 chiffres reçu par E-MAIL.
 * Android ne peut pas lire les e-mails : on ne déclare donc pas le champ comme « code SMS » (sinon le système
 * attend un SMS sans fin). À la place, le code copié dans la messagerie est repris au retour dans l'appli.
 * iOS propose lui-même le code reçu dans Mail au-dessus du clavier (textContentType).
 */
export function CodeInput({ value, onChange, autoFocus, hint }: { value: string; onChange: (code: string) => void; autoFocus?: boolean; hint?: string }) {
  const { t } = useT();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const lastPasted = useRef('');
  const change = useRef(onChange);
  change.current = onChange;

  const paste = useCallback(
    async (manual: boolean) => {
      const text = await Clipboard.getStringAsync().catch(() => '');
      const code = /\b\d{6}\b/.exec(text)?.[0];
      if (!code) {
        if (manual) toast.error(t('auth.nothingToPaste'));
        return;
      }
      // automatique : jamais deux fois le même code (chaque essai compte)
      if (!manual && code === lastPasted.current) return;
      lastPasted.current = code;
      change.current(code);
    },
    [t],
  );

  // Android : retour depuis la messagerie → le code copié est repris. (Pas sur iOS, qui demanderait une autorisation à chaque fois.)
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sub = AppState.addEventListener('change', (state) => {
      // Android n'autorise la lecture du presse-papiers qu'une fois la fenêtre redevenue active
      if (state === 'active') timer = setTimeout(() => void paste(false), 500);
    });
    return () => {
      sub.remove();
      clearTimeout(timer);
    };
  }, [paste]);

  /** Rouvre le clavier même si le champ avait gardé le focus après sa fermeture. */
  const open = () => {
    input.current?.blur();
    setTimeout(() => input.current?.focus(), 50);
  };

  return (
    <View style={{ gap: 10 }}>
      <Pressable onPress={open} accessibilityLabel={t('auth.code')}>
        <View pointerEvents="none" style={{ flexDirection: 'row', gap: 8 }}>
          {Array.from({ length: LENGTH }, (_, i) => (
            <Box key={i} digit={value[i]} active={focused && i === Math.min(value.length, LENGTH - 1)} />
          ))}
        </View>
        <TextInput
          ref={input}
          value={value}
          onChangeText={(v) => change.current(v.replace(/\D/g, '').slice(0, LENGTH))}
          keyboardType="number-pad"
          autoComplete={Platform.OS === 'ios' ? 'one-time-code' : 'off'}
          textContentType="oneTimeCode"
          importantForAutofill="no"
          autoFocus={autoFocus}
          caretHidden
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={{ position: 'absolute', width: 1, height: 1, opacity: 0.02 }}
        />
      </Pressable>
      <Button variant="ghost" small icon="content-paste" label={t('auth.pasteCode')} onPress={() => void paste(true)} />
      {Platform.OS === 'android' ? <AppText variant="caption" center>{hint ?? t('auth.copyHint')}</AppText> : null}
    </View>
  );
}
