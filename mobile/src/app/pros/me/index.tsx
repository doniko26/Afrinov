import { Alert, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pros } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import type { CompletenessKey, MyProResponse, ProAvailability, ProProfileStatus } from '@/api/types';
import { useRequireAuth } from '@/hooks/useRequireAuth';
import { useT } from '@/i18n';
import type { TKey } from '@/i18n';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { colors, radius, shadow } from '@/theme';
import { AVAILABILITY_TONE, responseTimeLabel } from '@/utils/pros';
import { AppText, Button, Card, Chip, EmptyState, Header, InfoBox, ListRow, Screen, Skeleton } from '@/components/ui';
import { AvailabilityDot, ProgressBar, StatTile } from '@/components/pros/ProBits';
import type { IconName } from '@/utils/icons';

const AVAILS: ProAvailability[] = ['AVAILABLE_NOW', 'THIS_WEEK', 'BUSY'];
const STATUS_TONE: Record<ProProfileStatus, { fg: string; bg: string; icon: IconName }> = {
  DRAFT: { fg: colors.inkSoft, bg: colors.blob, icon: 'pencil-outline' },
  PENDING_REVIEW: { fg: '#B07A0D', bg: colors.warningSoft, icon: 'shield-search' },
  PUBLISHED: { fg: colors.successDark, bg: colors.successSoft, icon: 'check-decagram' },
  PAUSED: { fg: colors.inkSoft, bg: colors.blob, icon: 'pause-circle-outline' },
  REJECTED: { fg: colors.dangerDark, bg: colors.dangerSoft, icon: 'alert-circle-outline' },
  SUSPENDED: { fg: colors.dangerDark, bg: colors.dangerSoft, icon: 'cancel' },
};

/** Espace artisan : état de la fiche, disponibilité, statistiques, conseils pour recevoir plus de demandes. */
export default function MyProSpace() {
  const { t } = useT();
  const qc = useQueryClient();
  const status = useAuth((s) => s.status);
  const requireAuth = useRequireAuth();
  const q = useQuery({ queryKey: ['pro-me'], queryFn: Pros.me, enabled: status === 'authed' });
  const me = q.data;
  const p = me?.profile ?? null;

  const apply = (data: MyProResponse) => { qc.setQueryData(['pro-me'], data); void qc.invalidateQueries({ queryKey: ['pros'] }); };
  const fail = (e: unknown) => toast.error(errorMessage(e, t('common.unknownError')));
  const avail = useMutation({ mutationFn: (a: ProAvailability) => Pros.setAvailability(a), onSuccess: apply, onError: fail });
  const publish = useMutation({
    mutationFn: Pros.publish,
    onSuccess: (d) => { apply(d); toast.success(d.profile?.status === 'PENDING_REVIEW' ? t('pros.edit.pendingReview') : t('pros.edit.published')); },
    onError: fail,
  });
  const pause = useMutation({ mutationFn: Pros.pause, onSuccess: apply, onError: fail });
  const resume = useMutation({ mutationFn: Pros.resume, onSuccess: apply, onError: fail });
  const remove = useMutation({
    mutationFn: Pros.remove,
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['pro-me'] }); void qc.invalidateQueries({ queryKey: ['pros'] }); toast.success(t('pros.me.deleted')); },
    onError: fail,
  });
  const confirmDelete = () => Alert.alert(t('pros.me.deleteTitle'), t('pros.me.deleteBody'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('common.delete'), style: 'destructive', onPress: () => remove.mutate() },
  ]);

  if (status !== 'authed') {
    return (
      <Screen header={<Header back title={t('pros.me.title')} />}>
        <EmptyState kind="lock" title={t('pros.me.createTitle')} body={t('pros.me.createBody')} action={{ label: t('common.login'), onPress: () => requireAuth(() => undefined, '/pros/me') }} />
      </Screen>
    );
  }
  if (q.isLoading) {
    return <Screen header={<Header back title={t('pros.me.title')} />}><Skeleton height={140} r={radius.lg} /><Skeleton height={100} r={radius.lg} /><Skeleton height={160} r={radius.lg} /></Screen>;
  }

  // pas encore de fiche : invitation à la créer
  if (!p) {
    return (
      <Screen header={<Header back title={t('pros.me.title')} />} footer={<Button icon="account-hard-hat-outline" label={t('pros.me.createCta')} onPress={() => router.push('/pros/me/edit')} />}>
        <Animated.View entering={FadeInDown.springify()} style={{ alignItems: 'center', gap: 14, paddingTop: 8 }}>
          <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
            <MaterialCommunityIcons name="account-hard-hat-outline" size={52} color={colors.primaryDark} />
          </View>
          <AppText variant="h1" center>{t('pros.me.createTitle')}</AppText>
          <AppText variant="body" center>{t('pros.me.createBody')}</AppText>
        </Animated.View>
        <Card>
          {(['benefit1', 'benefit2', 'benefit3'] as const).map((k, i) => (
            <View key={k} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 8 }}>
              <MaterialCommunityIcons name={(['gift-outline', 'image-multiple-outline', 'bell-ring-outline'] as IconName[])[i]} size={24} color={colors.primary} />
              <AppText variant="bodyStrong" style={{ flex: 1 }}>{t(`pros.me.${k}`)}</AppText>
            </View>
          ))}
        </Card>
      </Screen>
    );
  }

  const tone = STATUS_TONE[p.status];
  const comp = p.completeness;
  const canPublish = ['DRAFT', 'REJECTED'].includes(p.status);
  const reply = responseTimeLabel(t, p.stats.avgResponseMinutes);

  return (
    <Screen header={<Header back title={t('pros.me.title')} />} onRefresh={() => void q.refetch()} refreshing={q.isRefetching}>
      {/* statut de la fiche */}
      <Animated.View entering={FadeInDown.springify()} style={[{ backgroundColor: tone.bg, borderRadius: radius.lg, padding: 16, gap: 8 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <MaterialCommunityIcons name={tone.icon} size={26} color={tone.fg} />
          <AppText variant="title" color={tone.fg}>{t(`pros.me.status.${p.status}`)}</AppText>
        </View>
        <AppText variant="small" color={colors.inkStrong}>{t(`pros.me.statusHint.${p.status}`)}</AppText>
        {p.status === 'REJECTED' && p.rejectionReason ? <AppText variant="smallStrong" color={tone.fg}>{t('pros.me.rejectedReason', { reason: p.rejectionReason })}</AppText> : null}
        {p.awaitingIdentity ? (
          <View style={{ gap: 8 }}>
            <AppText variant="smallStrong" color={colors.inkStrong}>{t('pros.me.awaitingIdentity')}</AppText>
            <Button small variant="indigo" icon="shield-account-outline" label={t('pros.me.verifyIdentity')} onPress={() => router.push('/verification')} />
          </View>
        ) : null}
        {canPublish ? <Button icon="rocket-launch-outline" label={t('pros.me.publish')} loading={publish.isPending} disabled={!comp.canPublish} onPress={() => requireAuth(() => publish.mutate())} /> : null}
        {p.status === 'PUBLISHED' ? <Button small variant="secondary" icon="pause" label={t('pros.me.pause')} loading={pause.isPending} onPress={() => pause.mutate()} /> : null}
        {p.status === 'PAUSED' ? <Button small icon="play" label={t('pros.me.resume')} loading={resume.isPending} onPress={() => resume.mutate()} /> : null}
      </Animated.View>

      {/* demandes reçues */}
      <ListRow
        icon="inbox-arrow-down-outline"
        iconBg={colors.primarySoft}
        iconColor={colors.primaryDark}
        title={t('pros.me.inbox')}
        subtitle={me?.pendingRequests ? t('pros.me.inboxNew', { n: me.pendingRequests }) : t('pros.me.inboxNone')}
        badge={me?.pendingRequests || undefined}
        onPress={() => router.push('/pros/inbox')}
      />

      {/* disponibilité */}
      <Card>
        <AppText variant="title">{t('pros.me.availability')}</AppText>
        <AppText variant="caption" style={{ marginTop: 2 }}>{t('pros.me.availabilityHint')}</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          {AVAILS.map((a) => {
            const on = p.availability === a;
            return (
              <Chip key={a} label={t(`pros.availShort.${a}`)} selected={on} onPress={() => avail.mutate(a)} />
            );
          })}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 }}>
          <AvailabilityDot value={p.availability} />
          <AppText variant="smallStrong" color={AVAILABILITY_TONE[p.availability].fg}>{t(`pros.avail.${p.availability}`)}</AppText>
        </View>
      </Card>

      {/* statistiques */}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <StatTile icon="eye-outline" value={String(p.stats.views)} label={t('pros.me.statViews')} />
        <StatTile icon="email-fast-outline" value={String(p.stats.requests)} label={t('pros.me.statRequests')} tint="#B07A0D" bg={colors.warningSoft} />
        <StatTile icon="handshake-outline" value={String(p.stats.hired)} label={t('pros.me.statHired')} tint={colors.successDark} bg={colors.successSoft} />
        <StatTile icon="timer-outline" value={reply ?? `${Math.round(p.stats.responseRate)}%`} label={t('pros.me.statRate')} tint={colors.primaryDark} bg={colors.primarySoft} />
      </View>

      {/* complétude */}
      <Card>
        <AppText variant="title">{comp.score >= 100 ? t('pros.me.completenessDone') : t('pros.me.completeness', { n: comp.score })}</AppText>
        <View style={{ marginTop: 10 }}><ProgressBar value={comp.score} /></View>
        {comp.missing.length ? (
          <View style={{ marginTop: 14, gap: 4 }}>
            <AppText variant="smallStrong">{t('pros.me.tipsTitle')}</AppText>
            {comp.missing.slice(0, 5).map((k: CompletenessKey) => (
              <View key={k} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', paddingVertical: 4 }}>
                <MaterialCommunityIcons name="lightbulb-on-outline" size={18} color={colors.warning} />
                <AppText variant="small" style={{ flex: 1 }}>{t(`pros.me.tips.${k}` as TKey)}</AppText>
              </View>
            ))}
          </View>
        ) : null}
      </Card>

      <ListRow icon="pencil-outline" title={t('pros.me.edit')} onPress={() => router.push('/pros/me/edit')} />
      {p.status === 'PUBLISHED' ? <ListRow icon="eye-outline" title={t('pros.me.viewPublic')} onPress={() => router.push(`/pros/${p.id}`)} /> : null}
      {canPublish && !comp.canPublish ? <InfoBox tone="info" text={t('pros.edit.missingTitle') + ' ' + comp.missing.slice(0, 3).map((k) => t(`pros.me.tips.${k}` as TKey)).join(' · ')} /> : null}
      <Button variant="ghost" icon="trash-can-outline" label={t('pros.me.deleteProfile')} onPress={confirmDelete} loading={remove.isPending} />
    </Screen>
  );
}
