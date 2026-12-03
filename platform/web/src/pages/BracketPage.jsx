import { useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { AlertTriangle, Check, CircleDashed, GitBranch, RotateCcw, Sparkles, Users, X } from 'lucide-react';
import { api } from '../lib/api';
import { useConfirm, useToast } from '../lib/toast';
import { useMatches } from '../lib/useMatches';
import { Button, Card, CardHeader, EmptyState, ErrorState, PageLoader } from '../components/ui';
import BracketView from '../components/BracketView';
import MatchPanel from '../components/MatchPanel';

const MIN = { single: 2, double: 3 };

function Requirement({ ok, children }) {
  return (
    <li className="flex items-start gap-2.5 text-sm">
      <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${ok ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-500'}`}>{ok ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}</span>
      <span className={ok ? 'text-ink' : 'text-muted'}>{children}</span>
    </li>
  );
}

/** Bracket management: generate, view and reset the bracket; open any match to score it. */
export default function BracketPage() {
  const { t, reload, canManage } = useOutletContext();
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(null);
  const { matches, loading, error, reload: reloadMatches, patch } = useMatches(t.id, t.slug);

  const min = MIN[t.format];
  const enough = t.participantCount >= min;
  const played = matches.some(m => !m.isBye && ['live', 'paused', 'completed'].includes(m.status));

  const generate = async (force = false) => {
    setBusy(true);
    try {
      await api(`/tournaments/${t.id}/bracket`, { method: 'POST', body: { force } });
      toast('Bracket generated');
      await Promise.all([reload({ silent: true }), reloadMatches({ silent: true })]);
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const regenerate = async () => {
    const ok = await confirm({
      title: played ? 'Delete results and regenerate?' : 'Regenerate the bracket?',
      message: played ? 'Matches have already been played. Regenerating deletes ALL scores and results and starts again from the current seeding.' : 'The bracket will be rebuilt from the current seeding.',
      confirmLabel: played ? 'Delete results & regenerate' : 'Regenerate', danger: played,
    });
    if (ok) generate(played);
  };
  const reset = async () => {
    if (!(await confirm({ title: 'Reset the bracket?', message: 'The bracket and every score are deleted. You can then change seeds or participants and generate it again.', confirmLabel: 'Reset bracket', danger: true }))) return;
    try { await api(`/tournaments/${t.id}/bracket`, { method: 'DELETE' }); toast('Bracket reset'); await Promise.all([reload({ silent: true }), reloadMatches({ silent: true })]); }
    catch (e) { toast.error(e.message); }
  };

  if (loading && !matches.length && t.hasBracket) return <PageLoader />;
  if (error) return <ErrorState error={error} retry={reloadMatches} />;

  if (!t.hasBracket) {
    return (
      <div className="mx-auto max-w-2xl">
        <Card>
          <CardHeader title="Generate the bracket" subtitle={`${t.format === 'double' ? 'Double' : 'Single'} elimination`} />
          <div className="space-y-5 p-5">
            <ul className="space-y-3">
              <Requirement ok={enough}>At least {min} {t.participantType === 'individual' ? 'players' : 'teams'} registered <span className="text-muted">(currently {t.participantCount})</span></Requirement>
              <Requirement ok={t.participantCount <= t.maxParticipants}>Within the capacity of {t.maxParticipants}</Requirement>
              <Requirement ok={t.participantCount > 0}>Seeding is set <span className="text-muted">(order of the {t.participantType === 'individual' ? 'players' : 'teams'} list)</span></Requirement>
            </ul>
            <div className="rounded-xl bg-slate-50 p-4 text-sm text-muted">
              <p className="mb-1 flex items-center gap-2 font-semibold text-ink"><Sparkles className="h-4 w-4 text-accent" />What happens</p>
              First-round matches are created from the seeding (1 vs the weakest). If the number of participants is not a power of two, the top seeds get byes. Winners advance automatically{t.format === 'double' ? ', losers drop into the losers bracket, and the grand final is set up' : ''}. The tournament becomes <b>Ongoing</b>.
            </div>
            {canManage ? (
              <div className="flex flex-wrap gap-2">
                <Button size="lg" icon={GitBranch} disabled={!enough} loading={busy} onClick={() => generate(false)}>Generate bracket</Button>
                <Button as={Link} to="../teams" variant="secondary" size="lg" icon={Users}>Edit seeding</Button>
              </div>
            ) : <p className="text-sm text-muted">The organizer has not generated the bracket yet.</p>}
            {!enough && canManage && <p className="flex items-center gap-2 text-sm font-medium text-amber-700"><AlertTriangle className="h-4 w-4" />Add {min - t.participantCount} more to reach the minimum.</p>}
          </div>
        </Card>
      </div>
    );
  }

  const selectedMatch = matches.find(m => m.id === selected);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">{canManage ? 'Click a match to start it, enter scores or schedule it.' : 'Click a match for details.'} Scores update live.</p>
        {canManage && (
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" icon={RotateCcw} loading={busy} onClick={regenerate}>Regenerate</Button>
            <Button variant="secondary" size="sm" icon={CircleDashed} onClick={reset}>Reset</Button>
          </div>
        )}
      </div>
      {matches.length === 0 ? <EmptyState icon={GitBranch} title="No matches" /> : <BracketView matches={matches} sport={t.sport} format={t.format} onSelect={m => setSelected(m.id)} />}
      {selectedMatch && (
        <MatchPanel match={{ ...selectedMatch, tournamentName: t.name }} sport={t.sport} manage={canManage} onClose={() => setSelected(null)}
          onChanged={m => { patch(m); reload({ silent: true }); }} />
      )}
    </div>
  );
}
