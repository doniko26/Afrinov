import { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors, radius } from '@/theme';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';
import { ToastHost } from './ToastHost';

interface Props {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  footer?: ReactNode;
  scroll?: boolean;
  maxHeight?: `${number}%`;
}

/** Feuille modale du bas, animée (filtres, choix de ville, offre de prix…). */
export function Sheet({ visible, onClose, title, children, footer, scroll = true, maxHeight = '88%' }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      {visible ? (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, justifyContent: 'flex-end' }}>
          <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(150)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.overlay }}>
            <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="close" />
          </Animated.View>
          <Animated.View
            entering={SlideInDown.springify().damping(20)}
            exiting={SlideOutDown.duration(180)}
            style={{ backgroundColor: colors.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight, paddingBottom: footer ? 0 : insets.bottom + 12 }}
          >
            <View style={{ alignItems: 'center', paddingTop: 10 }}>
              <View style={{ width: 44, height: 5, borderRadius: 3, backgroundColor: colors.segment }} />
            </View>
            {title ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 10, paddingBottom: 6 }}>
                <AppText variant="h2" style={{ flex: 1 }}>{title}</AppText>
                <PressableScale onPress={onClose} accessibilityRole="button" accessibilityLabel="close">
                  <MaterialCommunityIcons name="close" size={26} color={colors.ink} />
                </PressableScale>
              </View>
            ) : null}
            {scroll ? (
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 14 }} showsVerticalScrollIndicator={false}>
                {children}
              </ScrollView>
            ) : (
              <View style={{ padding: 20, gap: 14, flexShrink: 1 }}>{children}</View>
            )}
            {footer ? (
              <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: insets.bottom + 14, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.white }}>{footer}</View>
            ) : null}
          </Animated.View>
          {/* une feuille passe au-dessus de l'application : sans ceci, les confirmations et erreurs restaient cachées dessous */}
          <ToastHost />
        </KeyboardAvoidingView>
      ) : null}
    </Modal>
  );
}

/** Liste d'options dans une feuille (sélection simple). */
export function OptionList<T extends string>({ options, value, onSelect }: { options: { value: T; label: string; hint?: string }[]; value?: T | null; onSelect: (v: T) => void }) {
  return (
    <View style={{ backgroundColor: colors.white, borderRadius: radius.lg, paddingHorizontal: 16 }}>
      {options.map((o, i) => (
        <PressableScale key={o.value} onPress={() => onSelect(o.value)} scaleTo={0.98} accessibilityRole="button" accessibilityState={{ selected: o.value === value }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderBottomWidth: i < options.length - 1 ? 1 : 0, borderBottomColor: colors.border }}>
            <View style={{ flex: 1 }}>
              <AppText variant="bodyStrong">{o.label}</AppText>
              {o.hint ? <AppText variant="small">{o.hint}</AppText> : null}
            </View>
            <MaterialCommunityIcons name={o.value === value ? 'radiobox-marked' : 'radiobox-blank'} size={24} color={o.value === value ? colors.primary : colors.mutedSoft} />
          </View>
        </PressableScale>
      ))}
    </View>
  );
}
