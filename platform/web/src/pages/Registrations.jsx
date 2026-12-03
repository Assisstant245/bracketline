import { useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Check, ClipboardList, Clock, Star, Undo2, UserPlus, X } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync, useDebounced } from '../lib/hooks';
import { useTournamentLive } from '../lib/live';
import { useConfirm, useToast } from '../lib/toast';
import { REGISTRATION_STATUS, fmtDateTime, timeAgo } from '../lib/format';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, Modal, PageLoader, ProgressBar, Textarea, cx } from '../components/ui';

const TABS = [['pending', 'Pending'], ['approved', 'Approved'], ['waitlisted', 'Waitlisted'], ['rejected', 'Rejected'], ['withdrawn', 'Withdrawn']];

function Roster({ team }) {
  return (
    <div className="mt-3 rounded-xl bg-slate-50 p-3">
      {team.description && <p className="mb-2 text-sm text-slate-600">{team.description}</p>}
      {team.players.length === 0 ? <p className="text-sm text-muted">No players listed.</p> : (
        <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {team.players.map(p => (
            <li key={p.id} className="flex items-center gap-2 text-sm">
              {p.isCaptain ? <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400" aria-label="Captain" /> : <span className="w-3.5" />}
              <span className="truncate font-medium text-ink">{p.name}</span>
              <span className="ml-auto shrink-0 text-xs text-muted">{[p.role, p.jerseyNumber != null ? `#${p.jerseyNumber}` : null].filter(Boolean).join(' · ')}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Reject / waitlist need a short reason that the team will read. */
function ReasonDialog({ title, label, required, confirm, onClose, onSubmit }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); try { await onSubmit(reason.trim()); } finally { setBusy(false); } };
  return (
    <Modal open onClose={onClose} title={title} size="sm"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant={required ? 'danger' : 'primary'} loading={busy} disabled={required && !reason.trim()} onClick={go}>{confirm}</Button></>}>
      <Field label={label} required={required} hint="The team manager is notified with this message.">
        {id => <Textarea id={id} autoFocus value={reason} maxLength={300} rows={3} onChange={e => setReason(e.target.value)} />}
      </Field>
    </Modal>
  );
}

/**
 * Registration approval management (organizer): pending, approved, waitlisted, rejected and withdrawn teams with their
 * rosters. Participants see this page as "My registration": the status of the teams they applied with.
 */
export default function Registrations() {
  const { t, reload, canManage } = useOutletContext();
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState('pending');
  const [open, setOpen] = useState(() => new Set());
  const [dialog, setDialog] = useState(null);
  const { data, error, loading, reload: reloadList } = useAsync(() => api(`/tournaments/${t.id}/registrations`), [t.id]);
  const refresh = useDebounced(() => { reloadList({ silent: true }); reload({ silent: true }); }, 300);
  useTournamentLive(t.slug, { onChange: refresh });

  if (loading && !data) return <PageLoader />;
  if (error) return <ErrorState error={error} retry={reloadList} />;
  const regs = data.registrations, counts = data.counts || {};

  const run = async (id, action, body, ok) => {
    try { await api(`/registrations/${id}/${action}`, { method: 'POST', body: body || {} }); toast(ok); await reloadList({ silent: true }); await reload({ silent: true }); }
    catch (e) { toast.error(e.message); }
  };
  const toggle = id => setOpen(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const withdraw = async r => {
    if (!(await confirm({ title: 'Withdraw this registration?', message: `${r.team.name} will no longer take part in ${t.name}.`, confirmLabel: 'Withdraw', danger: true }))) return;
    run(r.id, 'withdraw', {}, 'Registration withdrawn');
  };

  /* ----- participant view ----- */
  if (!canManage) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        {regs.length === 0 ? (
          <EmptyState icon={ClipboardList} title="You have not registered a team yet" text={t.registrationOpen ? 'Send one of your teams for approval.' : 'Registration is not open for this tournament.'}
            action={t.registrationOpen && <Button as={Link} to="../register" icon={UserPlus}>Register your team</Button>} />
        ) : regs.map(r => {
          const st = REGISTRATION_STATUS[r.status];
          return (
            <Card key={r.id} className="p-5">
              <div className="flex items-start gap-4">
                <Avatar name={r.team.name} src={r.team.logoUrl} size="lg" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><h3 className="text-base font-bold text-ink">{r.team.name}</h3><Badge tone={st.tone}>{st.label}</Badge></div>
                  <p className="mt-1 text-xs text-muted">Submitted {timeAgo(r.createdAt)}{r.reviewedBy ? ` · reviewed by ${r.reviewedBy.name}` : ''}</p>
                  {r.status === 'pending' && <p className="mt-2 text-sm text-amber-700">Waiting for the organizer to review your team.</p>}
                  {r.status === 'approved' && <p className="mt-2 text-sm text-emerald-700">You are in! Your team is on the official participants list.</p>}
                  {r.status === 'waitlisted' && <p className="mt-2 text-sm text-accent-600">You are on the waitlist.{r.reason ? ` ${r.reason}` : ''}</p>}
                  {r.status === 'rejected' && <p className="mt-2 rounded-lg bg-red-50 p-3 text-sm text-live"><b>Reason:</b> {r.reason}</p>}
                </div>
                {['pending', 'approved', 'waitlisted'].includes(r.status) && <Button size="sm" variant="secondary" icon={Undo2} onClick={() => withdraw(r)}>Withdraw</Button>}
              </div>
              <button onClick={() => toggle(r.id)} className="mt-3 text-xs font-semibold text-accent hover:underline">{open.has(r.id) ? 'Hide roster' : `Show roster (${r.team.players.length})`}</button>
              {open.has(r.id) && <Roster team={r.team} />}
            </Card>
          );
        })}
        {t.registrationOpen && regs.length > 0 && <div className="text-center"><Button as={Link} to="../register" variant="secondary" icon={UserPlus}>Register another team</Button></div>}
      </div>
    );
  }

  /* ----- organizer view ----- */
  const shown = regs.filter(r => r.status === tab);
  const full = t.participantCount >= t.maxParticipants;
  return (
    <div className="space-y-5">
      <Card className="flex flex-wrap items-center gap-5 p-5">
        <div className="min-w-[14rem] flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Approved {t.participantType === 'individual' ? 'players' : 'teams'}</p>
          <p className="text-2xl font-extrabold text-ink">{t.participantCount} <span className="text-base font-semibold text-muted">/ {t.maxParticipants}</span></p>
          <div className="mt-2"><ProgressBar value={(t.participantCount / t.maxParticipants) * 100} tone={full ? 'neon' : 'accent'} label="Capacity" /></div>
        </div>
        <div className="text-sm text-muted">
          {t.hasBracket ? 'The bracket is generated, so decisions are locked.' : full ? 'The tournament is full. New teams can only join the waitlist.' : `${t.maxParticipants - t.participantCount} places left.`}
          {t.registrationDeadline && <p className="mt-1 flex items-center gap-1"><Clock className="h-3.5 w-3.5" />Deadline {fmtDateTime(t.registrationDeadline)}</p>}
        </div>
      </Card>

      <div className="scroll-thin flex gap-1 overflow-x-auto rounded-xl bg-slate-200/70 p-1" role="tablist">
        {TABS.map(([v, l]) => (
          <button key={v} role="tab" aria-selected={tab === v} onClick={() => setTab(v)}
            className={cx('flex shrink-0 items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition', tab === v ? 'bg-white text-ink shadow' : 'text-muted hover:text-ink')}>
            {l}<span className={cx('rounded-full px-1.5 py-0.5 text-xs font-bold leading-none', v === 'pending' && counts.pending > 0 ? 'bg-live text-white' : 'bg-slate-300/60 text-slate-600')}>{counts[v] ?? 0}</span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <EmptyState icon={ClipboardList} title={`No ${tab} registrations`} text={tab === 'pending' ? 'New applications from participants appear here for you to review.' : undefined} />
      ) : (
        <div className="space-y-3">
          {shown.map(r => (
            <Card key={r.id} className="p-5">
              <div className="flex flex-wrap items-start gap-4">
                <Avatar name={r.team.name} src={r.team.logoUrl} size="lg" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><h3 className="text-base font-bold text-ink">{r.team.name}</h3><Badge tone={REGISTRATION_STATUS[r.status].tone}>{REGISTRATION_STATUS[r.status].label}</Badge></div>
                  <p className="mt-1 text-xs text-muted">{r.team.players.length} players · submitted by {r.submittedBy?.name || 'the organizer'} · {fmtDateTime(r.createdAt)}</p>
                  {r.reason && <p className="mt-2 text-sm text-slate-600"><b>{r.status === 'rejected' ? 'Reason' : 'Note'}:</b> {r.reason}</p>}
                  <button onClick={() => toggle(r.id)} className="mt-2 text-xs font-semibold text-accent hover:underline">{open.has(r.id) ? 'Hide team details' : 'View team details'}</button>
                </div>
                {!t.hasBracket && r.status !== 'withdrawn' && (
                  <div className="flex flex-wrap gap-2">
                    {r.status !== 'approved' && <Button size="sm" variant="success" icon={Check} disabled={full} title={full ? 'The tournament is full' : undefined} onClick={() => run(r.id, 'approve', {}, `${r.team.name} approved`)}>Approve</Button>}
                    {['pending', 'approved'].includes(r.status) && <Button size="sm" variant="secondary" onClick={() => setDialog({ r, action: 'waitlist' })}>Waitlist</Button>}
                    {r.status !== 'rejected' && <Button size="sm" variant="secondary" icon={X} className="!text-live" onClick={() => setDialog({ r, action: 'reject' })}>Reject</Button>}
                  </div>
                )}
              </div>
              {open.has(r.id) && <Roster team={r.team} />}
            </Card>
          ))}
        </div>
      )}

      {dialog && (
        <ReasonDialog key={dialog.r.id + dialog.action} title={dialog.action === 'reject' ? `Reject ${dialog.r.team.name}` : `Waitlist ${dialog.r.team.name}`}
          label={dialog.action === 'reject' ? 'Reason for rejecting' : 'Note for the team (optional)'} required={dialog.action === 'reject'} confirm={dialog.action === 'reject' ? 'Reject team' : 'Add to waitlist'}
          onClose={() => setDialog(null)}
          onSubmit={async reason => { await run(dialog.r.id, dialog.action, { reason }, dialog.action === 'reject' ? 'Team rejected and notified' : 'Team waitlisted'); setDialog(null); }} />
      )}
    </div>
  );
}
