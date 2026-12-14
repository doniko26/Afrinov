import { Alert, Linking, ScrollView, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pros } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import type { ProCard, ProRequestDetail, ProRequestTargetView } from '@/api/types';
import { useT } from '@/i18n';
import { useProSelection } from '@/store/proSelection';
import { toast } from '@/store/toast';
import { colors, radius, shadow } from '@/theme';
import { formatMoney, timeAgo } from '@/utils/format';
import { canHireTarget, proPrice, REQUEST_TONE, tradeIcon, URGENCY_TONE, whatsappUrl } from '@/utils/pros';
import { AppText, Avatar, Button, Card, EmptyState, Header, InfoBox, Pill, PressableScale, Screen, SectionTitle, Skeleton, Stars } from '@/components/ui';
import { ProCardView } from '@/components/pros/ProCardView';
import { AvailabilityBadge, TargetStatusPill } from '@/components/pros/ProBits';

/** Suivi d'une demande : qui a répondu, devis reçus, discussion, « Retenir ». Se rafraîchit seul. */
export default function ProRequestDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang } = useT();
  const qc = useQueryClient();
  const sel = useProSelection();
  const q = useQuery({ queryKey: ['pro-request', id], queryFn: () => Pros.request(id), enabled: Boolean(id), refetchInterval: (query) => (query.state.data?.status === 'OPEN' ? 20_000 : false) });
  const r = q.data;
  const suggestions = useQuery({ queryKey: ['pro-request-suggestions', id], queryFn: () => Pros.suggestions(id), enabled: r?.status === 'OPEN' });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['pro-request', id] });
    void qc.invalidateQueries({ queryKey: ['pro-requests'] });
    void qc.invalidateQueries({ queryKey: ['pro-request-suggestions', id] });
  };
  const hire = useMutation({
    mutationFn: (targetId: string) => Pros.hire(id, targetId),
    onSuccess: () => { refresh(); toast.success(t('pros.mine.hired')); },
    onError: (e) => toast.error(errorMessage(e, t('common.unknownError'))),
  });
  const cancel = useMutation({
    mutationFn: () => Pros.cancel(id),
    onSuccess: () => { refresh(); toast.success(t('pros.mine.cancelled')); },
    onError: (e) => toast.error(errorMessage(e, t('common.unknownError'))),
  });
  const addSuggestion = useMutation({
    mutationFn: (profileId: string) => Pros.addTargets(id, [profileId]),
    onSuccess: () => { refresh(); toast.success(t('pros.request.sent')); },
    onError: (e) => toast.error(errorMessage(e, t('common.unknownError'))),
  });

  if (q.isLoading) {
    return <Screen header={<Header back title={t('pros.mine.title')} />}><Skeleton height={150} r={radius.lg} /><Skeleton height={130} r={radius.lg} /><Skeleton height={130} r={radius.lg} /></Screen>;
  }
  if (!r) {
    return <Screen header={<Header back title={t('pros.mine.title')} />}><EmptyState kind="talents" title={t('pros.detail.unavailable')} action={{ label: t('pros.mine.find'), onPress: () => router.replace('/pros') }} /></Screen>;
  }

  const open = r.status === 'OPEN';
  const hired = r.targets.find((x) => x.id === r.hiredTargetId);
  const tone = REQUEST_TONE[r.status];
  const urgent = URGENCY_TONE[r.urgency];
  const answered = r.counts.accepted + r.counts.quoted;
  const noAnswerYet = open && answered === 0 && r.counts.waiting > 0 && Date.now() - new Date(r.createdAt).getTime() > 2 * 3_600_000;
  const sorted = [...r.targets].sort((a, b) => rank(a.status) - rank(b.status));

  const confirmHire = (tg: ProRequestTargetView) => Alert.alert(t('pros.mine.hireTitle', { name: tg.pro.businessName || tg.pro.user.displayName }), t('pros.mine.hireBody'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('pros.mine.hire'), onPress: () => hire.mutate(tg.id) },
  ]);
  const confirmCancel = () => Alert.alert(t('pros.mine.cancelTitle'), t('pros.mine.cancelBody'), [
    { text: t('common.no'), style: 'cancel' },
    { text: t('common.yes'), style: 'destructive', onPress: () => cancel.mutate() },
  ]);
  const addMore = () => {
    sel.clear();
    router.push({ pathname: '/pros', params: { addTo: r.id, trade: r.trade.id } });
  };
  const review = (tg: ProRequestTargetView) => router.push({ pathname: '/review/new', params: { targetUserId: tg.pro.userId, context: 'PRO', proTargetId: tg.id, title: tg.pro.businessName || tg.pro.user.displayName } });

  return (
    <Screen
      header={<Header back title={r.reference} />}
      onRefresh={() => void q.refetch()}
      refreshing={q.isRefetching}
      footer={open ? <Button variant="secondary" icon="account-multiple-plus-outline" label={t('pros.request.addMore')} onPress={addMore} /> : r.status === 'EXPIRED' ? <Button icon="refresh" label={t('pros.mine.renew')} onPress={addMore} /> : undefined}
    >
      <Card>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
            <MaterialCommunityIcons name={tradeIcon(r.trade.icon)} size={26} color={colors.primaryDark} />
          </View>
          <View style={{ flex: 1 }}>
            <AppText variant="h1" style={{ fontSize: 20 }}>{r.title}</AppText>
            <AppText variant="caption">{r.trade.name}{r.city ? ` · ${r.city.name}` : ''}{r.neighborhood ? ` · ${r.neighborhood}` : ''}</AppText>
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
          <Pill label={t(`pros.mine.requestStatus.${r.status}`)} color={tone.fg} bg={tone.bg} />
          <Pill label={t(`pros.request.urgencies.${r.urgency}`)} icon={urgent.icon} color={urgent.fg} bg={urgent.bg} />
          {r.budgetMax ? <Pill label={formatMoney({ amount: r.budgetMax, currency: r.currencyCode ?? '' })} icon="cash" color={colors.inkStrong} bg={colors.blob} /> : null}
        </View>
        <AppText variant="body" style={{ marginTop: 12 }}>{r.description}</AppText>
        {r.photoUrls.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginTop: 12 }}>
            {r.photoUrls.map((u) => <Image key={u} source={{ uri: u }} style={{ width: 72, height: 72, borderRadius: radius.md }} contentFit="cover" />)}
          </ScrollView>
        ) : null}
        <AppText variant="caption" style={{ marginTop: 10 }}>{timeAgo(lang, r.createdAt)}</AppText>
      </Card>

      {hired ? <InfoBox tone="success" icon="handshake-outline" text={t('pros.mine.hiredBanner', { name: hired.pro.businessName || hired.pro.user.displayName })} /> : null}
      {r.status === 'EXPIRED' ? <InfoBox tone="warning" icon="clock-outline" text={t('pros.mine.expiredBody')} /> : null}
      {noAnswerYet ? (
        <Animated.View entering={FadeInDown.springify()}>
          <InfoBox tone="warning" icon="timer-sand" text={`${t('pros.mine.noAnswerTitle')} ${t('pros.mine.noAnswerBody')}`} />
        </Animated.View>
      ) : null}

      <SectionTitle title={t('pros.mine.sentTo')} />
      {sorted.map((tg, i) => <TargetCard key={tg.id} tg={tg} index={i} request={r} onHire={() => confirmHire(tg)} onReview={() => review(tg)} hiring={hire.isPending} />)}

      {open && suggestions.data?.length ? (
        <>
          <SectionTitle title={t('pros.mine.suggested')} />
          {suggestions.data.map((s: ProCard, i) => (
            <View key={s.id} style={{ gap: 8 }}>
              <ProCardView pro={s} index={i} compact onPress={() => router.push(`/pros/${s.id}`)} />
              <Button small variant="soft" icon="plus" label={t('pros.request.send', { n: 1 })} loading={addSuggestion.isPending && addSuggestion.variables === s.id} onPress={() => addSuggestion.mutate(s.id)} />
            </View>
          ))}
        </>
      ) : null}

      {open ? <Button variant="ghost" icon="close-circle-outline" label={t('pros.mine.cancel')} onPress={confirmCancel} loading={cancel.isPending} /> : null}
    </Screen>
  );
}

/** Ordre d'affichage : retenu, devis, disponibles, vus, envoyés, puis les autres. */
function rank(s: ProRequestTargetView['status']): number {
  return ({ HIRED: 0, QUOTED: 1, ACCEPTED: 2, VIEWED: 3, SENT: 4, NOT_RETAINED: 5, DECLINED: 6, EXPIRED: 7, WITHDRAWN: 8 } as const)[s];
}

function TargetCard({ tg, index, request, onHire, onReview, hiring }: { tg: ProRequestTargetView; index: number; request: ProRequestDetail; onHire: () => void; onReview: () => void; hiring: boolean }) {
  const { t, lang } = useT();
  const pro = tg.pro;
  const name = pro.businessName || pro.user.displayName;
  const canHire = request.status === 'OPEN' && canHireTarget(tg.status);
  const dim = ['DECLINED', 'EXPIRED', 'NOT_RETAINED', 'WITHDRAWN'].includes(tg.status);
  return (
    <Card delay={Math.min(index, 6) * 50} style={{ opacity: dim ? 0.72 : 1, borderWidth: tg.status === 'HIRED' ? 2 : 0, borderColor: colors.success }}>
      <PressableScale onPress={() => router.push(`/pros/${pro.id}`)} accessibilityRole="button" style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <Avatar name={pro.user.displayName} url={pro.user.avatarUrl} size={52} />
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="bodyStrong" numberOfLines={2}>{name}</AppText>
          <AppText variant="caption" numberOfLines={2}>{pro.trade.name} · {proPrice(t, pro.price)}</AppText>
          {pro.rating.count ? <Stars value={pro.rating.average} count={pro.rating.count} size={13} /> : null}
          <View style={{ marginTop: 4 }}><TargetStatusPill status={tg.status} /></View>
        </View>
      </PressableScale>

      {tg.status === 'SENT' || tg.status === 'VIEWED' ? (
        <View style={{ marginTop: 10, gap: 6 }}>
          <AvailabilityBadge value={pro.availability} short />
          <AppText variant="caption">{tg.viewedAt ? t('pros.mine.seenAt', { when: timeAgo(lang, tg.viewedAt) }) : t('pros.mine.waiting')}</AppText>
        </View>
      ) : null}

      {tg.responseMessage ? (
        <View style={{ marginTop: 10, backgroundColor: colors.blob, borderRadius: radius.md, padding: 12 }}>
          <AppText variant="small">{tg.responseMessage}</AppText>
          {tg.respondedAt ? <AppText variant="tiny" color={colors.muted} style={{ marginTop: 4 }}>{t('pros.mine.answeredAt', { when: timeAgo(lang, tg.respondedAt) })}</AppText> : null}
        </View>
      ) : null}

      {tg.quote ? (
        <View style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.successSoft, borderRadius: radius.md, padding: 12 }}>
          <MaterialCommunityIcons name="file-document-outline" size={22} color={colors.successDark} />
          <AppText variant="bodyStrong" color={colors.successDark}>{t('pros.mine.quote', { amount: formatMoney({ amount: tg.quote.amount, currency: tg.quote.currency }) })}</AppText>
        </View>
      ) : null}

      {tg.conversationId || tg.whatsapp ? (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          {tg.conversationId ? <View style={{ flex: 1 }}><Button small variant="secondary" icon="chat-outline" label={t('pros.mine.discuss')} onPress={() => router.push(`/chat/${tg.conversationId}`)} /></View> : null}
          {tg.whatsapp ? <View style={{ flex: 1 }}><Button small variant="soft" icon="whatsapp" label={t('pros.mine.whatsapp')} onPress={() => Linking.openURL(whatsappUrl(tg.whatsapp!, request.title))} /></View> : null}
        </View>
      ) : null}

      {canHire ? <View style={{ marginTop: 10 }}><Button icon="handshake-outline" label={t('pros.mine.hire')} loading={hiring} onPress={onHire} /></View> : null}
      {tg.status === 'HIRED' && tg.canReview && !tg.reviewed ? <View style={{ marginTop: 10 }}><Button variant="indigo" icon="star-outline" label={t('pros.mine.review')} onPress={onReview} /></View> : null}
      {tg.reviewed ? <AppText variant="caption" style={{ marginTop: 8 }}>{t('pros.mine.reviewed')} ✓</AppText> : null}
    </Card>
  );
}
