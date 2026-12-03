import { ReactNode } from 'react';
import { KeyboardAvoidingView, RefreshControl, ScrollView, StyleProp, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/theme';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';

interface Props {
  children: ReactNode;
  header?: ReactNode;
  footer?: ReactNode;
  scroll?: boolean;
  bg?: string;
  contentStyle?: StyleProp<ViewStyle>;
  refreshing?: boolean;
  onRefresh?: () => void;
  keyboard?: boolean;
}

export function Screen({ children, header, footer, scroll = true, bg = colors.bg, contentStyle, refreshing, onRefresh, keyboard }: Props) {
  const insets = useSafeAreaInsets();
  const kbOpen = useKeyboardVisible();
  // les écrans à défilement peuvent contenir des champs : on les protège du clavier par défaut
  const avoidKeyboard = keyboard ?? scroll;
  const body = scroll ? (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      contentContainerStyle={[{ padding: 16, paddingBottom: (footer ? 16 : kbOpen ? 0 : insets.bottom) + 28, gap: 16 }, contentStyle]}
      refreshControl={onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} /> : undefined}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[{ flex: 1 }, contentStyle]}>{children}</View>
  );
  const content = (
    <View style={{ flex: 1, backgroundColor: bg }}>
      {header}
      {body}
      {footer ? (
        <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: (kbOpen ? 0 : insets.bottom) + 12, backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.border }}>
          {footer}
        </View>
      ) : null}
    </View>
  );
  if (!avoidKeyboard) return content;
  // Android en plein écran (edge-to-edge) ne redimensionne plus la fenêtre : le « padding » est indispensable sur les deux plateformes
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      {content}
    </KeyboardAvoidingView>
  );
}
