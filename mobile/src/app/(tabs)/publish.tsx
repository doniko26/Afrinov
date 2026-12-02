import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { MeApi } from '@/api/endpoints';
import { useRequireAuth } from '@/hooks/useRequireAuth';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { Card, EmptyState, Header, InfoBox, ListRow, Screen } from '@/components/ui';

export default function PublishTab() {
  const { t } = useT();
  const requireAuth = useRequireAuth();
  const authed = useAuth((s) => s.status === 'authed');
  const drafts = useQuery({ queryKey: ['my-listings', 'DRAFT'], queryFn: () => MeApi.listings('DRAFT'), enabled: authed });

  return (
    <Screen header={<Header title={t('tabs.publish')} />}>
      <EmptyState
        kind="publish"
        label="AFRINOV"
        title={t('publish.heroTitle')}
        body={t('publish.heroBody')}
        secondary={{ label: t('account.myListings'), onPress: () => requireAuth(() => router.push('/my-listings')) }}
        action={{ label: t('publish.start'), onPress: () => requireAuth(() => router.push('/publish/new')) }}
      />
      {drafts.data?.items.length ? (
        <Card style={{ paddingVertical: 4 }}>
          {drafts.data.items.slice(0, 5).map((d, i, arr) => (
            <ListRow key={d.id} icon="file-document-edit-outline" title={d.title} subtitle={t('publish.myDrafts')} divider={i < arr.length - 1} onPress={() => router.push({ pathname: '/publish/new', params: { id: d.id } })} />
          ))}
        </Card>
      ) : null}
      <View>
        <InfoBox text={t('home.tip1Body')} icon="shield-check-outline" />
      </View>
    </Screen>
  );
}
