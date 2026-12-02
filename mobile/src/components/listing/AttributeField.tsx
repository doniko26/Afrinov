import { View } from 'react-native';
import type { CategoryAttribute } from '@/api/types';
import { colors } from '@/theme';
import { AppText, Chip, Input, Toggle } from '@/components/ui';

interface Props {
  attr: CategoryAttribute;
  value: unknown;
  onChange: (v: unknown) => void;
  error?: string | null;
  /** mode filtre : nombres en min/max, sélection multiple */
  filter?: boolean;
}

/** Champ généré dynamiquement à partir du schéma d'attributs de la catégorie (API). */
export function AttributeField({ attr, value, onChange, error, filter }: Props) {
  const label = `${attr.label}${attr.unit ? ` (${attr.unit})` : ''}`;

  if (attr.type === 'BOOLEAN') {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 }}>
        <AppText variant="bodyStrong" style={{ flex: 1 }}>{attr.label}{attr.isRequired && !filter ? <AppText color={colors.danger}> *</AppText> : null}</AppText>
        <Toggle value={value === true} onChange={(v) => onChange(filter && !v ? undefined : v)} />
      </View>
    );
  }

  if (attr.type === 'SELECT' || attr.type === 'MULTI_SELECT') {
    const multi = attr.type === 'MULTI_SELECT' || filter;
    const selected: string[] = Array.isArray(value) ? (value as string[]) : typeof value === 'string' ? [value] : [];
    const toggle = (v: string) => {
      if (!multi) return onChange(selected[0] === v ? undefined : v);
      const next = selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v];
      onChange(next.length ? next : undefined);
    };
    return (
      <View style={{ gap: 8 }}>
        <AppText variant="smallStrong">{label}{attr.isRequired && !filter ? <AppText color={colors.danger}> *</AppText> : null}</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {attr.options.map((o) => (
            <Chip key={o.value} label={o.label} selected={selected.includes(o.value)} onPress={() => toggle(o.value)} />
          ))}
        </View>
        {error ? <AppText variant="caption" color={colors.dangerDark}>{error}</AppText> : null}
      </View>
    );
  }

  if (attr.type === 'NUMBER') {
    if (filter) {
      const range = (value ?? {}) as { min?: number; max?: number };
      const set = (k: 'min' | 'max', txt: string) => {
        const n = txt === '' ? undefined : Number(txt.replace(',', '.'));
        const next = { ...range, [k]: Number.isFinite(n) ? n : undefined };
        onChange(next.min === undefined && next.max === undefined ? undefined : next);
      };
      return (
        <View style={{ gap: 6 }}>
          <AppText variant="smallStrong">{label}</AppText>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Input placeholder="Min" keyboardType="numeric" value={range.min?.toString() ?? ''} onChangeText={(v) => set('min', v)} /></View>
            <View style={{ flex: 1 }}><Input placeholder="Max" keyboardType="numeric" value={range.max?.toString() ?? ''} onChangeText={(v) => set('max', v)} /></View>
          </View>
        </View>
      );
    }
    return (
      <Input
        label={label}
        required={attr.isRequired}
        keyboardType="numeric"
        value={value === undefined || value === null ? '' : String(value)}
        onChangeText={(v) => {
          if (v === '') return onChange(undefined);
          const n = Number(v.replace(',', '.'));
          onChange(Number.isFinite(n) ? n : v);
        }}
        error={error}
      />
    );
  }

  return (
    <Input
      label={label}
      required={attr.isRequired && !filter}
      value={typeof value === 'string' ? value : ''}
      onChangeText={(v) => onChange(v || undefined)}
      placeholder={attr.type === 'DATE' ? 'AAAA-MM-JJ' : undefined}
      error={error}
    />
  );
}
