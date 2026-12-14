import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { City, Country } from '@/api/types';
import { useCities, useCountries } from '@/hooks/useCatalog';
import { useLockedCountry } from '@/hooks/useCountryLock';
import { useT } from '@/i18n';
import { colors, radius } from '@/theme';
import { AppText, Chip, Input, PressableScale, Sheet, Skeleton } from '@/components/ui';

interface Props {
  visible: boolean;
  onClose: () => void;
  countryCode: string | null;
  onSelect: (country: Country, city: City | null) => void;
  allowAllCities?: boolean;
  /** limite le choix à ce pays (ex. la ville d'un profil) */
  only?: string | null;
}

/** Choix du pays (puces drapeaux) puis de la ville avec recherche instantanée. */
export function LocationPicker({ visible, onClose, countryCode, onSelect, allowAllCities, only }: Props) {
  const { t } = useT();
  const lock = useLockedCountry();
  const fixed = lock ?? only ?? null;
  const countries = useCountries();
  const [cc, setCc] = useState<string | null>(countryCode);
  const [q, setQ] = useState('');
  const code = fixed ?? cc ?? countryCode ?? countries.data?.[0]?.code ?? null;
  const cities = useCities(code);
  const country = countries.data?.find((c) => c.code === code);
  const filtered = useMemo(() => {
    const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    return (cities.data ?? []).filter((c) => !q || norm(c.name).includes(norm(q)) || norm(c.region?.name ?? '').includes(norm(q)));
  }, [cities.data, q]);

  return (
    <Sheet visible={visible} onClose={onClose} title={t('search.location')}>
      <AppText variant="smallStrong">{t('search.country')}</AppText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {(countries.data ?? []).filter((c) => !fixed || c.code === fixed).map((c) => (
          <Chip key={c.code} label={`${c.flag ?? ''} ${c.name}`} selected={c.code === code} onPress={() => setCc(c.code)} />
        ))}
      </ScrollView>
      {lock ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
          <MaterialCommunityIcons name="lock-outline" size={16} color={colors.muted} />
          <AppText variant="caption">{t('country.locked')}</AppText>
          <PressableScale onPress={() => { onClose(); setTimeout(() => router.push({ pathname: '/country', params: { mode: 'change' } }), 250); }} accessibilityRole="button">
            <AppText variant="smallStrong" color={colors.primaryDark}>{t('country.moved')}</AppText>
          </PressableScale>
        </View>
      ) : null}
      <Input icon="magnify" placeholder={t('search.city')} value={q} onChangeText={setQ} autoCorrect={false} />
      {cities.isLoading ? <Skeleton height={240} r={radius.lg} /> : null}
      <View style={{ backgroundColor: colors.white, borderRadius: radius.lg, paddingHorizontal: 16 }}>
        {allowAllCities && country ? (
          <CityRow label={t('search.allCities')} sub={country.name} onPress={() => onSelect(country, null)} />
        ) : null}
        {country
          ? filtered.map((c) => <CityRow key={c.id} label={c.name} sub={c.region?.name} onPress={() => onSelect(country, c)} />)
          : null}
      </View>
    </Sheet>
  );
}

function CityRow({ label, sub, onPress }: { label: string; sub?: string; onPress: () => void }) {
  return (
    <PressableScale onPress={onPress} scaleTo={0.98} accessibilityRole="button">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border }}>
        <MaterialCommunityIcons name="map-marker-outline" size={22} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <AppText variant="bodyStrong">{label}</AppText>
          {sub ? <AppText variant="caption">{sub}</AppText> : null}
        </View>
        <MaterialCommunityIcons name="chevron-right" size={24} color={colors.mutedSoft} />
      </View>
    </PressableScale>
  );
}
