import { View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useQuery } from '@tanstack/react-query';
import { Notifications } from '@/api/endpoints';
import { useAuth } from '@/store/auth';
import { useT } from '@/i18n';
import { colors, fonts } from '@/theme';
import type { IconName } from '@/utils/icons';
import { AppText, PressableScale } from '@/components/ui';

const ICONS: Record<string, IconName> = {
  index: 'home',
  search: 'magnify',
  publish: 'plus-box',
  messages: 'message-text',
  account: 'account',
};
const LABELS = { index: 'tabs.home', search: 'tabs.search', publish: 'tabs.publish', messages: 'tabs.messages', account: 'tabs.account' } as const;

function TabIcon({ name, focused }: { name: IconName; focused: boolean }) {
  const style = useAnimatedStyle(() => ({ transform: [{ scale: withSpring(focused ? 1.12 : 1, { damping: 12 }) }, { translateY: withSpring(focused ? -2 : 0) }] }));
  return (
    <Animated.View style={style}>
      <MaterialCommunityIcons name={name} size={30} color={focused ? colors.primary : colors.muted} />
    </Animated.View>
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
        paddingTop: 8,
        paddingBottom: Math.max(insets.bottom, 10),
        // hauteur minimale garantie : la barre (Accueil, Recherche, Publier, Messages, Compte) ne doit jamais s'écraser
        minHeight: 62 + Math.max(insets.bottom, 10),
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
          <PressableScale
            key={route.key}
            haptic
            scaleTo={0.9}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={options?.tabBarAccessibilityLabel ?? label}
            onPress={() => {
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) navigateToTab(route.key);
            }}
            style={{ flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 2 }}
          >
            <View>
              <TabIcon name={ICONS[route.name] ?? 'circle'} focused={focused} />
              {badge ? (
                <View style={{ position: 'absolute', top: -3, right: -10, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderWidth: 2, borderColor: colors.white }}>
                  <AppText variant="tiny" color={colors.white} style={{ fontSize: 10 }}>{badge > 99 ? '99+' : badge}</AppText>
                </View>
              ) : null}
            </View>
            <AppText
              variant="caption"
              color={focused ? colors.ink : colors.muted}
              style={{ fontFamily: focused ? fonts.bold : fonts.semibold, fontSize: 12, paddingHorizontal: 2 }}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {label}
            </AppText>
          </PressableScale>
        );
      })}
    </View>
  );
}
