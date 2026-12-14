import { useState } from 'react';
import { Share, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Growth } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { track } from '@/analytics/track';
import { SITE_URL } from '@/utils/site';
import { colors, radius, shadow } from '@/theme';
import { AppText, Button, Card, EmptyState, Header, InfoBox, Input, PressableScale, Screen, Skeleton } from '@/components/ui';

/** Parrainage : on invite des amis ; quand ils vérifient leur identité, chacun gagne des boosts offerts. */
export default function ReferralScreen() {
  const { t } = useT();
  const qc = useQueryClient();
  const user = useAuth((s) => s.user);
  const q = useQuery({ queryKey: ['referral'], queryFn: Growth.referral });
  const [friendCode, setFriendCode] = useState('');
  const [promo, setPromo] = useState('');
  const r = q.data;

  const apply = useMutation({
    mutationFn: () => Growth.applyReferral(friendCode.trim()),
    onSuccess: () => {
      toast.success(t('referral.applied'));
      setFriendCode('');
      void qc.invalidateQueries({ queryKey: ['referral'] });
    },
    onError: (e) => toast.error(errorMessage(e, t('common.unknownError'))),
  });
  const redeem = useMutation({
    mutationFn: () => Growth.redeem(promo.trim()),
    onSuccess: (res) => {
      toast.success(t('referral.redeemed', { n: res.credits }));
      setPromo('');
      void qc.invalidateQueries({ queryKey: ['referral'] });
      void qc.invalidateQueries({ queryKey: ['entitlements'] });
    },
    onError: (e) => toast.error(errorMessage(e, t('promo.invalid'))),
  });

  const share = async () => {
    if (!r?.code) return;
    track('referral_share');
    const link = SITE_URL ? `\n${SITE_URL}` : '';
    await Share.share({ message: `${t('referral.shareMessage', { name: user?.displayName ?? '', code: r.code, n: r.rewardCredits })}${link}` });
  };
  return (
    <Screen header={<Header back title={t('referral.title')} />} onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      {q.isLoading ? <><Skeleton height={190} r={radius.xl} /><Skeleton height={90} r={radius.lg} /></> : null}
      {r && !r.enabled ? <EmptyState kind="talents" title={t('referral.offTitle')} body={t('referral.offBody')} /> : null}
      {r?.enabled ? (
        <>
          <Animated.View entering={FadeInDown.springify().damping(18)}>
            <LinearGradient colors={['#2F7D5B', '#4DAE82', '#7ADBC4']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[{ borderRadius: radius.xl, padding: 22, gap: 10, alignItems: 'center' }, shadow.card]}>
              <MaterialCommunityIcons name="gift-outline" size={44} color={colors.white} />
              <AppText variant="h2" color={colors.white} center>{t('referral.heroTitle', { n: r.rewardCredits })}</AppText>
              <AppText variant="small" color="rgba(255,255,255,0.92)" center>{t('referral.heroBody')}</AppText>
              <PressableScale onPress={share} style={{ backgroundColor: 'rgba(255,255,255,0.95)', borderRadius: radius.lg, paddingVertical: 14, paddingHorizontal: 26, marginTop: 4 }}>
                <AppText variant="caption" center>{t('referral.yourCode')}</AppText>
                <AppText variant="display" center selectable color={colors.successDark} style={{ letterSpacing: 4 }}>{r.code}</AppText>
              </PressableScale>
              <View style={{ width: '100%', marginTop: 6 }}>
                <Button variant="secondary" icon="share-variant-outline" label={t('referral.invite')} onPress={share} />
              </View>
            </LinearGradient>
          </Animated.View>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            {[
              { v: r.invited, l: t('referral.invited'), icon: 'account-multiple-plus-outline' as const, c: colors.primary },
              { v: r.rewarded, l: t('referral.validated'), icon: 'check-decagram-outline' as const, c: colors.successDark },
              { v: r.boostCredits, l: t('referral.credits'), icon: 'rocket-launch-outline' as const, c: colors.coral },
            ].map((x, i) => (
              <Animated.View key={x.l} entering={FadeInDown.delay(80 + i * 70).springify()} style={[{ flex: 1, backgroundColor: colors.white, borderRadius: radius.lg, paddingVertical: 12, paddingHorizontal: 8, gap: 2 }, shadow.soft]}>
                <MaterialCommunityIcons name={x.icon} size={22} color={x.c} />
                <AppText variant="h2">{x.v}</AppText>
                <AppText variant="caption" numberOfLines={2} style={{ fontSize: 11.5, lineHeight: 15 }}>{x.l}</AppText>
              </Animated.View>
            ))}
          </View>

          <InfoBox icon="shield-check-outline" text={t('referral.rule')} />

          {!r.alreadyReferred ? (
            <Card delay={160} style={{ gap: 10 }}>
              <AppText variant="title">{t('referral.haveCode')}</AppText>
              <Input value={friendCode} onChangeText={(v) => setFriendCode(v.toUpperCase())} autoCapitalize="characters" autoCorrect={false} placeholder="ABCD1234" />
              <Button small variant="indigo" icon="check" label={t('common.apply')} disabled={friendCode.trim().length < 4} loading={apply.isPending} onPress={() => apply.mutate()} />
            </Card>
          ) : null}
        </>
      ) : null}

      <Card delay={200} style={{ gap: 10 }}>
        <AppText variant="title">{t('referral.promoTitle')}</AppText>
        <AppText variant="small">{t('referral.promoBody')}</AppText>
        <Input value={promo} onChangeText={(v) => setPromo(v.toUpperCase())} autoCapitalize="characters" autoCorrect={false} placeholder="BIENVENUE" />
        <Button small variant="soft" icon="ticket-percent-outline" label={t('referral.redeem')} disabled={promo.trim().length < 3} loading={redeem.isPending} onPress={() => redeem.mutate()} />
      </Card>
    </Screen>
  );
}
