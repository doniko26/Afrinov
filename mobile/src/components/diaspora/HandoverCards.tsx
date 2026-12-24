import { useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Orders } from '@/api/endpoints';
import type { Order } from '@/api/types';
import { errorMessage } from '@/api/client';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { formatDate } from '@/utils/format';
import { colors, radius, shadow } from '@/theme';
import { AppText, Button, Card, InfoBox, Input } from '@/components/ui';
import { QrCode } from '@/components/handover/QrCode';
import type { Lang } from '@/i18n/types';
import { handoverPayload, readHandover } from '@/utils/handover';
import { refreshSales } from '@/utils/sale';

/**
 * Le scan demande le module caméra : chargé seulement s'il est présent dans le build installé
 * (sinon l'application planterait avant sa reconstruction ; la saisie du code reste disponible).
 */
const Scanner =
  Platform.OS !== 'web' && requireOptionalNativeModule('ExpoCamera')
    ? (require('@/components/handover/ScannerModal') as typeof import('@/components/handover/ScannerModal')).ScannerModal
    : null;

/** Acheteur : QR et code à 6 chiffres à montrer au vendeur (ou à donner à la personne sur place). */
export function BuyerHandoverCard({ order }: { order: Order }) {
  const { t, lang } = useT();
  const h = order.handover;
  const remote = Boolean(order.remote);
  const enabled = Boolean(h && (h.ready || h.done));
  const q = useQuery({ queryKey: ['orders', 'handover', order.id], queryFn: () => Orders.handover(order.id), enabled: enabled && !h?.done });
  if (!h || !enabled) return null;
  if (h.done) return <HandoverDone releaseAfter={h.releaseAfter} icon="key-chain-variant" lang={lang} />;

  const code = q.data?.code ?? '';
  const share = () => {
    const text = t('diaspora.handoverShareText', { ref: order.reference, code });
    void Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`);
  };

  return (
    <Card delay={70} style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          <MaterialCommunityIcons name="qrcode" size={24} color={colors.primaryDark} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="title">{t('handover.title')}</AppText>
          <AppText variant="caption">{t(remote ? 'diaspora.handoverCode' : 'handover.subtitle')}</AppText>
        </View>
      </View>
      {code ? (
        <Animated.View entering={ZoomIn.springify().damping(14)} style={[{ alignSelf: 'center', padding: 8, borderRadius: radius.lg, backgroundColor: colors.white }, shadow.soft]}>
          <QrCode value={handoverPayload(order.id, code)} />
        </Animated.View>
      ) : null}
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
        {(code || '------').split('').map((d, i) => (
          <Animated.View
            key={`${i}-${d}`}
            entering={ZoomIn.delay(i * 70).springify().damping(12)}
            style={{ width: 38, height: 46, borderRadius: radius.md, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}
          >
            <AppText variant="h2" color={colors.primaryDark}>{d}</AppText>
          </Animated.View>
        ))}
      </View>
      <AppText variant="small" color={colors.inkSoft} center>{t(remote ? 'diaspora.handoverBuyer' : 'handover.buyerBody')}</AppText>
      {code && remote ? <Button icon="whatsapp" variant="secondary" label={t('diaspora.handoverShare')} onPress={share} /> : null}
      <InfoBox tone="warning" icon="shield-alert-outline" text={t('diaspora.handoverWarn')} />
    </Card>
  );
}

/** Vendeur : scanne le QR de l'acheteur, ou saisit son code. */
export function SellerHandoverCard({ order }: { order: Order }) {
  const { t, lang } = useT();
  const qc = useQueryClient();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [typing, setTyping] = useState(!Scanner);
  const h = order.handover;
  if (!h) return null;
  if (h.done) return <HandoverDone releaseAfter={h.releaseAfter} icon="check-decagram" lang={lang} />;
  if (!h.ready) {
    return order.status === 'ACCEPTED' && order.remote ? <InfoBox icon="timer-sand" text={t('diaspora.handoverWaitPay')} /> : null;
  }

  const locked = h.attemptsLeft <= 0;
  const confirm = async (value: string) => {
    setBusy(true);
    try {
      await Orders.confirmHandover(order.id, value);
      setCode('');
      toast.success(t('handover.success'));
      refreshSales(qc);
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
      void qc.invalidateQueries({ queryKey: ['orders', 'one', order.id] });
    } finally {
      setBusy(false);
    }
  };

  const onRead = (data: string) => {
    const value = readHandover(data, order.id);
    if (!value) {
      toast.error(t('handover.wrongQr'));
      return false;
    }
    setScanning(false);
    void confirm(value);
    return true;
  };

  return (
    <Animated.View entering={FadeInDown.delay(70).springify().damping(18)}>
      <Card animated={false} style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
            <MaterialCommunityIcons name="qrcode-scan" size={24} color={colors.primaryDark} />
          </View>
          <AppText variant="title" style={{ flex: 1 }}>{t('handover.sellerTitle')}</AppText>
        </View>
        <AppText variant="small" color={colors.inkSoft}>{t('handover.sellerBody')}</AppText>
        {locked ? (
          <InfoBox tone="warning" icon="lock-alert-outline" text={t('diaspora.handoverLocked')} />
        ) : (
          <>
            {Scanner ? <Button icon="qrcode-scan" label={t('handover.scan')} loading={busy && !typing} onPress={() => setScanning(true)} /> : null}
            {typing ? (
              <>
                <Input label={t('diaspora.handoverEnter')} keyboardType="number-pad" maxLength={6} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} icon="numeric" />
                <AppText variant="caption">{t('diaspora.handoverAttempts', { n: h.attemptsLeft })}</AppText>
                <Button variant={Scanner ? 'soft' : 'primary'} icon="check-decagram" label={t('diaspora.handoverConfirm')} disabled={code.length !== 6} loading={busy} onPress={() => void confirm(code)} />
              </>
            ) : (
              <AppText variant="smallStrong" color={colors.primaryDark} center onPress={() => setTyping(true)}>{t('handover.typeCode')}</AppText>
            )}
          </>
        )}
      </Card>
      {Scanner ? <Scanner visible={scanning} onClose={() => setScanning(false)} onRead={onRead} /> : null}
    </Animated.View>
  );
}

/** Remise prouvée d'un achat protégé : les fonds partent après le délai (rien à afficher en paiement direct). */
function HandoverDone({ releaseAfter, icon, lang }: { releaseAfter: string | null; icon: 'key-chain-variant' | 'check-decagram'; lang: Lang }) {
  const { t } = useT();
  if (!releaseAfter) return null;
  return (
    <Card delay={70} style={{ gap: 8, backgroundColor: colors.successSoft }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <MaterialCommunityIcons name={icon} size={30} color={colors.successDark} />
        <AppText variant="title" style={{ flex: 1 }}>{t('diaspora.handoverDone')}</AppText>
      </View>
      <AppText variant="small">{t('diaspora.handoverDoneBody', { date: formatDate(lang, releaseAfter, true) })}</AppText>
    </Card>
  );
}

/** Personne de confiance sur place (visible par l'acheteur et le vendeur). */
export function OnSiteCard({ order }: { order: Order }) {
  const { t } = useT();
  const s = order.remote?.onSite;
  if (!s || (!s.name && !s.phone)) return null;
  return (
    <Card delay={90} style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <MaterialCommunityIcons name="account-check-outline" size={26} color={colors.primaryDark} />
        <AppText variant="title">{t('diaspora.onSiteCard')}</AppText>
      </View>
      {s.name ? <AppText variant="bodyStrong">{s.name}{s.relation ? ` · ${s.relation}` : ''}</AppText> : null}
      {s.phone ? <AppText variant="smallStrong" color={colors.primaryDark} onPress={() => Linking.openURL(`tel:${s.phone}`)}>☎ {s.phone}</AppText> : null}
    </Card>
  );
}
