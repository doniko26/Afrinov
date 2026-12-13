import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { Diaspora, Orders } from '@/api/endpoints';
import type { Order, PayChannel } from '@/api/types';
import { errorMessage } from '@/api/client';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { track } from '@/analytics/track';
import { startPayment } from '@/utils/payment';
import { formatMoney } from '@/utils/format';
import { colors, radius } from '@/theme';
import { AppText, Button, Card, InfoBox, Sheet, Skeleton } from '@/components/ui';
import { CHANNEL_ICON, PayMethodCard } from './PayMethodCard';

/**
 * Paiement d'une commande depuis l'étranger : le prix est calculé dans la monnaie du payeur
 * (taux figé), au choix par carte, mobile money ou virement.
 */
export function DiasporaPay({ order, visible, onClose }: { order: Order; visible: boolean; onClose: () => void }) {
  const { t } = useT();
  const q = useQuery({ queryKey: ['diaspora-options', order.id], queryFn: () => Diaspora.options(order.id), enabled: visible, staleTime: 0 });
  const [channel, setChannel] = useState<PayChannel | null>(null);
  const [busy, setBusy] = useState(false);
  const d = q.data;

  // le premier moyen disponible est présélectionné
  useEffect(() => {
    if (d && !channel) setChannel(d.options.find((o) => o.available)?.channel ?? null);
  }, [d, channel]);

  const selected = d?.options.find((o) => o.channel === channel);
  const needsKyc = Boolean(d?.kycRequired && d.identityStatus !== 'VERIFIED');
  const rate = selected && selected.fxRate !== 1 && selected.fxRate > 0 ? Math.round(1 / selected.fxRate) : null;

  const pay = async () => {
    if (!selected || !channel) return;
    setBusy(true);
    try {
      const r = await Orders.pay(order.id, channel);
      track('payment_start', { purpose: 'ORDER', channel });
      onClose();
      startPayment(r.payment);
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('diaspora.payTitle')}
      footer={
        <View style={{ padding: 16, paddingBottom: 24 }}>
          {needsKyc ? (
            <Button icon="shield-account-outline" label={t('diaspora.kycCta')} onPress={() => { onClose(); router.push('/verification'); }} />
          ) : (
            <Button icon="lock-outline" label={selected ? t('diaspora.payCta', { amount: formatMoney({ amount: selected.total, currency: selected.currency }) }) : t('diaspora.chooseMethod')} disabled={!selected} loading={busy} onPress={pay} />
          )}
        </View>
      }
    >
      <AppText variant="body" color={colors.inkSoft}>{t('diaspora.payBody')}</AppText>
      {q.isLoading ? <Skeleton height={220} r={radius.lg} /> : null}
      {q.isError ? <InfoBox tone="warning" icon="alert-circle-outline" text={errorMessage(q.error, t('common.unknownError'))} /> : null}
      {d ? (
        <>
          <Card animated={false} style={{ gap: 6, backgroundColor: colors.primarySoft }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <MaterialCommunityIcons name="shield-lock-outline" size={22} color={colors.primaryDark} />
              <AppText variant="smallStrong" color={colors.inkStrong}>{t('diaspora.beneficiary', { amount: formatMoney({ amount: d.base.amount, currency: d.base.currency }) })}</AppText>
            </View>
            <AppText variant="caption">{t('diaspora.protectedNote')} · {t('diaspora.quoteLocked', { n: d.quoteValidMinutes })}</AppText>
          </Card>

          {needsKyc ? <InfoBox tone="warning" icon="shield-account-outline" text={`${t('diaspora.kycTitle')}. ${t('diaspora.kycBody')}`} /> : null}

          {d.options.map((o, i) => (
            <PayMethodCard
              key={o.channel}
              icon={CHANNEL_ICON[o.channel]}
              title={t(`diaspora.channel.${o.channel}` as 'diaspora.channel.CARD')}
              subtitle={t(`diaspora.channelHint.${o.channel}` as 'diaspora.channelHint.CARD')}
              amount={o.available ? formatMoney({ amount: o.total, currency: o.currency }) : undefined}
              badge={o.available ? undefined : t('diaspora.soon')}
              disabled={!o.available}
              selected={channel === o.channel}
              delay={i * 70}
              onPress={() => setChannel(o.channel)}
            />
          ))}

          {selected ? (
            <Card animated={false} style={{ gap: 4 }}>
              {selected.fee > 0 ? <Line label={t('diaspora.fee')} value={formatMoney({ amount: selected.fee, currency: selected.currency })} /> : null}
              {rate ? <Line label={t('diaspora.rate')} value={`1 ${selected.currency} = ${rate.toLocaleString('fr-FR')} ${d.base.currency}`} /> : null}
              <Line label={t('diaspora.total')} value={formatMoney({ amount: selected.total, currency: selected.currency })} strong />
            </Card>
          ) : null}
        </>
      ) : null}
    </Sheet>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 }}>
      <AppText variant={strong ? 'title' : 'body'}>{label}</AppText>
      <AppText variant={strong ? 'price' : 'bodyStrong'}>{value}</AppText>
    </View>
  );
}
