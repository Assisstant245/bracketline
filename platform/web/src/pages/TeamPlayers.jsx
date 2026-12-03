import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Lock, Mail, Pencil, Plus, Star, Trash2, UserMinus, UserPlus, UserRound, Users, X } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync, useDocumentTitle } from '../lib/hooks';
import { useConfirm, useToast } from '../lib/toast';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, Input, Modal, PageHeader, PageLoader, cx } from '../components/ui';
import TeamForm from '../components/TeamForm';

function PlayerDialog({ team, player, onClose, onSaved }) {
  const [f, setF] = useState({ name: player?.name || '', inGameName: player?.inGameName || '', role: player?.role || '', jerseyNumber: player?.jerseyNumber ?? '', isCaptain: !!player?.isCaptain });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState({ fields: {}, message: '' });
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const submit = async e => {
    e.preventDefault();
    setBusy(true); setErr({ fields: {}, message: '' });
    const body = { name: f.name.trim(), inGameName: f.inGameName.trim() || null, role: f.role.trim() || null, jerseyNumber: f.jerseyNumber === '' ? null : Number(f.jerseyNumber), isCaptain: f.isCaptain };
    try {
      await api(player ? `/players/${player.id}` : `/teams/${team.id}/players`, { method: player ? 'PUT' : 'POST', body });
      onSaved(player ? 'Player updated' : 'Player added');
    } catch (x) { setErr({ fields: x.fields || {}, message: x.message }); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={player ? 'Edit player' : 'Add player'}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="Player name" required error={err.fields.name}>{i => <Input id={i} autoFocus value={f.name} maxLength={60} onChange={e => set('name', e.target.value)} error={err.fields.name} />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="In-game name" hint="For esports (optional)">{i => <Input id={i} value={f.inGameName} maxLength={40} onChange={e => set('inGameName', e.target.value)} />}</Field>
          <Field label="Role / position">{i => <Input id={i} value={f.role} maxLength={40} placeholder="Batter, Striker, IGL…" onChange={e => set('role', e.target.value)} />}</Field>
          <Field label="Jersey number" error={err.fields.jerseyNumber}>{i => <Input id={i} type="number" min={0} max={999} value={f.jerseyNumber} onChange={e => set('jerseyNumber', e.target.value)} />}</Field>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-ink"><input type="checkbox" className="h-4 w-4 accent-accent" checked={f.isCaptain} onChange={e => set('isCaptain', e.target.checked)} />Team captain</label>
        {err.message && !Object.keys(err.fields).length && <p role="alert" className="text-sm font-medium text-live">{err.message}</p>}
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>{player ? 'Save' : 'Add player'}</Button></div>
      </form>
    </Modal>
  );
}

/** Team page: details, players (player management), and members with invitations and join requests. */
export default function TeamPlayers() {
  const { teamId } = useParams();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, error, loading, reload } = useAsync(() => api(`/teams/${teamId}`), [teamId]);
  const team = data?.team;
  const canEdit = team && (team.myLevel === 'owner' || team.myLevel === 'organizer');
  const isOwner = team?.myLevel === 'owner';
  const members = useAsync(() => (team && team.myLevel !== 'organizer' ? api(`/teams/${teamId}/members`) : Promise.resolve(null)), [teamId, team?.myLevel]);
  const [dlg, setDlg] = useState(null);       // { player? }
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState('');
  const [inviting, setInviting] = useState(false);
  useDocumentTitle(team ? `${team.name} · team` : 'Team');

  if (loading && !data) return <PageLoader />;
  if (error) return <ErrorState error={error} retry={reload} />;

  const fail = e => toast.error(e.message);
  const removePlayer = async p => {
    if (!(await confirm({ title: `Remove ${p.name}?`, message: 'The player is removed from this team.', confirmLabel: 'Remove', danger: true }))) return;
    try { await api(`/players/${p.id}`, { method: 'DELETE' }); toast('Player removed'); reload({ silent: true }); } catch (e) { fail(e); }
  };
  const setCaptain = async p => {
    try { await api(`/players/${p.id}`, { method: 'PUT', body: { isCaptain: !p.isCaptain } }); reload({ silent: true }); } catch (e) { fail(e); }
  };
  const invite = async e => {
    e.preventDefault(); setInviting(true);
    try { await api(`/teams/${team.id}/invitations`, { method: 'POST', body: { email } }); toast('Invitation sent'); setEmail(''); members.reload({ silent: true }); }
    catch (x) { fail(x); } finally { setInviting(false); }
  };
  const decide = async (m, action, ok) => {
    try { await api(`/team-members/${m.id}/${action}`, { method: 'POST', body: {} }); toast(ok); members.reload({ silent: true }); reload({ silent: true }); } catch (x) { fail(x); }
  };
  const dropMember = async (m, self) => {
    if (!(await confirm({ title: self ? 'Leave this team?' : `Remove ${m.name}?`, message: self ? 'You will no longer be part of the team.' : 'They are removed from the team and its roster.', confirmLabel: self ? 'Leave' : 'Remove', danger: true }))) return;
    try { await api(`/team-members/${m.id}`, { method: 'DELETE' }); toast(self ? 'You left the team' : 'Member removed'); if (self) window.location.assign('/teams'); else { members.reload({ silent: true }); reload({ silent: true }); } } catch (x) { fail(x); }
  };

  const ms = members.data?.members || [];
  const active = ms.filter(m => m.status === 'active'), requests = ms.filter(m => m.status === 'requested'), invited = ms.filter(m => m.status === 'invited');
  return (
    <>
      <PageHeader title={team.name} subtitle={team.description || `${team.players.length} ${team.players.length === 1 ? 'player' : 'players'}`}
        back={<Link to="/teams" className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline"><ArrowLeft className="h-4 w-4" />All teams</Link>}
        actions={canEdit && <><Button variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>Edit team</Button><Button icon={Plus} onClick={() => setDlg({})}>Add player</Button></>} />
      {team.myLevel === 'organizer' && <p className="mb-4 flex items-center gap-2 rounded-xl bg-accent-100/60 px-4 py-3 text-sm text-accent-600"><Lock className="h-4 w-4" />You can manage this roster because the team is registered in one of your tournaments.</p>}

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          {team.players.length === 0
            ? <EmptyState icon={UserRound} title="No players yet" text="Add the players who will compete for this team." action={canEdit && <Button icon={Plus} onClick={() => setDlg({})}>Add the first player</Button>} />
            : (
              <Card className="overflow-hidden">
                <CardHeader title={`Players (${team.players.length})`} />
                <div className="scroll-thin overflow-x-auto">
                  <table className="w-full min-w-[36rem] text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-muted">
                      <tr><th className="px-5 py-3 text-left">Player</th><th className="px-3 py-3 text-left">In-game name</th><th className="px-3 py-3 text-left">Role</th><th className="px-3 py-3 text-center">#</th>{canEdit && <th className="px-5 py-3" />}</tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {team.players.map(p => (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="px-5 py-3"><span className="flex items-center gap-3"><Avatar name={p.name} size="sm" /><span className="font-semibold text-ink">{p.name}</span>{p.isCaptain && <Badge tone="gold">Captain</Badge>}{p.userId && <Badge tone="slate">Account</Badge>}</span></td>
                          <td className="px-3 py-3 text-muted">{p.inGameName || '—'}</td>
                          <td className="px-3 py-3 text-muted">{p.role || '—'}</td>
                          <td className="px-3 py-3 text-center font-bold tabular-nums">{p.jerseyNumber ?? '—'}</td>
                          {canEdit && (
                            <td className="px-5 py-3 text-right"><span className="inline-flex gap-1">
                              <Button size="sm" variant="ghost" aria-label={p.isCaptain ? 'Remove captain' : `Make ${p.name} captain`} onClick={() => setCaptain(p)}><Star className={cx('h-4 w-4', p.isCaptain ? 'fill-amber-400 text-amber-400' : 'text-slate-400')} /></Button>
                              <Button size="sm" variant="ghost" aria-label={`Edit ${p.name}`} onClick={() => setDlg({ player: p })}><Pencil className="h-4 w-4" /></Button>
                              <Button size="sm" variant="ghost" aria-label={`Remove ${p.name}`} onClick={() => removePlayer(p)}><Trash2 className="h-4 w-4 text-live" /></Button>
                            </span></td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
        </div>

        {team.myLevel !== 'organizer' && (
          <div className="space-y-6">
            <Card>
              <CardHeader title="Members" subtitle="People with an account who belong to this team" />
              <div className="p-5">
                <ul className="space-y-2">
                  <li className="flex items-center gap-3 text-sm"><Avatar name="Manager" size="xs" /><span className="font-semibold text-ink">{members.data?.owner?.name || '…'}</span><Badge tone="blue">Manager</Badge></li>
                  {active.map(m => (
                    <li key={m.id} className="flex items-center gap-3 text-sm"><Avatar name={m.name} size="xs" /><span className="min-w-0 flex-1 truncate font-medium text-ink">{m.name}</span>
                      {isOwner ? <Button size="sm" variant="ghost" aria-label={`Remove ${m.name}`} onClick={() => dropMember(m, false)}><UserMinus className="h-4 w-4 text-live" /></Button>
                        : <Button size="sm" variant="ghost" onClick={() => dropMember(m, true)}>Leave</Button>}
                    </li>
                  ))}
                  {active.length === 0 && <li className="text-xs text-muted">No other members yet.</li>}
                </ul>
                {requests.length > 0 && (
                  <div className="mt-4 rounded-xl bg-amber-50 p-3">
                    <p className="mb-2 text-xs font-bold uppercase tracking-wide text-amber-700">Wants to join</p>
                    {requests.map(m => (
                      <div key={m.id} className="flex items-center gap-2 py-1 text-sm"><span className="min-w-0 flex-1 truncate font-semibold text-ink">{m.name}</span>
                        <Button size="sm" variant="success" icon={Check} aria-label={`Approve ${m.name}`} onClick={() => decide(m, 'approve', `${m.name} joined`)} />
                        <Button size="sm" variant="secondary" icon={X} aria-label={`Decline ${m.name}`} onClick={() => decide(m, 'reject', 'Request declined')} /></div>
                    ))}
                  </div>
                )}
                {invited.length > 0 && <p className="mt-3 text-xs text-muted">Invited: {invited.map(m => m.name).join(', ')}</p>}
              </div>
            </Card>
            {isOwner && (
              <Card>
                <CardHeader title="Invite someone" subtitle="They need an account. They join as a player once they accept." />
                <form onSubmit={invite} className="space-y-3 p-5" noValidate>
                  <Field label="Email">{id => <Input id={id} type="email" value={email} placeholder="friend@example.com" onChange={e => setEmail(e.target.value)} />}</Field>
                  <Button type="submit" icon={Mail} loading={inviting} disabled={!email.trim()} className="w-full">Send invitation</Button>
                </form>
              </Card>
            )}
          </div>
        )}
      </div>

      {dlg && <PlayerDialog team={team} player={dlg.player} onClose={() => setDlg(null)} onSaved={m => { toast(m); setDlg(null); reload({ silent: true }); }} />}
      <Modal open={editing} onClose={() => setEditing(false)} title="Edit team">
        {editing && <TeamForm initial={team} withPlayers={false} submitLabel="Save" onCancel={() => setEditing(false)}
          onSubmit={async body => { await api(`/teams/${team.id}`, { method: 'PUT', body: { name: body.name, logoUrl: body.logoUrl, description: body.description } }); toast('Team updated'); setEditing(false); reload({ silent: true }); }} />}
      </Modal>
    </>
  );
}
