import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, TextInput, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeIn, FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InfiniteData, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Messaging } from '@/api/endpoints';
import type { ChatMessage, Conversation } from '@/api/types';
import { errorMessage } from '@/api/client';
import { emitRealtime, useRealtime } from '@/realtime/socket';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { colors, fonts, radius, shadow } from '@/theme';
import { clockTime, formatMoney, parseAmount } from '@/utils/format';
import { AppText, Avatar, Button, Header, IconButton, InfoBox, Input, Pill, PressableScale, Sheet, VerifiedPhone } from '@/components/ui';
import { QuickReplies } from '@/components/QuickReplies';
import { pickerQuality, prepareImage } from '@/utils/dataSaver';
import { setActiveConversation } from '@/notifications/push';
import { useKeyboardVisible } from '@/hooks/useKeyboardVisible';
import { availabilityOf, isOpenOrder, saleLabelKey } from '@/utils/sale';

type Page = { items: ChatMessage[]; hasMore: boolean; nextCursor: string | null };

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, te } = useT();
  const insets = useSafeAreaInsets();
  const kbOpen = useKeyboardVisible();
  const qc = useQueryClient();
  const me = useAuth((s) => s.user);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [typing, setTyping] = useState(false);
  const [offerOpen, setOfferOpen] = useState(false);
  const [offerAmount, setOfferAmount] = useState('');
  const [offerNote, setOfferNote] = useState('');
  const lastTypingEmit = useRef(0);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // conversation : depuis la liste en cache si possible, sinon chargée seule (ouverture depuis un push)
  const cachedList = qc.getQueryData<{ items: Conversation[] }>(['conversations']);
  const convQ = useQuery({
    queryKey: ['conversation', id],
    queryFn: () => Messaging.get(id),
    initialData: () => cachedList?.items.find((c) => c.id === id),
    staleTime: 15_000,
  });
  const conv = convQ.data;

  // pas de bannière push pour la conversation affichée
  useFocusEffect(
    useCallback(() => {
      setActiveConversation(id);
      return () => setActiveConversation(null);
    }, [id]),
  );

  const messages = useInfiniteQuery({
    queryKey: ['messages', id],
    queryFn: ({ pageParam }) => Messaging.messages(id, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.hasMore ? last.nextCursor ?? undefined : undefined),
  });
  // liste inversée : du plus récent au plus ancien
  const items = (messages.data?.pages ?? []).flatMap((p) => [...p.items].reverse());

  useEffect(() => {
    void Messaging.read(id).then(() => qc.invalidateQueries({ queryKey: ['unread'] })).catch(() => undefined);
  }, [id, items.length, qc]);

  const append = useCallback(
    (msg: ChatMessage) => {
      qc.setQueryData<InfiniteData<Page>>(['messages', id], (data) => {
        if (!data) return data;
        if (data.pages.some((p) => p.items.some((m) => m.id === msg.id))) return data;
        const [first, ...rest] = data.pages;
        return { ...data, pages: [{ ...first, items: [...first.items, msg] }, ...rest] };
      });
    },
    [id, qc],
  );

  useRealtime(
    'message:new',
    useCallback((p: { conversationId: string; message: ChatMessage }) => {
      if (p.conversationId !== id) return;
      append(p.message);
      setTyping(false);
    }, [id, append]),
  );
  useRealtime(
    'message:updated',
    useCallback((m: ChatMessage) => {
      if (m.conversationId !== id) return;
      qc.setQueryData<InfiniteData<Page>>(['messages', id], (data) =>
        data ? { ...data, pages: data.pages.map((p) => ({ ...p, items: p.items.map((x) => (x.id === m.id ? { ...x, ...m } : x)) })) } : data,
      );
    }, [id, qc]),
  );
  useRealtime(
    'conversation:typing',
    useCallback((p: { conversationId: string }) => {
      if (p.conversationId !== id) return;
      setTyping(true);
      if (typingTimer.current) clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setTyping(false), 3000);
    }, [id]),
  );

  useRealtime(
    'conversation:read',
    useCallback((p: { conversationId: string }) => {
      if (p.conversationId === id) void qc.invalidateQueries({ queryKey: ['messages', id] });
    }, [id, qc]),
  );

  const onChange = (v: string) => {
    setText(v);
    if (Date.now() - lastTypingEmit.current > 2000) {
      lastTypingEmit.current = Date.now();
      emitRealtime('conversation:typing', { conversationId: id });
    }
  };

  const send = async (override?: string) => {
    const body = (override ?? text).trim();
    if (!body || sending) return;
    setSending(true);
    try {
      append(await Messaging.send(id, body));
      if (override === undefined) setText('');
      void qc.invalidateQueries({ queryKey: ['conversations'] });
    } catch (e) {
      toast.error(errorMessage(e, t('common.networkError')));
    } finally {
      setSending(false);
    }
  };

  const sendImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: pickerQuality(0.7) });
    if (res.canceled) return;
    const a = res.assets[0];
    try {
      setSending(true);
      const f = await prepareImage(a);
      append(await Messaging.image(id, { uri: f.uri, name: f.name, mimeType: f.mimeType, file: f.file }));
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setSending(false);
    }
  };

  const sendOffer = async () => {
    const amount = parseAmount(offerAmount);
    if (!amount) return;
    try {
      append(await Messaging.offer(id, amount, offerNote || undefined));
      setOfferOpen(false);
      setOfferAmount('');
      setOfferNote('');
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    }
  };

  const respond = async (m: ChatMessage, accept: boolean) => {
    try {
      const updated = await Messaging.respondOffer(m.id, accept);
      qc.setQueryData<InfiniteData<Page>>(['messages', id], (data) =>
        data ? { ...data, pages: data.pages.map((p) => ({ ...p, items: p.items.map((x) => (x.id === m.id ? { ...x, ...updated } : x)) })) } : data,
      );
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    }
  };

  const iAmBuyer = conv?.role === 'BUYER';
  const order = conv?.order ?? null;
  const availability = conv?.listing ? availabilityOf(conv.listing) : 'AVAILABLE';
  const saleKey = saleLabelKey(availability, conv?.listing?.type);
  // on ne négocie et on n'achète que ce qui est encore libre
  const canDeal = availability === 'AVAILABLE' && !isOpenOrder(order?.status);
  // suggestions : début de conversation, ou dernier message reçu sans réponse, et champ vide
  const lastMsg = items[0];
  const showQuick = !!conv && !kbOpen && !text && !sending && messages.isSuccess && (items.length < 4 || (!!lastMsg && lastMsg.senderId !== me?.id && lastMsg.type === 'TEXT'));

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior="padding">
      <Header
        back
        title={conv?.other.displayName ?? t('messages.title')}
        right={conv ? <Avatar name={conv.other.displayName} url={conv.other.avatarUrl} size={40} online={conv.other.isOnline} /> : null}
      />
      {conv?.other.phoneVerified ? (
        <View style={{ alignItems: 'center', marginBottom: 8 }}><VerifiedPhone explain /></View>
      ) : null}
      {conv?.listing ? (
        <PressableScale onPress={() => router.push(`/listing/${conv.listing!.id}`)} scaleTo={0.98} style={[{ marginHorizontal: 16, marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.white, borderRadius: radius.md, padding: 10 }, shadow.soft]}>
          {conv.listing.thumbUrl ? <Image source={{ uri: conv.listing.thumbUrl }} style={{ width: 46, height: 46, borderRadius: 10 }} /> : null}
          <View style={{ flex: 1 }}>
            <AppText variant="smallStrong" numberOfLines={1}>{conv.listing.title}</AppText>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {conv.listing.price ? <AppText variant="price" style={{ fontSize: 15 }}>{conv.listing.type === 'WANTED' ? t('listing.budget', { price: formatMoney(conv.listing.price) }) : formatMoney(conv.listing.price)}</AppText> : null}
              {saleKey ? <Pill label={t(saleKey)} color={availability === 'RESERVED' ? colors.warning : colors.dangerDark} bg={availability === 'RESERVED' ? colors.warningSoft : colors.dangerSoft} /> : null}
            </View>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={24} color={colors.ink} />
        </PressableScale>
      ) : null}

      {order ? (
        <PressableScale onPress={() => router.push(`/orders/${order.id}`)} scaleTo={0.98} accessibilityRole="button" style={{ marginHorizontal: 16, marginBottom: 6, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.successSoft, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 9 }}>
          <MaterialCommunityIcons name="shopping-outline" size={18} color={colors.successDark} />
          <AppText variant="smallStrong" color={colors.successDark} numberOfLines={1} style={{ flex: 1 }}>{t('sale.view')} · {te(`orderStatus.${order.status}`)}</AppText>
          <MaterialCommunityIcons name="chevron-right" size={20} color={colors.successDark} />
        </PressableScale>
      ) : null}

      <FlatList
        data={items}
        inverted
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12, gap: 8 }}
        onEndReached={() => messages.hasNextPage && !messages.isFetchingNextPage && messages.fetchNextPage()}
        onEndReachedThreshold={0.3}
        ListFooterComponent={
          messages.isFetchingNextPage ? <ActivityIndicator color={colors.primary} /> : !messages.hasNextPage ? <View style={{ marginBottom: 12 }}><InfoBox text={t('messages.safety')} icon="shield-alert-outline" /></View> : undefined
        }
        ListHeaderComponent={typing ? <Animated.View entering={FadeIn}><AppText variant="caption" color={colors.primaryDark}>{conv?.other.displayName} {t('messages.typing')}</AppText></Animated.View> : undefined}
        renderItem={({ item }) => (
          <Bubble
            m={item}
            mine={item.senderId === me?.id}
            canRespond={!iAmBuyer && item.senderId !== me?.id}
            canDeal={canDeal}
            onRespond={respond}
            onBuy={() => conv?.listing && router.push({ pathname: '/checkout/[id]', params: { id: conv.listing.id, offerMessageId: item.id, offerAmount: String(item.offer?.amount ?? '') } })}
          />
        )}
      />

      {showQuick ? (
        <View style={{ backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.border }}>
          <QuickReplies dense role={conv!.role} listing={conv!.listing} order={order} onPick={(r) => void send(r)} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingTop: 10, paddingBottom: (kbOpen ? 0 : insets.bottom) + 10, backgroundColor: colors.white, borderTopWidth: showQuick ? 0 : 1, borderTopColor: colors.border }}>
        <IconButton icon="image-outline" bg={colors.primarySoft} color={colors.primaryDark} size={44} onPress={sendImage} />
        {iAmBuyer && canDeal && conv?.listing?.price && conv.listing.type !== 'WANTED' ? <IconButton icon="cash-multiple" bg={colors.successSoft} color={colors.successDark} size={44} onPress={() => setOfferOpen(true)} accessibilityLabel={t('messages.offer')} /> : null}
        <View style={{ flex: 1, backgroundColor: colors.bg, borderRadius: 22, paddingHorizontal: 16, paddingVertical: Platform.OS === 'ios' ? 12 : 6, minHeight: 44, justifyContent: 'center' }}>
          <TextInput
            value={text}
            onChangeText={onChange}
            placeholder={t('messages.placeholder')}
            placeholderTextColor={colors.muted}
            multiline
            style={{ fontFamily: fonts.regular, fontSize: 16, color: colors.inkStrong, maxHeight: 120 }}
          />
        </View>
        <IconButton icon="send" bg={text.trim() ? colors.success : colors.segment} color={colors.white} size={44} onPress={() => send()} />
      </View>

      <Sheet visible={offerOpen} onClose={() => setOfferOpen(false)} title={t('messages.offerTitle')} footer={<Button label={t('messages.sendOffer')} onPress={sendOffer} disabled={!parseAmount(offerAmount)} />}>
        {conv?.listing?.price ? <AppText variant="small">{conv.listing.title} · {formatMoney(conv.listing.price)}</AppText> : null}
        <Input label={t('messages.offerAmount')} keyboardType="numeric" value={offerAmount} onChangeText={setOfferAmount} suffix={<AppText variant="bodyStrong" color={colors.primaryDark}>{conv?.listing?.price?.currency}</AppText>} />
        <Input label={t('messages.offerNote')} value={offerNote} onChangeText={setOfferNote} />
      </Sheet>
    </KeyboardAvoidingView>
  );
}

function Bubble({ m, mine, canRespond, canDeal, onRespond, onBuy }: { m: ChatMessage; mine: boolean; canRespond: boolean; canDeal: boolean; onRespond: (m: ChatMessage, a: boolean) => void; onBuy: () => void }) {
  const { t } = useT();
  const align = mine ? 'flex-end' : 'flex-start';
  if (m.type === 'OFFER' && m.offer) {
    const status = m.offer.status;
    const statusLabel = status === 'ACCEPTED' ? t('messages.offerAccepted') : status === 'DECLINED' ? t('messages.offerDeclined') : t('messages.offerPending');
    const tone = status === 'ACCEPTED' ? colors.successDark : status === 'DECLINED' ? colors.dangerDark : colors.warning;
    return (
      <Animated.View entering={FadeInUp.springify().damping(18)} style={[{ alignSelf: align, width: '78%', backgroundColor: colors.white, borderRadius: radius.lg, padding: 16, gap: 8, borderWidth: 2, borderColor: colors.primaryTint }, shadow.soft]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <MaterialCommunityIcons name="cash-multiple" size={22} color={colors.primary} />
          <AppText variant="smallStrong" color={colors.primaryDark}>{t('messages.offer')}</AppText>
          <View style={{ flex: 1 }} />
          <AppText variant="tiny" color={tone}>{statusLabel}</AppText>
        </View>
        <AppText variant="display" style={{ fontSize: 24 }}>{formatMoney({ amount: m.offer.amount ?? 0, currency: m.offer.currency ?? '' })}</AppText>
        {m.body ? <AppText variant="small">{m.body}</AppText> : null}
        {canRespond && status === 'PENDING' ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Button small variant="danger" label={t('messages.decline')} onPress={() => onRespond(m, false)} /></View>
            {canDeal ? <View style={{ flex: 1 }}><Button small label={t('messages.accept')} onPress={() => onRespond(m, true)} /></View> : null}
          </View>
        ) : null}
        {mine && status === 'ACCEPTED' && canDeal ? <Button small icon="cart-outline" label={t('messages.buyAtOffer')} onPress={onBuy} /> : null}
        <AppText variant="tiny" color={colors.muted} style={{ alignSelf: 'flex-end' }}>{clockTime(m.createdAt)}</AppText>
      </Animated.View>
    );
  }
  return (
    <Animated.View entering={FadeInUp.springify().damping(20)} style={{ alignSelf: align, maxWidth: '80%' }}>
      <View
        style={[
          {
            backgroundColor: mine ? colors.primary : colors.white,
            borderRadius: 20,
            borderBottomRightRadius: mine ? 6 : 20,
            borderBottomLeftRadius: mine ? 20 : 6,
            paddingHorizontal: m.type === 'IMAGE' ? 4 : 14,
            paddingVertical: m.type === 'IMAGE' ? 4 : 10,
          },
          mine ? null : shadow.soft,
        ]}
      >
        {m.type === 'IMAGE' && m.attachmentUrl ? (
          <Image source={{ uri: m.attachmentUrl }} style={{ width: 220, height: 220, borderRadius: 16 }} contentFit="cover" />
        ) : (
          <AppText variant="body" color={mine ? colors.white : colors.inkStrong}>{m.body}</AppText>
        )}
        <View style={{ flexDirection: 'row', alignSelf: 'flex-end', alignItems: 'center', gap: 3, marginTop: 2, paddingHorizontal: m.type === 'IMAGE' ? 8 : 0 }}>
          <AppText variant="tiny" color={mine ? 'rgba(255,255,255,0.8)' : colors.muted}>{clockTime(m.createdAt)}</AppText>
          {mine ? <MaterialCommunityIcons name={m.readAt ? 'check-all' : 'check'} size={14} color={m.readAt ? colors.white : 'rgba(255,255,255,0.7)'} /> : null}
        </View>
      </View>
    </Animated.View>
  );
}
