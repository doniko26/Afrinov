import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInDown, FadeInRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { Listings, Notifications } from '@/api/endpoints';
import type { CategoryNode } from '@/api/types';
import { useCategories, useCountries } from '@/hooks/useCatalog';
import { useProLimits } from '@/hooks/usePros';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { usePrefs } from '@/store/prefs';
import { colors, radius, shadow } from '@/theme';
import { AppText, Avatar, Card, CardGridSkeleton, Chip, EmptyState, IconButton, PressableScale, SectionTitle } from '@/components/ui';
import { Illustration } from '@/components/illustrations/Illustration';
import { CategoryShortcuts } from '@/components/listing/CategoryShortcuts';
import { CategoryPicker } from '@/components/listing/CategoryPicker';
import { LocationPicker } from '@/components/listing/LocationPicker';
import { ListingCard, ListingGrid } from '@/components/listing/ListingCard';
import { AdBanner } from '@/components/AdBanner';

export default function Home() {
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const user = useAuth((s) => s.user);
  // même requête que la barre d'onglets : le compteur de la cloche reste identique à celui du menu
  const unread = useQuery({ queryKey: ['unread'], queryFn: Notifications.unread, enabled: Boolean(user) });
  const countryCode = usePrefs((s) => s.countryCode);
  const countries = useCountries();
  const categories = useCategories();
  const prosOn = useProLimits().enabled;
  const [catOpen, setCatOpen] = useState(false);
  const [locOpen, setLocOpen] = useState(false);
  const country = countries.data?.find((c) => c.code === countryCode);

  const featured = useQuery({ queryKey: ['featured', countryCode], queryFn: () => Listings.featured(countryCode ?? undefined) });
  const recent = useQuery({ queryKey: ['recent', countryCode], queryFn: () => Listings.search({ countryCode: countryCode ?? undefined, limit: 20, sort: 'recent' }) });

  const shortcuts = useMemo(() => {
    const roots = categories.data ?? [];
    return roots.length > 8 ? roots.slice(0, 7) : roots;
  }, [categories.data]);

  const openCategory = (c: CategoryNode | null) => router.navigate({ pathname: '/search', params: c ? { category: c.slug } : {} });
  const refreshing = featured.isRefetching || recent.isRefetching;

  const tips = [
    { title: t('home.tip1Title'), body: t('home.tip1Body'), colors: ['#F7C6C4', '#FBE3D6'] as const, icon: 'shield-check' as const },
    { title: t('home.tip2Title'), body: t('home.tip2Body'), colors: ['#CFE7F7', '#E9F2FD'] as const, icon: 'account-group' as const },
    { title: t('home.tip3Title'), body: t('home.tip3Body'), colors: ['#DDF2D6', '#F0F9EC'] as const, icon: 'lock-check' as const },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { void featured.refetch(); void recent.refetch(); void categories.refetch(); }} tintColor={colors.white} colors={[colors.primary]} progressViewOffset={insets.top} />}
        contentContainerStyle={{ paddingBottom: 32 }}
      >
        {/* Bandeau indigo */}
        <View style={{ backgroundColor: colors.primary, paddingTop: insets.top + 12, paddingHorizontal: 18, paddingBottom: 56, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <PressableScale onPress={() => router.navigate('/account')} accessibilityRole="button">
              <Avatar name={user?.displayName ?? 'AF'} url={user?.avatarUrl} size={52} />
            </PressableScale>
            <View style={{ flex: 1 }}>
              <AppText variant="h2" color={colors.white} numberOfLines={1} style={{ fontFamily: 'Nunito_800ExtraBold', textTransform: user ? 'uppercase' : 'none' }}>
                {user ? user.displayName : 'Occa’Z Market'}
              </AppText>
              <AppText variant="small" color="rgba(255,255,255,0.85)" numberOfLines={1}>
                {user ? t('home.hello', { name: user.firstName ?? '' }).trim() : t('home.guest')}
              </AppText>
            </View>
            <IconButton
              icon="bell-outline"
              color={colors.white}
              bg="rgba(255,255,255,0.18)"
              badge={user ? unread.data?.notifications : undefined}
              accessibilityLabel={t('account.notifications')}
              onPress={() => router.push(user ? '/notifications' : '/auth')}
            />
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: -36, gap: 20 }}>
          {/* Barre de recherche flottante */}
          <Animated.View entering={FadeInDown.springify().damping(16)}>
            <PressableScale onPress={() => router.navigate({ pathname: '/search', params: { focus: '1' } })} scaleTo={0.98} style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.white, borderRadius: radius.pill, height: 62, paddingHorizontal: 22 }, shadow.card]}>
              <MaterialCommunityIcons name="magnify" size={27} color={colors.ink} />
              <AppText variant="body" color={colors.muted} style={{ flex: 1, fontSize: 17 }} numberOfLines={1}>{t('home.searchPlaceholder')}</AppText>
              <MaterialCommunityIcons name="tune-variant" size={23} color={colors.primary} />
            </PressableScale>
          </Animated.View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            <Chip icon="map-marker-outline" label={country ? `${country.flag ?? ''} ${country.name}` : t('search.location')} selected={Boolean(country)} onPress={() => setLocOpen(true)} />
            <Chip icon="crosshairs-gps" label={t('home.aroundMe')} onPress={() => router.navigate({ pathname: '/search', params: { near: '1' } })} />
          </ScrollView>

          <AdBanner placement="HOME_TOP" />

          {/* Raccourcis catégories */}
          <View style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <SectionTitle title={t('home.shortcuts')} />
              <IconButton icon="dots-vertical" bg="transparent" onPress={() => setCatOpen(true)} accessibilityLabel="categories" />
            </View>
            {shortcuts.length ? (
              <CategoryShortcuts
                categories={[...shortcuts, ...(categories.data && categories.data.length > 8 ? [{ id: '__more', slug: '__more', name: t('common.seeAll'), icon: 'more-horizontal', color: null } as CategoryNode] : [])]}
                onSelect={(c) => (c.id === '__more' ? setCatOpen(true) : openCategory(c))}
              />
            ) : (
              <Card><CardGridSkeleton count={2} /></Card>
            )}
          </View>

          {/* Carte "Publier" */}
          <Animated.View entering={FadeInDown.delay(120).springify()}>
            <PressableScale onPress={() => router.navigate('/publish')} scaleTo={0.98} style={[{ backgroundColor: colors.white, borderRadius: radius.lg, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', padding: 14, gap: 4 }, shadow.card]}>
              <View style={{ width: 100, height: 84, marginLeft: -12 }}>
                <Illustration kind="publish" size={116} />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <AppText variant="title" style={{ fontSize: 19, lineHeight: 24, fontFamily: 'Nunito_800ExtraBold' }}>{t('home.publishTitle')}</AppText>
                <AppText variant="small">{t('home.publishBody')}</AppText>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={28} color={colors.ink} />
            </PressableScale>
          </Animated.View>

          {/* Artisans & services */}
          {prosOn ? (
            <Animated.View entering={FadeInDown.delay(160).springify()}>
              <PressableScale onPress={() => router.navigate('/pros')} scaleTo={0.98} accessibilityRole="button" style={[{ backgroundColor: colors.primary, borderRadius: radius.lg, overflow: 'hidden', padding: 16, gap: 12 }, shadow.card]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' }}>
                    <MaterialCommunityIcons name="hammer-wrench" size={28} color={colors.white} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText variant="title" color={colors.white} style={{ fontSize: 19, lineHeight: 24, fontFamily: 'Nunito_800ExtraBold' }}>{t('pros.hubTitle')}</AppText>
                    <AppText variant="small" color="rgba(255,255,255,0.92)">{t('pros.hubBody')}</AppText>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {(['water-pump', 'flash-outline', 'saw-blade', 'content-cut'] as const).map((ic) => (
                      <View key={ic} style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
                        <MaterialCommunityIcons name={ic} size={18} color={colors.white} />
                      </View>
                    ))}
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.white, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, marginLeft: 'auto' }}>
                    <AppText variant="smallStrong" color={colors.primaryDark}>{t('pros.hubCta')}</AppText>
                    <MaterialCommunityIcons name="arrow-right" size={16} color={colors.primaryDark} />
                  </View>
                </View>
              </PressableScale>
            </Animated.View>
          ) : null}

          {/* À la une */}
          {featured.data?.length ? (
            <View style={{ gap: 12 }}>
              <SectionTitle title={t('home.featured')} />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingRight: 16 }} style={{ marginRight: -16 }}>
                {featured.data.map((it, i) => (
                  <ListingCard key={it.id} item={it} index={i} width={200} />
                ))}
              </ScrollView>
            </View>
          ) : null}

          {/* Annonces récentes */}
          <View style={{ gap: 14 }}>
            <SectionTitle title={t('home.recent')} action={t('common.seeAll')} onAction={() => router.navigate('/search')} />
            {recent.isLoading ? (
              <CardGridSkeleton />
            ) : recent.data?.items.length ? (
              <ListingGrid items={recent.data.items} />
            ) : (
              <EmptyState kind="search" title={t('home.emptyTitle')} body={t('home.emptyBody')} action={{ label: t('publish.start'), onPress: () => router.navigate('/publish') }} />
            )}
          </View>

          {/* Conseils et astuces */}
          <View style={{ gap: 12 }}>
            <SectionTitle title={t('home.tips')} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingRight: 16 }} style={{ marginRight: -16 }} snapToInterval={294} decelerationRate="fast">
              {tips.map((tip, i) => (
                <Animated.View key={tip.title} entering={FadeInRight.delay(i * 90).springify()}>
                  <LinearGradient colors={tip.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[{ width: 280, minHeight: 150, borderRadius: radius.lg, padding: 18, gap: 8 }, shadow.soft]}>
                    <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
                      <MaterialCommunityIcons name={tip.icon} size={24} color={colors.primary} />
                    </View>
                    <AppText variant="title">{tip.title}</AppText>
                    <AppText variant="small" color={colors.ink}>{tip.body}</AppText>
                  </LinearGradient>
                </Animated.View>
              ))}
            </ScrollView>
          </View>
        </View>
      </ScrollView>

      <CategoryPicker visible={catOpen} onClose={() => setCatOpen(false)} onSelect={openCategory} allowAll />
      <LocationPicker
        visible={locOpen}
        onClose={() => setLocOpen(false)}
        countryCode={countryCode}
        allowAllCities
        onSelect={(c, city) => {
          usePrefs.getState().set({ countryCode: c.code });
          setLocOpen(false);
          if (city) router.navigate({ pathname: '/search', params: { cityId: city.id, cityName: city.name } });
        }}
      />
    </View>
  );
}
