'use client';
import { Field, Input, Textarea } from '@/components/ui';
import { LANGS } from '@/i18n';
import type { Lang, Localized } from '@/lib/types';

/** Saisie d'un texte dans les trois langues (fr / en / pt). */
export function LocalizedInput({ label, value, onChange, multiline, required }: { label: string; value: Localized; onChange: (v: Localized) => void; multiline?: boolean; required?: boolean }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1.5 text-sm font-bold text-ink">{label}</legend>
      {LANGS.map((l) => (
        <div key={l.code} className="flex items-start gap-2">
          <span className="mt-2.5 w-9 shrink-0 text-center text-xs font-extrabold uppercase text-ink-soft">{l.flag}</span>
          {multiline ? (
            <Textarea aria-label={`${label} (${l.code})`} className="min-h-16" value={value[l.code as Lang] ?? ''} onChange={(e) => onChange({ ...value, [l.code]: e.target.value })} required={required && l.code === 'fr'} />
          ) : (
            <Input aria-label={`${label} (${l.code})`} value={value[l.code as Lang] ?? ''} onChange={(e) => onChange({ ...value, [l.code]: e.target.value })} required={required && l.code === 'fr'} />
          )}
        </div>
      ))}
    </fieldset>
  );
}

export { Field };

/** Retire les langues vides (l'API attend des chaînes non vides). */
export function cleanLocalized(v: Localized): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, s] of Object.entries(v)) if (s && s.trim()) out[k] = s.trim();
  return out;
}
