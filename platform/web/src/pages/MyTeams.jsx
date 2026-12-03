import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Plus, Search, Star, Trash2, UserPlus, Users, X } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useAsync, useDebounced, useDocumentTitle } from '../lib/hooks';
import { useConfirm, useToast } from '../lib/toast';
import { plural, timeAgo } from '../lib/format';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, ErrorState, Input, Modal, PageHeader, PageLoader, Spinner } from '../components/ui';

/** Find a team by name and ask to join it. The team manager approves. */
function JoinDialog({ onClose, onDone }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [found, setFound] = useState(null);
  const [busy, setBusy] = useState(false);
  const search = useDebounced(async text => {
    if (text.trim().length < 2) return setFound(null);
    setBusy(true);
    try { setFound((await api(`/teams/search?q=${encodeURIComponent(text.trim())}`)).teams); } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  }, 350);
  const request = async team => {
    try { await api(`/teams/${team.id}/join-requests`, { method: 'POST', body: {} }); toast(`Request sent to ${team.ownerName}`); setFound(f => f.map(x => (x.id === team.id ? { ...x, myStatus: 'requested' } : x))); onDone(); }
    catch (e) { toast.error(e.message); }
  };
  return (
    <Modal open onClose={onClose} title="Join a team" size="md" footer={<Button variant="secondary" onClick={onClose}>Close</Button>}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input autoFocus aria-label="Search teams" placeholder="Search teams by name" value={q} onChange={e => { setQ(e.target.value); search(e.target.value); }} className="!pl-9" />
      </div>
      <div className="mt-4 space-y-2">
        {busy && <Spinner />}
        {found && !busy && found.length === 0 && <p className="text-sm text-muted">No team found. Try another name, or ask the team manager to invite you by email.</p>}
        {(found || []).map(t => (
          <div key={t.id} className="flex items-center gap-3 rounded-xl border border-line p-3">
            <Avatar name={t.name} src={t.logoUrl} size="md" />
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-ink">{t.name}</p><p className="truncate text-xs text-muted">Managed by {t.ownerName} · {plural(t.players, 'player')}</p></div>
            {t.myStatus === 'active' ? <Badge tone="green">Member</Badge> : t.myStatus === 'requested' ? <Badge tone="amber">Requested</Badge> : t.myStatus === 'invited' ? <Badge tone="blue">Invited</Badge>
              : <Button size="sm" icon={UserPlus} onClick={() => request(t)}>Ask to join</Button>}
          </div>
        ))}
      </div>
    </Modal>
  );
}

/** Team management: the teams you manage or belong to, invitations, and join requests. */
export default function MyTeams() {
  useDocumentTitle('My teams');
  const { isOrganizer } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, error, loading, reload } = useAsync(() => api('/teams'), []);
  const inv = useAsync(() => api('/teams/invitations/mine'), []);
  const [joining, setJoining] = useState(false);

  const answer = async (id, action, ok) => {
    try { await api(`/team-members/${id}/${action}`, { method: 'POST', body: {} }); toast(ok); inv.reload({ silent: true }); reload({ silent: true }); }
    catch (e) { toast.error(e.message); }
  };
  const cancelRequest = async r => {
    try { await api(`/team-members/${r.id}`, { method: 'DELETE' }); toast('Request cancelled'); inv.reload({ silent: true }); } catch (e) { toast.error(e.message); }
  };
  const remove = async team => {
    if (!(await confirm({ title: `Delete ${team.name}?`, message: 'The team and its players are deleted, and it leaves tournaments that have not generated a bracket yet.', confirmLabel: 'Delete team', danger: true }))) return;
    try { await api(`/teams/${team.id}`, { method: 'DELETE' }); toast('Team deleted'); reload({ silent: true }); } catch (e) { toast.error(e.message); }
  };

  if (loading && !data) return <PageLoader />;
  if (error) return <ErrorState error={error} retry={reload} />;
  const teams = data.teams;
  const invitations = inv.data?.invitations || [], requests = inv.data?.requests || [];
  return (
    <>
      <PageHeader title={isOrganizer ? 'Teams & players' : 'My teams'} subtitle="Create teams, manage their players, and register them in tournaments."
        actions={<><Button variant="secondary" icon={Search} onClick={() => setJoining(true)}>Join a team</Button><Button as={Link} to="/teams/new" icon={Plus}>Create team</Button></>} />

      {invitations.length > 0 && (
        <Card className="mb-6 border-accent/40 bg-accent-100/30">
          <CardHeader title={`Team invitations (${invitations.length})`} subtitle="Accept to join the team as a player." />
          <ul className="divide-y divide-line">
            {invitations.map(i => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <Avatar name={i.teamName} src={i.logoUrl} size="md" />
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-ink">{i.teamName}</p><p className="text-xs text-muted">Invited by {i.from} · {timeAgo(i.createdAt)}</p></div>
                <Button size="sm" variant="success" icon={Check} onClick={() => answer(i.id, 'accept', `You joined ${i.teamName}`)}>Accept</Button>
                <Button size="sm" variant="secondary" icon={X} onClick={() => answer(i.id, 'decline', 'Invitation declined')}>Decline</Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {requests.length > 0 && (
        <p className="mb-6 flex flex-wrap items-center gap-2 text-sm text-muted">Waiting for approval:
          {requests.map(r => <span key={r.id} className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">{r.teamName}<button onClick={() => cancelRequest(r)} aria-label={`Cancel request to ${r.teamName}`} className="hover:text-live"><X className="h-3 w-3" /></button></span>)}
        </p>
      )}

      {teams.length === 0
        ? <EmptyState icon={Users} title="No teams yet" text="Create a team and add its players, or ask a team manager to invite you." action={<div className="flex flex-wrap justify-center gap-2"><Button as={Link} to="/teams/new" icon={Plus}>Create your first team</Button><Button variant="secondary" icon={Search} onClick={() => setJoining(true)}>Join a team</Button></div>} />
        : (
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {teams.map(t => {
              const cap = t.players.find(p => p.isCaptain);
              return (
                <Card key={t.id} className="flex flex-col p-5">
                  <div className="flex items-start gap-4">
                    <Avatar name={t.name} src={t.logoUrl} size="lg" />
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-base font-bold text-ink">{t.name}</h3>
                      <div className="mt-1 flex flex-wrap gap-1.5"><Badge tone={t.myRole === 'owner' ? 'blue' : 'slate'}>{t.myRole === 'owner' ? 'Manager' : 'Member'}</Badge><Badge tone="slate">{plural(t.players.length, 'player')}</Badge>{t.tournaments > 0 && <Badge tone="green">{plural(t.tournaments, 'tournament')}</Badge>}</div>
                    </div>
                  </div>
                  <p className="mt-4 line-clamp-2 min-h-10 text-sm text-muted">{t.description || (t.players.length ? t.players.map(p => p.name).join(', ') : 'No players added yet.')}</p>
                  {cap && <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-slate-600"><Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />Captain {cap.name}</p>}
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
                    <Button as={Link} to={`/teams/${t.id}`} size="sm" icon={Users}>{t.myRole === 'owner' ? 'Manage' : 'View'}</Button>
                    {t.myRole === 'owner' && <Button size="sm" variant="ghost" icon={Trash2} className="ml-auto !text-live" aria-label={`Delete ${t.name}`} onClick={() => remove(t)} />}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      {joining && <JoinDialog onClose={() => setJoining(false)} onDone={() => inv.reload({ silent: true })} />}
    </>
  );
}
