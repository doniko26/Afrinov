import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Billing } from '@/api/endpoints';
import { PayModePicker, PromoField, type AppliedPromo, type PayMode } from '@/components/PayOptions';
import { track } from '@/analytics/track';
import { startPayment } from '@/utils/payment';
import { errorMessage } from '@/api/client';
import type { BillingConfig, SubscriptionPlan } from '@/api/types';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { usePrefs } from '@/store/prefs';
import { toast } from '@/store/toast';
import { formatDate, formatMoney } from '@/utils/format';
import type { IconName } from '@/utils/icons';
import { colors, radius, shadow } from '@/theme';
import { AppText, Button, Card, Chip, Header, InfoBox, Input, Pill, PressableScale, Screen, Segmented, Sheet, Skeleton } from '@/components/ui';

type Kind = 'PRO' | 'RECRUITER' | 'BOOST_PACK';

const PERKS: Record<Kind, { icon: IconName; key: string }[]> = {
  PRO: [
    { icon: 'storefront-outline', key: 'plans.perk.shop' },
    { icon: 'shield-check-outline', key: 'plans.perk.badge' },
    { icon: 'view-grid-plus-outline', key: 'plans.perk.listings' },
    { icon: 'chart-line', key: 'plans.perk.priority' },
  ],
  RECRUITER: [
    { icon: 'briefcase-plus-outline', key: 'plans.perk.jobs' },
    { icon: 'file-account-outline', key: 'plans.perk.cv' },
    { icon: 'message-text-outline', key: 'plans.perk.contact' },
    { icon: 'account-search-outline', key: 'plans.perk.talents' },
  ],
  BOOST_PACK: [
    { icon: 'rocket-launch-outline', key: 'plans.perk.packBoost' },
    { icon: 'chart-line', key: 'plans.perk.packVisible' },
    { icon: 'shield-check-outline', key: 'plans.perk.packNoExpiry' },
    { icon: 'storefront-outline', key: 'plans.perk.packAny' },
  ],
};
const GRADIENTS: Record<Kind, [string, string, string]> = {
  PRO: ['#6A70E8', '#8288F6', '#A9ADFB'],
  RECRUITER: ['#2F7D5B', '#4DAE82', '#7ADBC4'],
  BOOST_PACK: ['#E8704A', '#F59A5B', '#F8C27A'],
};
const HERO_ICON: Record<Kind, 'crown-outline' | 'account-tie-outline' | 'rocket-launch-outline'> = { PRO: 'crown-outline', RECRUITER: 'account-tie-outline', BOOST_PACK: 'rocket-launch-outline' };

export default function PlansScreen() {
  const { t, te, lang } = useT();
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ kind?: string }>();
  const user = useAuth((s) => s.user);
  const [kind, setKind] = useState<Kind>(params.kind === 'RECRUITER' ? 'RECRUITER' : params.kind === 'BOOST_PACK' ? 'BOOST_PACK' : 'PRO');
  const [picked, setPicked] = useState<SubscriptionPlan | null>(null);
  const config = useQuery({ queryKey: ['billing-config'], queryFn: Billing.config, staleTime: 60_000 });
  const plans = useQuery({ queryKey: ['billing-plans', lang], queryFn: Billing.plans });
  const ent = useQuery({ queryKey: ['entitlements'], queryFn: Billing.entitlements });
  const mine = useQuery({ queryKey: ['my-subscriptions'], queryFn: Billing.mine });

  const free = kind === 'PRO' ? config.data?.free.proAccounts : kind === 'RECRUITER' ? config.data?.free.recruiters : false;
  const active = kind === 'PRO' ? ent.data?.pro : kind === 'RECRUITER' ? ent.data?.recruiter : undefined;
  const packsOn = config.data ? !config.data.free.promotions : false;
  const trial = useMutation({
    mutationFn: Billing.trial,
    onSuccess: (r) => {
      track('trial_start');
      toast.success(t('plans.trialStarted', { n: r.days }));
      void ent.refetch();
      void mine.refetch();
      void qc.invalidateQueries({ queryKey: ['entitlements'] });
    },
    onError: (e) => toast.error(errorMessage(e, t('common.unknownError'))),
  });
  const list = (plans.data ?? []).filter((p) => p.kind === kind);
  const pendingIds = new Set((mine.data ?? []).filter((s) => s.status === 'PENDING_PAYMENT').map((s) => s.planName));
  const isPro = user?.accountType === 'PROFESSIONAL';
  const refresh = () => { void config.refetch(); void plans.refetch(); void ent.refetch(); void mine.refetch(); };

  return (
    <Screen header={<Header back title={t('plans.title')} />} onRefresh={refresh} refreshing={plans.isRefetching}>
      <Segmented value={kind} onChange={setKind} options={[{ value: 'PRO' as Kind, label: t('plans.kind.PRO') }, { value: 'RECRUITER' as Kind, label: t('plans.kind.RECRUITER') }, ...(packsOn ? [{ value: 'BOOST_PACK' as Kind, label: t('plans.kind.BOOST_PACK') }] : [])]} />

      <Animated.View key={kind} entering={FadeInDown.springify().damping(18)}>
        <LinearGradient colors={GRADIENTS[kind]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[{ borderRadius: radius.xl, padding: 20, gap: 8 }, shadow.card]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' }}>
              <MaterialCommunityIcons name={HERO_ICON[kind]} size={28} color={colors.white} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="h2" color={colors.white}>{t(`plans.hero.${kind}` as 'plans.hero.PRO')}</AppText>
              <AppText variant="small" color="rgba(255,255,255,0.9)">{t(`plans.heroBody.${kind}` as 'plans.heroBody.PRO')}</AppText>
            </View>
          </View>
          <View style={{ gap: 8, marginTop: 6 }}>
            {PERKS[kind].map((p) => (
              <View key={p.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <MaterialCommunityIcons name={p.icon} size={20} color={colors.white} />
                <AppText variant="smallStrong" color={colors.white} style={{ flex: 1 }}>{t(p.key as 'plans.perk.shop')}</AppText>
              </View>
            ))}
          </View>
        </LinearGradient>
      </Animated.View>

      {kind === 'PRO' && ent.data?.trial.available && isPro ? (
        <Animated.View entering={FadeInDown.delay(80).springify()}>
          <LinearGradient colors={['#17306B', '#2C4FA8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[{ borderRadius: radius.xl, padding: 18, gap: 10 }, shadow.card]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <MaterialCommunityIcons name="gift-open-outline" size={34} color={colors.white} />
              <View style={{ flex: 1 }}>
                <AppText variant="title" color={colors.white}>{t('plans.trialTitle', { n: ent.data.trial.days })}</AppText>
                <AppText variant="small" color="rgba(255,255,255,0.88)">{t('plans.trialBody')}</AppText>
              </View>
            </View>
            <Button small variant="secondary" icon="rocket-launch-outline" label={t('plans.trialCta')} loading={trial.isPending} onPress={() => trial.mutate()} />
          </LinearGradient>
        </Animated.View>
      ) : null}
      {kind === 'BOOST_PACK' ? <InfoBox tone="success" icon="rocket-launch-outline" text={t('plans.creditsBalance', { n: ent.data?.boostCredits ?? 0 })} /> : null}
      {free ? <InfoBox tone="success" icon="gift-outline" text={t('plans.freeBanner')} /> : null}
      {active?.active && !free ? <InfoBox tone="success" icon="check-decagram" text={t('plans.activeUntil', { date: formatDate(lang, active.endsAt) })} /> : null}
      {!isPro && kind !== 'BOOST_PACK' ? <InfoBox tone="warning" icon="account-tie-outline" text={t('plans.proOnly')} /> : null}

      {plans.isLoading ? [0, 1].map((i) => <Skeleton key={i} height={110} r={radius.lg} />) : null}
      {plans.data && !list.length ? <InfoBox text={t('plans.none')} /> : null}
      {list.map((p, i) => {
        const pending = pendingIds.has(p.name);
        return (
          <Card key={p.id} delay={i * 60}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <AppText variant="title" style={{ flex: 1 }}>{p.name}</AppText>
              {free ? <Pill label={t('plans.free')} color={colors.successDark} bg={colors.successSoft} icon="gift-outline" /> : <AppText variant="price" color={colors.primaryDark}>{formatMoney(p.displayPrice ?? p.price)}</AppText>}
            </View>
            {free ? <AppText variant="small" style={{ textDecorationLine: 'line-through' }}>{formatMoney(p.displayPrice ?? p.price)}</AppText> : null}
            <AppText variant="caption" style={{ marginTop: 2 }}>{p.kind === 'BOOST_PACK' ? t('plans.packCredits', { n: p.includedBoosts }) : t('plans.duration', { n: p.durationDays })}{p.maxActiveListings ? ` · ${t('plans.upTo', { n: p.maxActiveListings })}` : ''}{p.kind !== 'BOOST_PACK' && p.includedBoosts > 0 ? ` · ${t('plans.includesBoosts', { n: p.includedBoosts })}` : ''}</AppText>
            {p.description ? <AppText variant="small" style={{ marginTop: 6 }}>{p.description}</AppText> : null}
            <View style={{ marginTop: 12 }}>
              {pending ? (
                <Pill label={t('plans.pending')} color="#A9740C" bg={colors.warningSoft} icon="clock-outline" />
              ) : (
                <Button small variant={i === 0 ? 'primary' : 'secondary'} icon={free ? 'gift-outline' : 'crown-outline'} label={free ? t('plans.activateFree') : t('plans.choose')} disabled={!isPro && kind !== 'BOOST_PACK'} onPress={() => setPicked(p)} />
              )}
            </View>
          </Card>
        );
      })}

      {(mine.data ?? []).length ? (
        <Card delay={120}>
          <AppText variant="title" style={{ marginBottom: 6 }}>{t('plans.history')}</AppText>
          {(mine.data ?? []).slice(0, 8).map((s, i, arr) => (
            <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: i < arr.length - 1 ? 1 : 0, borderBottomColor: colors.border }}>
              <View style={{ flex: 1 }}>
                <AppText variant="smallStrong">{s.planName}</AppText>
                <AppText variant="caption">{s.endsAt ? t('plans.until', { date: formatDate(lang, s.endsAt) }) : formatDate(lang, s.createdAt)}</AppText>
              </View>
              <Pill label={te(`plans.status.${s.status}`)} color={s.status === 'ACTIVE' ? colors.successDark : s.status === 'PENDING_PAYMENT' ? '#A9740C' : colors.inkSoft} bg={s.status === 'ACTIVE' ? colors.successSoft : s.status === 'PENDING_PAYMENT' ? colors.warningSoft : colors.segment} />
            </View>
          ))}
        </Card>
      ) : null}

      <SubscribeSheet
        plan={picked}
        free={Boolean(free)}
        config={config.data}
        onClose={() => setPicked(null)}
        onDone={() => { setPicked(null); void qc.invalidateQueries({ queryKey: ['entitlements'] }); void qc.invalidateQueries({ queryKey: ['my-subscriptions'] }); void qc.invalidateQueries({ queryKey: ['talents'] }); }}
      />
    </Screen>
  );
}

function SubscribeSheet({ plan, free, config, onClose, onDone }: { plan: SubscriptionPlan | null; free: boolean; config?: BillingConfig; onClose: () => void; onDone: () => void }) {
  const { t } = useT();
  const instructions = config?.paymentInstructions ?? {};
  const operators = Object.entries(instructions).filter(([, v]) => v.number?.trim());
  const [op, setOp] = useState<string | null>(null);
  const [ref, setRef] = useState('');
  const [mode, setMode] = useState<PayMode>('online');
  const [promo, setPromo] = useState<AppliedPromo | null>(null);
  useEffect(() => { if (plan) { setRef(''); setPromo(null); setMode('online'); setOp(operators[0]?.[0] ?? null); } }, [plan?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = operators.find(([n]) => n === op)?.[1];
  const onlineAvailable = Boolean(config?.onlinePayment);
  const online = onlineAvailable && mode === 'online';
  const finalAmount = plan ? (promo ? promo.quote.finalAmount : plan.price.amount) : 0;
  const needsPayment = !free && finalAmount > 0;
  const m = useMutation({
    mutationFn: () =>
      Billing.subscribe(plan!.id, 'MOBILE_MONEY', needsPayment && !online ? ref.trim() : undefined, {
        online: needsPayment && online ? true : undefined,
        promoCode: !free ? promo?.code : undefined,
      }),
    onSuccess: (r) => {
      if (r.payment) {
        track('payment_start', { purpose: 'SUBSCRIPTION' });
        onDone();
        startPayment(r.payment);
        return;
      }
      toast.success(r.free || r.status === 'ACTIVE' ? t('plans.activated') : t('plans.sent'));
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e, t('common.unknownError'))),
  });
  const shown = plan ? (promo ? { amount: finalAmount, currency: plan.price.currency } : plan.displayPrice ?? plan.price) : null;
  return (
    <Sheet
      visible={Boolean(plan)}
      onClose={onClose}
      title={plan?.name}
      footer={
        <Button
          label={free ? t('plans.activateFree') : !needsPayment ? t('plans.activateFree') : online ? `${t('pay.payNow')} · ${formatMoney(shown)}` : t('plans.iPaid')}
          icon={free || !needsPayment ? 'gift-outline' : online ? 'flash' : 'check'}
          disabled={needsPayment && !online && ref.trim().length < 4}
          loading={m.isPending}
          onPress={() => m.mutate()}
        />
      }
    >
      {plan ? (
        <>
          {free ? (
            <InfoBox tone="success" icon="gift-outline" text={t('plans.freeNow')} />
          ) : (
            <>
              <View style={{ alignItems: 'center', paddingVertical: 14, borderRadius: radius.lg, backgroundColor: colors.primarySoft }}>
                <AppText variant="caption">{t('plans.toPay')}</AppText>
                <AppText variant="display" color={colors.primaryDark}>{formatMoney(shown)}</AppText>
              </View>
              <PromoField amount={plan.price.amount} currency={plan.price.currency} applied={promo} onChange={setPromo} />
              {needsPayment ? (
                <>
                  <PayModePicker mode={mode} onMode={setMode} onlineAvailable={onlineAvailable} />
                  {online ? (
                    <InfoBox icon="shield-lock-outline" text={t('pay.onlineNote')} />
                  ) : (
                    <>
                      {operators.length ? (
                        <>
                          <AppText variant="smallStrong">{t('plans.sendTo')}</AppText>
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                            {operators.map(([n]) => <Chip key={n} label={n} selected={op === n} onPress={() => setOp(n)} />)}
                          </View>
                          {chosen ? (
                            <View style={[{ backgroundColor: colors.white, borderRadius: radius.lg, padding: 16, gap: 2 }, shadow.soft]}>
                              <AppText variant="caption">{op}</AppText>
                              <AppText variant="h1" selectable color={colors.inkStrong}>{chosen.number}</AppText>
                              {chosen.holder ? <AppText variant="small">{chosen.holder}</AppText> : null}
                            </View>
                          ) : null}
                        </>
                      ) : (
                        <InfoBox tone="warning" text={t('plans.noOperator')} />
                      )}
                      <Input label={t('plans.reference')} placeholder={t('plans.referenceHint')} value={ref} onChangeText={setRef} autoCapitalize="characters" />
                      <InfoBox text={t('plans.validationNote')} icon="timer-sand" />
                    </>
                  )}
                </>
              ) : null}
            </>
          )}
        </>
      ) : null}
    </Sheet>
  );
}
