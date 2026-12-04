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
import { Button, Card, EditBar, Header, InfoBox, Input, ListRow, Screen, Toggle } from '@/components/ui';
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
  // champs fermés par défaut ; ouverts d'office seulement s'il n'y a encore aucun profil à créer
  const [edit, setEdit] = useState(false);
  const editing = edit || (!exists && !q.isLoading);

  const fill = (p: NonNullable<typeof q.data>) => {
    setHeadline(p.headline);
    setSummary(p.summary ?? '');
    setTrades(p.trades.join(', '));
    setSkills(p.skills.join(', '));
    setYears(String(p.experienceYears));
    setOpen(p.isOpenToWork);
    setIsPublic(p.isPublic);
    setCity(p.city ? { id: p.city.id, name: p.city.name } : null);
  };

  useEffect(() => {
    if (q.data) fill(q.data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.data]);

  const cancel = () => {
    if (q.data) fill(q.data);
    setEdit(false);
  };

  const save = async () => {
    if (headline.trim().length < 3) return toast.error(t('publish.fillRequired'));
    setSaving(true);
    try {
      await Jobs.saveProfile({ headline: headline.trim(), summary: summary.trim() || undefined, trades: split(trades), skills: split(skills), experienceYears: Number(years) || 0, cityId: city?.id, isOpenToWork: open, isPublic });
      toast.success(t('common.saved'));
      await q.refetch();
      setEdit(false);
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
    <Screen keyboard header={<Header back title={t('proProfile.title')} />} footer={<EditBar editing={editing} saving={saving} onEdit={() => setEdit(true)} onCancel={cancel} onSave={save} />}>
      <InfoBox text={t('proProfile.intro')} icon="account-hard-hat-outline" />
      <Input locked={!editing} label={t('proProfile.headline')} required placeholder={t('proProfile.headlinePlaceholder')} value={headline} onChangeText={setHeadline} />
      <Input locked={!editing} label={t('proProfile.summary')} multiline value={summary} onChangeText={setSummary} />
      <Input locked={!editing} label={t('proProfile.trades')} value={trades} onChangeText={setTrades} placeholder="electrician, plumber" />
      <Input locked={!editing} label={t('proProfile.skills')} value={skills} onChangeText={setSkills} placeholder="AutoCAD, Solaire, Câblage" />
      <Input locked={!editing} label={t('proProfile.experienceYears')} keyboardType="number-pad" value={years} onChangeText={setYears} />
      <Card padded={false} style={{ paddingHorizontal: 16 }} animated={false}>
        <ListRow icon="map-marker-outline" title={city?.name ?? t('proProfile.city')} onPress={editing ? () => setPicker(true) : undefined} />
        <ListRow title={t('proProfile.openToWork')} chevron={false} right={<Toggle value={open} onChange={setOpen} disabled={!editing} />} />
        <ListRow title={t('proProfile.public')} chevron={false} divider={false} right={<Toggle value={isPublic} onChange={setIsPublic} disabled={!editing} />} />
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
