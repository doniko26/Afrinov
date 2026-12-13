import { useState } from 'react';
import { Share, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import type { TransferInfo } from '@/api/types';
import { useT } from '@/i18n';
import { formatDate, formatMoney } from '@/utils/format';
import { colors, radius } from '@/theme';
import { AppText, Button, Card, InfoBox, Input, PressableScale } from '@/components/ui';

/** Coordonnées bancaires pour un virement (SEPA / ACH), avec la référence à indiquer. */
export function TransferCard({ transfer, onDeclare, declaring }: { transfer: TransferInfo; onDeclare: (proofRef?: string) => void; declaring?: boolean }) {
  const { t, lang } = useT();
  const [proof, setProof] = useState('');
  const b = transfer.bank;
  const rows: { label: string; value: string | undefined; strong?: boolean }[] = [
    { label: t('diaspora.transferAmount'), value: formatMoney({ amount: transfer.amount, currency: transfer.currency }), strong: true },
    { label: t('diaspora.transferReference'), value: transfer.reference, strong: true },
    { label: t('diaspora.transferHolder'), value: b.accountName },
    { label: t('diaspora.transferBank'), value: b.bankName },
    { label: t('diaspora.transferIban'), value: b.iban ?? b.accountNumber },
    { label: t('diaspora.transferBic'), value: b.bic },
    { label: t('diaspora.transferRouting'), value: b.routing },
  ];
  return (
    <Animated.View entering={FadeInDown.springify().damping(18)} style={{ gap: 12 }}>
      <Card animated={false} style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 }}>
          <MaterialCommunityIcons name="bank-outline" size={26} color={colors.primaryDark} />
          <AppText variant="title">{t('diaspora.transferTitle')}</AppText>
        </View>
        <AppText variant="small" color={colors.inkSoft}>{t('diaspora.transferBody')}</AppText>
        <View style={{ marginTop: 8 }}>
          {rows.filter((r) => r.value).map((r) => (
            <PressableScale key={r.label} onPress={() => void Share.share({ message: r.value! })} scaleTo={0.985} accessibilityRole="button" accessibilityLabel={`${t('diaspora.copy')} ${r.label}`}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                <View style={{ flex: 1 }}>
                  <AppText variant="caption">{r.label}</AppText>
                  <AppText variant={r.strong ? 'title' : 'bodyStrong'} color={r.strong ? colors.primaryDark : colors.inkStrong} selectable>{r.value}</AppText>
                </View>
                <MaterialCommunityIcons name="content-copy" size={20} color={colors.muted} />
              </View>
            </PressableScale>
          ))}
        </View>
        {transfer.expiresAt ? <AppText variant="caption" style={{ marginTop: 6 }}>{t('diaspora.transferExpires', { date: formatDate(lang, transfer.expiresAt, true) })}</AppText> : null}
      </Card>

      {transfer.declared ? (
        <View style={{ backgroundColor: colors.successSoft, borderRadius: radius.lg, padding: 16, gap: 4 }}>
          <AppText variant="title">{t('diaspora.declaredTitle')}</AppText>
          <AppText variant="small">{t('diaspora.declaredBody')}</AppText>
        </View>
      ) : (
        <>
          <Input label={t('diaspora.proofLabel')} value={proof} onChangeText={setProof} maxLength={120} />
          <Button icon="check" label={t('diaspora.iHavePaid')} loading={declaring} onPress={() => onDeclare(proof.trim() || undefined)} />
        </>
      )}
      <InfoBox icon="shield-lock-outline" text={t('diaspora.protectedNote')} />
    </Animated.View>
  );
}
