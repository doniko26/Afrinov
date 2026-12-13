import { useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Payments } from '@/api/endpoints';
import { useT } from '@/i18n';
import { track } from '@/analytics/track';
import { openCheckout } from '@/utils/payment';
import { formatMoney } from '@/utils/format';
import { colors, radius, shadow } from '@/theme';
import { AppText, Button, Header, InfoBox, Screen } from '@/components/ui';
import { TransferCard } from '@/components/diaspora/TransferCard';
import { errorMessage } from '@/api/client';
import { toast } from '@/store/toast';

const REFRESH_KEYS = ['orders', 'listing', 'my-listings', 'featured', 'entitlements', 'my-subscriptions', 'my-ads', 'referral', 'me-stats', 'billing-plans'];

/** Suivi d'un paiement en ligne : vérifie l'état toutes les 3 s, puis dirige l'utilisateur vers la suite. */
export default function PaymentScreen() {
  const { id, url } = useLocalSearchParams<{ id: string; url?: string }>();
  const { t } = useT();
  const qc = useQueryClient();
  const opened = useRef(false);
  const settled = useRef(false);
  const [declaring, setDeclaring] = useState(false);

  const q = useQuery({
    queryKey: ['payment', id],
    queryFn: () => Payments.status(id),
    refetchInterval: (query) => (query.state.data?.status === 'PENDING' || !query.state.data ? 3000 : false),
    retry: 3,
  });
  const p = q.data;

  // la page de paiement s'ouvre toute seule au premier affichage
  useEffect(() => {
    if (url && !opened.current) {
      opened.current = true;
      const timer = setTimeout(() => void openCheckout(url), 350);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [url]);

  // retour dans l'appli (après le navigateur ou l'appli Mobile Money) : on revérifie tout de suite
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void q.refetch();
    });
    return () => sub.remove();
  }, [q]);

  useEffect(() => {
    if (!p || settled.current || p.status === 'PENDING') return;
    settled.current = true;
    track(p.status === 'PAID' ? 'payment_success' : 'payment_failed', { purpose: p.purpose });
    if (p.status === 'PAID') for (const key of REFRESH_KEYS) void qc.invalidateQueries({ queryKey: [key] });
  }, [p, qc]);

  const next = () => {
    if (!p) return router.back();
    if (p.purpose === 'ORDER') router.replace(`/orders/${p.targetId}`);
    else if (p.purpose === 'AD') router.replace('/my-ads');
    else if (p.purpose === 'SUBSCRIPTION') router.replace('/plans');
    else router.replace('/my-listings');
  };

  const declare = async (proofRef?: string) => {
    setDeclaring(true);
    try {
      await Payments.declare(id, proofRef);
      await q.refetch();
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setDeclaring(false);
    }
  };

  const paid = p?.status === 'PAID';
  const failed = p && (p.status === 'FAILED' || p.status === 'CANCELLED');

  return (
    <Screen header={<Header title={t('pay.title')} back={!paid} />}>
      <Animated.View entering={FadeInDown.springify().damping(18)} style={[{ backgroundColor: colors.white, borderRadius: radius.xl, padding: 28, alignItems: 'center', gap: 14 }, shadow.card]}>
        {paid ? (
          <Animated.View entering={ZoomIn.springify()} style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: colors.successSoft, alignItems: 'center', justifyContent: 'center' }}>
            <MaterialCommunityIcons name="check-decagram" size={58} color={colors.successDark} />
          </Animated.View>
        ) : failed ? (
          <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: colors.dangerSoft, alignItems: 'center', justifyContent: 'center' }}>
            <MaterialCommunityIcons name="close-circle-outline" size={58} color={colors.dangerDark} />
          </View>
        ) : (
          <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
            <MaterialCommunityIcons name="timer-sand" size={54} color={colors.primary} />
          </View>
        )}
        <AppText variant="h2" center>{paid ? t('pay.paidTitle') : failed ? t('pay.failedTitle') : t('pay.waitingTitle')}</AppText>
        <AppText variant="body" center color={colors.inkSoft}>{paid ? t('pay.paidBody') : failed ? t('pay.failedBody') : t('pay.waitingBody')}</AppText>
        {p ? <AppText variant="price" color={colors.primaryDark}>{formatMoney({ amount: p.amount, currency: p.currency })}</AppText> : null}
      </Animated.View>

      {!paid && !failed && p?.transfer ? <TransferCard transfer={p.transfer} declaring={declaring} onDeclare={declare} /> : null}

      {!paid && !failed && !p?.transfer ? (
        <View style={{ gap: 12 }}>
          {p?.paymentUrl || url ? <Button icon="open-in-new" label={t('pay.openAgain')} onPress={() => void openCheckout((p?.paymentUrl ?? url)!)} /> : null}
          <Button variant="secondary" icon="refresh" label={t('pay.check')} loading={q.isFetching} onPress={() => void q.refetch()} />
          <InfoBox icon="shield-lock-outline" text={t('pay.secureNote')} />
        </View>
      ) : null}
      {paid ? <Button icon="arrow-right" label={t('pay.continue')} onPress={next} /> : null}
      {failed ? <Button variant="secondary" icon="arrow-left" label={t('pay.tryAgain')} onPress={() => router.back()} /> : null}
    </Screen>
  );
}
