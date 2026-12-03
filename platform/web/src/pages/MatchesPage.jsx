import { useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { CalendarClock, Eye, Mail, Settings2, Swords, Trash2, UserRound, Zap } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useAsync } from '../lib/hooks';
import { useToast } from '../lib/toast';
import { useMatches } from '../lib/useMatches';
import { fmtDateTime, sideScore } from '../lib/format';
import { Button, Card, CardHeader, EmptyState, ErrorState, Input, MatchStatusBadge, PageLoader, Select, cx } from '../components/ui';
import MatchPanel from '../components/MatchPanel';

const FILTERS = [['all', 'All'], ['live', 'Live'], ['upcoming', 'Upcoming'], ['completed', 'Completed'], ['cancelled', 'Cancelled']];

/** The organizer's scorekeeper pool: people allowed to score the matches they are assigned to. */
function Scorekeepers({ t }) {
  const toast = useToast();
  const { data, reload } = useAsync(() => api(`/tournaments/${t.id}/scorekeepers`), [t.id]);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async e => {
    e.preventDefault(); setBusy(true);
    try { await api(`/tournaments/${t.id}/scorekeepers`, { method: 'POST', body: { email } }); toast('Scorekeeper added'); setEmail(''); reload({ silent: true }); } catch (x) { toast.error(x.message); } finally { setBusy(false); }
  };
  const drop = async s => { try { await api(`/tournaments/${t.id}/scorekeepers/${s.id}`, { method: 'DELETE' }); toast('Scorekeeper removed'); reload({ silent: true }); } catch (x) { toast.error(x.message); } };
  return (
    <Card>
      <CardHeader title="Scorekeepers" subtitle="Assign one to a match from its Manage dialog. They can only score their own matches." />
      <div className="space-y-3 p-5">
        <form onSubmit={add} className="flex flex-wrap gap-2" noValidate>
          <Input type="email" aria-label="Scorekeeper email" placeholder="scorekeeper@example.com" value={email} onChange={e => setEmail(e.target.value)} className="min-w-[14rem] flex-1" />
          <Button type="submit" icon={Mail} loading={busy} disabled={!email.trim()}>Add</Button>
        </form>
        {data?.scorekeepers?.length ? (
          <ul className="divide-y divide-line">
            {data.scorekeepers.map(s => (
              <li key={s.id} className="flex items-center gap-3 py-2 text-sm"><UserRound className="h-4 w-4 text-muted" /><span className="min-w-0 flex-1 truncate"><b className="text-ink">{s.name}</b> <span className="text-muted">{s.email} · {s.matches} {s.matches === 1 ? 'match' : 'matches'}</span></span>
                <Button size="sm" variant="ghost" aria-label={`Remove ${s.name}`} onClick={() => drop(s)}><Trash2 className="h-4 w-4 text-live" /></Button></li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted">No scorekeepers yet. They need an account with the scorekeeper role.</p>}
      </div>
    </Card>
  );
}

/** Match management: every match of the tournament in a filterable list. */
export default function MatchesPage() {
  const { t, reload, canManage } = useOutletContext();
  const { user } = useAuth();
  const { matches, loading, error, reload: reloadMatches, patch } = useMatches(t.id, t.slug);
  const [filter, setFilter] = useState('all');
  const [round, setRound] = useState('');
  const [selected, setSelected] = useState(null);

  const playable = useMemo(() => matches.filter(m => !m.isBye && (m.status !== 'cancelled' || !!m.cancelReason)).filter(m => canManage || user?.role !== 'scorekeeper' || m.scorekeeper?.id === user?.id), [matches, canManage, user]);
  const rounds = useMemo(() => [...new Set(playable.map(m => m.roundName))], [playable]);
  const counts = useMemo(() => ({
    all: playable.length, live: playable.filter(m => m.status === 'live' || m.status === 'paused').length,
    upcoming: playable.filter(m => m.status === 'upcoming').length, completed: playable.filter(m => m.status === 'completed').length, cancelled: playable.filter(m => m.status === 'cancelled').length,
  }), [playable]);
  const shown = playable.filter(m => (filter === 'all' || (filter === 'live' ? m.status === 'live' || m.status === 'paused' : m.status === filter)) && (!round || m.roundName === round));
  const selectedMatch = matches.find(m => m.id === selected);

  if (!t.hasBracket) return <EmptyState icon={Swords} title="No matches yet" text="Matches are created when the bracket is generated." action={canManage && <Button as={Link} to="../bracket">Go to bracket</Button>} />;
  if (loading && !matches.length) return <PageLoader />;
  if (error) return <ErrorState error={error} retry={reloadMatches} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="scroll-thin flex gap-1 overflow-x-auto rounded-xl bg-slate-200/70 p-1" role="tablist">
          {FILTERS.map(([v, l]) => (
            <button key={v} role="tab" aria-selected={filter === v} onClick={() => setFilter(v)}
              className={cx('shrink-0 rounded-lg px-3.5 py-2 text-sm font-semibold transition', filter === v ? 'bg-white text-ink shadow' : 'text-muted hover:text-ink')}>
              {l} <span className="ml-1 text-xs opacity-60">{counts[v]}</span>
            </button>
          ))}
        </div>
        <Select aria-label="Round" value={round} onChange={e => setRound(e.target.value)} className="sm:!w-56"><option value="">All rounds</option>{rounds.map(r => <option key={r}>{r}</option>)}</Select>
      </div>

      {shown.length === 0 ? <EmptyState icon={Swords} title="No matches here" text="Try another filter." /> : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {shown.map(m => {
              const known = m.p1?.id && m.p2?.id;
              return (
                <li key={m.id} className="grid items-center gap-3 px-4 py-3.5 sm:grid-cols-[9rem_1fr_auto_12rem_auto] sm:gap-4">
                  <div className="text-xs"><p className="font-bold uppercase tracking-wide text-muted">{m.roundName}</p><p className="text-muted">{m.side}{m.round} · {m.pos + 1}</p></div>
                  <div className="min-w-0 text-sm font-semibold text-ink">
                    <span className={cx('truncate', m.winnerSlot === 1 && 'text-emerald-700')}>{m.p1?.name || <i className="text-slate-400">TBD</i>}</span>
                    <span className="mx-2 text-xs font-normal text-muted">vs</span>
                    <span className={cx('truncate', m.winnerSlot === 2 && 'text-emerald-700')}>{m.p2?.name || <i className="text-slate-400">TBD</i>}</span>
                  </div>
                  <div className="text-lg font-extrabold tabular-nums text-ink">{known && m.status !== 'upcoming' && m.status !== 'cancelled' ? `${sideScore(t.sport, m, 1)} – ${sideScore(t.sport, m, 2)}` : <span className="text-sm font-medium text-slate-300">– : –</span>}</div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted"><MatchStatusBadge status={m.status} /><span className="flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" />{fmtDateTime(m.scheduledAt)}</span>{m.scorekeeper && <span className="flex items-center gap-1"><UserRound className="h-3.5 w-3.5" />{m.scorekeeper.name}</span>}</div>
                  {(() => { const mine = m.scorekeeper?.id === user?.id; return <Button size="sm" variant={(canManage || mine) && known ? 'primary' : 'secondary'} icon={canManage ? Settings2 : mine ? Zap : Eye} onClick={() => setSelected(m.id)}>{canManage ? 'Manage' : mine ? 'Score' : 'View'}</Button>; })()}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      {canManage && <Scorekeepers t={t} />}
      {selectedMatch && <MatchPanel match={{ ...selectedMatch, tournamentName: t.name }} sport={t.sport} manage={canManage} canScore={selectedMatch.scorekeeper?.id === user?.id} onClose={() => setSelected(null)} onChanged={m => { patch(m); reload({ silent: true }); }} />}
    </div>
  );
}
