import { FlatList, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useQuery } from '@tanstack/react-query';
import { Messaging } from '@/api/endpoints';
import type { Conversation } from '@/api/types';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { colors, radius, shadow } from '@/theme';
import { timeAgo } from '@/utils/format';
import { AppText, Avatar, EmptyState, Header, PressableScale, Screen, Skeleton } from '@/components/ui';

export default function MessagesTab() {
  const { t } = useT();
  const authed = useAuth((s) => s.status === 'authed');
  const q = useQuery({ queryKey: ['conversations'], queryFn: () => Messaging.list(1), enabled: authed });

  if (!authed) {
    return (
      <Screen header={<Header title={t('messages.title')} />}>
        <EmptyState kind="messages" title={t('messages.loginTitle')} body={t('messages.loginBody')} action={{ label: t('common.login'), onPress: () => router.push('/auth') }} />
      </Screen>
    );
  }

  return (
    <Screen header={<Header title={t('messages.title')} />} scroll={false}>
      {q.isLoading ? (
        <View style={{ padding: 16, gap: 12 }}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={84} r={radius.lg} />)}</View>
      ) : (
        <FlatList
          data={q.data?.items ?? []}
          keyExtractor={(c) => c.id}
          contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32, flexGrow: 1 }}
          refreshing={q.isRefetching}
          onRefresh={() => q.refetch()}
          renderItem={({ item, index }) => <ConversationRow c={item} index={index} />}
          ListEmptyComponent={<EmptyState kind="messages" title={t('messages.emptyTitle')} body={t('messages.emptyBody')} action={{ label: t('tabs.search'), onPress: () => router.navigate('/search') }} />}
        />
      )}
    </Screen>
  );
}

function ConversationRow({ c, index }: { c: Conversation; index: number }) {
  const { t, lang } = useT();
  const unread = c.unread > 0;
  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 10) * 40).springify().damping(18)}>
      <PressableScale onPress={() => router.push(`/chat/${c.id}`)} scaleTo={0.98} style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.white, borderRadius: radius.lg, padding: 14 }, shadow.soft]}>
        {c.listing?.thumbUrl ? (
          <View style={{ width: 60, height: 60 }}>
            <Image source={{ uri: c.listing.thumbUrl }} style={{ width: 56, height: 56, borderRadius: 14 }} contentFit="cover" />
            <View style={{ position: 'absolute', right: 0, bottom: 0, borderWidth: 2, borderColor: colors.white, borderRadius: 16 }}>
              <Avatar name={c.other.displayName} url={c.other.avatarUrl} size={28} online={c.other.isOnline} />
            </View>
          </View>
        ) : (
          <Avatar name={c.other.displayName} url={c.other.avatarUrl} size={56} online={c.other.isOnline} />
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <AppText variant="title" numberOfLines={1} style={{ flex: 1 }}>{c.other.displayName}</AppText>
            <AppText variant="caption">{timeAgo(lang, c.lastMessageAt)}</AppText>
          </View>
          <AppText variant="smallStrong" color={colors.primaryDark} numberOfLines={1}>{c.listing?.title ?? t('messages.directContact')}</AppText>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <AppText variant="small" numberOfLines={1} style={{ flex: 1 }} color={unread ? colors.inkStrong : colors.inkSoft} weight={unread ? 'Nunito_700Bold' : undefined}>
              {c.lastMessage ?? ''}
            </AppText>
            {unread ? (
              <View style={{ minWidth: 22, height: 22, borderRadius: 11, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
                <AppText variant="tiny" color={colors.white}>{c.unread}</AppText>
              </View>
            ) : null}
          </View>
        </View>
      </PressableScale>
    </Animated.View>
  );
}
