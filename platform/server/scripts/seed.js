'use strict';
/**
 * Fills the platform with demo data through its own API (so every rule is enforced exactly like in real use).
 *   node scripts/seed.js            add demo accounts + tournaments (skips what already exists)
 *
 * Organizer accounts cannot be self-registered, so this script promotes the demo organizer directly in the database
 * (it uses the same DATABASE_URL as the server). Demo logins, password for all of them: Demo@12345
 *   organizer    demo.organizer@bracketline.dev
 *   participant  demo.player@bracketline.dev   and   demo.player2@bracketline.dev
 *   scorekeeper  demo.scorekeeper@bracketline.dev
 * The administrator is created by the server from ADMIN_EMAIL / ADMIN_PASSWORD in server/.env.
 */
const db = require('../src/db');
const BASE = (process.env.BASE_URL || 'http://localhost:4000').replace(/\/+$/, '');
const PASSWORD = 'Demo@12345';

async function call(method, path, body, token) {
  const r = await fetch(BASE + '/api' + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  const json = text ? JSON.parse(text) : null;
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${json?.error?.message || text}`);
  return json;
}

async function account(name, email, role) {
  const asked = role === 'scorekeeper' ? 'scorekeeper' : 'participant';
  let r;
  try { r = await call('POST', '/auth/register', { name, email, password: PASSWORD, role: asked }); }
  catch (e) { if (/already exists/.test(e.message)) r = await call('POST', '/auth/login', { email, password: PASSWORD }); else throw e; }
  if (role === 'organizer' && r.user.role !== 'organizer') {
    await db.query(`UPDATE users SET role = 'organizer', organization = 'Demo Sports Club' WHERE id = $1`, [r.user.id]);
    r = await call('POST', '/auth/login', { email, password: PASSWORD });
  }
  return r;
}

const roster = (team, n = 4) => ['Ali', 'Sara', 'Omar', 'Hina', 'Zain', 'Maya'].slice(0, n).map((who, i) => ({ name: `${team.split(' ')[0]} ${who}`, role: i === 0 ? 'Captain' : undefined, jerseyNumber: i + 1, isCaptain: i === 0 }));
const iso = (days, h, m = 0) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(h, m, 0, 0); return d.toISOString(); };
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

(async () => {
  await db.init();
  const org = await account('Demo Organizer', 'demo.organizer@bracketline.dev', 'organizer');
  const ply = await account('Demo Player', 'demo.player@bracketline.dev', 'participant');
  const ply2 = await account('Demo Player Two', 'demo.player2@bracketline.dev', 'participant');
  const sk = await account('Demo Scorekeeper', 'demo.scorekeeper@bracketline.dev', 'scorekeeper');
  const T = org.token;
  const existing = (await call('GET', '/tournaments?scope=mine', undefined, T)).tournaments.map(t => t.name);

  async function tournament(body, teams, opts = {}) {
    if (existing.includes(body.name)) { console.log(`skip   ${body.name} (already exists)`); return null; }
    const { tournament: t } = await call('POST', '/tournaments', { description: '', ...body }, T);
    for (const name of teams) await call('POST', `/tournaments/${t.id}/participants`, { team: { name, players: opts.individual ? undefined : roster(name) } }, T);
    console.log(`create ${t.name}  [${t.format}, ${teams.length} ${opts.individual ? 'players' : 'teams'}]  /tournaments/${t.slug}`);
    return t;
  }
  const matches = async t => (await call('GET', `/tournaments/${t.id}/matches`, undefined, T)).matches;
  const byKey = async (t, key) => (await matches(t)).find(m => m.key === key);
  const play = async (t, key, s1, s2) => { const m = await byKey(t, key); await call('POST', `/matches/${m.id}/complete`, { score1: s1, score2: s2 }, T); };
  const live = async (t, key, s1, s2) => { const m = await byKey(t, key); await call('POST', `/matches/${m.id}/start`, {}, T); await call('POST', `/matches/${m.id}/score`, { score1: s1, score2: s2 }, T); };
  const scheduleUpcoming = async (t, d, venue) => {
    let h = 15;
    for (const m of (await matches(t)).filter(x => !x.isBye && x.status === 'upcoming' && x.p1?.id && x.p2?.id)) {
      await call('POST', `/matches/${m.id}/schedule`, { scheduledAt: iso(d, h), venue }, T); h += 2;
    }
  };

  // 1. football, single elimination, in progress
  const fb = await tournament({ name: 'Spring Football Cup', sport: 'football', format: 'single', maxParticipants: 8, status: 'registration_open', startDate: day(0), organizationName: 'City Sports Club', venue: 'City Ground',
    rules: 'Two halves of 30 minutes. Extra time and penalties in knockout matches. Five substitutes per team.', description: 'Eight clubs, one trophy. Knockout football at the city ground.' },
  ['Night Owls', 'Ironclad FC', 'Redline United', 'Volt Five', 'Kestrel Town', 'Harbor FC', 'Slingshot SC', 'Moonrise Athletic']);
  if (fb) {
    await call('POST', `/tournaments/${fb.id}/bracket`, {}, T);
    await play(fb, 'W1-0', 3, 1); await play(fb, 'W1-1', 1, 2); await play(fb, 'W1-2', 2, 0); await play(fb, 'W1-3', 0, 1);
    await play(fb, 'W2-0', 3, 2);
    const m = await byKey(fb, 'W2-1');
    await call('POST', `/matches/${m.id}/start`, { live: { period: 'second_half' } }, T);
    await call('POST', `/matches/${m.id}/live`, { live: { clock: { action: 'set', seconds: 52 * 60 } } }, T);
    await call('POST', `/matches/${m.id}/score`, { score1: 1, score2: 0, event: { type: 'goal', side: 1, label: 'Goal! Ali Khan', detail: { scorer: 'Ali Khan' } } }, T);
    await call('POST', `/matches/${m.id}/live`, { live: { clock: { action: 'start' } } }, T);
    await scheduleUpcoming(fb, 1, 'City Ground');
  }

  // 2. Valorant, double elimination with grand final reset, 6 teams (byes)
  const vl = await tournament({ name: 'Valorant Night Series', sport: 'valorant', format: 'double', grandFinalReset: true, maxParticipants: 8, status: 'registration_open', organizationName: 'Campus Esports Society',
    venue: 'Online · Lobby A', rules: 'Best of one. Standard competitive map pool. Lobby codes are shared 10 minutes before each match.', description: 'Online double elimination.' },
  ['Phoenix Rising', 'Sage Squad', 'Jett Stream', 'Reyna Crew', 'Omen Esports', 'Sova Scouts']);
  if (vl) {
    await call('POST', `/tournaments/${vl.id}/bracket`, {}, T);
    await play(vl, 'W1-1', 13, 9); await play(vl, 'W1-3', 8, 13); await play(vl, 'W2-0', 13, 11); await live(vl, 'W2-1', 7, 5);
    await scheduleUpcoming(vl, 1, 'Online · Lobby A');
  }

  // 3. table tennis, individual players, finished
  const tt = await tournament({ name: 'Table Tennis Open', sport: 'table_tennis', format: 'single', participantType: 'individual', maxParticipants: 8, status: 'registration_open',
    organizationName: 'Club Table Tennis', description: 'Club singles championship.' }, ['Hamza Raza', 'Zain Ahmed', 'Usman Tariq', 'Faisal Noor'], { individual: true });
  if (tt) {
    await call('POST', `/tournaments/${tt.id}/bracket`, {}, T);
    await play(tt, 'W1-0', 3, 1); await play(tt, 'W1-1', 2, 3); await play(tt, 'W2-0', 3, 2);
  }

  // 4. cricket: registration open. One approved, one pending, one rejected, one waitlisted: the approval page has something to show.
  const ck = await tournament({ name: 'College Cricket Championship 2026', sport: 'cricket', format: 'single', maxParticipants: 5, minPlayers: 4, maxPlayers: 15, status: 'registration_open',
    startDate: day(10), endDate: day(12), registrationDeadline: iso(7, 18), organizationName: 'Government College University', venue: 'GCU Cricket Ground',
    rules: 'T20 format, 20 overs a side. Standard ICC playing conditions. Teams of 11 plus 4 reserves. Captains must report 30 minutes before the toss.',
    description: 'Inter-department T20 knockout. Register your team before the deadline.' },
  ['GCU Lions', 'Punjab Panthers', 'FAST Falcons']);
  if (ck) {
    const mk = async (owner, name, n = 5) => (await call('POST', '/teams', { name, description: `${name} department team`, players: roster(name, n) }, owner.token)).team;
    const hawks = await mk(ply, 'Hawks XI'), strikers = await mk(ply2, 'Strikers Union'), wolves = await mk(ply2, 'Wolf Pack'), kings = await mk(ply, 'Campus Kings');
    const regs = {};
    for (const [k, team, owner] of [['hawks', hawks, ply], ['strikers', strikers, ply2], ['wolves', wolves, ply2], ['kings', kings, ply]]) {
      regs[k] = (await call('POST', `/tournaments/${ck.id}/registrations`, { teamId: team.id }, owner.token)).id;
    }
    await call('POST', `/registrations/${regs.hawks}/approve`, {}, T);                                 // 4 of 5 places taken
    await call('POST', `/registrations/${regs.wolves}/reject`, { reason: 'Roster is incomplete. Add at least 4 verified players.' }, T);
    await call('POST', `/registrations/${regs.kings}/waitlist`, { reason: 'We will contact you if a place opens.' }, T);
    // strikers stays pending
    await call('POST', `/tournaments/${ck.id}/scorekeepers`, { email: 'demo.scorekeeper@bracketline.dev' }, T);
  }

  // 5. an ongoing cricket cup with a live match scored by the scorekeeper (runs, wickets, overs, innings, wicket timeline)
  const ic = await tournament({ name: 'Inter-School Cricket Cup', sport: 'cricket', format: 'single', maxParticipants: 4, minPlayers: 0, status: 'registration_open', organizationName: 'Lahore Schools League',
    venue: 'Model Town Ground', startDate: day(0), rules: '10 overs a side. Each bowler may bowl a maximum of 2 overs.', description: 'Four schools, two semifinals, one final.' },
  ['Beaconhouse XI', 'City School XI', 'Grammar XI', 'Aitchison XI']);
  if (ic) {
    await call('POST', `/tournaments/${ic.id}/bracket`, {}, T);
    await call('POST', `/tournaments/${ic.id}/scorekeepers`, { email: 'demo.scorekeeper@bracketline.dev' }, T);
    const a = await byKey(ic, 'W1-0'), b = await byKey(ic, 'W1-1');
    await call('POST', `/matches/${a.id}/start`, { live: { innings: 1, batting: 1 } }, T);
    await call('POST', `/matches/${a.id}/score`, { score1: 96, score2: 0, live: { wickets1: 3, overs1: '9.4' }, event: { type: 'wicket', side: 1, label: 'Hamza Khan c Bilal b Ahmed', detail: { batter: 'Hamza Khan', bowler: 'Ahmed Raza', fielder: 'Bilal', method: 'caught' } } }, T);
    await call('POST', `/matches/${a.id}/score`, { score1: 142, score2: 0, live: { wickets1: 6, overs1: '10' } }, T);
    await call('POST', `/matches/${a.id}/live`, { live: { innings: 2, batting: 2, overs2: '0' }, event: { type: 'period', label: 'Innings break' } }, T);
    await call('POST', `/matches/${a.id}/score`, { score1: 142, score2: 58, live: { wickets2: 2, overs2: '6.2' }, event: { type: 'wicket', side: 2, label: 'Saad Ali b Usman', detail: { batter: 'Saad Ali', bowler: 'Usman Tariq', method: 'bowled' } } }, T);
    await call('POST', `/matches/${a.id}/assign`, { scorekeeperId: sk.user.id }, T);
    await call('POST', `/matches/${b.id}/schedule`, { scheduledAt: iso(0, 18), venue: 'Model Town Ground, Pitch 2' }, T);
    await call('POST', `/matches/${b.id}/assign`, { scorekeeperId: sk.user.id }, T);
    console.log('       live cricket match with a wicket timeline, scored by demo.scorekeeper');
  }

  // 6. custom game, still a draft (only the organizer can see it)
  await tournament({ name: 'Rocket League Showdown', sport: 'custom', customGame: 'Rocket League', format: 'double', maxParticipants: 8, status: 'draft', organizationName: 'Campus Esports Society',
    startDate: day(20), description: '3v3 double elimination. Publish it when registration is ready.' }, []);

  console.log(`\nDone. Open ${BASE}`);
  console.log(`Password for every demo account: ${PASSWORD}`);
  console.log('  organizer    demo.organizer@bracketline.dev');
  console.log('  participant  demo.player@bracketline.dev  /  demo.player2@bracketline.dev');
  console.log('  scorekeeper  demo.scorekeeper@bracketline.dev');
  console.log('  admin        admin@bracketline.dev  (password from ADMIN_PASSWORD in server/.env)');
  await db.close();
})().catch(async e => { console.error('\nSeed failed:', e.message); await db.close().catch(() => {}); process.exit(1); });
