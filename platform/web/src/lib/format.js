export const SPORTS = [
  { value: 'football', label: 'Football', emoji: '⚽', steps: [1] },
  { value: 'cricket', label: 'Cricket', emoji: '🏏', steps: [1, 2, 4, 6] },
  { value: 'basketball', label: 'Basketball', emoji: '🏀', steps: [1, 2, 3] },
  { value: 'volleyball', label: 'Volleyball', emoji: '🏐', steps: [1] },
  { value: 'tennis', label: 'Tennis', emoji: '🎾', steps: [1] },
  { value: 'badminton', label: 'Badminton', emoji: '🏸', steps: [1] },
  { value: 'table_tennis', label: 'Table tennis', emoji: '🏓', steps: [1] },
  { value: 'pubg', label: 'PUBG', emoji: '🪖', steps: [1, 5] },
  { value: 'valorant', label: 'Valorant', emoji: '🎯', steps: [1] },
  { value: 'cs2', label: 'CS2', emoji: '🔫', steps: [1] },
  { value: 'dota2', label: 'Dota 2', emoji: '⚔️', steps: [1] },
  { value: 'custom', label: 'Custom game', emoji: '🎮', steps: [1] },
];
const bySport = Object.fromEntries(SPORTS.map(s => [s.value, s]));

export const sportMeta = v => bySport[v] || bySport.custom;
export const sportName = t => (t.sport === 'custom' ? t.customGame || 'Custom game' : sportMeta(t.sport).label);
/** Quick-score buttons for a sport (+1 / +4 / +6 for cricket ...). */
export const scoreSteps = sport => sportMeta(sport).steps;

export const TOURNAMENT_STATUS = {
  draft: { label: 'Draft', tone: 'amber' },
  registration_open: { label: 'Registration open', tone: 'blue' },
  registration_closed: { label: 'Registration closed', tone: 'slate' },
  upcoming: { label: 'Upcoming', tone: 'slate' },
  ongoing: { label: 'Ongoing', tone: 'green', dot: true },
  completed: { label: 'Completed', tone: 'navy' },
  cancelled: { label: 'Cancelled', tone: 'red' },
};
export const REGISTRATION_STATUS = {
  pending: { label: 'Pending', tone: 'amber' },
  approved: { label: 'Approved', tone: 'green' },
  rejected: { label: 'Rejected', tone: 'red' },
  waitlisted: { label: 'Waitlisted', tone: 'blue' },
  withdrawn: { label: 'Withdrawn', tone: 'slate' },
};
export const MATCH_STATUS = {
  upcoming: { label: 'Upcoming', tone: 'slate' },
  live: { label: 'Live', tone: 'red', dot: true },
  paused: { label: 'Paused', tone: 'amber' },
  completed: { label: 'Completed', tone: 'green' },
  cancelled: { label: 'Not needed', tone: 'slate' },
};

const hour12 = () => { try { return localStorage.getItem('bl_hour12') !== '0'; } catch { return true; } };

export function fmtDate(d) {
  if (!d) return '—';
  const x = typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T00:00:00`) : new Date(d);
  return x.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}
export function fmtTime(d) {
  if (!d) return '';
  return new Date(d).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: hour12() });
}
export function fmtDateTime(d) {
  if (!d) return 'Not scheduled';
  const x = new Date(d), now = new Date();
  const day = Math.round((new Date(x.getFullYear(), x.getMonth(), x.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
  const label = day === 0 ? 'Today' : day === 1 ? 'Tomorrow' : day === -1 ? 'Yesterday' : x.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  return `${label} · ${fmtTime(x)}`;
}
export function timeAgo(d) {
  const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
/** ISO string -> value for <input type="datetime-local"> in the viewer's own timezone. */
export function toLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(iso), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
export const fromLocalInput = v => (v ? new Date(v).toISOString() : null);

/** The shareable public page of a tournament, e.g. https://site/tournaments/college-cricket-championship-2026 */
export const publicUrl = slug => `${window.location.origin}/tournaments/${slug}`;
export const initials = name => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Who is a match's winner, as the participant object (or null). */
export const winnerOf = m => (m.winnerSlot === 1 ? m.p1 : m.winnerSlot === 2 ? m.p2 : null);

/* ---------- live scores ---------- */

export const WICKET_METHODS = [
  ['bowled', 'Bowled'], ['caught', 'Caught'], ['lbw', 'LBW'], ['run_out', 'Run out'], ['stumped', 'Stumped'],
  ['hit_wicket', 'Hit wicket'], ['retired', 'Retired'], ['obstructing', 'Obstructing the field'],
];
export const PERIODS = {
  football: [['first_half', 'First half'], ['half_time', 'Half time'], ['second_half', 'Second half'], ['extra_time', 'Extra time'], ['penalties', 'Penalties'], ['full_time', 'Full time']],
  basketball: [['q1', 'Quarter 1'], ['q2', 'Quarter 2'], ['halftime', 'Half time'], ['q3', 'Quarter 3'], ['q4', 'Quarter 4'], ['ot', 'Overtime'], ['final', 'Final']],
};
export const periodLabel = p => {
  if (!p) return '';
  for (const list of Object.values(PERIODS)) { const hit = list.find(([v]) => v === p); if (hit) return hit[1]; }
  return String(p).replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
};

/** Seconds a live clock shows right now (counting up, or down from limitSeconds). */
export function clockSeconds(clock) {
  if (!clock) return null;
  const el = Math.floor((clock.baseSeconds || 0) + (clock.running && clock.startedAt ? (Date.now() - new Date(clock.startedAt).getTime()) / 1000 : 0));
  return clock.direction === 'down' ? Math.max(0, (clock.limitSeconds || 0) - el) : el;
}
export const fmtClock = s => (s == null ? '' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);

/**
 * The score text of one side. Cricket shows runs/wickets (126/4), everything else the plain number.
 * sport: tournament sport; side: 1 or 2.
 */
export function sideScore(sport, m, side) {
  const runs = side === 1 ? m.score1 : m.score2;
  const w = m.live?.wickets?.[side - 1];
  return sport === 'cricket' && w != null && (m.status !== 'upcoming') ? `${runs}/${w}` : `${runs}`;
}
/** A short second line for live cards: cricket overs and innings, football period, basketball quarter. */
export function liveDetail(sport, m) {
  const l = m.live || {};
  if (sport === 'cricket' && (l.overs || l.innings)) {
    const bat = l.batting ? (l.batting === 1 ? m.p1?.name : m.p2?.name) : null;
    const ov = l.batting ? l.overs?.[l.batting - 1] : null;
    return [l.innings ? `Innings ${l.innings}` : null, bat ? `${bat} batting` : null, ov && ov !== '0' ? `${ov} ov` : null].filter(Boolean).join(' · ');
  }
  if (l.period) return [periodLabel(l.period), l.clock ? fmtClock(clockSeconds(l.clock)) : null].filter(Boolean).join(' · ');
  return '';
}
