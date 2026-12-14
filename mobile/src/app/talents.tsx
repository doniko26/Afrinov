import { useState } from 'react';
import { Linking, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Jobs, Messaging } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import { useRequireAuth } from '@/hooks/useRequireAuth';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { useAuth } from '@/store/auth';
import { colors, radius } from '@/theme';
import { AppText, Avatar, Button, Card, EmptyState, Header, Input, Pill, Screen, Skeleton, Stars } from '@/components/ui';

export default function Talents() {
  const { t } = useT();
  const requireAuth = useRequireAuth();
  const me = useAuth((x) => x.user);
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const res = useQuery({ queryKey: ['talents', search, me?.id], queryFn: () => Jobs.talents(search || undefined) });
  // le recruteur ne se voit pas lui-même parmi les candidats (le serveur l'exclut aussi)
  const talents = (res.data?.items ?? []).filter((p) => p.user.id !== me?.id);

  const contact = (userId: string) =>
    requireAuth(async () => {
      try {
        const r = await Messaging.start({ recipientId: userId, body: t('messages.firstMessage', { title: t('talents.title') }) });
        router.push(`/chat/${r.conversationId}`);
      } catch (e) {
        toast.error(errorMessage(e, t('common.unknownError')));
      }
    });

  return (
    <Screen header={<Header back title={t('talents.title')} />} onRefresh={() => res.refetch()} refreshing={res.isRefetching}>
      <Input icon="magnify" placeholder={t('talents.search')} value={q} onChangeText={setQ} onSubmitEditing={() => setSearch(q.trim())} returnKeyType="search" />
      {res.isLoading ? [0, 1, 2].map((i) => <Skeleton key={i} height={150} r={radius.lg} />) : null}
      {res.data && !talents.length ? <EmptyState kind="talents" title={t('talents.emptyTitle')} body={t('talents.emptyBody')} /> : null}
      {talents.map((p, i) => (
        <Card key={p.id} delay={i * 40}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Avatar name={p.user.displayName} url={p.user.avatarUrl} size={56} />
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="title">{p.user.displayName}</AppText>
              <AppText variant="smallStrong" color={colors.primaryDark}>{p.headline}</AppText>
              <Stars value={p.user.rating.average} count={p.user.rating.count} />
            </View>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
            {p.isOpenToWork ? <Pill label={t('talents.openToWork')} color={colors.successDark} bg={colors.successSoft} /> : null}
            <Pill label={t('talents.years', { n: p.experienceYears })} />
            {p.city ? <Pill label={p.city.name} icon="map-marker-outline" color={colors.inkStrong} bg={colors.segment} /> : null}
            {p.skills.slice(0, 4).map((s) => <Pill key={s} label={s} color={colors.ink} bg={colors.bg} />)}
          </View>
          {p.summary ? <AppText variant="small" numberOfLines={3} style={{ marginTop: 8 }}>{p.summary}</AppText> : null}
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            {p.cvUrl ? <View style={{ flex: 1 }}><Button small variant="secondary" icon="file-pdf-box" label={t('talents.viewCv')} onPress={() => Linking.openURL(p.cvUrl!)} /></View> : p.cvLocked ? <View style={{ flex: 1 }}><Button small variant="secondary" icon="lock-outline" label={t(me ? 'plans.unlockCv' : 'talents.signInForCv')} onPress={() => requireAuth(() => router.push({ pathname: '/plans', params: { kind: 'RECRUITER' } }))} /></View> : null}
            <View style={{ flex: 1 }}><Button small icon="message-text-outline" label={t('talents.contact')} onPress={() => contact(p.user.id)} /></View>
          </View>
        </Card>
      ))}
    </Screen>
  );
}
