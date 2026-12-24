import { Alert, View } from 'react-native';
import { router } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Auth, Billing, MeApi, Notifications, Pros, Orders } from '@/api/endpoints';
import { useProLimits } from '@/hooks/usePros';
import { errorMessage } from '@/api/client';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { disconnectRealtime } from '@/realtime/socket';
import { colors, radius } from '@/theme';
import { Rentals } from '@/api/rentals';
import { TrustCard } from '@/components/TrustMeter';
import { AppText, Avatar, Button, Card, EmptyState, Header, InfoBox, ListRow, Pill, PressableScale, Screen, Stars } from '@/components/ui';
import { unregisterPush } from '@/notifications/push';
import { signOutGoogle } from '@/auth/google';

export default function AccountTab() {
  const { t } = useT();
  const qc = useQueryClient();
  const { status, user, tokens } = useAuth();
  const authed = status === 'authed';
  const stats = useQuery({ queryKey: ['me-stats'], queryFn: MeApi.stats, enabled: authed });
  const unread = useQuery({ queryKey: ['unread'], queryFn: Notifications.unread, enabled: authed });
  const orderPending = useQuery({ queryKey: ['orders', 'pending'], queryFn: Orders.pendingCount, enabled: authed });
  const pending = useQuery({ queryKey: ['pending-reviews'], queryFn: MeApi.pendingReviews, enabled: authed });
  const ent = useQuery({ queryKey: ['entitlements'], queryFn: Billing.entitlements, enabled: authed });
  const proMe = useQuery({ queryKey: ['pro-me'], queryFn: Pros.me, enabled: authed, staleTime: 30_000 });
  const rentalPending = useQuery({ queryKey: ['rentals', 'pending'], queryFn: Rentals.pendingCount, enabled: authed, staleTime: 30_000, retry: false });
  const prosOn = useProLimits().enabled;
  const billing = useQuery({ queryKey: ['billing-config'], queryFn: Billing.config, enabled: authed, staleTime: 60_000 });
  const adsOn = Boolean(billing.data?.adsSelfService.enabled);
  const credits = ent.data?.boostCredits ?? 0;
  const packsOn = billing.data ? !billing.data.free.promotions : false;

  if (!authed || !user) {
    return (
      <Screen header={<Header title={t('account.title')} />}>
        <EmptyState kind="talents" title={t('account.guestTitle')} body={t('account.guestBody')} action={{ label: t('common.login'), onPress: () => router.push('/auth') }} />
        <Card padded={false} style={{ paddingHorizontal: 18 }}>
          <ListRow icon="translate" title={t('account.settings')} divider={false} onPress={() => router.push('/settings')} />
        </Card>
      </Screen>
    );
  }

  const changeAvatar = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
    if (res.canceled) return;
    const a = res.assets[0];
    try {
      const { avatarUrl } = await MeApi.avatar({ uri: a.uri, name: a.fileName, mimeType: a.mimeType, file: a.file });
      useAuth.getState().setUser({ ...user, avatarUrl });
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    }
  };

  const logout = () =>
    Alert.alert(t('common.logout'), t('account.logoutConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.logout'),
        style: 'destructive',
        onPress: async () => {
          // d'abord le jeton push (requête authentifiée), puis la session
          await unregisterPush();
          await Auth.logout(tokens?.refreshToken).catch(() => undefined);
          await signOutGoogle();
          disconnectRealtime();
          await useAuth.getState().signOut();
          qc.clear();
        },
      },
    ]);

  const tiles = [
    { label: t('account.active'), value: stats.data?.listings.ACTIVE ?? 0, icon: 'storefront-outline' as const, color: colors.primary },
    { label: t('account.views'), value: stats.data?.views ?? 0, icon: 'eye-outline' as const, color: colors.coral },
    { label: t('account.contacts'), value: stats.data?.contacts ?? 0, icon: 'message-outline' as const, color: colors.successDark },
  ];

  return (
    <Screen header={<Header title={t('account.title')} />} onRefresh={() => { void stats.refetch(); void pending.refetch(); }} refreshing={stats.isRefetching}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <PressableScale onPress={changeAvatar} accessibilityRole="button" accessibilityLabel={t('profile.changePhoto')}>
            <Avatar name={user.displayName} url={user.avatarUrl} size={68} />
            <View style={{ position: 'absolute', right: -2, bottom: -2, width: 30, height: 30, borderRadius: 15, backgroundColor: colors.muted, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.white }}>
              <MaterialCommunityIcons name="upload" size={16} color={colors.white} />
            </View>
          </PressableScale>
          <View style={{ flex: 1, gap: 3 }}>
            <AppText variant="h2" numberOfLines={2}>{user.displayName}</AppText>
            <AppText variant="small" numberOfLines={1}>{user.email ?? user.phone ?? ''}</AppText>
            <Stars value={user.rating.average} count={user.rating.count} />
          </View>
          <PressableScale onPress={() => router.push('/profile-edit')} accessibilityRole="button">
            <MaterialCommunityIcons name="chevron-right" size={30} color={colors.ink} />
          </PressableScale>
        </View>
      </Card>

      {!user.emailVerified && user.email ? (
        <Animated.View entering={FadeInDown} style={{ gap: 10 }}>
          <InfoBox tone="warning" icon="email-alert-outline" text={t('account.verifyEmailBanner')} />
          <Button small variant="indigo" label={t('account.verifyNow')} onPress={() => router.push({ pathname: '/auth/verify', params: { email: user.email, send: 'request' } })} />
        </Animated.View>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 10 }}>
        {tiles.map((tile, i) => (
          <Animated.View key={tile.label} entering={FadeInDown.delay(i * 70).springify()} style={{ flex: 1, backgroundColor: colors.white, borderRadius: radius.lg, padding: 14, gap: 4, alignItems: 'flex-start' }}>
            <MaterialCommunityIcons name={tile.icon} size={22} color={tile.color} />
            <AppText variant="h2">{tile.value}</AppText>
            <AppText variant="caption" numberOfLines={1}>{tile.label}</AppText>
          </Animated.View>
        ))}
      </View>

      {pending.data?.length ? (
        <Card padded={false} style={{ paddingHorizontal: 18 }} delay={60}>
          <ListRow icon="star-outline" iconBg={colors.warningSoft} iconColor={colors.warning} title={t('account.reviewsToGive')} badge={pending.data.length} divider={false}
            onPress={() => {
              const p = pending.data![0];
              const key = p.sourceType === 'order' ? 'orderId' : p.sourceType === 'pro' ? 'proTargetId' : 'deliveryId';
              router.push({ pathname: '/review/new', params: { targetUserId: p.targetUserId, context: p.context, [key]: p.sourceId, title: p.title ?? p.reference } });
            }}
          />
        </Card>
      ) : null}

      <TrustCard trust={user.trust} />

      <Card padded={false} style={{ paddingHorizontal: 18 }} delay={70}>
        <ListRow
          icon="shield-check-outline"
          iconBg={user.identityStatus === 'VERIFIED' ? colors.successSoft : colors.warningSoft}
          iconColor={user.identityStatus === 'VERIFIED' ? colors.successDark : '#C98A12'}
          title={t('verif.title')}
          subtitle={t(`verif.state.${(['NONE', 'PENDING', 'VERIFIED', 'REJECTED'].includes(user.identityStatus) ? user.identityStatus : 'NONE') as 'NONE'}`)}
          divider={user.accountType === 'PROFESSIONAL'}
          onPress={() => router.push('/verification')}
        />
        {user.accountType === 'PROFESSIONAL' ? (
          <ListRow icon="crown-outline" iconBg={colors.primarySoft} iconColor={colors.primaryDark} title={t('plans.title')} subtitle={t('plans.menuHint')} divider={false} right={ent.data?.pro.active || ent.data?.recruiter.active ? <Pill label={t('plans.active')} color={colors.successDark} bg={colors.successSoft} /> : undefined} onPress={() => router.push('/plans')} />
        ) : null}
      </Card>

      <Card padded={false} style={{ paddingHorizontal: 18 }} delay={90}>
        <ListRow icon="view-grid-outline" title={t('account.myListings')} onPress={() => router.push('/my-listings')} />
        <ListRow icon="chart-line" iconBg={colors.warningSoft} iconColor="#C98A12" title={t('stats.title')} subtitle={t('stats.menuHint')} onPress={() => router.push('/stats')} />
        <ListRow icon="heart-outline" iconBg={colors.dangerSoft} iconColor={colors.dangerDark} title={t('account.favorites')} onPress={() => router.push('/favorites')} />
        <ListRow icon="bell-ring-outline" title={t('account.savedSearches')} onPress={() => router.push('/saved-searches')} />
        <ListRow icon="shopping-outline" iconBg={colors.successSoft} iconColor={colors.successDark} title={t('account.orders')} badge={orderPending.data?.total || undefined} onPress={() => router.push({ pathname: '/orders', params: orderPending.data?.selling && !orderPending.data.buying ? { role: 'seller' } : {} })} />
        <ListRow icon="car-key" iconBg={colors.primarySoft} iconColor={colors.primaryDark} title={t('rental.title')} subtitle={t('rental.menuHint')} badge={rentalPending.data?.pending || undefined} onPress={() => router.push('/rentals')} />
        <ListRow icon="wallet-outline" iconBg={colors.primarySoft} iconColor={colors.primaryDark} title={t('diaspora.payoutMenu')} subtitle={t('diaspora.payoutMenuHint')} divider={false} onPress={() => router.push('/payout-accounts')} />
      </Card>

      <Card padded={false} style={{ paddingHorizontal: 18 }} delay={110}>
        <ListRow icon="gift-outline" iconBg={colors.successSoft} iconColor={colors.successDark} title={t('referral.title')} subtitle={t('referral.menuHint')} divider={adsOn || packsOn} onPress={() => router.push('/referral')} />
        {adsOn ? <ListRow icon="bullhorn-outline" iconBg={colors.dangerSoft} iconColor={colors.coral} title={t('myAds.title')} subtitle={t('myAds.menuHint')} divider={packsOn} onPress={() => router.push('/my-ads')} /> : null}
        {packsOn ? <ListRow icon="rocket-launch-outline" title={t('plans.kind.BOOST_PACK')} subtitle={credits ? t('plans.creditsBalance', { n: credits }) : t('plans.packMenuHint')} divider={false} onPress={() => router.push({ pathname: '/plans', params: { kind: 'BOOST_PACK' } })} /> : null}
      </Card>

      <Card padded={false} style={{ paddingHorizontal: 18 }} delay={120}>
        <ListRow icon="moped-outline" iconBg={colors.warningSoft} iconColor="#C98A12" title={t('account.deliveries')} onPress={() => router.push('/courier')} />
        <ListRow icon="card-account-details-outline" title={t('account.proProfile')} onPress={() => router.push('/pro-profile')} />
        <ListRow icon="account-hard-hat-outline" title={t('account.talents')} divider={prosOn} onPress={() => router.push('/talents')} />
        {prosOn ? <ListRow icon="hammer-wrench" iconBg={colors.primarySoft} iconColor={colors.primaryDark} title={t('account.prosFind')} onPress={() => router.push('/pros')} /> : null}
        {prosOn ? <ListRow icon="clipboard-text-clock-outline" iconBg={colors.warningSoft} iconColor="#C98A12" title={t('account.prosMine')} onPress={() => router.push('/pros/requests')} /> : null}
        {prosOn ? <ListRow icon="account-wrench-outline" iconBg={colors.successSoft} iconColor={colors.successDark} title={t('account.prosSpace')} badge={proMe.data?.pendingRequests || undefined} divider={false} onPress={() => router.push('/pros/me')} /> : null}
      </Card>

      <Card padded={false} style={{ paddingHorizontal: 18 }} delay={150}>
        <ListRow icon="bell-outline" title={t('account.notifications')} badge={unread.data?.notifications} onPress={() => router.push('/notifications')} />
        <ListRow icon="shield-lock-outline" iconBg={colors.successSoft} iconColor={colors.successDark} title={t('pinAuth.secMenu')} subtitle={user.hasPin ? t('pinAuth.secMenuHint') : t('pinAuth.pinNone')} onPress={() => router.push('/security')} />
        <ListRow icon="translate" title={t('account.settings')} onPress={() => router.push('/settings')} />
        <ListRow icon="account-edit-outline" title={t('account.editProfile')} divider={false} onPress={() => router.push('/profile-edit')} />
      </Card>

      <Card padded={false} style={{ paddingHorizontal: 18 }} delay={180}>
        <ListRow icon="logout" title={t('common.logout')} danger divider={false} onPress={logout} />
      </Card>
    </Screen>
  );
}
