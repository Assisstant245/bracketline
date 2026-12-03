import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw, CheckCircle2, Flag, History, CalendarClock, MapPin, Ban, Undo2, UserRound, Plus, Minus, Timer, Zap, ListOrdered } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useToast } from '../lib/toast';
import {
  PERIODS, WICKET_METHODS, clockSeconds, fmtClock, fmtDateTime, fromLocalInput, periodLabel, scoreSteps, sideScore, timeAgo, toLocalInput,
} from '../lib/format';
import { Badge, Button, Field, Input, MatchStatusBadge, Modal, Select, Spinner, Textarea, cx } from './ui';

const EVENT = { start: 'Match started', score: 'Score updated', pause: 'Paused', resume: 'Resumed', complete: 'Match completed', edit: 'Result corrected', reopen: 'Re-opened', cancel: 'Cancelled', restore: 'Restored' };
const EVENT_ICON = { goal: '⚽', own_goal: '⚽', card: '🟨', foul: '✋', substitution: '🔁', timeout: '⏱', wicket: '☝️', four: '4️⃣', six: '6️⃣', boundary: '🏏', note: '📝', period: '🚩' };

/** A clock that ticks on the screen, driven by the server's start time so every viewer sees the same value. */
function LiveClock({ clock }) {
  const [, tick] = useState(0);
  useEffect(() => { if (!clock?.running) return undefined; const i = setInterval(() => tick(n => n + 1), 500); return () => clearInterval(i); }, [clock?.running]);
  if (!clock) return null;
  return <span className="font-mono text-2xl font-extrabold tabular-nums text-ink" aria-label="Match clock">{fmtClock(clockSeconds(clock))}</span>;
}

function Side({ slot, score, won, big, onMinus, steps, onAdd, editable, tie, picked, onPick, input, setInput, batting }) {
  return (
    <div className={cx('rounded-2xl border p-4 text-center transition', won ? 'border-emerald-300 bg-emerald-50/60' : batting ? 'border-accent/50 bg-accent-100/30' : 'border-line bg-white')}>
      <p className="truncate text-sm font-bold text-ink">{slot?.name || 'TBD'}</p>
      <p className="text-xs text-muted">{batting ? 'Batting' : slot?.seed ? `Seed ${slot.seed}` : ' '}</p>
      <p className={cx('my-2 font-extrabold tabular-nums text-ink', big ? 'text-4xl' : 'text-5xl')} aria-live="polite">{score}</p>
      {editable && (
        <>
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <Button size="sm" variant="secondary" onClick={onMinus} aria-label="Minus one">−1</Button>
            {steps.map(s => <Button key={s} size="sm" variant="dark" onClick={() => onAdd(s)}>+{s}</Button>)}
          </div>
          {setInput && <Input type="number" min="0" max="9999" inputMode="numeric" aria-label="Set score" value={input} onChange={e => setInput(Math.max(0, Math.min(9999, parseInt(e.target.value || '0', 10) || 0)))} className="mx-auto mt-3 !w-28 text-center font-bold" />}
        </>
      )}
      {tie && (
        <label className={cx('mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-lg border px-2 py-1.5 text-xs font-semibold', picked ? 'border-accent bg-accent-100 text-accent-600' : 'border-line text-muted')}>
          <input type="radio" name="winner" checked={picked} onChange={onPick} className="accent-accent" /> Winner
        </label>
      )}
    </div>
  );
}

/** Cricket: who is out and how. Adds a wicket to the batting side and a timeline entry. */
function WicketDialog({ m, onClose, onSubmit }) {
  const [f, setF] = useState({ batter: '', method: 'bowled', bowler: '', fielder: '', runs: '' });
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const needsFielder = ['caught', 'run_out', 'stumped'].includes(f.method);
  const submit = e => { e.preventDefault(); onSubmit(f); };
  return (
    <Modal open onClose={onClose} title="Wicket" size="md">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Batter out">{i => <Input id={i} autoFocus value={f.batter} maxLength={40} onChange={e => set('batter', e.target.value)} placeholder="Player name" />}</Field>
          <Field label="How out">{i => <Select id={i} value={f.method} onChange={e => set('method', e.target.value)}>{WICKET_METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>}</Field>
          <Field label="Bowler">{i => <Input id={i} value={f.bowler} maxLength={40} onChange={e => set('bowler', e.target.value)} placeholder="Bowled by" />}</Field>
          {needsFielder && <Field label={f.method === 'stumped' ? 'Wicket-keeper' : 'Fielder'}>{i => <Input id={i} value={f.fielder} maxLength={40} onChange={e => set('fielder', e.target.value)} />}</Field>}
          <Field label="Batter's runs"><Input type="number" min="0" max="999" value={f.runs} onChange={e => set('runs', e.target.value)} /></Field>
        </div>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="danger">Record wicket</Button></div>
      </form>
    </Modal>
  );
}

/** Football / generic: who scored. */
function GoalDialog({ side, m, onClose, onSubmit }) {
  const [who, setWho] = useState('');
  const name = (side === 1 ? m.p1 : m.p2)?.name;
  return (
    <Modal open onClose={onClose} title={`Goal for ${name}`} size="sm">
      <form onSubmit={e => { e.preventDefault(); onSubmit(who); }} className="space-y-4">
        <Field label="Scorer (optional)">{i => <Input id={i} autoFocus value={who} maxLength={40} onChange={e => setWho(e.target.value)} />}</Field>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit">Add goal</Button></div>
      </form>
    </Modal>
  );
}

/**
 * Match details. Everyone sees the scoreboard and timeline. The organizer (manage) and the assigned scorekeeper
 * (canScore) also get the sport specific live scoring controls. The organizer alone can schedule, assign and cancel.
 */
export default function MatchPanel({ match: m, sport, manage, canScore, onClose, onChanged }) {
  const toast = useToast();
  const scorer = !!(manage || canScore);
  const [busy, setBusy] = useState(null);
  const [s1, setS1] = useState(m?.score1 ?? 0);
  const [s2, setS2] = useState(m?.score2 ?? 0);
  const [winner, setWinner] = useState(null);
  const [editing, setEditing] = useState(false);
  const [when, setWhen] = useState(toLocalInput(m?.scheduledAt));
  const [venue, setVenue] = useState(m?.venue || '');
  const [details, setDetails] = useState(m?.details || '');
  const [dlg, setDlg] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const detail = useAsync(() => (m ? api(`/matches/${m.id}`) : Promise.resolve(null)), [m?.id]);
  const sks = useAsync(() => (manage && m ? api(`/tournaments/${m.tournamentId}/scorekeepers`) : Promise.resolve(null)), [manage, m?.tournamentId]);

  useEffect(() => { if (m) { setS1(m.score1); setS2(m.score2); } }, [m?.score1, m?.score2, m?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (m) { setWhen(toLocalInput(m.scheduledAt)); setVenue(m.venue || ''); setDetails(m.details || ''); setWinner(null); setEditing(false); } }, [m?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // a score change made by somebody else adds to the timeline: refresh it
  useEffect(() => { if (m) detail.reload({ silent: true }); }, [m?.score1, m?.score2, m?.status, m?.live?.period, m?.live?.innings]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!m) return null;

  const live = m.status === 'live' || m.status === 'paused';
  const known = m.p1?.id && m.p2?.id;
  const done = m.status === 'completed';
  const cancelled = m.status === 'cancelled' && !!m.cancelReason;
  const L = m.live || {};
  const cricket = sport === 'cricket', timed = sport === 'football' || sport === 'basketball';
  const scoring = scorer && editing;
  const tie = scoring && s1 === s2;
  const batting = cricket ? L.batting || 1 : null;
  const timeline = detail.data?.timeline || [];
  const history = detail.data?.history || [];

  const post = async (action, body = {}, okMsg) => {
    setBusy(action);
    try {
      const r = await api(`/matches/${m.id}/${action}`, { method: 'POST', body });
      onChanged?.(r.match);
      detail.reload({ silent: true });
      if (okMsg) toast(okMsg);
      return r.match;
    } catch (e) { toast.error(e.message); return null; } finally { setBusy(null); }
  };
  const add = (side, n, extra = {}) => {
    const a = side === 1 ? m.score1 : m.score2;
    const next = Math.max(0, a + n);
    const body = side === 1 ? { score1: next, score2: m.score2 } : { score1: m.score1, score2: next };
    return post('score', { ...body, ...extra });
  };
  const live_ = patch => post('live', { live: patch });
  const clock = a => post('live', { live: { clock: { action: a, ...(a === 'start' && !L.clock ? { direction: 'up' } : {}) } } });
  const complete = async () => {
    if ((tie || (live && !editing && m.score1 === m.score2)) && !winner) { setEditing(true); return toast.error('The scores are level: choose the winner first.'); }
    const a = editing ? s1 : m.score1, b = editing ? s2 : m.score2;
    const r = await post('complete', { score1: a, score2: b, ...(winner ? { winner } : {}) }, 'Result saved. The winner has advanced.');
    if (r) { setEditing(false); setWinner(null); }
  };
  const wicket = async f => {
    const wk = [...(L.wickets || [0, 0])];
    wk[batting - 1] = Math.min(10, (wk[batting - 1] || 0) + 1);
    const detailObj = { method: f.method };
    if (f.batter.trim()) detailObj.batter = f.batter.trim();
    if (f.bowler.trim()) detailObj.bowler = f.bowler.trim();
    if (f.fielder.trim()) detailObj.fielder = f.fielder.trim();
    if (f.runs !== '') detailObj.runs = Number(f.runs);
    const label = `${f.batter.trim() || 'Batter'} ${WICKET_METHODS.find(([v]) => v === f.method)?.[1].toLowerCase()}${f.bowler.trim() ? ` b ${f.bowler.trim()}` : ''}`;
    const ok = await post('live', { live: { [`wickets${batting}`]: wk[batting - 1] }, event: { type: 'wicket', side: batting, label, detail: detailObj } });
    if (ok) setDlg(null);
  };
  const goal = async (side, who) => {
    const next = (side === 1 ? m.score1 : m.score2) + 1;
    const r = await post('score', { score1: side === 1 ? next : m.score1, score2: side === 2 ? next : m.score2, event: { type: 'goal', side, label: who ? `Goal: ${who}` : 'Goal' } });
    if (r) setDlg(null);
  };
  const addEvent = (type, side, label) => post('event', { event: { type, side, label } });
  const run = (side, n) => add(side, n, n === 4 || n === 6 ? { event: { type: n === 4 ? 'four' : 'six', side, label: n === 4 ? 'Four' : 'Six' } } : {});
  const setOvers = (side, v) => { if (/^\d{1,3}(\.[0-5])?$/.test(v)) live_({ [`overs${side}`]: v }); else toast.error('Overs look like 14.2 (14 overs and 2 balls)'); };

  const doCancel = async () => {
    const r = await post('cancel', { reason: cancelReason }, 'Match cancelled');
    if (r) { setCancelling(false); setCancelReason(''); }
  };

  const steps = sport === 'basketball' ? [1, 2, 3] : cricket ? [1, 2, 4, 6] : scoreSteps(sport);
  const periodList = PERIODS[sport];

  return (
    <Modal open onClose={onClose} size="lg" title={`${m.tournamentName ? m.tournamentName + ' · ' : ''}${m.roundName}`}
      footer={<Button variant="secondary" onClick={onClose}>Close</Button>}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <MatchStatusBadge status={m.status} />
          {L.period && live && <Badge tone="slate">{periodLabel(L.period)}</Badge>}
          {cricket && live && L.innings && <Badge tone="slate">Innings {L.innings}</Badge>}
          {L.clock && live && <span className="flex items-center gap-1.5 text-muted"><Timer className="h-4 w-4" /><LiveClock clock={L.clock} /></span>}
          <span className="flex items-center gap-1 text-muted"><CalendarClock className="h-4 w-4" />{fmtDateTime(m.scheduledAt)}</span>
          {m.venue && <span className="flex items-center gap-1 text-muted"><MapPin className="h-4 w-4" />{m.venue}</span>}
          {m.scorekeeper && <span className="flex items-center gap-1 text-muted"><UserRound className="h-4 w-4" />Scorer: {m.scorekeeper.name}</span>}
        </div>
        {cancelled && <p role="status" className="rounded-xl bg-slate-100 p-3 text-sm text-slate-700"><b>Cancelled:</b> {m.cancelReason}</p>}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-start">
          <Side slot={m.p1} score={scoring ? s1 : sideScore(sport, m, 1)} big={cricket} won={done && m.winnerSlot === 1} batting={cricket && live && batting === 1}
            editable={scoring} steps={steps} onMinus={() => setS1(Math.max(0, s1 - 1))} onAdd={n => setS1(s1 + n)} input={s1} setInput={setS1} tie={tie} picked={winner === 1} onPick={() => setWinner(1)} />
          <span className="self-center text-center text-sm font-extrabold text-slate-400">VS</span>
          <Side slot={m.p2} score={scoring ? s2 : sideScore(sport, m, 2)} big={cricket} won={done && m.winnerSlot === 2} batting={cricket && live && batting === 2}
            editable={scoring} steps={steps} onMinus={() => setS2(Math.max(0, s2 - 1))} onAdd={n => setS2(s2 + n)} input={s2} setInput={setS2} tie={tie} picked={winner === 2} onPick={() => setWinner(2)} />
        </div>
        {cricket && (L.overs?.[0] || L.overs?.[1]) && <p className="text-center text-xs text-muted">Overs: {m.p1?.name} {L.overs?.[0] || '0'} · {m.p2?.name} {L.overs?.[1] || '0'}</p>}
        {tie && <p className="text-center text-xs font-medium text-amber-600">Scores are level. Pick the winner (for example after a super over, extra time or a forfeit).</p>}
        {m.details && !manage && <p className="rounded-lg bg-slate-50 p-3 text-sm text-muted">{m.details}</p>}

        {/* ---------- live scoring controls (organizer or assigned scorekeeper) ---------- */}
        {scorer && live && !editing && (
          <div className="space-y-4 rounded-2xl border border-accent/30 bg-accent-100/20 p-4">
            <h3 className="flex items-center gap-2 text-sm font-bold text-ink"><Zap className="h-4 w-4 text-accent" />Live scoring</h3>

            {cricket && (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Batting now">{i => <Select id={i} value={batting} onChange={e => live_({ batting: Number(e.target.value) })}><option value={1}>{m.p1?.name}</option><option value={2}>{m.p2?.name}</option></Select>}</Field>
                  <Field label="Innings">{i => <Select id={i} value={L.innings || 1} onChange={e => live_({ innings: Number(e.target.value) })}>{[1, 2, 3, 4].map(n => <option key={n} value={n}>Innings {n}</option>)}</Select>}</Field>
                  <Field label={`Overs (${(batting === 1 ? m.p1 : m.p2)?.name})`}>{i => <Input id={i} key={`${batting}-${L.overs?.[batting - 1]}`} defaultValue={L.overs?.[batting - 1] || '0'} inputMode="decimal" onBlur={e => { if (e.target.value !== (L.overs?.[batting - 1] || '0')) setOvers(batting, e.target.value.trim()); }} />}</Field>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-muted">Runs for {(batting === 1 ? m.p1 : m.p2)?.name}:</span>
                  {[1, 2, 3, 4, 6].map(n => <Button key={n} size="sm" variant={n >= 4 ? 'dark' : 'secondary'} onClick={() => run(batting, n)}>+{n}</Button>)}
                  <Button size="sm" variant="ghost" icon={Minus} aria-label="Undo one run" onClick={() => add(batting, -1)} />
                  <Button size="sm" variant="danger" onClick={() => setDlg({ type: 'wicket' })}>Wicket</Button>
                  <span className="text-xs text-muted">Wickets: {m.p1?.name} {L.wickets?.[0] ?? 0} · {m.p2?.name} {L.wickets?.[1] ?? 0}</span>
                </div>
              </div>
            )}

            {timed && (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={sport === 'football' ? 'Period' : 'Quarter'}>{i => <Select id={i} value={L.period || ''} onChange={e => live_({ period: e.target.value })}><option value="" disabled>Choose…</option>{periodList.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>}</Field>
                  <div><span className="mb-1.5 block text-sm font-semibold text-ink">Clock</span>
                    <div className="flex items-center gap-2"><LiveClock clock={L.clock || { baseSeconds: 0 }} />
                      {L.clock?.running ? <Button size="sm" variant="secondary" icon={Pause} onClick={() => clock('pause')}>Stop</Button> : <Button size="sm" variant="success" icon={Play} onClick={() => clock('start')}>Start</Button>}
                      <Button size="sm" variant="ghost" icon={RotateCcw} aria-label="Reset clock" onClick={() => clock('reset')} /></div>
                  </div>
                </div>
                {sport === 'football' ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {[1, 2].map(s => { const sl = s === 1 ? m.p1 : m.p2; return (
                      <div key={s} className="flex flex-wrap items-center gap-2 rounded-xl bg-white p-2">
                        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{sl?.name}</span>
                        <Button size="sm" icon={Plus} onClick={() => setDlg({ type: 'goal', side: s })}>Goal</Button>
                        <Button size="sm" variant="ghost" icon={Minus} aria-label={`Undo goal for ${sl?.name}`} onClick={() => add(s, -1)} />
                        <Button size="sm" variant="secondary" onClick={() => addEvent('card', s, 'Yellow card')}>🟨</Button>
                        <Button size="sm" variant="secondary" onClick={() => addEvent('card', s, 'Red card')}>🟥</Button>
                      </div>); })}
                  </div>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {[1, 2].map(s => { const sl = s === 1 ? m.p1 : m.p2; return (
                      <div key={s} className="flex flex-wrap items-center gap-1.5 rounded-xl bg-white p-2">
                        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{sl?.name}</span>
                        {[1, 2, 3].map(n => <Button key={n} size="sm" variant="dark" onClick={() => add(s, n)}>+{n}</Button>)}
                        <Button size="sm" variant="ghost" icon={Minus} aria-label={`Minus one for ${sl?.name}`} onClick={() => add(s, -1)} />
                      </div>); })}
                  </div>
                )}
              </div>
            )}

            {!cricket && !timed && (
              <div className="grid gap-2 sm:grid-cols-2">
                {[1, 2].map(s => { const sl = s === 1 ? m.p1 : m.p2; return (
                  <div key={s} className="flex flex-wrap items-center gap-1.5 rounded-xl bg-white p-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{sl?.name}</span>
                    {steps.map(n => <Button key={n} size="sm" variant="dark" onClick={() => add(s, n)}>+{n}</Button>)}
                    <Button size="sm" variant="ghost" icon={Minus} aria-label={`Minus one for ${sl?.name}`} onClick={() => add(s, -1)} />
                  </div>); })}
              </div>
            )}
          </div>
        )}

        {/* ---------- match state buttons ---------- */}
        {scorer && !m.isBye && !cancelled && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-50 p-3">
            {m.status === 'upcoming' && <>
              <Button variant="success" icon={Play} loading={busy === 'start'} disabled={!known} onClick={() => post('start', periodList ? { live: { period: periodList[0][0] } } : cricket ? { live: { innings: 1, batting: 1 } } : {}, 'Match is live')}>Start match</Button>
              {manage && <Button variant="secondary" icon={Flag} disabled={!known} onClick={() => setEditing(e => !e)}>{editing ? 'Cancel' : 'Enter final result'}</Button>}
            </>}
            {m.status === 'live' && <Button variant="secondary" icon={Pause} loading={busy === 'pause'} onClick={() => post('pause')}>Pause</Button>}
            {m.status === 'paused' && <Button variant="success" icon={Play} loading={busy === 'resume'} onClick={() => post('resume')}>Resume</Button>}
            {(live || (editing && !done)) && <Button icon={CheckCircle2} loading={busy === 'complete'} onClick={complete}>Complete match</Button>}
            {live && !editing && <Button variant="ghost" onClick={() => setEditing(true)}>Edit score manually</Button>}
            {done && manage && !editing && <>
              <Button variant="secondary" onClick={() => setEditing(true)}>Correct result</Button>
              <Button variant="secondary" icon={RotateCcw} loading={busy === 'reopen'} onClick={() => post('reopen', {}, 'Match re-opened')}>Re-open</Button>
            </>}
            {editing && live && <Button variant="secondary" icon={CheckCircle2} loading={busy === 'score'} onClick={async () => { if (await post('score', { score1: s1, score2: s2 })) setEditing(false); }}>Save score</Button>}
            {done && editing && <>
              <Button icon={CheckCircle2} loading={busy === 'complete'} onClick={complete}>Save result</Button>
              <Button variant="ghost" onClick={() => { setEditing(false); setS1(m.score1); setS2(m.score2); }}>Cancel</Button>
            </>}
            {editing && !done && <Button variant="ghost" onClick={() => { setEditing(false); setS1(m.score1); setS2(m.score2); }}>Close editor</Button>}
            {!known && <span className="text-xs text-muted">Waiting for both participants to be decided.</span>}
          </div>
        )}

        {/* ---------- organizer only: cancel / restore ---------- */}
        {manage && !m.isBye && known && (
          <div className="flex flex-wrap items-center gap-2">
            {cancelled ? <Button size="sm" variant="secondary" icon={Undo2} loading={busy === 'restore'} onClick={() => post('restore', {}, 'Match restored')}>Restore match</Button>
              : !done && !cancelling && <Button size="sm" variant="ghost" icon={Ban} className="!text-live" onClick={() => setCancelling(true)}>Cancel match</Button>}
            {cancelling && (
              <div className="flex w-full flex-wrap items-end gap-2 rounded-xl border border-red-200 bg-red-50/50 p-3">
                <Field label="Why is it cancelled?" className="min-w-[14rem] flex-1">{i => <Input id={i} autoFocus value={cancelReason} maxLength={200} onChange={e => setCancelReason(e.target.value)} placeholder="Rain, forfeit, venue unavailable…" />}</Field>
                <Button variant="danger" disabled={!cancelReason.trim()} loading={busy === 'cancel'} onClick={doCancel}>Cancel match</Button>
                <Button variant="ghost" onClick={() => setCancelling(false)}>Keep it</Button>
              </div>
            )}
          </div>
        )}

        {manage && !done && !m.isBye && !cancelled && (
          <div className="rounded-2xl border border-line p-4">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-ink"><CalendarClock className="h-4 w-4 text-accent" />Schedule &amp; scorekeeper</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Date & time"><Input type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} /></Field>
              <Field label="Venue / lobby"><Input value={venue} maxLength={100} placeholder="Court 1 · Online lobby A" onChange={e => setVenue(e.target.value)} /></Field>
              <Field label="Notes" className="sm:col-span-2"><Textarea value={details} maxLength={1000} rows={2} placeholder="Format, rules, notes for the teams…" onChange={e => setDetails(e.target.value)} /></Field>
            </div>
            <Button className="mt-3" variant="secondary" size="sm" loading={busy === 'schedule'} onClick={() => post('schedule', { scheduledAt: fromLocalInput(when), venue, details }, 'Schedule saved')}>Save schedule</Button>
            <div className="mt-4 border-t border-line pt-4">
              <Field label="Assigned scorekeeper" hint={sks.data && !sks.data.scorekeepers.length ? 'Add scorekeepers on the Matches tab first.' : 'Only this person (and you) can score this match.'}>
                {i => <Select id={i} value={m.scorekeeper?.id || ''} onChange={e => post('assign', { scorekeeperId: e.target.value ? Number(e.target.value) : null }, 'Scorekeeper updated')} disabled={!sks.data?.scorekeepers?.length}>
                  <option value="">Not assigned</option>{(sks.data?.scorekeepers || []).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}
              </Field>
            </div>
          </div>
        )}

        {/* ---------- timeline & history ---------- */}
        <div>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-ink"><ListOrdered className="h-4 w-4 text-accent" />Match timeline</h3>
          {detail.loading && !detail.data ? <Spinner /> : !timeline.length ? <p className="text-sm text-muted">Goals, wickets and other key moments appear here.</p> : (
            <ol className="max-h-56 space-y-1.5 overflow-y-auto scroll-thin text-sm">
              {[...timeline].reverse().map(e => (
                <li key={e.id} className="flex items-start gap-2.5 rounded-lg bg-slate-50 px-3 py-1.5">
                  <span aria-hidden className="mt-0.5">{EVENT_ICON[e.type] || '•'}</span>
                  <span className="min-w-0 flex-1"><span className="font-medium text-ink">{e.label || e.type}</span>
                    {e.type === 'wicket' && e.detail?.runs != null && <span className="text-muted"> ({e.detail.runs})</span>}
                    {e.side && <span className="text-muted"> · {(e.side === 1 ? m.p1 : m.p2)?.name}</span>}
                    {e.type === 'wicket' && e.detail?.fielder && <span className="text-muted"> · {e.detail.fielder}</span>}</span>
                  <span className="shrink-0 text-xs text-muted">{e.clock || timeAgo(e.createdAt)}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
        <div>
          <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-ink"><History className="h-4 w-4 text-accent" />Score history</h3>
          {detail.loading && !detail.data ? <Spinner /> : !history.length ? <p className="text-sm text-muted">No score updates yet.</p> : (
            <ol className="max-h-48 space-y-1.5 overflow-y-auto scroll-thin text-sm">
              {history.map(h => (
                <li key={h.id} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-1.5">
                  <span className="font-medium text-ink">{EVENT[h.event] || h.event}{h.note ? <span className="font-normal text-muted"> · {h.note}</span> : null}</span>
                  <span className="shrink-0 text-xs text-muted">{h.score1}–{h.score2} · {h.by || 'system'} · {timeAgo(h.createdAt)}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
      {dlg?.type === 'wicket' && <WicketDialog m={m} onClose={() => setDlg(null)} onSubmit={wicket} />}
      {dlg?.type === 'goal' && <GoalDialog m={m} side={dlg.side} onClose={() => setDlg(null)} onSubmit={who => goal(dlg.side, who.trim())} />}
    </Modal>
  );
}
