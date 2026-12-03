import { useEffect, useState } from 'react';
import { Image, Linking, StyleProp, View, ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useQuery } from '@tanstack/react-query';
import { Ads } from '@/api/endpoints';
import type { AdPlacement } from '@/api/types';
import { useT } from '@/i18n';
import { usePrefs } from '@/store/prefs';
import { colors, radius, shadow } from '@/theme';
import { AppText, PressableScale } from '@/components/ui';

/** Bannière publicitaire locale (gérée depuis l'administration). N'affiche rien s'il n'y a pas de campagne. */
export function AdBanner({ placement, style, startAt = 0 }: { placement: AdPlacement; style?: StyleProp<ViewStyle>; startAt?: number }) {
  const { t } = useT();
  const countryCode = usePrefs((s) => s.countryCode);
  const q = useQuery({ queryKey: ['ads', placement, countryCode], queryFn: () => Ads.serve(placement, countryCode ?? undefined), staleTime: 5 * 60_000, retry: false });
  const ads = q.data ?? [];
  const [i, setI] = useState(startAt);
  useEffect(() => {
    if (ads.length < 2) return;
    const id = setInterval(() => setI((n) => (n + 1) % ads.length), 6000);
    return () => clearInterval(id);
  }, [ads.length]);
  const ad = ads[i % Math.max(ads.length, 1)];
  if (!ad) return null;

  const open = async () => {
    if (!ad.hasLink) return;
    try {
      const { targetUrl } = await Ads.click(ad.id);
      if (targetUrl) await Linking.openURL(targetUrl);
    } catch {
      /* lien indisponible : on ignore */
    }
  };

  return (
    <Animated.View key={ad.id} entering={FadeIn.duration(350)} exiting={FadeOut.duration(200)} style={style}>
      <PressableScale onPress={ad.hasLink ? open : undefined} scaleTo={0.985} accessibilityRole={ad.hasLink ? 'link' : 'image'} accessibilityLabel={ad.title}>
        <View style={[{ borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.white }, shadow.card]}>
          <Image source={{ uri: ad.imageUrl }} style={{ width: '100%', aspectRatio: 1400 / 520 }} resizeMode="cover" />
          <View style={{ position: 'absolute', top: 8, left: 8, backgroundColor: 'rgba(43,55,82,0.62)', borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3 }}>
            <AppText variant="tiny" color={colors.white}>{t('ads.sponsored')}</AppText>
          </View>
          {ads.length > 1 ? (
            <View style={{ position: 'absolute', bottom: 8, alignSelf: 'center', flexDirection: 'row', gap: 5 }}>
              {ads.map((a, k) => <View key={a.id} style={{ width: k === i % ads.length ? 16 : 6, height: 6, borderRadius: 3, backgroundColor: k === i % ads.length ? colors.white : 'rgba(255,255,255,0.6)' }} />)}
            </View>
          ) : null}
        </View>
      </PressableScale>
    </Animated.View>
  );
}
