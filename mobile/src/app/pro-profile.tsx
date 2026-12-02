import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { useQuery } from '@tanstack/react-query';
import { Jobs } from '@/api/endpoints';
import type { City } from '@/api/types';
import { errorMessage } from '@/api/client';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { Button, Card, Header, InfoBox, Input, ListRow, Screen, Toggle } from '@/components/ui';
import { LocationPicker } from '@/components/listing/LocationPicker';

const split = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

export default function ProProfile() {
  const { t } = useT();
  const user = useAuth((s) => s.user);
  const q = useQuery({ queryKey: ['pro-profile'], queryFn: Jobs.myProfile, retry: false });
  const [headline, setHeadline] = useState('');
  const [summary, setSummary] = useState('');
  const [trades, setTrades] = useState('');
  const [skills, setSkills] = useState('');
  const [years, setYears] = useState('0');
  const [open, setOpen] = useState(true);
  const [isPublic, setIsPublic] = useState(true);
  const [city, setCity] = useState<{ id: string; name: string } | null>(null);
  const [picker, setPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const exists = Boolean(q.data);

  useEffect(() => {
    const p = q.data;
    if (!p) return;
    setHeadline(p.headline);
    setSummary(p.summary ?? '');
    setTrades(p.trades.join(', '));
    setSkills(p.skills.join(', '));
    setYears(String(p.experienceYears));
    setOpen(p.isOpenToWork);
    setIsPublic(p.isPublic);
    if (p.city) setCity({ id: p.city.id, name: p.city.name });
  }, [q.data]);

  const save = async () => {
    if (headline.trim().length < 3) return toast.error(t('publish.fillRequired'));
    setSaving(true);
    try {
      await Jobs.saveProfile({ headline: headline.trim(), summary: summary.trim() || undefined, trades: split(trades), skills: split(skills), experienceYears: Number(years) || 0, cityId: city?.id, isOpenToWork: open, isPublic });
      toast.success(t('common.saved'));
      void q.refetch();
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setSaving(false);
    }
  };

  const uploadCv = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
    if (res.canceled) return;
    const a = res.assets[0];
    try {
      await Jobs.uploadCv({ uri: a.uri, name: a.name, mimeType: a.mimeType ?? 'application/pdf', file: a.file });
      toast.success(t('proProfile.cvUploaded'));
      void q.refetch();
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    }
  };

  return (
    <Screen keyboard header={<Header back title={t('proProfile.title')} />} footer={<Button label={t('common.save')} loading={saving} onPress={save} />}>
      <InfoBox text={t('proProfile.intro')} icon="account-hard-hat-outline" />
      <Input label={t('proProfile.headline')} required placeholder={t('proProfile.headlinePlaceholder')} value={headline} onChangeText={setHeadline} />
      <Input label={t('proProfile.summary')} multiline value={summary} onChangeText={setSummary} />
      <Input label={t('proProfile.trades')} value={trades} onChangeText={setTrades} placeholder="electrician, plumber" />
      <Input label={t('proProfile.skills')} value={skills} onChangeText={setSkills} placeholder="AutoCAD, Solaire, Câblage" />
      <Input label={t('proProfile.experienceYears')} keyboardType="number-pad" value={years} onChangeText={setYears} />
      <Card padded={false} style={{ paddingHorizontal: 16 }} animated={false}>
        <ListRow icon="map-marker-outline" title={city?.name ?? t('proProfile.city')} onPress={() => setPicker(true)} />
        <ListRow title={t('proProfile.openToWork')} chevron={false} right={<Toggle value={open} onChange={setOpen} />} />
        <ListRow title={t('proProfile.public')} chevron={false} divider={false} right={<Toggle value={isPublic} onChange={setIsPublic} />} />
      </Card>
      <View style={{ gap: 8 }}>
        <Button variant="secondary" icon="file-upload-outline" label={q.data?.cvUrl ? t('proProfile.cvUploaded') : t('proProfile.uploadCv')} disabled={!exists} onPress={uploadCv} />
        {!exists ? <InfoBox tone="warning" text={t('proProfile.saveFirst')} /> : null}
      </View>
      {exists ? <Button variant="ghost" icon="eye-outline" label={t('talents.title')} onPress={() => router.push('/talents')} /> : null}
      <LocationPicker visible={picker} onClose={() => setPicker(false)} countryCode={user?.countryCode ?? null} onSelect={(_c, ci: City | null) => { if (ci) setCity({ id: ci.id, name: ci.name }); setPicker(false); }} />
    </Screen>
  );
}
