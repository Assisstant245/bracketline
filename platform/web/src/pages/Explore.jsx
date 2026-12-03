import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CalendarClock, ClipboardCheck, Radio, Search, Trophy, Users } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync, useDebounced, useDocumentTitle } from '../lib/hooks';
import { useLiveBoard } from '../lib/live';
import { SPORTS } from '../lib/format';
import { CountUp, EmptyState, ErrorState, Skeleton, cx } from '../components/ui';
import { HeroMatch } from '../components/MatchDay';
import LiveMatchCard from '../components/LiveMatchCard';
import TournamentCard from '../components/TournamentCard';

const STATUS = [['', 'All'], ['ongoing', 'Ongoing'], ['registration_open', 'Registration open'], ['upcoming', 'Upcoming'], ['completed', 'Completed']];
const STEPS = [
  [Users, 'Register your team', 'Create a team, add players and apply to any tournament that is open.'],
  [ClipboardCheck, 'Get approved', 'The organizer reviews your team. You get a notification with the decision.'],
  [Radio, 'Follow it live', 'Every goal, wicket and point shows up here in real time.'],
];
const H2 = 'font-display mb-5 flex items-center gap-3 text-4xl uppercase text-ink';

/** Public home: live matches, upcoming matches and every public tournament. No account needed. */
export default function Explore() {
  useDocumentTitle('Explore tournaments');
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [sport, setSport] = useState('');
  const live = useAsync(() => api('/public/live', { auth: false }), []);
  const upcoming = useAsync(() => api('/public/upcoming', { auth: false }), []);
  const list = useAsync(() => {
    const p = new URLSearchParams();
    if (q.trim()) p.set('q', q.trim());
    if (status) p.set('status', status);
    if (sport) p.set('sport', sport);
    return api(`/public/tournaments?${p}`, { auth: false });
  }, [q, status, sport]);

  const refresh = useDebounced(() => { live.reload({ silent: true }); upcoming.reload({ silent: true }); list.reload({ silent: true }); }, 500);
  useLiveBoard({ onMatch: refresh, onChange: refresh });

  const liveMatches = live.data?.matches || [];
  const upcomingAll = upcoming.data?.matches || [];
  const upcomingMatches = upcomingAll.slice(0, 6);
  const featured = liveMatches[0] || upcomingMatches[0];
  const chip = on => cx('shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-base font-semibold transition duration-200', on ? 'bg-[#fff] text-red-600 shadow-lg shadow-black/30' : 'bg-white/10 text-white hover:bg-white/20');
  const stats = [['Live now', liveMatches.length], ['Coming up', upcomingAll.length], ['Tournaments', list.data?.tournaments.length ?? 0]];

  return (
    <>
      <section className="md-bg relative overflow-hidden text-white">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-orange-400/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 left-10 h-72 w-72 rounded-full bg-red-900/40 blur-3xl" />
        {['⚽', '🏏', '🏀', '🎾'].map((e, i) => (
          <span key={e} aria-hidden className="pointer-events-none absolute hidden animate-float select-none text-4xl opacity-30 md:block" style={{ left: `${8 + i * 22}%`, top: i % 2 ? '12%' : '72%', animationDelay: `${i * 0.6}s` }}>{e}</span>
        ))}
        <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:gap-14 lg:px-8 lg:py-20">
          <div>
            <span className="inline-flex animate-fade-up items-center gap-2 rounded-full bg-white/15 px-4 py-1.5 text-sm font-semibold uppercase tracking-widest backdrop-blur">
              <span className="h-2 w-2 animate-pulse-live rounded-full bg-orange-300" />{liveMatches.length ? `${liveMatches.length} live now` : 'Match day'}
            </span>
            <h1 className="font-display mt-5 animate-fade-up text-5xl uppercase leading-[.95] sm:text-7xl">Follow every<br />match, <span className="text-orange-300">live.</span></h1>
            <p className="mt-5 max-w-md text-xl text-white/80">Brackets, schedules and scores for school, college and club tournaments. No account needed to watch.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link to="/live" className="inline-flex h-12 items-center gap-2 rounded-full bg-[#fff] px-6 text-base font-bold text-red-600 shadow-xl shadow-black/30 transition hover:-translate-y-0.5 hover:scale-105"><Radio className="h-4 w-4" />Watch live</Link>
              <Link to="/login?mode=register" className="inline-flex h-12 items-center gap-2 rounded-full bg-black/30 px-6 text-base font-bold text-white ring-1 ring-white/30 backdrop-blur transition hover:bg-black/50">Register your team<ArrowRight className="h-4 w-4" /></Link>
            </div>
            <dl className="mt-10 grid max-w-md grid-cols-3 gap-3">
              {stats.map(([k, v]) => (
                <div key={k} className="min-w-0 rounded-2xl bg-black/25 px-3 py-3 ring-1 sm:px-4 ring-white/10 backdrop-blur-sm">
                  <dd className="font-display text-4xl leading-none"><CountUp value={v} /></dd>
                  <dt className="mt-1 text-xs uppercase tracking-wide text-white/60 sm:text-sm sm:tracking-wider">{k}</dt>
                </div>
              ))}
            </dl>
          </div>
          <div className="mx-auto w-full max-w-md animate-fade-up lg:max-w-none">
            {featured ? <HeroMatch m={featured} onClick={() => nav(`/tournaments/${featured.tournamentSlug}`)} /> : (
              <div className="rounded-[2rem] bg-black/25 p-10 text-center ring-1 ring-white/10 backdrop-blur-sm">
                <p className="animate-float text-7xl">⚽</p>
                <p className="font-display mt-4 text-2xl uppercase">Next match starts here</p>
                <p className="mt-2 text-base text-white/70">Scores appear the moment a scorekeeper saves them.</p>
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        {liveMatches.length > 1 && (
          <section className="mb-12">
            <h2 className={H2}><Radio className="h-6 w-6 text-live" />Live now</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{liveMatches.slice(1).map(m => <LiveMatchCard key={m.id} m={m} to={`/tournaments/${m.tournamentSlug}`} />)}</div>
          </section>
        )}

        {upcomingMatches.length > 0 && (
          <section className="mb-12">
            <h2 className={H2}><CalendarClock className="h-6 w-6 text-accent" />Coming up</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {upcomingMatches.map(m => <LiveMatchCard key={m.id} m={m} to={`/tournaments/${m.tournamentSlug}`} />)}
            </div>
          </section>
        )}

        <section>
          <h2 className={H2}><Trophy className="h-6 w-6 text-accent" />Tournaments</h2>
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input aria-label="Search tournaments" placeholder="Search tournaments or games" value={q} onChange={e => setQ(e.target.value)}
              className="h-12 w-full rounded-full border border-line bg-white pl-11 pr-5 text-base text-ink shadow-card transition placeholder:text-slate-400 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30" />
          </div>
          <div role="group" aria-label="Sport" className="scroll-thin -mx-4 mb-2 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
            <button onClick={() => setSport('')} className={chip(!sport)}>All sports</button>
            {SPORTS.map(s => <button key={s.value} onClick={() => setSport(sport === s.value ? '' : s.value)} className={chip(sport === s.value)}>{s.emoji} {s.label}</button>)}
          </div>
          <div role="group" aria-label="Status" className="scroll-thin -mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
            {STATUS.map(([v, l]) => (
              <button key={v} onClick={() => setStatus(v)} className={cx('shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-semibold transition', status === v ? 'border-accent bg-accent/15 text-orange-300' : 'border-line text-muted hover:border-slate-300 hover:text-ink')}>{l}</button>
            ))}
          </div>
          {list.error ? <ErrorState error={list.error} retry={list.reload} />
            : list.loading && !list.data ? <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map(i => <Skeleton key={i} className="h-64" />)}</div>
            : list.data.tournaments.length === 0 ? <EmptyState icon={Trophy} title="No tournaments found" text="Try a different search or filter, or sign in to create the first one." action={<Link to="/login?mode=register" className="text-base font-semibold text-accent hover:underline">Create an account</Link>} />
            : <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{list.data.tournaments.map(t => <TournamentCard key={t.id} t={t} to={`/tournaments/${t.slug}`} />)}</div>}
        </section>

        <section className="mt-16">
          <h2 className="font-display mb-6 text-center text-4xl uppercase text-ink">How it works</h2>
          <div className="grid gap-4 md:grid-cols-3">
            {STEPS.map(([Icon, t, d], i) => (
              <div key={t} className="lift animate-fade-up rounded-3xl border border-line bg-white p-6 text-center">
                <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-red-600 text-white shadow-lg shadow-red-900/40"><Icon className="h-7 w-7" /></span>
                <p className="font-display text-xl uppercase text-ink"><span className="mr-2 text-accent">{i + 1}</span>{t}</p>
                <p className="mt-2 text-base text-muted">{d}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="md-bg relative mt-16 overflow-hidden rounded-[2rem] px-6 py-12 text-center text-white shadow-2xl shadow-red-950/30">
          <h2 className="font-display text-4xl uppercase sm:text-5xl">Run your own tournament</h2>
          <p className="mx-auto mt-3 max-w-md text-white/80">Brackets, scheduling, scorekeepers and a public page, set up in minutes.</p>
          <Link to="/login?mode=register" className="mt-6 inline-flex h-12 items-center gap-2 rounded-full bg-[#fff] px-7 text-base font-bold text-red-600 shadow-xl shadow-black/30 transition hover:scale-105">Get started<ArrowRight className="h-4 w-4" /></Link>
        </section>
      </div>
    </>
  );
}
