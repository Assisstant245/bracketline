import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Check, CheckCircle2, Clock, Plus, ScrollText, Users, X } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useAsync, useDocumentTitle } from '../lib/hooks';
import { useToast } from '../lib/toast';
import { fmtDateTime, sportName } from '../lib/format';
import { Avatar, Badge, Button, Card, CardHeader, ErrorState, PageLoader, StatusBadge, cx } from '../components/ui';
import TeamForm from '../components/TeamForm';

function Rule({ ok, children }) {
  return (
    <li className="flex items-start gap-2.5 text-sm">
      <span className={cx('mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full', ok ? 'bg-emerald-500 text-white' : 'bg-red-100 text-live')}>{ok ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}</span>
      <span className={ok ? 'text-ink' : 'text-live'}>{children}</span>
    </li>
  );
}

/** Team registration form: pick (or create) a team, check it against the tournament rules, and send it for approval. */
export default function RegisterTeam() {
  const { id } = useParams();
  const toast = useToast();
  const { isOrganizer } = useAuth();
  const tq = useAsync(() => api(`/tournaments/${id}`), [id]);
  const teamsQ = useAsync(() => api('/teams'), []);
  const regsQ = useAsync(() => api(`/tournaments/${id}/registrations`), [id]);
  const [teamId, setTeamId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(null);
  const t = tq.data?.tournament;
  useDocumentTitle(t ? `Register for ${t.name}` : 'Register');

  if ((tq.loading && !t) || (teamsQ.loading && !teamsQ.data)) return <PageLoader />;
  if (tq.error) return <ErrorState error={tq.error} retry={tq.reload} />;
  const individual = t.participantType === 'individual';
  const noun = individual ? 'entry' : 'team';

  const active = new Set((regsQ.data?.registrations || []).filter(r => ['pending', 'approved', 'waitlisted'].includes(r.status)).map(r => r.team.id));
  const myTeams = (teamsQ.data?.teams || []).filter(x => x.myRole === 'owner');
  const available = myTeams.filter(x => !active.has(x.id));
  const team = available.find(x => x.id === teamId) || null;
  const n = team?.players.length ?? 0;
  const rosterOk = !team ? false : individual || (n >= t.minPlayers && n <= t.maxPlayers);
  const open = t.registrationOpen;

  const reason = t.canManage ? 'You organize this tournament. Add teams from its Teams tab.'
    : t.registrationType === 'organizer' ? 'This tournament only accepts teams added by the organizer.'
    : t.status === 'registration_closed' ? 'Registration is closed.' : t.status === 'draft' ? 'This tournament is not published yet.'
    : t.status === 'cancelled' ? 'This tournament was cancelled.' : t.hasBracket || ['ongoing', 'completed'].includes(t.status) ? 'The tournament has already started.'
    : t.registrationClosedByDeadline ? 'The registration deadline has passed.' : t.status !== 'registration_open' ? 'Registration has not opened yet.' : null;

  const createTeam = async data => {
    const r = await api('/teams', { method: 'POST', body: data });
    await teamsQ.reload({ silent: true });
    setTeamId(r.team.id); setCreating(false);
    toast(`${individual ? 'Entry' : 'Team'} created. Check the details and submit.`);
  };
  const submit = async () => {
    setBusy(true);
    try { const r = await api(`/tournaments/${t.id}/registrations`, { method: 'POST', body: { teamId } }); setSent(r.registrations.find(x => x.id === r.id) || true); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  if (sent) {
    return (
      <div className="mx-auto max-w-xl">
        <Card className="p-8 text-center">
          <span className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600"><CheckCircle2 className="h-9 w-9" /></span>
          <h1 className="text-2xl font-extrabold text-ink">Registration submitted</h1>
          <p className="mt-2 text-sm text-muted"><b className="text-ink">{team?.name}</b> is now <Badge tone="amber">Pending</Badge> for {t.name}. The organizer reviews it and you get a notification when it is approved or rejected.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button as={Link} to={`/tournaments/${t.id}/registrations`}>Track my registration</Button>
            <Button as={Link} to="/dashboard" variant="secondary">Go to dashboard</Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl">
      <Link to={`/tournaments/${t.id}`} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline"><ArrowLeft className="h-4 w-4" />{t.name}</Link>
      <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">Register for {t.name}</h1>
      <p className="mt-1 text-sm text-muted">{sportName(t)}{t.organizationName ? ` · ${t.organizationName}` : ''}{t.venue ? ` · ${t.venue}` : ''}</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-5">
          {reason && !open && (
            <div role="alert" className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"><AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />{reason}</div>
          )}

          <Card>
            <CardHeader title={`1. Choose your ${noun}`} subtitle={`Only ${individual ? 'entries' : 'teams'} you manage are listed.`}
              action={open && !creating && <Button size="sm" variant="secondary" icon={Plus} onClick={() => setCreating(true)}>New {noun}</Button>} />
            <div className="space-y-3 p-5">
              {creating ? (
                <div className="rounded-xl border border-line p-4">
                  <TeamForm individual={individual} submitLabel={`Create ${noun}`} onCancel={() => setCreating(false)} onSubmit={createTeam} />
                </div>
              ) : available.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center">
                  <Users className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                  <p className="text-sm font-semibold text-ink">{myTeams.length ? `All your ${individual ? 'entries' : 'teams'} are already registered here` : `You have no ${individual ? 'entries' : 'teams'} yet`}</p>
                  {open && <Button className="mt-3" icon={Plus} onClick={() => setCreating(true)}>Create {noun === 'team' ? 'a team' : 'an entry'}</Button>}
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Team">
                  {available.map(x => (
                    <label key={x.id} className={cx('flex cursor-pointer items-center gap-3 rounded-xl border-2 p-3 transition', teamId === x.id ? 'border-accent bg-accent-100/50' : 'border-line hover:border-slate-300', !open && 'pointer-events-none opacity-60')}>
                      <input type="radio" name="team" className="sr-only" checked={teamId === x.id} onChange={() => setTeamId(x.id)} />
                      <Avatar name={x.name} src={x.logoUrl} size="md" />
                      <span className="min-w-0"><span className="block truncate text-sm font-bold text-ink">{x.name}</span><span className="block text-xs text-muted">{x.players.length} players</span></span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="2. Check the roster" subtitle="A team must meet the tournament rules before it can be sent." />
            <div className="p-5">
              {!team ? <p className="text-sm text-muted">Choose a {noun} first.</p> : (
                <div className="space-y-4">
                  <ul className="space-y-2.5">
                    {!individual && <Rule ok={n >= t.minPlayers}>At least {t.minPlayers} players <span className="text-muted">({n} listed)</span></Rule>}
                    {!individual && <Rule ok={n <= t.maxPlayers}>At most {t.maxPlayers} players</Rule>}
                    <Rule ok>Not registered yet in this tournament</Rule>
                  </ul>
                  {!individual && (
                    <div className="rounded-xl bg-slate-50 p-3">
                      <div className="mb-2 flex items-center justify-between"><p className="text-sm font-bold text-ink">Players</p><Link to={`/teams/${team.id}`} className="text-xs font-semibold text-accent hover:underline">Edit roster</Link></div>
                      {team.players.length === 0 ? <p className="text-sm text-muted">No players yet.</p> : (
                        <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">{team.players.map(p => <li key={p.id} className="flex items-center gap-2 text-sm"><span className="truncate font-medium text-ink">{p.name}</span>{p.isCaptain && <Badge tone="gold">Captain</Badge>}</li>)}</ul>
                      )}
                    </div>
                  )}
                  {!individual && !t.allowMultiTeamPlayers && <p className="text-xs text-muted">A player can only be in one team of this tournament.</p>}
                </div>
              )}
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="text-base font-bold text-ink">3. Send for approval</h2>
            <p className="mt-1 text-sm text-muted">The organizer reviews your {noun} and decides. You cannot approve your own registration.</p>
            <Button size="lg" className="mt-4" disabled={!open || !team || !rosterOk} loading={busy} onClick={submit}>Submit registration</Button>
            {team && !rosterOk && <p className="mt-2 text-xs font-medium text-live">The roster does not meet the rules yet.</p>}
          </Card>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <Card className="p-5">
            <div className="flex items-center justify-between"><h2 className="text-sm font-bold uppercase tracking-wide text-muted">Requirements</h2><StatusBadge status={t.status} /></div>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-muted">Places</dt><dd className="font-semibold text-ink">{t.participantCount} / {t.maxParticipants} taken</dd></div>
              {!individual && <div className="flex justify-between gap-3"><dt className="text-muted">Players per team</dt><dd className="font-semibold text-ink">{t.minPlayers} to {t.maxPlayers}</dd></div>}
              <div className="flex justify-between gap-3"><dt className="text-muted">Deadline</dt><dd className="flex items-center gap-1 text-right font-semibold text-ink"><Clock className="h-3.5 w-3.5 text-muted" />{t.registrationDeadline ? fmtDateTime(t.registrationDeadline) : 'None'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">Same player in two teams</dt><dd className="font-semibold text-ink">{t.allowMultiTeamPlayers ? 'Allowed' : 'Not allowed'}</dd></div>
            </dl>
          </Card>
          {t.rules && (
            <Card className="p-5">
              <h2 className="mb-2 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-muted"><ScrollText className="h-4 w-4" />Rules</h2>
              <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">{t.rules}</p>
            </Card>
          )}
          {isOrganizer && !t.canManage && <p className="text-xs text-muted">You are signed in as an organizer; you can still register teams you manage.</p>}
        </aside>
      </div>
    </div>
  );
}
