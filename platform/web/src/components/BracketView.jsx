import { Clock, Trophy } from 'lucide-react';
import { cx, MatchStatusBadge } from './ui';
import { fmtDateTime, sideScore } from '../lib/format';

/** One side of a match card. */
function Row({ slot, score, won, lost, showScore }) {
  const bye = slot?.bye;
  return (
    <div className={cx('flex items-center gap-2 px-3 py-2', won && 'bg-emerald-50/70', lost && 'opacity-60')}>
      <span className={cx('w-4 shrink-0 text-center text-xs font-bold', slot && !bye ? 'text-muted' : 'text-transparent')}>{slot?.seed ?? '·'}</span>
      <span className={cx('min-w-0 flex-1 truncate text-sm', bye ? 'italic text-slate-400' : !slot ? 'italic text-slate-400' : won ? 'font-bold text-ink' : 'font-medium text-ink')}>
        {bye ? 'BYE' : slot ? slot.name : 'TBD'}
      </span>
      {showScore && !bye && slot && <span className={cx('min-w-7 shrink-0 text-right text-base font-extrabold tabular-nums', won ? 'text-emerald-600' : 'text-ink')}>{score}</span>}
      {won && <Trophy className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-label="Winner" />}
    </div>
  );
}

export function MatchCard({ m, onSelect, sport }) {
  const live = m.status === 'live' || m.status === 'paused';
  // booleans only: a bare `0 && <span>` would print a stray "0"
  const showScore = !m.isBye && !!(m.p1?.id && m.p2?.id) && (m.status !== 'upcoming' || m.score1 > 0 || m.score2 > 0);
  const clickable = !!onSelect && !m.isBye && m.status !== 'cancelled';
  const Tag = clickable ? 'button' : 'div';
  return (
    <Tag type={clickable ? 'button' : undefined} onClick={clickable ? () => onSelect(m) : undefined}
      className={cx('block w-full overflow-hidden rounded-xl border bg-white text-left shadow-sm transition',
        live ? 'border-live ring-2 ring-live/20' : 'border-line', clickable && 'hover:border-accent hover:shadow-md focus-visible:border-accent', m.isBye && 'opacity-60', m.status === 'cancelled' && 'border-dashed opacity-60')}>
      <div className="flex items-center justify-between gap-2 border-b border-line bg-slate-50 px-3 py-1">
        <span className="truncate text-[11px] font-bold uppercase tracking-wider text-muted">{m.side === 'GF' ? m.roundName : `${m.side}${m.round} · ${m.pos + 1}`}</span>
        {m.isBye ? <span className="text-[11px] font-bold text-slate-400">BYE</span>
          : m.status === 'cancelled' ? <span className="text-[11px] font-bold text-slate-400">{m.cancelReason ? 'CANCELLED' : 'IF NEEDED'}</span>
          : m.status === 'completed' ? <span className="text-[11px] font-bold text-emerald-600">FINAL</span>
          : live ? <MatchStatusBadge status={m.status} />
          : m.scheduledAt ? <span className="flex items-center gap-1 text-[11px] font-semibold text-accent"><Clock className="h-3 w-3" />{fmtDateTime(m.scheduledAt)}</span> : null}
      </div>
      <Row slot={m.p1} score={sideScore(sport, m, 1)} won={m.winnerSlot === 1} lost={m.winnerSlot === 2} showScore={showScore} />
      <div className="border-t border-line" />
      <Row slot={m.p2} score={sideScore(sport, m, 2)} won={m.winnerSlot === 2} lost={m.winnerSlot === 1} showScore={showScore} />
    </Tag>
  );
}

/** A column of matches with the connector lines to the next round. */
function Column({ title, matches, hasPrev, hasNext, join, onSelect, sport }) {
  return (
    <div className="flex w-56 shrink-0 flex-col">
      <h4 className="mb-2 truncate text-center text-xs font-bold uppercase tracking-wider text-muted">{title}</h4>
      <div className="flex flex-1 flex-col">
        {matches.map((m, i) => (
          <div key={m.key} className="relative flex flex-1 items-center py-1.5">
            {hasPrev && <span className="absolute -left-7 top-1/2 h-px w-7 bg-slate-300" />}
            <MatchCard m={m} onSelect={onSelect} sport={sport} />
            {hasNext && <span className="absolute -right-7 top-1/2 h-px w-7 bg-slate-300" />}
            {hasNext && join === 'pair' && <span className={cx('absolute -right-7 w-px bg-slate-300', i % 2 === 0 ? 'bottom-0 top-1/2' : 'bottom-1/2 top-0')} />}
          </div>
        ))}
      </div>
    </div>
  );
}

function Rounds({ rounds, onSelect, sport }) {
  return (
    <div className="scroll-thin overflow-x-auto rounded-2xl border border-line bg-white p-5 shadow-card">
      <div className="flex min-w-max items-stretch gap-14">
        {rounds.map((r, i) => {
          const next = rounds[i + 1];
          const join = next ? (next.matches.length * 2 === r.matches.length ? 'pair' : 'straight') : null;
          return <Column key={r.title + i} title={r.title} matches={r.matches} hasPrev={i > 0} hasNext={!!next} join={join} onSelect={onSelect} sport={sport} />;
        })}
      </div>
    </div>
  );
}

const groupRounds = (matches, side) => {
  const by = new Map();
  for (const m of matches.filter(x => x.side === side)) {
    if (!by.has(m.round)) by.set(m.round, []);
    by.get(m.round).push(m);
  }
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([, ms]) => ({ title: ms[0].roundName, matches: ms.sort((a, b) => a.pos - b.pos) }));
};

export default function BracketView({ matches, format, onSelect, sport }) {
  const winners = groupRounds(matches, 'W');
  const double = format === 'double';
  const losers = double ? groupRounds(matches, 'L') : [];
  const gf = matches.filter(m => m.side === 'GF').sort((a, b) => a.round - b.round);
  return (
    <div className="space-y-8">
      <section>
        {double && <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-ink">Winners bracket</h3>}
        <Rounds rounds={winners} onSelect={onSelect} sport={sport} />
      </section>
      {double && losers.length > 0 && (
        <section>
          <h3 className="mb-1 text-sm font-bold uppercase tracking-wide text-ink">Losers bracket</h3>
          <p className="mb-3 text-xs text-muted">One more loss and a team is out.</p>
          <Rounds rounds={losers} onSelect={onSelect} sport={sport} />
        </section>
      )}
      {double && gf.length > 0 && (
        <section>
          <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-ink">Grand final</h3>
          <div className="flex flex-wrap items-start gap-5 rounded-2xl border border-line bg-white p-5 shadow-card">
            {gf.map(m => (
              <div key={m.key} className="w-56">
                <h4 className="mb-2 text-center text-xs font-bold uppercase tracking-wider text-muted">{m.roundName}</h4>
                <MatchCard m={m} onSelect={onSelect} sport={sport} />
                {m.round === 2 && <p className="mt-2 text-center text-xs text-muted">Played only if the losers-bracket finalist wins the first grand final.</p>}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
