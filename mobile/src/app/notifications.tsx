import { View } from 'react-native';
import { router } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Notifications } from '@/api/endpoints';
import type { AppNotification } from '@/api/types';
import { useT } from '@/i18n';
import { colors, radius, shadow } from '@/theme';
import { timeAgo } from '@/utils/format';
import type { IconName } from '@/utils/icons';
import { AppText, EmptyState, Header, PressableScale, Screen } from '@/components/ui';
import { hrefFromData, type PushData } from '@/notifications/push';
import { PushBanner } from '@/components/PushBanner';

const ICONS: Record<string, [IconName, string]> = {
  MESSAGE: ['message-text-outline', colors.primary],
  OFFER: ['cash-multiple', colors.successDark],
  ORDER: ['shopping-outline', colors.successDark],
  DELIVERY: ['moped-outline', '#C98A12'],
  REVIEW: ['star-outline', colors.warning],
  LISTING: ['view-grid-outline', colors.primary],
  ACCOUNT: ['account-alert-outline', colors.dangerDark],
  PROMOTION: ['rocket-launch-outline', colors.primary],
  JOB_APPLICATION: ['briefcase-outline', colors.navy],
  SAVED_SEARCH: ['bell-ring-outline', colors.coral],
  PRO_REQUEST: ['account-hard-hat-outline', colors.primaryDark],
  SYSTEM: ['information-outline', colors.navy],
};

/** Ouvre l'écran lié à la notification (annonce, conversation, commande, livraison). */
function open(n: AppNotification) {
  const href = hrefFromData((n.data ?? {}) as PushData);
  if (href) router.push(href);
}

export default function NotificationsScreen() {
  const { t, lang } = useT();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['notifications'], queryFn: () => Notifications.list(1) });
  const readAll = async () => {
    await Notifications.readAll();
    void q.refetch();
    void qc.invalidateQueries({ queryKey: ['unread'] });
  };
  return (
    <Screen
      header={<Header back title={t('notifications.title')} right={<MaterialCommunityIcons name="check-all" size={26} color={colors.primary} onPress={readAll} accessibilityLabel={t('notifications.markAll')} />} />}
      onRefresh={() => q.refetch()}
      refreshing={q.isRefetching}
    >
      <PushBanner />
      {q.data && !q.data.items.length ? <EmptyState kind="notifications" title={t('notifications.emptyTitle')} body={t('notifications.emptyBody')} /> : null}
      {(q.data?.items ?? []).map((n, i) => {
        const [icon, color] = ICONS[n.type] ?? ICONS.SYSTEM;
        return (
          <Animated.View key={n.id} entering={FadeInDown.delay(Math.min(i, 10) * 35)}>
            <PressableScale
              scaleTo={0.98}
              onPress={async () => {
                if (!n.readAt) {
                  await Notifications.read(n.id).catch(() => undefined);
                  void q.refetch();
                  void qc.invalidateQueries({ queryKey: ['unread'] });
                }
                open(n);
              }}
              style={[{ flexDirection: 'row', gap: 12, backgroundColor: n.readAt ? colors.white : colors.primarySoft, borderRadius: radius.lg, padding: 14 }, shadow.soft]}
            >
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
                <MaterialCommunityIcons name={icon} size={24} color={color} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <AppText variant="bodyStrong">{n.title}</AppText>
                <AppText variant="small" color={colors.ink}>{n.body}</AppText>
                <AppText variant="caption">{timeAgo(lang, n.createdAt)}</AppText>
              </View>
              {!n.readAt ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary, marginTop: 6 }} /> : null}
            </PressableScale>
          </Animated.View>
        );
      })}
    </Screen>
  );
}
