import { useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, Share, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Billing, Listings, Messaging, Orders, Promotions, Reports } from '@/api/endpoints';
import type { ListingDetail, ListingImage, PaymentMethod, ReportReason } from '@/api/types';
import { errorMessage } from '@/api/client';
import { usePublicSettings } from '@/hooks/useCatalog';
import { useRequireAuth } from '@/hooks/useRequireAuth';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { useAuth } from '@/store/auth';
import { colors, pastelFor, radius, shadow } from '@/theme';
import { formatDate, formatMoney, formatListingPrice, timeAgo, replyBucket } from '@/utils/format';
import { AppText, Avatar, Button, Card, Chip, EmptyState, IconButton, InfoBox, Input, ListRow, OptionList, Pill, PressableScale, Sheet, Skeleton, Stars, VerifiedPhone } from '@/components/ui';
import { MatchesBanner } from '@/components/listing/MatchesBanner';
import { Gallery } from '@/components/listing/Gallery';
import { FavoriteButton } from '@/components/listing/FavoriteButton';
import { ListingCard } from '@/components/listing/ListingCard';
import { QuickReplies } from '@/components/QuickReplies';
import { TrustPill } from '@/components/TrustMeter';
import { RentalCard } from '@/components/rental/RentalCard';
import { RentalBookingSheet } from '@/components/rental/RentalBookingSheet';
import { Rentals } from '@/api/rentals';
import { AdBanner } from '@/components/AdBanner';
import { PayModePicker, PromoField, type AppliedPromo, type PayMode } from '@/components/PayOptions';
import { track } from '@/analytics/track';
import { startPayment } from '@/utils/payment';
import { listingUrl } from '@/utils/site';
import { availabilityOf, isOpenOrder, refreshSales, saleLabelKey } from '@/utils/sale';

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
  const me = useAuth((s) => s.user);
  const settings = usePublicSettings();
  const [sheet, setSheet] = useState<'message' | 'phone' | 'report' | 'manage' | 'boost' | 'apply' | null>(null);
  const [message, setMessage] = useState('');
  const [reason, setReason] = useState<ReportReason>('SCAM');
  const [details, setDetails] = useState('');
  const [phone, setPhone] = useState<{ phone: string; verified?: boolean; whatsappUrl: string | null } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [rentOpen, setRentOpen] = useState(false);

  const q = useQuery({ queryKey: ['listing', id], queryFn: () => Listings.detail(id) });
  const similar = useQuery({ queryKey: ['similar', id], queryFn: () => Listings.similar(id), enabled: Boolean(q.data) });
  const l = q.data;
  // Location de véhicule : tarifs jour / semaine / mois (uniquement pour la catégorie « Location de véhicules »)
  const isVehicleRental = Boolean(l?.breadcrumb.some((c) => c.slug === 'location-vehicules'));
  const rental = useQuery({ queryKey: ['rental', id], queryFn: () => Rentals.offer(id), enabled: isVehicleRental, retry: false });
  const viewedId = l?.id;
  useEffect(() => {
    if (viewedId) track('listing_view', { id: viewedId });
  }, [viewedId]);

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

  const deletePhoto = (img: ListingImage) =>
    Alert.alert(t('listing.deletePhoto'), t('listing.deletePhotoConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            // identifiant réel : l'écran peut avoir été ouvert avec la référence de l'annonce
            await Listings.removeImage(q.data!.id, img.id);
            toast.success(t('listing.photoDeleted'));
            invalidateListLists(qc, id);
            void qc.invalidateQueries({ queryKey: ['my-listings'] });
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
      track('contact', { id, via: 'message' });
      toast.success(t('common.messageSent'));
      void qc.invalidateQueries({ queryKey: ['conversations'] });
      router.push(`/chat/${res.conversationId}`);
    },
    onError: (e) => toast.error(errorMessage(e, t('common.unknownError'))),
  });

  const owner = async (action: 'sold' | 'renew' | 'archive' | 'remove') => {
    try {
      // identifiant réel : l'écran peut avoir été ouvert avec la référence de l'annonce
      const listingId = q.data!.id;
      if (action === 'sold') await Listings.sold(listingId);
      if (action === 'renew') await Listings.renew(listingId);
      if (action === 'archive') await Listings.archive(listingId);
      if (action === 'remove') await Listings.remove(listingId);
      setSheet(null);
      toast.success(t(({ sold: 'sale.toastSold', renew: 'sale.toastRenewed', archive: 'sale.toastArchived', remove: 'sale.toastDeleted' } as const)[action]));
      if (action === 'remove') router.back();
      refreshSales(qc);
    } catch (e) {
      setSheet(null);
      toast.error(errorMessage(e, t('common.unknownError')));
    }
  };

  const confirmSold = () =>
    Alert.alert(t('sale.soldTitle'), t('sale.soldConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('listing.markSold'), onPress: () => void owner('sold') },
    ]);

  const openOrderChat = async (orderId: string) => {
    try {
      const res = await Orders.conversation(orderId);
      router.push(`/chat/${res.conversationId}`);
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
  const availability = availabilityOf(l);
  const saleKey = saleLabelKey(availability, l.type);
  const myOrder = l.myOrder ?? null;
  const openOrder = isOpenOrder(myOrder?.status);
  // l'annonce n'est plus libre pour moi : plus d'appel, de « toujours disponible ? » ni de bouton d'achat
  const closed = !l.isOwner && l.status !== 'ACTIVE' && l.type !== 'JOB_OFFER';
  const reserved = availability === 'RESERVED';
  const canOrder = !l.isOwner && !openOrder && l.status === 'ACTIVE' && (l.type === 'SALE' || l.type === 'RENT') && l.price && ordersEnabled;
  const rentalOffer = rental.data?.offer && rental.data.offer.isActive ? rental.data.offer : null;
  const canBook = Boolean(!l.isOwner && l.status === 'ACTIVE' && rentalOffer);
  const canBuy = canOrder && !rentalOffer;
  const isJob = l.type === 'JOB_OFFER';
  const wanted = l.type === 'WANTED';

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: (l.isOwner ? 200 : 140) + insets.bottom }}>
        <View>
          <Gallery images={l.images} fallbackColor={l.category.color ?? pastelFor(l.category.slug)} onDelete={l.canDeleteImages ? deletePhoto : undefined} />
          {/* tampon « Vendu / Réservé » posé sur la photo */}
          {saleKey ? (
            <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 26, alignItems: 'center', justifyContent: 'center' }}>
              <Animated.View entering={ZoomIn.delay(250).springify().damping(11)} style={{ transform: [{ rotate: '-8deg' }] }}>
                <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 22, paddingVertical: 10, borderRadius: radius.md, borderWidth: 3, borderColor: colors.white, backgroundColor: reserved ? colors.warning : colors.dangerDark }, shadow.card]}>
                  <MaterialCommunityIcons name={reserved ? 'clock-outline' : 'check-decagram'} size={24} color={colors.white} />
                  <AppText variant="h2" color={colors.white}>{t(saleKey).toUpperCase()}</AppText>
                </View>
              </Animated.View>
            </View>
          ) : null}
        </View>

        <Animated.View entering={FadeInUp.springify().damping(18)} style={{ marginTop: -26, backgroundColor: colors.bg, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, gap: 16 }}>
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Pill label={te(`listingType.${l.type}`)} />
              {l.badges.featured ? <Pill label={t('badges.featured')} icon="star-four-points" color={colors.white} bg={colors.primary} /> : null}
              {l.badges.urgent ? <Pill label={t('badges.urgent')} icon="lightning-bolt" color={colors.white} bg={colors.coral} /> : null}
              {l.deliveryAvailable && !wanted ? <Pill label={t('badges.delivery')} icon="moped-outline" color={colors.successDark} bg={colors.successSoft} /> : null}
              {l.condition ? <Pill label={te(`condition.${l.condition}`)} color={colors.inkStrong} bg={colors.segment} /> : null}
              {l.status !== 'ACTIVE' ? <Pill label={saleKey ? t(saleKey) : te(`status.${l.status}`)} color={colors.dangerDark} bg={colors.dangerSoft} /> : null}
            </View>
            <AppText variant="h1">{l.title}</AppText>
            <AppText variant="display" color={colors.primaryDark} style={{ fontSize: 27 }}>
              {formatListingPrice(lang, l.type, l.price, l.priceUnit, l.displayPrice)}
            </AppText>
            {l.displayPrice && l.price ? <AppText variant="caption">{formatMoney(l.price)}</AppText> : null}
            {l.isNegotiable && !wanted ? <AppText variant="smallStrong" color={colors.successDark}>{t('common.negotiable')}</AppText> : null}
            <AppText variant="small">
              {l.location.city.name}{l.location.neighborhood ? ` · ${l.location.neighborhood}` : ''} · {timeAgo(lang, l.publishedAt ?? l.updatedAt)}
            </AppText>
            {l.moderation?.rejectionReason ? <InfoBox tone="warning" icon="alert" text={t('listing.rejectionReason', { reason: l.moderation.rejectionReason })} /> : null}
          </View>

          {myOrder ? (
            <PressableScale onPress={() => router.push(`/orders/${myOrder.id}`)} scaleTo={0.98} accessibilityRole="button">
              <InfoBox tone="success" icon="shopping-outline" text={`${t(openOrder ? 'sale.myOrderOpen' : 'sale.myOrderDone', { ref: myOrder.reference })} ${t('sale.view')} ›`} />
            </PressableScale>
          ) : closed ? (
            <InfoBox
              tone="warning"
              icon={reserved ? 'clock-outline' : 'information-outline'}
              text={t(saleKey === 'sale.rented' ? 'sale.rentedBanner' : reserved ? 'sale.reservedBanner' : saleKey ? 'sale.soldBanner' : 'sale.goneBanner')}
            />
          ) : null}
          {l.isOwner && reserved ? (
            <PressableScale onPress={() => router.push({ pathname: '/orders', params: { role: 'seller' } })} scaleTo={0.98} accessibilityRole="button">
              <InfoBox tone="warning" icon="clock-outline" text={`${t('sale.ownerReserved')} ${t('sale.seeOrders')} ›`} />
            </PressableScale>
          ) : null}

          {wanted && l.isOwner && l.status === 'ACTIVE' ? <MatchesBanner listingId={l.id} /> : null}
          {wanted && !l.isOwner ? <InfoBox text={t('listing.wantedIntro')} icon="hand-wave-outline" /> : null}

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

          {isVehicleRental && rental.data?.offer ? (
            <RentalCard listingId={l.id} offer={rental.data.offer} busy={rental.data.busy} isOwner={l.isOwner} onBook={() => requireAuth(() => setRentOpen(true))} />
          ) : null}
          {isVehicleRental && l.isOwner && !rental.data?.offer && !rental.isLoading ? (
            <PressableScale onPress={() => router.push(`/rental-setup/${l.id}`)} scaleTo={0.98} accessibilityRole="button">
              <InfoBox icon="car-key" tone="warning" text={`${t('rental.setupBanner')} ${t('rental.setupBannerBody')}`} />
            </PressableScale>
          ) : null}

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
                {!l.isOwner && l.sellerReplyHours ? (
                  <Animated.View entering={FadeInDown.delay(260).springify()} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <MaterialCommunityIcons name={l.sellerReplyHours <= 1 ? 'lightning-bolt' : 'clock-fast'} size={14} color={l.sellerReplyHours < 24 ? colors.successDark : colors.warning} />
                    <AppText variant="smallStrong" color={l.sellerReplyHours < 24 ? colors.successDark : colors.warning} style={{ flexShrink: 1 }}>
                      {t(`replyTime.${replyBucket(l.sellerReplyHours)}`, { n: l.sellerReplyHours })}
                    </AppText>
                  </Animated.View>
                ) : null}
              </View>
              <MaterialCommunityIcons name="chevron-right" size={28} color={colors.ink} />
            </PressableScale>
            {/* pas de ligne vide quand le vendeur n'a aucun badge */}
            {l.seller.accountType === 'PROFESSIONAL' || l.seller.badges.identityVerified || l.seller.badges.phoneVerified || (l.seller.trust && l.seller.trust.level !== 'NEW') ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
              {l.seller.accountType === 'PROFESSIONAL' ? <Pill label={t('badges.pro')} icon="storefront-outline" /> : null}
              {l.seller.badges.identityVerified ? <Pill label={t('account.identityVerified')} icon="shield-check" color={colors.successDark} bg={colors.successSoft} /> : null}
              {l.seller.badges.phoneVerified ? <VerifiedPhone explain /> : null}
              <TrustPill trust={l.seller.trust} />
            </View>
            ) : null}
            {/* note aux acheteurs : le vendeur a-t-il été vérifié par Occa'Z ? (pas pour le propriétaire) */}
            {!l.isOwner ? (
              <View style={{ marginTop: 12 }}>
                {l.seller.badges.identityVerified ? (
                  <InfoBox tone="success" icon="shield-check" text={t('listing.sellerVerifiedNote')} />
                ) : (
                  <InfoBox tone="warning" icon="shield-alert-outline" text={t('listing.sellerUnverifiedNote')} />
                )}
              </View>
            ) : null}
          </Card>

          {l.isOwner && !l.seller.badges.phoneVerified && me?.phoneVerificationAvailable ? (
            <Card delay={200}>
              <PressableScale onPress={() => router.push('/verify-phone')} scaleTo={0.98} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: colors.successSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <MaterialCommunityIcons name="phone-check" size={24} color={colors.successDark} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="bodyStrong">{t('verified.nudge')}</AppText>
                  <AppText variant="caption">{t('verified.nudgeBody')}</AppText>
                </View>
                <MaterialCommunityIcons name="chevron-right" size={26} color={colors.ink} />
              </PressableScale>
            </Card>
          ) : null}

          <InfoBox text={t('messages.safety')} icon="shield-alert-outline" />

          <AdBanner placement="LISTING_BOTTOM" />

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
          <IconButton icon="share-variant-outline" onPress={() => { track('listing_share', { id: l.id }); void Share.share({ message: `${t('listing.shareMessage', { title: l.title, ref: l.reference })}${listingUrl(l.reference) ? `\n${listingUrl(l.reference)}` : ''}` }); }} accessibilityLabel={t('common.share')} />
          {!l.isOwner ? <FavoriteButton listingId={l.id} initial={l.isFavorite} size={44} /> : null}
        </View>
      </View>

      {/* Barre d'actions */}
      <Animated.View entering={FadeInDown.delay(200).springify()} style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.white, paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 12, flexDirection: 'row', flexWrap: l.isOwner ? 'wrap' : 'nowrap', gap: 10, borderTopLeftRadius: 24, borderTopRightRadius: 24 }, shadow.card]}>
        {l.isOwner ? (
          <>
            {/* largeur selon le libellé ; si les deux ne tiennent pas côte à côte (petit écran, grande police), ils passent l'un sous l'autre */}
            <View style={{ flexGrow: 1 }}><Button small style={{ height: 50, paddingHorizontal: 14 }} variant="secondary" icon="pencil-outline" label={t('common.edit')} onPress={() => router.push({ pathname: '/publish/new', params: { id: l.id } })} /></View>
            <View style={{ flexGrow: 1 }}><Button small style={{ height: 50, paddingHorizontal: 14 }} variant="indigo" icon="cog-outline" label={t('listing.ownerActions')} onPress={() => setSheet('manage')} /></View>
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
        ) : closed ? (
          // vendue, réservée ou retirée : on suit sa commande, ou on cherche ailleurs
          myOrder ? (
            <>
              <IconButton icon="message-text-outline" size={54} color={colors.successDark} bg={colors.successSoft} accessibilityLabel={t('orders.contact')} onPress={() => void openOrderChat(myOrder.id)} />
              <View style={{ flex: 1 }}><Button icon="package-variant-closed" label={t(openOrder ? 'sale.follow' : 'sale.view')} onPress={() => router.push(`/orders/${myOrder.id}`)} /></View>
            </>
          ) : (
            <View style={{ flex: 1 }}><Button variant="secondary" icon="magnify" label={t('sale.findSimilar')} onPress={() => router.navigate('/search')} /></View>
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
                      track('contact', { id: l.id, via: 'phone' });
                      setSheet('phone');
                    } catch (e) {
                      toast.error(errorMessage(e, t('listing.phoneHidden')));
                    }
                  })
                }
                accessibilityLabel={t('listing.revealPhone')}
              />
            ) : null}
            {l.contact.whatsappAvailable ? (
              <IconButton
                icon="whatsapp"
                size={54}
                color={colors.white}
                bg="#25D366"
                onPress={() =>
                  requireAuth(async () => {
                    try {
                      const r = await Listings.revealPhone(l.id);
                      track('contact', { id: l.id, via: 'whatsapp' });
                      if (r.whatsappUrl) await Linking.openURL(r.whatsappUrl);
                    } catch (e) {
                      toast.error(errorMessage(e, t('listing.phoneHidden')));
                    }
                  })
                }
                accessibilityLabel={t('listing.whatsapp')}
              />
            ) : null}
            {l.contact.allowMessages ? (
              <View style={{ flex: 1 }}>
                <Button
                  compact={Boolean(canBuy || canBook || openOrder)}
                  variant={canBuy || canBook || openOrder ? 'secondary' : 'primary'}
                  icon="message-text-outline"
                  label={canBuy || canBook || openOrder ? t('messages.title') : wanted ? t('listing.haveIt') : t('listing.message')}
                  onPress={() => requireAuth(() => { setMessage(myOrder ? t('messages.aboutOrder', { ref: myOrder.reference }) : t(wanted ? 'messages.firstWanted' : 'messages.firstMessage', { title: l.title })); setSheet('message'); })}
                />
              </View>
            ) : null}
            {canBook ? (
              <View style={{ flex: 1 }}><Button compact icon="calendar-check" label={t('rental.book')} onPress={() => requireAuth(() => setRentOpen(true))} /></View>
            ) : null}
            {openOrder && myOrder ? (
              <View style={{ flex: 1 }}><Button compact icon="package-variant-closed" label={t('sale.follow')} onPress={() => router.push(`/orders/${myOrder.id}`)} /></View>
            ) : null}
            {canBuy ? (
              <View style={{ flex: 1 }}><Button compact icon={l.type === 'RENT' ? 'home-clock-outline' : 'cart-outline'} label={l.type === 'RENT' ? t('diaspora.rentCta') : t('listing.buy')} onPress={() => requireAuth(() => router.push(`/checkout/${l.id}`))} /></View>
            ) : null}
          </>
        )}
      </Animated.View>

      <Sheet visible={sheet === 'message'} onClose={() => setSheet(null)} title={wanted ? t('listing.haveIt') : t('listing.message')} footer={<Button label={t('common.send')} icon="send" loading={startChat.isPending} disabled={!message.trim()} onPress={() => startChat.mutate()} />}>
        <AppText variant="smallStrong" color={colors.inkSoft}>{t('messages.quickTitle')}</AppText>
        <QuickReplies role="BUYER" listing={{ type: l.type, rootCategorySlug: l.breadcrumb[0]?.slug, availability }} order={myOrder} onPick={setMessage} />
        <Input multiline value={message} onChangeText={setMessage} />
        <InfoBox text={t('messages.safety')} icon="shield-alert-outline" />
      </Sheet>

      <Sheet visible={sheet === 'phone'} onClose={() => setSheet(null)} title={l.seller.displayName}>
        <AppText variant="display" center color={colors.primaryDark}>{phone?.phone}</AppText>
        {phone?.verified ? <View style={{ alignItems: 'center' }}><VerifiedPhone /></View> : null}
        {phone && phone.verified === false && l.seller.badges.phoneVerified ? <InfoBox text={t('verified.otherNumber')} icon="phone-alert-outline" tone="warning" /> : null}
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

      {rentalOffer && rental.data ? <RentalBookingSheet visible={rentOpen} onClose={() => setRentOpen(false)} listingId={l.id} offer={rentalOffer} busy={rental.data.busy} /> : null}
      <ApplySheet visible={sheet === 'apply'} onClose={() => setSheet(null)} listing={l} />
      <BoostSheet visible={sheet === 'boost'} onClose={() => setSheet(null)} listing={l} />

      <Sheet visible={sheet === 'manage'} onClose={() => setSheet(null)} title={t('listing.ownerActions')}>
        <Card padded={false} style={{ paddingHorizontal: 16 }} animated={false}>
          {l.status === 'ACTIVE' ? <ListRow icon="rocket-launch-outline" title={t('listing.promote')} onPress={() => setSheet('boost')} /> : null}
          {l.status === 'ACTIVE' && l.type === 'SALE' ? <ListRow icon="check-decagram-outline" title={t('listing.markSold')} onPress={confirmSold} /> : null}
          {isVehicleRental ? <ListRow icon="car-key" title={t('rental.manage')} onPress={() => { setSheet(null); router.push(`/rental-setup/${l.id}`); }} /> : null}
          {!reserved && ['EXPIRED', 'ARCHIVED', 'SOLD', 'ACTIVE'].includes(l.status) ? <ListRow icon="refresh" title={t('listing.renew')} onPress={() => owner('renew')} /> : null}
          {['DRAFT', 'REJECTED'].includes(l.status) ? <ListRow icon="send-outline" title={t('publish.publishNow')} onPress={async () => { if (l.images.length === 0 && !wanted) { setSheet(null); toast.error(t('publish.minPhotos', { count: 1 })); router.push({ pathname: '/publish/new', params: { id: l.id } }); return; } try { await Listings.publish(l.id); refresh(); setSheet(null); toast.success(t('common.saved')); } catch (e) { toast.error(errorMessage(e, t('common.unknownError'))); } }} /> : null}
          {reserved ? <ListRow icon="shopping-outline" title={t('sale.seeOrders')} divider={false} onPress={() => { setSheet(null); router.push({ pathname: '/orders', params: { role: 'seller' } }); }} /> : null}
          {!reserved && l.status !== 'ARCHIVED' ? <ListRow icon={wanted ? 'check-decagram-outline' : 'archive-outline'} title={wanted ? t('listing.found') : t('listing.archive')} onPress={() => owner('archive')} /> : null}
          {!reserved ? (
            <ListRow
              icon="delete-outline"
              title={t('common.delete')}
              danger
              divider={false}
              onPress={() => Alert.alert(t('common.delete'), t('listing.deleteConfirm'), [{ text: t('common.cancel'), style: 'cancel' }, { text: t('common.delete'), style: 'destructive', onPress: () => owner('remove') }])}
            />
          ) : null}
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
  const { t } = useT();
  const qc = useQueryClient();
  const plans = useQuery({ queryKey: ['plans'], queryFn: Promotions.plans, enabled: visible });
  const config = useQuery({ queryKey: ['billing-config'], queryFn: Billing.config, enabled: visible, staleTime: 60_000 });
  const ent = useQuery({ queryKey: ['entitlements'], queryFn: Billing.entitlements, enabled: visible });
  const [planId, setPlanId] = useState<string | null>(null);
  const [op, setOp] = useState<string | null>(null);
  const [ref, setRef] = useState('');
  const [mode, setMode] = useState<PayMode>('online');
  const [promo, setPromo] = useState<AppliedPromo | null>(null);
  const [useCredit, setUseCredit] = useState(false);
  const free = Boolean(config.data?.free.promotions);
  const onlineAvailable = Boolean(config.data?.onlinePayment);
  const online = onlineAvailable && mode === 'online';
  const credits = ent.data?.boostCredits ?? 0;
  const plan = (plans.data ?? []).find((p) => p.id === planId) ?? null;
  const finalAmount = plan ? (promo ? promo.quote.finalAmount : plan.price.amount) : 0;
  const operators = Object.entries(config.data?.paymentInstructions ?? {}).filter(([, v]) => v.number?.trim());
  const chosen = operators.find(([n]) => n === (op ?? operators[0]?.[0]))?.[1];
  const needsPayment = !free && !useCredit && finalAmount > 0;
  const m = useMutation({
    mutationFn: () =>
      Promotions.request(listing.id, planId!, 'MOBILE_MONEY', needsPayment && !online ? ref.trim() : undefined, {
        online: needsPayment && online ? true : undefined,
        promoCode: !useCredit && !free ? promo?.code : undefined,
        useCredit: useCredit || undefined,
      }),
    onSuccess: (r) => {
      onClose();
      setRef('');
      setPromo(null);
      setUseCredit(false);
      void qc.invalidateQueries({ queryKey: ['entitlements'] });
      if (r?.payment) {
        track('payment_start', { purpose: 'PROMOTION' });
        startPayment(r.payment);
        return;
      }
      toast.success(free || useCredit || !needsPayment ? t('plans.boostActivated') : t('common.sendSuccess'));
      void qc.invalidateQueries({ queryKey: ['listing', listing.id] });
      void qc.invalidateQueries({ queryKey: ['featured'] });
    },
    onError: (e) => toast.error(errorMessage(e, t('common.unknownError'))),
  });
  const cta = useCredit ? t('promo.useCredit') : free ? t('plans.boostFreeCta') : needsPayment && online ? `${t('pay.payNow')} · ${formatMoney({ amount: finalAmount, currency: plan?.price.currency ?? 'XOF' })}` : t('common.confirm');
  return (
    <Sheet visible={visible} onClose={onClose} title={t('listing.boostTitle')} footer={<Button label={cta} icon={useCredit ? 'rocket-launch-outline' : free ? 'gift-outline' : online && needsPayment ? 'flash' : undefined} disabled={!planId || (needsPayment && !online && ref.trim().length < 4)} loading={m.isPending} onPress={() => m.mutate()} />}>
      {free ? <InfoBox tone="success" icon="gift-outline" text={t('plans.boostFree')} /> : <AppText variant="body">{t('listing.boostBody')}</AppText>}
      {(plans.data ?? []).map((p) => (
        <PressableScale key={p.id} onPress={() => setPlanId(p.id)} scaleTo={0.98} style={[{ backgroundColor: colors.white, borderRadius: radius.lg, padding: 16, borderWidth: 2, borderColor: planId === p.id ? colors.primary : 'transparent', gap: 4 }, shadow.soft]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <AppText variant="title" style={{ flex: 1 }}>{p.name}</AppText>
            {free || useCredit ? <Pill label={useCredit ? t('promo.oneCredit') : t('plans.free')} color={colors.successDark} bg={colors.successSoft} icon="gift-outline" /> : <AppText variant="price" color={colors.primaryDark}>{formatMoney(p.displayPrice ?? p.price)}</AppText>}
          </View>
          {p.description ? <AppText variant="small">{p.description}</AppText> : null}
        </PressableScale>
      ))}
      {!free && credits > 0 ? (
        <PressableScale onPress={() => setUseCredit((v) => !v)} scaleTo={0.98} style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: useCredit ? colors.successSoft : colors.white, borderRadius: radius.lg, padding: 14 }, shadow.soft]}>
          <MaterialCommunityIcons name="rocket-launch-outline" size={26} color={colors.successDark} />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong">{t('promo.useCreditTitle')}</AppText>
            <AppText variant="caption">{t('promo.creditsLeft', { n: credits })}</AppText>
          </View>
          <MaterialCommunityIcons name={useCredit ? 'checkbox-marked' : 'checkbox-blank-outline'} size={26} color={useCredit ? colors.successDark : colors.muted} />
        </PressableScale>
      ) : null}
      {!free && !useCredit && plan ? <PromoField amount={plan.price.amount} currency={plan.price.currency} applied={promo} onChange={setPromo} /> : null}
      {needsPayment ? (
        <>
          <PayModePicker mode={mode} onMode={setMode} onlineAvailable={onlineAvailable} />
          {online ? (
            <InfoBox icon="shield-lock-outline" text={t('pay.onlineNote')} />
          ) : (
            <>
              {operators.length ? (
                <>
                  <AppText variant="smallStrong">{t('plans.sendTo')}</AppText>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {operators.map(([n]) => <Chip key={n} label={n} selected={(op ?? operators[0][0]) === n} onPress={() => setOp(n)} />)}
                  </View>
                  {chosen ? (
                    <View style={[{ backgroundColor: colors.white, borderRadius: radius.lg, padding: 16, gap: 2 }, shadow.soft]}>
                      <AppText variant="h1" selectable color={colors.inkStrong}>{chosen.number}</AppText>
                      {chosen.holder ? <AppText variant="small">{chosen.holder}</AppText> : null}
                    </View>
                  ) : null}
                </>
              ) : (
                <InfoBox tone="warning" text={t('plans.noOperator')} />
              )}
              <Input label={t('listing.paymentReference')} value={ref} onChangeText={setRef} autoCapitalize="characters" />
            </>
          )}
        </>
      ) : null}
    </Sheet>
  );
}
