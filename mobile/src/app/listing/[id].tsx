import { useState } from 'react';
import { Alert, Linking, ScrollView, Share, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Listings, Messaging, Promotions, Reports } from '@/api/endpoints';
import type { ListingDetail, PaymentMethod, ReportReason } from '@/api/types';
import { errorMessage } from '@/api/client';
import { usePublicSettings } from '@/hooks/useCatalog';
import { useRequireAuth } from '@/hooks/useRequireAuth';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { colors, pastelFor, radius, shadow } from '@/theme';
import { formatDate, formatMoney, formatPrice, timeAgo } from '@/utils/format';
import { AppText, Avatar, Button, Card, Chip, EmptyState, IconButton, InfoBox, Input, ListRow, OptionList, Pill, PressableScale, Sheet, Skeleton, Stars } from '@/components/ui';
import { Gallery } from '@/components/listing/Gallery';
import { FavoriteButton } from '@/components/listing/FavoriteButton';
import { ListingCard } from '@/components/listing/ListingCard';
import { QuickReplies } from '@/components/QuickReplies';

const REASONS: ReportReason[] = ['SCAM', 'FAKE_LISTING', 'PROHIBITED_ITEM', 'INAPPROPRIATE', 'DUPLICATE', 'WRONG_CATEGORY', 'WRONG_PRICE', 'OTHER'];

/** Rafraîchit la fiche et toutes les listes qui affichent le macaron de candidature. */
function invalidateListLists(qc: ReturnType<typeof useQueryClient>, id: string) {
  for (const key of ['listing', 'recent', 'featured', 'search', 'favorites', 'similar']) void qc.invalidateQueries({ queryKey: [key] });
  void qc.invalidateQueries({ queryKey: ['listing', id] });
}

export default function ListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, te, lang } = useT();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const requireAuth = useRequireAuth();
  const settings = usePublicSettings();
  const [sheet, setSheet] = useState<'message' | 'phone' | 'report' | 'manage' | 'boost' | 'apply' | null>(null);
  const [message, setMessage] = useState('');
  const [reason, setReason] = useState<ReportReason>('SCAM');
  const [details, setDetails] = useState('');
  const [phone, setPhone] = useState<{ phone: string; whatsappUrl: string | null } | null>(null);
  const [expanded, setExpanded] = useState(false);

  const q = useQuery({ queryKey: ['listing', id], queryFn: () => Listings.detail(id) });
  const similar = useQuery({ queryKey: ['similar', id], queryFn: () => Listings.similar(id), enabled: Boolean(q.data) });
  const l = q.data;

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['listing', id] });
    void qc.invalidateQueries({ queryKey: ['my-listings'] });
  };

  const withdraw = () =>
    Alert.alert(t('listing.withdraw'), t('listing.withdrawConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('listing.withdraw'),
        style: 'destructive',
        onPress: async () => {
          try {
            await Listings.withdrawApplication(q.data!.myApplication!.id);
            toast.success(t('listing.withdrawn'));
            invalidateListLists(qc, id);
          } catch (e) {
            toast.error(errorMessage(e, t('common.unknownError')));
          }
        },
      },
    ]);

  const startChat = useMutation({
    mutationFn: () => Messaging.start({ listingId: id, body: message.trim() }),
    onSuccess: (res) => {
      setSheet(null);
      void qc.invalidateQueries({ queryKey: ['conversations'] });
      router.push(`/chat/${res.conversationId}`);
    },
    onError: (e) => toast.error(errorMessage(e, t('common.unknownError'))),
  });

  const owner = async (action: 'sold' | 'renew' | 'archive' | 'remove') => {
    try {
      if (action === 'sold') await Listings.sold(id);
      if (action === 'renew') await Listings.renew(id);
      if (action === 'archive') await Listings.archive(id);
      if (action === 'remove') {
        await Listings.remove(id);
        setSheet(null);
        router.back();
        return refresh();
      }
      setSheet(null);
      toast.success(t('common.saved'));
      refresh();
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    }
  };

  if (q.isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <Skeleton height={340} r={0} />
        <View style={{ padding: 16, gap: 12 }}>
          <Skeleton height={28} width="80%" />
          <Skeleton height={22} width="40%" />
          <Skeleton height={140} r={radius.lg} />
        </View>
      </View>
    );
  }
  if (!l) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 40 }}>
        <EmptyState kind="search" title={t('listing.notFound')} action={{ label: t('common.back'), onPress: () => router.back() }} />
      </View>
    );
  }

  const ordersEnabled = settings.data?.['orders.enabled'] !== false;
  const canBuy = !l.isOwner && l.status === 'ACTIVE' && l.type === 'SALE' && l.price && ordersEnabled;
  const isJob = l.type === 'JOB_OFFER';

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 140 }}>
        <Gallery images={l.images} fallbackColor={l.category.color ?? pastelFor(l.category.slug)} />

        <Animated.View entering={FadeInUp.springify().damping(18)} style={{ marginTop: -26, backgroundColor: colors.bg, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, gap: 16 }}>
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Pill label={te(`listingType.${l.type}`)} />
              {l.badges.featured ? <Pill label={t('badges.featured')} icon="star-four-points" color={colors.white} bg={colors.primary} /> : null}
              {l.badges.urgent ? <Pill label={t('badges.urgent')} icon="lightning-bolt" color={colors.white} bg={colors.coral} /> : null}
              {l.deliveryAvailable ? <Pill label={t('badges.delivery')} icon="moped-outline" color={colors.successDark} bg={colors.successSoft} /> : null}
              {l.condition ? <Pill label={te(`condition.${l.condition}`)} color={colors.inkStrong} bg={colors.segment} /> : null}
              {l.status !== 'ACTIVE' ? <Pill label={te(`status.${l.status}`)} color={colors.dangerDark} bg={colors.dangerSoft} /> : null}
            </View>
            <AppText variant="h1">{l.title}</AppText>
            <AppText variant="display" color={colors.primaryDark} style={{ fontSize: 27 }}>
              {formatPrice(lang, l.price, l.priceUnit, l.displayPrice)}
            </AppText>
            {l.displayPrice && l.price ? <AppText variant="caption">{formatMoney(l.price)}</AppText> : null}
            {l.isNegotiable ? <AppText variant="smallStrong" color={colors.successDark}>{t('common.negotiable')}</AppText> : null}
            <AppText variant="small">
              {l.location.city.name}{l.location.neighborhood ? ` · ${l.location.neighborhood}` : ''} · {timeAgo(lang, l.publishedAt ?? l.updatedAt)}
            </AppText>
            {l.moderation?.rejectionReason ? <InfoBox tone="warning" icon="alert" text={t('listing.rejectionReason', { reason: l.moderation.rejectionReason })} /> : null}
          </View>

          {l.attributes.length ? (
            <Card delay={60}>
              <AppText variant="title" style={{ marginBottom: 10 }}>{t('listing.details')}</AppText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 }}>
                {l.attributes.map((a) => (
                  <View key={a.key} style={{ width: '50%', paddingRight: 8 }}>
                    <AppText variant="caption">{a.label}</AppText>
                    <AppText variant="bodyStrong">{a.display}</AppText>
                  </View>
                ))}
                {l.type === 'SALE' && l.quantity > 1 ? (
                  <View style={{ width: '50%' }}>
                    <AppText variant="caption">{t('publish.quantity')}</AppText>
                    <AppText variant="bodyStrong">{l.quantity}</AppText>
                  </View>
                ) : null}
              </View>
            </Card>
          ) : null}

          <Card delay={100}>
            <AppText variant="title" style={{ marginBottom: 8 }}>{t('listing.description')}</AppText>
            <AppText variant="body" numberOfLines={expanded ? undefined : 7}>{l.description}</AppText>
            {l.description.length > 320 ? (
              <AppText variant="bodyStrong" color={colors.primaryDark} onPress={() => setExpanded((e) => !e)} style={{ marginTop: 8 }}>
                {expanded ? '−' : '+'} {t('common.seeAll')}
              </AppText>
            ) : null}
          </Card>

          <Card delay={140}>
            <AppText variant="title" style={{ marginBottom: 10 }}>{t('listing.location')}</AppText>
            <PressableScale
              scaleTo={0.98}
              onPress={() => l.location.latitude !== null && Linking.openURL(`https://maps.google.com/?q=${l.location.latitude},${l.location.longitude}`)}
              style={{ flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: colors.sky, borderRadius: radius.md, padding: 14 }}
            >
              <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
                <MaterialCommunityIcons name="map-marker-radius" size={26} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText variant="bodyStrong">{l.location.country.flag} {l.location.city.name}{l.location.region ? `, ${l.location.region.name}` : ''}</AppText>
                {l.location.neighborhood ? <AppText variant="small" color={colors.ink}>{l.location.neighborhood}</AppText> : null}
                {l.location.landmark ? <AppText variant="small" color={colors.ink}>📍 {l.location.landmark}</AppText> : null}
                {l.location.approximate ? <AppText variant="caption">{t('listing.approximate')}</AppText> : null}
              </View>
              <MaterialCommunityIcons name="open-in-new" size={20} color={colors.ink} />
            </PressableScale>
          </Card>

          <Card delay={180}>
            <PressableScale onPress={() => router.push(`/user/${l.seller.id}`)} scaleTo={0.98} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <Avatar name={l.seller.displayName} url={l.seller.avatarUrl} size={58} />
              <View style={{ flex: 1, gap: 3 }}>
                <AppText variant="title">{l.seller.shop?.name ?? l.seller.displayName}</AppText>
                <Stars value={l.seller.rating.average} count={l.seller.rating.count} />
                <AppText variant="caption">{t('listing.memberSince', { date: formatDate(lang, l.seller.memberSince) })}</AppText>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={28} color={colors.ink} />
            </PressableScale>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
              {l.seller.accountType === 'PROFESSIONAL' ? <Pill label={t('badges.pro')} icon="storefront-outline" /> : null}
              {l.seller.badges.identityVerified ? <Pill label={t('account.identityVerified')} icon="shield-check" color={colors.successDark} bg={colors.successSoft} /> : null}
              {l.seller.badges.phoneVerified ? <Pill label="☎︎ ✓" color={colors.successDark} bg={colors.successSoft} /> : null}
            </View>
          </Card>

          <InfoBox text={t('messages.safety')} icon="shield-alert-outline" />

          {similar.data?.length ? (
            <View style={{ gap: 12 }}>
              <AppText variant="h2">{t('listing.similar')}</AppText>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
                {similar.data.map((it, i) => <ListingCard key={it.id} item={it} index={i} width={180} />)}
              </ScrollView>
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <AppText variant="caption">{t('listing.reference', { ref: l.reference })} · {t('listing.views', { n: l.stats.views })}</AppText>
            {!l.isOwner ? (
              <AppText variant="smallStrong" color={colors.dangerDark} onPress={() => requireAuth(() => setSheet('report'))}>
                ⚑ {t('common.report')}
              </AppText>
            ) : null}
          </View>
        </Animated.View>
      </ScrollView>

      {/* Boutons flottants sur la photo */}
      <View style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' }}>
        <IconButton icon="chevron-left" onPress={() => router.back()} accessibilityLabel={t('common.back')} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <IconButton icon="share-variant-outline" onPress={() => Share.share({ message: t('listing.shareMessage', { title: l.title, ref: l.reference }) })} accessibilityLabel={t('common.share')} />
          {!l.isOwner ? <FavoriteButton listingId={l.id} initial={l.isFavorite} size={44} /> : null}
        </View>
      </View>

      {/* Barre d'actions */}
      <Animated.View entering={FadeInDown.delay(200).springify()} style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.white, paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 12, flexDirection: 'row', gap: 10, borderTopLeftRadius: 24, borderTopRightRadius: 24 }, shadow.card]}>
        {l.isOwner ? (
          <>
            <View style={{ flex: 1 }}><Button variant="secondary" icon="pencil-outline" label={t('common.edit')} onPress={() => router.push({ pathname: '/publish/new', params: { id: l.id } })} /></View>
            <View style={{ flex: 1 }}><Button variant="indigo" icon="cog-outline" label={t('listing.ownerActions')} onPress={() => setSheet('manage')} /></View>
          </>
        ) : isJob ? (
          l.myApplication ? (
            <>
              <View style={{ flex: 1 }}>
                <Button variant="secondary" icon="check-circle-outline" label={te(`applicationStatus.${l.myApplication.status}`)} disabled onPress={() => undefined} />
              </View>
              {l.myApplication.status !== 'HIRED' && l.myApplication.status !== 'REJECTED' ? (
                <IconButton icon="undo-variant" size={54} color={colors.dangerDark} bg={colors.dangerSoft} accessibilityLabel={t('listing.withdraw')} onPress={withdraw} />
              ) : null}
            </>
          ) : (
            <View style={{ flex: 1 }}><Button icon="briefcase-check-outline" label={t('listing.apply')} onPress={() => requireAuth(() => setSheet('apply'))} /></View>
          )
        ) : (
          <>
            {l.contact.phoneAvailable ? (
              <IconButton
                icon="phone"
                size={54}
                color={colors.white}
                bg={colors.navy}
                onPress={() =>
                  requireAuth(async () => {
                    try {
                      setPhone(await Listings.revealPhone(l.id));
                      setSheet('phone');
                    } catch (e) {
                      toast.error(errorMessage(e, t('listing.phoneHidden')));
                    }
                  })
                }
                accessibilityLabel={t('listing.revealPhone')}
              />
            ) : null}
            {l.contact.allowMessages ? (
              <View style={{ flex: 1 }}>
                <Button
                  variant={canBuy ? 'secondary' : 'primary'}
                  icon="message-text-outline"
                  label={canBuy ? t('messages.title') : t('listing.message')}
                  onPress={() => requireAuth(() => { setMessage(t('messages.firstMessage', { title: l.title })); setSheet('message'); })}
                />
              </View>
            ) : null}
            {canBuy ? (
              <View style={{ flex: 1 }}><Button icon="cart-outline" label={t('listing.buy')} onPress={() => requireAuth(() => router.push(`/checkout/${l.id}`))} /></View>
            ) : null}
          </>
        )}
      </Animated.View>

      <Sheet visible={sheet === 'message'} onClose={() => setSheet(null)} title={t('listing.message')} footer={<Button label={t('common.send')} icon="send" loading={startChat.isPending} disabled={!message.trim()} onPress={() => startChat.mutate()} />}>
        <AppText variant="smallStrong" color={colors.inkSoft}>{t('messages.quickTitle')}</AppText>
        <QuickReplies role="BUYER" listing={{ type: l.type, rootCategorySlug: l.breadcrumb[0]?.slug }} onPick={setMessage} />
        <Input multiline value={message} onChangeText={setMessage} />
        <InfoBox text={t('messages.safety')} icon="shield-alert-outline" />
      </Sheet>

      <Sheet visible={sheet === 'phone'} onClose={() => setSheet(null)} title={l.seller.displayName}>
        <AppText variant="display" center color={colors.primaryDark}>{phone?.phone}</AppText>
        <Button icon="phone" label={t('listing.call')} onPress={() => phone && Linking.openURL(`tel:${phone.phone}`)} />
        {phone?.whatsappUrl ? <Button variant="secondary" icon="whatsapp" label={t('listing.whatsapp')} onPress={() => Linking.openURL(phone.whatsappUrl!)} /> : null}
        <InfoBox text={t('home.tip1Body')} icon="shield-alert-outline" tone="warning" />
      </Sheet>

      <Sheet
        visible={sheet === 'report'}
        onClose={() => setSheet(null)}
        title={t('report.title')}
        footer={
          <Button
            variant="danger"
            label={t('report.submit')}
            onPress={async () => {
              try {
                await Reports.create('LISTING', l.id, reason, details || undefined);
                setSheet(null);
                setDetails('');
                toast.success(t('report.thanks'));
              } catch (e) {
                toast.error(errorMessage(e, t('common.unknownError')));
              }
            }}
          />
        }
      >
        <OptionList options={REASONS.map((r) => ({ value: r, label: te(`reportReason.${r}`) }))} value={reason} onSelect={setReason} />
        <Input label={t('report.details')} multiline value={details} onChangeText={setDetails} />
      </Sheet>

      <ApplySheet visible={sheet === 'apply'} onClose={() => setSheet(null)} listing={l} />
      <BoostSheet visible={sheet === 'boost'} onClose={() => setSheet(null)} listing={l} />

      <Sheet visible={sheet === 'manage'} onClose={() => setSheet(null)} title={t('listing.ownerActions')}>
        <Card padded={false} style={{ paddingHorizontal: 16 }} animated={false}>
          {l.status === 'ACTIVE' ? <ListRow icon="rocket-launch-outline" title={t('listing.promote')} onPress={() => setSheet('boost')} /> : null}
          {l.status === 'ACTIVE' && l.type === 'SALE' ? <ListRow icon="check-decagram-outline" title={t('listing.markSold')} onPress={() => owner('sold')} /> : null}
          {['EXPIRED', 'ARCHIVED', 'SOLD', 'ACTIVE'].includes(l.status) ? <ListRow icon="refresh" title={t('listing.renew')} onPress={() => owner('renew')} /> : null}
          {['DRAFT', 'REJECTED'].includes(l.status) ? <ListRow icon="send-outline" title={t('publish.publishNow')} onPress={async () => { if (l.images.length === 0) { setSheet(null); toast.error(t('publish.minPhotos', { count: 1 })); router.push({ pathname: '/publish/new', params: { id: l.id } }); return; } try { await Listings.publish(l.id); refresh(); setSheet(null); toast.success(t('common.saved')); } catch (e) { toast.error(errorMessage(e, t('common.unknownError'))); } }} /> : null}
          {l.status !== 'ARCHIVED' ? <ListRow icon="archive-outline" title={t('listing.archive')} onPress={() => owner('archive')} /> : null}
          <ListRow
            icon="delete-outline"
            title={t('common.delete')}
            danger
            divider={false}
            onPress={() => Alert.alert(t('common.delete'), t('listing.deleteConfirm'), [{ text: t('common.cancel'), style: 'cancel' }, { text: t('common.delete'), style: 'destructive', onPress: () => owner('remove') }])}
          />
        </Card>
      </Sheet>
    </View>
  );
}

function ApplySheet({ visible, onClose, listing }: { visible: boolean; onClose: () => void; listing: ListingDetail }) {
  const { t } = useT();
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const m = useMutation({
    mutationFn: () => Listings.apply(listing.id, text.trim() || undefined),
    onSuccess: () => {
      onClose();
      toast.success(t('listing.applyDone'));
      // la candidature est partie : on rafraîchit les listes (macaron « Candidature envoyée ») et on referme la page
      invalidateListLists(qc, listing.id);
      router.back();
    },
    onError: (e) => toast.error(errorMessage(e, t('common.unknownError'))),
  });
  return (
    <Sheet visible={visible} onClose={onClose} title={t('listing.apply')} footer={<Button label={t('common.send')} loading={m.isPending} onPress={() => m.mutate()} />}>
      <Input label={t('listing.coverLetter')} multiline value={text} onChangeText={setText} />
      <InfoBox text={t('proProfile.intro')} />
      <Button variant="secondary" icon="card-account-details-outline" label={t('account.proProfile')} onPress={() => { onClose(); router.push('/pro-profile'); }} />
    </Sheet>
  );
}

function BoostSheet({ visible, onClose, listing }: { visible: boolean; onClose: () => void; listing: ListingDetail }) {
  const { t, te } = useT();
  const plans = useQuery({ queryKey: ['plans'], queryFn: Promotions.plans, enabled: visible });
  const settings = usePublicSettings();
  const [planId, setPlanId] = useState<string | null>(null);
  const [method, setMethod] = useState<PaymentMethod>('MOBILE_MONEY');
  const [ref, setRef] = useState('');
  const methods = ((settings.data?.['payments.methods'] as PaymentMethod[] | undefined) ?? ['MOBILE_MONEY']).filter((m) => m !== 'CASH_ON_DELIVERY');
  const m = useMutation({
    mutationFn: () => Promotions.request(listing.id, planId!, method, ref || undefined),
    onSuccess: () => {
      onClose();
      toast.success(t('common.sendSuccess'));
    },
    onError: (e) => toast.error(errorMessage(e, t('common.unknownError'))),
  });
  return (
    <Sheet visible={visible} onClose={onClose} title={t('listing.boostTitle')} footer={<Button label={t('common.confirm')} disabled={!planId} loading={m.isPending} onPress={() => m.mutate()} />}>
      <AppText variant="body">{t('listing.boostBody')}</AppText>
      {(plans.data ?? []).map((p) => (
        <PressableScale key={p.id} onPress={() => setPlanId(p.id)} scaleTo={0.98} style={[{ backgroundColor: colors.white, borderRadius: radius.lg, padding: 16, borderWidth: 2, borderColor: planId === p.id ? colors.primary : 'transparent', gap: 4 }, shadow.soft]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <AppText variant="title" style={{ flex: 1 }}>{p.name}</AppText>
            <AppText variant="price" color={colors.primaryDark}>{formatMoney(p.displayPrice ?? p.price)}</AppText>
          </View>
          {p.description ? <AppText variant="small">{p.description}</AppText> : null}
        </PressableScale>
      ))}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {methods.map((mm) => <Chip key={mm} label={te(`payment.${mm}`)} selected={method === mm} onPress={() => setMethod(mm)} />)}
      </View>
      <Input label={t('listing.paymentReference')} value={ref} onChangeText={setRef} />
    </Sheet>
  );
}
