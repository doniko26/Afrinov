import { useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeIn, FadeInRight, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useQueryClient } from '@tanstack/react-query';
import { Listings, ListingInput, PickedFile } from '@/api/endpoints';
import type { CategoryNode, City, Country, ItemCondition, ListingDetail, ListingImage, ListingType, PriceUnit } from '@/api/types';
import { errorMessage } from '@/api/client';
import { findCategory, parentOf, useCategories, useCountries, useCurrencies, usePublicSettings } from '@/hooks/useCatalog';
import { currentPosition } from '@/hooks/useLocation';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { usePrefs } from '@/store/prefs';
import { toast } from '@/store/toast';
import { colors, pastelFor, radius, shadow } from '@/theme';
import { formatPrice, parseAmount } from '@/utils/format';
import { categoryIcon } from '@/utils/icons';
import { AppText, Button, Card, Chip, EmptyState, Header, InfoBox, Input, ListRow, PressableScale, Screen, Sheet, Toggle } from '@/components/ui';
import { CategoryPicker } from '@/components/listing/CategoryPicker';
import { LocationPicker } from '@/components/listing/LocationPicker';
import { AttributeField } from '@/components/listing/AttributeField';

type Step = 0 | 1 | 2 | 3 | 4 | 5;
const TOTAL = 6;

interface Photo {
  key: string;
  uri: string;
  file?: PickedFile;
  existing?: ListingImage;
  roomLabel: string | null;
}

const UNITS_BY_TYPE: Record<ListingType, PriceUnit[]> = {
  SALE: ['TOTAL', 'PER_SQM'],
  RENT: ['PER_MONTH', 'PER_DAY', 'PER_WEEK', 'PER_YEAR'],
  SERVICE: ['TOTAL', 'PER_HOUR', 'PER_DAY', 'ON_QUOTE'],
  JOB_OFFER: ['PER_MONTH', 'PER_DAY', 'PER_HOUR', 'ON_QUOTE'],
  JOB_SEEKING: ['PER_MONTH', 'PER_DAY', 'ON_QUOTE'],
  WANTED: ['TOTAL', 'PER_MONTH'],
};
const CONDITIONS: ItemCondition[] = ['NEW', 'LIKE_NEW', 'GOOD', 'FAIR', 'FOR_PARTS'];
const NO_CONDITION_ROOTS = ['immobilier', 'emploi', 'services', 'alimentation'];

export default function PublishWizard() {
  const { id: editId } = useLocalSearchParams<{ id?: string }>();
  const { t, te, lang } = useT();
  const qc = useQueryClient();
  const user = useAuth((s) => s.user);
  const prefs = usePrefs();
  const categories = useCategories();
  const countries = useCountries();
  const currencies = useCurrencies();
  const settings = usePublicSettings();

  const [step, setStep] = useState<Step>(0);
  const [done, setDone] = useState<{ id: string; live: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [picker, setPicker] = useState<'category' | 'location' | 'room' | null>(null);
  const [roomFor, setRoomFor] = useState<string | null>(null);
  const [existing, setExisting] = useState<ListingDetail | null>(null);

  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [type, setType] = useState<ListingType | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [condition, setCondition] = useState<ItemCondition | undefined>();
  const [attrs, setAttrs] = useState<Record<string, unknown>>({});
  const [price, setPrice] = useState('');
  const [currency, setCurrency] = useState<string | null>(null);
  const [unit, setUnit] = useState<PriceUnit>('TOTAL');
  const [negotiable, setNegotiable] = useState(false);
  const [quantity, setQuantity] = useState('1');
  const [country, setCountry] = useState<Country | null>(null);
  const [city, setCity] = useState<City | null>(null);
  const [neighborhood, setNeighborhood] = useState('');
  const [landmark, setLandmark] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [showPhone, setShowPhone] = useState(user?.showPhone ?? false);
  const [contactPhone, setContactPhone] = useState(user?.phone ?? '');
  const [allowMessages, setAllowMessages] = useState(true);
  const [delivery, setDelivery] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const cat = findCategory(categories.data, categoryId);
  const root = useMemo(() => {
    let n: CategoryNode | undefined = cat;
    while (n?.parentId) n = parentOf(categories.data, n);
    return n;
  }, [cat, categories.data]);
  const maxImages = Number(settings.data?.['listing.maxImages'] ?? 12);
  const roomLabels = (settings.data?.['listing.roomLabels'] as string[] | undefined) ?? [];
  const isHousing = root?.slug === 'immobilier';
  const showCondition = type === 'SALE' && root && !NO_CONDITION_ROOTS.includes(root.slug);
  const priced = type === 'SALE' || type === 'RENT';

  // pays par défaut
  useEffect(() => {
    if (country || !countries.data?.length) return;
    const code = prefs.countryCode ?? user?.countryCode ?? countries.data[0].code;
    setCountry(countries.data.find((c) => c.code === code) ?? countries.data[0]);
  }, [countries.data, country, prefs.countryCode, user?.countryCode]);

  // mode édition : pré-remplissage
  useEffect(() => {
    if (!editId) return;
    Listings.detail(editId)
      .then((l) => {
        setExisting(l);
        setCategoryId(l.category.id);
        setType(l.type);
        setTitle(l.title);
        setDescription(l.description);
        setCondition(l.condition ?? undefined);
        setAttrs(l.rawAttributes ?? {});
        setPrice(l.price ? String(l.price.amount) : '');
        setCurrency(l.price?.currency ?? null);
        setUnit(l.priceUnit);
        setNegotiable(l.isNegotiable);
        setQuantity(String(l.quantity));
        setCity({ id: l.location.city.id, name: l.location.city.name, slug: '', latitude: null, longitude: null, regionId: null, region: null });
        setNeighborhood(l.location.neighborhood ?? '');
        setLandmark(l.location.landmark ?? '');
        setShowPhone(l.contact.showPhone ?? false);
        setContactPhone(l.contact.contactPhone ?? user?.phone ?? '');
        setAllowMessages(l.contact.allowMessages);
        setDelivery(l.deliveryAvailable);
        setPhotos(l.images.map((img) => ({ key: img.id, uri: img.thumbUrl, existing: img, roomLabel: img.roomLabel })));
      })
      .catch((e) => toast.error(errorMessage(e, t('common.unknownError'))));
  }, [editId, t, user?.phone]);

  useEffect(() => {
    if (existing && countries.data) setCountry(countries.data.find((c) => c.code === existing.location.country.code) ?? null);
  }, [existing, countries.data]);

  useEffect(() => {
    if (!currency && country) setCurrency(prefs.currency && prefs.currency !== 'EUR' && prefs.currency !== 'USD' ? prefs.currency : country.currencyCode);
  }, [country, currency, prefs.currency]);

  const pickCategory = (c: CategoryNode | null) => {
    if (!c) return;
    setCategoryId(c.id);
    setAttrs({});
    const firstType = c.listingTypes[0] ?? 'SALE';
    setType(firstType);
    setUnit(UNITS_BY_TYPE[firstType][0]);
  };

  const validate = (s: Step): boolean => {
    const e: Record<string, string> = {};
    if (s === 0 && (!cat || !type)) e.category = t('publish.required');
    if (s === 1) {
      if (title.trim().length < 5) e.title = t('publish.required');
      if (description.trim().length < 20) e.description = t('publish.required');
      for (const a of cat?.attributes ?? []) {
        const v = attrs[a.key];
        if (a.isRequired && (v === undefined || v === '' || (Array.isArray(v) && !v.length))) e[`attr_${a.key}`] = t('publish.required');
      }
    }
    if (s === 2 && priced && cat?.priceRequired && unit !== 'ON_QUOTE' && parseAmount(price) === undefined) e.price = t('publish.required');
    if (s === 3 && !city) e.city = t('publish.required');
    if (s === 4 && cat && photos.length < cat.minImages) e.photos = t('publish.minPhotos', { count: cat.minImages });
    setErrors(e);
    if (Object.keys(e).length) toast.error(e.photos ?? t('publish.fillRequired'));
    return !Object.keys(e).length;
  };

  const next = () => {
    if (!validate(step)) return;
    setStep((s) => Math.min(s + 1, TOTAL - 1) as Step);
  };
  const prev = () => (step === 0 ? router.back() : setStep((s) => (s - 1) as Step));

  const addPhotos = async (camera: boolean) => {
    const remaining = maxImages - photos.length;
    if (remaining <= 0) return toast.error(t('listing.quantity', { n: maxImages }));
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = camera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: remaining, quality: 0.8 });
    if (res.canceled) return;
    setPhotos((p) => [
      ...p,
      ...res.assets.slice(0, remaining).map((a, i) => ({
        key: `${Date.now()}_${i}`,
        uri: a.uri,
        file: { uri: a.uri, name: a.fileName ?? `photo_${Date.now()}_${i}.jpg`, mimeType: a.mimeType ?? 'image/jpeg', file: a.file },
        roomLabel: null,
      })),
    ]);
  };

  const removePhoto = async (p: Photo) => {
    if (p.existing && editId) {
      try {
        await Listings.removeImage(editId, p.existing.id);
      } catch (e) {
        return toast.error(errorMessage(e, t('common.unknownError')));
      }
    }
    setPhotos((list) => list.filter((x) => x.key !== p.key));
  };

  const submit = async () => {
    for (const s of [0, 1, 2, 3, 4] as Step[]) {
      if (!validate(s)) return setStep(s);
    }
    const body: ListingInput = {
      categoryId: cat!.id,
      type: type!,
      title: title.trim(),
      description: description.trim(),
      priceAmount: unit === 'ON_QUOTE' ? undefined : parseAmount(price),
      currencyCode: currency ?? undefined,
      priceUnit: unit,
      isNegotiable: negotiable,
      condition: showCondition ? condition : undefined,
      attributes: attrs,
      quantity: type === 'SALE' ? Math.max(1, Number(quantity) || 1) : undefined,
      cityId: city!.id,
      neighborhood: neighborhood.trim() || undefined,
      landmark: landmark.trim() || undefined,
      latitude: coords?.lat,
      longitude: coords?.lng,
      contactPhone: contactPhone.trim() || undefined,
      showPhone,
      allowMessages,
      deliveryAvailable: delivery,
    };
    try {
      setBusy(t('publish.publishing'));
      let listingId = editId;
      let status = existing?.status;
      if (editId) {
        const { categoryId: _c, ...patch } = body;
        await Listings.update(editId, existing?.category.id === body.categoryId ? patch : body);
      } else {
        const created = await Listings.create(body);
        listingId = created.id;
        status = created.status;
      }
      const fresh = photos.filter((p) => p.file);
      for (let i = 0; i < fresh.length; i += 4) {
        setBusy(t('publish.uploading', { n: Math.min(i + 4, fresh.length), total: fresh.length }));
        const chunk = fresh.slice(i, i + 4);
        await Listings.uploadImages(listingId!, chunk.map((p) => p.file!), chunk.map((p) => p.roomLabel));
      }
      let live = status === 'ACTIVE';
      if (!editId || status === 'DRAFT' || status === 'REJECTED' || status === 'EXPIRED') {
        setBusy(t('publish.publishing'));
        const pub = await Listings.publish(listingId!);
        live = pub.status === 'ACTIVE';
      }
      void qc.invalidateQueries({ queryKey: ['my-listings'] });
      void qc.invalidateQueries({ queryKey: ['listing', listingId] });
      void qc.invalidateQueries({ queryKey: ['recent'] });
      setDone({ id: listingId!, live });
    } catch (e) {
      Alert.alert(t('common.unknownError'), errorMessage(e, t('common.networkError')));
    } finally {
      setBusy(null);
    }
  };

  const [barWidth, setBarWidth] = useState(0);
  const progress = useAnimatedStyle(() => ({ width: withTiming(((step + 1) / TOTAL) * barWidth, { duration: 350 }) }));

  if (done) {
    return (
      <Screen header={<Header />}>
        <EmptyState
          kind="success"
          title={done.live ? t('publish.successTitle') : t('publish.pendingTitle')}
          body={done.live ? t('publish.successBody') : t('publish.pendingBody')}
          secondary={{ label: t('publish.another'), onPress: () => router.replace('/publish/new') }}
          action={{ label: t('publish.viewListing'), onPress: () => router.replace(`/listing/${done.id}`) }}
        />
      </Screen>
    );
  }

  const stepTitles = [t('publish.stepCategory'), t('publish.stepDetails'), t('publish.stepPrice'), t('publish.stepLocation'), t('publish.stepPhotos'), t('publish.stepPreview')];
  const currencyOptions = Array.from(new Set([country?.currencyCode, currency, 'XOF', 'EUR', 'USD'].filter(Boolean) as string[])).filter((c) => !currencies.data || currencies.data.some((x) => x.code === c));

  return (
    <Screen
      keyboard
      header={
        <View>
          <Header back title={stepTitles[step]} right={<AppText variant="caption">{t('publish.step', { n: step + 1, total: TOTAL })}</AppText>} />
          <View onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)} style={{ height: 6, backgroundColor: colors.segment, marginHorizontal: 16, borderRadius: 3, overflow: 'hidden' }}>
            <Animated.View style={[{ height: 6, backgroundColor: colors.success, borderRadius: 3 }, progress]} />
          </View>
        </View>
      }
      footer={
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1 }}><Button variant="secondary" label={step === 0 ? t('common.cancel') : t('common.previous')} onPress={prev} /></View>
          <View style={{ flex: 1.4 }}>
            {step < TOTAL - 1 ? <Button label={t('common.next')} onPress={next} /> : <Button icon="send" label={busy ?? t('publish.publishNow')} loading={Boolean(busy)} onPress={submit} />}
          </View>
        </View>
      }
    >
      <Animated.View key={step} entering={FadeInRight.springify().damping(18)} style={{ gap: 16 }}>
        {step === 0 ? (
          <>
            <AppText variant="h1">{t('publish.chooseCategory')}</AppText>
            <Card padded={false} style={{ paddingHorizontal: 16 }}>
              <ListRow
                icon={categoryIcon(root?.icon ?? cat?.icon)}
                title={cat?.name ?? t('search.category')}
                subtitle={root && root.id !== cat?.id ? root.name : undefined}
                divider={false}
                onPress={() => setPicker('category')}
              />
            </Card>
            {errors.category ? <AppText variant="caption" color={colors.dangerDark}>{errors.category}</AppText> : null}
            {cat ? (
              <View style={{ gap: 10 }}>
                <AppText variant="title">{t('publish.chooseType')}</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {cat.listingTypes.map((ty) => (
                    <Chip key={ty} label={te(`listingType.${ty}`)} selected={type === ty} onPress={() => { setType(ty); setUnit(UNITS_BY_TYPE[ty][0]); }} />
                  ))}
                </View>
              </View>
            ) : null}
          </>
        ) : null}

        {step === 1 ? (
          <>
            <Input label={t('publish.title')} required placeholder={t('publish.titlePlaceholder')} value={title} onChangeText={setTitle} maxLength={120} error={errors.title} />
            <Input label={t('publish.description')} required multiline placeholder={t('publish.descriptionPlaceholder')} value={description} onChangeText={setDescription} maxLength={6000} error={errors.description} hint={`${description.length}/6000`} />
            {showCondition ? (
              <View style={{ gap: 8 }}>
                <AppText variant="smallStrong">{t('publish.condition')}</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {CONDITIONS.map((c) => <Chip key={c} label={te(`condition.${c}`)} selected={condition === c} onPress={() => setCondition(condition === c ? undefined : c)} />)}
                </View>
              </View>
            ) : null}
            {(cat?.attributes ?? []).map((a) => (
              <AttributeField key={a.key} attr={a} value={attrs[a.key]} error={errors[`attr_${a.key}`]} onChange={(v) => setAttrs((x) => { const n = { ...x }; if (v === undefined) delete n[a.key]; else n[a.key] = v; return n; })} />
            ))}
          </>
        ) : null}

        {step === 2 && type ? (
          <>
            <Input
              label={t('publish.price')}
              required={priced && cat?.priceRequired && unit !== 'ON_QUOTE'}
              keyboardType="numeric"
              value={price}
              onChangeText={setPrice}
              editable={unit !== 'ON_QUOTE'}
              error={errors.price}
              suffix={<AppText variant="bodyStrong" color={colors.primaryDark}>{currency}</AppText>}
            />
            <AppText variant="smallStrong">{t('publish.currency')}</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {currencyOptions.map((c) => <Chip key={c} label={c} selected={currency === c} onPress={() => setCurrency(c)} />)}
            </View>
            <AppText variant="smallStrong">{t('publish.priceUnit')}</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {UNITS_BY_TYPE[type].map((u) => <Chip key={u} label={te(`priceUnitLabel.${u}`)} selected={unit === u} onPress={() => setUnit(u)} />)}
            </View>
            <Card padded={false} style={{ paddingHorizontal: 16 }}>
              <ListRow title={t('publish.negotiable')} chevron={false} right={<Toggle value={negotiable} onChange={setNegotiable} />} divider={type === 'SALE'} />
              {type === 'SALE' ? <ListRow title={t('publish.quantity')} chevron={false} divider={false} right={<View style={{ width: 110 }}><Input keyboardType="number-pad" value={quantity} onChangeText={setQuantity} /></View>} /> : null}
            </Card>
          </>
        ) : null}

        {step === 3 ? (
          <>
            <Card padded={false} style={{ paddingHorizontal: 16 }}>
              <ListRow icon="map-marker-outline" title={city?.name ?? t('search.city')} subtitle={country ? `${country.flag ?? ''} ${country.name}` : undefined} divider={false} onPress={() => setPicker('location')} />
            </Card>
            {errors.city ? <AppText variant="caption" color={colors.dangerDark}>{errors.city}</AppText> : null}
            <Input label={t('publish.neighborhood')} placeholder={t('publish.neighborhoodPlaceholder')} value={neighborhood} onChangeText={setNeighborhood} />
            <Input label={t('publish.landmark')} placeholder={t('publish.landmarkPlaceholder')} value={landmark} onChangeText={setLandmark} />
            <Button
              variant="soft"
              icon={coords ? 'check-circle' : 'crosshairs-gps'}
              label={coords ? t('publish.locationSet') : t('publish.useMyLocation')}
              onPress={async () => {
                const p = await currentPosition();
                if (p) setCoords(p);
              }}
            />
            <Card padded={false} style={{ paddingHorizontal: 16 }}>
              <ListRow title={t('publish.showPhone')} chevron={false} right={<Toggle value={showPhone} onChange={setShowPhone} />} />
              {showPhone ? <View style={{ paddingVertical: 12 }}><Input label={t('publish.contactPhone')} keyboardType="phone-pad" value={contactPhone} onChangeText={setContactPhone} placeholder={country?.dialCode} /></View> : null}
              <ListRow title={t('publish.allowMessages')} chevron={false} right={<Toggle value={allowMessages} onChange={setAllowMessages} />} />
              <ListRow title={t('publish.deliveryAvailable')} chevron={false} divider={false} right={<Toggle value={delivery} onChange={setDelivery} />} />
            </Card>
          </>
        ) : null}

        {step === 4 ? (
          <>
            <InfoBox text={t('publish.photosHint')} icon="camera-outline" />
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1 }}><Button variant="secondary" icon="image-multiple-outline" label={t('common.gallery')} onPress={() => addPhotos(false)} /></View>
              <View style={{ flex: 1 }}><Button variant="secondary" icon="camera-outline" label={t('common.camera')} onPress={() => addPhotos(true)} /></View>
            </View>
            {errors.photos ? <AppText variant="caption" color={colors.dangerDark}>{errors.photos}</AppText> : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              {photos.map((p, i) => (
                <Animated.View key={p.key} entering={FadeIn} style={{ width: '47%' }}>
                  <View style={[{ borderRadius: radius.md, overflow: 'hidden', aspectRatio: 1, backgroundColor: colors.blob }, shadow.soft]}>
                    <Image source={{ uri: p.uri }} style={{ flex: 1 }} contentFit="cover" />
                    {i === 0 ? (
                      <View style={{ position: 'absolute', top: 8, left: 8, backgroundColor: colors.success, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 }}>
                        <AppText variant="tiny" color={colors.white}>{t('publish.cover')}</AppText>
                      </View>
                    ) : null}
                    <PressableScale onPress={() => removePhoto(p)} style={{ position: 'absolute', top: 6, right: 6, width: 30, height: 30, borderRadius: 15, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
                      <MaterialCommunityIcons name="close" size={18} color={colors.dangerDark} />
                    </PressableScale>
                  </View>
                  {isHousing && roomLabels.length && !p.existing ? (
                    <PressableScale onPress={() => { setRoomFor(p.key); setPicker('room'); }} style={{ marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <MaterialCommunityIcons name="door-open" size={16} color={colors.primary} />
                      <AppText variant="smallStrong" color={colors.primaryDark}>{p.roomLabel ? te(`rooms.${p.roomLabel}`) : t('publish.roomLabel')}</AppText>
                    </PressableScale>
                  ) : p.roomLabel ? <AppText variant="caption" style={{ marginTop: 6 }}>{te(`rooms.${p.roomLabel}`)}</AppText> : null}
                </Animated.View>
              ))}
            </View>
            <AppText variant="caption" center>{photos.length}/{maxImages}</AppText>
          </>
        ) : null}

        {step === 5 && cat && type ? (
          <Card>
            <View style={{ borderRadius: radius.lg, overflow: 'hidden', aspectRatio: 1.4, backgroundColor: cat.color ?? pastelFor(cat.slug), marginBottom: 12 }}>
              {photos[0] ? <Image source={{ uri: photos[0].uri }} style={{ flex: 1 }} contentFit="cover" /> : null}
            </View>
            <AppText variant="caption">{cat.name} · {te(`listingType.${type}`)}</AppText>
            <AppText variant="h2">{title}</AppText>
            <AppText variant="display" color={colors.primaryDark} style={{ fontSize: 24 }}>
              {formatPrice(lang, parseAmount(price) !== undefined ? { amount: parseAmount(price)!, currency: currency ?? 'XOF' } : null, unit)}
            </AppText>
            <AppText variant="small">{city?.name}{neighborhood ? ` · ${neighborhood}` : ''}</AppText>
            <AppText variant="body" numberOfLines={5} style={{ marginTop: 8 }}>{description}</AppText>
          </Card>
        ) : null}
      </Animated.View>

      <CategoryPicker visible={picker === 'category'} onClose={() => setPicker(null)} onSelect={pickCategory} leafOnly />
      <LocationPicker
        visible={picker === 'location'}
        onClose={() => setPicker(null)}
        countryCode={country?.code ?? null}
        onSelect={(c, ci) => {
          setCountry(c);
          setCity(ci);
          if (!currency || currency === country?.currencyCode) setCurrency(c.currencyCode);
          setPicker(null);
        }}
      />
      <Sheet visible={picker === 'room'} onClose={() => setPicker(null)} title={t('publish.roomLabel')}>
        <ScrollView horizontal={false}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {roomLabels.map((r) => (
              <Chip
                key={r}
                label={te(`rooms.${r}`)}
                selected={photos.find((p) => p.key === roomFor)?.roomLabel === r}
                onPress={() => {
                  setPhotos((list) => list.map((p) => (p.key === roomFor ? { ...p, roomLabel: r } : p)));
                  setPicker(null);
                }}
              />
            ))}
          </View>
        </ScrollView>
      </Sheet>
    </Screen>
  );
}
