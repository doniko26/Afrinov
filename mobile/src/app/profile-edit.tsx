import { ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Auth, MeApi } from '@/api/endpoints';
import type { City, Country } from '@/api/types';
import { errorMessage } from '@/api/client';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { colors, radius, shadow } from '@/theme';
import type { IconName } from '@/utils/icons';
import { AppText, Avatar, Button, Card, Chip, EditBar, Header, Input, ListRow, PressableScale, Screen, Sheet, Toggle } from '@/components/ui';
import { useResidenceCountries } from '@/hooks/useCatalog';
import { LocationPicker } from '@/components/listing/LocationPicker';

/** Bannière dégradée avec bulles décoratives (SVG : aucune dépendance native en plus). */
function Banner() {
  return (
    <View style={{ height: 76 }}>
      <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 400 76">
        <Defs>
          <LinearGradient id="pb" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#4E6285" />
            <Stop offset="0.55" stopColor={colors.primaryDark} />
            <Stop offset="1" stopColor={colors.primary} />
          </LinearGradient>
        </Defs>
        <Rect width="400" height="76" fill="url(#pb)" />
        <Circle cx="352" cy="14" r="50" fill="#FFFFFF" fillOpacity="0.10" />
        <Circle cx="48" cy="76" r="42" fill="#FFFFFF" fillOpacity="0.08" />
        <Circle cx="250" cy="62" r="16" fill="#FFFFFF" fillOpacity="0.10" />
      </Svg>
    </View>
  );
}

/** Carte de section : pastille d'icône + titre, apparition animée. */
function Section({ icon, title, delay, children }: { icon: IconName; title: string; delay: number; children: ReactNode }) {
  return (
    <Card delay={delay} style={{ gap: 12, padding: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          <MaterialCommunityIcons name={icon} size={20} color={colors.primaryDark} />
        </View>
        <AppText variant="title">{title}</AppText>
      </View>
      {children}
    </Card>
  );
}

function ProgressBar({ value }: { value: number }) {
  const w = useSharedValue(0);
  useEffect(() => {
    w.value = withSpring(value, { damping: 16 });
  }, [value, w]);
  const bar = useAnimatedStyle(() => ({ width: `${Math.max(0, Math.min(1, w.value)) * 100}%` }));
  return (
    <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.white, overflow: 'hidden' }}>
      <Animated.View style={[{ height: '100%', borderRadius: 4, backgroundColor: value >= 1 ? colors.success : colors.primary }, bar]} />
    </View>
  );
}

/** Valeurs du formulaire à partir du compte (sert au départ, à l'annulation et après enregistrement). */
function buildForm(u: NonNullable<ReturnType<typeof useAuth.getState>['user']>) {
  return {
    displayName: u.displayName,
    firstName: u.firstName ?? '',
    lastName: u.lastName ?? '',
    bio: u.bio ?? '',
    whatsappNumber: u.whatsappNumber ?? '',
    addressLine: u.addressLine ?? '',
    neighborhood: u.neighborhood ?? '',
    postalCode: u.postalCode ?? '',
    cityId: u.cityId ?? '',
    countryCode: u.countryCode ?? '',
    showPhone: u.showPhone,
  };
}

export default function ProfileEdit() {
  const { t } = useT();
  const user = useAuth((s) => s.user)!;
  const [initial, setInitial] = useState(() => buildForm(user));
  // champs fermés par défaut : on ne saisit qu'après avoir appuyé sur « Modifier »
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [phoneSheet, setPhoneSheet] = useState(false);
  const [cityPicker, setCityPicker] = useState(false);
  const [cityLabel, setCityLabel] = useState<{ name: string; country?: string } | null>(user.city ? { name: user.city.name } : null);
  const [phone, setPhone] = useState(user.phone ?? '');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const residence = useResidenceCountries();
  const set = (k: keyof typeof form) => (v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  const dirty = (Object.keys(initial) as (keyof typeof initial)[]).some((k) => form[k] !== initial[k]);
  const cancel = () => {
    setForm(initial);
    setCityLabel(user.city ? { name: user.city.name } : null);
    setEditing(false);
  };
  const nameOk = form.displayName.trim().length >= 2;

  // jauge de complétion : encourage à renseigner les infos qui rassurent les acheteurs
  const checks = [
    Boolean(user.avatarUrl),
    Boolean(form.firstName.trim()),
    Boolean(form.lastName.trim()),
    Boolean(form.bio.trim()),
    Boolean(form.whatsappNumber.trim()),
    user.phoneVerified,
    Boolean(form.addressLine.trim()),
    Boolean(form.cityId),
    Boolean(form.neighborhood.trim() || form.postalCode.trim()),
  ];
  const ratio = checks.filter(Boolean).length / checks.length;
  const percent = Math.round(ratio * 100);

  // petit rebond de l'avatar au changement de photo
  const pop = useSharedValue(1);
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  useEffect(() => {
    pop.value = withTiming(1.08, { duration: 120 }, () => {
      pop.value = withSpring(1, { damping: 8 });
    });
  }, [user.avatarUrl, pop]);

  const changeAvatar = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
    if (res.canceled) return;
    const a = res.assets[0];
    setUploading(true);
    try {
      const { avatarUrl } = await MeApi.avatar({ uri: a.uri, name: a.fileName, mimeType: a.mimeType, file: a.file });
      useAuth.getState().setUser({ ...useAuth.getState().user!, avatarUrl });
      toast.success(t('profile.photoUpdated'));
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    if (!nameOk) return toast.error(t('profile.nameShort'));
    setSaving(true);
    try {
      const me = await MeApi.update({
        displayName: form.displayName.trim(),
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        bio: form.bio.trim(),
        whatsappNumber: form.whatsappNumber.trim(),
        addressLine: form.addressLine.trim(),
        neighborhood: form.neighborhood.trim(),
        postalCode: form.postalCode.trim(),
        // changement de pays de résidence : la ville de l'ancien pays est effacée
        ...(form.countryCode && form.countryCode !== initial.countryCode ? { countryCode: form.countryCode } : {}),
        // la ville porte aussi le pays côté serveur
        ...(form.cityId ? { cityId: form.cityId } : form.cityId !== initial.cityId ? { cityId: '' } : {}),
        showPhone: form.showPhone,
      });
      useAuth.getState().setUser(me);
      const next = buildForm(me);
      setInitial(next);
      setForm(next);
      setCityLabel(me.city ? { name: me.city.name } : null);
      setEditing(false);
      toast.success(t('common.saved'));
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      keyboard
      header={<Header back title={t('profile.title')} />}
      footer={<EditBar editing={editing} saving={saving} canSave={dirty && nameOk} onEdit={() => setEditing(true)} onCancel={cancel} onSave={save} />}
    >
      {/* carte d'en-tête : bannière, avatar, jauge */}
      <Animated.View entering={FadeInDown.springify().damping(18)} style={[{ backgroundColor: colors.card, borderRadius: radius.xl, overflow: 'hidden' }, shadow.card]}>
        <Banner />
        <View style={{ alignItems: 'center', marginTop: -40, paddingHorizontal: 14, paddingBottom: 14, gap: 2 }}>
          <Animated.View style={popStyle}>
            <PressableScale onPress={editing ? changeAvatar : undefined} disabled={!editing} accessibilityRole="button" accessibilityLabel={t('profile.changePhoto')}>
              <Avatar name={user.displayName} url={user.avatarUrl} size={80} />
              {editing || uploading ? (
              <View
                style={[
                  { position: 'absolute', right: -2, bottom: 0, width: 30, height: 30, borderRadius: 15, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: colors.white },
                  shadow.soft,
                ]}
              >
                {uploading ? <ActivityIndicator size="small" color={colors.white} /> : <MaterialCommunityIcons name="camera" size={16} color={colors.white} />}
              </View>
              ) : null}
            </PressableScale>
          </Animated.View>
          <AppText variant="h2" style={{ marginTop: 4 }} numberOfLines={1}>{form.displayName.trim() || user.displayName}</AppText>
          <AppText variant="small" color={colors.ink} numberOfLines={1}>{user.email}</AppText>

          <View style={{ alignSelf: 'stretch', marginTop: 8, gap: 6, backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <AppText variant="smallStrong" color={colors.inkStrong}>{ratio >= 1 ? t('profile.completionDone') : t('profile.completion', { n: percent })}</AppText>
              <MaterialCommunityIcons name={ratio >= 1 ? 'check-decagram' : 'chart-donut'} size={20} color={ratio >= 1 ? colors.successDark : colors.primaryDark} />
            </View>
            <ProgressBar value={ratio} />
                      </View>
        </View>
      </Animated.View>

      <Section icon="account-outline" title={t('profile.identity')} delay={80}>
        <Input compact locked={!editing} label={t('profile.displayName')} value={form.displayName} onChangeText={set('displayName')} maxLength={40} icon="at" error={nameOk ? undefined : t('profile.nameShort')} />
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
          <View style={{ flex: 1 }}><Input compact locked={!editing} label={t('profile.firstName')} value={form.firstName} onChangeText={set('firstName')} /></View>
          <View style={{ flex: 1 }}><Input compact locked={!editing} label={t('profile.lastName')} value={form.lastName} onChangeText={set('lastName')} /></View>
        </View>
        <Input compact locked={!editing} label={t('profile.bio')} multiline value={form.bio} onChangeText={set('bio')} maxLength={1000} hint={t('profile.bioCount', { n: form.bio.length })} />
      </Section>

      <Section icon="phone-outline" title={t('profile.contact')} delay={140}>
        <Input compact locked={!editing} label={t('profile.whatsapp')} keyboardType="phone-pad" value={form.whatsappNumber} onChangeText={set('whatsappNumber')} icon="whatsapp" />
        <View style={{ marginHorizontal: -4 }}>
          <ListRow compact title={t('profile.showPhone')} chevron={false} right={<Toggle value={form.showPhone} onChange={set('showPhone')} disabled={!editing} />} />
          <ListRow
            compact
            icon={user.phoneVerified ? 'phone-check' : 'phone-alert-outline'}
            iconColor={user.phoneVerified ? colors.successDark : colors.warning}
            iconBg={user.phoneVerified ? colors.successSoft : colors.warningSoft}
            title={user.phoneVerified ? t('profile.phoneVerified') : t('profile.verifyPhone')}
            subtitle={user.phone ?? undefined}
            divider={false}
            onPress={() => setPhoneSheet(true)}
          />
        </View>
      </Section>

      <Section icon="earth" title={t('diaspora.residence')} delay={180}>
        <AppText variant="caption">{t('diaspora.residenceHint')}</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(residence.data ?? [])
            .filter((c) => editing || c.code === form.countryCode)
            .map((c) => (
              <Chip
                key={c.code}
                label={`${c.flag ?? ''} ${c.name}`.trim()}
                selected={c.code === form.countryCode}
                onPress={
                  editing
                    ? () => {
                        if (c.code === form.countryCode) return;
                        setForm((f) => ({ ...f, countryCode: c.code, cityId: c.code === initial.countryCode ? initial.cityId : '' }));
                        setCityLabel(c.code === initial.countryCode && user.city ? { name: user.city.name } : null);
                      }
                    : undefined
                }
              />
            ))}
        </View>
      </Section>

      <Section icon="map-marker-outline" title={t('profile.address')} delay={200}>
        <Input compact locked={!editing} label={t('profile.addressLine')} value={form.addressLine} onChangeText={set('addressLine')} maxLength={200} icon="home-outline" />
        {/* code postal et ville sur la même ligne, mêmes hauteur et alignement */}
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
          <View style={{ flex: 2 }}><Input compact locked={!editing} label={t('profile.postalCode')} value={form.postalCode} onChangeText={set('postalCode')} maxLength={20} autoCapitalize="characters" /></View>
          <View style={{ flex: 3, gap: 4 }}>
            <AppText variant="smallStrong">{t('profile.city')}</AppText>
            <PressableScale
              onPress={editing ? () => setCityPicker(true) : undefined}
              disabled={!editing}
              accessibilityRole="button"
              accessibilityLabel={t('profile.chooseCity')}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  minHeight: 48,
                  paddingHorizontal: 14,
                  borderWidth: 1.5,
                  borderColor: editing ? colors.borderStrong : colors.border,
                  borderRadius: radius.pill,
                  backgroundColor: editing ? colors.white : colors.bg,
                }}
              >
                <MaterialCommunityIcons name="city-variant-outline" size={20} color={colors.muted} />
                <AppText variant="body" color={cityLabel ? colors.inkStrong : colors.muted} numberOfLines={1} style={{ flex: 1, fontSize: 16 }}>
                  {cityLabel?.name ?? (editing ? t('profile.chooseCity') : '—')}
                </AppText>
                {editing ? <MaterialCommunityIcons name="chevron-down" size={20} color={colors.ink} /> : null}
              </View>
            </PressableScale>
          </View>
        </View>
        <Input compact locked={!editing} label={t('profile.neighborhood')} value={form.neighborhood} onChangeText={set('neighborhood')} maxLength={120} />
      </Section>

      <LocationPicker
        visible={cityPicker}
        onClose={() => setCityPicker(false)}
        countryCode={form.countryCode || user.countryCode}
        onSelect={(country: Country, city: City | null) => {
          if (city) {
            setForm((f) => ({ ...f, cityId: city.id }));
            setCityLabel({ name: city.name, country: `${country.flag ?? ''} ${country.name}`.trim() });
          }
          setCityPicker(false);
        }}
      />

      <Sheet visible={phoneSheet} onClose={() => setPhoneSheet(false)} title={t('profile.verifyPhone')}>
        <Input label={t('profile.phone')} keyboardType="phone-pad" value={phone} onChangeText={setPhone} editable={!codeSent} />
        {codeSent ? <Input label={t('auth.code')} keyboardType="number-pad" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} /> : null}
        {!codeSent ? (
          <Button
            label={t('auth.sendCode')}
            onPress={async () => {
              try {
                const res = await Auth.sendPhoneCode(phone);
                setPhone(res.phone);
                setCodeSent(true);
              } catch (e) {
                toast.error(errorMessage(e, t('common.unknownError')));
              }
            }}
          />
        ) : (
          <Button
            label={t('auth.verify')}
            disabled={code.length !== 6}
            onPress={async () => {
              try {
                await Auth.verifyPhone(phone, code);
                useAuth.getState().setUser(await MeApi.get());
                setPhoneSheet(false);
                toast.success(t('profile.phoneVerified'));
              } catch (e) {
                toast.error(errorMessage(e, t('common.unknownError')));
              }
            }}
          />
        )}
        <AppText variant="caption">{t('courier.phoneRequired')}</AppText>
      </Sheet>
    </Screen>
  );
}
