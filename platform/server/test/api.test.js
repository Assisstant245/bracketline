'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp } = require('./helpers');

let app, api, base, db;
const T = {};   // shared state across the ordered tests

test.before(async () => { app = await startApp(); ({ api, base, db } = app); });
test.after(async () => { await app.stop(); });

const teamBody = name => ({ team: { name, players: [{ name: `${name} Captain`, role: 'Captain', isCaptain: true }] } });
const listMatches = async (tid = T.t.id) => (await api.get(`/api/tournaments/${tid}/matches`)).body.matches;
const matchByKey = async (key, tid) => (await listMatches(tid)).find(m => m.key === key);
const act = (id, action, body, token = T.org.token) => api.post(`/api/matches/${id}/${action}`, body ?? {}, token);

test('authentication: register, login, validation and roles', async () => {
  T.org = await app.user('Olivia Organizer', 'olivia@example.com', 'organizer');
  T.org2 = await app.user('Other Organizer', 'other@example.com', 'organizer');
  T.player = await app.user('Pat Participant', 'pat@example.com', 'participant');
  T.player2 = await app.user('Late Larry', 'larry@example.com', 'participant');

  let r = await api.post('/api/auth/register', { name: 'X', email: 'olivia@example.com', password: 'password123' });
  assert.equal(r.status, 400);                                        // name too short
  r = await api.post('/api/auth/register', { name: 'Olivia Again', email: 'OLIVIA@example.com', password: 'password123' });
  assert.equal(r.status, 409);                                        // duplicate email (case-insensitive)
  r = await api.post('/api/auth/register', { name: 'Weak Pass', email: 'weak@example.com', password: 'short' });
  assert.equal(r.status, 400); assert.ok(r.body.error.fields.password);
  for (const role of ['admin', 'organizer']) {                        // nobody can self-assign these roles
    r = await api.post('/api/auth/register', { name: 'Sneaky One', email: `sneaky-${role}@example.com`, password: 'password123', role });
    assert.equal(r.status, 400, role); assert.ok(r.body.error.fields.role);
  }
  r = await api.post('/api/auth/login', { email: 'olivia@example.com', password: 'wrong-password' });
  assert.equal(r.status, 401);
  r = await api.post('/api/auth/login', { email: 'Olivia@Example.com', password: 'password123' });
  assert.equal(r.status, 200); assert.equal(r.body.user.role, 'organizer');
  assert.equal(r.body.user.password_hash, undefined);
  r = await api.get('/api/auth/me', T.org.token); assert.equal(r.body.user.email, 'olivia@example.com');
  assert.equal((await api.get('/api/auth/me')).status, 401);
  assert.equal((await api.get('/api/auth/me', 'not-a-real-token')).status, 401);
});

test('tournament creation: role checks, validation and readable public URLs', async () => {
  const good = { name: 'Spring Cup', description: 'Friendly cup', sport: 'football', format: 'single', maxParticipants: 8, status: 'registration_open' };
  assert.equal((await api.post('/api/tournaments', good)).status, 401);
  assert.equal((await api.post('/api/tournaments', good, T.player.token)).status, 403);   // participants cannot create tournaments
  let r = await api.post('/api/tournaments', { ...good, name: 'ab' }, T.org.token);
  assert.equal(r.status, 400); assert.ok(r.body.error.fields.name);
  r = await api.post('/api/tournaments', { ...good, sport: 'custom' }, T.org.token);
  assert.equal(r.status, 400); assert.ok(r.body.error.fields.customGame);
  r = await api.post('/api/tournaments', { ...good, startDate: '2026-12-10', endDate: '2026-12-01' }, T.org.token);
  assert.equal(r.status, 400); assert.ok(r.body.error.fields.endDate);
  r = await api.post('/api/tournaments', { ...good, status: 'ongoing' }, T.org.token);
  assert.equal(r.status, 400);                                        // cannot be set to ongoing by hand
  assert.equal((await api.post('/api/tournaments', { ...good, status: 'completed' }, T.org.token)).status, 400);
  assert.equal((await api.post('/api/tournaments', { ...good, maxParticipants: 1 }, T.org.token)).status, 400);
  r = await api.post('/api/tournaments', { ...good, minPlayers: 9, maxPlayers: 5 }, T.org.token);
  assert.equal(r.status, 400); assert.ok(r.body.error.fields.minPlayers);
  r = await api.post('/api/tournaments', { ...good, organizationName: 'City College', venue: 'Main Ground', rules: 'Two halves of 30 minutes', minPlayers: 7, maxPlayers: 11, registrationType: 'both' }, T.org.token);
  assert.equal(r.status, 201);
  T.t = r.body.tournament;
  assert.equal(T.t.slug, 'spring-cup');                               // readable URL: /tournaments/spring-cup
  assert.equal(T.t.status, 'registration_open'); assert.equal(T.t.canManage, true); assert.equal(T.t.hasBracket, false);
  assert.equal(T.t.registrationOpen, true);
  assert.equal(T.t.organizationName, 'City College'); assert.equal(T.t.venue, 'Main Ground'); assert.equal(T.t.minPlayers, 7); assert.equal(T.t.maxPlayers, 11);
  // a second tournament with the same name still gets a unique URL
  r = await api.post('/api/tournaments', { ...good, name: 'Spring Cup' }, T.org.token);
  assert.match(r.body.tournament.slug, /^spring-cup-[0-9a-f]{4}$/);
  await api.del(`/api/tournaments/${r.body.tournament.id}`, T.org.token);
});

test('draft and private tournaments stay hidden from the public', async () => {
  let r = await api.get('/api/public/tournaments');
  assert.equal(r.body.tournaments.length, 1);
  r = await api.post('/api/tournaments', { name: 'Secret League', sport: 'custom', customGame: 'Chess', format: 'single', maxParticipants: 4, isPublic: false }, T.org.token);
  const secret = r.body.tournament;
  assert.equal(secret.status, 'draft');                               // new tournaments start as drafts
  const draft = (await api.post('/api/tournaments', { name: 'Draft Cup', sport: 'tennis', format: 'single', maxParticipants: 4 }, T.org.token)).body.tournament;
  assert.equal((await api.get('/api/public/tournaments')).body.tournaments.length, 1);
  for (const x of [secret, draft]) {
    assert.equal((await api.get(`/api/public/tournaments/${x.slug}`)).status, 404);
    assert.equal((await api.get(`/api/tournaments/${x.slug}`)).status, 404);
    assert.equal((await api.get(`/api/tournaments/${x.slug}`, T.org2.token)).status, 404);
    assert.equal((await api.get(`/api/tournaments/${x.slug}`, T.org.token)).status, 200);
  }
  // publishing the draft makes it public
  await api.put(`/api/tournaments/${draft.id}`, { status: 'registration_open' }, T.org.token);
  assert.equal((await api.get(`/api/public/tournaments/${draft.slug}`)).status, 200);
  assert.equal((await api.get('/api/public/tournaments')).body.tournaments.length, 2);
  for (const x of [secret, draft]) assert.equal((await api.del(`/api/tournaments/${x.id}`, T.org.token)).status, 204);
});

test('registration: participants apply, the organizer decides, and the rules are enforced', async () => {
  const t = T.t;
  // the participant builds a team and applies
  let r = await api.post('/api/teams', { name: 'Night Owls', players: [{ name: 'Night Owls Captain', role: 'Captain', isCaptain: true }] }, T.player.token);
  assert.equal(r.status, 201); T.ownTeamId = r.body.team.id;
  r = await api.post(`/api/tournaments/${t.id}/registrations`, { teamId: T.ownTeamId }, T.player.token);
  assert.equal(r.status, 409); assert.match(r.body.error.message, /At least 7 are needed/);   // the tournament needs 7 to 11 players per team
  await api.put(`/api/tournaments/${t.id}`, { minPlayers: 1 }, T.org.token);
  r = await api.post(`/api/tournaments/${t.id}/registrations`, { teamId: T.ownTeamId }, T.player.token);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const reg = r.body.registrations[0];
  assert.equal(reg.status, 'pending');
  assert.equal((await api.get(`/api/tournaments/${t.id}/participants`)).body.participants.length, 0);   // pending teams are not participants yet
  assert.equal((await api.post(`/api/tournaments/${t.id}/registrations`, { teamId: T.ownTeamId }, T.player.token)).status, 409);   // no duplicates
  // a participant cannot decide on their own registration; neither can another organizer
  assert.equal((await api.post(`/api/registrations/${reg.id}/approve`, {}, T.player.token)).status, 403);
  assert.equal((await api.post(`/api/registrations/${reg.id}/approve`, {}, T.org2.token)).status, 403);
  assert.equal((await api.post(`/api/registrations/${reg.id}/reject`, {}, T.org.token)).status, 400);       // a reason is required
  r = await api.post(`/api/registrations/${reg.id}/approve`, {}, T.org.token);
  assert.equal(r.status, 200);
  r = await api.get(`/api/tournaments/${t.id}/participants`);
  assert.equal(r.body.participants.length, 1); assert.equal(r.body.participants[0].name, 'Night Owls'); assert.equal(r.body.participants[0].seed, 1);
  assert.equal(r.body.participants[0].players[0].isCaptain, true);
  // another organizer cannot add teams to someone else's tournament; participants cannot add directly
  assert.equal((await api.post(`/api/tournaments/${t.id}/participants`, teamBody('Intruders'), T.org2.token)).status, 403);
  assert.equal((await api.post(`/api/tournaments/${t.id}/participants`, teamBody('Sneaks'), T.player.token)).status, 403);
  // the organizer adds the rest directly (approved at once)
  for (const n of ['Ironclad', 'Redline', 'Volt Five', 'Kestrel']) assert.equal((await api.post(`/api/tournaments/${t.id}/participants`, teamBody(n), T.org.token)).status, 201);
  assert.equal((await api.get(`/api/tournaments/${t.id}/participants`)).body.participants.length, 5);
  assert.equal((await api.post(`/api/tournaments/${t.id}/participants`, teamBody('ironclad'), T.org.token)).status, 409);   // same name, any case

  // registration closed / deadline passed: participants are turned away, the organizer is not
  const lateTeam = (await api.post('/api/teams', { name: 'Latecomers', players: [{ name: 'Larry Late' }] }, T.player2.token)).body.team;
  await api.put(`/api/tournaments/${t.id}`, { status: 'registration_closed' }, T.org.token);
  r = await api.post(`/api/tournaments/${t.id}/registrations`, { teamId: lateTeam.id }, T.player2.token);
  assert.equal(r.status, 409); assert.match(r.body.error.message, /closed/i);
  await api.put(`/api/tournaments/${t.id}`, { status: 'registration_open', registrationDeadline: '2000-01-01T10:00' }, T.org.token);
  r = await api.post(`/api/tournaments/${t.id}/registrations`, { teamId: lateTeam.id }, T.player2.token);
  assert.equal(r.status, 409); assert.match(r.body.error.message, /deadline/i);
  await api.put(`/api/tournaments/${t.id}`, { registrationDeadline: null }, T.org.token);
  // capacity: the tournament is full at 5
  assert.equal((await api.put(`/api/tournaments/${t.id}`, { maxParticipants: 4 }, T.org.token)).status, 400);
  await api.put(`/api/tournaments/${t.id}`, { maxParticipants: 5 }, T.org.token);
  r = await api.post(`/api/tournaments/${t.id}/participants`, teamBody('Overflow'), T.org.token);
  assert.equal(r.status, 409); assert.match(r.body.error.message, /full/i);
  // the late team can still apply (it will be pending / waitlisted), and approving into a full tournament is refused
  r = await api.post(`/api/tournaments/${t.id}/registrations`, { teamId: lateTeam.id }, T.player2.token);
  assert.equal(r.status, 201);
  assert.equal((await api.post(`/api/registrations/${r.body.id}/approve`, {}, T.org.token)).status, 409);
  assert.equal((await api.post(`/api/registrations/${r.body.id}/waitlist`, {}, T.org.token)).status, 200);
  await api.post(`/api/registrations/${r.body.id}/withdraw`, {}, T.player2.token);
  await api.put(`/api/tournaments/${t.id}`, { maxParticipants: 8 }, T.org.token);
});

test('seeding: reorder before the bracket exists', async () => {
  const t = T.t;
  let r = await api.get(`/api/tournaments/${t.id}/participants`);
  const ids = r.body.participants.map(p => p.id);
  const order = [ids[4], ids[3], ids[2], ids[1], ids[0]];
  assert.equal((await api.put(`/api/tournaments/${t.id}/seeds`, { order: order.slice(1) }, T.org.token)).status, 400);   // missing one
  assert.equal((await api.put(`/api/tournaments/${t.id}/seeds`, { order }, T.player.token)).status, 403);
  r = await api.put(`/api/tournaments/${t.id}/seeds`, { order }, T.org.token);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.participants.map(p => p.name), ['Kestrel', 'Volt Five', 'Redline', 'Ironclad', 'Night Owls']);
  assert.equal(r.body.participants[0].seed, 1);
  T.ids = r.body.participants.map(p => p.id);
});

test('a bracket cannot be generated without enough approved participants, nor by the wrong people', async () => {
  const tiny = (await api.post('/api/tournaments', { name: 'Tiny Cup', sport: 'tennis', format: 'double', maxParticipants: 8 }, T.org.token)).body.tournament;
  await api.post(`/api/tournaments/${tiny.id}/participants`, teamBody('Solo A'), T.org.token);
  await api.post(`/api/tournaments/${tiny.id}/participants`, teamBody('Solo B'), T.org.token);
  // a pending request does not count: only approved teams are in the bracket
  const pend = (await api.post('/api/teams', { name: 'Pending Team', players: [{ name: 'P One' }] }, T.player2.token)).body.team;
  await api.put(`/api/tournaments/${tiny.id}`, { status: 'registration_open' }, T.org.token);
  assert.equal((await api.post(`/api/tournaments/${tiny.id}/registrations`, { teamId: pend.id }, T.player2.token)).status, 201);
  let r = await api.post(`/api/tournaments/${tiny.id}/bracket`, {}, T.org.token);
  assert.equal(r.status, 400); assert.match(r.body.error.message, /at least 3/);   // double elimination needs 3 approved
  assert.equal((await api.post(`/api/tournaments/${T.t.id}/bracket`, {}, T.org2.token)).status, 403);
  assert.equal((await api.post(`/api/tournaments/${T.t.id}/bracket`, {}, T.player.token)).status, 403);
  await api.del(`/api/tournaments/${tiny.id}`, T.org.token);
  await api.del(`/api/teams/${pend.id}`, T.player2.token);
});

test('bracket generation: 5 participants -> byes, ongoing status, first-round pairing by seed', async () => {
  let r = await api.post(`/api/tournaments/${T.t.id}/bracket`, {}, T.org.token);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.tournament.status, 'ongoing'); assert.equal(r.body.tournament.hasBracket, true);
  const ms = r.body.matches;
  assert.equal(ms.filter(m => !m.isBye).length, 4);                   // n - 1 = 4 real matches
  assert.equal(ms.filter(m => m.isBye).length, 3);                    // 8-slot bracket, 5 players -> 3 byes
  const w1 = ms.filter(m => m.key.startsWith('W1-')).sort((a, b) => a.pos - b.pos);
  assert.equal(w1[0].p1.seed, 1); assert.equal(w1[0].p2.bye, true);   // top seed gets a bye
  const playable = ms.filter(m => m.p1?.id && m.p2?.id && !m.isBye);
  assert.equal(playable.length, 2);                                   // seeds 2 and 3 both have byes, so they meet in round 2 already
  assert.deepEqual(playable.map(m => [m.p1.seed, m.p2.seed].sort()).sort(), [[2, 3], [4, 5]]);
  // seeds, registrations and the format are locked while a bracket exists
  assert.equal((await api.put(`/api/tournaments/${T.t.id}/seeds`, { order: T.ids }, T.org.token)).status, 409);
  assert.equal((await api.del(`/api/tournaments/${T.t.id}/participants/${T.ids[0]}`, T.org.token)).status, 409);
  assert.equal((await api.post(`/api/tournaments/${T.t.id}/participants`, teamBody('Too Late'), T.org.token)).status, 409);
  assert.equal((await api.put(`/api/tournaments/${T.t.id}`, { format: 'double' }, T.org.token)).status, 409);
  assert.equal((await api.post(`/api/tournaments/${T.t.id}/bracket`, {}, T.org.token)).status, 201);   // regenerating is fine while nothing was played
});

test('live scoring: permissions, status rules, validation, scores above 200 and history', async () => {
  const first = (await listMatches()).find(m => m.p1?.id && m.p2?.id && !m.isBye && m.p1.seed + m.p2.seed === 9);   // seed 4 v seed 5
  T.first = first;
  assert.equal((await api.post(`/api/matches/${first.id}/start`, {})).status, 401);
  assert.equal((await act(first.id, 'start', {}, T.player.token)).status, 403);
  assert.equal((await act(first.id, 'start', {}, T.org2.token)).status, 403);        // another organizer
  assert.equal((await act(first.id, 'score', { score1: 1, score2: 0 })).status, 409);   // not started
  let r = await act(first.id, 'start');
  assert.equal(r.status, 200); assert.equal(r.body.match.status, 'live');
  assert.equal((await act(first.id, 'start')).status, 409);
  assert.equal((await act(first.id, 'score', { score1: -1, score2: 0 })).status, 400);
  assert.equal((await act(first.id, 'score', { score1: 1.5, score2: 0 })).status, 400);
  assert.equal((await act(first.id, 'score', { score1: 10000, score2: 0 })).status, 400);
  assert.equal((await act(first.id, 'score', { score1: 'x', score2: 0 })).status, 400);
  r = await act(first.id, 'score', { score1: 243, score2: 241, note: 'close one' });           // cricket-sized scores are fine
  assert.equal(r.status, 200); assert.equal(r.body.match.score1, 243);
  assert.equal((await act(first.id, 'pause')).body.match.status, 'paused');
  assert.equal((await act(first.id, 'pause')).status, 409);
  assert.equal((await act(first.id, 'resume')).body.match.status, 'live');
  r = await act(first.id, 'complete', { score1: 5, score2: 5 });
  assert.equal(r.status, 400); assert.match(r.body.error.message, /tied/i);
  assert.equal((await act(first.id, 'complete', { winner: 3 })).status, 400);
  r = await act(first.id, 'complete', { score1: 3, score2: 1 });
  assert.equal(r.status, 200); assert.equal(r.body.match.status, 'completed'); assert.equal(r.body.match.winnerSlot, 1);
  r = await api.get(`/api/matches/${first.id}`);
  assert.deepEqual(r.body.history.map(h => h.event), ['complete', 'resume', 'pause', 'score', 'start']);
  assert.equal(r.body.history[3].note, 'close one'); assert.equal(r.body.history[0].by, 'Olivia Organizer');
  assert.equal((await act(first.id, 'score', { score1: 9, score2: 9 })).status, 409);       // completed scores are locked
});

test('the winner advances automatically; a result can be corrected until the next match starts', async () => {
  const first = await matchByKey(T.first.key);
  const semi = await matchByKey(first.nextWinKey);
  assert.equal(semi.p2.id, first.p1.id);                                              // seed 4 moved into the semifinal
  assert.equal(semi.p1.seed, 1);
  const semi2 = await matchByKey('W2-1');
  assert.deepEqual([semi2.p1.seed, semi2.p2.seed], [2, 3]);                           // byes already resolved
  const final0 = await matchByKey('W3-0');
  assert.equal(final0.p1, null); assert.equal(final0.p2, null);
  assert.equal((await act(semi2.id, 'complete', { score1: 2, score2: 1 })).status, 200);
  assert.equal((await matchByKey('W3-0')).p2.seed, 2);
  assert.equal((await act(semi2.id, 'complete', { score1: 1, score2: 2 })).status, 200);   // correct the winner: the final has not started
  assert.equal((await matchByKey('W3-0')).p2.seed, 3);
  assert.equal((await act(semi2.id, 'reopen')).status, 200);
  assert.equal((await matchByKey('W3-0')).p2, null);                                  // advancement is withdrawn
  assert.equal((await act(semi2.id, 'complete', { score1: 4, score2: 4, winner: 1 })).status, 200);   // explicit winner (forfeit, penalties...)
  assert.equal((await matchByKey('W3-0')).p2.seed, 2);
});

test('finishing the tournament: champion, completed status, and re-open rules', async () => {
  const semi1 = await matchByKey('W2-0');
  assert.deepEqual([semi1.p1.seed, semi1.p2.seed], [1, 4]);
  assert.equal((await act(semi1.id, 'start')).status, 200);
  assert.equal((await act(semi1.id, 'complete', { score1: 2, score2: 0 })).status, 200);
  const final = await matchByKey('W3-0');
  assert.deepEqual([final.p1.seed, final.p2.seed], [1, 2]);
  assert.equal((await act(final.id, 'start')).status, 200);
  assert.equal((await act(semi1.id, 'reopen')).status, 409);                          // the semifinal can no longer change
  assert.equal((await act(semi1.id, 'complete', { score1: 0, score2: 2 })).status, 409);
  assert.equal((await act(semi1.id, 'complete', { score1: 3, score2: 0 })).status, 200);   // same winner, new score: fine
  assert.equal((await api.get(`/api/tournaments/${T.t.id}`)).body.tournament.status, 'ongoing');
  assert.equal((await act(final.id, 'complete', { score1: 1, score2: 0 })).status, 200);
  let t = (await api.get(`/api/tournaments/${T.t.id}`)).body.tournament;
  assert.equal(t.status, 'completed'); assert.equal(t.championName, 'Kestrel');
  assert.equal((await api.put(`/api/tournaments/${T.t.id}`, { status: 'registration_open' }, T.org.token)).status, 409);
  assert.equal((await act(final.id, 'reopen')).status, 200);                          // re-opening the final withdraws the champion
  t = (await api.get(`/api/tournaments/${T.t.id}`)).body.tournament;
  assert.equal(t.status, 'ongoing'); assert.equal(t.championName, null);
  assert.equal((await act(final.id, 'complete', { score1: 0, score2: 1 })).status, 200);
  t = (await api.get(`/api/tournaments/${T.t.id}`)).body.tournament;
  assert.equal(t.status, 'completed'); assert.equal(t.championName, 'Volt Five');
  assert.equal((await act(final.id, 'complete', { score1: 2, score2: 0 })).status, 200);
  assert.equal((await api.get(`/api/tournaments/${T.t.id}`)).body.tournament.championName, 'Kestrel');
});

test('statistics and the public page payload', async () => {
  let r = await api.get(`/api/tournaments/${T.t.id}/stats`);
  const s = r.body.stats;
  assert.equal(s.totalMatches, 4); assert.equal(s.completedMatches, 4); assert.equal(s.progress, 100); assert.equal(s.liveMatches, 0);
  assert.equal(s.standings[0].name, 'Kestrel'); assert.equal(s.standings[0].wins, 2);
  r = await api.get(`/api/public/tournaments/${T.t.slug}`);
  assert.equal(r.status, 200);
  assert.equal(r.body.champion.name, 'Kestrel');
  assert.equal(r.body.participants.length, 5); assert.equal(r.body.participants[0].registeredBy, undefined);
  assert.equal(r.body.matches.length, 7);                                              // 4 real + 3 byes
  assert.equal(r.body.tournament.canManage, false);
  assert.equal(r.body.tournament.rules, 'Two halves of 30 minutes'); assert.equal(r.body.tournament.organizationName, 'City College');
  assert.equal(r.body.stats.progress, 100);
});

test('scheduling a match', async () => {
  const t2 = (await api.post('/api/tournaments', { name: 'Schedule Cup', sport: 'badminton', format: 'single', maxParticipants: 4 }, T.org.token)).body.tournament;
  for (const n of ['A One', 'B Two', 'C Three', 'D Four']) await api.post(`/api/tournaments/${t2.id}/participants`, teamBody(n), T.org.token);
  await api.post(`/api/tournaments/${t2.id}/bracket`, {}, T.org.token);
  T.t2 = t2;
  const m = (await listMatches(t2.id)).find(x => x.key === 'W1-0');
  assert.equal((await act(m.id, 'schedule', { scheduledAt: 'not a date' })).status, 400);
  assert.equal((await act(m.id, 'schedule', { scheduledAt: '2026-12-01T15:30:00Z', venue: 'Court 1', details: 'Best of 3' }, T.player.token)).status, 403);
  const r = await act(m.id, 'schedule', { scheduledAt: '2026-12-01T15:30:00Z', venue: 'Court 1', details: 'Best of 3' });
  assert.equal(r.status, 200); assert.equal(r.body.match.venue, 'Court 1');
  assert.equal(new Date(r.body.match.scheduledAt).toISOString(), '2026-12-01T15:30:00.000Z');
  const up = (await api.get('/api/public/upcoming')).body.matches;
  assert.ok(up.some(x => x.id === m.id && x.tournamentName === 'Schedule Cup'));
  assert.equal((await act(m.id, 'schedule', { scheduledAt: null })).body.match.scheduledAt, null);
});

test('double elimination through the API, including the optional grand final reset', async () => {
  const dt = (await api.post('/api/tournaments', { name: 'Double Trouble', sport: 'valorant', format: 'double', grandFinalReset: true, maxParticipants: 8 }, T.org.token)).body.tournament;
  for (const n of ['Alpha', 'Bravo', 'Charlie', 'Delta']) await api.post(`/api/tournaments/${dt.id}/participants`, teamBody(n), T.org.token);
  const gen = await api.post(`/api/tournaments/${dt.id}/bracket`, {}, T.org.token);
  assert.equal(gen.status, 201);
  assert.equal(gen.body.matches.filter(m => !m.isBye).length, 7);                      // 2n-2 = 6, plus the reset match
  assert.ok(gen.body.matches.some(m => m.key === 'GF2-0'));
  let metOnce = false, guard = 0;
  for (;;) {
    assert.ok(guard++ < 30);
    const m = (await listMatches(dt.id)).find(x => !x.isBye && x.status === 'upcoming' && x.p1?.id && x.p2?.id);
    if (!m) break;
    let w = m.p1.seed < m.p2.seed ? 1 : 2;                                             // the better seed wins ...
    if (!metOnce && m.side === 'W' && m.p1.seed + m.p2.seed === 3) { metOnce = true; w = m.p1.seed === 2 ? 1 : 2; }   // ... except seed 2 beats seed 1 once
    assert.equal((await act(m.id, 'complete', { score1: w === 1 ? 3 : 1, score2: w === 2 ? 3 : 1 })).status, 200);
  }
  const ms = await listMatches(dt.id);
  assert.equal(ms.find(m => m.key === 'GF1-0').status, 'completed'); assert.equal(ms.find(m => m.key === 'GF2-0').status, 'completed');
  const t = (await api.get(`/api/tournaments/${dt.id}`)).body.tournament;
  assert.equal(t.status, 'completed'); assert.equal(t.championName, 'Alpha');
  assert.ok(ms.filter(m => m.side === 'L').length >= 2);
});

test('teams and players: ownership, organizer access to registered teams, and cleanup', async () => {
  let r = await api.get('/api/teams', T.player.token);
  assert.equal(r.body.teams.length, 1); assert.equal(r.body.teams[0].name, 'Night Owls'); assert.equal(r.body.teams[0].tournaments, 1);
  const team = r.body.teams[0];
  assert.equal((await api.put(`/api/teams/${team.id}`, { name: 'Hacked' }, T.org2.token)).status, 403);   // an unrelated organizer
  assert.equal((await api.get(`/api/teams/${team.id}`, T.org2.token)).status, 403);
  // the bracket exists, so the team manager is locked out of edits (registration deadline rule) ...
  r = await api.put(`/api/teams/${team.id}`, { name: 'Night Owls FC' }, T.player.token);
  assert.equal(r.status, 409); assert.match(r.body.error.message, /locked/i);
  assert.equal((await api.post(`/api/teams/${team.id}/players`, { name: 'Late Add' }, T.player.token)).status, 409);
  // ... while the organizer of that tournament can still manage the team
  r = await api.put(`/api/teams/${team.id}`, { name: 'Night Owls FC', description: 'The night shift' }, T.org.token);
  assert.equal(r.status, 200); assert.equal(r.body.team.name, 'Night Owls FC'); assert.equal(r.body.team.description, 'The night shift');
  r = await api.post(`/api/teams/${team.id}/players`, { name: 'Sam Striker', role: 'Forward', jerseyNumber: 9 }, T.org.token);
  assert.equal(r.status, 201); const pid = r.body.player.id;
  assert.equal((await api.post(`/api/teams/${team.id}/players`, { name: '' }, T.org.token)).status, 400);
  assert.equal((await api.put(`/api/players/${pid}`, { jerseyNumber: 10 }, T.org2.token)).status, 403);
  r = await api.put(`/api/players/${pid}`, { jerseyNumber: 10, role: null }, T.org.token);
  assert.equal(r.status, 200); assert.equal(r.body.player.jerseyNumber, 10); assert.equal(r.body.player.role, null); assert.equal(r.body.player.name, 'Sam Striker');
  r = await api.put(`/api/players/${pid}`, { isCaptain: true }, T.org.token);                       // captain: only one per team
  assert.equal(r.body.player.isCaptain, true);
  r = await api.get(`/api/teams/${team.id}`, T.player.token);
  assert.deepEqual(r.body.team.players.filter(p => p.isCaptain).map(p => p.name), ['Sam Striker']);
  assert.equal((await api.del(`/api/players/${pid}`, T.player.token)).status, 409);                // locked for the manager
  assert.equal((await api.del(`/api/players/${pid}`, T.org.token)).status, 204);
  assert.equal((await api.del(`/api/teams/${team.id}`, T.player.token)).status, 409);       // its tournament has a bracket
  r = await api.post('/api/teams', { name: 'Spare Team', players: [{ name: 'Solo' }] }, T.player.token);
  assert.equal(r.status, 201);
  assert.equal((await api.del(`/api/teams/${r.body.team.id}`, T.player.token)).status, 204);
  // scorekeepers do not create teams
  T.scorer = await app.user('Sam Scorekeeper', 'sam@example.com', 'scorekeeper');
  assert.equal((await api.post('/api/teams', { name: 'Not Allowed' }, T.scorer.token)).status, 403);
});

test('individual tournaments: players apply, withdrawing renumbers seeds', async () => {
  const it = (await api.post('/api/tournaments', { name: 'Solo Open', sport: 'tennis', format: 'single', participantType: 'individual', maxParticipants: 8, status: 'registration_open' }, T.org.token)).body.tournament;
  assert.equal(it.minPlayers, 1); assert.equal(it.maxPlayers, 1);
  const me = (await api.post('/api/teams', { name: 'Roger Racket', players: [{ name: 'Roger Racket' }] }, T.player.token)).body.team;
  let r = await api.post(`/api/tournaments/${it.id}/registrations`, { teamId: me.id }, T.player.token);
  assert.equal(r.status, 201);
  assert.equal((await api.post(`/api/registrations/${r.body.id}/approve`, {}, T.org.token)).status, 200);
  r = await api.post(`/api/tournaments/${it.id}/participants`, { team: { name: 'Nadia Net' } }, T.org.token);
  assert.equal(r.status, 201);
  assert.equal(r.body.participants[1].players[0].name, 'Nadia Net');                       // a one-person entry was created
  const mine = r.body.participants.find(p => p.name === 'Roger Racket').id;
  assert.equal((await api.del(`/api/tournaments/${it.id}/participants/${mine}`, T.org2.token)).status, 403);
  r = await api.del(`/api/tournaments/${it.id}/participants/${mine}`, T.player.token);     // a player may withdraw themselves
  assert.equal(r.status, 200); assert.deepEqual(r.body.participants.map(p => [p.name, p.seed]), [['Nadia Net', 1]]);
});

test('dashboards', async () => {
  let r = await api.get('/api/dashboard', T.org.token);
  assert.equal(r.status, 200);
  const d = r.body;
  assert.equal(d.totals.completed, 2);                                                      // Spring Cup, Double Trouble
  assert.ok(d.totals.tournaments >= 4); assert.ok(d.totals.teams >= 14); assert.ok(d.totals.players >= 14);
  assert.equal(d.totals.pendingRegistrations, 0);
  assert.ok(Array.isArray(d.upcomingMatches) && Array.isArray(d.liveMatches) && d.recentActivity.length > 0);
  assert.ok(d.recentActivity.some(a => /won the tournament/.test(a.message)));
  assert.equal((await api.get('/api/dashboard', T.org2.token)).body.totals.tournaments, 0);  // sees only their own
  assert.equal((await api.get('/api/dashboard')).status, 401);
  r = await api.get('/api/dashboard', T.player.token);
  assert.equal(r.body.role, 'participant');
  assert.ok(r.body.registrations.some(x => x.tournament.name === 'Spring Cup' && x.team.name === 'Night Owls FC' && x.status === 'approved'));
  assert.ok(r.body.recentResults.length >= 1); assert.equal(r.body.myTeams[0].name, 'Night Owls FC');
  assert.ok(r.body.unreadNotifications >= 1);
  r = await api.get('/api/dashboard', T.scorer.token);
  assert.equal(r.body.role, 'scorekeeper'); assert.equal(r.body.totals.assigned, 0);
});

test('uploads: images only, login required', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  const form = () => { const f = new FormData(); f.append('file', new Blob([png], { type: 'image/png' }), 'logo.png'); return f; };
  assert.equal((await api.post('/api/uploads', form())).status, 401);
  let r = await api.post('/api/uploads', form(), T.org.token);
  assert.equal(r.status, 201); assert.match(r.body.url, /^\/uploads\/[0-9a-f]{24}\.png$/);
  const img = await fetch(base + r.body.url);
  assert.equal(img.status, 200); assert.equal(img.headers.get('content-type'), 'image/png');
  const notImage = new FormData(); notImage.append('file', new Blob(['<script>alert(1)</script>'], { type: 'text/html' }), 'x.html');
  assert.equal((await api.post('/api/uploads', notImage, T.org.token)).status, 400);
  const big = new FormData(); big.append('file', new Blob([Buffer.alloc(3 * 1024 * 1024)], { type: 'image/png' }), 'big.png');
  assert.equal((await api.post('/api/uploads', big, T.org.token)).status, 413);
  r = await api.put(`/api/tournaments/${T.t.id}`, { logoUrl: '/uploads/abc.png' }, T.org.token);
  assert.equal(r.body.tournament.logoUrl, '/uploads/abc.png');
});

test('real-time: viewers in a tournament room get score updates the moment an organizer saves them', async () => {
  const { io: connect } = require('socket.io-client');
  const rt = (await api.post('/api/tournaments', { name: 'Realtime Cup', sport: 'cs2', format: 'single', maxParticipants: 4, status: 'registration_open' }, T.org.token)).body.tournament;
  await api.post(`/api/tournaments/${rt.id}/participants`, teamBody('Live One'), T.org.token);
  await api.post(`/api/tournaments/${rt.id}/participants`, teamBody('Live Two'), T.org.token);
  await api.post(`/api/tournaments/${rt.id}/bracket`, {}, T.org.token);
  const m = (await listMatches(rt.id)).find(x => x.p1?.id && x.p2?.id);

  const viewer = connect(base, { transports: ['websocket'] });          // public viewer, no token
  const stranger = connect(base, { transports: ['websocket'] });        // never joins the room
  const got = [], other = [];
  viewer.on('match:update', p => got.push(p)); viewer.on('tournament:update', p => got.push(p));
  stranger.on('match:update', p => other.push(p));
  await new Promise(r => viewer.on('connect', r)); await new Promise(r => stranger.on('connect', r));
  assert.equal((await new Promise(r => viewer.emit('join', rt.slug, r))).ok, true);
  assert.equal((await new Promise(r => viewer.emit('join', 'no-such-slug', r))).ok, false);

  await act(m.id, 'start');
  await act(m.id, 'score', { score1: 7, score2: 3 });
  await act(m.id, 'complete', { score1: 16, score2: 9 });
  for (let i = 0; i < 40 && got.filter(g => g.match).length < 3; i++) await new Promise(r => setTimeout(r, 50));
  const updates = got.filter(g => g.match);
  assert.deepEqual(updates.map(u => u.match.status), ['live', 'live', 'completed']);
  assert.deepEqual([updates[1].match.score1, updates[1].match.score2], [7, 3]);
  assert.ok(got.some(g => g.reason === 'progress'));
  assert.equal(other.length, 0);                                                          // not subscribed, not notified

  // private tournaments and drafts only admit their organizer
  const pv = (await api.post('/api/tournaments', { name: 'Private Realtime', sport: 'cs2', format: 'single', maxParticipants: 4, isPublic: false }, T.org.token)).body.tournament;
  assert.equal((await new Promise(r => viewer.emit('join', pv.slug, r))).ok, false);
  const owner = connect(base, { transports: ['websocket'], auth: { token: T.org.token } });
  await new Promise(r => owner.on('connect', r));
  assert.equal((await new Promise(r => owner.emit('join', pv.slug, r))).ok, true);
  viewer.close(); stranger.close(); owner.close();
});

test('account settings: profile and password', async () => {
  let r = await api.put('/api/auth/me', { name: 'Olivia O.' }, T.org.token);
  assert.equal(r.body.user.name, 'Olivia O.');
  assert.equal((await api.put('/api/auth/me', { email: 'pat@example.com' }, T.org.token)).status, 409);
  assert.equal((await api.put('/api/auth/me/password', { currentPassword: 'nope', newPassword: 'newpassword1' }, T.org.token)).status, 400);
  assert.equal((await api.put('/api/auth/me/password', { currentPassword: 'password123', newPassword: 'short' }, T.org.token)).status, 400);
  assert.equal((await api.put('/api/auth/me/password', { currentPassword: 'password123', newPassword: 'newpassword1' }, T.org.token)).status, 200);
  assert.equal((await api.post('/api/auth/login', { email: 'olivia@example.com', password: 'password123' })).status, 401);
  assert.equal((await api.post('/api/auth/login', { email: 'olivia@example.com', password: 'newpassword1' })).status, 200);
});

test('permissions on edit and delete; resetting and deleting tournaments', async () => {
  const id = T.t2.id;
  assert.equal((await api.put(`/api/tournaments/${id}`, { name: 'Hijacked' }, T.org2.token)).status, 403);
  assert.equal((await api.put(`/api/tournaments/${id}`, { name: 'Hijacked' }, T.player.token)).status, 403);
  assert.equal((await api.del(`/api/tournaments/${id}`, T.org2.token)).status, 403);
  assert.equal((await api.del(`/api/tournaments/${id}/bracket`, T.org2.token)).status, 403);
  let r = await api.put(`/api/tournaments/${id}`, { description: 'Updated text', maxParticipants: 6 }, T.org.token);
  assert.equal(r.body.tournament.description, 'Updated text'); assert.equal(r.body.tournament.maxParticipants, 6);
  r = await api.del(`/api/tournaments/${id}/bracket`, T.org.token);
  assert.equal(r.body.tournament.status, 'upcoming'); assert.equal(r.body.tournament.hasBracket, false);
  assert.equal((await listMatches(id)).length, 0);
  assert.equal((await api.del(`/api/tournaments/${id}`, T.org.token)).status, 204);
  assert.equal((await api.get(`/api/tournaments/${id}`)).status, 404);
  assert.equal((await api.get('/api/nope')).status, 404);
});

test('re-generating after matches were played needs an explicit reset', async () => {
  let r = await api.post(`/api/tournaments/${T.t.id}/bracket`, {}, T.org.token);
  assert.equal(r.status, 409); assert.match(r.body.error.message, /already been played/);
  r = await api.post(`/api/tournaments/${T.t.id}/bracket`, { force: true }, T.org.token);
  assert.equal(r.status, 201);
  assert.equal(r.body.tournament.status, 'ongoing'); assert.equal(r.body.tournament.championName, null);
  assert.ok((await listMatches()).every(m => m.status === 'upcoming' || m.isBye));
});
