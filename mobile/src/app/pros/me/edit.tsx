import { useEffect, useMemo, useState } from 'react';
import { Alert, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import Animated, { FadeIn, FadeInDown, LinearTransition } from 'react-native-reanimated';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pros } from '@/api/endpoints';
import type { PickedFile } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import type { MyProProfile, ProPriceUnit, ProProfileInput, TradeNode } from '@/api/types';
import { useCountries } from '@/hooks/useCatalog';
import { useProLimits } from '@/hooks/usePros';
import { useT } from '@/i18n';
import type { TKey } from '@/i18n';
import { usePrefs } from '@/store/prefs';
import { useLockedCountry } from '@/hooks/useCountryLock';
import { toast } from '@/store/toast';
import { colors, radius } from '@/theme';
import { parseAmount } from '@/utils/format';
import { tradeIcon } from '@/utils/pros';
import { AppText, Button, Card, Chip, EditBar, EmptyState, Header, InfoBox, Input, PressableScale, Screen, Sheet, Skeleton, Toggle } from '@/components/ui';
import { LocationPicker } from '@/components/listing/LocationPicker';
import { ProgressBar } from '@/components/pros/ProBits';

type StepKey = 'trade' | 'experience' | 'zone' | 'about' | 'photos';
const STEPS: StepKey[] = ['trade', 'experience', 'zone', 'about', 'photos'];
// deux rangées fixes : les durées et la prestation, puis le reste
const UNIT_ROWS: ProPriceUnit[][] = [['DAY', 'HOUR', 'JOB'], ['SQM', 'QUOTE']];

interface Exp { title: string; company: string; description: string; startYear: string; endYear: string }
interface Cert { name: string; issuer: string; year: string }
interface Form {
  tradeId: string;
  extraTradeIds: string[];
  businessName: string;
  years: string;
  team: string;
  countryCode: string;
  city: { id: string; name: string } | null;
  neighborhood: string;
  radiusKm: string;
  travels: boolean;
  emergency: boolean;
  ownTools: boolean;
  price: string;
  unit: ProPriceUnit;
  currency: string;
  whatsapp: string;
  languages: string;
  skills: string[];
  services: string[];
  experiences: Exp[];
  certifications: Cert[];
  headline: string;
  about: string;
}

const EMPTY: Form = {
  tradeId: '', extraTradeIds: [], businessName: '', years: '', team: '1', countryCode: '', city: null, neighborhood: '', radiusKm: '20',
  travels: true, emergency: false, ownTools: true, price: '', unit: 'QUOTE', currency: '', whatsapp: '', languages: '', skills: [], services: [],
  experiences: [], certifications: [], headline: '', about: '',
};

function fromProfile(p: MyProProfile): Form {
  return {
    tradeId: p.trade.id,
    extraTradeIds: p.extraTradeIds,
    businessName: p.businessName ?? '',
    years: String(p.yearsExperience || ''),
    team: String(p.teamSize || 1),
    countryCode: p.countryCode,
    city: p.city,
    neighborhood: p.neighborhood ?? '',
    radiusKm: p.serviceRadiusKm ? String(p.serviceRadiusKm) : '',
    travels: p.travels,
    emergency: p.emergency,
    ownTools: p.ownTools,
    price: p.price.from ? String(p.price.from) : '',
    unit: p.price.unit,
    currency: p.currencyCode,
    whatsapp: p.whatsapp ?? '',
    languages: p.languages.join(', '),
    skills: p.skills,
    services: p.services,
    experiences: p.experiences.map((x) => ({ title: x.title, company: x.company ?? '', description: x.description ?? '', startYear: String(x.startYear), endYear: x.endYear ? String(x.endYear) : '' })),
    certifications: p.certifications.map((c) => ({ name: c.name, issuer: c.issuer ?? '', year: c.year ? String(c.year) : '' })),
    headline: p.headline,
    about: p.about,
  };
}

const int = (s: string): number | undefined => { const n = parseInt(s.replace(/\D/g, ''), 10); return Number.isFinite(n) ? n : undefined; };
const splitList = (s: string) => s.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);

function toInput(f: Form): ProProfileInput {
  return {
    primaryTradeId: f.tradeId,
    extraTradeIds: f.extraTradeIds.filter((x) => x !== f.tradeId),
    headline: f.headline.trim(),
    about: f.about.trim(),
    businessName: f.businessName.trim() || undefined,
    yearsExperience: int(f.years),
    teamSize: int(f.team) ?? 1,
    countryCode: f.countryCode,
    cityId: f.city?.id,
    neighborhood: f.neighborhood.trim() || undefined,
    serviceRadiusKm: int(f.radiusKm),
    travels: f.travels,
    emergency: f.emergency,
    ownTools: f.ownTools,
    priceFrom: f.unit === 'QUOTE' ? undefined : parseAmount(f.price),
    priceUnit: f.unit,
    currencyCode: f.currency || undefined,
    languages: splitList(f.languages),
    skills: f.skills,
    services: f.services,
    whatsapp: f.whatsapp.trim() || undefined,
    experiences: f.experiences
      .filter((x) => x.title.trim() && int(x.startYear))
      .map((x) => ({ title: x.title.trim(), company: x.company.trim() || undefined, description: x.description.trim() || undefined, startYear: int(x.startYear)!, endYear: int(x.endYear) })),
    certifications: f.certifications.filter((c) => c.name.trim()).map((c) => ({ name: c.name.trim(), issuer: c.issuer.trim() || undefined, year: int(c.year) })),
  };
}

/** Création / modification de la fiche métier. Nouvelle fiche : assistant en 5 étapes. Fiche existante : champs fermés jusqu'à « Modifier ». */
export default function ProEditScreen() {
  const { t } = useT();
  const qc = useQueryClient();
  const limits = useProLimits();
  const prefCountry = usePrefs((s) => s.countryCode);
  const countries = useCountries();
  const me = useQuery({ queryKey: ['pro-me'], queryFn: Pros.me });
  const trades = useQuery({ queryKey: ['pro-trades-all'], queryFn: () => Pros.trades(), staleTime: 5 * 60_000 });
  const profile = me.data?.profile ?? null;

  const [form, setForm] = useState<Form>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [wizard, setWizard] = useState(false); // fixé au chargement : la fiche créée à l'étape 4 ne doit pas faire basculer l'assistant
  const [editing, setEditing] = useState(false);
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tradeSheet, setTradeSheet] = useState<'main' | 'extra' | null>(null);
  const [locOpen, setLocOpen] = useState(false);
  const [skillDraft, setSkillDraft] = useState('');
  const [serviceDraft, setServiceDraft] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  // pré-remplissage : fiche existante, ou valeurs par défaut du pays / de la ville du compte
  useEffect(() => {
    if (loaded || !me.data) return;
    if (profile) setForm(fromProfile(profile));
    else {
      setWizard(true);
      const cc = me.data.defaults?.countryCode ?? prefCountry ?? countries.data?.[0]?.code ?? '';
      setForm((f) => ({ ...f, countryCode: cc, currency: countries.data?.find((c) => c.code === cc)?.currencyCode ?? f.currency }));
    }
    setLoaded(true);
  }, [me.data, profile, loaded, prefCountry, countries.data]);

  // compte lié à un pays : la fiche suit ce pays (après un déménagement, la ville est à choisir de nouveau)
  const lockedCountry = useLockedCountry();
  useEffect(() => {
    if (!loaded || !lockedCountry || !countries.data || form.countryCode === lockedCountry) return;
    const currency = countries.data.find((c) => c.code === lockedCountry)?.currencyCode;
    setForm((f) => ({ ...f, countryCode: lockedCountry, city: null, currency: currency ?? f.currency }));
  }, [loaded, lockedCountry, countries.data, form.countryCode]);

  const locked = !wizard && !editing;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  const allTrades: TradeNode[] = useMemo(() => (trades.data ?? []).flatMap((g) => g.trades), [trades.data]);
  const trade = allTrades.find((x) => x.id === form.tradeId);
  const currentCurrency = form.currency || countries.data?.find((c) => c.code === form.countryCode)?.currencyCode || '';

  const validate = (keys: StepKey[]) => {
    const e: Record<string, string> = {};
    if (keys.includes('trade') && !form.tradeId) e.trade = t('pros.edit.needTrade');
    if (keys.includes('experience') && form.skills.length + form.services.length < 2) e.skills = t('pros.edit.needSkills');
    if (keys.includes('zone') && !form.city) e.city = t('pros.edit.needCity');
    if (keys.includes('about')) {
      if (form.headline.trim().length < 8) e.headline = t('pros.edit.needHeadline');
      if (form.about.trim().length < 60) e.about = t('pros.edit.needAbout');
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const persist = async (): Promise<MyProProfile | null> => {
    const res = await Pros.save({ ...toInput(form), currencyCode: currentCurrency || undefined });
    qc.setQueryData(['pro-me'], res);
    void qc.invalidateQueries({ queryKey: ['pros'] });
    return res.profile;
  };

  const next = async () => {
    const key = STEPS[step];
    if (!validate([key])) return;
    if (key === 'about') {
      setSaving(true);
      try { await persist(); setStep(step + 1); } catch (e) { toast.error(errorMessage(e, t('common.unknownError'))); } finally { setSaving(false); }
      return;
    }
    setStep(step + 1);
  };

  const saveAll = async () => {
    if (!validate(['trade', 'experience', 'zone', 'about'])) return;
    setSaving(true);
    try {
      await persist();
      setEditing(false);
      toast.success(t('pros.edit.saved'));
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setSaving(false);
    }
  };

  const cancelEdit = () => { if (profile) setForm(fromProfile(profile)); setErrors({}); setEditing(false); };

  const publish = async () => {
    setBusy(true);
    try {
      const res = await Pros.publish();
      qc.setQueryData(['pro-me'], res);
      void qc.invalidateQueries({ queryKey: ['pros'] });
      toast.success(res.profile?.status === 'PENDING_REVIEW' ? t('pros.edit.pendingReview') : t('pros.edit.published'));
      router.replace('/pros/me');
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setBusy(false);
    }
  };

  const addPhotos = async () => {
    const have = profile?.photos.length ?? 0;
    const remaining = limits.maxPhotos - have;
    if (remaining <= 0) return toast.info(t('pros.edit.photoLimit', { n: limits.maxPhotos }));
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: remaining, quality: 0.8 });
    if (res.canceled) return;
    setBusy(true);
    try {
      const files: PickedFile[] = res.assets.slice(0, remaining).map((a, i) => ({ uri: a.uri, name: a.fileName ?? `realisation_${Date.now()}_${i}.jpg`, mimeType: a.mimeType ?? 'image/jpeg', file: a.file }));
      await Pros.addPhotos(files);
      await me.refetch();
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setBusy(false);
    }
  };
  const removePhoto = (id: string) => Alert.alert(t('pros.edit.removePhoto'), undefined, [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('common.delete'), style: 'destructive', onPress: async () => { try { await Pros.removePhoto(id); await me.refetch(); } catch (e) { toast.error(errorMessage(e, t('common.unknownError'))); } } },
  ]);

  const assist = async () => {
    if (!form.tradeId) return toast.info(t('pros.edit.needTrade'));
    setBusy(true);
    try {
      const r = await Pros.assistBio({ tradeId: form.tradeId, yearsExperience: int(form.years), cityId: form.city?.id, skills: form.skills, services: form.services, travels: form.travels, emergency: form.emergency, ownTools: form.ownTools });
      setForm((f) => ({ ...f, headline: r.headline, about: r.about }));
      toast.success(t('pros.edit.generated'));
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setBusy(false);
    }
  };

  const toggleItem = (key: 'skills' | 'services', v: string) => set(key, form[key].includes(v) ? form[key].filter((x) => x !== v) : [...form[key], v]);
  const addDraft = (key: 'skills' | 'services', draft: string, clear: (s: string) => void) => {
    const v = draft.trim();
    if (!v) return;
    if (!form[key].some((x) => x.toLowerCase() === v.toLowerCase())) set(key, [...form[key], v]);
    clear('');
  };

  if (me.isLoading || trades.isLoading || !loaded) {
    return <Screen header={<Header back title={t('pros.edit.title')} />}><Skeleton height={120} r={radius.lg} /><Skeleton height={200} r={radius.lg} /></Screen>;
  }
  if (me.isError) {
    return <Screen header={<Header back title={t('pros.edit.title')} />}><EmptyState kind="lock" title={t('common.unknownError')} action={{ label: t('common.retry'), onPress: () => void me.refetch() }} /></Screen>;
  }

  const visible = (k: StepKey) => (wizard ? STEPS[step] === k : true);
  const photos = profile?.photos ?? [];

  const sections = (
    <>
      {visible('trade') ? (
        <Animated.View entering={FadeInDown.springify()} style={{ gap: 14 }}>
          <Card>
            <AppText variant="title">{t('pros.edit.primaryTrade')}</AppText>
            <PressableScale disabled={locked} onPress={() => setTradeSheet('main')} accessibilityRole="button" style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: 14, borderWidth: errors.trade ? 1.5 : 0, borderColor: colors.danger }}>
              <MaterialCommunityIcons name={tradeIcon(trade?.icon)} size={30} color={colors.primaryDark} />
              <AppText variant="bodyStrong" style={{ flex: 1 }} color={trade ? colors.inkStrong : colors.muted}>{trade?.name ?? t('pros.edit.chooseTrade')}</AppText>
              {!locked ? <AppText variant="smallStrong" color={colors.primaryDark}>{trade ? t('pros.edit.changeTrade') : ''}</AppText> : null}
            </PressableScale>
            {errors.trade ? <AppText variant="caption" color={colors.danger} style={{ marginTop: 6 }}>{errors.trade}</AppText> : null}
            <AppText variant="smallStrong" style={{ marginTop: 16 }}>{t('pros.edit.extraTrades')}</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              {form.extraTradeIds.map((id) => {
                const x = allTrades.find((a) => a.id === id);
                return x ? <Chip key={id} label={x.name} icon={tradeIcon(x.icon)} selected onRemove={locked ? undefined : () => set('extraTradeIds', form.extraTradeIds.filter((v) => v !== id))} /> : null;
              })}
              {!locked ? <Chip label={t('pros.edit.add')} icon="plus" onPress={() => setTradeSheet('extra')} /> : null}
            </View>
          </Card>
          <Input label={t('pros.edit.businessName')} value={form.businessName} onChangeText={(v) => set('businessName', v)} locked={locked} maxLength={80} />
        </Animated.View>
      ) : null}

      {visible('experience') ? (
        <Animated.View entering={FadeInDown.springify()} style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
            <View style={{ flex: 1 }}><Input label={t('pros.edit.years')} value={form.years} onChangeText={(v) => set('years', v.replace(/\D/g, ''))} keyboardType="number-pad" locked={locked} maxLength={2} suffix={<AppText variant="caption">{t('pros.edit.yearsUnit')}</AppText>} /></View>
            <View style={{ flex: 1 }}><Input label={t('pros.edit.team')} value={form.team} onChangeText={(v) => set('team', v.replace(/\D/g, ''))} keyboardType="number-pad" locked={locked} maxLength={3} /></View>
          </View>

          <Card>
            <AppText variant="title">{t('pros.edit.skills')}</AppText>
            {!locked ? <AppText variant="caption" style={{ marginTop: 2 }}>{t('pros.edit.skillsHint')}</AppText> : null}
            {errors.skills ? <AppText variant="caption" color={colors.danger} style={{ marginTop: 4 }}>{errors.skills}</AppText> : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              {[...new Set([...form.skills, ...(locked ? [] : trade?.suggestedSkills ?? [])])].map((s) => <Chip key={s} label={s} selected={form.skills.includes(s)} onPress={locked ? undefined : () => toggleItem('skills', s)} />)}
            </View>
            {!locked ? <View style={{ marginTop: 10 }}><Input placeholder={t('pros.edit.addSkill')} value={skillDraft} onChangeText={setSkillDraft} onSubmitEditing={() => addDraft('skills', skillDraft, setSkillDraft)} returnKeyType="done" maxLength={40} suffix={<MaterialCommunityIcons name="plus-circle" size={26} color={colors.primary} onPress={() => addDraft('skills', skillDraft, setSkillDraft)} />} /></View> : null}
          </Card>

          <Card>
            <AppText variant="title">{t('pros.edit.services')}</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              {[...new Set([...form.services, ...(locked ? [] : trade?.suggestedServices ?? [])])].map((s) => <Chip key={s} label={s} selected={form.services.includes(s)} onPress={locked ? undefined : () => toggleItem('services', s)} />)}
            </View>
            {!locked ? <View style={{ marginTop: 10 }}><Input placeholder={t('pros.edit.addService')} value={serviceDraft} onChangeText={setServiceDraft} onSubmitEditing={() => addDraft('services', serviceDraft, setServiceDraft)} returnKeyType="done" maxLength={80} suffix={<MaterialCommunityIcons name="plus-circle" size={26} color={colors.primary} onPress={() => addDraft('services', serviceDraft, setServiceDraft)} />} /></View> : null}
          </Card>

          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <AppText variant="title">{t('pros.edit.experiences')}</AppText>
              {!locked && form.experiences.length < limits.maxExperiences ? <AppText variant="smallStrong" color={colors.primaryDark} suppressHighlighting onPress={() => set('experiences', [...form.experiences, { title: '', company: '', description: '', startYear: '', endYear: '' }])}>{t('pros.edit.addExperience')}</AppText> : null}
            </View>
            {!form.experiences.length ? <AppText variant="small" color={colors.muted} style={{ marginTop: 8 }}>{t('pros.edit.expEmpty')}</AppText> : null}
            {form.experiences.map((x, i) => (
              <Animated.View key={i} entering={FadeIn} layout={LinearTransition} style={{ marginTop: 14, padding: 12, backgroundColor: colors.bg, borderRadius: radius.md, gap: 8 }}>
                <Input compact label={t('pros.edit.expTitle')} value={x.title} onChangeText={(v) => set('experiences', form.experiences.map((e, j) => (j === i ? { ...e, title: v } : e)))} locked={locked} maxLength={80} />
                <Input compact label={t('pros.edit.expCompany')} value={x.company} onChangeText={(v) => set('experiences', form.experiences.map((e, j) => (j === i ? { ...e, company: v } : e)))} locked={locked} maxLength={80} />
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}><Input compact label={t('pros.edit.expFrom')} value={x.startYear} onChangeText={(v) => set('experiences', form.experiences.map((e, j) => (j === i ? { ...e, startYear: v.replace(/\D/g, '') } : e)))} keyboardType="number-pad" maxLength={4} locked={locked} /></View>
                  <View style={{ flex: 1 }}><Input compact label={t('pros.edit.expTo')} value={x.endYear} onChangeText={(v) => set('experiences', form.experiences.map((e, j) => (j === i ? { ...e, endYear: v.replace(/\D/g, '') } : e)))} keyboardType="number-pad" maxLength={4} locked={locked} hint={t('pros.edit.expCurrent')} /></View>
                </View>
                <Input compact label={t('pros.edit.expDesc')} value={x.description} onChangeText={(v) => set('experiences', form.experiences.map((e, j) => (j === i ? { ...e, description: v } : e)))} multiline locked={locked} maxLength={500} />
                {!locked ? <AppText variant="smallStrong" color={colors.danger} suppressHighlighting onPress={() => set('experiences', form.experiences.filter((_, j) => j !== i))}>{t('common.delete')}</AppText> : null}
              </Animated.View>
            ))}
          </Card>

          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <AppText variant="title">{t('pros.edit.certifications')}</AppText>
              {!locked ? <AppText variant="smallStrong" color={colors.primaryDark} suppressHighlighting onPress={() => set('certifications', [...form.certifications, { name: '', issuer: '', year: '' }])}>{t('pros.edit.addCertification')}</AppText> : null}
            </View>
            {form.certifications.map((c, i) => (
              <Animated.View key={i} entering={FadeIn} layout={LinearTransition} style={{ marginTop: 14, padding: 12, backgroundColor: colors.bg, borderRadius: radius.md, gap: 8 }}>
                <Input compact label={t('pros.edit.certName')} value={c.name} onChangeText={(v) => set('certifications', form.certifications.map((e, j) => (j === i ? { ...e, name: v } : e)))} locked={locked} maxLength={100} />
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
                  <View style={{ flex: 2 }}><Input compact label={t('pros.edit.certIssuer')} value={c.issuer} onChangeText={(v) => set('certifications', form.certifications.map((e, j) => (j === i ? { ...e, issuer: v } : e)))} locked={locked} maxLength={100} /></View>
                  <View style={{ flex: 1 }}><Input compact label={t('pros.edit.certYear')} value={c.year} onChangeText={(v) => set('certifications', form.certifications.map((e, j) => (j === i ? { ...e, year: v.replace(/\D/g, '') } : e)))} keyboardType="number-pad" maxLength={4} locked={locked} /></View>
                </View>
                {!locked ? <AppText variant="smallStrong" color={colors.danger} suppressHighlighting onPress={() => set('certifications', form.certifications.filter((_, j) => j !== i))}>{t('common.delete')}</AppText> : null}
              </Animated.View>
            ))}
          </Card>
        </Animated.View>
      ) : null}

      {visible('zone') ? (
        <Animated.View entering={FadeInDown.springify()} style={{ gap: 14 }}>
          <Card>
            <AppText variant="title">{t('pros.edit.city')}</AppText>
            <PressableScale disabled={locked} onPress={() => setLocOpen(true)} accessibilityRole="button" style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: locked ? colors.bg : colors.white, borderRadius: radius.pill, borderWidth: 1.5, borderColor: errors.city ? colors.danger : colors.borderStrong, paddingHorizontal: 16, paddingVertical: 14 }}>
              <MaterialCommunityIcons name="map-marker-outline" size={22} color={colors.primary} />
              <AppText variant="body" style={{ flex: 1 }} color={form.city ? colors.ink : colors.muted}>{form.city?.name ?? t('pros.edit.chooseCity')}</AppText>
              {!locked ? <MaterialCommunityIcons name="chevron-down" size={22} color={colors.mutedSoft} /> : null}
            </PressableScale>
            {errors.city ? <AppText variant="caption" color={colors.danger} style={{ marginTop: 6 }}>{errors.city}</AppText> : null}
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12, marginTop: 12 }}>
              <View style={{ flex: 3 }}><Input compact label={t('pros.edit.neighborhood')} value={form.neighborhood} onChangeText={(v) => set('neighborhood', v)} locked={locked} maxLength={80} /></View>
              <View style={{ flex: 2 }}><Input compact label={t('pros.edit.radius')} value={form.radiusKm} onChangeText={(v) => set('radiusKm', v.replace(/\D/g, ''))} keyboardType="number-pad" locked={locked} maxLength={3} /></View>
            </View>
            {([['travels', 'travels', 'car-outline'], ['emergency', 'emergency', 'lightning-bolt'], ['ownTools', 'ownTools', 'toolbox-outline']] as const).map(([k, label, icon]) => (
              <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 }}>
                <MaterialCommunityIcons name={icon} size={22} color={colors.primary} />
                <AppText variant="bodyStrong" style={{ flex: 1 }}>{t(`pros.edit.${label}`)}</AppText>
                <Toggle value={form[k]} onChange={(v) => set(k, v)} disabled={locked} />
              </View>
            ))}
          </Card>

          <Card>
            <AppText variant="title">{t('pros.edit.price')}</AppText>
            <View style={{ gap: 8, marginTop: 10 }}>
              {UNIT_ROWS.map((row) => (
                <View key={row[0]} style={{ flexDirection: 'row', gap: 8 }}>
                  {row.map((u) => <Chip key={u} fill={u === 'JOB' ? 1.5 : 1} label={t(`pros.priceUnit.${u}`)} selected={form.unit === u} onPress={locked ? undefined : () => set('unit', u)} />)}
                </View>
              ))}
            </View>
            {form.unit !== 'QUOTE' ? (
              <View style={{ marginTop: 12 }}>
                <Input label={t('pros.edit.priceFrom')} value={form.price} onChangeText={(v) => set('price', v.replace(/[^\d.,\s]/g, ''))} keyboardType="numeric" locked={locked} placeholder={t('pros.edit.pricePh')} suffix={<AppText variant="smallStrong" color={colors.muted}>{currentCurrency}</AppText>} />
              </View>
            ) : null}
          </Card>

          <Input label={t('pros.edit.whatsapp')} value={form.whatsapp} onChangeText={(v) => set('whatsapp', v)} keyboardType="phone-pad" icon="whatsapp" locked={locked} maxLength={20} />
          <Input label={t('pros.edit.languages')} hint={t('pros.edit.langsHint')} value={form.languages} onChangeText={(v) => set('languages', v)} locked={locked} maxLength={100} />
        </Animated.View>
      ) : null}

      {visible('about') ? (
        <Animated.View entering={FadeInDown.springify()} style={{ gap: 14 }}>
          {!locked ? <Button variant="soft" icon="auto-fix" label={t('pros.edit.generate')} loading={busy} onPress={assist} /> : null}
          <Input label={t('pros.edit.headline')} placeholder={t('pros.edit.headlinePh')} value={form.headline} onChangeText={(v) => set('headline', v)} locked={locked} maxLength={100} error={errors.headline} />
          <Input label={t('pros.edit.about')} placeholder={t('pros.edit.aboutPh')} value={form.about} onChangeText={(v) => set('about', v)} multiline locked={locked} maxLength={2000} error={errors.about} hint={`${form.about.length}/2000`} />
        </Animated.View>
      ) : null}

      {visible('photos') ? (
        <Animated.View entering={FadeInDown.springify()} style={{ gap: 14 }}>
          <Card>
            <AppText variant="title">{t('pros.edit.photos')}</AppText>
            <AppText variant="caption" style={{ marginTop: 2 }}>{t('pros.edit.photosHint')}</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 }}>
              {photos.map((ph) => (
                <Animated.View key={ph.id} entering={FadeIn} layout={LinearTransition}>
                  <Image source={{ uri: ph.thumbUrl }} style={{ width: 96, height: 96, borderRadius: radius.md }} contentFit="cover" transition={200} />
                  {!locked ? <PressableScale onPress={() => removePhoto(ph.id)} accessibilityRole="button" accessibilityLabel={t('pros.edit.removePhoto')} style={{ position: 'absolute', right: -6, top: -6, backgroundColor: colors.white, borderRadius: 11 }}><MaterialCommunityIcons name="close-circle" size={22} color={colors.danger} /></PressableScale> : null}
                </Animated.View>
              ))}
              {!locked && photos.length < limits.maxPhotos ? (
                <PressableScale onPress={() => void addPhotos()} disabled={busy} accessibilityRole="button" accessibilityLabel={t('pros.edit.addPhotos')} style={{ width: 96, height: 96, borderRadius: radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.primary, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                  <MaterialCommunityIcons name="camera-plus-outline" size={28} color={colors.primaryDark} />
                </PressableScale>
              ) : null}
            </View>
          </Card>
          {wizard && profile ? <InfoBox tone="success" icon="check-circle-outline" text={t('pros.edit.saved')} /> : null}
        </Animated.View>
      ) : null}
    </>
  );

  const footer = wizard ? (
    step < STEPS.length - 1 ? (
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {step > 0 ? <View style={{ flex: 1 }}><Button compact variant="secondary" label={t('common.previous')} onPress={() => setStep(step - 1)} /></View> : null}
        <View style={{ flex: 2 }}><Button compact label={t('pros.edit.saveContinue')} loading={saving} onPress={next} /></View>
      </View>
    ) : (
      <View style={{ gap: 8 }}>
        <Button icon="rocket-launch-outline" label={t('pros.edit.publishNow')} loading={busy} onPress={publish} />
        <Button variant="ghost" label={t('pros.edit.later')} onPress={() => router.replace('/pros/me')} />
      </View>
    )
  ) : (
    <EditBar editing={editing} saving={saving} onEdit={() => setEditing(true)} onCancel={cancelEdit} onSave={saveAll} />
  );

  return (
    <Screen keyboard header={<Header back title={wizard ? t(`pros.edit.steps.${STEPS[step]}`) : t('pros.edit.title')} />} footer={footer}>
      {wizard ? (
        <View style={{ gap: 6 }}>
          <AppText variant="caption">{t('pros.edit.stepOf', { n: step + 1, total: STEPS.length })}</AppText>
          <ProgressBar value={((step + 1) / STEPS.length) * 100} color={colors.primary} />
        </View>
      ) : locked ? <AppText variant="caption">{t('pros.edit.editHint')}</AppText> : null}

      {sections}

      {/* choix du métier */}
      <Sheet visible={tradeSheet !== null} onClose={() => setTradeSheet(null)} title={tradeSheet === 'extra' ? t('pros.edit.extraTrades') : t('pros.edit.primaryTrade')}>
        {(trades.data ?? []).map((g) => (
          <View key={g.id} style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <MaterialCommunityIcons name={tradeIcon(g.icon)} size={20} color={colors.primaryDark} />
              <AppText variant="smallStrong">{g.name}</AppText>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {g.trades.map((x) => {
                const main = tradeSheet === 'main';
                const on = main ? form.tradeId === x.id : form.extraTradeIds.includes(x.id);
                return (
                  <Chip key={x.id} label={x.name} icon={tradeIcon(x.icon)} selected={on} onPress={() => {
                    if (main) { set('tradeId', x.id); setErrors((e) => ({ ...e, trade: '' })); setTradeSheet(null); }
                    else set('extraTradeIds', on ? form.extraTradeIds.filter((v) => v !== x.id) : [...form.extraTradeIds, x.id]);
                  }} />
                );
              })}
            </View>
          </View>
        ))}
      </Sheet>

      <LocationPicker visible={locOpen} onClose={() => setLocOpen(false)} countryCode={form.countryCode || null}
        onSelect={(c, ci) => { setForm((f) => ({ ...f, countryCode: c.code, currency: f.currency && f.countryCode === c.code ? f.currency : c.currencyCode, city: ci ? { id: ci.id, name: ci.name } : f.city })); setLocOpen(false); }} />
    </Screen>
  );
}
