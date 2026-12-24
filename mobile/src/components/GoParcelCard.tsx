import { useState } from 'react';
import { Linking, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '@/api/client';
import { GoBridge, type GoOutcome } from '@/api/goBridge';
import { usePublicSettings } from '@/hooks/useCatalog';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { colors, radius, shadow } from '@/theme';
import { AppText, Button, InfoBox, Input, Pill } from '@/components/ui';

const OUTCOME_TONE: Record<GoOutcome, [string, string]> = {
  ACTIVE: [colors.primaryDark, colors.primarySoft],
  DELIVERED: [colors.successDark, colors.successSoft],
  CANCELLED: [colors.dangerDark, colors.dangerSoft],
  INCIDENT: [colors.dangerDark, colors.dangerSoft],
};

/**
 * Colis confié à Occa'Z GO (conducteurs entre villes) : le vendeur rattache le numéro de suivi OCZ…,
 * puis l'acheteur et le vendeur suivent l'avancement ici. Masquée tant que le pont n'est pas activé par l'administrateur.
 */
export function GoParcelCard({ orderId, isSeller, eligible }: { orderId: string; isSeller: boolean; eligible: boolean }) {
  const { t, te } = useT();
  const qc = useQueryClient();
  const settings = usePublicSettings();
  const enabled = settings.data?.['delivery.goBridge.enabled'] === true;
  const webUrl = String(settings.data?.['delivery.goBridge.webUrl'] ?? 'https://occaz.sarl');
  const [number, setNumber] = useState('');
  const q = useQuery({ queryKey: ['go-parcel', orderId], queryFn: () => GoBridge.view(orderId), enabled, refetchInterval: 60_000, retry: false });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['orders'] }); // colis en route : les boutons de la commande changent
    return qc.invalidateQueries({ queryKey: ['go-parcel', orderId] });
  };

  const link = useMutation({
    mutationFn: () => GoBridge.link(orderId, number),
    onSuccess: () => { setNumber(''); toast.success(t('goBridge.linked')); void refresh(); },
    onError: (e) => toast.error(errorMessage(e, t('common.unknownError'))),
  });
  const unlink = useMutation({
    mutationFn: () => GoBridge.unlink(orderId),
    onSuccess: () => void refresh(),
    onError: (e) => toast.error(errorMessage(e, t('common.unknownError'))),
  });

  if (!enabled || !q.data) return null;
  const { parcel } = q.data;
  const openGo = () => {
    // l'application Occa'Z GO si elle est installée, sinon son site
    void Linking.openURL('occaz://').catch(() => Linking.openURL(webUrl));
  };

  // pas de colis : seul le vendeur d'une commande acceptée voit la démarche
  if (!parcel) {
    if (!isSeller || !eligible || !q.data.canLink) return null;
    return (
      <Animated.View entering={FadeInDown.springify().damping(18)} style={[{ backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, gap: 12 }, shadow.card]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
            <MaterialCommunityIcons name="car-connected" size={24} color={colors.primaryDark} />
          </View>
          <View style={{ flex: 1 }}>
            <AppText variant="title">{t('goBridge.title')}</AppText>
            <AppText variant="small">{t('goBridge.intro')}</AppText>
          </View>
        </View>
        {(['step1', 'step2', 'step3'] as const).map((k, i) => (
          <View key={k} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
              <AppText variant="tiny" color={colors.white}>{i + 1}</AppText>
            </View>
            <AppText variant="small" style={{ flex: 1 }}>{t(`goBridge.${k}`)}</AppText>
          </View>
        ))}
        <Button variant="secondary" icon="open-in-new" label={t('goBridge.open')} onPress={openGo} />
        <Input label={t('goBridge.numberLabel')} placeholder="OCZ 7F3A 91C2 B0" autoCapitalize="characters" autoCorrect={false} value={number} onChangeText={setNumber} icon="barcode" />
        <Button icon="link-variant" label={t('goBridge.link')} loading={link.isPending} disabled={number.replace(/\s/g, '').length < 8} onPress={() => link.mutate()} />
      </Animated.View>
    );
  }

  const [fg, bg] = OUTCOME_TONE[parcel.outcome];
  const current = parcel.progress.find((s) => s.state === 'CURRENT') ?? parcel.progress.filter((s) => s.state === 'DONE').pop();
  return (
    <Animated.View entering={FadeInDown.springify().damping(18)} style={[{ backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, gap: 12 }, shadow.card]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <MaterialCommunityIcons name="car-connected" size={26} color={colors.primaryDark} />
        <View style={{ flex: 1 }}>
          <AppText variant="title">{t('goBridge.title')}</AppText>
          <AppText variant="caption">{parcel.trackingNumber}</AppText>
        </View>
        <Pill label={te(`goBridge.outcome.${parcel.outcome}`)} color={fg} bg={bg} />
      </View>

      {parcel.pickupCity || parcel.deliveryCity ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <AppText variant="bodyStrong" style={{ flexShrink: 1 }} numberOfLines={1}>{parcel.pickupCity ?? '—'}</AppText>
          <MaterialCommunityIcons name="arrow-right" size={18} color={colors.muted} />
          <AppText variant="bodyStrong" style={{ flexShrink: 1 }} numberOfLines={1}>{parcel.deliveryCity ?? '—'}</AppText>
        </View>
      ) : null}

      {parcel.outcome === 'ACTIVE' || parcel.outcome === 'DELIVERED' ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          {parcel.progress.map((s, i) => (
            <View key={s.key} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', width: '100%' }}>
                <View style={{ flex: 1, height: 3, backgroundColor: i === 0 ? 'transparent' : s.state === 'TODO' ? colors.segment : colors.success }} />
                <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: s.state === 'TODO' ? colors.segment : s.state === 'CURRENT' ? colors.primary : colors.success, alignItems: 'center', justifyContent: 'center' }}>
                  {s.state === 'DONE' ? <MaterialCommunityIcons name="check" size={11} color={colors.white} /> : null}
                </View>
                <View style={{ flex: 1, height: 3, backgroundColor: i === parcel.progress.length - 1 ? 'transparent' : s.state === 'DONE' ? colors.success : colors.segment }} />
              </View>
              <AppText variant="tiny" center color={s.state === 'TODO' ? colors.mutedSoft : colors.inkStrong} numberOfLines={2}>{te(`goBridge.step.${s.key}`)}</AppText>
            </View>
          ))}
        </View>
      ) : (
        <InfoBox tone="warning" icon="alert-circle-outline" text={te(`goBridge.outcome.${parcel.outcome}`)} />
      )}

      {current && parcel.outcome === 'ACTIVE' ? <AppText variant="smallStrong" color={colors.primaryDark}>{te(`goBridge.step.${current.key}`)}{parcel.driverFirstName && current.key !== 'PAID' ? ` · ${t('goBridge.driver', { name: parcel.driverFirstName })}` : ''}</AppText> : null}
      {parcel.outcome === 'DELIVERED' ? <InfoBox tone="success" icon="package-variant-closed-check" text={t('goBridge.deliveredHint')} /> : null}

      <Button small variant="soft" icon="map-marker-path" label={t('goBridge.track')} onPress={() => void Linking.openURL(parcel.trackingUrl)} />
      {isSeller && q.data.canUnlink ? <AppText variant="smallStrong" color={colors.dangerDark} onPress={() => unlink.mutate()}>{t('goBridge.unlink')}</AppText> : null}
    </Animated.View>
  );
}
