import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Trophy, Activity, CheckCircle2, Users, CalendarClock, Radio, Plus, ArrowRight, ClipboardList, Bell, Building2, UserRound, Zap } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useAsync, useDebounced, useDocumentTitle } from '../lib/hooks';
import { useLiveBoard } from '../lib/live';
import { fmtDateTime, timeAgo } from '../lib/format';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, PageHeader, PageLoader, StatCard } from '../components/ui';
import LiveMatchCard from '../components/LiveMatchCard';
import TournamentCard from '../components/TournamentCard';
import MatchPanel from '../components/MatchPanel';
import ParticipantDashboard from './ParticipantDashboard';

const ACTIVITY_ICON = { tournament: Trophy, bracket: Activity, registration: Users, match: Radio, schedule: CalendarClock, champion: Trophy, seeding: ClipboardList };

export default function Dashboard() {
  useDocumentTitle('Dashboard');
  const { user, isOrganizer, isScorekeeper } = useAuth();
  const { data, error, loading, reload } = useAsync(() => api('/dashboard'), []);
  const refresh = useDebounced(() => reload({ silent: true }), 400);
  useLiveBoard({ onMatch: refresh, onChange: refresh });

  if (loading && !data) return <PageLoader />;
  if (error) return <ErrorState error={error} retry={reload} />;
  return isOrganizer ? <OrganizerView d={data} name={user.name} /> : isScorekeeper ? <ScorekeeperView d={data} name={user.name} /> : <ParticipantDashboard d={data} name={user.name} />;
}

function OrganizerView({ d, name }) {
  const t = d.totals;
  return (
    <>
      <PageHeader title={`Welcome back, ${name.split(' ')[0]}`} subtitle="Here is what is happening across your tournaments."
        actions={<Button as={Link} to="/tournaments/new" icon={Plus}>Create tournament</Button>} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard icon={Trophy} label="Total tournaments" value={t.tournaments} tone="navy" />
        <StatCard icon={Activity} label="Active tournaments" value={t.active} tone="green" hint={`${t.completed} completed`} />
        <StatCard icon={ClipboardList} label="Pending registrations" value={t.pendingRegistrations} tone="amber" hint={t.pendingRegistrations ? 'Waiting for your decision' : 'All reviewed'} />
        <StatCard icon={Users} label="Approved teams" value={t.teams} tone="navy" hint={`${t.players} players`} />
        <StatCard icon={CalendarClock} label="Upcoming matches" value={t.upcomingMatches} tone="blue" />
        <StatCard icon={Radio} label="Live right now" value={t.liveMatches} tone="red" hint={t.liveMatches ? 'Matches in progress' : 'Nothing live'} />
      </div>

      {d.pendingRegistrations?.length > 0 && (
        <Card className="mt-8 border-amber-300">
          <CardHeader title={`Registrations to review (${t.pendingRegistrations})`} subtitle="Approve, reject or waitlist teams that applied." />
          <ul className="divide-y divide-line">
            {d.pendingRegistrations.map(r => (
              <li key={r.id}><Link to={`/tournaments/${r.tournamentId}/registrations`} className="flex items-center justify-between gap-4 px-5 py-3 hover:bg-slate-50">
                <span className="min-w-0"><span className="block truncate text-sm font-bold text-ink">{r.teamName}</span><span className="block truncate text-xs text-muted">{r.tournamentName} · {timeAgo(r.createdAt)}</span></span>
                <Badge tone="amber">Review</Badge></Link></li>
            ))}
          </ul>
        </Card>
      )}

      <div className="mt-8 grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card>
            <CardHeader title="Live matches" subtitle="Updated in real time" action={<Button as={Link} to="/live" variant="ghost" size="sm">Open live scores <ArrowRight className="h-4 w-4" /></Button>} />
            <div className="p-5">
              {d.liveMatches.length === 0
                ? <EmptyState icon={Radio} title="No match is live" text="When you start a match it shows up here with its score." />
                : <div className="grid gap-4 md:grid-cols-2">{d.liveMatches.map(m => <LiveMatchCard key={m.id} m={m} to={`/tournaments/${m.tournamentId}/matches`} />)}</div>}
            </div>
          </Card>

          <Card>
            <CardHeader title="Upcoming matches" subtitle="Next up across your tournaments" />
            <div className="p-5">
              {d.upcomingMatches.length === 0
                ? <EmptyState icon={CalendarClock} title="No upcoming matches" text="Generate a bracket and schedule your matches to see them here." />
                : <ul className="divide-y divide-line">
                    {d.upcomingMatches.map(m => (
                      <li key={m.id}>
                        <Link to={`/tournaments/${m.tournamentId}/matches`} className="flex items-center justify-between gap-4 py-3 hover:text-accent">
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-ink">{m.p1?.name} <span className="text-muted">vs</span> {m.p2?.name}</span>
                            <span className="block truncate text-xs text-muted">{m.tournamentName} · {m.roundName}</span>
                          </span>
                          <span className="shrink-0 text-xs font-semibold text-accent">{fmtDateTime(m.scheduledAt)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>}
            </div>
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader title="Recent activity" />
          <div className="p-5">
            {d.recentActivity.length === 0 ? <p className="text-sm text-muted">Nothing yet. Create your first tournament to get started.</p> : (
              <ol className="relative space-y-5 border-l border-line pl-5">
                {d.recentActivity.map(a => {
                  const Icon = ACTIVITY_ICON[a.type] || Activity;
                  return (
                    <li key={a.id} className="relative">
                      <span className="absolute -left-[31px] flex h-6 w-6 items-center justify-center rounded-full bg-accent-100 text-accent ring-4 ring-white"><Icon className="h-3 w-3" /></span>
                      <p className="text-sm font-medium text-ink">{a.message}</p>
                      <p className="text-xs text-muted">{a.tournamentName} · {timeAgo(a.createdAt)}</p>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </Card>
      </div>

      <section className="mt-8">
        <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold text-ink">Your recent tournaments</h2><Link to="/tournaments" className="text-sm font-semibold text-accent hover:underline">View all</Link></div>
        {d.recentTournaments.length === 0
          ? <EmptyState icon={Trophy} title="You have not created a tournament yet" text="Set up a tournament, add teams and generate the bracket." action={<Button as={Link} to="/tournaments/new" icon={Plus}>Create tournament</Button>} />
          : <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{d.recentTournaments.slice(0, 3).map(t => <TournamentCard key={t.id} t={t} to={`/tournaments/${t.id}`} />)}</div>}
      </section>
    </>
  );
}

/** Participant hero: the match to play next, or a nudge to find a tournament. */


function NotificationsCard({ list, unread }) {
  return (
    <Card>
      <CardHeader title={`Notifications${unread ? ` (${unread} new)` : ''}`} action={<Button as={Link} to="/notifications" variant="ghost" size="sm">View all</Button>} />
      <div className="p-2">
        {list.length === 0 ? <p className="p-3 text-sm text-muted">Nothing yet. Registration decisions and match updates show up here.</p> : (
          <ul className="divide-y divide-line">
            {list.map(n => (
              <li key={n.id}><Link to={n.link || '/notifications'} className="flex items-start gap-3 rounded-lg px-3 py-2.5 hover:bg-slate-50">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? 'bg-slate-300' : 'bg-accent'}`} />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-ink">{n.title}</span><span className="block truncate text-xs text-muted">{n.message}</span></span>
                <span className="shrink-0 text-xs text-muted">{timeAgo(n.createdAt)}</span></Link></li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

/** Scorekeeper: the matches an organizer assigned to you. */
function ScorekeeperView({ d, name }) {
  const [open, setOpen] = useState(null);
  const [over, setOver] = useState({});
  const all = [...d.liveMatches, ...d.upcomingMatches, ...d.completedMatches].map(m => ({ ...m, ...(over[m.id] || {}) }));
  const sel = open ? all.find(m => m.id === open) : null;
  const card = m => <LiveMatchCard key={m.id} m={m} onClick={() => setOpen(m.id)} footer={m.status !== 'completed' ? <span className="font-semibold text-accent">Tap to score</span> : null} />;
  return (
    <>
      <PageHeader title={`Hi ${name.split(' ')[0]}`} subtitle="Matches assigned to you. You can only score these." />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard icon={Zap} label="Assigned matches" value={d.totals.assigned} tone="navy" />
        <StatCard icon={Radio} label="Live now" value={d.totals.live} tone="red" />
        <StatCard icon={CheckCircle2} label="Completed" value={d.totals.completed} tone="green" />
      </div>
      <div className="mt-8 grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card>
            <CardHeader title="Live now" />
            <div className="grid gap-4 p-5 md:grid-cols-2">{d.liveMatches.length ? d.liveMatches.map(m => card({ ...m, ...(over[m.id] || {}) })) : <div className="md:col-span-2"><EmptyState icon={Radio} title="Nothing live" text="Open an upcoming match and press Start when it begins." /></div>}</div>
          </Card>
          <Card>
            <CardHeader title="Upcoming" subtitle="In order of kick-off" />
            <div className="grid gap-4 p-5 md:grid-cols-2">{d.upcomingMatches.length ? d.upcomingMatches.map(m => card({ ...m, ...(over[m.id] || {}) })) : <div className="md:col-span-2"><EmptyState icon={CalendarClock} title="No upcoming matches" text="The organizer assigns matches to you. You get a notification when they do." /></div>}</div>
          </Card>
          {d.completedMatches.length > 0 && <Card><CardHeader title="Completed" /><div className="grid gap-4 p-5 md:grid-cols-2">{d.completedMatches.map(m => card({ ...m, ...(over[m.id] || {}) }))}</div></Card>}
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader title="My tournaments" />
            <div className="p-2">{d.tournaments.length === 0 ? <p className="p-3 text-sm text-muted">No organizer has added you as a scorekeeper yet.</p> : (
              <ul className="divide-y divide-line">{d.tournaments.map(t => <li key={t.id}><Link to={`/tournaments/${t.slug}`} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold text-ink hover:bg-slate-50"><UserRound className="h-4 w-4 text-muted" />{t.name}</Link></li>)}</ul>
            )}</div>
          </Card>
          <NotificationsCard list={d.notifications} unread={d.unreadNotifications} />
        </div>
      </div>
      {sel && <MatchPanel match={sel} sport={sel.sport} manage={false} canScore onClose={() => setOpen(null)} onChanged={x => setOver(o => ({ ...o, [x.id]: { ...x, tournamentName: sel.tournamentName, tournamentSlug: sel.tournamentSlug, sport: sel.sport } }))} />}
    </>
  );
}
