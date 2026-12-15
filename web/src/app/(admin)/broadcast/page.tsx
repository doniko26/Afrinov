'use client';
import { useQuery } from '@tanstack/react-query';
import { Bell, Send } from 'lucide-react';
import { useState } from 'react';
import { LocalizedInput, cleanLocalized } from '@/components/localized';
import { Button, Card, ConfirmDialog, Field, InfoBox, PageHeader, Select, Switch } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { toast } from '@/lib/store';
import type { CountryRow, Lang, Localized } from '@/lib/types';

export default function BroadcastPage() {
  const { t, lang } = useT();
  const [title, setTitle] = useState<Localized>({});
  const [body, setBody] = useState<Localized>({});
  const [country, setCountry] = useState('');
  const [push, setPush] = useState(true);
  const [confirm, setConfirm] = useState(false);
  const countries = useQuery({ queryKey: ['geo-countries'], queryFn: () => api<CountryRow[]>('/admin/geo/countries') });
  const valid = !!title.fr?.trim() && !!body.fr?.trim();
  const shownTitle = title[lang as Lang] || title.fr || '…';
  const shownBody = body[lang as Lang] || body.fr || '…';

  return (
    <>
      <PageHeader title={t('broadcast.title')} subtitle={t('broadcast.hint')} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_380px]">
        <Card className="space-y-5">
          <LocalizedInput label={t('broadcast.titleField')} value={title} onChange={setTitle} required />
          <LocalizedInput label={t('broadcast.bodyField')} value={body} onChange={setBody} multiline required />
          <Field label={t('broadcast.country')}>
            <Select value={country} onChange={(e) => setCountry(e.target.value)}>
              <option value="">{t('common.all')}</option>
              {(countries.data ?? []).map((c) => <option key={c.code} value={c.code}>{c.flag} {c.names?.[lang as Lang] ?? c.name}</option>)}
            </Select>
          </Field>
          <Switch checked={push} onChange={setPush} label={t('broadcast.push')} />
          {!valid ? <InfoBox tone="warning">{t('broadcast.fillAll')}</InfoBox> : null}
          <Button icon={<Send className="size-4" />} disabled={!valid} onClick={() => setConfirm(true)} className="w-full sm:w-auto">{t('broadcast.send')}</Button>
        </Card>

        {/* aperçu façon notification téléphone */}
        <div className="xl:sticky xl:top-6 xl:self-start">
          <div className="mb-2 text-sm font-extrabold text-ink-soft">{t('broadcast.preview')}</div>
          <div className="rounded-[32px] bg-gradient-to-b from-primary-tint to-primary-soft p-5">
            <div className="anim-pop flex gap-3 rounded-3xl bg-white/95 p-4 shadow-card">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary text-white"><Bell className="size-5" /></span>
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-wide text-muted">Occa’Z Market</div>
                <div className="break-words text-sm font-extrabold text-ink-strong">{shownTitle}</div>
                <div className="break-words text-sm text-ink">{shownBody}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
      {confirm ? (
        <ConfirmDialog
          tone="primary"
          title={t('broadcast.send')}
          body={t('broadcast.confirm')}
          confirmLabel={t('broadcast.send')}
          onConfirm={async () => {
            const res = await api<{ recipients: number }>('/admin/notifications/broadcast', { method: 'POST', body: { title: cleanLocalized(title), body: cleanLocalized(body), countryCode: country || undefined, push } });
            toast.success(t('broadcast.sent', { n: res.recipients }));
            setTitle({});
            setBody({});
          }}
          onClose={() => setConfirm(false)}
        />
      ) : null}
    </>
  );
}
