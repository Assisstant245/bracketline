import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { Activity, CalendarClock, Check, ClipboardList, Crown, Eye, EyeOff, Flag, GitBranch, Lock, ScrollText, Swords, Trash2, Trophy, Users } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync, useDebounced } from '../lib/hooks';
import { useTournamentLive } from '../lib/live';
import { useConfirm, useToast } from '../lib/toast';
import { fmtDate, fmtDateTime, plural, timeAgo } from '../lib/format';
import { Avatar, Button, Card, CardHeader, Field, ProgressBar, Select, Skeleton, StatCard, cx } from '../components/ui';

const STEPS = [
  { icon: Users, title: 'Approve teams', text: 'Teams apply; you approve, reject or waitlist.' },
  { icon: GitBranch, title: 'Generate the bracket', text: 'Seeds and byes are handled for you.' },
  { icon: Swords, title: 'Play the matches', text: 'Start matches and update scores live.' },
  { icon: Trophy, title: 'Crown the champion', text: 'The final result is published automatically.' },
];

function Facts({ t }) {
  const rows = [
    ['Organizer', t.organizerName],
    ...(t.organizationName ? [['Organization', t.organizationName]] : []),
    ...(t.venue ? [['Venue', t.venue]] : []),
    ['Participants', `${t.participantCount} of ${t.maxParticipants} ${t.participantType === 'individual' ? 'players' : 'teams'}`],
    ['Starts', fmtDate(t.startDate)], ['Ends', fmtDate(t.endDate)],
    ['Registration deadline', t.registrationDeadline ? fmtDateTime(t.registrationDeadline) : 'None'],
    ['Visibility', t.isPublic ? 'Public' : 'Private'],
    ['Registration', t.registrationType === 'organizer' ? 'Organizer adds teams' : t.registrationType === 'participant' ? 'Teams apply' : 'Teams apply or organizer adds'],
    ...(t.participantType !== 'individual' ? [['Players per team', `${t.minPlayers} to ${t.maxPlayers}`]] : []),
    ...(t.format === 'double' ? [['Grand final reset', t.grandFinalReset ? 'Enabled' : 'Off']] : []),
  ];
  return (
    <dl className="divide-y divide-line">
      {rows.map(([k, v]) => <div key={k} className="flex items-center justify-between gap-4 px-5 py-3 text-sm"><dt className="text-muted">{k}</dt><dd className="text-right font-semibold text-ink">{v}</dd></div>)}
    </dl>
  );
}

export default function TournamentOverview() {
  const { t, reload, canManage } = useOutletContext();
  const nav = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const stats = useAsync(() => api(`/tournaments/${t.id}/stats`), [t.id]);
  const activity = useAsync(() => (canManage ? api(`/tournaments/${t.id}/activity`) : Promise.resolve(null)), [t.id, canManage]);
  const refresh = useDebounced(() => { stats.reload({ silent: true }); activity.reload({ silent: true }); }, 400);
  useTournamentLive(t.slug, { onMatch: refresh, onChange: refresh });

  const step = t.status === 'completed' ? 3 : t.hasBracket ? 2 : t.participantCount > 0 ? 1 : 0;
  const s = stats.data?.stats;

  const setStatus = async status => {
    try { await api(`/tournaments/${t.id}`, { method: 'PUT', body: { status } }); toast('Status updated'); reload({ silent: true }); }
    catch (e) { toast.error(e.message); }
  };
  const remove = async () => {
    if (!(await confirm({ title: 'Delete this tournament?', message: `“${t.name}”, its teams' registrations, bracket and all results will be permanently deleted.`, confirmLabel: 'Delete tournament', danger: true }))) return;
    try { await api(`/tournaments/${t.id}`, { method: 'DELETE' }); toast('Tournament deleted'); nav('/tournaments'); }
    catch (e) { toast.error(e.message); }
  };

  return (
    <div className="space-y-6">
      {t.status === 'completed' && t.championName && (
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-navy-900 via-navy-800 to-navy-700 p-6 text-white shadow-card">
          <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-amber-400/20 blur-2xl" />
          <div className="relative flex items-center gap-5">
            <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-400 text-navy-950"><Crown className="h-8 w-8" /></span>
            <div><p className="text-xs font-bold uppercase tracking-widest text-amber-300">Champion</p><p className="text-3xl font-extrabold">{t.championName}</p></div>
          </div>
        </div>
      )}

      {t.description && <Card className="p-5"><p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">{t.description}</p></Card>}
      {canManage && t.pendingCount > 0 && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-amber-300 bg-amber-50 p-5">
          <p className="flex items-center gap-3 text-sm font-semibold text-amber-900"><ClipboardList className="h-5 w-5" />{plural(t.pendingCount, 'registration')} waiting for your decision</p>
          <Button as={Link} to="registrations" icon={ClipboardList}>Review registrations</Button>
        </Card>
      )}
      {t.rules && <Card className="p-5"><h2 className="mb-2 flex items-center gap-2 text-sm font-bold text-ink"><ScrollText className="h-4 w-4 text-accent" />Rules</h2><p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">{t.rules}</p></Card>}

      <Card className="p-5">
        <h2 className="mb-4 text-base font-bold text-ink">Tournament progress</h2>
        <ol className="grid gap-3 md:grid-cols-4">
          {STEPS.map((x, i) => {
            const done = i < step || (i === 3 && t.status === 'completed'), current = i === step && t.status !== 'completed';
            return (
              <li key={x.title} className={cx('flex gap-3 rounded-xl border p-3', done ? 'border-emerald-200 bg-emerald-50/60' : current ? 'border-accent bg-accent-100/50' : 'border-line')}>
                <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', done ? 'bg-emerald-500 text-white' : current ? 'bg-accent text-white' : 'bg-slate-100 text-slate-400')}>
                  {done ? <Check className="h-5 w-5" /> : <x.icon className="h-5 w-5" />}
                </span>
                <span><span className="block text-sm font-bold text-ink">{x.title}</span><span className="block text-xs text-muted">{x.text}</span></span>
              </li>
            );
          })}
        </ol>
        {canManage && !t.hasBracket && (
          <div className="mt-4 flex flex-wrap gap-2">
            <Button as={Link} to="teams" variant="secondary" icon={Users}>Manage {t.participantType === 'individual' ? 'players' : 'teams'}</Button>
            <Button as={Link} to="bracket" icon={GitBranch}>Go to bracket</Button>
          </div>
        )}
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.loading && !s ? [0, 1, 2, 3].map(i => <Skeleton key={i} className="h-24" />) : s && <>
          <StatCard icon={Users} label={t.participantType === 'individual' ? 'Players' : 'Teams'} value={s.participants} tone="navy" />
          <StatCard icon={Swords} label="Matches played" value={`${s.completedMatches}/${s.totalMatches}`} tone="green" hint={`${s.progress}% complete`} />
          <StatCard icon={CalendarClock} label="Upcoming" value={s.upcomingMatches} tone="blue" />
          <StatCard icon={Flag} label="Live now" value={s.liveMatches} tone="red" hint={s.completedMatches ? `Avg ${s.averagePoints} pts / match` : undefined} />
        </>}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card>
            <CardHeader title="Standings" subtitle="Wins, losses and score difference from completed matches" />
            {!s ? <div className="p-5"><Skeleton className="h-32" /></div> : s.participants === 0 ? <p className="p-5 text-sm text-muted">No participants yet.</p> : (
              <div className="scroll-thin overflow-x-auto">
                <table className="w-full min-w-[30rem] text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-muted">
                    <tr><th className="px-5 py-2.5 text-left">#</th><th className="px-2 py-2.5 text-left">Team</th><th className="px-2 py-2.5 text-center">P</th><th className="px-2 py-2.5 text-center">W</th><th className="px-2 py-2.5 text-center">L</th><th className="px-5 py-2.5 text-right">+/−</th></tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {s.standings.map((r, i) => (
                      <tr key={r.participantId} className={cx(t.championName === r.name && 'bg-amber-50/60')}>
                        <td className="px-5 py-2.5 font-bold text-muted">{i + 1}</td>
                        <td className="px-2 py-2.5"><span className="flex items-center gap-2.5"><Avatar name={r.name} src={r.logoUrl} size="xs" /><span className="font-semibold text-ink">{r.name}</span>{t.championName === r.name && <Crown className="h-4 w-4 text-amber-500" />}</span></td>
                        <td className="px-2 py-2.5 text-center tabular-nums">{r.played}</td><td className="px-2 py-2.5 text-center font-bold tabular-nums text-emerald-600">{r.wins}</td><td className="px-2 py-2.5 text-center tabular-nums">{r.losses}</td>
                        <td className="px-5 py-2.5 text-right font-semibold tabular-nums">{r.pointsFor - r.pointsAgainst > 0 ? '+' : ''}{r.pointsFor - r.pointsAgainst}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {canManage && (
            <Card>
              <CardHeader title="Recent activity" />
              <div className="p-5">
                {!activity.data ? <Skeleton className="h-24" /> : activity.data.activity.length === 0 ? <p className="text-sm text-muted">Nothing yet.</p> : (
                  <ol className="space-y-3">
                    {activity.data.activity.slice(0, 10).map(a => (
                      <li key={a.id} className="flex items-start gap-3 text-sm">
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-100 text-accent"><Activity className="h-3 w-3" /></span>
                        <span className="flex-1"><span className="font-medium text-ink">{a.message}</span><span className="block text-xs text-muted">{a.userName || 'System'} · {timeAgo(a.createdAt)}</span></span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card><CardHeader title="Details" /><Facts t={t} /></Card>

          {canManage && (
            <Card>
              <CardHeader title="Manage" />
              <div className="space-y-4 p-5">
                {!t.hasBracket ? (
                  <Field label="Registration status" hint="Draft tournaments are hidden. Teams can only apply while it is “Registration open”.">
                    {i => <Select id={i} value={t.status} onChange={e => setStatus(e.target.value)}><option value="draft">Draft (hidden)</option><option value="registration_open">Registration open</option><option value="registration_closed">Registration closed</option><option value="upcoming">Upcoming</option><option value="cancelled">Cancelled</option></Select>}
                  </Field>
                ) : <p className="flex items-center gap-2 text-sm text-muted"><Lock className="h-4 w-4" />Status follows the bracket: {t.status === 'completed' ? 'completed' : 'ongoing'}.</p>}
                <p className="flex items-center gap-2 text-sm text-muted">{t.isPublic ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}{t.isPublic ? 'Public page is on' : 'Private: only you can see it'}</p>
                <div className="border-t border-line pt-4"><Button variant="danger" size="sm" icon={Trash2} onClick={remove}>Delete tournament</Button></div>
              </div>
            </Card>
          )}
          {!canManage && t.registrationOpen && <Card className="p-5"><p className="text-sm font-semibold text-ink">Registration is open</p><p className="mt-1 text-sm text-muted">{plural(t.maxParticipants - t.participantCount, 'spot')} left.</p><Button as={Link} to={`/tournaments/${t.id}/register`} className="mt-3 w-full">Register your {t.participantType === 'individual' ? 'entry' : 'team'}</Button></Card>}
        </div>
      </div>
    </div>
  );
}
