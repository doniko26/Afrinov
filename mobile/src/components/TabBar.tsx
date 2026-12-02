import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useQuery } from '@tanstack/react-query';
import { Notifications } from '@/api/endpoints';
import { useAuth } from '@/store/auth';
import { useT } from '@/i18n';
import { colors, fonts } from '@/theme';
import type { IconName } from '@/utils/icons';
import { AppText } from '@/components/ui';

const ICONS: Record<string, IconName> = {
  index: 'home',
  search: 'magnify',
  publish: 'plus-box',
  messages: 'message-text',
  account: 'account',
};
const LABELS = { index: 'tabs.home', search: 'tabs.search', publish: 'tabs.publish', messages: 'tabs.messages', account: 'tabs.account' } as const;

function TabIcon({ name, focused }: { name: IconName; focused: boolean }) {
  const style = useAnimatedStyle(() => ({
    transform: [{ scale: withSpring(focused ? 1.06 : 1, { damping: 14 }) }, { translateY: withSpring(focused ? -1 : 0) }],
  }));
  const pill = useAnimatedStyle(() => ({
    opacity: withTiming(focused ? 1 : 0, { duration: 180 }),
    transform: [{ scaleX: withSpring(focused ? 1 : 0.4, { damping: 14 }) }],
  }));
  return (
    <View style={{ width: 56, height: 32, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[{ position: 'absolute', width: 56, height: 32, borderRadius: 16, backgroundColor: colors.primarySoft }, pill]} />
      <Animated.View style={style}>
        <MaterialCommunityIcons name={name} size={26} color={focused ? colors.primary : colors.muted} />
      </Animated.View>
    </View>
  );
}

/**
 * Bouton d'onglet : le Pressable lui-même occupe 1/5 de la largeur (flex: 1), ce qui garantit des onglets équidistants.
 * (Avec PressableScale le style était posé sur la vue interne : les onglets prenaient la largeur de leur contenu.)
 */
function TabButton({ children, onPress, focused, label, a11yLabel }: { children: ReactNode; onPress: () => void; focused: boolean; label: string; a11yLabel?: string }) {
  const scale = useSharedValue(1);
  const press = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={a11yLabel ?? label}
      onPressIn={() => { scale.value = withSpring(0.9, { damping: 18, stiffness: 320 }); }}
      onPressOut={() => { scale.value = withSpring(1, { damping: 14, stiffness: 260 }); }}
      onPress={() => {
        void Haptics.selectionAsync().catch(() => undefined);
        onPress();
      }}
      style={{ flex: 1, flexBasis: 0, minWidth: 0, minHeight: 52 }}
    >
      <Animated.View style={[{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 }, press]}>{children}</Animated.View>
    </Pressable>
  );
}

/** Barre d'onglets blanche : icônes pleines grises, onglet actif indigo, libellés Nunito. */
export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { t } = useT();
  const authed = useAuth((s) => s.status === 'authed');
  const unread = useQuery({ queryKey: ['unread'], queryFn: Notifications.unread, enabled: authed, refetchInterval: 60_000 });

  return (
    <View
      style={{
        flexDirection: 'row',
        backgroundColor: colors.white,
        borderTopWidth: 1,
        borderTopColor: colors.border,
        paddingTop: 6,
        paddingHorizontal: 4,
        paddingBottom: Math.max(insets.bottom, 8),
        // hauteur minimale garantie : la barre (Accueil, Recherche, Publier, Messages, Compte) ne doit jamais s'écraser
        minHeight: 64 + Math.max(insets.bottom, 8),
        flexShrink: 0,
        zIndex: 10,
        elevation: 8,
      }}
    >
      {state.routes.map((route, index) => {
        const focused = index === state.index;
        const options = descriptors[route.key]?.options;
        const badge = route.name === 'messages' ? unread.data?.messages : route.name === 'account' ? unread.data?.notifications : 0;
        const label = t(LABELS[route.name as keyof typeof LABELS] ?? 'tabs.home');
        return (
          <TabButton
            key={route.key}
            focused={focused}
            label={label}
            a11yLabel={options?.tabBarAccessibilityLabel}
            onPress={() => {
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) navigateToTab(route.key);
            }}
          >
            <View>
              <TabIcon name={ICONS[route.name] ?? 'circle'} focused={focused} />
              {badge ? (
                <View style={{ position: 'absolute', top: -2, right: 8, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderWidth: 2, borderColor: colors.white }}>
                  <AppText variant="tiny" color={colors.white} style={{ fontSize: 10 }}>{badge > 99 ? '99+' : badge}</AppText>
                </View>
              ) : null}
            </View>
            <AppText
              variant="caption"
              color={focused ? colors.primary : colors.muted}
              style={{ fontFamily: focused ? fonts.bold : fonts.semibold, fontSize: 11, lineHeight: 14, textAlign: 'center', width: '100%', paddingHorizontal: 1 }}
              numberOfLines={1}
              allowFontScaling={false}
            >
              {label}
            </AppText>
          </TabButton>
        );
      })}
    </View>
  );
}
