import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Radio } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useAsync, useDebounced, useDocumentTitle, } from '../lib/hooks';
import { useConnection, useLiveBoard } from '../lib/live';
import { ErrorState, PageLoader, cx } from '../components/ui';
import { HeroMatch, MatchRow, WeekStrip, sameDay } from '../components/MatchDay';
import MatchPanel from '../components/MatchPanel';

/** Live score dashboard: everything being played right now, updated in real time. */
export default function LivePage() {
  useDocumentTitle('Live scores');
  const { user, isOrganizer, isScorekeeper } = useAuth();
  const staff = isOrganizer || isScorekeeper;
  const conn = useConnection();
  const pub = useAsync(() => api('/public/live', { auth: false }), []);
  const mine = useAsync(() => (staff ? api('/dashboard') : Promise.resolve(null)), [staff]);
  const myTournaments = useAsync(() => (isOrganizer ? api('/tournaments?scope=mine') : Promise.resolve({ tournaments: [] })), [isOrganizer]);
  const upcoming = useAsync(() => api('/public/upcoming', { auth: false }), []);
  const [selected, setSelected] = useState(null);
  const [over, setOver] = useState({});
  const [anchor, setAnchor] = useState(() => new Date());
  const [day, setDay] = useState(null);     // instant local patches by match id

  const refresh = useDebounced(() => { pub.reload({ silent: true }); mine.reload({ silent: true }); upcoming.reload({ silent: true }); setOver({}); }, 300);
  useLiveBoard({
    onMatch: match => { setOver(o => ({ ...o, [match.id]: match })); refresh(); },
    onChange: refresh,
  });

  const manageIds = useMemo(() => new Set((myTournaments.data?.tournaments || []).map(t => t.id)), [myTournaments.data]);
  const live = useMemo(() => {
    const by = new Map();
    for (const m of [...(pub.data?.matches || []), ...(mine.data?.liveMatches || [])]) by.set(m.id, m);
    return [...by.values()].map(m => ({ ...m, ...(over[m.id] || {}) })).filter(m => m.status === 'live' || m.status === 'paused');
  }, [pub.data, mine.data, over]);
  const soon = (upcoming.data?.matches || []).slice(0, 8);
  const sel = live.find(m => m.id === selected?.id) || selected;

  if (pub.loading && !pub.data) return <PageLoader />;
  if (pub.error) return <ErrorState error={pub.error} retry={pub.reload} />;
  const canScore = m => manageIds.has(m.tournamentId) || m.scorekeeper?.id === user?.id;
  const [hero, ...otherLive] = live;
  const dayList = (upcoming.data?.matches || []).filter(m => !day || (m.scheduledAt && sameDay(new Date(m.scheduledAt), day)));
  return (
    <>
      <div className="md-bg -mx-4 -mt-6 rounded-b-[2rem] px-4 pb-8 pt-6 text-white shadow-2xl shadow-red-950/30 sm:mx-0 sm:mt-0 sm:rounded-[2rem] sm:px-8 sm:pt-8 lg:-mt-0">
        <div className="mx-auto max-w-3xl">
          <div className="mb-5 flex items-center justify-between gap-3">
            <h1 className="font-display text-4xl uppercase leading-none sm:text-5xl">Live scores</h1>
            <span className={cx('inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold', conn === 'live' ? 'bg-white/15' : 'bg-black/30')}>
              <span className={cx('h-2 w-2 rounded-full', conn === 'live' ? 'animate-pulse-live bg-emerald-300' : 'bg-amber-300')} />{conn === 'live' ? 'Connected' : 'Reconnecting…'}
            </span>
          </div>

          {hero ? <HeroMatch m={hero} onClick={() => setSelected(hero)} /> : (
            <div className="rounded-[2rem] bg-black/25 px-6 py-10 text-center ring-1 ring-white/10 animate-fade-up">
              <span className="mx-auto mb-3 flex h-14 w-14 animate-float items-center justify-center rounded-full bg-white/15"><Radio className="h-7 w-7" /></span>
              <p className="font-display text-2xl uppercase">No match is live right now</p>
              <p className="mx-auto mt-2 max-w-sm text-sm text-white/70">{staff ? 'Open a tournament, start a match, and it appears here with live scoring.' : 'Check the schedule below, or browse tournaments.'}</p>
              <Link to={staff ? '/tournaments' : '/explore'} className="mt-5 inline-flex h-10 items-center rounded-full bg-[#fff] px-5 text-sm font-bold text-red-600 transition hover:scale-105">{staff ? 'Go to tournaments' : 'Explore tournaments'}</Link>
            </div>
          )}
          {hero && canScore(hero) && <p className="mt-3 text-center text-xs font-semibold text-white/70">Tap the card to score it</p>}

          {otherLive.length > 0 && (
            <div className="mt-6 space-y-3">
              <p className="text-sm font-semibold uppercase tracking-widest text-white/60">Also live</p>
              {otherLive.map(m => <MatchRow key={m.id} m={m} onClick={() => setSelected(m)} />)}
            </div>
          )}

          <h2 className="font-display mt-10 mb-4 text-center text-3xl uppercase">Match schedule</h2>
          <WeekStrip anchor={anchor} onAnchor={setAnchor} selected={day} onSelect={setDay} />
          <div className="mt-6 space-y-3">
            {dayList.length ? dayList.map(m => <MatchRow key={m.id} m={m} as={Link} to={`/tournaments/${m.tournamentSlug}`} />) : (
              <div className="rounded-3xl bg-white/[.07] px-5 py-8 text-center ring-1 ring-white/10">
                <p className="font-semibold">{day ? 'No matches on this day' : 'No upcoming matches yet'}</p>
                {day && <button onClick={() => setDay(null)} className="mt-3 rounded-full bg-white/15 px-4 py-2 text-sm font-semibold transition hover:bg-white/25">Show all upcoming</button>}
              </div>
            )}
          </div>
        </div>
      </div>

      {sel && <MatchPanel match={sel} sport={sel.sport} manage={manageIds.has(sel.tournamentId)} canScore={sel.scorekeeper?.id === user?.id} onClose={() => setSelected(null)}
        onChanged={x => { setOver(o => ({ ...o, [x.id]: { ...x, tournamentName: sel.tournamentName, tournamentSlug: sel.tournamentSlug, sport: sel.sport } })); refresh(); }} />}
    </>
  );
}
