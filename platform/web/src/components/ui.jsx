import { useEffect, useId, useRef, useState } from 'react';
import { Loader2, X, AlertTriangle, RotateCw } from 'lucide-react';
import { MATCH_STATUS, TOURNAMENT_STATUS, initials, sportMeta } from '../lib/format';

export const cx = (...a) => a.filter(Boolean).join(' ');

/* ---------- buttons ---------- */
const BTN = {
  primary: 'bg-accent text-white hover:bg-accent-600 shadow-sm shadow-accent/30',
  success: 'bg-neon text-navy-950 hover:bg-neon-600 hover:text-white',
  secondary: 'bg-white text-ink border border-line hover:bg-surface hover:border-slate-300',
  ghost: 'text-muted hover:bg-slate-100 hover:text-ink',
  danger: 'bg-live text-white hover:bg-red-600',
  dark: 'bg-navy-900 text-white hover:bg-navy-800',
};
const BTN_SIZE = { sm: 'h-9 px-3.5 text-sm gap-1.5', md: 'h-11 px-5 text-base gap-2', lg: 'h-12 px-6 text-base gap-2' };

export function Button({ variant = 'primary', size = 'md', loading, icon: Icon, children, className, as: As = 'button', ...p }) {
  return (
    <As {...(As === 'button' ? { type: 'button' } : {})} {...p} disabled={p.disabled || loading}
      className={cx('inline-flex items-center justify-center whitespace-nowrap rounded-lg font-semibold transition duration-200 hover:-translate-y-px hover:shadow-md disabled:opacity-50 disabled:hover:translate-y-0', BTN[variant], BTN_SIZE[size], className)}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : Icon ? <Icon className="h-4 w-4" /> : null}
      {children}
    </As>
  );
}

/* ---------- surfaces ---------- */
export const Card = ({ className, children, ...p }) => (
  <div {...p} className={cx('animate-fade-up rounded-2xl border border-line bg-white shadow-card', className)}>{children}</div>
);
export const CardHeader = ({ title, subtitle, action, className }) => (
  <div className={cx('flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4', className)}>
    <div>
      <h2 className="text-base font-bold text-ink">{title}</h2>
      {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
    </div>
    {action}
  </div>
);

export const PageHeader = ({ title, subtitle, actions, back }) => (
  <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
    <div className="min-w-0">
      {back}
      <h1 className="title-accent text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
);

/* ---------- badges ---------- */
const TONE = {
  slate: 'bg-slate-100 text-slate-600 ring-slate-200',
  blue: 'bg-accent-100 text-accent-600 ring-accent/20',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  red: 'bg-red-50 text-live ring-red-200',
  amber: 'bg-amber-50 text-amber-700 ring-amber-200',
  navy: 'bg-navy-900 text-white ring-navy-700',
  gold: 'bg-amber-100 text-amber-800 ring-amber-300',
};
export const Badge = ({ tone = 'slate', dot, children, className }) => (
  <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset', TONE[tone], className)}>
    {dot && <span className="h-1.5 w-1.5 animate-pulse-live rounded-full bg-current" />}
    {children}
  </span>
);
export const StatusBadge = ({ status }) => {
  const s = TOURNAMENT_STATUS[status] || TOURNAMENT_STATUS.upcoming;
  return <Badge tone={s.tone} dot={s.dot}>{s.label}</Badge>;
};
export const MatchStatusBadge = ({ status }) => {
  const s = MATCH_STATUS[status] || MATCH_STATUS.upcoming;
  return <Badge tone={s.tone} dot={s.dot}>{s.label}</Badge>;
};
export const SportChip = ({ sport, label }) => (
  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
    <span aria-hidden>{sportMeta(sport).emoji}</span>{label}
  </span>
);

/* ---------- forms ---------- */
export function Field({ label, error, hint, children, className, required }) {
  const id = useId();
  return (
    <div className={className}>
      {label && <label htmlFor={id} className="mb-2 block text-base font-semibold text-ink">{label}{required && <span className="text-live"> *</span>}</label>}
      {typeof children === 'function' ? children(id) : children}
      {error ? <p role="alert" className="mt-1.5 text-sm font-medium text-live">{error}</p> : hint ? <p className="mt-1.5 text-sm text-muted">{hint}</p> : null}
    </div>
  );
}
const INPUT = 'w-full rounded-xl border bg-white px-4 py-3 text-base text-ink shadow-sm placeholder:text-slate-400 transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:bg-slate-50 disabled:text-slate-400';
export const Input = ({ error, className, ...p }) => (
  <input {...p} aria-invalid={!!error} className={cx(INPUT, error ? 'border-live' : 'border-line', className)} />
);
export const Select = ({ error, className, children, ...p }) => (
  <select {...p} aria-invalid={!!error} className={cx(INPUT, 'pr-8', error ? 'border-live' : 'border-line', className)}>{children}</select>
);
export const Textarea = ({ error, className, ...p }) => (
  <textarea {...p} aria-invalid={!!error} className={cx(INPUT, 'min-h-24 resize-y', error ? 'border-live' : 'border-line', className)} />
);
export function Toggle({ checked, onChange, label, hint }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
        className={cx('relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition', checked ? 'bg-accent' : 'bg-slate-300')}>
        <span className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-[#fff] shadow transition', checked ? 'left-[22px]' : 'left-0.5')} />
      </button>
      <span><span className="block text-sm font-semibold text-ink">{label}</span>{hint && <span className="block text-xs text-muted">{hint}</span>}</span>
    </label>
  );
}

/* ---------- overlays ---------- */
export function Modal({ open, onClose, title, children, footer, size = 'md' }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = e => e.key === 'Escape' && onClose?.();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  const width = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl' }[size];
  return (
    <div className="fixed inset-0 z-50 flex animate-fade-in items-end justify-center bg-navy-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={e => e.target === e.currentTarget && onClose?.()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={cx('flex max-h-[92vh] w-full animate-scale-in flex-col rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl', width)}>
        <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-4">
          <h2 className="text-lg font-bold text-ink">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-muted hover:bg-slate-100 hover:text-ink"><X className="h-5 w-5" /></button>
        </div>
        <div className="scroll-thin overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line bg-slate-50/60 px-5 py-3.5 sm:rounded-b-2xl">{footer}</div>}
      </div>
    </div>
  );
}

/* ---------- states ---------- */
export const Spinner = ({ className }) => <Loader2 className={cx('h-5 w-5 animate-spin text-accent', className)} />;
export const PageLoader = ({ label = 'Loading…' }) => (
  <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-muted"><Spinner className="h-8 w-8" /><p className="text-sm">{label}</p></div>
);
export const Skeleton = ({ className }) => <div className={cx('skeleton rounded-lg', className)} />;

export const EmptyState = ({ icon: Icon, title, text, action }) => (
  <div className="flex flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-white/60 px-6 py-12 text-center">
    {Icon && <span className="mb-4 flex h-12 w-12 animate-float items-center justify-center rounded-2xl bg-accent-100 text-accent"><Icon className="h-6 w-6" /></span>}
    <h3 className="text-base font-bold text-ink">{title}</h3>
    {text && <p className="mt-1 max-w-sm text-sm text-muted">{text}</p>}
    {action && <div className="mt-5">{action}</div>}
  </div>
);
export const ErrorState = ({ error, retry }) => (
  <div className="flex flex-col items-center rounded-2xl border border-red-200 bg-red-50 px-6 py-10 text-center">
    <AlertTriangle className="mb-3 h-8 w-8 text-live" />
    <h3 className="font-bold text-ink">{error?.status === 404 ? 'Not found' : 'Something went wrong'}</h3>
    <p className="mt-1 max-w-md text-sm text-muted">{error?.message || 'Please try again.'}</p>
    {retry && error?.status !== 404 && <Button className="mt-4" variant="secondary" icon={RotateCw} onClick={retry}>Try again</Button>}
  </div>
);

/** Numbers count up from 0 when they first appear. Anything else is shown as it is. */
export function CountUp({ value, duration = 800 }) {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : null;
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (n === null) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setShown(n); return undefined; }
    const start = performance.now(), a = from.current;
    let raf;
    const tick = t => {
      const p = Math.min(1, (t - start) / duration), e = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(a + (n - a) * e));
      if (p < 1) raf = requestAnimationFrame(tick); else from.current = n;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [n, duration]);
  return n === null ? value : shown;
}

export const StatCard = ({ icon: Icon, label, value, tone = 'blue', hint, to }) => {
  const colors = { blue: 'bg-accent-100 text-accent', green: 'bg-emerald-50 text-emerald-600', red: 'bg-red-50 text-live', amber: 'bg-amber-50 text-amber-600', navy: 'bg-navy-900 text-white' };
  return (
    <Card className="lift group flex items-center gap-4 p-4">
      <span className={cx('flex h-12 w-12 shrink-0 items-center justify-center rounded-xl transition duration-300 group-hover:rotate-6 group-hover:scale-110', colors[tone])}><Icon className="h-6 w-6" /></span>
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
        <p className="text-2xl font-extrabold leading-tight text-ink"><CountUp value={value} /></p>
        {hint && <p className="truncate text-xs text-muted">{hint}</p>}
      </div>
    </Card>
  );
};

export const ProgressBar = ({ value, tone = 'accent', label }) => (
  <div role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label={label} className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
    <div className={cx('h-full rounded-full transition-all duration-700 ease-out', tone === 'neon' ? 'bg-neon' : 'bg-accent')} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
  </div>
);

const AV_COLORS = ['bg-blue-600', 'bg-emerald-600', 'bg-violet-600', 'bg-rose-600', 'bg-amber-600', 'bg-cyan-600', 'bg-fuchsia-600', 'bg-indigo-600'];
export function Avatar({ name, src, size = 'md', className }) {
  const dim = { xs: 'h-6 w-6 text-[11px]', sm: 'h-8 w-8 text-xs', md: 'h-10 w-10 text-sm', lg: 'h-14 w-14 text-lg', xl: 'h-20 w-20 text-2xl' }[size];
  if (src) return <img src={src} alt="" className={cx('shrink-0 rounded-xl bg-[#fff] object-cover', dim, className)} />;
  const color = AV_COLORS[[...String(name)].reduce((a, c) => a + c.charCodeAt(0), 0) % AV_COLORS.length];
  return <span aria-hidden className={cx('inline-flex shrink-0 items-center justify-center rounded-xl font-bold text-white', color, dim, className)}>{initials(name)}</span>;
}
