// Fills Bracketline with demo data through its own API (so validation and notification events behave normally).
//   node seed-demo.js            add / refresh the demo data
//   node seed-demo.js --remove   delete the demo tournaments again
// Uses http://localhost:3000 unless BASE_URL is set. Demo login: demo_organizer / demo1234
const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const USER = 'demo_organizer', PASS = 'demo1234';

async function call(method, path, body, token) {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  return { status: r.status, json: text ? JSON.parse(text) : null };
}

// local wall-clock time "YYYY-MM-DDTHH:mm", `days` from today
function at(days, hh, mm = 0) {
  const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hh, mm, 0, 0);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
const R = (a, b, sa, sb, state) => ({ a, b, sa, sb, state });
const S = (a, b, when, venue) => ({ a, b, at: when, venue });

// Same circle-method fixtures as the app: returns [{id, a, b, round}]
function leagueFixtures(n) {
  const arr = [...Array(n).keys()];
  if (n % 2) arr.push(-1);
  const rounds = arr.length - 1, half = arr.length / 2, out = [];
  for (let r = 0; r < rounds; r++) {
    let idx = 0;
    for (let i = 0; i < half; i++) {
      let x = arr[i], y = arr[arr.length - 1 - i];
      if (x === -1 || y === -1) continue;
      if (i === 0 && r % 2 === 1) [x, y] = [y, x];
      out.push({ id: `R${r + 1}-${idx++}`, a: x, b: y, round: r + 1 });
    }
    arr.splice(1, 0, arr.pop());
  }
  return out;
}

function demoTournaments() {
  // 1) Single elimination, football: quarterfinals + semifinal 1 done, semifinal 2 live
  const football = {
    id: 'tdemofootball', name: 'Spring Football Cup', game: 'Football', format: 'single',
    players: ['Night Owls', 'Ironclad', 'Redline', 'Volt Five', 'Kestrel', 'Harbor FC', 'Slingshot', 'Moonrise'],
    results: {
      'W1-0': R(0, 7, 3, 1, 'final'), 'W1-1': R(3, 4, 1, 2, 'final'),
      'W1-2': R(1, 6, 2, 0, 'final'), 'W1-3': R(2, 5, 0, 1, 'final'),
      'W2-0': R(0, 4, 3, 2, 'final'), 'W2-1': R(1, 5, 1, 0, 'live'),
    },
  };

  // 2) Double elimination, chess: winners round 1 done, winners final live, losers round 1 done
  const chess = {
    id: 'tdemochess', name: 'Chess Masters Double Elim', game: 'Chess', format: 'double',
    players: ['Aiman', 'Bilal', 'Chaudhry', 'Danish'],
    results: {
      'W1-0': R(0, 3, 1, 0, 'final'), 'W1-1': R(1, 2, 0, 1, 'final'),
      'W2-0': R(0, 2, 1, 0, 'live'), 'L1-0': R(3, 1, 0, 2, 'final'),
    },
  };

  // 3) Single elimination, table tennis: finished -> champion banner
  const tt = {
    id: 'tdemotabletennis', name: 'Table Tennis Open', game: 'Table tennis', format: 'single',
    players: ['Hamza', 'Zain', 'Usman', 'Faisal'],
    results: { 'W1-0': R(0, 3, 3, 1, 'final'), 'W1-1': R(1, 2, 2, 3, 'final'), 'W2-0': R(0, 2, 3, 2, 'final') },
  };

  // 4) Round robin league, cricket (T20): realistic runs / wickets / overs; matches 1-9 done (one tie), match 10 live
  const lg = ['Lahore Lions', 'Karachi Kings', 'Peshawar Zalmi', 'Quetta Gladiators', 'Multan Sultans', 'Islamabad United'];
  const cricket = { id: 'tdemocricket', name: 'Campus Cricket League', game: 'Cricket', format: 'league', overs: 20, players: lg, results: {}, schedule: {} };
  const fx = leagueFixtures(lg.length);
  const rng = seed => { let s = seed; return () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; };
  const ov = (lo, span, r) => `${lo + Math.floor(r() * span)}.${Math.floor(r() * 6)}`;
  fx.forEach((m, k) => {
    const r = rng(k * 97 + 13);
    if (k < 9) {
      // first innings: team a bats first
      const sa = Math.round(130 + r() * 80), wa = 4 + Math.floor(r() * 7);
      const oa = wa === 10 ? ov(15, 5, r) : '20';
      let sb, wb, ob;
      if (k === 4) { sb = sa; wb = 6 + Math.floor(r() * 4); ob = '20'; }          // a tie
      else if (r() > 0.5) { sb = sa + 1 + Math.floor(r() * 8); wb = 1 + Math.floor(r() * 7); ob = ov(15, 5, r); } // chased it down
      else { sb = Math.max(60, sa - 6 - Math.floor(r() * 45)); wb = 5 + Math.floor(r() * 6); ob = wb === 10 ? ov(14, 6, r) : '20'; }
      cricket.results[m.id] = { a: m.a, b: m.b, sa, sb, wa, wb, oa, ob, state: 'final' };
    } else if (k === 9) {
      cricket.results[m.id] = { a: m.a, b: m.b, sa: 98, sb: 0, wa: 3, wb: 0, oa: '12.4', ob: '', state: 'live' };
      delete cricket.results[m.id].ob;
    } else if (k < 14) {
      cricket.schedule[m.id] = S(m.a, m.b, at(1 + Math.floor((k - 10) / 2), 14 + ((k - 10) % 2) * 4), 'Gaddafi Stadium');
    }
  });

  // 5) Single elimination, esports, 6 players (2 byes): not started, first matches scheduled
  const valorant = {
    id: 'tdemovalorant', name: 'Valorant Night Series', game: 'Valorant', format: 'single',
    players: ['Phoenix', 'Sage', 'Jett', 'Reyna', 'Omen', 'Sova'],
    results: {},
    schedule: { 'W1-1': S(3, 4, at(1, 20, 30), 'Online · Lobby A'), 'W1-3': S(2, 5, at(2, 18, 0), 'Online · Lobby B') },
  };
  return [football, chess, tt, cricket, valorant];
}

(async () => {
  let reg = await call('POST', '/api/register', { username: USER, password: PASS });
  if (reg.status === 409) reg = await call('POST', '/api/login', { username: USER, password: PASS });
  if (reg.status !== 200) { console.error('Could not log in as the demo user:', reg.status, reg.json); process.exit(1); }
  const token = reg.json.token;
  const list = demoTournaments();

  if (process.argv.includes('--remove')) {
    for (const t of list) { const r = await call('DELETE', `/api/tournaments/${t.id}`, null, token); console.log(`removed ${t.name} (${r.status})`); }
    return;
  }
  for (const t of list) {
    const r = await call('PUT', `/api/tournaments/${t.id}`, t, token);
    console.log(`${r.status === 200 ? 'OK ' : 'ERR'} ${t.name}  [${t.format}, ${t.players.length} players, ${Object.keys(t.results).length} results, ${Object.keys(t.schedule || {}).length} scheduled]` +
      (r.status === 200 ? '' : '  ' + JSON.stringify(r.json)));
  }
  console.log(`\nDemo login: ${USER} / ${PASS}`);
})();
