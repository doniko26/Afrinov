import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, BackHandler, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeIn, FadeInRight, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Listings, ListingInput, PickedFile } from '@/api/endpoints';
import type { CategoryNode, City, Country, ItemCondition, ListingDetail, ListingImage, ListingType, PriceUnit } from '@/api/types';
import { ApiError, errorMessage } from '@/api/client';
import { findCategory, parentOf, useCategories, useCountries, useCurrencies, usePublicSettings } from '@/hooks/useCatalog';
import { currentPosition } from '@/hooks/useLocation';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { usePrefs } from '@/store/prefs';
import { usePublishDraft } from '@/store/publishDraft';
import { track } from '@/analytics/track';
import { pickerQuality, prepareImage } from '@/utils/dataSaver';
import { toast } from '@/store/toast';
import { colors, pastelFor, radius, shadow } from '@/theme';
import { formatListingPrice, parseAmount } from '@/utils/format';
import { categoryIcon } from '@/utils/icons';
import { normalizeAttributes } from '@/utils/attributes';
import { AppText, Button, Card, Chip, EmptyState, Header, InfoBox, Input, ListRow, PressableScale, Screen, Sheet, Toggle } from '@/components/ui';
import { CategoryPicker } from '@/components/listing/CategoryPicker';
import { LocationPicker } from '@/components/listing/LocationPicker';
import { AttributeField } from '@/components/listing/AttributeField';
import { IntentSelector } from '@/components/publish/IntentSelector';

type Step = 0 | 1 | 2 | 3 | 4 | 5;
const TOTAL = 6;

interface Photo {
  key: string;
  uri: string;
  file?: PickedFile;
  existing?: ListingImage;
  uploadedId?: string; // photo déjà envoyée au serveur
  roomLabel: string | null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Rejoue une requête sur coupure réseau ou erreur serveur (hébergeur gratuit parfois lent à répondre). */
async function withRetry<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const retryable = e instanceof ApiError && (e.code === 'network' || e.status >= 500);
      if (!retryable || i >= tries) throw e;
      await sleep(1500 * i);
    }
  }
}

const UNITS_BY_TYPE: Record<ListingType, PriceUnit[]> = {
  SALE: ['TOTAL', 'PER_SQM'],
  RENT: ['PER_MONTH', 'PER_DAY', 'PER_WEEK', 'PER_YEAR'],
  SERVICE: ['TOTAL', 'PER_HOUR', 'PER_DAY', 'ON_QUOTE'],
  JOB_OFFER: ['PER_MONTH', 'PER_DAY', 'PER_HOUR', 'ON_QUOTE'],
  JOB_SEEKING: ['PER_MONTH', 'PER_DAY', 'ON_QUOTE'],
  WANTED: ['TOTAL', 'PER_MONTH'],
};
/** Unités proposées : pour une demande, le budget suit ce que la catégorie propose (loyer, prix d'achat, tarif). */
function unitsFor(ty: ListingType, types: ListingType[] = []): PriceUnit[] {
  if (ty !== 'WANTED') return UNITS_BY_TYPE[ty];
  const units = new Set<PriceUnit>();
  if (types.includes('SALE')) units.add('TOTAL');
  if (types.includes('RENT')) (['PER_MONTH', 'PER_DAY'] as const).forEach((u) => units.add(u));
  if (types.includes('SERVICE')) (['TOTAL', 'PER_HOUR', 'PER_DAY'] as const).forEach((u) => units.add(u));
  return units.size ? [...units] : UNITS_BY_TYPE.WANTED;
}
const CONDITIONS: ItemCondition[] = ['NEW', 'LIKE_NEW', 'GOOD', 'FAIR', 'FOR_PARTS'];
const NO_CONDITION_ROOTS = ['immobilier', 'emploi', 'services', 'alimentation'];

type GateTarget = { title: 'verif.gateTitle' | 'plans.gateTitle'; cta: 'verif.gateCta' | 'plans.gateCta'; path: '/verification' | '/plans'; params?: Record<string, string> };
/** Codes d'erreur de l'API qui ont un écran de résolution (vérification d'identité, offre Recruteur, offre Pro). */
const GATES: Record<string, GateTarget> = {
  'errors.identity.required': { title: 'verif.gateTitle', cta: 'verif.gateCta', path: '/verification' },
  'errors.business.documentsRequired': { title: 'verif.gateTitle', cta: 'verif.gateCta', path: '/verification' },
  'errors.billing.recruiterRequired': { title: 'plans.gateTitle', cta: 'plans.gateCta', path: '/plans', params: { kind: 'RECRUITER' } },
  'errors.listing.maxActive': { title: 'plans.gateTitle', cta: 'plans.gateCta', path: '/plans', params: { kind: 'PRO' } },
};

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

  // brouillon conservé en mémoire : retour arrière, changement d'onglet ou rechargement de l'écran ne perdent rien
  const draftRef = useRef(editId ? null : usePublishDraft.getState().draft);
  const d0 = draftRef.current;
  const createdId = useRef<string | null>(d0?.createdId ?? null);
  const createdCategory = useRef<string | null>(d0?.createdCategoryId ?? null);
  const saveDraft = usePublishDraft((s) => s.save);
  const clearDraft = usePublishDraft((s) => s.clear);

  const [step, setStep] = useState<Step>((d0?.step ?? 0) as Step);
  const [done, setDone] = useState<{ id: string; live: boolean; held?: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [picker, setPicker] = useState<'category' | 'location' | 'room' | null>(null);
  const [roomFor, setRoomFor] = useState<string | null>(null);
  const [existing, setExisting] = useState<ListingDetail | null>(null);

  const [categoryId, setCategoryId] = useState<string | null>(d0?.categoryId ?? null);
  const [type, setType] = useState<ListingType | null>(d0?.type ?? null);
  const [title, setTitle] = useState(d0?.title ?? '');
  const [description, setDescription] = useState(d0?.description ?? '');
  const [condition, setCondition] = useState<ItemCondition | undefined>(d0?.condition);
  const [attrs, setAttrs] = useState<Record<string, unknown>>(d0?.attrs ?? {});
  const [price, setPrice] = useState(d0?.price ?? '');
  const [currency, setCurrency] = useState<string | null>(d0?.currency ?? null);
  const [unit, setUnit] = useState<PriceUnit>(d0?.unit ?? 'TOTAL');
  const [negotiable, setNegotiable] = useState(d0?.negotiable ?? false);
  const [quantity, setQuantity] = useState(d0?.quantity ?? '1');
  const [country, setCountry] = useState<Country | null>(d0?.country ?? null);
  const [city, setCity] = useState<City | null>(d0?.city ?? null);
  const [neighborhood, setNeighborhood] = useState(d0?.neighborhood ?? '');
  const [landmark, setLandmark] = useState(d0?.landmark ?? '');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(d0?.coords ?? null);
  const [showPhone, setShowPhone] = useState(d0?.showPhone ?? user?.showPhone ?? false);
  const [contactPhone, setContactPhone] = useState(d0?.contactPhone ?? user?.phone ?? '');
  const [allowMessages, setAllowMessages] = useState(d0?.allowMessages ?? true);
  const [delivery, setDelivery] = useState(d0?.delivery ?? false);
  const [photos, setPhotos] = useState<Photo[]>((d0?.photos as Photo[] | undefined) ?? []);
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
  const wanted = type === 'WANTED';

  // sauvegarde automatique du brouillon (création uniquement)
  useEffect(() => {
    track('publish_start', { edit: Boolean(editId) });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (editId || done) return;
    saveDraft({ step, categoryId, type, title, description, condition, attrs, price, currency, unit, negotiable, quantity, country, city, neighborhood, landmark, coords, showPhone, contactPhone, allowMessages, delivery, photos, createdId: createdId.current, createdCategoryId: createdCategory.current });
  }, [editId, done, saveDraft, step, categoryId, type, title, description, condition, attrs, price, currency, unit, negotiable, quantity, country, city, neighborhood, landmark, coords, showPhone, contactPhone, allowMessages, delivery, photos]);

  // bouton retour Android : étape précédente plutôt que quitter l'assistant
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (done || step === 0) return false;
      setStep((x) => (x - 1) as Step);
      return true;
    });
    return () => sub.remove();
  }, [step, done]);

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
    setUnit(unitsFor(firstType, c.listingTypes)[0]);
  };

  const validate = (s: Step): boolean => {
    const e: Record<string, string> = {};
    if (s === 0 && (!cat || !type)) e.category = t('publish.required');
    if (s === 1) {
      if (title.trim().length < 5) e.title = t('publish.required');
      if (description.trim().length < 20) e.description = t('publish.required');
      const { errors: attrErrors } = normalizeAttributes(cat?.attributes ?? [], attrs);
      for (const a of cat?.attributes ?? []) {
        const kind = attrErrors[a.key];
        if (kind === 'required') e[`attr_${a.key}`] = t('publish.required');
        else if (kind === 'invalid') e[`attr_${a.key}`] = a.min !== null && a.max !== null ? `${t('publish.invalidValue')} · ${t('publish.range', { min: a.min, max: a.max })}` : t('publish.invalidValue');
      }
    }
    if (s === 2 && priced && cat?.priceRequired && unit !== 'ON_QUOTE' && parseAmount(price) === undefined) e.price = t('publish.required');
    if (s === 3 && !city) e.city = t('publish.required');
    if (s === 4 && cat && !wanted && photos.length < cat.minImages) e.photos = t('publish.minPhotos', { count: cat.minImages });
    setErrors(e);
    if (Object.keys(e).length) toast.error(e.photos ?? t('publish.fillRequired'));
    return !Object.keys(e).length;
  };

  const next = () => {
    if (!validate(step)) return;
    track('publish_step', { step: step + 1 });
    setStep((s) => Math.min(s + 1, TOTAL - 1) as Step);
  };
  const prev = () => {
    if (step === 0) {
      clearDraft(); // « Annuler » abandonne le brouillon
      return router.back();
    }
    setStep((s) => (s - 1) as Step);
  };
  // la flèche de l'en-tête revient à l'étape précédente (elle ne ferme l'assistant qu'à la première étape, brouillon conservé)
  const headerBack = () => (step === 0 ? (router.canGoBack() ? router.back() : router.replace('/')) : setStep((s) => (s - 1) as Step));

  const addPhotos = async (camera: boolean) => {
    const remaining = maxImages - photos.length;
    if (remaining <= 0) return toast.error(t('listing.quantity', { n: maxImages }));
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = camera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: pickerQuality(0.8) })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: remaining, quality: pickerQuality(0.8) });
    if (res.canceled) return;
    // mode économie de données : redimensionnement + recompression avant l'envoi (sans effet sinon)
    const prepared = await Promise.all(res.assets.slice(0, remaining).map((a) => prepareImage(a)));
    setPhotos((p) => [
      ...p,
      ...prepared.map((f, i) => ({
        key: `${Date.now()}_${i}`,
        uri: f.uri,
        file: { uri: f.uri, name: f.name ?? `photo_${Date.now()}_${i}.jpg`, mimeType: f.mimeType ?? 'image/jpeg', file: f.file },
        roomLabel: null,
      })),
    ]);
  };

  const removePhoto = (p: Photo) => {
    const serverId = p.existing?.id ?? p.uploadedId;
    const lid = editId ?? createdId.current;
    const drop = () => setPhotos((list) => list.filter((x) => x.key !== p.key));
    // photo pas encore envoyée : retrait immédiat
    if (!serverId || !lid) return drop();
    // photo déjà en ligne : suppression définitive, donc confirmation
    Alert.alert(t('listing.deletePhoto'), t('listing.deletePhotoConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await Listings.removeImage(lid, serverId);
          } catch (e) {
            return toast.error(errorMessage(e, t('common.unknownError')));
          }
          drop();
          void qc.invalidateQueries({ queryKey: ['listing'] });
          void qc.invalidateQueries({ queryKey: ['my-listings'] });
        },
      },
    ]);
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
      isNegotiable: wanted ? false : negotiable,
      condition: showCondition ? condition : undefined,
      attributes: normalizeAttributes(cat?.attributes ?? [], attrs).clean,
      quantity: type === 'SALE' ? Math.max(1, Number(quantity) || 1) : undefined,
      cityId: city!.id,
      neighborhood: neighborhood.trim() || undefined,
      landmark: landmark.trim() || undefined,
      latitude: coords?.lat,
      longitude: coords?.lng,
      contactPhone: contactPhone.trim() || undefined,
      showPhone,
      allowMessages,
      deliveryAvailable: wanted ? false : delivery,
    };
    track('publish_submit', { photos: photos.length });
    try {
      setBusy(t('publish.publishing'));
      // reprise après un échec d'envoi des photos : on réutilise le brouillon déjà créé (pas de doublon)
      let listingId: string | undefined = editId ?? createdId.current ?? undefined;
      let status = existing?.status ?? (createdId.current ? 'DRAFT' : undefined);
      if (listingId) {
        const { categoryId: _c, ...patch } = body;
        const sameCategory = (existing?.category.id ?? createdCategory.current) === body.categoryId;
        await withRetry(() => Listings.update(listingId!, sameCategory ? patch : body));
      } else {
        const created = await withRetry(() => Listings.create(body));
        listingId = created.id;
        status = created.status;
        createdId.current = created.id;
        createdCategory.current = body.categoryId;
      }
      // photos : une par une (requêtes légères), avec nouvelles tentatives ; chaque photo envoyée est mémorisée
      const fresh = photos.filter((p) => p.file && !p.uploadedId);
      for (let i = 0; i < fresh.length; i++) {
        setBusy(t('publish.uploading', { n: i + 1, total: fresh.length }));
        const p = fresh[i];
        const res = (await withRetry(() => Listings.uploadImages(listingId!, [p.file!], [p.roomLabel]))) as { id: string }[];
        setPhotos((list) => list.map((x) => (x.key === p.key ? { ...x, uploadedId: res[0]?.id ?? 'uploaded' } : x)));
      }
      let live = status === 'ACTIVE';
      let held = false;
      if (!editId || status === 'DRAFT' || status === 'REJECTED' || status === 'EXPIRED') {
        setBusy(t('publish.publishing'));
        const pub = await Listings.publish(listingId!);
        live = pub.status === 'ACTIVE';
        held = Boolean(pub.awaitingIdentity);
      }
      void qc.invalidateQueries({ queryKey: ['my-listings'] });
      void qc.invalidateQueries({ queryKey: ['listing', listingId] });
      void qc.invalidateQueries({ queryKey: ['recent'] });
      clearDraft();
      track('publish_success', { live, held });
      setDone({ id: listingId!, live, held });
    } catch (e) {
      track('publish_error', { code: e instanceof ApiError ? e.code : 'unknown', message: e instanceof Error ? e.message : '' });
      // anti-arnaque / offres payantes : on guide l'utilisateur au lieu d'afficher une simple erreur
      if (e instanceof ApiError && GATES[e.code]) {
        const g = GATES[e.code];
        Alert.alert(t(g.title), `${e.message}\n\n${t('verif.draftKept')}`, [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t(g.cta), onPress: () => router.push({ pathname: g.path, params: g.params }) },
        ]);
        return;
      }
      const net = e instanceof ApiError && e.code === 'network';
      const detail = net ? ` [${(e.details as { cause?: string } | undefined)?.cause ?? 'réseau'}]` : '';
      const base = errorMessage(e, t('common.networkError')) + detail;
      Alert.alert(t('common.unknownError'), createdId.current && !editId ? `${t('publish.photosFailed')}\n\n${base}` : base);
    } finally {
      setBusy(null);
    }
  };

  // demande publiée : on montre tout de suite les offres qui existent déjà
  const found = useQuery({ queryKey: ['matches', done?.id], queryFn: () => Listings.matches(done!.id), enabled: Boolean(wanted && done?.live) });

  const [barWidth, setBarWidth] = useState(0);
  const progress = useAnimatedStyle(() => ({ width: withTiming(((step + 1) / TOTAL) * barWidth, { duration: 350 }) }));

  // Location de véhicule : après le dépôt, on propose tout de suite de fixer les tarifs (jour / semaine / mois)
  let isVehicleRental = false;
  for (let n = cat, guard = 0; n && guard < 6; guard++) {
    if (n.slug === 'location-vehicules') { isVehicleRental = true; break; }
    n = n.parentId ? findCategory(categories.data, n.parentId) : undefined;
  }
  if (done && isVehicleRental) {
    return (
      <Screen header={<Header />}>
        <EmptyState
          kind="success"
          title={done.live ? t('publish.successTitle') : t('publish.pendingTitle')}
          body={t('rental.setupIntro')}
          secondary={{ label: t('rental.setupLater'), onPress: () => router.replace(`/listing/${done.id}`) }}
          action={{ label: t('rental.setupCta'), onPress: () => router.replace({ pathname: '/rental-setup/[id]', params: { id: done.id, first: '1' } }) }}
        />
      </Screen>
    );
  }

  if (done) {
    return (
      <Screen header={<Header />}>
        <EmptyState
          kind="success"
          title={done.live ? t('publish.successTitle') : t('publish.pendingTitle')}
          body={done.live ? (wanted ? t('publish.wantedSuccessBody') : t('publish.successBody')) : done.held ? t('verif.heldBody') : t('publish.pendingBody')}
          secondary={found.data?.total ? { label: t('publish.viewListing'), onPress: () => router.replace(`/listing/${done.id}`) } : { label: t('publish.another'), onPress: () => router.replace('/publish/new') }}
          action={found.data?.total ? { label: t('matches.see', { n: found.data.total }), onPress: () => router.replace(`/matches/${done.id}`) } : { label: t('publish.viewListing'), onPress: () => router.replace(`/listing/${done.id}`) }}
        />
      </Screen>
    );
  }

  const stepTitles = [t('publish.stepCategory'), t('publish.stepDetails'), wanted ? t('publish.budget') : t('publish.stepPrice'), t('publish.stepLocation'), t('publish.stepPhotos'), t('publish.stepPreview')];
  const currencyOptions = Array.from(new Set([country?.currencyCode, currency, 'XOF', 'EUR', 'USD'].filter(Boolean) as string[])).filter((c) => !currencies.data || currencies.data.some((x) => x.code === c));

  return (
    <Screen
      keyboard
      header={
        <View>
          <Header back onBack={headerBack} title={stepTitles[step]} right={<AppText variant="caption">{t('publish.step', { n: step + 1, total: TOTAL })}</AppText>} />
          <View onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)} style={{ height: 6, backgroundColor: colors.segment, marginHorizontal: 16, borderRadius: 3, overflow: 'hidden' }}>
            <Animated.View style={[{ height: 6, backgroundColor: colors.success, borderRadius: 3 }, progress]} />
          </View>
        </View>
      }
      footer={
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1 }}><Button compact variant="secondary" label={step === 0 ? t('common.cancel') : t('common.previous')} onPress={prev} /></View>
          <View style={{ flex: 1.4 }}>
            {step < TOTAL - 1 ? <Button compact label={t('common.next')} onPress={next} /> : <Button compact icon="send" label={busy ?? t('publish.publishNow')} loading={Boolean(busy)} onPress={submit} />}
          </View>
        </View>
      }
    >
      <Animated.View key={step} entering={FadeInRight.springify().damping(18)} style={{ gap: 16 }}>
        {step === 0 ? (
          <>
            <AppText variant="h1">{wanted ? t('publish.chooseWanted') : t('publish.chooseCategory')}</AppText>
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
            {cat ? <IntentSelector types={cat.listingTypes} value={type} onChange={(ty) => { setType(ty); setUnit(unitsFor(ty, cat.listingTypes)[0]); }} /> : null}
          </>
        ) : null}

        {step === 1 ? (
          <>
            <Input label={t('publish.title')} required placeholder={wanted ? t('publish.wantedTitlePlaceholder') : t('publish.titlePlaceholder')} value={title} onChangeText={setTitle} maxLength={120} error={errors.title} />
            <Input label={t('publish.description')} required multiline placeholder={wanted ? t('publish.wantedDescriptionPlaceholder') : t('publish.descriptionPlaceholder')} value={description} onChangeText={setDescription} maxLength={6000} error={errors.description} hint={`${description.length}/6000`} />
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
              label={wanted ? t('publish.budgetMax') : t('publish.price')}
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
            <AppText variant="smallStrong">{wanted ? t('publish.budgetUnit') : t('publish.priceUnit')}</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {unitsFor(type, cat?.listingTypes).map((u) => <Chip key={u} label={te(`priceUnitLabel.${u}`)} selected={unit === u} onPress={() => setUnit(u)} />)}
            </View>
            {wanted ? (
              <InfoBox text={t('publish.budgetHint')} icon="wallet-outline" />
            ) : (
              <Card padded={false} style={{ paddingHorizontal: 16 }}>
                <ListRow title={t('publish.negotiable')} chevron={false} right={<Toggle value={negotiable} onChange={setNegotiable} />} divider={type === 'SALE'} />
                {type === 'SALE' ? <ListRow title={t('publish.quantity')} chevron={false} divider={false} right={<View style={{ width: 110 }}><Input keyboardType="number-pad" value={quantity} onChangeText={setQuantity} /></View>} /> : null}
              </Card>
            )}
          </>
        ) : null}

        {step === 3 ? (
          <>
            <Card padded={false} style={{ paddingHorizontal: 16 }}>
              <ListRow icon="map-marker-outline" title={city?.name ?? t('search.city')} subtitle={country ? `${country.flag ?? ''} ${country.name}` : undefined} divider={false} onPress={() => setPicker('location')} />
            </Card>
            {errors.city ? <AppText variant="caption" color={colors.dangerDark}>{errors.city}</AppText> : null}
            <Input label={wanted ? t('publish.wantedArea') : t('publish.neighborhood')} placeholder={t('publish.neighborhoodPlaceholder')} value={neighborhood} onChangeText={setNeighborhood} />
            {wanted ? null : (
              <>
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
              </>
            )}
            <Card padded={false} style={{ paddingHorizontal: 16 }}>
              <ListRow title={t('publish.showPhone')} chevron={false} right={<Toggle value={showPhone} onChange={setShowPhone} />} />
              {showPhone ? <View style={{ paddingVertical: 12 }}><Input label={t('publish.contactPhone')} keyboardType="phone-pad" value={contactPhone} onChangeText={setContactPhone} placeholder={country?.dialCode} /></View> : null}
              <ListRow title={t('publish.allowMessages')} chevron={false} divider={!wanted} right={<Toggle value={allowMessages} onChange={setAllowMessages} />} />
              {wanted ? null : <ListRow title={t('publish.deliveryAvailable')} chevron={false} divider={false} right={<Toggle value={delivery} onChange={setDelivery} />} />}
            </Card>
          </>
        ) : null}

        {step === 4 ? (
          <>
            <InfoBox text={wanted ? t('publish.photosOptional') : t('publish.photosHint')} icon="camera-outline" />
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
                    {/* la position se met sur ce View : PressableScale n'applique son style qu'à son contenu */}
                    <View style={{ position: 'absolute', top: 6, right: 6 }}>
                      <PressableScale onPress={() => removePhoto(p)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('listing.deletePhoto')} style={[{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }, shadow.soft]}>
                        <MaterialCommunityIcons name="trash-can-outline" size={20} color={colors.dangerDark} />
                      </PressableScale>
                    </View>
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
              {formatListingPrice(lang, type, parseAmount(price) !== undefined && unit !== 'ON_QUOTE' ? { amount: parseAmount(price)!, currency: currency ?? 'XOF' } : null, unit)}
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
