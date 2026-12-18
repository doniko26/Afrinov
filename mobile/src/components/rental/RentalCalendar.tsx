import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeIn } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useT } from '@/i18n';
import { colors, radius } from '@/theme';
import { diffDays, isBusyNight, MONTHS, rangeFree, todayIso, toIso, WEEKDAYS, type DayRange } from '@/utils/rental';
import { AppText, PressableScale } from '@/components/ui';

interface Props {
  /** périodes déjà prises (locations confirmées + dates bloquées) */
  busy: DayRange[];
  start: string | null;
  end: string | null;
  onChange: (start: string | null, end: string | null) => void;
  minDays?: number;
  maxDays?: number;
}

/**
 * Calendrier de réservation : on touche le jour de remise puis le jour de restitution.
 * Les jours pris sont barrés ; la restitution le jour où une autre location commence reste possible.
 */
export function RentalCalendar({ busy, start, end, onChange, minDays = 1, maxDays = 365 }: Props) {
  const { t, lang } = useT();
  const today = todayIso();
  const base = start ? new Date(`${start}T12:00:00`) : new Date();
  const [cursor, setCursor] = useState({ y: base.getFullYear(), m: base.getMonth() });

  const cells = useMemo(() => {
    const first = new Date(cursor.y, cursor.m, 1);
    const lead = (first.getDay() + 6) % 7; // lundi = 0
    const count = new Date(cursor.y, cursor.m + 1, 0).getDate();
    const out: (string | null)[] = Array.from({ length: lead }, () => null);
    for (let d = 1; d <= count; d++) out.push(toIso(new Date(cursor.y, cursor.m, d, 12)));
    while (out.length % 7) out.push(null);
    return out;
  }, [cursor]);

  const picking = Boolean(start && !end);
  const canStart = (day: string) => day >= today && !isBusyNight(day, busy);
  const canEnd = (day: string) => {
    if (!start || day <= start) return false;
    const n = diffDays(start, day);
    return n >= minDays && n <= maxDays && rangeFree(start, day, busy);
  };

  const press = (day: string) => {
    void Haptics.selectionAsync().catch(() => undefined);
    if (picking && canEnd(day)) return onChange(start, day);
    if (canStart(day)) return onChange(day, null);
  };

  const shift = (delta: number) => setCursor((c) => {
    const d = new Date(c.y, c.m + delta, 1);
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const atCurrentMonth = cursor.y === new Date().getFullYear() && cursor.m === new Date().getMonth();

  const hint = !start ? t('rental.pickStart') : !end ? t('rental.pickEnd') : '';
  const limits = [minDays > 1 ? t('rental.hintMin', { n: minDays }) : '', maxDays < 365 ? t('rental.hintMax', { n: maxDays }) : ''].filter(Boolean).join(' · ');

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <PressableScale onPress={() => !atCurrentMonth && shift(-1)} accessibilityRole="button" style={{ padding: 6, opacity: atCurrentMonth ? 0.3 : 1 }}>
          <MaterialCommunityIcons name="chevron-left" size={28} color={colors.ink} />
        </PressableScale>
        <AppText variant="bodyStrong">{MONTHS[lang][cursor.m]} {cursor.y}</AppText>
        <PressableScale onPress={() => shift(1)} accessibilityRole="button" style={{ padding: 6 }}>
          <MaterialCommunityIcons name="chevron-right" size={28} color={colors.ink} />
        </PressableScale>
      </View>

      <View style={{ flexDirection: 'row' }}>
        {WEEKDAYS[lang].map((w, i) => (
          <View key={i} style={{ width: `${100 / 7}%`, alignItems: 'center' }}>
            <AppText variant="tiny">{w}</AppText>
          </View>
        ))}
      </View>

      <Animated.View key={`${cursor.y}-${cursor.m}`} entering={FadeIn.duration(220)} style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {cells.map((day, i) => {
          if (!day) return <View key={`e${i}`} style={{ width: `${100 / 7}%`, aspectRatio: 1 }} />;
          const past = day < today;
          const taken = !past && isBusyNight(day, busy) && !(picking && canEnd(day));
          const isStart = day === start;
          const isEnd = day === end;
          const inside = Boolean(start && end && day > start && day < end);
          const enabled = picking ? canEnd(day) || canStart(day) : canStart(day);
          const selected = isStart || isEnd;
          const label = Number(day.slice(8));
          return (
            <View key={day} style={{ width: `${100 / 7}%`, aspectRatio: 1, padding: 2 }}>
              {/* bande de fond qui relie remise et restitution */}
              {inside || (isStart && end) || isEnd ? (
                <View style={{ position: 'absolute', top: 2, bottom: 2, left: isStart ? '50%' : 0, right: isEnd ? '50%' : 0, backgroundColor: colors.primarySoft }} />
              ) : null}
              <Pressable
                disabled={!enabled}
                onPress={() => press(day)}
                accessibilityRole="button"
                accessibilityLabel={day}
                accessibilityState={{ selected, disabled: !enabled }}
                style={{
                  flex: 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: radius.pill,
                  backgroundColor: selected ? colors.primary : taken ? colors.dangerSoft : 'transparent',
                  borderWidth: day === today && !selected ? 1.5 : 0,
                  borderColor: colors.primary,
                }}
              >
                <AppText
                  variant="smallStrong"
                  color={selected ? colors.white : taken ? colors.dangerDark : past || !enabled ? colors.mutedSoft : colors.inkStrong}
                  style={taken ? { textDecorationLine: 'line-through' } : undefined}
                >
                  {label}
                </AppText>
              </Pressable>
            </View>
          );
        })}
      </Animated.View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: colors.primary }} />
          <AppText variant="caption">{t('rental.legendSelected')}</AppText>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: colors.dangerSoft }} />
          <AppText variant="caption">{t('rental.legendBusy')}</AppText>
        </View>
      </View>
      {hint ? <AppText variant="smallStrong" color={colors.primaryDark}>{hint}</AppText> : null}
      {limits ? <AppText variant="caption">{limits}</AppText> : null}
    </View>
  );
}

