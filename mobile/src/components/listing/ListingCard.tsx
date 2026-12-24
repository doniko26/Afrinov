import { memo } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { router } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ListingCard as Card } from '@/api/types';
import { colors, pastelFor, radius, shadow } from '@/theme';
import { useT } from '@/i18n';
import { formatListingPrice, timeAgo } from '@/utils/format';
import { categoryIcon } from '@/utils/icons';
import { AppText, Pill, PressableScale, VerifiedPhone } from '@/components/ui';
import { FavoriteButton } from './FavoriteButton';
import { availabilityOf, saleLabelKey } from '@/utils/sale';

interface Props {
  item: Card;
  index?: number;
  width?: number | `${number}%`;
  showStatus?: boolean;
}

/**
 * Carte d'annonce animée : fond pastel de la catégorie, photo arrondie,
 * cœur flottant, badges, prix converti, caractéristiques clés.
 */
export const ListingCard = memo(function ListingCard({ item, index = 0, width = '48%', showStatus }: Props) {
  const { lang, te, t } = useT();
  const bg = item.category.color ?? pastelFor(item.category.slug);
  const applied = Boolean(item.myApplication);
  const wanted = item.type === 'WANTED';
  // vendu ou réservé : voile et bandeau, pour ne pas laisser croire que l'article est libre
  const saleKey = saleLabelKey(availabilityOf(item), item.type);
  const veiled = Boolean(applied) || Boolean(saleKey);
  const price = formatListingPrice(lang, item.type, item.price, item.priceUnit, item.displayPrice);
  // deux colonnes sur petit écran : un grand montant réduit sa police et passe à la ligne au lieu d'être coupé
  const priceSize = price.length > 16 ? 14.5 : price.length > 13 ? 15.5 : 17;
  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 60).springify().damping(17)} style={{ width }}>
      <PressableScale onPress={() => router.push(`/listing/${item.id}`)} scaleTo={0.97} accessibilityRole="button" accessibilityLabel={item.title}>
        <View style={[{ borderRadius: radius.lg, backgroundColor: bg, aspectRatio: 0.9, overflow: 'hidden' }, shadow.soft]}>
          {item.cover ? (
            <Image source={{ uri: item.cover.thumbUrl }} placeholder={{ uri: item.cover.thumbUrl }} style={{ flex: 1 }} contentFit="cover" transition={250} recyclingKey={item.id} />
          ) : (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <MaterialCommunityIcons name={wanted ? 'magnify' : categoryIcon(item.category.icon)} size={64} color={colors.white} />
            </View>
          )}
          <View style={{ position: 'absolute', top: 10, left: 10, gap: 6 }}>
            {wanted ? <Pill label={te('listingType.WANTED')} icon="magnify" color={colors.white} bg={colors.navy} /> : null}
            {item.badges.featured ? <Pill label={t('badges.featured')} icon="star-four-points" color={colors.white} bg={colors.primary} /> : null}
            {item.badges.urgent ? <Pill label={t('badges.urgent')} icon="lightning-bolt" color={colors.white} bg={colors.coral} /> : null}
            {showStatus && !saleKey ? <Pill label={te(`status.${item.status}`)} color={colors.inkStrong} bg={colors.white} /> : null}
          </View>
          <View style={{ position: 'absolute', top: 10, right: 10 }}>
            <FavoriteButton listingId={item.id} initial={item.isFavorite} size={38} />
          </View>
          {item.imagesCount > 1 && !veiled ? (
            <View style={{ position: 'absolute', bottom: 10, right: 10, flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(43,55,82,0.55)', borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 }}>
              <MaterialCommunityIcons name="camera-outline" size={13} color={colors.white} />
              <AppText variant="tiny" color={colors.white}>{item.imagesCount}</AppText>
            </View>
          ) : null}
          {applied ? (
            <>
              {/* voile gris léger : la candidature est déjà partie */}
              <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(240,242,248,0.55)' }} />
              <View style={{ position: 'absolute', left: 10, right: 10, bottom: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: colors.successDark }}>
                <MaterialCommunityIcons name="check-circle" size={16} color={colors.white} />
                <AppText variant="tiny" color={colors.white} numberOfLines={1} style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12 }}>{te(`applicationStatus.${item.myApplication!.status}`)}</AppText>
              </View>
            </>
          ) : null}
          {saleKey ? (
            <>
              <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(240,242,248,0.55)' }} />
              <Animated.View entering={ZoomIn.springify().damping(14)} style={{ position: 'absolute', left: 10, right: 10, bottom: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: saleKey === 'sale.reserved' ? colors.warning : colors.dangerDark }}>
                <MaterialCommunityIcons name={saleKey === 'sale.reserved' ? 'clock-outline' : 'check-decagram'} size={16} color={colors.white} />
                <AppText variant="tiny" color={colors.white} numberOfLines={1} style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12 }}>{t(saleKey)}</AppText>
              </Animated.View>
            </>
          ) : null}
          {item.badges.delivery && !veiled ? (
            <View style={{ position: 'absolute', bottom: 10, left: 10, width: 28, height: 28, borderRadius: 14, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
              <MaterialCommunityIcons name="moped-outline" size={17} color={colors.successDark} />
            </View>
          ) : null}
        </View>
        <View style={{ paddingHorizontal: 4, paddingTop: 10, gap: 2, opacity: veiled ? 0.6 : 1 }}>
          <AppText variant="bodyStrong" numberOfLines={2} style={{ fontSize: 15, lineHeight: 20 }}>{item.title}</AppText>
          <AppText variant="price" numberOfLines={2} style={{ fontSize: priceSize, lineHeight: priceSize + 5 }}>{price}</AppText>
          {item.highlights.length ? (
            <AppText variant="caption" color={colors.inkSoft} numberOfLines={1}>
              {item.highlights.slice(0, 3).map((h) => h.display).join(' · ')}
            </AppText>
          ) : null}
          <AppText variant="caption" numberOfLines={1}>
            {item.city.name}
            {item.distanceKm !== null ? ` · ${t('common.km', { n: item.distanceKm })}` : ''} · {timeAgo(lang, item.publishedAt ?? item.bumpedAt)}
          </AppText>
          {item.badges.verifiedPhone ? <View style={{ marginTop: 4 }}><VerifiedPhone small /></View> : null}
        </View>
      </PressableScale>
    </Animated.View>
  );
});

export function ListingGrid({ items, showStatus }: { items: Card[]; showStatus?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 20 }}>
      {items.map((it, i) => (
        <ListingCard key={it.id} item={it} index={i} showStatus={showStatus} />
      ))}
    </View>
  );
}

/** Carte horizontale "À la une" (carrousel de l'accueil). */
export function FeaturedCard({ item, index }: { item: Card; index: number }) {
  return <ListingCard item={item} index={index} width={200} />;
}
