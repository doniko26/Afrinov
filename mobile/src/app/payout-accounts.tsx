import { useState } from 'react';
import { Alert, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Diaspora, PayoutAccounts, type PayoutAccountInput } from '@/api/endpoints';
import type { PayoutAccount, PayoutMethod } from '@/api/types';
import { errorMessage } from '@/api/client';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { colors, radius, shadow } from '@/theme';
import { AppText, Button, Chip, EmptyState, Header, Input, PressableScale, Screen, Sheet, Skeleton } from '@/components/ui';

const ALL_METHODS: PayoutMethod[] = ['ORANGE_MONEY', 'MTN_MOMO', 'WAVE', 'MOOV_MONEY', 'BANK', 'OTHER'];
const MOBILE: PayoutMethod[] = ['ORANGE_MONEY', 'MTN_MOMO', 'WAVE', 'MOOV_MONEY', 'OTHER'];
const ICON: Record<PayoutMethod, 'cellphone-wireless' | 'bank-outline' | 'wallet-outline'> = {
  ORANGE_MONEY: 'cellphone-wireless', MTN_MOMO: 'cellphone-wireless', WAVE: 'cellphone-wireless', MOOV_MONEY: 'cellphone-wireless', BANK: 'bank-outline', OTHER: 'wallet-outline',
};

const empty = (name: string): PayoutAccountInput => ({ method: 'ORANGE_MONEY', holderName: name, phone: '', bankName: '', iban: '', isDefault: false });

/** Comptes où le vendeur reçoit l'argent des ventes payées depuis l'étranger (Orange Money, Wave, MTN, banque…). */
export default function PayoutAccountsScreen() {
  const { t, te } = useT();
  const qc = useQueryClient();
  const user = useAuth((s) => s.user)!;
  const list = useQuery({ queryKey: ['payout-accounts'], queryFn: PayoutAccounts.list });
  const pack = useQuery({ queryKey: ['pack', user.countryCode], queryFn: () => Diaspora.pack(user.countryCode!), enabled: Boolean(user.countryCode) });
  const methods = pack.data?.payoutMethods.length ? ALL_METHODS.filter((m) => pack.data!.payoutMethods.includes(m)) : ALL_METHODS;

  const [open, setOpen] = useState<PayoutAccount | 'new' | null>(null);
  // fiche enregistrée : champs fermés tant que l'on n'a pas appuyé sur « Modifier »
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<PayoutAccountInput>(empty(user.displayName));
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof PayoutAccountInput>(k: K, v: PayoutAccountInput[K]) => setForm((f) => ({ ...f, [k]: v }));

  const show = (a: PayoutAccount | 'new') => {
    if (a === 'new') {
      setForm({ ...empty(user.displayName), method: methods[0] ?? 'ORANGE_MONEY', isDefault: !(list.data ?? []).length });
      setEditing(true);
    } else {
      setForm({ method: a.method, holderName: a.holderName, phone: a.phone ?? '', bankName: a.bankName ?? '', iban: '', isDefault: a.isDefault });
      setEditing(false);
    }
    setOpen(a);
  };

  const mobile = MOBILE.includes(form.method);
  const valid = form.holderName.trim().length >= 2 && (mobile ? Boolean(form.phone?.trim()) : Boolean(form.bankName?.trim()) && (open !== 'new' || Boolean(form.iban?.trim())));

  const save = async () => {
    if (!valid) return toast.error(t('payout.invalid'));
    setBusy(true);
    try {
      const body: PayoutAccountInput = {
        method: form.method,
        holderName: form.holderName.trim(),
        phone: mobile ? form.phone?.trim() : undefined,
        bankName: !mobile ? form.bankName?.trim() : undefined,
        iban: !mobile ? form.iban?.trim() || undefined : undefined,
        isDefault: form.isDefault,
      };
      if (open === 'new') await PayoutAccounts.create(body);
      else if (open) await PayoutAccounts.update(open.id, body);
      await qc.invalidateQueries({ queryKey: ['payout-accounts'] });
      toast.success(t('common.saved'));
      setOpen(null);
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setBusy(false);
    }
  };

  const remove = (a: PayoutAccount) =>
    Alert.alert(t('payout.delete'), t('payout.deleteConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('payout.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await PayoutAccounts.remove(a.id);
            await qc.invalidateQueries({ queryKey: ['payout-accounts'] });
            setOpen(null);
          } catch (e) {
            toast.error(errorMessage(e, t('common.unknownError')));
          }
        },
      },
    ]);

  const current = open && open !== 'new' ? open : null;

  return (
    <Screen header={<Header back title={t('payout.title')} />} footer={<Button icon="plus" label={t('payout.add')} onPress={() => show('new')} />} onRefresh={() => list.refetch()} refreshing={list.isRefetching}>
      <AppText variant="body" color={colors.inkSoft}>{t('payout.subtitle')}</AppText>
      {list.isLoading ? <Skeleton height={90} r={radius.lg} /> : null}
      {!list.isLoading && !(list.data ?? []).length ? <EmptyState kind="orders" title={t('payout.emptyTitle')} body={t('payout.emptyBody')} /> : null}
      {(list.data ?? []).map((a, i) => (
        <Animated.View key={a.id} entering={FadeInDown.delay(i * 70).springify().damping(18)}>
          <PressableScale onPress={() => show(a)} accessibilityRole="button" style={[{ flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.white, borderRadius: radius.lg, padding: 16 }, shadow.card]}>
            <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <MaterialCommunityIcons name={ICON[a.method]} size={28} color={colors.primaryDark} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="title">{te(`payout.method.${a.method}`)}</AppText>
              <AppText variant="small" color={colors.inkSoft}>{a.holderName}</AppText>
              <AppText variant="caption">{a.phone ?? [a.bankName, a.iban].filter(Boolean).join(' · ')}</AppText>
            </View>
            {a.isDefault ? (
              <View style={{ backgroundColor: colors.successSoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 }}>
                <AppText variant="tiny" color={colors.successDark}>{t('payout.default')}</AppText>
              </View>
            ) : null}
          </PressableScale>
        </Animated.View>
      ))}

      <Sheet
        visible={open !== null}
        onClose={() => setOpen(null)}
        title={open === 'new' ? t('payout.add') : te(`payout.method.${form.method}`)}
        footer={
          <View style={{ padding: 16, paddingBottom: 24, gap: 10 }}>
            {editing ? (
              <Button icon="content-save-outline" label={t('common.save')} loading={busy} disabled={!valid} onPress={save} />
            ) : (
              <Button icon="pencil-outline" label={t('payout.edit')} onPress={() => setEditing(true)} />
            )}
            {current && !editing ? <Button variant="danger" icon="trash-can-outline" label={t('payout.delete')} onPress={() => remove(current)} /> : null}
          </View>
        }
      >
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {methods.map((m) => (
            <Chip key={m} label={te(`payout.method.${m}`)} selected={form.method === m} icon={ICON[m]} onPress={editing ? () => set('method', m) : undefined} />
          ))}
        </View>
        <Input locked={!editing} label={t('payout.holder')} required value={form.holderName} onChangeText={(v) => set('holderName', v)} icon="account-outline" />
        {mobile ? (
          <Input locked={!editing} label={t('payout.phone')} required keyboardType="phone-pad" value={form.phone ?? ''} onChangeText={(v) => set('phone', v)} icon="phone-outline" />
        ) : (
          <>
            <Input locked={!editing} label={t('payout.bank')} required value={form.bankName ?? ''} onChangeText={(v) => set('bankName', v)} icon="bank-outline" />
            <Input locked={!editing} label={t('payout.iban')} required={open === 'new'} autoCapitalize="characters" value={form.iban ?? ''} onChangeText={(v) => set('iban', v)} placeholder={current?.iban ?? ''} hint={current ? t('payout.ibanKeep') : undefined} icon="numeric" />
          </>
        )}
        {editing && !form.isDefault && open !== 'new' ? <Chip label={t('payout.makeDefault')} icon="star-outline" onPress={() => set('isDefault', true)} /> : null}
      </Sheet>
    </Screen>
  );
}
