import { useEffect, useMemo, useState } from 'react';
import { useOutletContext, Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, ClipboardList, Lock, Plus, Save, Shuffle, Star, Trash2, UserPlus, Users } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useAsync } from '../lib/hooks';
import { useConfirm, useToast } from '../lib/toast';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Field, Modal, PageLoader, ProgressBar, Select, cx } from '../components/ui';
import TeamForm from '../components/TeamForm';

/**
 * Team management for one tournament: the approved participants (this is the list the bracket is built from),
 * their seeding, and the organizer's direct registration. Participants apply from the registration form.
 */
export default function TournamentTeams() {
  const { t, reload, canManage } = useOutletContext();
  const { user, isScorekeeper } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const individual = t.participantType === 'individual';
  const noun = individual ? 'player' : 'team';
  const parts = useAsync(() => api(`/tournaments/${t.id}/participants`), [t.id, t.participantCount, t.hasBracket]);
  const myTeams = useAsync(() => (canManage ? api('/teams') : Promise.resolve({ teams: [] })), [canManage]);
  const [order, setOrder] = useState([]);
  const [picked, setPicked] = useState('');
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);

  const list = parts.data?.participants;
  useEffect(() => { if (list) setOrder(list.map(p => p.id)); }, [list]);
  const byId = useMemo(() => new Map((list || []).map(p => [p.id, p])), [list]);
  const dirty = list && order.join() !== list.map(p => p.id).join();
  const registeredTeamIds = new Set((list || []).map(p => p.teamId));
  const available = (myTeams.data?.teams || []).filter(x => x.myRole === 'owner' && !registeredTeamIds.has(x.id));
  const full = t.participantCount >= t.maxParticipants;
  const move = (i, d) => setOrder(o => { const n = [...o]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; });

  const after = async msg => { toast(msg); await parts.reload({ silent: true }); await reload({ silent: true }); myTeams.reload({ silent: true }); };
  const addDirect = async body => { await api(`/tournaments/${t.id}/participants`, { method: 'POST', body }); await after(`${individual ? 'Player' : 'Team'} added`); };
  const addExisting = async () => {
    setBusy(true);
    try { await addDirect({ teamId: Number(picked) }); setPicked(''); } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const remove = async p => {
    const own = !canManage;
    if (!(await confirm({ title: own ? 'Withdraw registration?' : `Remove ${p.name}?`, message: `${p.name} will be removed from the tournament and the seeds renumbered.${own ? '' : ' The team is notified.'}`, confirmLabel: own ? 'Withdraw' : 'Remove', danger: true }))) return;
    try { await api(`/tournaments/${t.id}/participants/${p.id}`, { method: 'DELETE' }); await after('Removed'); } catch (e) { toast.error(e.message); }
  };
  const saveSeeds = async () => {
    setBusy(true);
    try { await api(`/tournaments/${t.id}/seeds`, { method: 'PUT', body: { order } }); await after('Seeding saved'); } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const shuffle = () => setOrder(o => { const n = [...o]; for (let i = n.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [n[i], n[j]] = [n[j], n[i]]; } return n; });

  if (parts.loading && !list) return <PageLoader />;
  return (
    <div className="grid gap-6 xl:grid-cols-3">
      <div className="space-y-6 xl:col-span-2">
        <Card>
          <CardHeader title={`${individual ? 'Approved players' : 'Approved teams'} (${t.participantCount}/${t.maxParticipants})`}
            subtitle={canManage ? 'Order = seeding. Seed 1 meets the weakest seed first and gets byes when the field is uneven.' : 'Everyone approved for this tournament'}
            action={canManage && !t.hasBracket && list?.length > 1 && (
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" icon={Shuffle} onClick={shuffle}>Shuffle</Button>
                {dirty && <Button size="sm" icon={Save} loading={busy} onClick={saveSeeds}>Save seeding</Button>}
              </div>
            )} />
          <div className="px-5 pt-4"><ProgressBar value={(t.participantCount / t.maxParticipants) * 100} tone={full ? 'neon' : 'accent'} label="Capacity" /></div>
          {!list?.length ? (
            <div className="p-5"><EmptyState icon={Users} title={`No ${noun}s approved yet`} text={canManage ? (t.pendingCount ? `${t.pendingCount} applications are waiting for your review.` : `Add a ${noun}, or wait for participants to apply.`) : 'Teams appear here once the organizer approves them.'}
              action={canManage && t.pendingCount > 0 && <Button as={Link} to="../registrations" icon={ClipboardList}>Review applications</Button>} /></div>
          ) : (
            <ul className="divide-y divide-line p-2">
              {order.map((id, i) => {
                const p = byId.get(id);
                if (!p) return null;
                const mine = p.registeredBy === user?.id;
                const canRemove = !t.hasBracket && (canManage || mine);
                const cap = p.players.find(x => x.isCaptain);
                return (
                  <li key={id} className="flex items-center gap-3 rounded-xl px-3 py-3 hover:bg-slate-50">
                    <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-extrabold', i < 4 ? 'bg-accent-100 text-accent-600' : 'bg-slate-100 text-slate-500')}>{i + 1}</span>
                    <Avatar name={p.name} src={p.logoUrl} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 truncate text-sm font-bold text-ink">{p.name}{mine && <Badge tone="blue">You</Badge>}</p>
                      <p className="flex items-center gap-1.5 truncate text-xs text-muted">
                        {individual ? 'Individual entry' : p.players.length ? <>{p.players.length} players{cap && <><Star className="h-3 w-3 fill-amber-400 text-amber-400" />{cap.name}</>}</> : 'No players listed'}
                      </p>
                    </div>
                    {canManage && !t.hasBracket && (
                      <div className="flex">
                        <Button variant="ghost" size="sm" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="sm" aria-label="Move down" disabled={i === order.length - 1} onClick={() => move(i, 1)}><ArrowDown className="h-4 w-4" /></Button>
                      </div>
                    )}
                    {canManage && !individual && <Button as={Link} to={`/teams/${p.teamId}`} variant="ghost" size="sm">Roster</Button>}
                    {canRemove && <Button variant="ghost" size="sm" aria-label={`Remove ${p.name}`} onClick={() => remove(p)}><Trash2 className="h-4 w-4 text-live" /></Button>}
                  </li>
                );
              })}
            </ul>
          )}
          {t.hasBracket && <p className="flex items-center gap-2 border-t border-line px-5 py-3 text-xs text-muted"><Lock className="h-3.5 w-3.5" />The bracket is generated, so seeds and registrations are locked. {canManage && 'Reset the bracket to change them.'}</p>}
        </Card>
      </div>

      <div className="space-y-6">
        {canManage ? (
          <Card>
            <CardHeader title={`Add a ${noun} directly`} subtitle="Approved immediately." />
            <div className="space-y-4 p-5">
              {t.hasBracket ? <p className="text-sm text-muted">The bracket has been generated, so no more teams can be added.</p>
                : t.registrationType === 'participant' ? <p className="text-sm text-muted">This tournament only accepts self-registration. Approve applications on the Registrations tab, or change the registration type in Settings.</p>
                : full ? <p className="text-sm font-semibold text-amber-700">The tournament is full.</p>
                : !t.organizerCanAdd ? <p className="text-sm text-muted">Teams cannot be added to a {t.status} tournament.</p>
                : (
                  <>
                    {!individual && (
                      <>
                        <Field label="One of your teams">
                          {i => (
                            <Select id={i} value={picked} onChange={e => setPicked(e.target.value)} disabled={!available.length}>
                              <option value="">{available.length ? 'Choose a team…' : 'No unregistered teams'}</option>
                              {available.map(x => <option key={x.id} value={x.id}>{x.name} ({x.players.length} players)</option>)}
                            </Select>
                          )}
                        </Field>
                        <Button className="w-full" icon={UserPlus} disabled={!picked} loading={busy} onClick={addExisting}>Add this team</Button>
                        <div className="relative py-1 text-center text-xs text-muted before:absolute before:left-0 before:top-1/2 before:h-px before:w-[42%] before:bg-line after:absolute after:right-0 after:top-1/2 after:h-px after:w-[42%] after:bg-line">or</div>
                      </>
                    )}
                    <Button variant={individual ? 'primary' : 'secondary'} className="w-full" icon={Plus} onClick={() => setAdding(true)}>{individual ? 'Add a player' : 'Create a new team'}</Button>
                  </>
                )}
            </div>
          </Card>
        ) : (
          !isScorekeeper && (
            <Card className="p-5">
              <h2 className="text-base font-bold text-ink">{t.registrationOpen ? 'Registration is open' : 'Registration'}</h2>
              <p className="mt-1 text-sm text-muted">{t.registrationOpen ? 'Send your team for the organizer to approve.' : 'Registration is not open for this tournament right now.'}</p>
              {t.registrationOpen && <Button as={Link} to={`/tournaments/${t.id}/register`} className="mt-4 w-full" icon={UserPlus}>Register your {individual ? 'entry' : 'team'}</Button>}
              <p className="mt-3 text-xs text-muted">Manage your teams on the <Link to="/teams" className="font-semibold text-accent hover:underline">My teams</Link> page.</p>
            </Card>
          )
        )}
      </div>

      <Modal open={adding} onClose={() => setAdding(false)} title={individual ? 'Add a player' : 'Create and add a team'} size="md">
        <TeamForm individual={individual} submitLabel={individual ? 'Add player' : 'Create & add'} onCancel={() => setAdding(false)}
          onSubmit={async data => { await addDirect({ team: data }); setAdding(false); }} />
      </Modal>
    </div>
  );
}
