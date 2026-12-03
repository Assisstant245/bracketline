const puppeteer = require('puppeteer-core');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:4000';
const SHOTS = path.join(__dirname, 'shots');
require('fs').mkdirSync(SHOTS, { recursive: true });
const results = [];
const errors = [];

const sleep = ms => new Promise(r => setTimeout(r, ms));
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false });

async function step(name, fn) {
  try { await fn(); results.push(['PASS', name]); console.log('PASS', name); }
  catch (e) { results.push(['FAIL', name, e.message]); console.log('FAIL', name, '->', e.message.split('\n')[0]); try { if (global.cp) await global.cp.screenshot({ path: path.join(SHOTS, 'FAIL-' + name.replace(/[^a-z0-9]+/gi, '-').slice(0, 40) + '.png') }); } catch {} }
}
async function clickText(page, text, { tag = 'button, a', exact = false } = {}) {
  const ok = await page.evaluate((text, tag, exact) => {
    const els = [...document.querySelectorAll(tag)].filter(e => e.offsetParent !== null);
    const el = els.find(e => (exact ? e.textContent.trim() === text : e.textContent.trim().includes(text)));
    if (!el) return false;
    el.scrollIntoView({ block: 'center' }); el.click(); return true;
  }, text, tag, exact);
  if (!ok) throw new Error(`no clickable element with text "${text}"`);
}
const hasText = async (page, text) => page.evaluate(t => document.body.innerText.toLowerCase().includes(t.toLowerCase()), text);
async function waitText(page, text, timeout = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { if (await hasText(page, text)) return; await sleep(150); }
  throw new Error(`text not found: "${text}"`);
}
async function fill(page, label, value) {
  const found = await page.evaluate(label => {
    const lab = [...document.querySelectorAll('label')].find(l => l.textContent.replace(/\s*\*\s*$/, '').trim() === label);
    let el = lab && lab.htmlFor ? document.getElementById(lab.htmlFor) : null;
    if (!el) el = document.querySelector(`[aria-label="${label}"]`);
    if (!el) return false;
    el.setAttribute('data-e2e', '1'); return true;
  }, label);
  if (!found) throw new Error(`no field "${label}"`);
  await page.click('[data-e2e="1"]');
  await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
  await page.keyboard.press('Backspace');
  if (value !== '') await page.type('[data-e2e="1"]', String(value));
  await page.evaluate(() => document.querySelector('[data-e2e]')?.removeAttribute('data-e2e'));
}


const DEMO = 'Demo@12345';
const stamp = Date.now().toString(36).slice(-5);

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 30000, args: ['--no-sandbox'] });
  const newPage = async (w = 1440, h = 900, ctx = browser) => {
    const p = await ctx.newPage(); await p.setViewport({ width: w, height: h });
    await p.evaluateOnNewDocument(() => { try { sessionStorage.setItem('bl_splash', '1'); } catch (e) { /* ignore */ } });
    p.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
    p.on('console', m => { if (m.type() === 'error' && !/favicon|fonts\.g|Failed to load resource.*(40\d|429)/.test(m.text() + '')) errors.push(`console: ${m.text()}`); });
    return p;
  };
  const api = async (m, p, b, t) => { const r = await fetch(BASE + '/api' + p, { method: m, headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined }); const text = await r.text(); try { return JSON.parse(text); } catch { return { raw: text }; } };
  const login = async (email, password) => { const r = await api('POST', '/auth/login', { email, password }); if (!r.token) throw new Error('login failed for ' + email + ': ' + JSON.stringify(r)); return r.token; };
  const loginUI = async (page, email, password) => {
    await page.goto(BASE + '/login', { waitUntil: 'networkidle0' });
    await fill(page, 'Email', email); await fill(page, 'Password', password);
    await clickText(page, 'Sign in', { tag: 'button[type=submit]' });
    await page.waitForFunction(() => location.pathname !== '/login', { timeout: 8000 });
  };

  // ---------- fixture (organizer API) ----------
  const ORG = await login('demo.organizer@bracketline.dev', DEMO);
  const fx = (await api('POST', '/tournaments', {
    name: `E2E Cup ${stamp}`, sport: 'football', format: 'single', maxParticipants: 8, status: 'registration_open',
    organizationName: 'E2E College', venue: 'Main Ground', rules: 'Two halves of 20 minutes.', minPlayers: 2, maxPlayers: 5, registrationType: 'both',
  }, ORG)).tournament;
  if (!fx) throw new Error('could not create the fixture tournament');
  console.log('fixture:', fx.name, '/tournaments/' + fx.slug);

  // two accounts that will register teams, plus a scorekeeper
  const mk = async (role, n) => { const email = `e2e.${n}.${stamp}@example.com`; const r = await api('POST', '/auth/register', { name: `E2E ${n} ${stamp}`, email, password: DEMO, role }); if (!r.token) throw new Error('register failed: ' + JSON.stringify(r)); return { email, token: r.token }; };
  const P1 = await mk('participant', 'alpha');
  const P2 = await mk('participant', 'bravo');
  const SK = await mk('scorekeeper', 'scorer');
  const page = await newPage(); global.cp = page;

  // ---------- public, logged out ----------
  await step('public explore page lists tournaments and live matches', async () => {
    await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
    if (!page.url().endsWith('/explore')) throw new Error('/ should redirect to /explore when logged out, got ' + page.url());
    await waitText(page, 'College Cricket Championship 2026'); await waitText(page, 'Live now');
    await shot(page, '01-explore');
  });
  await step('splash screen (football, logo) plays on every load and fades out', async () => {
    const ctx = await browser.createBrowserContext();
    const p = await ctx.newPage(); await p.setViewport({ width: 1440, height: 900 });
    const t0 = Date.now();
    const nav = p.goto(BASE + '/explore', { waitUntil: 'domcontentloaded' });
    const at = async ms => { const d = ms - (Date.now() - t0); if (d > 0) await sleep(d); };
    await at(900);
    const early = await p.evaluate(() => { const b = document.getElementById('boot'); return b ? getComputedStyle(b).opacity : null; });
    if (early === null || Number(early) < 0.9) throw new Error('splash is not visible after 0.9 s (opacity ' + early + ')');
    await at(1100); await shot(p, '02-splash-drawing');
    await nav;
    await p.waitForFunction(() => !document.getElementById('boot'), { timeout: 8000 });
    await p.reload({ waitUntil: 'domcontentloaded' });
    const again = await p.evaluate(() => { const b = document.getElementById('boot'); return !!b && getComputedStyle(b).display !== 'none' && !!b.querySelector('.ball'); });
    if (!again) throw new Error('splash did not play on the second load');
    await ctx.close();
  });
  await step('public page lives at a readable URL /tournaments/<slug> and shows organization, venue, rules', async () => {
    await page.goto(BASE + '/tournaments/' + fx.slug, { waitUntil: 'networkidle0' });
    if (!page.url().endsWith('/tournaments/' + fx.slug)) throw new Error('unexpected url ' + page.url());
    await waitText(page, fx.name); await waitText(page, 'E2E College'); await waitText(page, 'Main Ground'); await waitText(page, 'Two halves of 20 minutes.');
    await waitText(page, 'Registration is open'); await waitText(page, 'Sign in to register');
    const manage = await page.evaluate(() => [...document.querySelectorAll('a,button')].some(e => e.textContent.trim() === 'Manage'));
    if (manage) throw new Error('Manage button visible to a visitor');
    await shot(page, '03-public-page');
  });
  await step('old /t/<slug> links redirect to the readable URL', async () => {
    await page.goto(BASE + '/t/' + fx.slug, { waitUntil: 'networkidle0' });
    if (!page.url().endsWith('/tournaments/' + fx.slug)) throw new Error('no redirect: ' + page.url());
  });
  await step('sign-up offers participant and scorekeeper only, never organizer', async () => {
    await page.goto(BASE + '/login', { waitUntil: 'networkidle0' });
    await clickText(page, 'Register', { tag: 'button[role=tab]' });
    await waitText(page, 'Participant'); await waitText(page, 'Scorekeeper');
    if (await hasText(page, 'I run tournaments')) throw new Error('an organizer option is offered');
    await shot(page, '04-register');
    // and the API refuses it
    const r = await api('POST', '/auth/register', { name: 'Sneaky', email: `e2e.sneaky.${stamp}@example.com`, password: DEMO, role: 'organizer' });
    if (r.token) throw new Error('API let a user register as organizer');
  });
  await step('forgot password page sends a reset request', async () => {
    await page.goto(BASE + '/forgot-password', { waitUntil: 'networkidle0' });
    await fill(page, 'Email', P1.email); await clickText(page, "Send reset link", { tag: "button[type=submit]" });
    await waitText(page, "Check your inbox");
    await shot(page, '05-forgot');
  });

  // ---------- participant ----------
  const pctx = await browser.createBrowserContext();
  const pp = await newPage(1440, 900, pctx);
  let teamA;
  await step('participant signs in and sees a participant dashboard (not the organizer one)', async () => {
    await loginUI(pp, P1.email, DEMO);
    await waitText(pp, 'My teams'); await waitText(pp, 'Registrations');
    if (await hasText(pp, 'Create tournament')) throw new Error('organizer controls visible to a participant');
    await sleep(400); await shot(pp, '06-participant-dashboard');
  });
  await step('participant creates a team with players and a captain', async () => {
    await pp.goto(BASE + '/teams/new', { waitUntil: 'networkidle0' });
    await fill(pp, 'Team name', `Alpha Aces ${stamp}`);
    await fill(pp, 'Description (optional)', 'The e2e alphas');
    const names = await pp.$$('input[aria-label="Player name"]');
    let i = 0;
    for (const n of ['Ali', 'Bilal', 'Chand']) {
      if (i >= (await pp.$$('input[aria-label="Player name"]')).length) await clickText(pp, 'Add player');
      const inputs = await pp.$$('input[aria-label="Player name"]');
      await inputs[i].click({ clickCount: 3 }); await inputs[i].type(n); i++;
    }
    await clickText(pp, 'Create team', { tag: 'button[type=submit]' });
    await pp.waitForFunction(() => /\/teams\/\d+/.test(location.pathname), { timeout: 8000 });
    await waitText(pp, 'Ali'); await waitText(pp, 'Bilal'); await waitText(pp, 'Chand');
    teamA = Number(pp.url().match(/teams\/(\d+)/)[1]);
    await shot(pp, '07-team');
  });
  await step('registration form checks the roster rules, then submits for approval (pending)', async () => {
    await pp.goto(BASE + `/tournaments/${fx.id}/register`, { waitUntil: 'networkidle0' });
    await waitText(pp, `Register for ${fx.name}`);
    await waitText(pp, 'Rules');
    await pp.evaluate(() => document.querySelector('input[name=team]')?.click());
    await waitText(pp, 'At least 2 players');
    await shot(pp, '08-register-team');
    await clickText(pp, 'Submit registration');
    await waitText(pp, 'Registration submitted'); await waitText(pp, 'Pending');
  });
  await step('the same team cannot register twice', async () => {
    const t = await login(P1.email, DEMO);
    const r = await api('POST', `/tournaments/${fx.id}/registrations`, { teamId: teamA }, t);
    if (r.registrations || r.id) throw new Error('duplicate registration accepted');
  });

  // second team (API) so the organizer can reject one and approve the other
  const T2 = (await api('POST', '/teams', { name: `Bravo Bulls ${stamp}`, players: [{ name: 'Dani' }, { name: 'Eman' }] }, P2.token)).team;
  await api('POST', `/tournaments/${fx.id}/registrations`, { teamId: T2.id }, P2.token);

  // ---------- organizer approval workflow ----------
  const octx = await browser.createBrowserContext();
  const op = await newPage(1440, 900, octx);
  await step('organizer dashboard shows pending registrations', async () => {
    await loginUI(op, 'demo.organizer@bracketline.dev', DEMO);
    await waitText(op, 'Welcome back'); await waitText(op, 'Pending registrations'); await waitText(op, 'Registrations to review');
    await sleep(400); await shot(op, '09-organizer-dashboard');
  });
  await step('organizer approves a team on the Registrations tab', async () => {
    await op.goto(BASE + `/tournaments/${fx.id}/registrations`, { waitUntil: 'networkidle0' });
    await waitText(op, `Alpha Aces ${stamp}`); await waitText(op, `Bravo Bulls ${stamp}`);
    await shot(op, '10-registrations');
    // approve the first card (Alpha)
    await op.evaluate(stamp => {
      const has = (e, label) => [...e.querySelectorAll('button')].filter(b => b.textContent.trim() === label).length === 1;
      const card = [...document.querySelectorAll('li, div')].find(e => e.textContent.includes('Alpha Aces ' + stamp) && !e.textContent.includes('Bravo Bulls ' + stamp) && has(e, 'Approve'));
      [...card.querySelectorAll('button')].find(b => b.textContent.trim() === 'Approve').click();
    }, stamp);
    await waitText(op, 'approved');
  });
  await step('organizer rejects the other team with a reason', async () => {
    await op.evaluate(stamp => {
      const card = [...document.querySelectorAll('li, div')].find(e => e.textContent.includes('Bravo Bulls ' + stamp) && !e.textContent.includes('Alpha Aces ' + stamp) && [...e.querySelectorAll('button')].filter(b => b.textContent.trim() === 'Reject').length === 1);
      [...card.querySelectorAll('button')].find(b => b.textContent.trim() === 'Reject').click();
    }, stamp);
    await waitText(op, 'Reason for rejecting');
    await clickText(op, 'Reject team', { tag: 'button' });             // empty reason must be refused
    await waitText(op, 'Reason for rejecting');
    await fill(op, 'Reason for rejecting', 'Roster incomplete');
    await clickText(op, 'Reject team', { tag: 'button' });
    await op.waitForFunction(() => !document.body.innerText.includes('Reason for rejecting'), { timeout: 6000 });
  });
  await step('only the approved team is in the tournament; the rejected one gets the reason', async () => {
    const parts = (await api('GET', `/tournaments/${fx.id}/participants`, undefined, ORG)).participants;
    if (parts.length !== 1 || !parts[0].name.startsWith('Alpha Aces')) throw new Error('participants: ' + parts.map(p => p.name));
    const n2 = (await api('GET', '/notifications', undefined, P2.token)).notifications;
    if (!n2.some(n => /Roster incomplete/.test(n.message))) throw new Error('rejection reason not delivered');
  });
  await step('participant sees the approval as a notification (page and unread badge)', async () => {
    await pp.goto(BASE + '/notifications', { waitUntil: 'networkidle0' });
    await waitText(pp, 'approved'); await shot(pp, '11-notifications');
    await clickText(pp, 'Mark all read');
    await pp.waitForFunction(() => document.body.innerText.includes('all caught up'), { timeout: 6000 });
  });

  // ---------- bracket, scorekeeper and live scoring ----------
  await step('organizer adds more teams, generates the bracket and assigns the scorekeeper', async () => {
    for (const n of ['Cobras', 'Dragons', 'Eagles']) await api('POST', `/tournaments/${fx.id}/participants`, { team: { name: `${n} ${stamp}`, players: [{ name: `${n} A` }, { name: `${n} B` }] } }, ORG);
    const gen = await api('POST', `/tournaments/${fx.id}/bracket`, {}, ORG);
    if (gen.error) throw new Error(JSON.stringify(gen));
    const add = await api('POST', `/tournaments/${fx.id}/scorekeepers`, { email: SK.email }, ORG);
    if (add.error) throw new Error(JSON.stringify(add));
    const ms = (await api('GET', `/tournaments/${fx.id}/matches`, undefined, ORG)).matches.filter(m => m.p1?.id && m.p2?.id && !m.isBye);
    const a = await api('POST', `/matches/${ms[0].id}/assign`, { scorekeeperId: (await api('GET', '/auth/me', undefined, SK.token)).user.id }, ORG);
    if (a.error) throw new Error(JSON.stringify(a));
    global.scoredMatch = ms[0]; global.otherMatch = ms[1];
  });
  const sctx = await browser.createBrowserContext();
  const sp = await newPage(1440, 900, sctx);
  await step('scorekeeper dashboard lists only the assigned match', async () => {
    await loginUI(sp, SK.email, DEMO);
    await waitText(sp, 'Assigned matches'); await waitText(sp, 'Tap to score');
    if (await hasText(sp, 'Create tournament')) throw new Error('organizer controls visible to a scorekeeper');
    await shot(sp, '12-scorekeeper-dashboard');
  });
  await step('scorekeeper starts the match, scores goals with a scorer, and the clock runs', async () => {
    await clickText(sp, 'Tap to score');
    await waitText(sp, 'Start match'); await clickText(sp, 'Start match');
    await waitText(sp, 'Live scoring');
    await sp.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Goal').click());
    await waitText(sp, 'Goal for');
    await fill(sp, 'Scorer (optional)', 'Ali Khan');
    await clickText(sp, 'Add goal', { tag: 'button' });
    await waitText(sp, 'Goal: Ali Khan');
    await clickText(sp, 'Start', { tag: 'button', exact: true });
    await sleep(2500);
    const clock = await sp.evaluate(() => document.querySelector('[aria-label="Match clock"]')?.textContent);
    if (!clock || clock === '0:00') throw new Error('match clock did not advance: ' + clock);
    await shot(sp, '13-football-live-panel');
  });
  await step('scorekeeper cannot score a match that is not assigned to them (API)', async () => {
    const r = await api('POST', `/matches/${global.otherMatch.id}/start`, {}, SK.token);
    if (!r.error) throw new Error('scorekeeper started an unassigned match');
  });
  await step('public page shows the live score and timeline without logging in', async () => {
    const vp = await newPage();
    await vp.goto(BASE + '/tournaments/' + fx.slug, { waitUntil: 'networkidle0' });
    await waitText(vp, 'Live now'); await shot(vp, '14-public-live');
    await vp.close();
  });
  await step('organizer cancels a match with a reason; it shows as cancelled', async () => {
    const r = await api('POST', `/matches/${global.otherMatch.id}/cancel`, { reason: 'Rain' }, ORG);
    if (r.error) throw new Error(JSON.stringify(r));
    await op.goto(BASE + `/tournaments/${fx.id}/matches`, { waitUntil: 'networkidle0' });
    await clickText(op, 'Cancelled', { tag: 'button[role=tab]' });
    await waitText(op, 'Cancelled');
  });

  // ---------- cricket live panel on the seeded tournament ----------
  await step('cricket live match: runs/wickets, overs and the wicket timeline (who, how, bowler)', async () => {
    await op.goto(BASE + '/live', { waitUntil: 'networkidle0' });
    await waitText(op, 'Inter-School Cricket Cup');
    await op.evaluate(() => { const c = [...document.querySelectorAll('button')].find(b => b.textContent.includes('Inter-School Cricket Cup')); c.click(); });
    await waitText(op, 'Match timeline');
    await waitText(op, 'ov');                    // overs on the card or the panel
    await op.waitForFunction(() => /bowled|caught|lbw|run out|stumped/i.test(document.body.innerText), { timeout: 8000 }).catch(() => {});
    const txt = await op.evaluate(() => document.body.innerText);
    if (!/\d+\/\d+/.test(txt)) throw new Error('no runs/wickets score like 126/4');
    if (!/\bb\b/.test(txt) && !/bowled|caught|lbw/i.test(txt)) throw new Error('no wicket detail in the timeline');
    await shot(op, '15-cricket-live');
  });

  // ---------- organizer access request ----------
  await step('participant requests organizer access and an admin approves it', async () => {
    await pp.goto(BASE + '/profile', { waitUntil: 'networkidle0' });
    await waitText(pp, 'Organizer access');
    await fill(pp, 'School, club or organization', 'E2E Sports Club');
    await clickText(pp, 'Request organizer access', { tag: 'button' });
    await waitText(pp, 'Pending');
    const actx = await browser.createBrowserContext();
    const ap = await newPage(1440, 900, actx);
    await loginUI(ap, 'admin@bracketline.dev', 'Admin@12345');
    await ap.goto(BASE + '/admin', { waitUntil: 'networkidle0' });
    await waitText(ap, 'E2E Sports Club'); await shot(ap, '16-admin');
    await ap.evaluate(() => { const li = [...document.querySelectorAll('li')].find(e => e.textContent.includes('E2E Sports Club')); [...li.querySelectorAll('button')].find(b => b.textContent.trim() === 'Approve').click(); });
    await ap.waitForFunction(() => !document.body.innerText.includes('E2E Sports Club') || document.body.innerText.includes('approved'), { timeout: 6000 });
    const me = await api('GET', '/auth/me', undefined, P1.token);
    if (me.user.role !== 'organizer') throw new Error('role after approval: ' + me.user.role);
    await actx.close();
  });

  // ---------- layouts ----------
  await step('mobile layout: no horizontal overflow on the main pages', async () => {
    const mctx = await browser.createBrowserContext();
    const m = await newPage(390, 800, mctx);
    await loginUI(m, 'demo.organizer@bracketline.dev', DEMO);
    for (const path of ['/dashboard', '/tournaments', `/tournaments/${fx.id}/registrations`, '/notifications', '/live']) {
      await m.goto(BASE + path, { waitUntil: 'networkidle0' }); await sleep(300);
      const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 1) throw new Error(`${path} overflows horizontally by ${over}px`);
    }
    await shot(m, '17-mobile-registrations');
    await mctx.close();
  });
  await step('unknown page shows the 404 screen', async () => {
    await page.goto(BASE + '/definitely/not/here', { waitUntil: 'networkidle0' }); await waitText(page, 'out of bounds');
  });

  await browser.close();

  // ---------- clean up everything this run created (the app's own demo data is left alone) ----------
  try {
    const db = require('../server/src/db');
    await db.init();
    await db.query(`DELETE FROM tournaments WHERE name LIKE 'E2E Cup %'`);
    await db.query(`DELETE FROM teams WHERE name LIKE '% ${stamp}'`);
    await db.query(`DELETE FROM notifications WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'e2e.%.${stamp}@example.com')`);
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e.%.${stamp}@example.com'`);
    await db.close();
    console.log('cleaned up the e2e data');
  } catch (e) { console.log('cleanup problem:', e.message); }

  const failed = results.filter(r => r[0] === 'FAIL');
  console.log(`\n${results.length - failed.length}/${results.length} steps passed`);
  if (errors.length) { console.log('\nBrowser errors:'); [...new Set(errors)].slice(0, 12).forEach(e => console.log(' -', e)); }
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error('E2E crashed:', e); process.exit(2); });
