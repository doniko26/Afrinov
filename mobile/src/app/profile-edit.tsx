import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Auth, MeApi } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { colors } from '@/theme';
import { AppText, Button, Card, Header, Input, ListRow, Screen, Sheet, Toggle } from '@/components/ui';

export default function ProfileEdit() {
  const { t } = useT();
  const user = useAuth((s) => s.user)!;
  const [form, setForm] = useState({
    displayName: user.displayName,
    firstName: user.firstName ?? '',
    lastName: user.lastName ?? '',
    bio: user.bio ?? '',
    whatsappNumber: user.whatsappNumber ?? '',
    addressLine: user.addressLine ?? '',
    neighborhood: user.neighborhood ?? '',
    postalCode: user.postalCode ?? '',
    showPhone: user.showPhone,
  });
  const [saving, setSaving] = useState(false);
  const [phoneSheet, setPhoneSheet] = useState(false);
  const [phone, setPhone] = useState(user.phone ?? '');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const set = (k: keyof typeof form) => (v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    setSaving(true);
    try {
      const me = await MeApi.update({
        displayName: form.displayName.trim(),
        firstName: form.firstName.trim() || undefined,
        lastName: form.lastName.trim() || undefined,
        bio: form.bio.trim() || undefined,
        whatsappNumber: form.whatsappNumber.trim() || undefined,
        addressLine: form.addressLine.trim(),
        neighborhood: form.neighborhood.trim(),
        postalCode: form.postalCode.trim(),
        showPhone: form.showPhone,
      });
      useAuth.getState().setUser(me);
      toast.success(t('common.saved'));
      router.back();
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen keyboard header={<Header back title={t('profile.title')} />} footer={<Button label={t('common.save')} loading={saving} onPress={save} />}>
      <Input label={t('profile.displayName')} value={form.displayName} onChangeText={set('displayName')} maxLength={40} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Input label={t('profile.firstName')} value={form.firstName} onChangeText={set('firstName')} /></View>
        <View style={{ flex: 1 }}><Input label={t('profile.lastName')} value={form.lastName} onChangeText={set('lastName')} /></View>
      </View>
      <Input label={t('profile.bio')} multiline value={form.bio} onChangeText={set('bio')} maxLength={1000} />
      <Input label={t('profile.whatsapp')} keyboardType="phone-pad" value={form.whatsappNumber} onChangeText={set('whatsappNumber')} icon="whatsapp" />
      <Input label={t('profile.addressLine')} value={form.addressLine} onChangeText={set('addressLine')} maxLength={200} icon="map-marker-outline" />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 2 }}><Input label={t('profile.neighborhood')} value={form.neighborhood} onChangeText={set('neighborhood')} maxLength={120} /></View>
        <View style={{ flex: 1 }}><Input label={t('profile.postalCode')} value={form.postalCode} onChangeText={set('postalCode')} maxLength={20} autoCapitalize="characters" /></View>
      </View>
      <Card padded={false} style={{ paddingHorizontal: 16 }} animated={false}>
        <ListRow title={t('profile.showPhone')} chevron={false} right={<Toggle value={form.showPhone} onChange={set('showPhone')} />} />
        <ListRow
          icon={user.phoneVerified ? 'phone-check' : 'phone-alert-outline'}
          iconColor={user.phoneVerified ? colors.successDark : colors.warning}
          iconBg={user.phoneVerified ? colors.successSoft : colors.warningSoft}
          title={user.phoneVerified ? t('profile.phoneVerified') : t('profile.verifyPhone')}
          subtitle={user.phone ?? undefined}
          divider={false}
          onPress={() => setPhoneSheet(true)}
        />
      </Card>

      <Sheet visible={phoneSheet} onClose={() => setPhoneSheet(false)} title={t('profile.verifyPhone')}>
        <Input label={t('profile.phone')} keyboardType="phone-pad" value={phone} onChangeText={setPhone} editable={!codeSent} />
        {codeSent ? <Input label={t('auth.code')} keyboardType="number-pad" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} /> : null}
        {!codeSent ? (
          <Button label={t('auth.sendCode')} onPress={async () => {
            try {
              const res = await Auth.sendPhoneCode(phone);
              setPhone(res.phone);
              setCodeSent(true);
            } catch (e) { toast.error(errorMessage(e, t('common.unknownError'))); }
          }} />
        ) : (
          <Button label={t('auth.verify')} disabled={code.length !== 6} onPress={async () => {
            try {
              await Auth.verifyPhone(phone, code);
              useAuth.getState().setUser(await MeApi.get());
              setPhoneSheet(false);
              toast.success(t('profile.phoneVerified'));
            } catch (e) { toast.error(errorMessage(e, t('common.unknownError'))); }
          }} />
        )}
        <AppText variant="caption">{t('courier.phoneRequired')}</AppText>
      </Sheet>
    </Screen>
  );
}
