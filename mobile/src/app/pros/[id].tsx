import { useState } from 'react';
import { Dimensions, Linking, ScrollView, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useQuery } from '@tanstack/react-query';
import { Pros, Reports } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import type { ReportReason } from '@/api/types';
import { useProLimits } from '@/hooks/usePros';
import { useRequireAuth } from '@/hooks/useRequireAuth';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { useProSelection } from '@/store/proSelection';
import { toast } from '@/store/toast';
import { colors, radius, shadow } from '@/theme';
import { formatDate } from '@/utils/format';
import { proPrice, responseTimeLabel, tradeIcon } from '@/utils/pros';
import { AppText, Avatar, Button, Card, EmptyState, Header, IconButton, Input, OptionList, Pill, PressableScale, Screen, SectionTitle, Sheet, Skeleton, Stars, VerifiedPhone } from '@/components/ui';
import { AvailabilityBadge, StatTile } from '@/components/pros/ProBits';

const REASONS: ReportReason[] = ['SCAM', 'INAPPROPRIATE', 'HARASSMENT', 'OTHER'];
const W = Dimensions.get('window').width;

/** Fiche publique d'un artisan : réalisations, parcours, avis, bouton « Demander un devis ». */
export default function ProDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, te, lang } = useT();
  const me = useAuth((s) => s.user);
  const requireAuth = useRequireAuth();
  const { maxBatch } = useProLimits();
  const sel = useProSelection();
  const q = useQuery({ queryKey: ['pro', id], queryFn: () => Pros.detail(id), enabled: Boolean(id) });
  const [photoIndex, setPhotoIndex] = useState(0);
  const [report, setReport] = useState(false);
  const [reason, setReason] = useState<ReportReason>('INAPPROPRIATE');
  const [details, setDetails] = useState('');
  const p = q.data;

  if (q.isLoading) {
    return (
      <Screen header={<Header back title={t('pros.title')} />}>
        <Skeleton height={220} r={radius.lg} />
        <Skeleton height={120} r={radius.lg} />
        <Skeleton height={160} r={radius.lg} />
      </Screen>
    );
  }
  if (!p) {
    return (
      <Screen header={<Header back title={t('pros.title')} />}>
        <EmptyState kind="talents" title={t('pros.detail.unavailable')} action={{ label: t('pros.hubCta'), onPress: () => router.replace('/pros') }} />
      </Screen>
    );
  }

  const own = me?.id === p.userId;
  const selected = sel.ids.includes(p.id);
  const name = p.businessName || p.user.displayName;
  const reply = responseTimeLabel(t, p.stats.avgResponseMinutes);
  const photos = p.photos.length ? p.photos : p.cover ? [{ id: 'cover', url: p.cover, thumbUrl: p.cover, caption: null }] : [];

  const askQuote = () => requireAuth(() => {
    if (!selected) {
      const r = sel.toggle(p, maxBatch);
      if (r === 'full') { toast.info(t('pros.maxSelect', { n: maxBatch })); return; }
    }
    router.push('/pros/request');
  }, `/pros/${p.id}`);
  const toggleSelection = () => {
    const r = sel.toggle(p, maxBatch);
    if (r === 'full') toast.info(t('pros.maxSelect', { n: maxBatch }));
  };

  const submitReport = async () => {
    try {
      await Reports.create('USER', p.userId, reason, details || undefined);
      setReport(false);
      setDetails('');
      toast.success(t('pros.detail.reportDone'));
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    }
  };

  return (
    <Screen
      header={<Header back title={p.trade.name} right={own ? undefined : <IconButton icon="flag-outline" bg="transparent" accessibilityLabel={t('pros.detail.report')} onPress={() => requireAuth(() => setReport(true))} />} />}
      footer={own ? undefined : (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <PressableScale onPress={toggleSelection} haptic accessibilityRole="checkbox" accessibilityState={{ checked: selected }} accessibilityLabel={selected ? t('pros.detail.removeFromSelection') : t('pros.detail.addToSelection')}
            style={{ width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? colors.primarySoft : colors.white, borderWidth: 1.5, borderColor: selected ? colors.primary : colors.borderStrong }}>
            <MaterialCommunityIcons name={selected ? 'check-circle' : 'plus-circle-outline'} size={28} color={selected ? colors.primary : colors.inkSoft} />
          </PressableScale>
          <View style={{ flex: 1 }}>
            <Button icon="send-outline" label={sel.ids.length > 1 || (sel.ids.length === 1 && !selected) ? t('pros.requestSelected', { n: selected ? sel.ids.length : sel.ids.length + 1 }) : t('pros.detail.request')} onPress={askQuote} />
          </View>
        </View>
      )}
    >
      {own ? <View style={{ backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: 12 }}><AppText variant="smallStrong" color={colors.primaryDark}>{t('pros.detail.ownProfile')}</AppText></View> : null}

      {/* galerie de réalisations */}
      {photos.length ? (
        <View style={{ marginHorizontal: -16 }}>
          <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={(e) => setPhotoIndex(Math.round(e.nativeEvent.contentOffset.x / W))}>
            {photos.map((ph) => <Image key={ph.id} source={{ uri: ph.url }} style={{ width: W, height: 240 }} contentFit="cover" transition={250} />)}
          </ScrollView>
          {photos.length > 1 ? (
            <View style={{ position: 'absolute', bottom: 12, alignSelf: 'center', flexDirection: 'row', gap: 6, backgroundColor: 'rgba(0,0,0,0.35)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill }}>
              {photos.map((ph, i) => <View key={ph.id} style={{ width: i === photoIndex ? 18 : 7, height: 7, borderRadius: 4, backgroundColor: i === photoIndex ? colors.white : 'rgba(255,255,255,0.6)' }} />)}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* identité */}
      <Card>
        <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          <Avatar name={p.user.displayName} url={p.user.avatarUrl} size={64} />
          <View style={{ flex: 1, gap: 3 }}>
            <AppText variant="h1" style={{ fontSize: 22 }} numberOfLines={2}>{name}</AppText>
            {p.businessName ? <AppText variant="caption">{p.user.displayName}</AppText> : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <MaterialCommunityIcons name={tradeIcon(p.trade.icon)} size={16} color={colors.primaryDark} />
              <AppText variant="smallStrong" color={colors.primaryDark}>{p.trade.name}</AppText>
            </View>
            {p.rating.count > 0 ? <Stars value={p.rating.average} count={p.rating.count} /> : <AppText variant="caption">{t('pros.newPro')}</AppText>}
          </View>
        </View>
        <AppText variant="bodyStrong" style={{ marginTop: 12 }}>{p.headline}</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
          <AvailabilityBadge value={p.availability} />
          {p.user.identityVerified ? <Pill label={t('pros.verified')} icon="check-decagram" color={colors.successDark} bg={colors.successSoft} /> : null}
          {p.user.phoneVerified ? <VerifiedPhone explain /> : null}
          {p.emergency ? <Pill label={t('pros.emergency')} icon="lightning-bolt" color={colors.dangerDark} bg={colors.dangerSoft} /> : null}
          {p.travels ? <Pill label={t('pros.travels')} icon="car-outline" color={colors.inkStrong} bg={colors.blob} /> : null}
          {p.ownTools ? <Pill label={t('pros.ownTools')} icon="toolbox-outline" color={colors.inkStrong} bg={colors.blob} /> : null}
          {p.teamSize > 1 ? <Pill label={t('pros.team', { n: p.teamSize })} icon="account-group-outline" color={colors.inkStrong} bg={colors.blob} /> : null}
        </View>
        {p.availabilityNote ? <AppText variant="caption" style={{ marginTop: 8 }}>{p.availabilityNote}</AppText> : null}
        <AppText variant="price" style={{ marginTop: 12 }}>{proPrice(t, p.price)}</AppText>
      </Card>

      <Animated.View entering={FadeInDown.delay(80).springify()} style={{ flexDirection: 'row', gap: 10 }}>
        <StatTile icon="briefcase-outline" value={String(p.yearsExperience)} label={t('pros.yearsLabel')} />
        <StatTile icon="handshake-outline" value={String(p.stats.hired)} label={t('pros.missions')} tint={colors.successDark} bg={colors.successSoft} />
        <StatTile icon="timer-outline" value={reply ?? `${Math.round(p.stats.responseRate)}%`} label={reply ? t('pros.responseTime') : t('pros.responseRate')} tint="#B07A0D" bg={colors.warningSoft} />
      </Animated.View>

      {p.about ? (
        <Card delay={120}>
          <AppText variant="title">{t('pros.detail.about')}</AppText>
          <AppText variant="body" style={{ marginTop: 8 }}>{p.about}</AppText>
        </Card>
      ) : null}

      {p.services.length ? (
        <Card delay={150}>
          <AppText variant="title">{t('pros.detail.services')}</AppText>
          <View style={{ marginTop: 10, gap: 8 }}>
            {p.services.map((s) => (
              <View key={s} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                <MaterialCommunityIcons name="check-circle-outline" size={20} color={colors.success} />
                <AppText variant="body" style={{ flex: 1 }}>{s}</AppText>
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      {p.skills.length ? (
        <Card delay={180}>
          <AppText variant="title">{t('pros.detail.skills')}</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            {p.skills.map((s) => <Pill key={s} label={s} />)}
          </View>
        </Card>
      ) : null}

      {p.experiences.length ? (
        <Card delay={210}>
          <AppText variant="title">{t('pros.detail.experiences')}</AppText>
          <View style={{ marginTop: 12, gap: 0 }}>
            {p.experiences.map((x, i) => (
              <View key={x.id ?? i} style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ alignItems: 'center' }}>
                  <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: colors.primary, marginTop: 5 }} />
                  {i < p.experiences.length - 1 ? <View style={{ width: 2, flex: 1, backgroundColor: colors.primarySoft, marginVertical: 2 }} /> : null}
                </View>
                <View style={{ flex: 1, paddingBottom: 16, gap: 2 }}>
                  <AppText variant="bodyStrong">{x.title}</AppText>
                  <AppText variant="caption">{[x.company, `${x.startYear} – ${x.endYear ?? t('pros.detail.present')}`].filter(Boolean).join(' · ')}</AppText>
                  {x.description ? <AppText variant="small" style={{ marginTop: 4 }}>{x.description}</AppText> : null}
                </View>
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      {p.certifications.length ? (
        <Card delay={240}>
          <AppText variant="title">{t('pros.detail.certifications')}</AppText>
          <View style={{ marginTop: 10, gap: 10 }}>
            {p.certifications.map((c, i) => (
              <View key={c.id ?? i} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                <MaterialCommunityIcons name="certificate-outline" size={24} color={colors.primary} />
                <View style={{ flex: 1 }}>
                  <AppText variant="bodyStrong">{c.name}</AppText>
                  <AppText variant="caption">{[c.issuer, c.year].filter(Boolean).join(' · ')}</AppText>
                </View>
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      <Card delay={270}>
        <AppText variant="title">{t('pros.detail.zone')}</AppText>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 8 }}>
          <MaterialCommunityIcons name="map-marker-radius-outline" size={22} color={colors.primary} />
          <AppText variant="body" style={{ flex: 1 }}>
            {[p.neighborhood, p.city?.name].filter(Boolean).join(', ')}
            {p.serviceRadiusKm ? `\n${t('pros.detail.radius', { n: p.serviceRadiusKm, city: p.city?.name ?? '' })}` : ''}
          </AppText>
        </View>
        {p.languages.length ? (
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 10 }}>
            <MaterialCommunityIcons name="translate" size={20} color={colors.primary} />
            <AppText variant="small" style={{ flex: 1 }}>{p.languages.join(', ')}</AppText>
          </View>
        ) : null}
        <AppText variant="caption" style={{ marginTop: 10 }}>{t('pros.detail.since', { date: formatDate(lang, p.user.memberSince) })}</AppText>
      </Card>

      <SectionTitle title={`${t('pros.detail.reviews')}${p.rating.count ? ` (${p.rating.count})` : ''}`} />
      {p.reviews.length ? p.reviews.map((r, i) => (
        <Card key={r.id} delay={Math.min(i, 5) * 40}>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <Avatar name={r.author.displayName} url={r.author.avatarUrl} size={38} />
            <View style={{ flex: 1 }}>
              <AppText variant="smallStrong">{r.author.displayName}</AppText>
              <Stars value={r.rating} size={13} showValue={false} />
            </View>
            <AppText variant="caption">{formatDate(lang, r.createdAt)}</AppText>
          </View>
          {r.comment ? <AppText variant="body" style={{ marginTop: 8 }}>{r.comment}</AppText> : null}
          {r.reply ? (
            <View style={{ marginTop: 10, backgroundColor: colors.blob, borderRadius: radius.md, padding: 10 }}>
              <AppText variant="small">{r.reply}</AppText>
            </View>
          ) : null}
        </Card>
      )) : <AppText variant="small" color={colors.muted}>{t('pros.detail.noReviews')}</AppText>}

      <Sheet visible={report} onClose={() => setReport(false)} title={t('pros.detail.report')}
        footer={<Button variant="danger" label={t('report.submit')} onPress={submitReport} />}>
        <OptionList options={REASONS.map((r) => ({ value: r, label: te(`reportReason.${r}`) }))} value={reason} onSelect={setReason} />
        <Input label={t('report.details')} multiline value={details} onChangeText={setDetails} />
      </Sheet>
    </Screen>
  );
}
