import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pros } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { colors, radius } from '@/theme';
import { formatMoney, parseAmount, timeAgo } from '@/utils/format';
import { tradeIcon, URGENCY_TONE } from '@/utils/pros';
import { AppText, Avatar, Button, Card, Chip, EmptyState, Header, InfoBox, Input, Pill, Screen, Skeleton, Stars, VerifiedPhone } from '@/components/ui';
import { TargetStatusPill } from '@/components/pros/ProBits';

type Action = 'ACCEPT' | 'QUOTE' | 'DECLINE';
const ACTIONS: { value: Action; icon: 'check-circle-outline' | 'file-document-outline' | 'close-circle-outline' }[] = [
  { value: 'ACCEPT', icon: 'check-circle-outline' },
  { value: 'QUOTE', icon: 'file-document-outline' },
  { value: 'DECLINE', icon: 'close-circle-outline' },
];

/** Détail d'une demande reçue + réponse : disponible, devis ou indisponible. */
export default function ProInboxItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, tl, lang } = useT();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['pro-inbox-item', id], queryFn: () => Pros.inboxItem(id), enabled: Boolean(id) });
  const it = q.data;
  const [action, setAction] = useState<Action>('ACCEPT');
  const [message, setMessage] = useState('');
  const [amount, setAmount] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (q.isLoading) return <Screen header={<Header back title={t('pros.inbox.title')} />}><Skeleton height={180} r={radius.lg} /><Skeleton height={200} r={radius.lg} /></Screen>;
  if (!it) return <Screen header={<Header back title={t('pros.inbox.title')} />}><EmptyState kind="talents" title={t('pros.detail.unavailable')} action={{ label: t('pros.inbox.title'), onPress: () => router.replace('/pros/inbox') }} /></Screen>;

  const r = it.request;
  const urgent = URGENCY_TONE[r.urgency];
  const canRespond = r.status === 'OPEN' && ['SENT', 'VIEWED', 'ACCEPTED', 'QUOTED'].includes(it.status);
  const quick = tl('pros.inbox.quickReplies');

  const send = async () => {
    setError(null);
    if (action !== 'DECLINE' && message.trim().length < 5) return setError(t('pros.inbox.needMessage'));
    const amt = parseAmount(amount);
    if (action === 'QUOTE' && !amt) return setError(t('pros.inbox.needAmount'));
    setSending(true);
    try {
      const res = await Pros.respond(it.id, { action, message: message.trim() || undefined, quoteAmount: action === 'QUOTE' ? amt : undefined, quoteCurrency: action === 'QUOTE' ? (r.currencyCode ?? undefined) : undefined });
      void qc.invalidateQueries({ queryKey: ['pro-inbox'] });
      void qc.invalidateQueries({ queryKey: ['pro-inbox-item', id] });
      void qc.invalidateQueries({ queryKey: ['pro-me'] });
      toast.success(action === 'DECLINE' ? t('pros.inbox.declinedOk') : t('pros.inbox.sentOk'));
      if (res.conversationId) router.replace(`/chat/${res.conversationId}`);
      else router.back();
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen keyboard header={<Header back title={r.reference} />} footer={canRespond ? <Button icon="send-outline" label={t('pros.inbox.send')} variant={action === 'DECLINE' ? 'secondary' : 'primary'} loading={sending} onPress={send} /> : undefined}>
      <Card>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Avatar name={r.client.displayName} url={r.client.avatarUrl} size={52} />
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="bodyStrong">{r.client.displayName}</AppText>
            {r.client.rating.count ? <Stars value={r.client.rating.average} count={r.client.rating.count} size={13} /> : null}
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              {r.client.identityVerified ? <MaterialCommunityIcons name="check-decagram" size={16} color={colors.success} /> : null}
              <AppText variant="caption">{timeAgo(lang, it.createdAt)}</AppText>
            </View>
            {r.client.phoneVerified ? <View style={{ marginTop: 4 }}><VerifiedPhone explain /></View> : null}
            <View style={{ marginTop: 4 }}><TargetStatusPill status={it.status} /></View>
          </View>
        </View>
        <AppText variant="h1" style={{ fontSize: 20, marginTop: 14 }}>{r.title}</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          <Pill label={r.trade.name} icon={tradeIcon(r.trade.icon)} />
          {r.city ? <Pill label={[r.neighborhood, r.city.name].filter(Boolean).join(', ')} icon="map-marker-outline" color={colors.inkStrong} bg={colors.blob} /> : null}
          <Pill label={t(`pros.request.urgencies.${r.urgency}`)} icon={urgent.icon} color={urgent.fg} bg={urgent.bg} />
          {r.budgetMax ? <Pill label={t('pros.inbox.budget', { amount: formatMoney({ amount: r.budgetMax, currency: r.currencyCode ?? '' }) })} icon="cash" color={colors.inkStrong} bg={colors.blob} /> : null}
        </View>
        <AppText variant="body" style={{ marginTop: 12 }}>{r.description}</AppText>
        {r.photoUrls.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginTop: 12 }}>
            {r.photoUrls.map((u) => <Image key={u} source={{ uri: u }} style={{ width: 96, height: 96, borderRadius: radius.md }} contentFit="cover" />)}
          </ScrollView>
        ) : null}
      </Card>

      {it.status === 'HIRED' ? <InfoBox tone="success" icon="handshake-outline" text={t('pros.inbox.hiredBanner')} /> : null}
      {it.status === 'NOT_RETAINED' ? <InfoBox tone="info" icon="information-outline" text={t('pros.inbox.notRetained')} /> : null}
      {!canRespond && !['HIRED', 'NOT_RETAINED'].includes(it.status) ? <InfoBox tone="info" icon="check-circle-outline" text={t('pros.inbox.closedBanner')} /> : null}

      {it.responseMessage || it.quote ? (
        <Card>
          <AppText variant="title">{t('pros.inbox.yourAnswer')}</AppText>
          {it.responseMessage ? <AppText variant="body" style={{ marginTop: 8 }}>{it.responseMessage}</AppText> : null}
          {it.quote ? <AppText variant="bodyStrong" color={colors.successDark} style={{ marginTop: 8 }}>{t('pros.mine.quote', { amount: formatMoney({ amount: it.quote.amount, currency: it.quote.currency }) })}</AppText> : null}
          {it.conversationId ? <View style={{ marginTop: 12 }}><Button small variant="secondary" icon="chat-outline" label={t('pros.inbox.openChat')} onPress={() => router.push(`/chat/${it.conversationId}`)} /></View> : null}
        </Card>
      ) : null}

      {canRespond ? (
        <Animated.View entering={FadeInDown.springify()} style={{ gap: 14 }}>
          <AppText variant="h1" style={{ fontSize: 20 }}>{t('pros.inbox.respond')}</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {ACTIONS.map((a) => {
              const on = action === a.value;
              const label = a.value === 'ACCEPT' ? t('pros.inbox.accept') : a.value === 'QUOTE' ? t('pros.inbox.quote') : t('pros.inbox.decline');
              return (
                <Chip key={a.value} label={label} icon={a.icon} selected={on} onPress={() => { setAction(a.value); setError(null); }} />
              );
            })}
          </View>

          {action !== 'DECLINE' ? (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {quick.map((qr) => <Chip key={qr} label={qr} onPress={() => setMessage(qr)} />)}
              </ScrollView>
              <Input label={t('pros.inbox.message')} placeholder={t('pros.inbox.messagePh')} value={message} onChangeText={setMessage} multiline maxLength={1000} />
            </>
          ) : <Input label={t('pros.inbox.message')} value={message} onChangeText={setMessage} multiline maxLength={500} hint={t('common.optional')} />}

          {action === 'QUOTE' ? <Input label={t('pros.inbox.amount')} value={amount} onChangeText={setAmount} keyboardType="numeric" suffix={<AppText variant="smallStrong" color={colors.muted}>{r.currencyCode ?? ''}</AppText>} /> : null}
          {error ? <AppText variant="small" color={colors.danger}>{error}</AppText> : null}
        </Animated.View>
      ) : null}
    </Screen>
  );
}
