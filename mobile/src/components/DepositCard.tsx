import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useQueryClient } from '@tanstack/react-query';
import { Orders } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import type { Order } from '@/api/types';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { colors, radius } from '@/theme';
import { formatDate, formatMoney, parseAmount } from '@/utils/format';
import { refreshSales } from '@/utils/sale';
import { AppText, Button, Card, Input, Sheet } from '@/components/ui';

const STEPS = ['held', 'check', 'back'] as const;
const STEP_OF = { HELD: 0, CLAIMED: 1, DISPUTED: 1, TO_SETTLE: 2, SETTLED: 3 } as const;

/** Caution d'une location : où elle est, jusqu'à quand, et ce que chacun peut faire. */
export function DepositCard({ order }: { order: Order }) {
  const { t, lang } = useT();
  const qc = useQueryClient();
  const [sheet, setSheet] = useState<'claim' | 'contest' | null>(null);
  const [amount, setAmount] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const d = order.deposit;

  // part de la location déjà écoulée (jauge animée)
  const start = order.dates.completedAt ? new Date(order.dates.completedAt).getTime() : 0;
  const end = d?.rentalEndsAt ? new Date(d.rentalEndsAt).getTime() : 0;
  const ratio = start && end > start ? Math.min(1, Math.max(0, (Date.now() - start) / (end - start))) : 0;
  const width = useSharedValue(0);
  useEffect(() => {
    width.value = withTiming(ratio, { duration: 900 });
  }, [ratio, width]);
  const bar = useAnimatedStyle(() => ({ width: `${width.value * 100}%` }));

  const live = !['PENDING', 'CANCELLED', 'REJECTED'].includes(order.status);
  if (!d || !live || order.role === 'STAFF') return null;

  const owner = order.role === 'SELLER';
  const step = d.status ? STEP_OF[d.status] : -1;
  const money = (v: number) => formatMoney({ amount: v, currency: order.currency });
  const settled = d.status === 'TO_SETTLE' || d.status === 'SETTLED';
  const kept = d.status === 'CLAIMED' || d.status === 'DISPUTED';

  const run = async (fn: () => Promise<unknown>, done: string) => {
    if (busy) return; // double appui
    setBusy(true);
    try {
      await fn();
      setSheet(null);
      setText('');
      setAmount('');
      toast.success(done);
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      refreshSales(qc);
      setBusy(false);
    }
  };
  const ask = (title: string, body: string, onYes: () => void) =>
    Alert.alert(title, body, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.confirm'), onPress: onYes },
    ]);

  const hint = !d.status
    ? t('deposit.before')
    : d.status === 'HELD'
      ? d.dueAt
        ? t(owner ? 'deposit.heldOwner' : 'deposit.heldTenant', { date: formatDate(lang, d.dueAt) })
        : t(owner ? 'deposit.openOwner' : 'deposit.openTenant')
      : d.status === 'CLAIMED'
        ? t(owner ? 'deposit.claimedOwner' : 'deposit.claimedTenant', { amount: money(d.retained) })
        : d.status === 'DISPUTED'
          ? t('deposit.disputed')
          : d.status === 'TO_SETTLE'
            ? t('deposit.toSettle')
            : t('deposit.settled', { date: formatDate(lang, d.settledAt) });

  const amountValue = parseAmount(amount);
  const amountOk = amountValue !== undefined && amountValue > 0 && amountValue <= d.amount;

  return (
    <Card delay={70} style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          <MaterialCommunityIcons name={d.status === 'SETTLED' ? 'cash-check' : 'safe-square-outline'} size={22} color={colors.primaryDark} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="title">{t('deposit.title')}</AppText>
          <AppText variant="caption">{t('deposit.by')}</AppText>
        </View>
        <AppText variant="title" color={colors.primaryDark}>{money(d.amount)}</AppText>
      </View>

      {d.status ? (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {STEPS.map((s, i) => (
            <View key={s} style={{ flex: 1, gap: 4 }}>
              <Animated.View entering={FadeInDown.delay(120 + i * 90)} style={{ height: 5, borderRadius: 3, backgroundColor: i < step ? colors.success : i === step ? (kept ? colors.warning : colors.primaryDark) : colors.segment }} />
              <AppText variant="tiny" center color={i <= step ? colors.inkStrong : colors.muted} numberOfLines={1}>{t(`deposit.step.${s}`)}</AppText>
            </View>
          ))}
        </View>
      ) : null}

      {d.status === 'HELD' && d.rentalEndsAt ? (
        <View style={{ gap: 4 }}>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.segment, overflow: 'hidden' }}>
            <Animated.View style={[{ height: 6, borderRadius: 3, backgroundColor: colors.primaryDark }, bar]} />
          </View>
          <AppText variant="caption">{t('deposit.endsOn', { date: formatDate(lang, d.rentalEndsAt) })}</AppText>
        </View>
      ) : null}

      <AppText variant="small" color={colors.ink}>{hint}</AppText>

      {settled ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {([['deposit.toTenant', d.amount - d.retained, colors.successSoft], ['deposit.toOwner', d.retained, colors.segment]] as const).map(([label, value, bg]) => (
            <View key={label} style={{ flex: 1, backgroundColor: bg, borderRadius: radius.md, padding: 10, alignItems: 'center' }}>
              <AppText variant="bodyStrong">{money(value)}</AppText>
              <AppText variant="tiny" color={colors.inkSoft}>{t(label)}</AppText>
            </View>
          ))}
        </View>
      ) : null}

      {d.claimReason ? <AppText variant="small">🏠 {d.claimReason}</AppText> : null}
      {d.tenantNote ? <AppText variant="small">🔑 {d.tenantNote}</AppText> : null}
      {d.decisionNote ? <AppText variant="small">⚖️ {d.decisionNote}</AppText> : null}

      {owner && (d.status === 'HELD' || kept) ? (
        <Button small icon="cash-refund" label={t('deposit.releaseAll')} loading={busy} onPress={() => ask(t('deposit.releaseAll'), t('deposit.releaseBody', { amount: money(d.amount) }), () => void run(() => Orders.depositRelease(order.id), t('deposit.toastReleased')))} />
      ) : null}
      {owner && d.status === 'HELD' ? <Button small variant="ghost" label={t('deposit.claim')} onPress={() => setSheet('claim')} /> : null}
      {!owner && d.status === 'CLAIMED' ? (
        <>
          <Button small icon="check" label={t('deposit.accept')} loading={busy} onPress={() => ask(t('deposit.accept'), t('deposit.acceptBody', { amount: money(d.retained), back: money(d.amount - d.retained) }), () => void run(() => Orders.depositAccept(order.id), t('deposit.toastAccepted')))} />
          <Button small variant="ghost" label={t('deposit.contest')} onPress={() => setSheet('contest')} />
        </>
      ) : null}
      {!owner && d.status === 'HELD' && !d.dueAt ? (
        <Button small variant="secondary" icon="key-arrow-right" label={t('deposit.returned')} loading={busy} onPress={() => ask(t('deposit.returned'), t('deposit.returnedBody'), () => void run(() => Orders.depositReturned(order.id), t('deposit.toastReturned')))} />
      ) : null}

      <Sheet
        visible={sheet === 'claim'}
        onClose={() => setSheet(null)}
        title={t('deposit.claim')}
        footer={<View style={{ padding: 16, paddingBottom: 24 }}><Button label={t('common.send')} disabled={!amountOk || text.trim().length < 3} loading={busy} onPress={() => void run(() => Orders.depositClaim(order.id, amountValue!, text.trim()), t('deposit.toastClaimed'))} /></View>}
      >
        <Input label={t('deposit.amount', { cur: order.currency })} keyboardType="numeric" value={amount} onChangeText={setAmount} hint={t('deposit.max', { amount: money(d.amount) })} error={amount && !amountOk ? t('deposit.max', { amount: money(d.amount) }) : undefined} />
        <Input label={t('orders.reason')} multiline value={text} onChangeText={setText} />
        <AppText variant="caption">{t('deposit.claimHint')}</AppText>
      </Sheet>

      <Sheet
        visible={sheet === 'contest'}
        onClose={() => setSheet(null)}
        title={t('deposit.contest')}
        footer={<View style={{ padding: 16, paddingBottom: 24 }}><Button variant="danger" label={t('common.send')} disabled={text.trim().length < 3} loading={busy} onPress={() => void run(() => Orders.depositContest(order.id, text.trim()), t('deposit.toastContested'))} /></View>}
      >
        <AppText variant="small" color={colors.inkSoft}>{t('deposit.contestHint')}</AppText>
        <Input label={t('orders.reason')} multiline value={text} onChangeText={setText} />
      </Sheet>
    </Card>
  );
}
