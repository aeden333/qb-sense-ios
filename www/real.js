// Makes the approved design (branch app-mockup, mockup/index.html) a working app: real accounts, results, packages and
// reminders. The design stays the owner of every screen; tools/build_www.pl puts the two together and hands this file the
// design's own functions ("app"). Everything the phone does goes through device.js.
//
// What is kept where:
//   on the phone     results, own plays, settings, free drills, the age answer (one text, device.save); the log-in in the keychain
//   on the account   results (users/{uid}/results, the same place as the website), the package, the team, the invites
window.qbReal = (function () {
'use strict';
const device = window.qbDevice, SITE = 'https://qbsense.com', $ = (id) => document.getElementById(id);
// The same project and public key as the website (they only name the project).
const KEY = 'AIzaSyDuvuM5uTaAY7tV3nazl7hZdCgC3GdxeC0', AUTH = 'https://identitytoolkit.googleapis.com/v1/accounts:',
  FRESH = `https://securetoken.googleapis.com/v1/token?key=${KEY}`, USERS = 'https://firestore.googleapis.com/v1/projects/qb-sense/databases/(default)/documents/users/';
const PORTAL = 'https://billing.stripe.com/p/login/00wcMYf6m0of0Vidijdwc00'; // the website's page for changing or cancelling
const STRIPE = { 'starter-month': '4gM14gcYe5Iz6fC0vxdwc03', 'starter-year': '5kQ14gaQ68UL6fC6TVdwc04', 'pro-month': 'dRm00ccYe5IzfQc923dwc05', 'pro-year': '28E8wIbUa2wndI44LNdwc06' };
const FOUNDERS = ['cWFX3I95tQWpMtypBirblOtLSBg1', 'NFqR0Qul43bOG2xFbk57ZIBiBrg2']; // full access, as on the website (plan-gate.js)
const LEVEL = { none: 0, starter: 1, pro: 2, team: 3 }, NAME = { starter: 'Rookie', pro: 'Varsity', team: 'Full access' };
// The products in App Store Connect; api/apple.js on the server has the same list.
const ID = { 'starter-month': 'com.qbsense.app.rookie.monthly', 'starter-year': 'com.qbsense.app.rookie.yearly', 'pro-month': 'com.qbsense.app.varsity.monthly', 'pro-year': 'com.qbsense.app.varsity.yearly' };
const PRICE = { 'starter-month': 20, 'starter-year': 200, 'pro-month': 30, 'pro-year': 300 }; // until the App Store has answered
const RESULTS = ['progression', 'blitz', 'redzone', 'twominute', 'game', 'readthrow', 'pocket', 'blitz3d'].map((k) => `qbsense_${k}_results`);
const DAY = 864e5, OFFLINE_DAYS = 30, NO_NET = 'No internet connection. Try again in a moment.', FAILED = 'That did not work. Try again in a moment.';

let app = null, token = null, offer = null, team = null, store = {}, playing = false;
let kept = { v: 1, who: null, players: {}, set: { rem: false, time: '17:30', days: [0, 2, 4], sound: true, buzz: true, lang: '' }, age: null, film: 0 };

// ---------------------------------------------------------------- What the app remembers
const mine = () => (kept.who ? kept.players[kept.who.uid] || (kept.players[kept.who.uid] = { local: {}, plays: [] }) : null);
let last = '', soon = 0;
function keep() {
  clearTimeout(soon); soon = 0;
  if (!app) return;
  const S = app.S, p = mine();
  kept.set = { rem: S.rem, time: S.time, days: S.days, sound: S.sound, buzz: S.buzz, lang: app.LANG[S.lang] };
  if (p && !S.guest) { p.local = window.qbStore.local; p.plays = S.plays; p.own = S.mine; p.mode = S.mode; p.pstyle = S.pstyle; }
  const text = JSON.stringify(kept);
  if (text !== last) { last = text; device.save(text).catch(() => {}); }
}
const later = () => { if (!soon) soon = setTimeout(keep, 250); };
const redraw = () => { const S = app.S; if (S.at === 'welcome' || playing || !$('sheet').hidden || !$('build').hidden || document.querySelector('.qbi-veil')) return; if (S.at === 'drills') app.show('drills', { cut: true }); else app.draw(); };

// ---------------------------------------------------------------- The servers
async function ask(url, { body, form, auth } = {}) {
  const sends = body !== undefined || form !== undefined, headers = {};
  if (sends) headers['Content-Type'] = form ? 'application/x-www-form-urlencoded' : 'application/json';
  if (auth) headers.Authorization = `Bearer ${auth}`;
  let answer;
  try { answer = await device.net({ url, method: sends ? 'POST' : 'GET', headers, body: form ? new URLSearchParams(form).toString() : sends ? JSON.stringify(body) : null }); } catch (error) { return { ok: false, status: 0, data: {} }; }
  let data = {};
  try { data = JSON.parse(answer.text) || {}; } catch (error) { /* not JSON */ }
  return { ok: answer.status >= 200 && answer.status < 300, status: answer.status, data };
}
const auth = (what, body) => ask(`${AUTH}${what}?key=${KEY}`, { body });
// A question to the QB Sense server as the signed-in player.
async function api(path, body) {
  const pass = await pass_();
  return pass ? ask(SITE + path, { body, auth: pass }) : { ok: false, status: 0, data: {} };
}
const wrong = (r) => (r.status ? r.data.error && typeof r.data.error === 'string' ? r.data.error : FAILED : NO_NET);
const CODES = { EMAIL_EXISTS: 'This email already has an account. Log in instead.', INVALID_LOGIN_CREDENTIALS: 'That email and password do not match.', INVALID_PASSWORD: 'That email and password do not match.', EMAIL_NOT_FOUND: 'That email and password do not match.',
  INVALID_EMAIL: 'Check your email address.', WEAK_PASSWORD: 'Use a password with at least 6 characters.', TOO_MANY_ATTEMPTS_TRY_LATER: 'Too many tries. Wait a few minutes.', USER_DISABLED: 'This account is closed. Write to hello@qbsense.com.' };
const why = (r) => (r.status ? CODES[String((r.data.error || {}).message || '').split(/[ :]/)[0]] || FAILED : NO_NET);

// ---------------------------------------------------------------- The log-in
function claims(text) { try { return JSON.parse(decodeURIComponent(escape(atob(text.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))))); } catch (error) { return {}; } }
// The pass for the server. It lasts an hour; "fresh" asks for a new one, which also carries a package bought a moment ago.
let asking = null;
async function pass_(fresh) {
  if (!kept.who) return null;
  if (!fresh && token && token.until > Date.now()) return token.text;
  if (!asking) asking = (async () => {
    const uid = kept.who.uid, r = await ask(FRESH, { form: { grant_type: 'refresh_token', refresh_token: device.key || device.login() } });
    if (!kept.who || kept.who.uid !== uid) return null;
    if (r.ok && r.data.id_token) { signed(r.data.id_token, r.data.refresh_token, r.data.expires_in); return token.text; }
    // Refused, not only out of reach: the password was changed, or the account is gone.
    if (r.status === 400 && /TOKEN_EXPIRED|USER_NOT_FOUND|USER_DISABLED|INVALID_REFRESH_TOKEN/.test(JSON.stringify(r.data))) { leave(); app.toast('Please log in again.'); }
    return null;
  })().finally(() => { asking = null; });
  return asking;
}
function signed(idToken, refresh, seconds) {
  token = { text: idToken, until: Date.now() + (Number(seconds || 3600) - 120) * 1000 };
  if (refresh && refresh !== device.key) { device.key = refresh; device.secret({ set: refresh }).catch(() => {}); }
  const c = claims(idToken), uid = c.user_id || c.sub, founder = FOUNDERS.includes(uid), plan = founder ? 'team' : LEVEL[c.plan] ? c.plan : 'none', before = plan_();
  // Where the package comes from decides where it is changed or cancelled.
  const from = founder ? 'founder' : plan === 'none' ? '' : c.applePlan === plan ? 'apple' : c.team && c.teamPlan === plan && c.ownPlan !== plan ? 'team' : 'site';
  kept.who = { uid, email: c.email || (kept.who || {}).email || '', name: c.name || (kept.who || {}).name || '', plan, from, checked: Date.now() };
  known();
  return before !== plan_();
}
const known = () => { const w = kept.who; window.qbAccount = w ? { uid: 'me', email: w.email, plan: plan_(), team: w.from === 'team', admin: w.from === 'founder' } : { uid: null, email: '', plan: 'none' }; };
// Without internet the package stays open for a month; after that the app has to ask once.
const plan_ = () => (kept.who && Date.now() - kept.who.checked < OFFLINE_DAYS * DAY ? kept.who.plan : 'none');
const level = () => LEVEL[plan_()];

// Puts the signed-in player's own things in place.
function enter() {
  const p = mine(), S = app.S, w = kept.who, tried = S.guest && S.tried > 4;
  window.qbStore = { local: p.local, session: {} };
  Object.assign(p.local, { qbsense_user: w.email, qbsense_lang: app.LANG[S.lang] });
  // The free series a guest has finished was the first free drill, as on the website.
  if (tried && !Number(p.local[app.FREE])) p.local[app.FREE] = '1';
  Object.assign(S, { guest: false, tried: 0, name: w.name || w.email.split('@')[0], plays: p.plays || [], mine: Boolean(p.own), mode: p.mode || '11v11', pstyle: p.pstyle || '11v11' });
  known();
  count();
}
// Logged out. What belongs to the player stays on the phone, for their next log-in; "gone" deletes it.
function leave(gone) {
  keep();
  if (gone && kept.who) delete kept.players[kept.who.uid];
  kept.who = null; token = null; team = null; device.key = '';
  device.secret({ set: '' }).catch(() => {});
  app.shop.player('', null); app.shop.fresh();
  app.S = { ...app.start, ...settings(), at: app.S.at };
  window.qbStore = { local: { qbsense_user: 'guest', qbsense_lang: app.LANG[app.S.lang] }, session: {} };
  known(); keep();
  app.show('welcome', { cut: true });
}
const settings = () => { const s = kept.set, names = Object.keys(app.LANG); return { rem: s.rem, time: s.time, days: s.days, sound: s.sound, buzz: s.buzz, lang: names.find((n) => app.LANG[n] === (s.lang || device.info.lang)) || 'English' }; };

// Everything that has to be asked after a log-in, and again when the app comes back to the front.
async function refresh() {
  if (!kept.who) return;
  const before = plan_();
  if (!(await pass_(true))) return;
  // A coach who added this email: the server puts the player on the team now.
  const t = await api('/api/team', { action: 'status' });
  if (t.ok) {
    team = t.data.member || null;
    if (t.data.joined) { await pass_(true); app.sheet(`<h2>You are on a team</h2><p>Your coach added you to <b translate="no">${app.esc(t.data.joined)}</b>. You have the team’s package now.</p><p class="soft" style="margin-top:8px">Your coach can see your results. You can leave the team in your Profile.</p><div class="stack"><button class="go" data-a="shut">OK</button></div>`); }
  }
  if (!level()) await claim();
  if (plan_() !== before || team) redraw();
  results();
  api('/api/referral', { action: 'status' }).then((r) => { if (r.ok && r.data.code) { app.shop.player(`${SITE}/landing.html?ref=${r.data.code}`, r.data); redraw(); } });
}

// ---------------------------------------------------------------- Results: the same place and the same form as the website (results-sync.js)
const list = (key) => { try { const l = JSON.parse(window.qbStore.local[key] || '[]'); return Array.isArray(l) ? l : []; } catch (error) { return []; } };
const idOf = (key, r) => `${key}_${r.date}`.replace(/\//g, '-');
let on = { uid: null, ids: null }, line = Promise.resolve();
const results = () => (line = line.then(sync).catch((error) => console.warn('Results wait on the phone:', error.message)));
async function sync() {
  const who = kept.who, pass = who && await pass_();
  if (!pass) return;
  const place = `${USERS}${who.uid}/results`, remote = [];
  if (on.uid !== who.uid) {
    let next = '';
    do {
      const r = await ask(`${place}?pageSize=300${next ? `&pageToken=${encodeURIComponent(next)}` : ''}`, { auth: pass });
      if (!r.ok) throw new Error(`reading ${r.status}`);
      for (const d of r.data.documents || []) remote.push([decodeURIComponent(d.name.split('/').pop()), d.fields || {}]);
      next = r.data.nextPageToken || '';
    } while (next);
    if (kept.who !== who && (!kept.who || kept.who.uid !== who.uid)) return;
    on = { uid: who.uid, ids: new Set(remote.map(([id]) => id)) };
  }
  let added = false;
  for (const key of RESULTS) {
    const here = list(key), have = new Set(here.map((r) => idOf(key, r)));
    let changed = false;
    for (const [id, f] of remote) {
      if ((f.key || {}).stringValue !== key || have.has(id)) continue;
      try { here.push({ ...JSON.parse(f.data.stringValue), email: who.email }); changed = true; } catch (error) { /* a damaged one: the others still count */ }
    }
    if (changed) { here.sort((a, b) => new Date(a.date) - new Date(b.date)); window.qbStore.local[key] = JSON.stringify(here); added = true; }
    for (const r of here) {
      const id = idOf(key, r);
      if (!r.date || r.email !== who.email || on.ids.has(id)) continue;
      const w = await ask(`${place}?documentId=${encodeURIComponent(id)}`, { auth: pass, body: { fields: { key: { stringValue: key }, data: { stringValue: JSON.stringify(r) } } } });
      if (w.ok || w.status === 409 || w.status === 403) on.ids.add(id); else throw new Error(`saving ${w.status}`);
    }
  }
  if (added) { count(); keep(); redraw(); }
}

// Home, Progress and the badges count what the results say.
const day = (d) => { const t = new Date(d); return new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime(); };
const points = (r) => Math.round(Number.isFinite(r.score) ? r.score : Number(r.accuracy) || 0);
const START = Date.UTC(2026, 11, 21, 8), WEEK = Math.max(1, Math.floor((Date.now() - START) / (7 * DAY)) + 1); // weekly-challenge.js
let days = 0;
function count() {
  const S = app.S;
  if (S.guest) { days = S.reps.some(Boolean) ? 1 : 0; return; }
  const all = Object.keys(app.D).flatMap((k) => app.resultsOf(k).map((r) => [k, r])).filter(([, r]) => r && r.date).sort((a, b) => new Date(a[1].date) - new Date(b[1].date));
  const now = day(Date.now()), monday = new Date(now); monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  S.reps = [0, 0, 0, 0, 0, 0, 0]; S.best = {}; S.last = null; S.done = []; S.week = 0;
  const played = new Set();
  for (const [k, r] of all) {
    const at = day(r.date), n = points(r);
    played.add(at);
    if (at >= monday.getTime()) S.reps[(new Date(at).getDay() + 6) % 7] += Number(r.total) || 1;
    if (r.challenge) { if (r.challenge === WEEK && !S.week) S.week = n; continue; }
    S.last = [k, n]; S.best[k] = Math.max(S.best[k] || 0, n);
    if (at === now && !S.done.includes(k)) S.done.push(k);
  }
  // Days in a row, up to today or yesterday.
  const back = (t) => { const d = new Date(t); d.setDate(d.getDate() - 1); return d.getTime(); };
  let t = played.has(now) ? now : back(now);
  for (days = 0; played.has(t); t = back(t)) days++;
}

// ---------------------------------------------------------------- Forms
const text = (id, name, type, more = '') => `<label><span>${name}</span><input type="${type}" id="${id}" ${more}></label>`;
const err = '<p class="err" id="err" role="alert"></p>';
const say = (words) => { const e = $('err'); if (e) e.textContent = words || ''; };
const legalLine = '<p class="soft fine"><small>By going on you accept the <a href="app-terms.html">Terms of Use</a> and the <a href="app-privacy.html">Privacy Policy</a>.</small></p>';
let busy = false;
// One press at a time; the button waits with it.
async function once(run) {
  if (busy) return;
  busy = true; say('');
  const b = $('sheet').querySelector('.go');
  if (b) b.disabled = true;
  try { await run(); } catch (error) { console.error(error); say(FAILED); } finally { busy = false; if (b && b.isConnected) b.disabled = false; }
}
const YOUNG = '<h2>QB Sense starts at 13</h2><p>You can make an account when you are 13. Until then, train with your coach or your family.</p><p class="soft" style="margin-top:8px">Is this wrong? A parent can write to hello@qbsense.com.</p><div class="stack"><button class="go" data-a="shut">OK</button></div>';
const young = () => kept.age && kept.age.is === 'young' && (kept.age.apple || Date.now() - kept.age.at < DAY);
// The age range from Apple, where a law asks for it (the iPhone knows where: QBSense/Age.swift). Asked again after a month.
async function age() {
  if (kept.age && kept.age.apple && Date.now() - kept.age.at < 30 * DAY) return;
  const r = await device.age().catch(() => null);
  if (!r || r.state !== 'shared') return;
  const is = r.upper != null && r.upper <= 13 ? 'young' : r.lower >= 18 ? 'adult' : r.lower >= 13 ? 'teen' : null;
  if (is) { kept.age = { is, apple: true, at: Date.now() }; keep(); }
}

const acts = {
  signup() {
    if (young()) return app.sheet(YOUNG);
    const a = kept.age && kept.age.apple ? kept.age.is : '';
    app.sheet(`<h2>Create your account</h2><p class="soft">Free. No card needed.</p><form id="form" data-form="signup">${text('fn', 'First name', 'text', 'autocomplete="given-name" required maxlength="20"')}${text('em', 'Email', 'email', 'autocomplete="email" inputmode="email" required')}${text('pw', 'Password', 'password', 'autocomplete="new-password" required minlength="6"')}
<label ${a ? 'hidden' : ''}><span>How old are you?</span><select id="ag" ${a ? '' : 'required'}><option value="">Choose</option><option value="young">Under 13</option><option value="teen">13 to 17</option><option value="adult">18 or older</option></select></label>
<label class="agree" id="parent" ${a === 'teen' ? '' : 'hidden'}><input type="checkbox" id="pa" ${a === 'teen' ? 'required' : ''}><span>My parent or guardian agrees that I use QB Sense.</span></label>${err}<div class="stack"><button class="go">Create account</button><button type="button" class="plain" data-a="login">I have an account</button></div>${legalLine}</form>`);
  },
  login() {
    app.sheet(`<h2>Log in</h2><form id="form" data-form="login">${text('em', 'Email', 'email', 'autocomplete="username" inputmode="email" required')}${text('pw', 'Password', 'password', 'autocomplete="current-password" required')}${err}<div class="stack"><button class="go">Log in</button><button type="button" class="plain" data-a="forgot">Forgot password?</button><button type="button" class="plain" data-a="google">I joined with Google</button></div></form>`);
  },
  forgot() {
    const em = $('em') ? $('em').value.trim() : '';
    app.sheet(`<h2>New password</h2><p class="soft">We send a link to your email.</p><form id="form" data-form="forgot">${text('em', 'Email', 'email', `autocomplete="email" inputmode="email" required value="${app.esc(em)}"`)}${err}<div class="stack"><button class="go">Send the link</button>${app.close}</div></form>`);
  },
  google() { app.sheet(`<h2>Joined with Google?</h2><p>Set a password on qbsense.com first. Then log in here with your email.</p><div class="stack"><button class="go" data-a="setpw">Open qbsense.com</button><button class="plain" data-a="login">Back to log in</button></div>`); },
  setpw() { device.open(`${SITE}/index.html?set-password`); },
  async out() { app.toast('Saving your results…'); await Promise.race([results(), new Promise((r) => setTimeout(r, 4000))]); leave(); },
  del() {
    const apple = kept.who && kept.who.from === 'apple';
    app.sheet(`<h2>Delete your account?</h2><p>This deletes for good:</p><ul><li>your name and email</li><li>your results, badges and streak</li><li>the plays you saved</li>${kept.who && kept.who.from === 'site' ? '<li>your package, without a refund</li>' : ''}</ul>${apple ? '<p class="note">You pay your package to Apple. Deleting your account does not cancel it. Cancel it first.</p><div class="stack"><button type="button" class="alt" data-a="manage">Open my subscriptions</button></div>' : ''}<p class="soft">It cannot be undone.</p><form id="form" data-form="del">${text('pw', 'Your password', 'password', 'autocomplete="current-password" required')}<label class="agree"><input type="checkbox" id="sure">I understand</label>${err}<div class="stack"><button class="go red" id="delgo" disabled>Delete account</button><button type="button" class="plain" data-a="shut">Keep my account</button></div></form>`);
  },
  share() { app.game('read', { style: '11v11', params: 'challenge=1' }); }, // its page opens the finished score with the picture
  terms() { legal('terms'); }, privacy() { legal('privacy'); },
  help() { device.open('mailto:hello@qbsense.com'); },
  manage() { if (kept.who && kept.who.from === 'site') device.open(`${PORTAL}?prefilled_email=${encodeURIComponent(kept.who.email)}`); else device.manage(); },
  async restore() {
    app.toast('Asking the App Store…');
    const found = await claim(true);
    app.toast(level() ? `${NAME[plan_()]} is open.` : found === null ? FAILED : typeof found === 'string' ? found : 'No package found on this Apple Account.');
    redraw();
  },
  team() { if (team) app.sheet(`<h2 translate="no">${app.esc(team.name)}</h2><p>You have the team’s package. Your coach can see your results.</p>${team.coachEmail ? `<p class="soft" style="margin-top:8px">Coach: <span translate="no">${app.esc(team.coachEmail)}</span></p>` : ''}${err}<div class="stack"><button class="go red" data-a="leaveteam">Leave the team</button><button class="plain" data-a="shut">Stay on the team</button></div>`); },
  leaveteam() { once(async () => { const r = await api('/api/team', { action: 'leave' }); if (!r.ok) return say(wrong(r)); team = null; await pass_(true); app.shut(true); app.show('profile', { cut: true }); app.toast('You left the team.'); }); },
  pdf() {
    if (app.S.guest) return app.sheet(`<h2>Import your playbook</h2><p>Make an account first. It is free.</p><div class="stack"><button class="go" data-a="signup">Create account</button>${app.close}</div>`);
    if (!level()) { app.sheet('<h2>Import your playbook</h2><p class="soft">Playbook imports are part of both packages.</p>'); app.shop.lock($('sheet'), 'starter'); $('sheet').insertAdjacentHTML('beforeend', app.close); return; }
    app.sheet(`<h2>Import your playbook</h2><p class="soft">Choose the PDF your coach gave you, or a photo of a page. The app reads one page and draws the plays for you.</p><form id="form" data-form="pdf"><label><span>PDF or photo</span><input type="file" id="file" accept="application/pdf,image/*" required></label><label><span>Page</span><input type="number" id="pg" min="1" max="999" value="1" inputmode="numeric" required></label><p><small>A picture of the page goes to Google’s AI service to read the plays. Only use pages you may use.</small></p>${err}<div class="stack"><button class="go">Read this page</button>${app.close}</div></form>`);
  },
  invite() {
    if (app.S.guest) return acts.signup();
    if (!app.shop.invites()) { refresh(); return app.toast('Your invite link is on its way. Try again in a moment.'); }
    app.shop.invite();
  },
  pay() { pay(); }, website() { website(); }, parentpays() { kept.adult = Date.now(); pay(); },
};

// "submit" of every form. The design's own form (the name of a drawn play) stays with the design.
const forms = {
  async signup() {
    const is = kept.age && kept.age.apple ? kept.age.is : $('ag').value;
    if (!(kept.age && kept.age.apple)) kept.age = { is, at: Date.now() };
    if (is === 'young') { keep(); return app.sheet(YOUNG); }
    if (is === 'teen' && !$('pa').checked) { $('parent').hidden = false; return say('Ask a parent or guardian first.'); }
    const name = $('fn').value.trim(), r = await auth('signUp', { email: $('em').value.trim(), password: $('pw').value, returnSecureToken: true });
    if (!r.ok) return say(why(r));
    await auth('update', { idToken: r.data.idToken, displayName: name });
    kept.who = { uid: r.data.localId, email: r.data.email, name, plan: 'none', from: '', checked: Date.now() };
    signed(r.data.idToken, r.data.refreshToken, r.data.expiresIn);
    welcome();
  },
  async login() {
    if (young()) return app.sheet(YOUNG);
    const r = await auth('signInWithPassword', { email: $('em').value.trim(), password: $('pw').value, returnSecureToken: true });
    if (!r.ok) return say(why(r));
    kept.who = { uid: r.data.localId, email: r.data.email, name: r.data.displayName || '', plan: 'none', from: '', checked: Date.now() };
    signed(r.data.idToken, r.data.refreshToken, r.data.expiresIn);
    welcome();
  },
  async forgot() {
    const r = await auth('sendOobCode', { requestType: 'PASSWORD_RESET', email: $('em').value.trim() });
    if (!r.ok && (r.data.error || {}).message !== 'EMAIL_NOT_FOUND') return say(why(r));
    app.sheet(`<h2>Check your email</h2><p>If this email has an account, the link is on its way. Look in your spam folder too.</p><div class="stack"><button class="go" data-a="login">Back to log in</button></div>`);
  },
  async del() {
    // The server only deletes right after a log-in.
    const r = await auth('signInWithPassword', { email: kept.who.email, password: $('pw').value, returnSecureToken: true });
    if (!r.ok) return say(why(r));
    const d = await ask(`${SITE}/api/delete-account`, { body: {}, auth: r.data.idToken });
    if (!d.ok) return say(wrong(d));
    leave(true);
    if (d.data.apple) app.sheet(`<h2>Account deleted</h2><p class="note">Your package is still paid to Apple. Cancel it in your subscriptions.</p><div class="stack"><button class="go" data-a="manage">Open my subscriptions</button>${app.close}</div>`);
    else app.toast('Account deleted.');
  },
  async pdf() {
    const file = $('file').files[0], page = Math.max(1, Number($('pg').value) || 1), style = app.S.pstyle;
    let image = '';
    if (/pdf/i.test(file.type || file.name)) {
      const r = await device.page({ data: (await bytes(file)).split(',')[1], page }).catch(() => null);
      if (!r || !r.pages) return say('This PDF cannot be opened.');
      if (page > r.pages) return say(`This PDF has ${r.pages} pages.`);
      image = r.image;
    } else image = await photo(file);
    if (!image) return say('This picture cannot be opened.');
    app.sheet(`<h2>Reading page ${page}</h2><div class="paper one"><img alt="" src="data:image/jpeg;base64,${image}"></div><p class="soft">Finding players and routes.</p>${err}`);
    const r = await api('/api/convert-play', { imageData: image, mimeType: 'image/jpeg', style });
    if ($('sheet').hidden || !$('sheet').querySelector('.paper')) return; // closed in the meantime
    const plays = r.ok ? (r.data.plays || []).map((p, i) => drawn(p, style, i)).filter(Boolean) : [];
    if (!plays.length) return app.sheet(`<h2>No play found</h2><p class="soft">${app.esc(r.ok ? 'Try another page, or draw the play with your finger.' : wrong(r))}</p><div class="stack"><button class="go" data-a="pdf">Try again</button>${app.close}</div>`);
    app.found = plays; app.acts.pdffound();
  },
};
function welcome() { enter(); keep(); app.shut(true); app.show('home'); refresh(); }

const bytes = (file) => new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(String(r.result)); r.onerror = fail; r.readAsDataURL(file); });
async function photo(file) {
  try {
    const img = new Image(); img.src = await bytes(file); await img.decode();
    const k = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85).split(',')[1];
  } catch (error) { return ''; }
}
// A play as the server reads it from a page, in the design's own form: yards from the ball (see "Playbook" in index.html).
const ROUTE = { slant: 'Slant', out: 'Out', sail: 'Corner', comeback: 'Comeback', curl: 'Curl', flat: 'Flat', drag: 'Drag', shallow: 'Drag', cross: 'Cross', in: 'In', dig: 'Dig', post: 'Post', corner: 'Corner', seam: 'Seam', go: 'Go', fade: 'Go', hitch: 'Hitch', stick: 'Hitch', sit: 'Hitch', snag: 'Hitch', whip: 'Out', wheel: 'Wheel', swing: 'Swing', checkdown: 'Checkdown', angle: 'Angle' };
const SPOT = { wide: [22, -1], slot: [14, -1.6], inside: [9, -1.6], tight: [5, -1], backfield: [3.5, -5.5] };
function drawn(p, style, n) {
  const plain = (s, max) => String(s || '').replace(/[<>&"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, max), men = [];
  for (const r of Array.isArray(p.receivers) ? p.receivers.slice(0, style === '5v5' ? 4 : 5) : []) {
    const small = style !== '11v11', name = ROUTE[String(r.route || '').toLowerCase().replace(/-(left|right)$/, '')] || '';
    let x, d;
    if (small) { x = Number(r.x) || 0; d = r.center ? -0.3 : -Math.max(1, Number(r.depth) || 1); } else {
      const spot = SPOT[r.alignment] || SPOT.slot; x = r.side === 'middle' ? 0 : spot[0] * (r.side === 'left' ? -1 : 1); d = spot[1];
      while (men.some((m) => Math.abs(m.x - x) < 2 && Math.abs(m.d - d) < 2)) x += x < 0 ? 3 : -3; // two men on one spot
    }
    const m = { x: app.fitX(x, style), d, back: d < -4, center: style === '5v5' && Boolean(r.center), path: [], name: '' };
    const path = (Array.isArray(r.path) ? r.path : []).filter((q) => Array.isArray(q) && q.every(Number.isFinite)).map(([a, b]) => [app.fitX(m.x + a, style), Math.max(-8, Math.min(40, b))]);
    m.name = name || plain(r.label, 14) || 'Route';
    m.path = path.length ? path : name ? app.routeOf(name, m, style) : [];
    if (m.path.length) men.push({ ...m, read: Number(r.read) || 9 });
  }
  if (men.length < 2) return null;
  const order = men.map((m, i) => i).sort((a, b) => men[a].read - men[b].read || a - b);
  men.forEach((m) => { delete m.read; });
  return { id: `f${n}`, name: plain(p.name || p.concept, 30) || `Play ${n + 1}`, style, men, order };
}

// Terms and Privacy, in the app itself.
async function legal(which) {
  let page = '';
  try { page = await (await fetch(`legal/${which}.html`)).text(); } catch (error) { /* shown below */ }
  app.sheet(`<button id="x" data-a="shut" aria-label="Close"><svg viewBox="0 0 20 20"><path d="M3 3l14 14M17 3L3 17"/></svg></button><div class="legal" translate="no" lang="en">${page || `<p>${NO_NET}</p>`}</div>`, true);
}

// ---------------------------------------------------------------- Packages
const money = (key) => (store[ID[key]] ? store[ID[key]].price.replace(/\.00$/, '') : `$${PRICE[key]}`);
const trial = () => { const free = Object.values(ID).map((id) => (store[id] || {}).trial || 0); return Math.max(0, ...free); };
async function shelf() {
  const got = await device.products(Object.values(ID)).catch(() => []);
  store = Object.fromEntries((got || []).map((p) => [p.id, p]));

  if (got && got.length) redraw();
}
// Purchases of this Apple Account that the QB Sense account does not know yet. Answers true, false, a reason, or null (no answer).
async function claim(restore) {
  if (!kept.who) return false;
  let found, reason = false;
  try { found = await device.purchases({ restore: Boolean(restore) }); } catch (error) { return null; }
  for (const p of (found || []).slice(0, 5)) {
    const r = await api('/api/apple', { action: 'purchase', transactionId: String(p.id) });
    if (r.ok) { device.finish(p.id); await pass_(true); if (level()) return true; } else reason = r.status ? wrong(r) : null;
  }
  return reason;
}
let picked = { plan: '', time: 'month' }, message = '';
const tell = (words) => { message = words; const e = $('checkoutStatus'); if (e) e.textContent = words; };
function pay() {
  const key = `${picked.plan}-${picked.time}`;
  if (!ID[key]) return tell('Pick a package first.');
  if (kept.age && kept.age.is !== 'adult' && !kept.adult) return app.sheet(`<h2>Only an adult can buy</h2><p>Is your parent or guardian here with you?</p><div class="stack"><button class="go" data-a="parentpays">Yes, I am the parent</button><button class="alt" data-a="sendparent">Send my parent a link</button>${app.close}</div>`);
  kept.adult = 0; app.shut(true);
  once(async () => {
    tell('Opening the App Store…');
    const t = await api('/api/apple', { action: 'token' });
    if (!t.ok) return tell(wrong(t));
    const r = await device.buy({ id: ID[key], token: t.data.token }).catch(() => null);
    if (!r) return tell('The App Store did not answer. Nothing was charged.');
    if (r.result === 'cancelled') return tell('Nothing was charged.');
    if (r.result === 'pending') return tell('Your parent has to approve this. The package opens by itself after that.');
    await opened(r.id);
  });
}
// A purchase has gone through: the server asks Apple and opens the package.
async function opened(id) {
  tell('Opening your package…');
  const r = await api('/api/apple', { action: 'purchase', transactionId: String(id) });
  if (!r.ok) return tell(wrong(r)); // not finished: the app asks again when it opens
  device.finish(id); await pass_(true); message = '';
  app.show('home', { cut: true });
  app.sheet(`<h2>${NAME[plan_()] || 'Your package'} is open</h2><p>Every drill in your package is yours now. Go train.</p><div class="stack"><button class="go" data-t="drills">Start a drill</button>${app.close}</div>`);
}
// The website's payment page, in Safari. Apple allows this link in the US App Store only.
const onSite = () => device.info.store === 'USA';
function website() {
  const key = `${picked.plan}-${picked.time}`, w = kept.who;
  if (!STRIPE[key]) return tell('Pick a package first.');
  const url = new URL(`https://buy.stripe.com/${STRIPE[key]}`);
  url.searchParams.set('client_reference_id', w.uid);
  if (w.email) url.searchParams.set('prefilled_email', w.email);
  if (offer && picked.time === 'month') url.searchParams.set('prefilled_promo_code', offer.code);
  if (window.qbLang && window.qbLang.stripe) url.searchParams.set('locale', window.qbLang.stripe);
  kept.asked = Date.now(); keep();
  device.open(url.href);
}
function words() {
  const card = $('checkoutCard');
  if (!card || !card.querySelector('#checkoutTotal')) return;
  const key = `${picked.plan}-${picked.time}`, free = (store[ID[key]] || {}).trial || 0, per = picked.time === 'year' ? 'year' : 'month', total = card.querySelector('#checkoutTotal');
  card.querySelectorAll('input').forEach((i) => { i.checked = i.value === (i.name === 'ckPlan' ? picked.plan : picked.time); });
  card.querySelectorAll('[data-price]').forEach((e) => { e.textContent = picked.plan ? `${money(`${picked.plan}-${e.dataset.price}`)}/${e.dataset.price}` : e.dataset.price === 'month' ? 'Cancel anytime' : '2 months free'; });
  const row = (when, much) => `<div><span>${when}</span><span><b>${much}</b></span></div>`;
  total.innerHTML = picked.plan ? (free ? row('Today', '$0') + row(`After ${free} free day${free === 1 ? '' : 's'}`, `${money(key)}/${per}`) : row('Today', `${money(key)}/${per}`)) : 'Pick a package to see your price.';
  card.querySelector('#checkoutButton').disabled = !picked.plan;
  const site = card.querySelector('#site');
  if (site) site.querySelector('small').textContent = offer && picked.time === 'month' ? `Opens Safari. ${offer.percent}% off your first month, ${offer.left} of ${offer.limit} spots left.` : 'Opens Safari.';
}
const radio = (group, value, name, note) => `<label><input type="radio" name="${group}" value="${value}"><span><b>${name}</b><small ${note ? '' : `data-price="${value}"`}>${note}</small></span></label>`;
// Under the two package cards: what you have, or the few choices before buying.
function pricing(page) {
  const w = kept.who, l = level(), card = document.createElement('div');
  card.id = 'checkoutCard'; card.className = 'card';
  if (l) {
    const how = { apple: 'You pay it to Apple. Change or cancel it in your Apple subscriptions.', site: 'It was bought on qbsense.com. Change or cancel it there, with the email that was used to pay.', team: 'Your team gives you this package. There is nothing to pay.', founder: 'Nothing to pay with this account.' }[w.from];
    card.innerHTML = `<h2>Your package: ${NAME[plan_()]}</h2><p>${how}</p>${w.from === 'apple' || w.from === 'site' ? '<button type="button" class="btn primary" data-a="manage">Change or cancel</button>' : ''}`;
  } else {
    const days = trial();
    card.innerHTML = `<h2>${days ? 'Start your free trial' : 'Start your package'}</h2><p class="ck-intro">Pick a package, then monthly or yearly.</p><fieldset class="ck-pick" id="checkoutPlan"><legend>Package</legend>${radio('ckPlan', 'starter', 'Rookie', 'All 2D drills')}${radio('ckPlan', 'pro', 'Varsity', '2D and 3D drills')}</fieldset><fieldset class="ck-pick" id="checkoutBilling"><legend>Billing period</legend>${radio('ckTime', 'month', 'Monthly', '')}${radio('ckTime', 'year', 'Yearly', '')}</fieldset><div id="checkoutTotal" class="ck-total" aria-live="polite"></div><p id="checkoutStatus" role="status"></p><button type="button" class="btn primary" id="checkoutButton" data-a="pay">Buy with Apple</button>${onSite() ? '<button type="button" class="btn" id="site" data-a="website">Buy on qbsense.com<small></small></button>' : ''}<p class="ck-fine">Paid with your Apple Account. It renews by itself until you cancel, at least 24 hours before the period ends, in your iPhone’s Settings. Only an adult can buy.</p><p class="ck-fine"><button type="button" class="link" data-a="terms">Terms of Use</button> <button type="button" class="link" data-a="privacy">Privacy Policy</button> <button type="button" class="link" data-a="restore">Restore purchases</button></p>`;
    card.addEventListener('change', (e) => { if (e.target.name === 'ckPlan') picked.plan = e.target.value; if (e.target.name === 'ckTime') picked.time = e.target.value; tell(''); words(); });
  }
  page.append(card);
  page.querySelectorAll('.price-card').forEach((c, i) => {
    const plan = i ? 'pro' : 'starter', days = (store[ID[`${plan}-month`]] || {}).trial || 0, b = c.querySelector('button');
    c.querySelector('.price-amount').innerHTML = `${money(`${plan}-month`)}<span>/mo</span>`;
    c.querySelector('.price-total').innerHTML = `${!l && days ? `<b>${days} day${days === 1 ? '' : 's'} free</b>, then ` : ''}<b>${money(`${plan}-month`)}/month</b><br><b>${money(`${plan}-year`)}/year</b> on the yearly plan (2 months free)`;
    const own = l && plan_() === plan;
    b.textContent = own ? 'Your package' : l ? 'See your package' : `Choose ${NAME[plan]}`; b.disabled = Boolean(own);
    b.addEventListener('click', () => window.qbBuy(plan));
  });
  words(); if (message) tell(message);
  setTimeout(() => { const i = $('inviteCard'); if (i) page.append(i); }, 0); // packages first, then the invite
}
window.qbBuy = (plan) => { if (ID[`${plan}-month`]) picked.plan = plan; words(); const c = $('checkoutCard'); if (c) window.qbPackages(false, c); };

// "Show my parent": the phone's own share menu, with the website's page for parents.
async function parent(note) {
  if (!kept.who) return;
  kept.asked = Date.now(); keep();
  const done = await share({ text: 'Can you look at this? It’s the quarterback training I’ve been using. You can get a package for me here:', url: `${SITE}/parents.html#p=${encodeURIComponent(kept.who.uid)}` }).then(() => true, () => false);
  if (note && done) note.textContent = 'Sent! Once they’ve paid, open QB Sense again.';
}
acts.sendparent = () => { app.shut(true); parent(); };

async function share(d) {
  const file = d.files && d.files[0];
  const r = await device.share({ text: d.text || '', url: d.url || '', image: file ? (await bytes(file)).split(',')[1] : '' });
  if (r && r.done === false) { const e = new Error('closed'); e.name = 'AbortError'; throw e; }
}

// ---------------------------------------------------------------- Profile
function profile() {
  const S = app.S, w = kept.who, left = app.shop.left(), row = (a, b, v = '', c = '') => `<button class="set${c}" data-a="${a}"><b>${b}</b><span class="val">${v}</span></button>`;
  const sw = (k, b, s) => `<button class="set" role="switch" aria-checked="${S[k]}" data-s="${k}"><span><b>${b}</b>${s ? `<small>${s}</small>` : ''}</span><span class="sw"></span></button>`;
  const intro = S.guest ? 'Create an account to keep your results.' : level() ? `${NAME[plan_()]}: ${plan_() === 'starter' ? 'all 2D drills.' : 'all drills, 2D and 3D.'}` : left === 3 ? 'Free: 3 drills to try, 3D included.' : left ? `You have ${left} free drill${left === 1 ? '' : 's'} left.` : 'Your free drills are used up.';
  return `${app.bar(app.esc(S.name || 'Guest'), 'profile')}<p class="soft">${intro}</p>${S.guest ? '<button class="go" data-a="signup" style="margin-top:16px">Create account</button><button class="plain" data-a="login">Log in</button>'
    : `<h2>Package</h2>${level() ? (w.from === 'apple' || w.from === 'site' ? row('manage', NAME[plan_()], 'Change or cancel') : row('packs', NAME[plan_()])) : row('packs', 'See packages', 'Rookie or Varsity') + row('restore', 'Restore purchases')}${team ? row('team', 'Team', `<i translate="no">${app.esc(team.name)}</i>`) : ''}${row('invite', 'Invite a friend', '25% off a month')}`}
<h2>Training reminders</h2>${sw('rem', 'Remind me to train')}${row('when', 'When', `${S.days.length} days, ${S.time}`).replace('class="set"', `class="set"${S.rem ? '' : ' hidden'}`)}
<h2>Settings</h2>${row('lang', 'Language', `<i translate="no">${S.lang}</i>`)}${sw('sound', 'Sound')}${sw('buzz', 'Vibration', 'On throws, catches and hits.')}
<h2>Help</h2>${row('help', 'Write to us', '<i translate="no">hello@qbsense.com</i>')}${row('terms', 'Terms of Use')}${row('privacy', 'Privacy Policy')}
${S.guest ? '' : `<h2>Account</h2>${row('out', 'Log out', `<i translate="no">${app.esc(w ? w.email : '')}</i>`)}${row('del', 'Delete account', '', ' red')}`}<p class="soft" style="margin-top:22px"><small>QB Sense ${app.esc(device.info.version)}</small></p>`;
}

// ---------------------------------------------------------------- Reminders: the iPhone shows them by itself, also without internet
let set = '';
async function remind() {
  const S = app.S, now = JSON.stringify([S.rem, S.days, S.time, S.lang]);
  if (now === set) return;
  set = now;
  const r = await device.remind({ on: S.rem, days: S.days, time: S.time, title: 'QB Sense', text: { es: 'Es hora de entrenar.', fr: 'C’est l’heure de t’entraîner.', de: 'Zeit fürs Training.' }[app.LANG[S.lang]] || 'Time to train.' }).catch(() => ({ ok: false }));
  if (S.rem && !(r && r.ok)) { S.rem = false; set = ''; if (S.at === 'profile') app.draw(); app.toast('Turn on notifications for QB Sense in your iPhone’s Settings.'); keep(); }
}

// ---------------------------------------------------------------- Start
async function start(design) {
  app = design;
  try { const old = JSON.parse(device.saved() || 'null'); if (old && old.v === 1) kept = { ...kept, ...old, set: { ...kept.set, ...old.set } }; } catch (error) { /* first start */ }
  device.key = device.login();
  if (!device.key) kept.who = null; // the keychain was emptied: log in again
  Object.assign(app.start, { rem: false }); Object.assign(app.S, settings());
  Object.assign(app.acts, acts); app.V.profile = profile;
  app.shop.money = (plan) => money(`${plan}-month`);
  window.qbStore = { local: { qbsense_user: 'guest', qbsense_lang: app.LANG[app.S.lang] }, session: {} };
  app.speak(app.S.lang);
  if (kept.who) enter(); else known();
  set = JSON.stringify([app.S.rem, app.S.days, app.S.time, app.S.lang]);
  document.addEventListener('submit', (e) => { const f = forms[e.target.dataset.form]; e.preventDefault(); if (f) once(f); });
  document.addEventListener('change', (e) => { if (e.target.id !== 'ag') return; const teen = e.target.value === 'teen'; $('parent').hidden = !teen; $('pa').required = teen; });
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (a && !e.defaultPrevented) { const to = a.getAttribute('href'), l = /^app-(terms|privacy)\.html/.exec(to); if (to[0] !== '#') { e.preventDefault(); if (l) legal(l[1]); else if (/^(https|mailto):/.test(to)) device.open(to); } }
    setTimeout(() => { later(); remind(); }, 0);
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') keep(); });
  addEventListener('pagehide', keep);
  setInterval(() => { if (playing) keep(); }, 5000);
  addEventListener('qbappactive', () => { if (!playing && kept.who && (Date.now() - kept.who.checked > 6e5 || (!level() && Date.now() - (kept.asked || 0) < 14 * DAY))) refresh(); });
  // A purchase the parent approved later, or a renewal: Apple tells the app, the app tells the page.
  addEventListener('qbpurchase', () => { if (kept.who && !busy) claim().then((r) => { if (r === true) redraw(); }); });
  app.size();
  age(); // its answer may come later
  // The whole film at the very first start; the short one at most once a day; otherwise straight in.
  const seen = kept.film; kept.film = Date.now();
  if (!seen) app.open(false);
  else if (kept.who && Date.now() - seen > 0.8 * DAY) app.open(true);
  else { kept.film = seen; app.show(kept.who ? 'home' : 'welcome', { cut: true }); }
  keep(); shelf(); refresh();
  ask(`${SITE}/api/offer`).then((r) => { offer = r.ok && r.data.offer && r.data.offer.left > 0 ? r.data.offer : null; words(); });
}

return {
  start, pricing, parent, share, level, plan: plan_, trial,
  streak: () => days,
  // Which drills are closed. need: the package a page belongs to; opened: started in the last 12 hours (index.html).
  locked: (page, need, opened) => !app.S.guest && level() < 2 && LEVEL[need(page)] > level() && (level() > 0 || (app.shop.left() < 1 && !opened(page))),
  upgrade() { app.sheet(`<h2>This drill is part of Varsity</h2><p>You have Rookie: all 2D drills. Varsity adds every 3D drill.</p><div class="stack"><button class="go" data-a="packs">See Varsity</button>${app.close}</div>`); },
  turn(way) { playing = way === 'side'; if (playing) window.qbStore.local.qbsense_throw_sound = app.S.sound || app.S.buzz ? 'on' : 'off'; const can = Boolean(device.info.turns); if (can && way !== turned) { turned = way; device.turn(way).catch(() => {}); } return can; },
  played() { count(); keep(); if (kept.who) results(); },
  keep: later,
  sense: () => ({ sound: app.S.sound, buzz: app.S.buzz }),
  buzz(pattern) { device.buzz(pattern).catch(() => {}); },
};
})();
var turned = 'up';
