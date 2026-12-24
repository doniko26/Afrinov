import { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Orders } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import type { InspectionPhase, InspectionPhoto, Order } from '@/api/types';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { colors, radius } from '@/theme';
import { pickerQuality, prepareImage } from '@/utils/dataSaver';
import { formatDate } from '@/utils/format';
import { AppText, Button, Card, Chip, PressableScale, Segmented } from '@/components/ui';

/** État des lieux d'une location : photos d'entrée et de sortie, datées par le serveur. */
export function InspectionCard({ order }: { order: Order }) {
  const { t, te, lang } = useT();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const relevant = order.kind === 'RENTAL' && !['PENDING', 'REJECTED'].includes(order.status);
  // la clé commence par « orders » : une mise à jour en direct de la commande rafraîchit aussi les photos
  const key = ['orders', 'inspection', order.id];
  const q = useQuery({ queryKey: key, queryFn: () => Orders.inspection(order.id), enabled: relevant });
  const [chosen, setChosen] = useState<InspectionPhase | null>(null);
  const [sending, setSending] = useState<{ done: number; total: number } | null>(null);
  const [open, setOpen] = useState<InspectionPhoto | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const data = q.data;
  // le serveur propose le bon moment (la commande est « terminée » dès la remise des clés : le statut ne suffit pas)
  const phase: InspectionPhase = chosen ?? data?.suggested ?? (data?.canAdd.IN ? 'IN' : 'OUT');

  if (!relevant || !data) return null;
  const photos = data.photos.filter((p) => p.phase === phase);
  const canAdd = data.canAdd[phase];
  const left = data.max - photos.filter((p) => p.mine).length;
  // commande annulée sans aucune photo : rien à montrer
  if (!data.photos.length && !data.canAdd.IN && !data.canAdd.OUT) return null;

  const zones = data.zones ?? [];
  const has = (z: string, ph: InspectionPhase) => data.photos.some((p) => p.zone === z && p.phase === ph);
  // à la sortie : ce qui a été photographié à l'entrée et pas encore repris passe devant
  const chips = phase === 'OUT' ? [...zones.filter((z) => has(z, 'IN')), ...zones.filter((z) => !has(z, 'IN'))] : zones;
  const missing = phase === 'OUT' ? zones.filter((z) => has(z, 'IN') && !has(z, 'OUT')) : [];
  const zone = picked && zones.includes(picked) ? picked : (missing[0] ?? chips[0]);
  const zoneName = (z?: string | null) => (z ? te(`inspection.zone.${z}`) : null);
  // comparaison : une ligne par zone photographiée, puis les photos sans zone
  const groups = [...zones, null]
    .map((z) => ({ zone: z, photos: data.photos.filter((p) => (p.zone && zones.includes(p.zone) ? p.zone : null) === z) }))
    .filter((g) => g.photos.length);

  const who = (p: InspectionPhoto) => t(p.mine ? 'inspection.you' : p.by === 'OWNER' ? 'inspection.owner' : 'inspection.tenant');

  const send = async (assets: ImagePicker.ImagePickerAsset[]) => {
    setSending({ done: 0, total: assets.length });
    // on reste sur le même moment et la même zone : la photo suivante ne doit pas être rangée ailleurs
    setChosen(phase);
    setPicked(zone ?? null);
    let done = 0;
    try {
      for (const a of assets) {
        // mode économie de données : photo réduite avant l'envoi
        qc.setQueryData(key, await Orders.inspectionAdd(order.id, phase, await prepareImage(a), zone));
        setSending({ done: ++done, total: assets.length });
      }
      toast.success(t('inspection.added'));
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
      void q.refetch();
    } finally {
      setSending(null);
    }
  };

  const fromCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return toast.error(t('inspection.cameraDenied'));
    const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: pickerQuality(0.7) });
    if (!res.canceled) await send(res.assets);
  };
  const fromLibrary = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: left, quality: pickerQuality(0.7) });
    if (!res.canceled) await send(res.assets.slice(0, left));
  };
  const add = () =>
    Alert.alert([t('inspection.add'), zoneName(zone)].filter(Boolean).join(' · '), t('inspection.addBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('inspection.library'), onPress: () => void fromLibrary() },
      { text: t('inspection.camera'), onPress: () => void fromCamera() },
    ]);

  const remove = (p: InspectionPhoto) =>
    Alert.alert(t('inspection.remove'), t('inspection.removeBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.confirm'),
        style: 'destructive',
        onPress: () =>
          void Orders.inspectionRemove(order.id, p.id)
            .then((next) => {
              qc.setQueryData(key, next);
              setOpen(null);
            })
            .catch((e) => toast.error(errorMessage(e, t('common.unknownError')))),
      },
    ]);

  // grille en miniatures (anciens serveurs : image entière) ; la clé de cache survit au renouvellement du lien signé
  const thumb = (p: InspectionPhoto) => (p.thumbUrl ? { uri: p.thumbUrl, cacheKey: `${p.id}-thumb` } : { uri: p.url, cacheKey: p.id });

  const count = (ph: InspectionPhase) => data.photos.filter((p) => p.phase === ph).length;

  return (
    <Card delay={75} style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          <MaterialCommunityIcons name="camera-outline" size={22} color={colors.primaryDark} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="title">{t('inspection.title')}</AppText>
          <AppText variant="caption">{t('inspection.subtitle')}</AppText>
        </View>
      </View>

      <Segmented<InspectionPhase>
        value={phase}
        onChange={(next) => {
          setChosen(next);
          setPicked(null);
        }}
        options={[
          { value: 'IN', label: `${t('inspection.in')} · ${count('IN')}` },
          { value: 'OUT', label: `${t('inspection.out')} · ${count('OUT')}` },
        ]}
      />

      {canAdd && zone ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {chips.map((z) => (
            <Chip key={z} label={te(`inspection.zone.${z}`)} selected={z === zone} onPress={() => setPicked(z)} icon={has(z, phase) ? 'check' : missing.includes(z) ? 'alert-circle-outline' : undefined} />
          ))}
        </ScrollView>
      ) : null}
      {canAdd && missing.length ? (
        <AppText variant="caption" color={colors.primaryDark}>{t('inspection.missing', { list: missing.map((z) => zoneName(z)).join(', ') })}</AppText>
      ) : null}

      {photos.length || canAdd ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {photos.map((p, i) => (
            <Animated.View key={p.id} entering={ZoomIn.delay(Math.min(i, 8) * 40).springify().damping(18)} style={{ width: '31%' }}>
              <PressableScale onPress={() => setOpen(p)} accessibilityLabel={`${who(p)} ${formatDate(lang, p.createdAt, true)}`}>
                <Image source={thumb(p)} cachePolicy="memory" contentFit="cover" style={{ width: '100%', aspectRatio: 1, borderRadius: radius.md, backgroundColor: colors.blob }} />
                <AppText variant="tiny" center color={p.mine ? colors.primaryDark : colors.inkSoft} numberOfLines={1}>{zoneName(p.zone) ?? who(p)}</AppText>
              </PressableScale>
            </Animated.View>
          ))}
          {canAdd ? (
            <PressableScale onPress={sending ? undefined : add} haptic accessibilityRole="button" accessibilityLabel={t('inspection.add')} style={{ width: '31%', aspectRatio: 1, borderRadius: radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.primary, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
              <MaterialCommunityIcons name={sending ? 'cloud-upload-outline' : 'camera-plus-outline'} size={26} color={colors.primaryDark} />
              <AppText variant="tiny" color={colors.primaryDark}>{sending ? `${sending.done}/${sending.total}` : t('inspection.add')}</AppText>
            </PressableScale>
          ) : null}
        </View>
      ) : (
        <AppText variant="small" color={colors.inkSoft}>{t('inspection.empty')}</AppText>
      )}
      <AppText variant="caption">{t(phase === 'IN' ? 'inspection.hintIn' : 'inspection.hintOut')}</AppText>

      {count('IN') && count('OUT') ? <Button small variant="secondary" icon="compare-horizontal" label={t('inspection.compare')} onPress={() => setComparing(true)} /> : null}

      {/* une seule fenêtre : la photo en grand s'ouvre par-dessus la comparaison, et y revient */}
      <Modal visible={Boolean(open) || comparing} transparent animationType="none" onRequestClose={() => (open ? setOpen(null) : setComparing(false))} statusBarTranslucent>
        {open ? (
          <Animated.View entering={FadeIn.duration(180)} style={{ flex: 1, backgroundColor: '#000000F0', paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16, paddingHorizontal: 16, gap: 12 }}>
            <Pressable onPress={() => setOpen(null)} hitSlop={12} style={{ alignSelf: 'flex-end' }} accessibilityLabel={t('common.cancel')}>
              <MaterialCommunityIcons name="close" size={28} color={colors.white} />
            </Pressable>
            {/* la miniature, déjà là, s'affiche pendant que la grande photo arrive */}
            <Image source={{ uri: open.url, cacheKey: open.id }} placeholder={thumb(open)} placeholderContentFit="contain" transition={150} cachePolicy="memory" contentFit="contain" style={{ flex: 1 }} />
            <AppText variant="bodyStrong" center color={colors.white}>{[zoneName(open.zone), who(open), formatDate(lang, open.createdAt, true)].filter(Boolean).join(' · ')}</AppText>
            {open.removable ? <Button small variant="danger" icon="trash-can-outline" label={t('inspection.remove')} onPress={() => remove(open)} /> : null}
          </Animated.View>
        ) : comparing ? (
          <View style={{ flex: 1, backgroundColor: colors.white, paddingTop: insets.top + 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 10 }}>
              <AppText variant="title" style={{ flex: 1 }}>{t('inspection.compare')}</AppText>
              <Pressable onPress={() => setComparing(false)} hitSlop={12} accessibilityLabel={t('common.cancel')}>
                <MaterialCommunityIcons name="close" size={26} color={colors.ink} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 18 }}>
              {groups.map((g, i) => (
                <Animated.View key={g.zone ?? 'none'} entering={FadeIn.delay(Math.min(i, 6) * 50)} style={{ gap: 6 }}>
                  <AppText variant="bodyStrong">{zoneName(g.zone) ?? t('inspection.otherPhotos')}</AppText>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    {(['IN', 'OUT'] as const).map((ph) => {
                      const list = g.photos.filter((p) => p.phase === ph);
                      return (
                        <View key={ph} style={{ flex: 1, gap: 6 }}>
                          <AppText variant="tiny" color={colors.inkSoft}>{t(ph === 'IN' ? 'inspection.in' : 'inspection.out')}</AppText>
                          {list.map((p) => (
                            <PressableScale key={p.id} onPress={() => setOpen(p)} accessibilityLabel={`${who(p)} ${formatDate(lang, p.createdAt, true)}`}>
                              <Image source={thumb(p)} cachePolicy="memory" contentFit="cover" style={{ width: '100%', aspectRatio: 1, borderRadius: radius.md, backgroundColor: colors.blob }} />
                            </PressableScale>
                          ))}
                          {!list.length ? (
                            <View style={{ aspectRatio: 1, borderRadius: radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' }}>
                              <AppText variant="tiny" color={colors.inkSoft}>{t('inspection.noPhoto')}</AppText>
                            </View>
                          ) : null}
                        </View>
                      );
                    })}
                  </View>
                </Animated.View>
              ))}
            </ScrollView>
          </View>
        ) : null}
      </Modal>
    </Card>
  );
}
