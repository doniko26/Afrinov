import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Growth } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import type { PromoQuote } from '@/api/types';
import { useT } from '@/i18n';
import { colors, radius, shadow } from '@/theme';
import { formatMoney } from '@/utils/format';
import { AppText, Button, Input, PressableScale } from '@/components/ui';

export type PayMode = 'online' | 'manual';

/** Choix « payer en ligne (automatique) » / « payer par transfert et déclarer la référence ». */
export function PayModePicker({ mode, onMode, onlineAvailable }: { mode: PayMode; onMode: (m: PayMode) => void; onlineAvailable: boolean }) {
  const { t } = useT();
  if (!onlineAvailable) return null;
  const items: { key: PayMode; icon: 'flash' | 'swap-horizontal'; title: string; body: string }[] = [
    { key: 'online', icon: 'flash', title: t('pay.modeOnline'), body: t('pay.modeOnlineBody') },
    { key: 'manual', icon: 'swap-horizontal', title: t('pay.modeManual'), body: t('pay.modeManualBody') },
  ];
  return (
    <View style={{ gap: 10 }}>
      {items.map((it) => (
        <PressableScale
          key={it.key}
          onPress={() => onMode(it.key)}
          scaleTo={0.98}
          style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.white, borderRadius: radius.lg, padding: 14, borderWidth: 2, borderColor: mode === it.key ? colors.primary : 'transparent' }, shadow.soft]}
        >
          <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
            <MaterialCommunityIcons name={it.icon} size={22} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong">{it.title}</AppText>
            <AppText variant="caption">{it.body}</AppText>
          </View>
          <MaterialCommunityIcons name={mode === it.key ? 'radiobox-marked' : 'radiobox-blank'} size={24} color={mode === it.key ? colors.primary : colors.muted} />
        </PressableScale>
      ))}
    </View>
  );
}

export interface AppliedPromo { code: string; quote: PromoQuote }

/** Champ « code promo » : vérifie le code et affiche le nouveau prix avant paiement. */
export function PromoField({ amount, currency, applied, onChange }: { amount: number; currency: string; applied: AppliedPromo | null; onChange: (p: AppliedPromo | null) => void }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // le prix de base a changé (autre offre choisie) : on revérifie le code déjà appliqué
  useEffect(() => {
    if (!applied) return;
    let alive = true;
    Growth.quote(applied.code, amount, currency)
      .then((quote) => alive && onChange({ code: applied.code, quote }))
      .catch(() => alive && onChange(null));
    return () => {
      alive = false;
    };
  }, [amount, currency]); // eslint-disable-line react-hooks/exhaustive-deps

  const apply = async () => {
    const code = text.trim().toUpperCase();
    if (code.length < 3) return;
    setBusy(true);
    setError(null);
    try {
      const quote = await Growth.quote(code, amount, currency);
      onChange({ code: quote.code, quote });
      setOpen(false);
    } catch (e) {
      setError(errorMessage(e, t('promo.invalid')));
    } finally {
      setBusy(false);
    }
  };

  if (applied) {
    return (
      <Animated.View entering={FadeIn} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.successSoft, borderRadius: radius.lg, padding: 14 }}>
        <MaterialCommunityIcons name="ticket-percent-outline" size={26} color={colors.successDark} />
        <View style={{ flex: 1 }}>
          <AppText variant="bodyStrong" color={colors.successDark}>{applied.code} · -{formatMoney({ amount: applied.quote.discount, currency })}</AppText>
          <AppText variant="caption">{t('promo.newPrice', { price: formatMoney({ amount: applied.quote.finalAmount, currency }) })}</AppText>
        </View>
        <PressableScale onPress={() => onChange(null)} accessibilityLabel={t('common.delete')}>
          <MaterialCommunityIcons name="close-circle" size={24} color={colors.inkSoft} />
        </PressableScale>
      </Animated.View>
    );
  }
  if (!open) {
    return (
      <PressableScale onPress={() => setOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', paddingVertical: 4 }}>
        <MaterialCommunityIcons name="ticket-percent-outline" size={20} color={colors.primary} />
        <AppText variant="smallStrong" color={colors.primary}>{t('promo.have')}</AppText>
      </PressableScale>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <Input label={t('promo.label')} value={text} onChangeText={(v) => { setText(v.toUpperCase()); setError(null); }} autoCapitalize="characters" autoCorrect={false} error={error} />
      <Button small variant="soft" icon="check" label={t('common.apply')} loading={busy} disabled={text.trim().length < 3} onPress={apply} />
    </View>
  );
}
