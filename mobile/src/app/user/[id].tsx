import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Users } from '@/api/endpoints';
import { useT } from '@/i18n';
import { colors, radius } from '@/theme';
import { formatDate, timeAgo } from '@/utils/format';
import { TrustPill } from '@/components/TrustMeter';
import { AppText, Avatar, Card, CardGridSkeleton, EmptyState, Header, Pill, Screen, Segmented, Stars, VerifiedPhone } from '@/components/ui';
import { ListingGrid } from '@/components/listing/ListingCard';

export default function PublicProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, te, lang } = useT();
  const [tab, setTab] = useState<'listings' | 'reviews'>('listings');
  const profile = useQuery({ queryKey: ['user', id], queryFn: () => Users.profile(id) });
  const listings = useQuery({ queryKey: ['user-listings', id], queryFn: () => Users.listings(id) });
  const reviews = useQuery({ queryKey: ['user-reviews', id], queryFn: () => Users.reviews(id), enabled: tab === 'reviews' });
  const p = profile.data;
  const totalReviews = p?.ratingBreakdown.reduce((a, b) => a + b.count, 0) ?? 0;

  return (
    <Screen header={<Header back title={p?.shop?.name ?? p?.displayName ?? ''} />} onRefresh={() => { void profile.refetch(); void listings.refetch(); }} refreshing={profile.isRefetching}>
      {p ? (
        <Card>
          <View style={{ alignItems: 'center', gap: 8 }}>
            <Avatar name={p.displayName} url={p.shop?.logoUrl ?? p.avatarUrl} size={96} online={p.isOnline} />
            <AppText variant="h1" center>{p.shop?.name ?? p.displayName}</AppText>
            <Stars value={p.rating.average} count={p.rating.count} size={20} />
            <AppText variant="caption">
              {[p.isOnline ? t('listing.online') : p.lastSeenAt ? t('listing.lastSeen', { when: timeAgo(lang, p.lastSeenAt) }) : null, t('listing.memberSince', { date: formatDate(lang, p.memberSince) })].filter(Boolean).join(' · ')}
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
              {p.accountType === 'PROFESSIONAL' ? <Pill label={t('badges.pro')} icon="storefront-outline" /> : null}
              {p.badges.identityVerified ? <Pill label={t('account.identityVerified')} icon="shield-check" color={colors.successDark} bg={colors.successSoft} /> : null}
              {p.badges.phoneVerified ? <VerifiedPhone explain /> : null}
              <TrustPill trust={p.trust} />
              {p.city ? <Pill label={p.city.name} icon="map-marker-outline" color={colors.inkStrong} bg={colors.segment} /> : null}
            </View>
            {p.bio ? <AppText variant="body" center>{p.bio}</AppText> : null}
          </View>
          <View style={{ flexDirection: 'row', marginTop: 16, gap: 10 }}>
            {[
              [p.stats.activeListings, t('account.active')],
              [p.stats.soldListings, te('status.SOLD')],
              [p.stats.completedSales, t('orders.asSeller')],
            ].map(([v, l]) => (
              <View key={String(l)} style={{ flex: 1, backgroundColor: colors.bg, borderRadius: radius.md, padding: 12, alignItems: 'center' }}>
                <AppText variant="h2">{v}</AppText>
                <AppText variant="caption" numberOfLines={1}>{l}</AppText>
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      <Segmented options={[{ value: 'listings', label: t('profile.listingsTab') }, { value: 'reviews', label: t('reviews.all') }]} value={tab} onChange={setTab} />

      {tab === 'listings' ? (
        listings.isLoading ? <CardGridSkeleton /> : listings.data?.items.length ? <ListingGrid items={listings.data.items} /> : <EmptyState kind="search" title={t('search.emptyTitle')} />
      ) : (
        <View style={{ gap: 12 }}>
          {p && totalReviews ? (
            <Card animated={false}>
              {p.ratingBreakdown.map((b) => (
                <View key={b.rating} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 3 }}>
                  <AppText variant="smallStrong" style={{ width: 24 }}>{b.rating}★</AppText>
                  <View style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: colors.blob, overflow: 'hidden' }}>
                    <View style={{ width: `${(b.count / totalReviews) * 100}%`, height: 10, backgroundColor: colors.yellow }} />
                  </View>
                  <AppText variant="caption" style={{ width: 28, textAlign: 'right' }}>{b.count}</AppText>
                </View>
              ))}
            </Card>
          ) : null}
          {reviews.data?.items.length ? (
            reviews.data.items.map((r, i) => (
              <Card key={r.id} delay={i * 40}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Avatar name={r.author.displayName} url={r.author.avatarUrl} size={40} />
                  <View style={{ flex: 1 }}>
                    <AppText variant="bodyStrong">{r.author.displayName}</AppText>
                    <AppText variant="caption">{te(`reviewContext.${r.context}`)} · {timeAgo(lang, r.createdAt)}</AppText>
                  </View>
                  <Stars value={r.rating} showValue={false} size={15} />
                </View>
                {r.comment ? <AppText variant="body" style={{ marginTop: 10 }}>{r.comment}</AppText> : null}
                {r.reply ? (
                  <View style={{ marginTop: 10, backgroundColor: colors.bg, borderRadius: radius.md, padding: 12 }}>
                    <AppText variant="caption">{t('reviews.reply')}</AppText>
                    <AppText variant="small" color={colors.ink}>{r.reply}</AppText>
                  </View>
                ) : null}
              </Card>
            ))
          ) : (
            <EmptyState kind="favorites" title={t('reviews.empty')} />
          )}
        </View>
      )}
    </Screen>
  );
}
