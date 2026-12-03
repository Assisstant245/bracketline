import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Bell, Building2, CalendarClock, CheckCircle2, ChevronRight, ClipboardList, Radio, Trophy, Users } from 'lucide-react';
import { timeAgo } from '../lib/format';
import { Avatar, Badge, CountUp, EmptyState, cx } from '../components/ui';
import { HeroMatch } from '../components/MatchDay';
import LiveMatchCard from '../components/LiveMatchCard';
import TournamentCard from '../components/TournamentCard';

const REG_TONE = { pending: 'amber', approved: 'green', rejected: 'red', waitlisted: 'blue', withdrawn: 'slate' };
const REG_LABEL = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected', waitlisted: 'Waitlisted', withdrawn: 'Withdrawn' };
const H2 = 'font-display mb-4 flex items-center gap-3 text-3xl uppercase text-ink';

function Stat({ icon: Icon, label, value, hint, to }) {
  const body = (
    <>
      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15 text-white transition duration-300 group-hover:rotate-6 group-hover:scale-110"><Icon className="h-5 w-5" /></span>
      <p className="font-display mt-3 text-4xl leading-none"><CountUp value={value} /></p>
      <p className="mt-1.5 text-xs font-semibold uppercase tracking-wider text-white/70">{label}</p>
      {hint && <p className="mt-0.5 text-xs font-semibold text-orange-200">{hint}</p>}
    </>
  );
  const cls = 'group lift animate-fade-up block min-w-0 rounded-3xl bg-black/25 p-4 text-left text-white ring-1 ring-white/10 backdrop-blur-sm';
  return to ? <Link to={to} className={cls}>{body}</Link> : <div className={cls}>{body}</div>;
}

function Notifications({ list, unread }) {
  return (
    <div className="animate-fade-up rounded-3xl border border-line bg-white">
      <div className="flex items-center justify-between gap-3 px-5 pt-5">
        <h3 className="font-display flex items-center gap-2 text-2xl uppercase text-ink"><Bell className="h-5 w-5 text-accent" />Notifications{unread ? <span className="rounded-full bg-live px-2 py-0.5 font-sans text-xs font-bold text-white">{unread}</span> : null}</h3>
        <Link to="/notifications" className="text-sm font-semibold text-orange-300 hover:underline">View all</Link>
      </div>
      <div className="p-3">
        {list.length === 0 ? <p className="px-3 py-6 text-center text-base text-muted">Nothing yet. Registration decisions and match updates show up here.</p> : (
          <ul className="space-y-1">
            {list.map(n => (
              <li key={n.id}>
                <Link to={n.link || '/notifications'} className="flex items-start gap-3 rounded-2xl px-3 py-3 transition hover:bg-white/5">
                  <span className={cx('mt-2 h-2.5 w-2.5 shrink-0 rounded-full', n.read ? 'bg-slate-300' : 'animate-pulse-live bg-accent')} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-semibold text-ink">{n.title}</span>
                    <span className="block truncate text-sm text-muted">{n.message}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted">{timeAgo(n.createdAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** Participant / team manager home: next match up front, then registrations, notifications and what to join. */
export default function ParticipantDashboard({ d, name }) {
  const nav = useNavigate();
  const first = name.split(' ')[0];
  const next = d.liveMatches[0] || d.upcomingMatches[0];
  const pend = d.registrations.filter(r => r.status === 'pending').length;
  const hint = d.liveMatches.length ? `${d.liveMatches.length} in play` : undefined;
  return (
    <>
      <section className="md-bg -mx-4 -mt-6 overflow-hidden rounded-b-[2rem] px-4 pb-8 pt-8 text-white shadow-2xl shadow-red-950/30 sm:mx-0 sm:mt-0 sm:rounded-[2rem] sm:px-8 sm:pt-10 lg:pb-10">
        <div className="relative">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm font-semibold uppercase tracking-widest text-white/70">Match day</p>
              <h1 className="font-display animate-fade-up text-5xl uppercase leading-none sm:text-6xl">Hi {first}</h1>
              <p className="mt-2 text-lg text-white/80">Your teams, registrations and matches in one place.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/teams" className="inline-flex h-12 items-center gap-2 rounded-full bg-[#fff] px-6 text-base font-bold text-red-600 shadow-xl shadow-black/30 transition hover:-translate-y-0.5 hover:scale-105"><Users className="h-4 w-4" />My teams</Link>
              <Link to="/tournaments" className="inline-flex h-12 items-center gap-2 rounded-full bg-black/30 px-6 text-base font-bold text-white ring-1 ring-white/30 backdrop-blur transition hover:bg-black/50">Find tournaments<ArrowRight className="h-4 w-4" /></Link>
            </div>
          </div>

          {d.pendingInvitations > 0 && (
            <Link to="/teams" className="mt-5 flex items-center justify-between gap-3 rounded-2xl bg-orange-500 px-5 py-3.5 text-base font-bold text-white shadow-lg shadow-black/30 transition hover:bg-orange-400">
              <span className="flex items-center gap-2"><Bell className="h-5 w-5 animate-pulse-live" />You have {d.pendingInvitations} team {d.pendingInvitations === 1 ? 'invitation' : 'invitations'}</span><ChevronRight className="h-5 w-5" />
            </Link>
          )}

          <div className="mt-7 grid gap-6 lg:grid-cols-[1fr_1.1fr] lg:items-center">
            <div className="grid grid-cols-2 gap-3">
              <Stat icon={Users} label="My teams" value={d.myTeams.length} to="/teams" />
              <Stat icon={ClipboardList} label="Registrations" value={d.registrations.length} hint={pend ? `${pend} pending` : undefined} />
              <Stat icon={Radio} label="Live now" value={d.liveMatches.length} hint={hint} />
              <Stat icon={CalendarClock} label="Upcoming" value={d.upcomingMatches.length} />
            </div>
            {next ? (
              <div>
                <p className="mb-1 text-center text-xs font-bold uppercase tracking-widest text-white/70">{d.liveMatches[0] ? 'Playing now' : 'Your next match'}</p>
                <HeroMatch m={next} onClick={() => nav(`/tournaments/${next.tournamentSlug}`)} />
              </div>
            ) : (
              <div className="animate-fade-up rounded-[2rem] bg-black/25 px-6 py-10 text-center ring-1 ring-white/10 backdrop-blur-sm">
                <p className="animate-float text-6xl">⚽</p>
                <p className="font-display mt-3 text-3xl uppercase">Find your next tournament</p>
                <p className="mx-auto mt-2 max-w-sm text-base text-white/75">{d.openTournaments.length ? `${d.openTournaments.length} tournaments are open for registration right now.` : 'Register your team when a tournament opens.'}</p>
                <Link to="/tournaments" className="mt-5 inline-flex h-12 items-center gap-2 rounded-full bg-[#fff] px-6 text-base font-bold text-red-600 transition hover:scale-105">Browse tournaments<ArrowRight className="h-4 w-4" /></Link>
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="mt-10 grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className={H2}><ClipboardList className="h-6 w-6 text-accent" />My registrations</h2>
          {d.registrations.length === 0
            ? <EmptyState icon={Trophy} title="Not registered yet" text="Find a tournament with open registration and send your team." action={<Link to="/tournaments" className="text-base font-semibold text-accent hover:underline">Browse tournaments</Link>} />
            : (
              <ul className="space-y-3">
                {d.registrations.slice(0, 6).map(r => (
                  <li key={r.id} className="animate-fade-up">
                    <Link to={r.status === 'approved' ? `/tournaments/${r.tournament.slug}` : `/tournaments/${r.tournamentId}/registrations`} className="group lift flex items-center gap-4 rounded-3xl border border-line bg-white p-4">
                      <Avatar name={r.team.name} src={r.team.logoUrl} size="lg" className="!rounded-2xl" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-lg font-bold text-ink">{r.team.name}</span>
                        <span className="block truncate text-sm text-muted">{r.tournament?.name}</span>
                        {r.status === 'rejected' && r.reason && <span className="mt-0.5 block truncate text-sm text-live">{r.reason}</span>}
                      </span>
                      <Badge tone={REG_TONE[r.status]}>{REG_LABEL[r.status]}</Badge>
                      <ChevronRight className="h-5 w-5 shrink-0 text-muted transition group-hover:translate-x-1" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
        </section>
        <section>
          <h2 className="sr-only">Notifications</h2>
          <div className="lg:mt-[3.25rem]"><Notifications list={d.notifications} unread={d.unreadNotifications} /></div>
        </section>
      </div>

      {(d.liveMatches.length > 1 || d.upcomingMatches.length > 0) && (
        <section className="mt-10">
          <h2 className={H2}><CalendarClock className="h-6 w-6 text-accent" />My next matches</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[...d.liveMatches.slice(next === d.liveMatches[0] ? 1 : 0), ...d.upcomingMatches.filter(m => m !== next)].map(m => <LiveMatchCard key={m.id} m={m} to={`/tournaments/${m.tournamentSlug}`} />)}
          </div>
        </section>
      )}

      {d.recentResults.length > 0 && (
        <section className="mt-10">
          <h2 className={H2}><CheckCircle2 className="h-6 w-6 text-emerald-400" />Recent results</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{d.recentResults.map(m => <LiveMatchCard key={m.id} m={m} to={`/tournaments/${m.tournamentSlug}`} />)}</div>
        </section>
      )}

      {d.openTournaments.length > 0 && (
        <section className="mt-10">
          <h2 className={H2}><Trophy className="h-6 w-6 text-accent" />Registration is open</h2>
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{d.openTournaments.slice(0, 3).map(t => <TournamentCard key={t.id} t={t} to={`/tournaments/${t.slug}`} />)}</div>
        </section>
      )}

      {!d.organizerRequestStatus && (
        <section className="md-bg mt-10 flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-[2rem] p-6 text-white shadow-2xl shadow-red-950/30 sm:p-8">
          <div className="flex items-center gap-4">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/15"><Building2 className="h-7 w-7" /></span>
            <div><p className="font-display text-2xl uppercase">Run tournaments for your school or club?</p><p className="text-base text-white/80">Ask for organizer access. An administrator approves it.</p></div>
          </div>
          <Link to="/profile" className="inline-flex h-12 items-center rounded-full bg-[#fff] px-6 text-base font-bold text-red-600 transition hover:scale-105">Request access</Link>
        </section>
      )}
    </>
  );
}
