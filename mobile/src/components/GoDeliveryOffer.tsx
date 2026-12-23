import { useState } from 'react';
import { Linking, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '@/api/client';
import { GoBridge } from '@/api/goBridge';
import { usePublicSettings } from '@/hooks/useCatalog';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { colors, radius, shadow } from '@/theme';
import { AppText, Button, Input, Pill } from '@/components/ui';

/**
 * « Faire livrer avec Occa'Z GO » : proposée à l'acheteur juste après l'achat, uniquement quand le serveur juge l'article livrable
 * (catégorie et volume, villes de départ et d'arrivée différentes, même pays, livraison pas déjà organisée). Sinon, rien ne s'affiche.
 */
export function GoDeliveryOffer({ orderId, isBuyer }: { orderId: string; isBuyer: boolean }) {
  const { t, te } = useT();
  const qc = useQueryClient();
  const settings = usePublicSettings();
  const enabled = settings.data?.['delivery.goBridge.enabled'] === true;
  const webUrl = String(settings.data?.['delivery.goBridge.webUrl'] ?? 'https://occaz.sarl');
  const [showNumber, setShowNumber] = useState(false);
  const [number, setNumber] = useState('');
  const q = useQuery({ queryKey: ['go-delivery', orderId], queryFn: () => GoBridge.delivery(orderId), enabled: enabled && isBuyer, retry: false, staleTime: 30_000 });
  const link = useMutation({
    mutationFn: () => GoBridge.link(orderId, number),
    onSuccess: () => {
      setNumber('');
      toast.success(t('goBridge.linked'));
      void qc.invalidateQueries({ queryKey: ['go-parcel', orderId] });
      void qc.invalidateQueries({ queryKey: ['go-delivery', orderId] }); // le colis est rattaché : la proposition disparaît
    },
    onError: (e) => toast.error(errorMessage(e, t('common.unknownError'))),
  });

  const offer = q.data;
  if (!enabled || !isBuyer || !offer || !offer.eligible) return null;
  const ready = offer.phase === 'READY';

  const openGo = () => void Linking.openURL('occaz://').catch(() => Linking.openURL(webUrl));
  const copy = async () => {
    // le numéro du vendeur n'est jamais partagé : seulement l'objet, le trajet et le destinataire (l'acheteur lui-même)
    const lines = [
      t('goBridge.offer.copyItem', { title: offer.item.title }),
      t('goBridge.offer.copyRoute', { from: offer.route.from, to: offer.route.to }),
      t('goBridge.offer.copyRecipient', { name: offer.recipient.name, phone: offer.recipient.phone ?? '—' }),
    ];
    await Clipboard.setStringAsync(lines.join('\n'));
    toast.success(t('goBridge.offer.copied'));
  };

  return (
    <Animated.View entering={FadeInDown.springify().damping(18)} style={[{ backgroundColor: colors.card, borderRadius: radius.lg, padding: 16, gap: 12, borderWidth: 1, borderColor: colors.primarySoft }, shadow.card]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          <MaterialCommunityIcons name="truck-delivery-outline" size={24} color={colors.primaryDark} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="title">{t('goBridge.offer.title')}</AppText>
          <AppText variant="small">{ready ? t('goBridge.offer.subtitleReady') : t('goBridge.offer.subtitleWaiting')}</AppText>
        </View>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.segment, borderRadius: radius.md, padding: 10 }}>
        <AppText variant="bodyStrong" style={{ flexShrink: 1 }} numberOfLines={1}>{offer.route.from}</AppText>
        <MaterialCommunityIcons name="arrow-right" size={18} color={colors.primaryDark} />
        <AppText variant="bodyStrong" style={{ flexShrink: 1 }} numberOfLines={1}>{offer.route.to}</AppText>
      </View>

      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'nowrap' }}>
        {offer.services.map((s) => <Pill key={s} label={te(`goBridge.offer.service.${s}`)} color={colors.primaryDark} bg={colors.primarySoft} />)}
      </View>

      {ready ? (
        <>
          <AppText variant="small">{t('goBridge.offer.how')}</AppText>
          <Button icon="car-connected" label={t('goBridge.offer.cta')} onPress={openGo} />
          <Button small variant="soft" icon="content-copy" label={t('goBridge.offer.copy')} onPress={() => void copy()} />
          {showNumber ? (
            <View style={{ gap: 10 }}>
              <Input label={t('goBridge.numberLabel')} placeholder="OCZ 7F3A 91C2 B0" autoCapitalize="characters" autoCorrect={false} value={number} onChangeText={setNumber} icon="barcode" />
              <Button icon="link-variant" label={t('goBridge.link')} loading={link.isPending} disabled={number.replace(/\s/g, '').length < 8} onPress={() => link.mutate()} />
            </View>
          ) : (
            <AppText variant="smallStrong" color={colors.primaryDark} onPress={() => setShowNumber(true)}>{t('goBridge.offer.haveNumber')}</AppText>
          )}
        </>
      ) : (
        <AppText variant="caption">{t('goBridge.offer.waitingHint')}</AppText>
      )}
    </Animated.View>
  );
}
