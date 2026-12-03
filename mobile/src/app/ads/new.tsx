import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ads, Billing, type PickedFile } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import type { AdPlacement } from '@/api/types';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { track } from '@/analytics/track';
import { startPayment } from '@/utils/payment';
import { formatMoney } from '@/utils/format';
import { colors, radius, shadow } from '@/theme';
import { PayModePicker, PromoField, type AppliedPromo, type PayMode } from '@/components/PayOptions';
import { AppText, Button, Card, Header, IconButton, InfoBox, Input, PressableScale, Screen, Skeleton } from '@/components/ui';

const PLACEMENTS: AdPlacement[] = ['HOME_TOP', 'SEARCH_TOP', 'FEED_INLINE', 'LISTING_BOTTOM'];
const DURATIONS = [7, 14, 30];

/** Acheter une bannière : visuel, emplacement, durée → validation par l'équipe avant diffusion. */
export default function NewAd() {
  const { t, te } = useT();
  const qc = useQueryClient();
  const config = useQuery({ queryKey: ['billing-config'], queryFn: Billing.config, staleTime: 60_000 });
  const cfg = config.data?.adsSelfService;
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [placement, setPlacement] = useState<AdPlacement>('HOME_TOP');
  const [days, setDays] = useState(7);
  const [image, setImage] = useState<PickedFile | null>(null);
  const [mode, setMode] = useState<PayMode>('online');
  const [promo, setPromo] = useState<AppliedPromo | null>(null);

  const available = PLACEMENTS.filter((p) => (cfg?.pricePerDay[p] ?? 0) > 0);
  const durations = DURATIONS.filter((d) => !cfg || d <= cfg.maxDays);
  const currency = cfg?.currency ?? 'XOF';
  const price = (cfg?.pricePerDay[placement] ?? 0) * days;
  const final = promo ? promo.quote.finalAmount : price;
  const free = Boolean(cfg?.free);
  const needsPayment = !free && final > 0;
  const onlineAvailable = Boolean(config.data?.onlinePayment);
  const online = onlineAvailable && mode === 'online';
  const urlOk = !url.trim() || /^https?:\/\//i.test(url.trim());
  const valid = title.trim().length >= 3 && image && urlOk && available.includes(placement);

  const pick = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1400, 520], quality: 0.85 });
    if (res.canceled) return;
    const a = res.assets[0];
    setImage({ uri: a.uri, name: a.fileName, mimeType: a.mimeType, file: a.file });
  };

  const m = useMutation({
    mutationFn: () =>
      Ads.create({ title: title.trim(), placement, days, targetUrl: url.trim() || undefined, promoCode: !free ? promo?.code : undefined, online: needsPayment && online ? true : undefined, image: image! }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['my-ads'] });
      track('ad_created', { placement, days });
      if (r.payment) {
        track('payment_start', { purpose: 'AD' });
        router.replace('/my-ads');
        startPayment(r.payment);
        return;
      }
      toast.success(needsPayment ? t('myAds.sentManual') : t('myAds.sent'));
      router.replace('/my-ads');
    },
    onError: (e) => toast.error(errorMessage(e, t('common.unknownError'))),
  });

  const cta = needsPayment && online ? `${t('pay.payNow')} · ${formatMoney({ amount: final, currency })}` : t('myAds.submit');

  return (
    <Screen keyboard header={<Header back title={t('myAds.new')} />} footer={<Button icon={needsPayment && online ? 'flash' : 'send'} label={cta} disabled={!valid} loading={m.isPending} onPress={() => m.mutate()} />}>
      {!config.data ? <Skeleton height={200} r={radius.lg} /> : null}
      {config.data && !cfg?.enabled ? <InfoBox tone="warning" text={t('myAds.off')} /> : null}
      {free ? <InfoBox tone="success" icon="gift-outline" text={t('myAds.freeNow')} /> : null}

      <PressableScale onPress={pick} scaleTo={0.99}>
        <View style={[{ aspectRatio: 1400 / 520, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.white, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' }, shadow.soft]}>
          {image ? <Image source={{ uri: image.uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : (
            <View style={{ alignItems: 'center', gap: 4 }}>
              <MaterialCommunityIcons name="image-plus" size={36} color={colors.primary} />
              <AppText variant="smallStrong" color={colors.primary}>{t('myAds.pickImage')}</AppText>
            </View>
          )}
        </View>
      </PressableScale>
      <AppText variant="caption">{t('myAds.imageHint')}</AppText>

      <Input label={t('myAds.fieldTitle')} required value={title} onChangeText={setTitle} maxLength={120} />
      <Input label={t('myAds.fieldUrl')} hint={t('myAds.fieldUrlHint')} value={url} onChangeText={setUrl} keyboardType="url" autoCapitalize="none" autoCorrect={false} placeholder="https://…" error={urlOk ? null : t('myAds.urlInvalid')} />

      <AppText variant="title">{t('myAds.placement')}</AppText>
      <View style={{ gap: 10 }}>
        {available.map((p) => (
          <PressableScale key={p} onPress={() => setPlacement(p)} scaleTo={0.98} style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.white, borderRadius: radius.lg, padding: 14, borderWidth: 2, borderColor: placement === p ? colors.primary : 'transparent' }, shadow.soft]}>
            <View style={{ flex: 1 }}>
              <AppText variant="bodyStrong">{te(`adPlacement.${p}`)}</AppText>
              <AppText variant="caption">{te(`adPlacementHint.${p}`)}</AppText>
            </View>
            <AppText variant="smallStrong" color={colors.primaryDark}>{free ? t('plans.free') : `${formatMoney({ amount: cfg?.pricePerDay[p] ?? 0, currency })} ${t('myAds.perDay')}`}</AppText>
          </PressableScale>
        ))}
      </View>

      <AppText variant="title">{t('myAds.duration')}</AppText>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {durations.map((d) => (
          <PressableScale key={d} onPress={() => setDays(d)} style={{ flex: 1, alignItems: 'center', paddingVertical: 14, borderRadius: radius.lg, backgroundColor: days === d ? colors.primary : colors.white }}>
            <AppText variant="bodyStrong" color={days === d ? colors.white : colors.inkStrong}>{t('stats.days', { n: d })}</AppText>
          </PressableScale>
        ))}
      </View>

      {!free ? (
        <Card style={{ alignItems: 'center', gap: 4 }} animated={false}>
          <AppText variant="caption">{t('plans.toPay')}</AppText>
          <AppText variant="display" color={colors.primaryDark}>{formatMoney({ amount: final, currency })}</AppText>
        </Card>
      ) : null}
      {!free && price > 0 ? <PromoField amount={price} currency={currency} applied={promo} onChange={setPromo} /> : null}
      {needsPayment ? (
        <>
          <PayModePicker mode={mode} onMode={setMode} onlineAvailable={onlineAvailable} />
          <InfoBox icon={online ? 'shield-lock-outline' : 'timer-sand'} text={online ? t('pay.onlineNote') : t('myAds.manualNote')} />
        </>
      ) : null}
      <InfoBox icon="shield-search" text={t('myAds.reviewNote')} />
    </Screen>
  );
}
