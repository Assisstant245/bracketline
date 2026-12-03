import { Link } from 'react-router-dom';
import { Clock, MapPin, Radio } from 'lucide-react';
import { Avatar, MatchStatusBadge, cx } from './ui';
import { fmtDateTime, fmtTime, liveDetail, sideScore, sportMeta } from '../lib/format';

const isLive = m => m.status === 'live' || m.status === 'paused';

/** Scoreboard card: two teams facing each other with a big score between them. */
export default function LiveMatchCard({ m, to, onClick, footer, className, sport: sportProp }) {
  const sport = sportProp || m.sport;
  const live = isLive(m);
  const done = m.status === 'completed';
  const has = m.status !== 'upcoming' && m.status !== 'cancelled';
  const detail = live ? liveDetail(sport, m) : '';
  const s1 = has && m.p1?.id ? String(sideScore(sport, m, 1)) : '–';
  const s2 = has && m.p2?.id ? String(sideScore(sport, m, 2)) : '–';
  const long = s1.length + s2.length > 6;
  const Wrap = onClick ? 'button' : to ? Link : 'div';
  const Team = ({ slot, won, lost }) => (
    <div className="flex min-w-0 flex-col items-center gap-2 text-center">
      <Avatar name={slot?.name || '?'} src={slot?.logoUrl} size="lg" className={cx('!rounded-full ring-2 transition duration-300 group-hover:scale-105', won ? 'ring-neon' : 'ring-white/10', lost && 'opacity-60')} />
      <span className={cx('line-clamp-2 text-lg font-bold leading-tight', won ? 'text-ink' : lost ? 'text-muted' : 'text-slate-700', !slot && 'italic text-slate-400')}>{slot?.bye ? 'BYE' : slot?.name || 'TBD'}</span>
    </div>
  );
  return (
    <Wrap {...(to ? { to } : {})} {...(onClick ? { onClick, type: 'button' } : {})}
      className={cx('group lift animate-fade-up relative block w-full overflow-hidden rounded-3xl border bg-white p-5 text-left', live ? 'animate-glow border-live/60' : 'border-line', className)}>
      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: live ? 'radial-gradient(320px 180px at 50% 0%, rgb(255 59 36 / .28), transparent 70%)' : 'radial-gradient(320px 160px at 50% 0%, rgb(255 255 255 / .05), transparent 70%)' }} />
      <span aria-hidden className="pointer-events-none absolute -bottom-5 -right-3 select-none text-[7rem] leading-none opacity-[.07]">{sportMeta(sport).emoji}</span>

      <div className="relative mb-4 flex items-center justify-between gap-3">
        <span className="min-w-0 line-clamp-2 text-sm font-semibold uppercase leading-snug tracking-wider text-muted">
          <span aria-hidden>{sportMeta(sport).emoji}</span> {m.tournamentName ? `${m.tournamentName} · ` : ''}{m.roundName}
        </span>
        <MatchStatusBadge status={m.status} />
      </div>

      {(() => {
        const mid = (
          <div className={cx('flex flex-col items-center', long ? 'mb-4' : 'min-w-[5.5rem] pt-2')}>
            {has ? (
              <p key={`${s1}-${s2}`} className={cx('font-display animate-pop whitespace-nowrap tabular-nums leading-none text-ink', long ? 'text-4xl' : 'text-5xl')}>{s1}<span className="mx-1 text-accent">:</span>{s2}</p>
            ) : (
              <>
                <p className="font-display text-4xl leading-none text-white/30">VS</p>
                {m.status === 'upcoming' && m.scheduledAt && <p className="mt-2 rounded-full bg-white/10 px-3 py-1 text-base font-bold text-ink">{fmtTime(m.scheduledAt)}</p>}
              </>
            )}
            {done && <p className="mt-2 text-sm font-bold uppercase tracking-widest text-emerald-400">Full time</p>}
          </div>
        );
        return (
          <div className="relative">
            {long && mid}
            <div className={cx('grid items-start gap-2', long ? 'grid-cols-2' : 'grid-cols-[1fr_auto_1fr]')}>
              <Team slot={m.p1} won={done && m.winnerSlot === 1} lost={done && m.winnerSlot === 2} />
              {!long && mid}
              <Team slot={m.p2} won={done && m.winnerSlot === 2} lost={done && m.winnerSlot === 1} />
            </div>
          </div>
        );
      })()}

      {detail && <p className="relative mt-4 flex items-center justify-center gap-2 rounded-xl bg-live/15 px-3 py-2 text-base font-bold text-live"><Radio className="h-4 w-4 animate-pulse-live" />{detail}</p>}
      {m.status === 'cancelled' && <p className="relative mt-4 text-center text-base font-semibold text-slate-500">Cancelled{m.cancelReason ? `: ${m.cancelReason}` : ''}</p>}
      {(m.scheduledAt || m.venue || footer) && (
        <div className="relative mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 border-t border-line pt-4 text-base text-muted">
          {m.scheduledAt && <span className="flex items-center gap-1.5"><Clock className="h-4 w-4" />{fmtDateTime(m.scheduledAt)}</span>}
          {m.venue && <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4" />{m.venue}</span>}
          {footer}
        </div>
      )}
    </Wrap>
  );
}
