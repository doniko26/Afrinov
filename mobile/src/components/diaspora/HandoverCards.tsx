import { useState } from 'react';
import { Linking, View } from 'react-native';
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

/** Acheteur : code de remise à 6 chiffres (animé) à donner à la personne sur place. */
export function BuyerHandoverCard({ order }: { order: Order }) {
  const { t, lang } = useT();
  const r = order.remote;
  const enabled = Boolean(r && (r.handover.ready || r.handover.done));
  const q = useQuery({ queryKey: ['orders', 'handover', order.id], queryFn: () => Orders.handover(order.id), enabled });
  if (!r || !enabled) return null;

  if (r.handover.done) {
    return (
      <Card delay={70} style={{ gap: 8, backgroundColor: colors.successSoft }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <MaterialCommunityIcons name="key-chain-variant" size={30} color={colors.successDark} />
          <AppText variant="title" style={{ flex: 1 }}>{t('diaspora.handoverDone')}</AppText>
        </View>
        {r.handover.releaseAfter ? <AppText variant="small">{t('diaspora.handoverDoneBody', { date: formatDate(lang, r.handover.releaseAfter, true) })}</AppText> : null}
      </Card>
    );
  }

  const code = q.data?.code ?? '';
  const share = () => {
    const text = t('diaspora.handoverShareText', { ref: order.reference, code });
    void Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`);
  };

  return (
    <Card delay={70} style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          <MaterialCommunityIcons name="key-variant" size={24} color={colors.primaryDark} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="title">{t('diaspora.handoverTitle')}</AppText>
          <AppText variant="caption">{t('diaspora.handoverCode')}</AppText>
        </View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}>
        {(code || '------').split('').map((d, i) => (
          <Animated.View
            key={`${i}-${d}`}
            entering={ZoomIn.delay(i * 70).springify().damping(12)}
            style={[{ width: 44, height: 56, borderRadius: radius.md, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }, shadow.soft]}
          >
            <AppText variant="h1" color={colors.primaryDark}>{d}</AppText>
          </Animated.View>
        ))}
      </View>
      <AppText variant="small" color={colors.inkSoft}>{t('diaspora.handoverBuyer')}</AppText>
      {code ? <Button icon="whatsapp" variant="secondary" label={t('diaspora.handoverShare')} onPress={share} /> : null}
      <InfoBox tone="warning" icon="shield-alert-outline" text={t('diaspora.handoverWarn')} />
    </Card>
  );
}

/** Vendeur : saisie du code de remise donné par l'acheteur ou la personne sur place. */
export function SellerHandoverCard({ order }: { order: Order }) {
  const { t, lang } = useT();
  const qc = useQueryClient();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const r = order.remote;
  if (!r) return null;

  if (r.handover.done) {
    return (
      <Card delay={70} style={{ gap: 8, backgroundColor: colors.successSoft }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <MaterialCommunityIcons name="check-decagram" size={30} color={colors.successDark} />
          <AppText variant="title" style={{ flex: 1 }}>{t('diaspora.handoverDone')}</AppText>
        </View>
        {r.handover.releaseAfter ? <AppText variant="small">{t('diaspora.handoverDoneBody', { date: formatDate(lang, r.handover.releaseAfter, true) })}</AppText> : null}
      </Card>
    );
  }
  if (!r.handover.ready) {
    return order.status === 'ACCEPTED' ? <InfoBox icon="timer-sand" text={t('diaspora.handoverWaitPay')} /> : null;
  }

  const locked = r.handover.attemptsLeft <= 0;
  const confirm = async () => {
    setBusy(true);
    try {
      await Orders.confirmHandover(order.id, code);
      setCode('');
      void qc.invalidateQueries({ queryKey: ['orders'] });
      toast.success(t('diaspora.handoverDone'));
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
      void qc.invalidateQueries({ queryKey: ['orders', 'one', order.id] });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Animated.View entering={FadeInDown.delay(70).springify().damping(18)}>
      <Card animated={false} style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
            <MaterialCommunityIcons name="key-chain" size={24} color={colors.primaryDark} />
          </View>
          <AppText variant="title" style={{ flex: 1 }}>{t('diaspora.handoverSeller')}</AppText>
        </View>
        <AppText variant="small" color={colors.inkSoft}>{t('diaspora.handoverSellerBody')}</AppText>
        {locked ? (
          <InfoBox tone="warning" icon="lock-alert-outline" text={t('diaspora.handoverLocked')} />
        ) : (
          <>
            <Input label={t('diaspora.handoverEnter')} keyboardType="number-pad" maxLength={6} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} icon="numeric" />
            <AppText variant="caption">{t('diaspora.handoverAttempts', { n: r.handover.attemptsLeft })}</AppText>
            <Button icon="check-decagram" label={t('diaspora.handoverConfirm')} disabled={code.length !== 6} loading={busy} onPress={confirm} />
          </>
        )}
      </Card>
    </Animated.View>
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
