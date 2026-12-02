'use client';
import clsx from 'clsx';
import { AlertCircle, Check, ChevronLeft, ChevronRight, Info, Inbox, Loader2, X } from 'lucide-react';
import { useEffect, useId, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '@/i18n';
import { initials } from '@/lib/format';
import { errorText } from '@/lib/api';
import { toast, useToasts } from '@/lib/store';

export const cn = clsx;

/* ------------------------------------------------------------------ Button */
type Variant = 'primary' | 'secondary' | 'indigo' | 'ghost' | 'danger' | 'soft';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-success text-white hover:bg-success-dark shadow-sm shadow-success/30',
  secondary: 'bg-white text-ink border border-line-strong hover:bg-bg',
  indigo: 'bg-primary text-white hover:bg-primary-dark shadow-sm shadow-primary/30',
  ghost: 'text-ink-soft hover:bg-blob',
  danger: 'bg-danger text-white hover:bg-danger-dark shadow-sm shadow-danger/30',
  soft: 'bg-primary-soft text-primary-dark hover:bg-primary-tint/60',
};

export function Button({
  variant = 'primary',
  small,
  loading,
  icon,
  children,
  className,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; small?: boolean; loading?: boolean; icon?: ReactNode }) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-full font-bold transition active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 select-none whitespace-nowrap',
        small ? 'h-9 px-4 text-sm' : 'h-11 px-6 text-[15px]',
        VARIANTS[variant],
        className,
      )}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  );
}

export function IconButton({ label, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      {...rest}
      aria-label={label}
      title={label}
      className={cn('inline-flex size-10 items-center justify-center rounded-full text-ink-soft transition hover:bg-blob active:scale-95', className)}
    >
      {children}
    </button>
  );
}

/* -------------------------------------------------------------------- Card */
export function Card({ children, className, onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  return (
    <div
      onClick={onClick}
      className={cn('rounded-card border border-line bg-white p-4 shadow-card sm:p-5', onClick && 'cursor-pointer transition hover:-translate-y-0.5 hover:shadow-pop', className)}
    >
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------- Badge */
export type Tone = 'neutral' | 'primary' | 'success' | 'danger' | 'warning' | 'info';
const TONES: Record<Tone, string> = {
  neutral: 'bg-blob text-ink-soft',
  primary: 'bg-primary-soft text-primary-dark',
  success: 'bg-success-soft text-success-dark',
  danger: 'bg-danger-soft text-danger-dark',
  warning: 'bg-warning-soft text-[#a86f0a]',
  info: 'bg-info-soft text-[#2f6bb3]',
};
export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold', TONES[tone], className)}>{children}</span>;
}

/** Couleur d'un statut selon son nom (statuts de toutes les entités). */
export function statusTone(status: string): Tone {
  if (['ACTIVE', 'VERIFIED', 'APPROVED', 'COMPLETED', 'DELIVERED', 'RESOLVED', 'PAID'].includes(status)) return 'success';
  if (['SUSPENDED', 'REJECTED', 'BANNED', 'FAILED', 'DISPUTED', 'CANCELLED', 'DELETED'].includes(status)) return 'danger';
  if (['PENDING', 'PENDING_REVIEW', 'PENDING_VERIFICATION', 'OPEN', 'IN_REVIEW', 'PENDING_PAYMENT', 'REQUESTED', 'UNPAID'].includes(status)) return 'warning';
  if (['ACCEPTED', 'IN_DELIVERY', 'ASSIGNED', 'PICKED_UP'].includes(status)) return 'info';
  return 'neutral';
}
export function StatusBadge({ group, value }: { group: string; value: string }) {
  const { te } = useT();
  return <Badge tone={statusTone(value)}>{te(group, value)}</Badge>;
}

/* ------------------------------------------------------------------ Fields */
export function Field({ label, hint, children, className }: { label?: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn('block', className)}>
      {label ? <span className="mb-1.5 block text-sm font-bold text-ink">{label}</span> : null}
      {children}
      {hint ? <span className="mt-1 block text-xs text-ink-soft">{hint}</span> : null}
    </label>
  );
}

const CONTROL =
  'w-full rounded-2xl border border-line-strong bg-white px-4 text-[15px] text-ink-strong outline-none transition placeholder:text-muted focus:border-primary focus:ring-4 focus:ring-primary/15 disabled:bg-bg disabled:text-muted';

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...rest} className={cn(CONTROL, 'h-11', className)} />;
}
export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...rest} className={cn(CONTROL, 'min-h-24 py-3', className)} />;
}
export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...rest} className={cn(CONTROL, 'h-11 appearance-none bg-[url("data:image/svg+xml;utf8,<svg xmlns=%27http://www.w3.org/2000/svg%27 width=%2716%27 height=%2716%27 viewBox=%270 0 24 24%27 fill=%27none%27 stroke=%27%236b7a96%27 stroke-width=%273%27 stroke-linecap=%27round%27 stroke-linejoin=%27round%27><path d=%27m6 9 6 6 6-6%27/></svg>")] bg-[length:16px] bg-[right_14px_center] bg-no-repeat pr-10', className)}>
      {children}
    </select>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="group inline-flex items-center gap-3 text-left disabled:opacity-50"
    >
      <span className={cn('relative h-7 w-12 shrink-0 rounded-full transition', checked ? 'bg-[#7a9e3a]' : 'bg-segment')}>
        <span className={cn('absolute top-0.5 size-6 rounded-full bg-white shadow transition-all', checked ? 'left-[22px]' : 'left-0.5')} />
      </span>
      {label ? <span className="text-sm font-semibold text-ink">{label}</span> : null}
    </button>
  );
}

export function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 text-sm text-ink">
      <span className={cn('mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border-2 transition', checked ? 'border-primary bg-primary text-white' : 'border-segment bg-white')}>
        {checked ? <Check className="size-3.5" strokeWidth={3.5} /> : null}
      </span>
      <input type="checkbox" className="sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

/** Pastilles de choix (un seul choix) */
export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string }) {
  return (
    <div className={cn('inline-flex max-w-full gap-1 overflow-x-auto rounded-full bg-segment p-1', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn('whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-bold transition', value === o.value ? 'bg-white text-ink-strong shadow-sm' : 'text-ink-soft hover:text-ink')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ Avatar */
export function Avatar({ name, src, size = 40 }: { name: string; src?: string | null; size?: number }) {
  const palette = ['#F8D8A9', '#C2C4F4', '#C1DAF8', '#7ADBC4', '#F2A3AE'];
  const bg = palette[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % palette.length];
  // eslint-disable-next-line @next/next/no-img-element
  if (src) return <img src={src} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-full font-extrabold text-ink-strong" style={{ width: size, height: size, background: bg, fontSize: size * 0.38 }}>
      {initials(name) || '?'}
    </span>
  );
}

/* ----------------------------------------------------------------- Modal */
function useLockBody(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [active]);
}

function Overlay({ children, onClose, side }: { children: ReactNode; onClose: () => void; side: 'center' | 'right' }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useLockBody(true);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  if (!mounted) return null;
  return createPortal(
    <div className={cn('fixed inset-0 z-50 flex', side === 'center' ? 'items-end justify-center sm:items-center sm:p-6' : 'justify-end')} role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-[rgba(43,55,82,0.45)] backdrop-blur-[2px]" onClick={onClose} style={{ animation: 'pop .2s ease-out both' }} />
      {children}
    </div>,
    document.body,
  );
}

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const id = useId();
  return (
    <Overlay onClose={onClose} side="center">
      <div
        aria-labelledby={id}
        className={cn('relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-white shadow-pop sm:rounded-[28px]', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}
        style={{ animation: 'slide-up .28s cubic-bezier(.22,1,.36,1) both' }}
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <h2 id={id} className="text-lg font-extrabold text-ink-strong">
            {title}
          </h2>
          <IconButton label="×" onClick={onClose} className="-mr-2">
            <X className="size-5" />
          </IconButton>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">{children}</div>
        {footer ? <div className="flex flex-col-reverse gap-2 border-t border-line bg-bg/60 px-5 py-4 sm:flex-row sm:justify-end">{footer}</div> : null}
      </div>
    </Overlay>
  );
}

export function Drawer({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  return (
    <Overlay onClose={onClose} side="right">
      <div className="relative flex h-full w-full max-w-xl flex-col bg-bg shadow-pop" style={{ animation: 'slide-in-right .3s cubic-bezier(.22,1,.36,1) both' }}>
        <div className="flex items-center justify-between gap-3 border-b border-line bg-white px-5 py-4">
          <h2 className="truncate text-lg font-extrabold text-ink-strong">{title}</h2>
          <IconButton label="×" onClick={onClose} className="-mr-2">
            <X className="size-5" />
          </IconButton>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">{children}</div>
        {footer ? <div className="flex flex-wrap gap-2 border-t border-line bg-white px-5 py-4">{footer}</div> : null}
      </div>
    </Overlay>
  );
}

/** Confirmation simple (suppression, envoi…) */
export function ConfirmDialog({ title, body, confirmLabel, tone = 'danger', onConfirm, onClose }: { title: string; body?: string; confirmLabel?: string; tone?: 'danger' | 'primary'; onConfirm: () => Promise<unknown> | unknown; onClose: () => void }) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
                onClose();
              } catch (e) {
                toast.error(errorText(e, t('common.error')));
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirmLabel ?? t('common.confirm')}
          </Button>
        </>
      }
    >
      {body ? <p className="text-[15px] leading-relaxed text-ink">{body}</p> : null}
    </Modal>
  );
}

/** Boîte de dialogue avec motif obligatoire (suspendre, bannir, refuser…) */
export function ReasonDialog({
  title,
  body,
  confirmLabel,
  tone = 'danger',
  required = true,
  label,
  extra,
  onSubmit,
  onClose,
}: {
  title: string;
  body?: string;
  confirmLabel: string;
  tone?: 'danger' | 'primary';
  required?: boolean;
  label?: string;
  extra?: ReactNode;
  onSubmit: (reason: string) => Promise<unknown> | unknown;
  onClose: () => void;
}) {
  const { t } = useT();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = !required || reason.trim().length >= 3;
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            disabled={!valid}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onSubmit(reason.trim());
                onClose();
              } catch (e) {
                toast.error(errorText(e, t('common.error')));
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {body ? <p className="text-[15px] leading-relaxed text-ink">{body}</p> : null}
      {extra}
      <Field label={label ?? t('common.reason')}>
        <Textarea autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('common.reasonPlaceholder')} maxLength={500} />
      </Field>
    </Modal>
  );
}

/* ------------------------------------------------------------ États vides */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton', className)} />;
}

export function ListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-card border border-line bg-white p-4">
          <Skeleton className="size-11 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-7 w-20 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ title, body, icon, action }: { title: string; body?: string; icon?: ReactNode; action?: ReactNode }) {
  return (
    <div className="anim-rise flex flex-col items-center justify-center rounded-card border border-dashed border-line-strong bg-white/60 px-6 py-14 text-center">
      <div className="mb-4 flex size-20 items-center justify-center rounded-full bg-blob text-primary">{icon ?? <Inbox className="size-9" />}</div>
      <h3 className="text-lg font-extrabold text-ink-strong">{title}</h3>
      {body ? <p className="mt-1 max-w-sm text-sm text-ink-soft">{body}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ onRetry }: { onRetry?: () => void }) {
  const { t } = useT();
  return (
    <EmptyState
      icon={<AlertCircle className="size-9 text-danger" />}
      title={t('common.error')}
      body={t('common.errorBody')}
      action={
        onRetry ? (
          <Button variant="indigo" small onClick={onRetry}>
            {t('common.retry')}
          </Button>
        ) : undefined
      }
    />
  );
}

/* ------------------------------------------------------------- Pagination */
export function Pagination({ page, totalPages, total, onPage }: { page: number; totalPages: number; total: number; onPage: (p: number) => void }) {
  const { t } = useT();
  if (total === 0) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-sm text-ink-soft">
      <span className="font-semibold">{t('common.total', { n: total })}</span>
      <div className="flex items-center gap-2">
        <Button variant="secondary" small disabled={page <= 1} onClick={() => onPage(page - 1)} icon={<ChevronLeft className="size-4" />}>
          <span className="hidden sm:inline">{t('common.prev')}</span>
        </Button>
        <span className="min-w-24 text-center font-bold text-ink">{t('common.page', { page, total: totalPages })}</span>
        <Button variant="secondary" small disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
          <span className="hidden sm:inline">{t('common.next')}</span>
          <ChevronRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- Mise en page */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="anim-rise mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-extrabold text-ink-strong sm:text-[28px]">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-ink-soft">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** Barre de filtres : défile horizontalement sur mobile au lieu de déborder. */
export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">{children}</div>;
}

export function InfoBox({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warning' }) {
  return (
    <div className={cn('flex gap-3 rounded-2xl p-4 text-sm leading-relaxed', tone === 'info' ? 'bg-info-soft text-[#2f5f99]' : 'bg-warning-soft text-[#8a5a08]')}>
      <Info className="mt-0.5 size-5 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

export function StatCard({ label, value, icon, tone = 'primary', href, hint }: { label: string; value: ReactNode; icon: ReactNode; tone?: 'primary' | 'success' | 'warning' | 'danger' | 'info'; href?: string; hint?: string }) {
  const bg = { primary: 'bg-primary-soft text-primary-dark', success: 'bg-success-soft text-success-dark', warning: 'bg-warning-soft text-[#a86f0a]', danger: 'bg-danger-soft text-danger-dark', info: 'bg-info-soft text-[#2f6bb3]' }[tone];
  const inner = (
    <div className="anim-rise flex items-center gap-4 rounded-card border border-line bg-white p-4 shadow-card transition hover:-translate-y-0.5">
      <div className={cn('flex size-12 shrink-0 items-center justify-center rounded-2xl', bg)}>{icon}</div>
      <div className="min-w-0">
        <div className="text-2xl font-extrabold leading-tight text-ink-strong">{value}</div>
        <div className="truncate text-sm font-semibold text-ink-soft">{label}</div>
        {hint ? <div className="truncate text-xs text-muted">{hint}</div> : null}
      </div>
    </div>
  );
  return href ? (
    <a href={href} className="block">
      {inner}
    </a>
  ) : (
    inner
  );
}

/** Ligne d'information « libellé : valeur » */
export function KV({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-sm">
      <span className="shrink-0 font-semibold text-ink-soft">{label}</span>
      <span className="min-w-0 break-words text-right font-bold text-ink-strong">{children}</span>
    </div>
  );
}

export function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-base font-extrabold text-ink-strong">{title}</h3>
        {action}
      </div>
      {children}
    </Card>
  );
}

/* -------------------------------------------------------- Tableau responsive */
export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  className?: string;
  /** Masquée dans la vue carte (mobile) */
  hideOnCard?: boolean;
}

/**
 * Tableau sur grand écran, cartes empilées sur téléphone — jamais de défilement horizontal.
 * `card` permet de dessiner librement la carte mobile ; sinon un rendu « libellé : valeur » est généré.
 */
export function DataTable<T>({ rows, columns, rowKey, onRowClick, card }: { rows: T[]; columns: Column<T>[]; rowKey: (row: T) => string; onRowClick?: (row: T) => void; card?: (row: T) => ReactNode }) {
  return (
    <>
      <div className="hidden overflow-hidden rounded-card border border-line bg-white shadow-card md:block">
        <table className="w-full table-auto text-left text-sm">
          <thead className="bg-bg/70 text-xs uppercase tracking-wide text-ink-soft">
            <tr>
              {columns.map((c) => (
                <th key={c.key} className={cn('px-4 py-3 font-bold', c.className)}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined} className={cn('transition hover:bg-primary-soft/40', onRowClick && 'cursor-pointer')}>
                {columns.map((c) => (
                  <td key={c.key} className={cn('px-4 py-3 align-middle', c.className)}>
                    {c.cell(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="space-y-3 md:hidden">
        {rows.map((r, i) => (
          <div
            key={rowKey(r)}
            onClick={onRowClick ? () => onRowClick(r) : undefined}
            className={cn('anim-rise rounded-card border border-line bg-white p-4 shadow-card', onRowClick && 'cursor-pointer active:scale-[0.99]')}
            style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}
          >
            {card ? (
              card(r)
            ) : (
              <div className="space-y-2">
                {columns
                  .filter((c) => !c.hideOnCard)
                  .map((c) => (
                    <div key={c.key} className="flex items-center justify-between gap-3 text-sm">
                      <span className="shrink-0 font-semibold text-ink-soft">{c.header}</span>
                      <span className="min-w-0 text-right font-bold text-ink-strong">{c.cell(r)}</span>
                    </div>
                  ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ Toasts */
export function ToastHost() {
  const items = useToasts((s) => s.items);
  const dismiss = useToasts((s) => s.dismiss);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6">
      {items.map((i) => (
        <button
          key={i.id}
          onClick={() => dismiss(i.id)}
          className={cn(
            'anim-pop pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl px-4 py-3 text-left text-sm font-bold text-white shadow-pop',
            i.kind === 'success' && 'bg-[#4f9f5c]',
            i.kind === 'error' && 'bg-danger-dark',
            i.kind === 'info' && 'bg-ink',
          )}
        >
          {i.kind === 'success' ? <Check className="size-5 shrink-0" /> : i.kind === 'error' ? <AlertCircle className="size-5 shrink-0" /> : <Info className="size-5 shrink-0" />}
          <span>{i.text}</span>
        </button>
      ))}
    </div>
  );
}
