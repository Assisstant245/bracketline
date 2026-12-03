import { useMemo } from 'react';
import { ChevronLeft, ChevronRight, Radio, MapPin } from 'lucide-react';
import { Avatar, cx } from './ui';
import { liveDetail, sideScore, sportMeta, fmtTime } from '../lib/format';

/* "Match day" look: red-to-black gradient, condensed display type, glass cards. */

const DAY = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
export const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** Month header with arrows and a week of days; the chosen day is a white bubble. */
export function WeekStrip({ anchor, onAnchor, selected, onSelect }) {
  const days = useMemo(() => {
    const start = new Date(anchor); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - start.getDay());
    return Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  }, [anchor]);
  const shift = n => { const d = new Date(anchor); d.setDate(d.getDate() + n); onAnchor(d); };
  const today = new Date();
  return (
    <div>
      <div className="flex items-center justify-between">
        <button onClick={() => shift(-7)} aria-label="Previous week" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"><ChevronLeft className="h-5 w-5" /></button>
        <p className="text-lg font-semibold text-white">{days[3].toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</p>
        <button onClick={() => shift(7)} aria-label="Next week" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"><ChevronRight className="h-5 w-5" /></button>
      </div>
      <div className="mt-4 grid grid-cols-7 gap-1">
        {days.map(d => {
          const active = selected && sameDay(d, selected);
          return (
            <button key={d.toISOString()} onClick={() => onSelect(active ? null : d)} aria-pressed={!!active} aria-label={d.toDateString()}
              className={cx('flex flex-col items-center gap-1.5 rounded-full py-2 transition duration-300', active ? 'bg-white/20 shadow-lg shadow-black/20' : 'hover:bg-white/10')}>
              <span className={cx('text-sm font-medium', active ? 'text-white' : 'text-white/70')}>{DAY[d.getDay()]}</span>
              <span className={cx('flex h-9 w-9 items-center justify-center rounded-full text-base font-semibold transition duration-300', active ? 'scale-105 bg-[#fff] text-red-600' : 'text-white', !active && sameDay(d, today) && 'ring-1 ring-white/60')}>{d.getDate()}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const score = (sport, m, side, has) => (has ? sideScore(sport, m, side) : '–');

/** Big featured match: sport backdrop, floating LIVE pill, huge score, details underneath. */
export function HeroMatch({ m, sport: sportProp, onClick }) {
  const sport = sportProp || m.sport;
  const live = m.status === 'live' || m.status === 'paused';
  const has = m.status !== 'upcoming';
  const s1 = score(sport, m, 1, has && m.p1?.id), s2 = score(sport, m, 2, has && m.p2?.id);
  const long = String(s1).length + String(s2).length > 6;
  const detail = live ? liveDetail(sport, m) : m.status === 'completed' ? 'Full time' : m.scheduledAt ? fmtTime(m.scheduledAt) : 'Not scheduled';
  return (
    <div className="relative pt-5">
      <span className={cx('absolute left-1/2 top-0 z-10 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-black/30', live ? 'bg-orange-500' : 'bg-white/20 backdrop-blur')}>
        {live && <Radio className="h-4 w-4 animate-pulse-live" />}{live ? `Live${detail ? ` ${detail}` : ''}` : detail}
      </span>
      <button onClick={onClick} disabled={!onClick}
        className={cx('lift group relative block w-full overflow-hidden rounded-[2rem] bg-gradient-to-br from-orange-500 via-red-600 to-red-800 p-5 pt-10 text-left text-white shadow-2xl shadow-black/40', !onClick && 'cursor-default')}>
        <span aria-hidden className="pointer-events-none absolute -right-6 -top-4 select-none text-[11rem] leading-none opacity-[.12] transition duration-700 group-hover:rotate-12 group-hover:scale-110">{sportMeta(sport).emoji}</span>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
        <div className="relative">
          <p className="mb-5 truncate text-center text-xs font-semibold uppercase tracking-widest text-white/70">{m.tournamentName ? `${m.tournamentName} · ` : ''}{m.roundName}</p>
          {(() => {
            const sc = <p key={`${s1}-${s2}`} className={cx('font-display shrink-0 animate-pop text-center tabular-nums leading-none tracking-tight drop-shadow-lg', long ? 'mb-5 text-5xl sm:text-6xl' : 'text-6xl sm:text-7xl')}>{s1}<span className="mx-1 text-white/60">:</span>{s2}</p>;
            return (<>
              {long && sc}
              <div className="flex items-center justify-between gap-3">
                <Team slot={m.p1} />
                {!long && sc}
                <Team slot={m.p2} right />
              </div>
            </>);
          })()}
          <div className="mt-6 grid grid-cols-3 gap-2 text-center">
            <Fact label="Stage" value={m.roundName || '–'} />
            <Fact label="Status" value={live ? 'In play' : m.status === 'completed' ? 'Finished' : m.status === 'cancelled' ? 'Cancelled' : 'Upcoming'} />
            <Fact label="Venue" value={m.venue || '–'} icon={m.venue ? MapPin : null} />
          </div>
        </div>
      </button>
    </div>
  );
}
const Team = ({ slot, right }) => (
  <div className={cx('flex min-w-0 flex-1 flex-col items-center gap-2 text-center', right && 'order-last')}>
    <Avatar name={slot?.name || '?'} src={slot?.logoUrl} size="lg" className="!rounded-full border-2 border-white/30 bg-white/10 shadow-lg" />
    <span className="line-clamp-2 text-base font-bold leading-tight sm:text-lg">{slot?.bye ? 'BYE' : slot?.name || 'TBD'}</span>
  </div>
);
const Fact = ({ label, value, icon: Icon }) => (
  <div className="min-w-0 rounded-2xl bg-black/20 px-2 py-2.5 backdrop-blur-sm">
    <p className="text-xs uppercase tracking-wider text-white/60">{label}</p>
    <p className="mt-0.5 flex items-center justify-center gap-1 truncate text-sm font-bold">{Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}<span className="truncate">{value}</span></p>
  </div>
);

/** One match as a glass row: logos, names, time or score. */
export function MatchRow({ m, onClick, to, as: Wrap }) {
  const sport = m.sport;
  const live = m.status === 'live' || m.status === 'paused';
  const has = m.status !== 'upcoming' && m.status !== 'cancelled';
  const Tag = onClick ? 'button' : Wrap || 'div';
  return (
    <Tag {...(to ? { to } : {})} {...(onClick ? { onClick, type: 'button' } : {})}
      className="lift animate-fade-up group flex w-full items-center gap-3 rounded-3xl bg-white/[.07] px-4 py-3.5 text-left text-white ring-1 ring-white/10 backdrop-blur-sm hover:bg-white/[.12]">
      <span className="flex shrink-0 items-center -space-x-2">
        <Avatar name={m.p1?.name || '?'} src={m.p1?.logoUrl} size="md" className="!rounded-full border-2 border-red-950 bg-white/10" />
        <Avatar name={m.p2?.name || '?'} src={m.p2?.logoUrl} size="md" className="!rounded-full border-2 border-red-950 bg-white/10" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold">{m.p1?.name || 'TBD'} <span className="font-normal text-white/50">vs</span> {m.p2?.name || 'TBD'}</span>
        <span className="block truncate text-xs text-white/60">{m.tournamentName ? `${m.tournamentName} · ` : ''}{m.roundName}</span>
      </span>
      <span className="shrink-0 text-right">
        {has ? <span className="font-display block text-2xl tabular-nums leading-none">{sideScore(sport, m, 1)}<span className="mx-0.5 text-white/40">:</span>{sideScore(sport, m, 2)}</span>
          : <span className="block text-sm font-bold">{m.status === 'cancelled' ? 'Cancelled' : m.scheduledAt ? fmtTime(m.scheduledAt) : 'TBD'}</span>}
        <span className={cx('mt-1 inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide', live ? 'text-orange-300' : 'text-white/50')}>
          {live && <span className="h-1.5 w-1.5 animate-pulse-live rounded-full bg-orange-400" />}{live ? 'Live' : m.status === 'completed' ? 'Final' : m.status === 'cancelled' ? '' : 'Soon'}
        </span>
      </span>
    </Tag>
  );
}

/** Red page banner used at the top of account pages: big title, subtitle, actions and optional extra content. */
export function Hero({ eyebrow, title, subtitle, actions, children }) {
  return (
    <section className="md-bg -mx-4 -mt-6 mb-8 overflow-hidden rounded-b-[2rem] px-4 pb-8 pt-8 text-white shadow-2xl shadow-red-950/30 sm:mx-0 sm:mt-0 sm:rounded-[2rem] sm:px-8 sm:pt-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          {eyebrow && <p className="text-sm font-semibold uppercase tracking-widest text-white/70">{eyebrow}</p>}
          <h1 className="font-display animate-fade-up text-5xl uppercase leading-none sm:text-6xl">{title}</h1>
          {subtitle && <p className="mt-2 text-lg text-white/80">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

/** Pill buttons for use on the red banner. */
export const HeroButton = ({ solid, icon: Icon, children, className, ...p }) => (
  <button type="button" {...p} className={cx('inline-flex h-12 items-center gap-2 rounded-full px-6 text-base font-bold transition duration-200 disabled:opacity-50',
    solid ? 'bg-[#fff] text-red-600 shadow-xl shadow-black/30 hover:-translate-y-0.5 hover:scale-105' : 'bg-black/30 text-white ring-1 ring-white/30 backdrop-blur hover:bg-black/50', className)}>
    {Icon && <Icon className="h-4 w-4" />}{children}
  </button>
);
