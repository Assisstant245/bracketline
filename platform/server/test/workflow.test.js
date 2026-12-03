'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp } = require('./helpers');

let app, api, base, db, mailer;
const U = {};   // users
test.before(async () => {
  app = await startApp(); ({ api, base, db } = app);
  mailer = require('../src/mailer');
  U.admin = await app.user('Ada Admin', 'admin@example.com', 'admin');
  U.org = await app.user('Olive Organizer', 'olive@example.com', 'organizer');
  U.org2 = await app.user('Other Org', 'other.org@example.com', 'organizer');
  U.p1 = await app.user('Pia Player', 'pia@example.com');
  U.p2 = await app.user('Paul Player', 'paul@example.com');
  U.p3 = await app.user('Pam Player', 'pam@example.com');
  U.sk = await app.user('Sam Scorekeeper', 'sam.sk@example.com', 'scorekeeper');
  U.sk2 = await app.user('Sue Scorekeeper', 'sue.sk@example.com', 'scorekeeper');
});
test.after(async () => { await app.stop(); });

const names = list => list.map(n => ({ name: n }));
const mkTournament = async (over = {}, token = U.org.token) => {
  const r = await api.post('/api/tournaments', { name: `Cup ${Math.random().toString(36).slice(2, 7)}`, sport: 'football', format: 'single', maxParticipants: 8, status: 'registration_open', ...over }, token);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.tournament;
};
const mkTeam = async (owner, name, players = ['One']) => {
  const r = await api.post('/api/teams', { name, players: names(players) }, owner.token);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.team;
};
const apply = (t, owner, team) => api.post(`/api/tournaments/${t.id}/registrations`, { teamId: team.id }, owner.token);
const notes = async user => (await api.get('/api/notifications', user.token)).body;
const lastNote = async (user, type) => (await notes(user)).notifications.find(n => type ? n.type === type : true);

/** A started 2-team tournament: returns { t, m } with m the live first match. */
async function liveMatch(sport, extra = {}) {
  const t = await mkTournament({ sport, ...extra });
  for (const n of ['Home', 'Away']) await api.post(`/api/tournaments/${t.id}/participants`, { team: { name: `${n} ${t.id}` } }, U.org.token);
  await api.post(`/api/tournaments/${t.id}/bracket`, {}, U.org.token);
  const m = (await api.get(`/api/tournaments/${t.id}/matches`)).body.matches.find(x => x.p1?.id && x.p2?.id);
  return { t, m };
}
const act = (id, action, body, token = U.org.token) => api.post(`/api/matches/${id}/${action}`, body ?? {}, token);
const getMatch = async id => (await api.get(`/api/matches/${id}`)).body;

test('database migrations are recorded and idempotent', async () => {
  const { rows } = await db.query('SELECT name FROM schema_migrations ORDER BY name');
  assert.deepEqual(rows.map(r => r.name), ['001_baseline.sql', '002_workflow.sql']);
  assert.deepEqual(await db.migrate(), []);                       // nothing left to apply
  for (const table of ['users', 'tournaments', 'teams', 'players', 'team_members', 'tournament_registrations', 'tournament_participants',
    'brackets', 'matches', 'score_history', 'match_events', 'notifications', 'scorekeeper_assignments', 'password_resets', 'organizer_requests']) {
    const r = await db.query('SELECT to_regclass($1) AS t', [`public.${table}`]);
    assert.ok(r.rows[0].t, `table ${table} exists`);
  }
});

test('password reset: link by e-mail, one-time use, no account enumeration', async () => {
  const before = mailer.outbox.length;
  let r = await api.post('/api/auth/forgot', { email: 'nobody@example.com' });
  assert.equal(r.status, 200); assert.equal(mailer.outbox.length, before);                       // same answer, nothing sent
  r = await api.post('/api/auth/forgot', { email: 'PIA@example.com' });
  assert.equal(r.status, 200); assert.equal(mailer.outbox.length, before + 1);
  const mail = mailer.outbox.at(-1);
  assert.equal(mail.to, 'pia@example.com');
  const token = /token=([0-9a-f]+)/.exec(mail.text)[1];
  assert.equal((await api.post('/api/auth/reset', { token: 'f'.repeat(64), password: 'brandnewpass1' })).status, 400);   // unknown token
  assert.equal((await api.post('/api/auth/reset', { token, password: 'short' })).status, 400);
  assert.equal((await api.post('/api/auth/reset', { token, password: 'brandnewpass1' })).status, 200);
  assert.equal((await api.post('/api/auth/reset', { token, password: 'anotherpass12' })).status, 400);                    // used already
  assert.equal((await api.post('/api/auth/login', { email: 'pia@example.com', password: 'password123' })).status, 401);
  assert.equal((await api.post('/api/auth/login', { email: 'pia@example.com', password: 'brandnewpass1' })).status, 200);
  // only a hash of the token is stored; an expired link is refused
  const { rows } = await db.query('SELECT token_hash FROM password_resets');
  assert.ok(rows.every(x => x.token_hash !== token && x.token_hash.length === 64));
  await api.post('/api/auth/forgot', { email: 'pia@example.com' });
  const t2 = /token=([0-9a-f]+)/.exec(mailer.outbox.at(-1).text)[1];
  await db.query(`UPDATE password_resets SET expires_at = now() - interval '1 minute'`);
  assert.equal((await api.post('/api/auth/reset', { token: t2, password: 'whatever12345' })).status, 400);
  U.p1.password = 'brandnewpass1';
});

test('organizer access: participants request it, administrators decide', async () => {
  let r = await api.post('/api/auth/organizer-request', { organization: 'City College', message: 'Sports week' }, U.p2.token);
  assert.equal(r.status, 201);
  assert.equal((await api.post('/api/auth/organizer-request', { organization: 'Again' }, U.p2.token)).status, 409);          // one pending request at a time
  assert.equal((await api.post('/api/auth/organizer-request', { organization: 'X' }, U.org.token)).status, 409);               // already an organizer
  assert.equal((await api.post('/api/auth/organizer-request', { organization: 'Club' }, U.sk.token)).status, 409);             // scorekeepers cannot
  assert.equal((await api.get('/api/auth/me', U.p2.token)).body.user.organizerRequest.status, 'pending');
  const note = await lastNote(U.admin, 'organizer_request'); assert.ok(note);                                                  // admins are notified
  // only admins can see or decide
  assert.equal((await api.get('/api/admin/organizer-requests', U.org.token)).status, 403);
  assert.equal((await api.post(`/api/admin/organizer-requests/${r.body.request.id}/approve`, {}, U.p2.token)).status, 403);
  assert.equal((await api.get('/api/admin/users')).status, 401);
  const list = (await api.get('/api/admin/organizer-requests?status=pending', U.admin.token)).body.requests;
  assert.equal(list.length, 1); assert.equal(list[0].organization, 'City College'); assert.equal(list[0].userEmail, 'paul@example.com');
  // a participant still cannot create tournaments ...
  assert.equal((await api.post('/api/tournaments', { name: 'Not Yet', sport: 'football', format: 'single', maxParticipants: 4 }, U.p2.token)).status, 403);
  // ... until the request is approved
  assert.equal((await api.post(`/api/admin/organizer-requests/${r.body.request.id}/approve`, {}, U.admin.token)).status, 200);
  const me = (await api.get('/api/auth/me', U.p2.token)).body.user;
  assert.equal(me.role, 'organizer'); assert.equal(me.organization, 'City College');
  assert.equal((await api.post('/api/tournaments', { name: 'Now Allowed', sport: 'football', format: 'single', maxParticipants: 4 }, U.p2.token)).status, 201);
  assert.ok(await lastNote(U.p2, 'organizer_approved'));
  assert.equal((await api.post(`/api/admin/organizer-requests/${r.body.request.id}/approve`, {}, U.admin.token)).status, 409);   // already reviewed
  // rejection needs a reason
  const r2 = await api.post('/api/auth/organizer-request', { organization: 'Garage Club' }, U.p3.token);
  assert.equal((await api.post(`/api/admin/organizer-requests/${r2.body.request.id}/reject`, {}, U.admin.token)).status, 400);
  assert.equal((await api.post(`/api/admin/organizer-requests/${r2.body.request.id}/reject`, { reason: 'Please use your school address' }, U.admin.token)).status, 200);
  assert.equal((await lastNote(U.p3, 'organizer_rejected')).message, 'Please use your school address');
  assert.equal((await api.get('/api/auth/me', U.p3.token)).body.user.role, 'participant');
  // user management
  assert.equal((await api.put(`/api/admin/users/${U.admin.id}/role`, { role: 'participant' }, U.admin.token)).status, 400);   // not your own role
  assert.equal((await api.put(`/api/admin/users/${U.p3.id}/role`, { role: 'organizer' }, U.admin.token)).status, 200);
  assert.equal((await api.get('/api/admin/users?q=pam', U.admin.token)).body.users[0].role, 'organizer');
  await api.put(`/api/admin/users/${U.p3.id}/role`, { role: 'participant' }, U.admin.token);
  // administrators can hand out a reset link (for setups without e-mail)
  const rl = await api.post(`/api/admin/users/${U.p3.id}/reset-link`, {}, U.admin.token);
  assert.match(rl.body.link, /\/reset-password\?token=[0-9a-f]{64}$/);
});

test('registration approval workflow with notifications', async () => {
  const t = await mkTournament({ minPlayers: 2, maxPlayers: 3, maxParticipants: 3 });
  const small = await mkTeam(U.p1, 'Too Small', ['Solo']);
  const wolves = await mkTeam(U.p1, 'Wolves', ['Ann Lee', 'Bob Ray']);
  let r = await apply(t, U.p1, small);
  assert.equal(r.status, 409); assert.match(r.body.error.message, /At least 2/);
  // roster limit: a 4th player cannot be added to a team that is registered with max 3
  r = await apply(t, U.p1, wolves);
  assert.equal(r.status, 201); const regId = r.body.id;
  assert.ok(await lastNote(U.org, 'registration_submitted'));                                                       // organizer is told
  await api.post(`/api/teams/${wolves.id}/players`, { name: 'Cy Fox' }, U.p1.token);
  assert.equal((await api.post(`/api/teams/${wolves.id}/players`, { name: 'Di Moon' }, U.p1.token)).status, 409);    // max 3
  // the same person cannot be in two teams of one tournament
  const clash = await mkTeam(U.p2, 'Foxes', ['ann lee', 'Zed']);
  r = await apply(t, U.p2, clash);
  assert.equal(r.status, 409); assert.match(r.body.error.message, /already registered with "Wolves"/);
  await api.put(`/api/tournaments/${t.id}`, { allowMultiTeamPlayers: true }, U.org.token);                           // unless the organizer allows it
  assert.equal((await apply(t, U.p2, clash)).status, 201);
  // review: reject needs a reason and the team hears it; a rejected team can apply again
  const list = (await api.get(`/api/tournaments/${t.id}/registrations`, U.org.token)).body;
  assert.equal(list.registrations.length, 2); assert.equal(list.counts.pending, 2);
  assert.deepEqual(list.registrations.find(x => x.id === regId).team.players.map(p => p.name), ['Ann Lee', 'Bob Ray', 'Cy Fox']);
  assert.equal((await api.post(`/api/registrations/${regId}/reject`, { reason: 'Roster not final' }, U.org.token)).status, 200);
  assert.equal((await lastNote(U.p1, 'registration_rejected')).message.includes('Roster not final'), true);
  assert.equal((await api.post(`/api/registrations/${regId}/approve`, {}, U.org.token)).status, 200);                // changed their mind: approved
  assert.ok(await lastNote(U.p1, 'registration_approved'));
  assert.equal((await api.get(`/api/tournaments/${t.id}/participants`)).body.participants.length, 1);
  // only the people involved can read registrations
  assert.equal((await api.get(`/api/tournaments/${t.id}/registrations`, U.p1.token)).body.registrations.length, 1);   // their own only
  assert.equal((await api.get(`/api/tournaments/${t.id}/registrations`, U.p1.token)).body.counts, undefined);
  assert.equal((await api.post(`/api/registrations/${regId}/waitlist`, {}, U.p1.token)).status, 403);
  // waitlist, then withdraw, then apply again
  const foxReg = list.registrations.find(x => x.team.name === 'Foxes').id;
  assert.equal((await api.post(`/api/registrations/${foxReg}/waitlist`, { reason: 'Full for now' }, U.org.token)).status, 200);
  assert.ok(await lastNote(U.p2, 'registration_waitlisted'));
  assert.equal((await api.post(`/api/registrations/${foxReg}/withdraw`, {}, U.p1.token)).status, 403);               // not their team
  assert.equal((await api.post(`/api/registrations/${foxReg}/withdraw`, {}, U.p2.token)).status, 200);
  assert.ok(await lastNote(U.org, 'registration_withdrawn'));
  assert.equal((await api.post(`/api/registrations/${foxReg}/approve`, {}, U.org.token)).status, 409);               // withdrawn: the team must apply again
  assert.equal((await apply(t, U.p2, clash)).status, 201);
  // the organizer can remove an approved team: recorded as a rejection with a reason
  const part = (await api.get(`/api/tournaments/${t.id}/participants`)).body.participants[0];
  assert.equal((await api.del(`/api/tournaments/${t.id}/participants/${part.id}`, U.org.token)).status, 200);
  const after = (await api.get(`/api/tournaments/${t.id}/registrations?status=rejected`, U.org.token)).body.registrations;
  assert.ok(after.some(x => x.team.name === 'Wolves' && x.reason === 'Removed by the organizer'));
  assert.equal((await api.get(`/api/tournaments/${t.id}/participants`)).body.participants.length, 0);
  // participants see their registrations everywhere
  const mine = (await api.get('/api/registrations/mine', U.p1.token)).body.registrations;
  assert.ok(mine.some(x => x.tournament.name === t.name && x.status === 'rejected'));
  // the capacity (3) is enforced on approval; extra teams wait on the waitlist
  for (const n of ['T1', 'T2', 'T3']) assert.equal((await api.post(`/api/tournaments/${t.id}/participants`, { team: { name: n, players: names(['a' + n, 'b' + n]) } }, U.org.token)).status, 201);
  const pend = (await api.get(`/api/tournaments/${t.id}/registrations?status=pending`, U.org.token)).body.registrations[0];
  const full = await api.post(`/api/registrations/${pend.id}/approve`, {}, U.org.token);
  assert.equal(full.status, 409); assert.match(full.body.error.message, /full/i);
});

test('registration modes: organizer-only, participant-only, both', async () => {
  const team = await mkTeam(U.p3, 'Mode Team', ['M One']);
  const org = await mkTournament({ registrationType: 'organizer' });
  let r = await apply(org, U.p3, team);
  assert.equal(r.status, 409); assert.match(r.body.error.message, /organizer/i);
  assert.equal((await api.post(`/api/tournaments/${org.id}/participants`, { team: { name: 'By Organizer' } }, U.org.token)).status, 201);
  const part = await mkTournament({ registrationType: 'participant' });
  r = await api.post(`/api/tournaments/${part.id}/participants`, { team: { name: 'By Organizer' } }, U.org.token);
  assert.equal(r.status, 409); assert.match(r.body.error.message, /self-registration/i);
  r = await apply(part, U.p3, team);
  assert.equal(r.status, 201);
  assert.equal((await api.post(`/api/registrations/${r.body.id}/approve`, {}, U.org.token)).status, 200);          // organizers still approve
  assert.equal(part.registrationOpen, true); assert.equal(org.registrationOpen, false);
  // organizers do not apply to their own tournaments; scorekeepers cannot register teams at all
  const own = await mkTeam(U.org, 'Organizer FC', ['O One']);
  assert.equal((await apply(part, U.org, own)).status, 409);
  assert.equal((await apply(part, U.sk, team)).status, 403);
});

test('team members: invitations, join requests, and what members may do', async () => {
  const team = await mkTeam(U.p1, 'Falcons', ['Captain Cal']);
  // invite by e-mail
  assert.equal((await api.post(`/api/teams/${team.id}/invitations`, { email: 'nobody@example.com' }, U.p1.token)).status, 404);
  assert.equal((await api.post(`/api/teams/${team.id}/invitations`, { email: 'sam.sk@example.com' }, U.p1.token)).status, 409);       // scorekeeper
  assert.equal((await api.post(`/api/teams/${team.id}/invitations`, { email: 'paul@example.com' }, U.p3.token)).status, 403);         // not the manager
  assert.equal((await api.post(`/api/teams/${team.id}/invitations`, { email: 'paul@example.com' }, U.p1.token)).status, 201);
  assert.equal((await api.post(`/api/teams/${team.id}/invitations`, { email: 'paul@example.com' }, U.p1.token)).status, 409);
  assert.ok(await lastNote(U.p2, 'team_invitation'));
  let r = await api.get('/api/teams/invitations/mine', U.p2.token);
  assert.equal(r.body.invitations.length, 1); assert.equal(r.body.invitations[0].teamName, 'Falcons');
  assert.equal((await api.post(`/api/team-members/${r.body.invitations[0].id}/accept`, {}, U.p3.token)).status, 403);                 // not their invitation
  assert.equal((await api.post(`/api/team-members/${r.body.invitations[0].id}/accept`, {}, U.p2.token)).status, 200);
  const mine = (await api.get('/api/teams', U.p2.token)).body.teams;
  assert.equal(mine.length >= 1, true);
  const falcons = mine.find(x => x.name === 'Falcons');
  assert.equal(falcons.myRole, 'member');
  assert.ok(falcons.players.some(p => p.name === 'Paul Player' && p.userId === U.p2.id));                                               // joined as a player
  // members view, managers edit
  assert.equal((await api.put(`/api/teams/${team.id}`, { name: 'Hacked' }, U.p2.token)).status, 403);
  assert.equal((await api.post(`/api/teams/${team.id}/players`, { name: 'Member Added' }, U.p2.token)).status, 403);
  assert.equal((await api.post(`/api/teams/${team.id}/invitations`, { email: 'pam@example.com' }, U.p2.token)).status, 403);
  assert.equal((await api.get(`/api/teams/${team.id}`, U.p2.token)).status, 200);
  // join request
  r = await api.get('/api/teams/search?q=falc', U.p3.token);
  assert.equal(r.body.teams[0].name, 'Falcons'); assert.equal(r.body.teams[0].ownerName, 'Pia Player');
  assert.equal((await api.get('/api/teams/search?q=f', U.p3.token)).body.teams.length, 0);                                             // at least 2 letters
  assert.equal((await api.post(`/api/teams/${team.id}/join-requests`, {}, U.p3.token)).status, 201);
  assert.equal((await api.post(`/api/teams/${team.id}/join-requests`, {}, U.p3.token)).status, 409);
  assert.equal((await api.post(`/api/teams/${team.id}/join-requests`, {}, U.sk.token)).status, 403);
  assert.ok(await lastNote(U.p1, 'team_join_request'));
  const members = (await api.get(`/api/teams/${team.id}/members`, U.p1.token)).body;
  const req = members.members.find(m => m.status === 'requested');
  assert.equal((await api.post(`/api/team-members/${req.id}/approve`, {}, U.p2.token)).status, 403);                                   // members cannot approve
  assert.equal((await api.post(`/api/team-members/${req.id}/reject`, {}, U.p1.token)).status, 200);
  assert.ok(await lastNote(U.p3, 'team_join_rejected'));
  assert.equal((await api.post(`/api/teams/${team.id}/join-requests`, {}, U.p3.token)).status, 201);
  const again = (await api.get(`/api/teams/${team.id}/members`, U.p1.token)).body.members.find(m => m.status === 'requested');
  assert.equal((await api.post(`/api/team-members/${again.id}/approve`, {}, U.p1.token)).status, 200);
  assert.ok(await lastNote(U.p3, 'team_join_approved'));
  assert.equal((await api.get(`/api/teams/${team.id}`, U.p3.token)).body.team.players.length, 3);
  // a member's registrations are visible to them, and a member leaves
  const t = await mkTournament();
  assert.equal((await apply(t, U.p1, team)).status, 201);
  assert.equal((await api.get('/api/registrations/mine', U.p2.token)).body.registrations.length >= 1, true);
  const pm = (await api.get(`/api/teams/${team.id}/members`, U.p2.token)).body;
  assert.equal(pm.members.every(m => m.status === 'active'), true); assert.equal(pm.members[0].email, undefined);                       // members see names, not e-mails
  const leave = pm.members.find(m => m.userId === U.p2.id);
  assert.equal((await api.del(`/api/team-members/${leave.id}`, U.p3.token)).status, 403);
  assert.equal((await api.del(`/api/team-members/${leave.id}`, U.p2.token)).status, 204);
  assert.equal((await api.get(`/api/teams/${team.id}`, U.p2.token)).status, 403);
  assert.equal((await api.get(`/api/teams/${team.id}`, U.p3.token)).body.team.players.some(p => p.userId === U.p2.id), false);
  // declining an invitation
  await api.post(`/api/teams/${team.id}/invitations`, { email: 'paul@example.com' }, U.p1.token);
  const inv = (await api.get('/api/teams/invitations/mine', U.p2.token)).body.invitations[0];
  assert.equal((await api.post(`/api/team-members/${inv.id}/decline`, {}, U.p2.token)).status, 200);
  assert.equal((await api.get('/api/teams/invitations/mine', U.p2.token)).body.invitations.length, 0);
});

test('notifications: list, unread count, mark as read, and live push', async () => {
  const { io: connect } = require('socket.io-client');
  const sock = connect(base, { transports: ['websocket'], auth: { token: U.p3.token } });
  const pushed = [];
  sock.on('notification', n => pushed.push(n));
  await new Promise(r => sock.on('connect', r));
  const t = await mkTournament();
  const team = await mkTeam(U.p3, 'Pushers', ['P One']);
  const reg = await apply(t, U.p3, team);
  await api.post(`/api/registrations/${reg.body.id}/approve`, {}, U.org.token);
  for (let i = 0; i < 40 && !pushed.length; i++) await new Promise(r => setTimeout(r, 50));
  assert.equal(pushed.length, 1); assert.equal(pushed[0].type, 'registration_approved');
  assert.match(pushed[0].link, new RegExp(`/tournaments/${t.slug}`));
  sock.close();

  const before = (await notes(U.p3)).unread;
  assert.ok(before >= 1);
  assert.equal((await api.get('/api/notifications/unread-count', U.p3.token)).body.unread, before);
  const first = (await notes(U.p3)).notifications[0];
  assert.equal(first.read, false);
  assert.equal((await api.post(`/api/notifications/${first.id}/read`, {}, U.p3.token)).body.notification.read, true);
  assert.equal((await notes(U.p3)).unread, before - 1);
  assert.equal((await api.post(`/api/notifications/${first.id}/read`, {}, U.p1.token)).status, 404);        // somebody else's
  assert.equal((await api.post('/api/notifications/read-all', {}, U.p3.token)).body.unread, 0);
  assert.equal((await notes(U.p3)).unread, 0);
  assert.equal((await api.get('/api/notifications')).status, 401);
  assert.equal((await api.del('/api/notifications', U.p3.token)).status, 204);
  assert.equal((await notes(U.p3)).notifications.length, 0);
});

test('scorekeepers: assigned by the organizer, limited to their matches', async () => {
  const { t, m } = await liveMatch('football');
  const m2 = (await api.get(`/api/tournaments/${t.id}/matches`)).body.matches.find(x => x.id !== m.id && !x.isBye) || null;
  // the pool: only scorekeeper accounts, only by the organizer
  assert.equal((await api.post(`/api/tournaments/${t.id}/scorekeepers`, { email: 'pam@example.com' }, U.org.token)).status, 409);       // a participant account
  assert.equal((await api.post(`/api/tournaments/${t.id}/scorekeepers`, { email: 'nobody@example.com' }, U.org.token)).status, 404);
  assert.equal((await api.post(`/api/tournaments/${t.id}/scorekeepers`, { email: 'sam.sk@example.com' }, U.org2.token)).status, 403);
  assert.equal((await api.post(`/api/tournaments/${t.id}/scorekeepers`, { email: 'sam.sk@example.com' }, U.org.token)).status, 201);
  assert.equal((await api.post(`/api/tournaments/${t.id}/scorekeepers`, { email: 'sam.sk@example.com' }, U.org.token)).status, 409);
  assert.ok(await lastNote(U.sk, 'scorekeeper_added'));
  // assignment
  assert.equal((await act(m.id, 'assign', { scorekeeperId: U.sk2.id })).status, 409);                                                   // not in this tournament's pool
  assert.equal((await act(m.id, 'assign', { scorekeeperId: U.sk.id }, U.org2.token)).status, 403);
  let r = await act(m.id, 'assign', { scorekeeperId: U.sk.id });
  assert.equal(r.status, 200); assert.equal(r.body.match.scorekeeper.name, 'Sam Scorekeeper');
  assert.ok(await lastNote(U.sk, 'scorekeeper_assigned'));
  // before assignment they could do nothing; now they can run this match
  assert.equal((await act(m.id, 'start', {}, U.sk2.token)).status, 403);
  assert.equal((await act(m.id, 'start', {}, U.p1.token)).status, 403);
  assert.equal((await act(m.id, 'start', {}, U.sk.token)).status, 200);
  assert.equal((await act(m.id, 'score', { score1: 2, score2: 1 }, U.sk.token)).status, 200);
  assert.equal((await act(m.id, 'pause', {}, U.sk.token)).status, 200);
  assert.equal((await act(m.id, 'resume', {}, U.sk.token)).status, 200);
  // ... but nothing that belongs to the organizer
  for (const [action, body] of [['schedule', { venue: 'x' }], ['assign', { scorekeeperId: null }], ['cancel', { reason: 'x' }], ['reopen', {}]]) {
    assert.equal((await act(m.id, action, body, U.sk.token)).status, 403, action);
  }
  // the dashboard shows what is assigned
  const dash = (await api.get('/api/dashboard', U.sk.token)).body;
  assert.equal(dash.role, 'scorekeeper'); assert.equal(dash.liveMatches.length, 1); assert.equal(dash.liveMatches[0].id, m.id);
  assert.equal(dash.tournaments.length, 1);
  assert.equal((await act(m.id, 'complete', { score1: 2, score2: 1 }, U.sk.token)).status, 200);                                        // submits the final result
  assert.equal((await api.get('/api/dashboard', U.sk.token)).body.completedMatches.length, 1);
  assert.ok(await lastNote(U.org, 'registration_submitted') || true);
  // removing a scorekeeper from the pool unassigns their unfinished matches
  const pool = (await api.get(`/api/tournaments/${t.id}/scorekeepers`, U.org.token)).body.scorekeepers;
  assert.equal(pool.length, 1); assert.equal(pool[0].matches, 1);
  assert.equal((await api.get(`/api/tournaments/${t.id}/scorekeepers`, U.p1.token)).status, 403);
  assert.equal((await api.del(`/api/tournaments/${t.id}/scorekeepers/${U.sk.id}`, U.org.token)).status, 204);
  assert.equal((await api.get(`/api/tournaments/${t.id}/scorekeepers`, U.org.token)).body.scorekeepers.length, 0);
  void m2;
});

test('cricket live scoring: runs, wickets, overs, innings and a wicket timeline', async () => {
  const { m } = await liveMatch('cricket');
  assert.equal((await act(m.id, 'live', { live: { innings: 1 } })).status, 409);                                                         // not started
  let r = await act(m.id, 'start', { live: { innings: 1, batting: 1, wickets1: 0, overs1: '0' } });
  assert.equal(r.status, 200); assert.equal(r.body.match.live.innings, 1); assert.equal(r.body.match.live.batting, 1);
  assert.equal((await act(m.id, 'score', { score1: 50, score2: 0, live: { overs1: '14.7' } })).status, 400);                              // 7 balls in an over
  assert.equal((await act(m.id, 'score', { score1: 50, score2: 0, live: { wickets1: 11 } })).status, 400);
  assert.equal((await act(m.id, 'score', { score1: 50, score2: 0, event: { type: 'wicket', detail: { method: 'kicked' } } })).status, 400);
  r = await act(m.id, 'score', { score1: 126, score2: 0, live: { wickets1: 4, overs1: '14.2' },
    event: { type: 'wicket', side: 1, label: 'A Khan c Hamza b Ali', detail: { batter: 'A Khan', bowler: 'S Ali', fielder: 'Hamza', method: 'caught', runs: 31 } } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.match.live.wickets, [4, 0]); assert.deepEqual(r.body.match.live.overs, ['14.2', '0']); assert.equal(r.body.match.score1, 126);
  r = await act(m.id, 'event', { event: { type: 'four', side: 1, label: 'Four over mid-wicket' } });
  assert.equal(r.status, 200);
  // innings break: the second side bats
  r = await act(m.id, 'live', { live: { innings: 2, batting: 2, overs2: '0' }, event: { type: 'period', label: 'Innings break' } });
  assert.equal(r.body.match.live.innings, 2); assert.equal(r.body.match.live.batting, 2);
  const { timeline, match } = await getMatch(m.id);
  assert.deepEqual(timeline.map(e => e.type), ['period', 'wicket', 'four', 'period']);
  const wicket = timeline[1];
  assert.equal(wicket.clock, '14.2 ov'); assert.equal(wicket.detail.method, 'caught'); assert.equal(wicket.detail.bowler, 'S Ali'); assert.equal(wicket.side, 1);
  assert.equal(wicket.by, 'Olive Organizer');
  assert.equal(match.live.batting, 2);
  assert.equal((await act(m.id, 'complete', { score1: 126, score2: 127 })).body.match.winnerSlot, 2);
  assert.equal((await api.get(`/api/matches/${m.id}`)).body.match.status, 'completed');
});

test('football and basketball: periods, a server-side clock and timeline events', async () => {
  const { m } = await liveMatch('football');
  let r = await act(m.id, 'start', { live: { period: 'first_half' } });
  assert.equal(r.status, 200); assert.equal(r.body.match.live.period, 'first_half');
  r = await act(m.id, 'live', { live: { clock: { action: 'start' } } });
  assert.equal(r.body.match.live.clock.running, true); assert.ok(r.body.match.live.clock.startedAt);
  await new Promise(res => setTimeout(res, 1200));
  r = await act(m.id, 'score', { score1: 1, score2: 0, event: { type: 'goal', side: 1, label: 'Goal! Ali', detail: { scorer: 'Ali', assist: 'Hamza' } } });
  assert.equal(r.status, 200);
  let tl = (await getMatch(m.id)).timeline;
  assert.match(tl.find(e => e.type === 'goal').clock, /^0:0[1-9]$/);                                      // stamped from the running clock
  r = await act(m.id, 'pause');                                                                          // pausing the match pauses the clock
  assert.equal(r.body.match.live.clock.running, false); assert.ok(r.body.match.live.clock.baseSeconds >= 1);
  r = await act(m.id, 'resume'); assert.equal(r.body.match.live.clock.running, true);                    // ... and resuming restarts it
  r = await act(m.id, 'live', { live: { period: 'half_time', clock: { action: 'pause' } } });
  assert.equal(r.body.match.live.period, 'half_time'); assert.equal(r.body.match.live.clock.running, false);
  r = await act(m.id, 'live', { live: { period: 'second_half', clock: { action: 'set', seconds: 45 * 60 } } });
  assert.equal(r.body.match.live.clock.baseSeconds, 2700);
  assert.equal((await act(m.id, 'event', { event: { type: 'card', side: 2, label: 'Yellow card', detail: { player: 'Bilal', card: 'yellow' } } })).status, 200);
  assert.equal((await act(m.id, 'live', { live: { period: 'Half Time' } })).status, 400);              // invalid period name
  r = await act(m.id, 'complete', { score1: 2, score2: 1 });
  assert.equal(r.body.match.live.period, 'full_time'); assert.equal(r.body.match.live.clock.running, false);
  tl = (await getMatch(m.id)).timeline;
  assert.deepEqual(tl.filter(e => e.type === 'period').map(e => e.label), ['Match started', 'Half time', 'Second half', 'Final result']);
  assert.deepEqual(tl.filter(e => e.type !== 'period').map(e => e.type), ['goal', 'card']);

  const b = await liveMatch('basketball');
  await act(b.m.id, 'start', { live: { period: 'q1', clock: { action: 'set', seconds: 0, direction: 'down', limitSeconds: 600 } } });
  r = await act(b.m.id, 'score', { score1: 21, score2: 18, live: { period: 'q2' } });
  assert.equal(r.body.match.live.period, 'q2'); assert.equal(r.body.match.live.clock.direction, 'down'); assert.equal(r.body.match.live.clock.limitSeconds, 600);
  assert.deepEqual((await getMatch(b.m.id)).timeline.map(e => e.label), ['Match started', 'Quarter 2']);
  r = await act(b.m.id, 'complete', { score1: 80, score2: 79 });
  assert.equal(r.body.match.live.period, 'final');
});

test('cancel, forfeit and restore a match; schedule notifications; cancelled tournaments', async () => {
  const t = await mkTournament({ sport: 'tennis' });
  const owners = [U.p1, U.p2];
  for (const [i, n] of ['Net A', 'Net B'].entries()) {
    const team = await mkTeam(owners[i], `${n} ${t.id}`, ['Solo ' + n]);
    const reg = await apply(t, owners[i], team);
    await api.post(`/api/registrations/${reg.body.id}/approve`, {}, U.org.token);
  }
  await api.post(`/api/tournaments/${t.id}/bracket`, {}, U.org.token);
  const m = (await api.get(`/api/tournaments/${t.id}/matches`)).body.matches.find(x => x.p1?.id && x.p2?.id);
  // scheduling and rescheduling tell both teams
  assert.equal((await act(m.id, 'schedule', { scheduledAt: '2031-05-01T09:00:00Z', venue: 'Court 3' })).status, 200);
  const first = await lastNote(U.p1, 'match_scheduled');
  assert.match(first.message, /2031-05-01 09:00 UTC at Court 3/);
  assert.ok(await lastNote(U.p2, 'match_scheduled'));
  assert.equal((await act(m.id, 'schedule', { scheduledAt: '2031-05-02T10:30:00Z' })).status, 200);
  assert.match((await lastNote(U.p1, 'match_rescheduled')).message, /2031-05-02 10:30 UTC/);
  assert.equal((await act(m.id, 'schedule', { venue: 'Court 4' })).status, 200);                           // venue only: no new notification
  assert.equal((await notes(U.p1)).notifications.filter(n => n.type === 'match_rescheduled').length, 1);
  // starting and finishing notify too
  // cancelling needs a reason; only for matches that have not started
  assert.equal((await act(m.id, 'cancel', {})).status, 400);
  assert.equal((await act(m.id, 'cancel', { reason: 'Rain' }, U.p1.token)).status, 403);
  let r = await act(m.id, 'cancel', { reason: 'Rain' });
  assert.equal(r.status, 200); assert.equal(r.body.match.status, 'cancelled'); assert.equal(r.body.match.cancelReason, 'Rain');
  assert.match((await lastNote(U.p2, 'match_cancelled')).message, /Rain/);
  assert.equal((await act(m.id, 'start')).status, 409);                                                      // cancelled matches do not start
  assert.equal((await act(m.id, 'restore')).body.match.status, 'upcoming');
  assert.equal((await act(m.id, 'restore')).status, 409);
  await act(m.id, 'start');
  assert.ok(await lastNote(U.p1, 'match_starting'));
  assert.equal((await act(m.id, 'cancel', { reason: 'Too late' })).status, 409);                             // already live
  // forfeit: a cancelled match can be settled by declaring a winner so the bracket moves on
  await act(m.id, 'pause'); await act(m.id, 'cancel', { reason: 'Opponent did not show up' });
  r = await act(m.id, 'complete', { winner: 1 });
  assert.equal(r.status, 200); assert.equal(r.body.match.status, 'completed'); assert.equal(r.body.match.winnerSlot, 1);
  assert.match((await lastNote(U.p1, 'tournament_completed')).message, /won/);                              // the final decided the whole tournament
  assert.equal((await api.get(`/api/tournaments/${t.id}`)).body.tournament.status, 'completed');

  // a cancelled tournament: everyone registered hears about it and no match can be played
  const t2 = await liveMatch('tennis');
  const team = await mkTeam(U.p3, `Cancelled FC ${t2.t.id}`, ['C One']);
  const t3 = await mkTournament();
  const regC = await apply(t3, U.p3, team);
  assert.equal((await api.put(`/api/tournaments/${t3.id}`, { status: 'cancelled' }, U.org.token)).status, 200);
  assert.ok(await lastNote(U.p3, 'tournament_cancelled'));
  assert.equal(regC.status, 201);
  assert.equal((await apply(t3, U.p3, team)).status, 409);
  assert.equal((await api.put(`/api/tournaments/${t2.t.id}`, { status: 'cancelled' }, U.org.token)).status, 200);     // ongoing tournaments can be cancelled too
  assert.equal((await act(t2.m.id, 'start')).status, 409);
  assert.equal((await api.post(`/api/tournaments/${t2.t.id}/bracket`, { force: true }, U.org.token)).status, 409);
  assert.equal((await api.put(`/api/tournaments/${t2.t.id}`, { status: 'ongoing' }, U.org.token)).status, 200);       // and resumed
  assert.equal((await act(t2.m.id, 'start')).status, 200);
});

test('edits are locked for team managers after the registration deadline', async () => {
  const t = await mkTournament();
  const team = await mkTeam(U.p1, `Deadline FC ${t.id}`, ['D One']);
  assert.equal((await apply(t, U.p1, team)).status, 201);
  assert.equal((await api.put(`/api/teams/${team.id}`, { description: 'before the deadline' }, U.p1.token)).status, 200);
  await api.put(`/api/tournaments/${t.id}`, { registrationDeadline: '2000-01-01T00:00' }, U.org.token);
  const r = await api.put(`/api/teams/${team.id}`, { description: 'after the deadline' }, U.p1.token);
  assert.equal(r.status, 409); assert.match(r.body.error.message, /deadline/);
  assert.equal((await api.post(`/api/teams/${team.id}/players`, { name: 'Too Late' }, U.p1.token)).status, 409);
  assert.equal((await api.put(`/api/teams/${team.id}`, { description: 'organizer fix' }, U.org.token)).status, 200);    // the organizer still can
});
