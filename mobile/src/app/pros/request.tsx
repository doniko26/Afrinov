import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import Animated, { FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';
import { useQueryClient } from '@tanstack/react-query';
import { Pros } from '@/api/endpoints';
import type { PickedFile } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import type { ProUrgency } from '@/api/types';
import { useCountries, useCurrencies } from '@/hooks/useCatalog';
import { useProLimits } from '@/hooks/usePros';
import { useRequireAuth } from '@/hooks/useRequireAuth';
import { useT } from '@/i18n';
import { usePrefs } from '@/store/prefs';
import { useProSelection } from '@/store/proSelection';
import { toast } from '@/store/toast';
import { colors, radius } from '@/theme';
import { parseAmount } from '@/utils/format';
import { tradeIcon, URGENCY_TONE } from '@/utils/pros';
import { AppText, Avatar, Button, Card, Chip, EmptyState, Header, InfoBox, Input, PressableScale, Screen } from '@/components/ui';
import { LocationPicker } from '@/components/listing/LocationPicker';

const URGENCIES: ProUrgency[] = ['URGENT', 'THIS_WEEK', 'FLEXIBLE'];

interface LocalPhoto { key: string; uri: string; file: PickedFile }

/** Composer une demande et l'envoyer d'un coup à tous les artisans sélectionnés (si Pierre ne répond pas, Paul répondra). */
export default function ProRequestScreen() {
  const { t } = useT();
  const qc = useQueryClient();
  const requireAuth = useRequireAuth();
  const sel = useProSelection();
  const limits = useProLimits();
  const prefCountry = usePrefs((s) => s.countryCode);
  const countries = useCountries();
  const currencies = useCurrencies();

  const chosen = sel.ids.map((id) => sel.cards[id]).filter(Boolean);
  // métier proposé : le plus fréquent dans la sélection, modifiable parmi ceux de la sélection
  const trades = useMemo(() => {
    const m = new Map<string, { id: string; name: string; icon: string; n: number }>();
    chosen.forEach((c) => { const x = m.get(c.trade.id); m.set(c.trade.id, { id: c.trade.id, name: c.trade.name, icon: c.trade.icon, n: (x?.n ?? 0) + 1 }); });
    return [...m.values()].sort((a, b) => b.n - a.n);
  }, [chosen]);
  const [tradeId, setTradeId] = useState<string | null>(null);
  const trade = trades.find((x) => x.id === tradeId) ?? trades[0];

  const first = chosen[0];
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [urgency, setUrgency] = useState<ProUrgency>('FLEXIBLE');
  const [country, setCountry] = useState<string | null>(first?.countryCode ?? prefCountry);
  const [city, setCity] = useState<{ id: string; name: string } | null>(first?.city ?? null);
  const [neighborhood, setNeighborhood] = useState('');
  const [budget, setBudget] = useState('');
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const [locOpen, setLocOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; description?: string; city?: string }>({});

  const countryCode = country ?? countries.data?.[0]?.code ?? '';
  const currency = first?.price.currency ?? currencies.data?.[0]?.code;

  const pick = async (camera = false) => {
    const remaining = 5 - photos.length;
    if (remaining <= 0) return;
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = camera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: remaining, quality: 0.7 });
    if (res.canceled) return;
    setPhotos((p) => [...p, ...res.assets.slice(0, remaining).map((a, i) => ({ key: `${Date.now()}_${i}`, uri: a.uri, file: { uri: a.uri, name: a.fileName ?? `demande_${Date.now()}_${i}.jpg`, mimeType: a.mimeType ?? 'image/jpeg', file: a.file } }))]);
  };

  const send = () => requireAuth(async () => {
    const e: typeof errors = {};
    if (title.trim().length < 5) e.title = t('pros.request.needTitle');
    if (description.trim().length < 10) e.description = t('pros.request.needDescription');
    if (!city) e.city = t('pros.request.needCity');
    setErrors(e);
    if (Object.keys(e).length || !trade || !city) return;
    setSending(true);
    try {
      const photoUrls = photos.length ? (await Pros.requestPhotos(photos.map((p) => p.file))).urls : undefined;
      const amount = parseAmount(budget);
      const created = await Pros.createRequest({
        tradeId: trade.id,
        title: title.trim(),
        description: description.trim(),
        urgency,
        countryCode,
        cityId: city.id,
        neighborhood: neighborhood.trim() || undefined,
        budgetMax: amount,
        currencyCode: amount ? currency : undefined,
        photoUrls,
        profileIds: sel.ids,
      });
      sel.clear();
      void qc.invalidateQueries({ queryKey: ['pro-requests'] });
      toast.success(t('pros.request.sent'));
      router.replace(`/pros/requests/${created.id}`);
    } catch (err) {
      toast.error(errorMessage(err, t('common.unknownError')));
    } finally {
      setSending(false);
    }
  }, '/pros/request');

  if (!chosen.length) {
    return (
      <Screen header={<Header back title={t('pros.request.title')} />}>
        <EmptyState kind="talents" title={t('pros.request.needPros')} body={t('pros.selectHint')} action={{ label: t('pros.hubCta'), onPress: () => router.replace('/pros') }} />
      </Screen>
    );
  }

  return (
    <Screen
      keyboard
      header={<Header back title={t('pros.request.title')} />}
      footer={<Button icon="send-outline" label={t('pros.request.send', { n: chosen.length })} loading={sending} onPress={send} />}
    >
      {/* destinataires */}
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <AppText variant="title">{t('pros.request.recipients')} ({chosen.length})</AppText>
          {chosen.length < limits.maxBatch ? (
            <AppText variant="smallStrong" color={colors.primaryDark} onPress={() => router.push('/pros')} suppressHighlighting>{t('pros.request.addMore')}</AppText>
          ) : null}
        </View>
        <AppText variant="caption" style={{ marginTop: 4 }}>{t('pros.request.recipientsHint')}</AppText>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 12 }}>
          {chosen.map((c) => (
            <Animated.View key={c.id} layout={LinearTransition.springify()} exiting={FadeOut} style={{ width: 92, alignItems: 'center', gap: 4 }}>
              <View>
                <Avatar name={c.user.displayName} url={c.user.avatarUrl} size={56} />
                <PressableScale onPress={() => sel.remove(c.id)} haptic accessibilityRole="button" accessibilityLabel={t('pros.request.removeOne')} style={{ position: 'absolute', right: -6, top: -6, backgroundColor: colors.white, borderRadius: 11 }}>
                  <MaterialCommunityIcons name="close-circle" size={22} color={colors.danger} />
                </PressableScale>
              </View>
              <AppText variant="tiny" numberOfLines={1} center>{c.businessName || c.user.displayName}</AppText>
              <AppText variant="tiny" color={colors.muted} numberOfLines={1} center>{c.trade.name}</AppText>
            </Animated.View>
          ))}
        </ScrollView>
      </Card>

      {trades.length > 1 ? (
        <View style={{ gap: 8 }}>
          <AppText variant="smallStrong">{t('pros.request.trade')}</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {trades.map((x) => <Chip key={x.id} icon={tradeIcon(x.icon)} label={x.name} selected={trade?.id === x.id} onPress={() => setTradeId(x.id)} />)}
          </View>
        </View>
      ) : null}

      <Input label={t('pros.request.whatTitle')} placeholder={t('pros.request.titlePh')} value={title} onChangeText={setTitle} maxLength={120} error={errors.title} />
      <Input label={t('pros.request.description')} placeholder={t('pros.request.descriptionPh')} value={description} onChangeText={setDescription} multiline maxLength={2000} error={errors.description} />

      <View style={{ gap: 8 }}>
        <AppText variant="smallStrong">{t('pros.request.urgency')}</AppText>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {URGENCIES.map((u) => {
            const on = urgency === u;
            const tone = URGENCY_TONE[u];
            return (
              <PressableScale key={u} onPress={() => setUrgency(u)} haptic accessibilityRole="button" accessibilityState={{ selected: on }}
                style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 12, borderRadius: radius.md, backgroundColor: on ? tone.bg : colors.white, borderWidth: 1.5, borderColor: on ? tone.fg : colors.border }}>
                <MaterialCommunityIcons name={tone.icon} size={22} color={on ? tone.fg : colors.inkSoft} />
                <AppText variant="tiny" color={on ? tone.fg : colors.ink}>{t(`pros.request.urgencies.${u}`)}</AppText>
              </PressableScale>
            );
          })}
        </View>
      </View>

      <View style={{ gap: 8 }}>
        <AppText variant="smallStrong">{t('pros.request.where')}</AppText>
        <PressableScale onPress={() => setLocOpen(true)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.white, borderRadius: radius.pill, borderWidth: 1.5, borderColor: errors.city ? colors.danger : colors.borderStrong, paddingHorizontal: 16, paddingVertical: 14 }}>
          <MaterialCommunityIcons name="map-marker-outline" size={22} color={colors.primary} />
          <AppText variant="body" style={{ flex: 1 }} color={city ? colors.ink : colors.muted}>{city?.name ?? t('pros.request.chooseCity')}</AppText>
          <MaterialCommunityIcons name="chevron-down" size={22} color={colors.mutedSoft} />
        </PressableScale>
        {errors.city ? <AppText variant="caption" color={colors.danger}>{errors.city}</AppText> : null}
        <Input placeholder={t('pros.request.neighborhood')} value={neighborhood} onChangeText={setNeighborhood} />
      </View>

      <Input label={t('pros.request.budget')} value={budget} onChangeText={setBudget} keyboardType="numeric" suffix={<AppText variant="smallStrong" color={colors.muted}>{currency}</AppText>} />

      <View style={{ gap: 8 }}>
        <AppText variant="smallStrong">{t('pros.request.photos')}</AppText>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
          {photos.map((p) => (
            <Animated.View key={p.key} entering={FadeInDown.springify()}>
              <Image source={{ uri: p.uri }} style={{ width: 84, height: 84, borderRadius: radius.md }} contentFit="cover" />
              <PressableScale onPress={() => setPhotos((l) => l.filter((x) => x.key !== p.key))} accessibilityRole="button" style={{ position: 'absolute', right: -6, top: -6, backgroundColor: colors.white, borderRadius: 11 }}>
                <MaterialCommunityIcons name="close-circle" size={22} color={colors.danger} />
              </PressableScale>
            </Animated.View>
          ))}
          {photos.length < 5 ? (
            <PressableScale onPress={() => void pick()} accessibilityRole="button" accessibilityLabel={t('pros.request.addPhotos')} style={{ width: 84, height: 84, borderRadius: radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.primary, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft }}>
              <MaterialCommunityIcons name="camera-plus-outline" size={26} color={colors.primaryDark} />
            </PressableScale>
          ) : null}
        </ScrollView>
      </View>

      <InfoBox text={t('pros.request.safety')} icon="shield-check-outline" tone="success" />

      <LocationPicker visible={locOpen} onClose={() => setLocOpen(false)} countryCode={countryCode || null}
        onSelect={(c, ci) => { setCountry(c.code); if (ci) { setCity({ id: ci.id, name: ci.name }); setErrors((x) => ({ ...x, city: undefined })); } setLocOpen(false); }} />
    </Screen>
  );
}
