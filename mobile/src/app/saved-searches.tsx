import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { MeApi } from '@/api/endpoints';
import { useT } from '@/i18n';
import { formatDate } from '@/utils/format';
import { AppText, Card, EmptyState, Header, IconButton, Screen, Toggle } from '@/components/ui';

export default function SavedSearches() {
  const { t, lang } = useT();
  const q = useQuery({ queryKey: ['saved-searches'], queryFn: MeApi.savedSearches });
  return (
    <Screen header={<Header back title={t('savedSearches.title')} />} onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      {q.data && !q.data.length ? <EmptyState kind="notifications" title={t('savedSearches.emptyTitle')} body={t('savedSearches.emptyBody')} action={{ label: t('tabs.search'), onPress: () => router.navigate('/search') }} /> : null}
      {(q.data ?? []).map((s, i) => (
        <Card key={s.id} delay={i * 50}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <AppText variant="title" onPress={() => (s.query.wantedId ? router.push(`/matches/${String(s.query.wantedId)}`) : router.navigate({ pathname: '/search', params: { q: String(s.query.q ?? ''), category: String(s.query.category ?? '') } }))}>{s.name}</AppText>
              <AppText variant="caption">{s.query.wantedId ? `${t('matches.alert')} · ` : ''}{formatDate(lang, s.createdAt)}</AppText>
            </View>
            <Toggle value={s.notify} onChange={async (v) => { await MeApi.updateSavedSearch(s.id, v); void q.refetch(); }} />
            <IconButton icon="delete-outline" bg="transparent" onPress={async () => { await MeApi.deleteSavedSearch(s.id); void q.refetch(); }} />
          </View>
        </Card>
      ))}
    </Screen>
  );
}
