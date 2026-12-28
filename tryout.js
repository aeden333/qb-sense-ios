// The try-out version: a pretend iPhone and pretend servers for the app's pages. Nothing leaves the phone it is opened on:
// accounts, purchases and results are made up and kept in this browser only.
(function () {
  const L = window.localStorage, get = (k, d) => { try { return JSON.parse(L.getItem(k)) || d; } catch (e) { return d; } }, set = (k, v) => L.setItem(k, JSON.stringify(v));
  const q = new URLSearchParams(location.search);
  if (q.has('new')) { L.clear(); }
  if (q.has('opt')) set('t_opt', { ...get('t_opt', {}), ...JSON.parse(q.get('opt')) });
  const SAMPLE = [{ name: "Ace Dagger", concept: "Dagger", receivers: [{ side: "left", alignment: "wide", route: "dig", label: "X" }, { side: "left", alignment: "slot", route: "seam", label: "H" }, { side: "right", alignment: "slot", route: "custom", path: [[0, 8], [4, 14]], label: "Y" }, { side: "right", alignment: "wide", route: "go", label: "Z" }, { side: "middle", alignment: "backfield", route: "swing-right", label: "RB" }] }];
  const opt = get('t_opt', {}), db = () => get('t_db', { users: {}, uses: {} }), put = (d) => set('t_db', d);
  window.T = { calls: [], opt, db, put };
  const log = (...a) => { T.calls.push(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); };
  const b64 = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const jwt = (u) => `h.${b64({ user_id: u.uid, sub: u.uid, email: u.email, name: u.name, ...(u.claims || {}) })}.s`;
  const from = (h) => { try { return db().users[JSON.parse(decodeURIComponent(escape(atob(h.Authorization.split(' ')[1].split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))))).user_id]; } catch (e) { return null; } };
  const ok = (data) => ({ status: 200, text: JSON.stringify(data) }), no = (status, error) => ({ status, text: JSON.stringify({ error }) });
  const PLAN = (id) => (id.includes('varsity') ? 'pro' : 'starter');
  function server({ url, method, headers, body }) {
    const u = new URL(url), d = db(), users = Object.values(d.users), who = from(headers || {});
    let b = {}; try { b = JSON.parse(body); } catch (e) { b = Object.fromEntries(new URLSearchParams(body || '')); }
    const bad = (m) => ({ status: 400, text: JSON.stringify({ error: { code: 400, message: m } }) });
    if (u.host === 'identitytoolkit.googleapis.com') {
      const what = u.pathname.split(':').pop(), mail = String(b.email || '').toLowerCase(), found = users.find((x) => x.email === mail);
      if (what === 'signUp') { if (found) return bad('EMAIL_EXISTS'); const x = { uid: 'uid' + (users.length + 1) + 'aaaaaaaaaaaaaaaaaaaaaaaa', email: mail, pw: b.password, name: '', results: {}, claims: {} }; if ((opt.coach || '') === mail) x.invited = 'Desert Hawks'; d.users[x.uid] = x; put(d); return ok({ idToken: jwt(x), localId: x.uid, email: mail, refreshToken: 'r:' + x.uid, expiresIn: '3600' }); }
      if (what === 'signInWithPassword') return !found || found.pw !== b.password ? bad('INVALID_LOGIN_CREDENTIALS') : ok({ idToken: jwt(found), localId: found.uid, email: mail, displayName: found.name, refreshToken: 'r:' + found.uid, expiresIn: '3600' });
      if (what === 'update') { const x = d.users[JSON.parse(atob(b.idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).user_id]; x.name = b.displayName; put(d); return ok({ displayName: x.name }); }
      if (what === 'sendOobCode') return found ? ok({ email: mail }) : bad('EMAIL_NOT_FOUND');
    }
    if (u.host === 'securetoken.googleapis.com') { const x = d.users[String(b.refresh_token).slice(2)]; return x ? ok({ id_token: jwt(x), refresh_token: b.refresh_token, expires_in: '3600' }) : bad('USER_NOT_FOUND'); }
    if (u.host === 'firestore.googleapis.com') {
      if (!who || !u.pathname.includes(`/users/${who.uid}/results`)) return no(403, 'no');
      const x = d.users[who.uid];
      if (method === 'GET') { const all = Object.entries(x.results), at = Number(u.searchParams.get('pageToken') || 0), n = opt.pages || 300; return ok({ documents: all.slice(at, at + n).map(([id, f]) => ({ name: `${u.pathname.slice(4)}/${encodeURIComponent(id)}`, fields: f })), ...(all.length > at + n ? { nextPageToken: String(at + n) } : {}) }); }
      const id = u.searchParams.get('documentId'); if (x.results[id]) return no(409, 'there'); x.results[id] = b.fields; put(d); return ok({});
    }
    if (u.host !== 'qbsense.com') return no(500, 'OUTSIDE ' + u.host);
    if (u.pathname === '/api/offer') return ok({ offer: opt.offer === false ? null : { code: 'FIRST10', percent: 50, limit: 10, left: 4 } });
    if (!who) return no(401, 'Sign in first.');
    const me = d.users[who.uid];
    if (u.pathname === '/api/team') {
      if (b.action === 'leave') { me.team = null; const c = me.claims; delete c.team; delete c.teamPlan; c.plan = c.ownPlan || c.applePlan || undefined; put(d); return ok({ ok: true }); }
      let joined = null; if (me.invited) { joined = me.invited; me.team = { id: 't1', name: me.invited, coachEmail: 'coach@example.com' }; me.invited = null; Object.assign(me.claims, { team: 't1', teamPlan: 'pro', plan: 'pro' }); put(d); }
      return ok({ member: me.team || null, joined });
    }
    if (u.pathname === '/api/referral') return ok({ code: 'ABC234', joined: 0, bought: 0, waiting: 0, credited: 0, creditCents: 0, rewardCents: null, yearly: false });
    if (u.pathname === '/api/apple') { if (b.action === 'token') return ok({ token: '11111111-2222-3333-4444-555555555555' }); const buy = get('t_buys', []).find((x) => String(x.id) === b.transactionId); if (opt.appleDown) return no(503, 'Purchases in the app are not switched on yet.'); if (!buy) return no(404, 'Apple does not know this purchase.'); if (d.uses[buy.id] && d.uses[buy.id] !== who.uid) return no(409, 'This package already belongs to another QB Sense account.'); d.uses[buy.id] = who.uid; me.claims.applePlan = PLAN(buy.product); me.claims.plan = me.claims.applePlan; put(d); return ok({ plan: me.claims.plan }); }
    if (u.pathname === '/api/delete-account') { const apple = Boolean(me.claims.applePlan); delete d.users[who.uid]; put(d); return ok({ ok: true, apple }); }
    if (u.pathname === '/api/convert-play') return me.claims.plan ? ok({ plays: opt.plays || SAMPLE }) : no(403, 'Playbook imports are part of the packages.');
    return no(404, 'none ' + u.pathname);
  }
  const phone = {
    net(p) { if (opt.offline) return Promise.reject(new Error('offline')); const a = server(p); log('net', p.method, p.url.replace(/key=[^&]+/, 'key').replace(/https:\/\/[^/]+/, ''), a.status); return a; },
    save(t) { L.setItem('t_saved', t); }, secret(s) { L.setItem('t_secret', s.set || ''); },
    products(ids) { return opt.noStore ? [] : ids.map((id) => ({ id, price: { 'com.qbsense.app.rookie.monthly': '$20.00', 'com.qbsense.app.rookie.yearly': '$200.00', 'com.qbsense.app.varsity.monthly': '$30.00', 'com.qbsense.app.varsity.yearly': '$300.00' }[id], value: 1, trial: opt.trial === undefined ? 1 : opt.trial })); },
    buy({ id }) { const one = this.products([id])[0]; if (!confirm(`Try-out, no money moves.\n\nPretend to buy ${id.includes("varsity") ? "Varsity" : "Rookie"} with Apple for ${one.price} a ${id.includes("yearly") ? "year" : "month"}?`)) return { result: "cancelled" }; if (opt.buy && opt.buy !== 'bought') return { result: opt.buy }; const l = get('t_buys', []), x = { id: String(2000000000 + l.length), product: id }; l.push(x); set('t_buys', l); return { result: 'bought', id: x.id }; },
    purchases(p) { log('purchases', p); return get('t_buys', []).map((x) => ({ id: x.id })); }, finish(id) { log('finish', id); }, manage() { tell("In the real app, your Apple subscriptions open here."); },
    age() { return opt.age || { state: 'none' }; }, remind(r) { if (r.on) tell("Try-out: no real reminder will come."); return { ok: opt.remind !== false }; },
    page({ page }) { log('page', page); const c = document.createElement('canvas'); c.width = 600; c.height = 760; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 760); x.fillStyle = '#111'; x.font = '30px Arial'; x.fillText('Coach page ' + page, 40, 60); return { pages: 3, image: page > 3 ? '' : c.toDataURL('image/jpeg', 0.8).split(',')[1] }; },
    share() { tell("In the real app, the iPhone's share menu opens here."); return { done: true }; }, open(u) { tell(`In the real app, this opens ${String(u).startsWith("mailto:") ? "your mail" : "Safari, on " + new URL(u).hostname}.`); }, turn(w) { log('turn', w); return Boolean(opt.turns); }, buzz(p) { log('buzz', p); }
  };
  window.qbPhone = { saved: L.getItem('t_saved') || '', secret: L.getItem('t_secret') || '', info: { version: '1.0 (1)', lang: opt.lang || 'en', store: opt.store || 'USA', turns: Boolean(opt.turns) } };
  window.qbTry = { postMessage: ({ name, data }) => new Promise((yes, fail) => setTimeout(() => { try { Promise.resolve(phone[name](data)).then((v) => yes(v === undefined ? null : v), fail); } catch (e) { fail(e); } }, name === 'net' ? 60 : 5)) };
  // What the try-out says about itself: a card at the first opening, a line when the real app would do something with the phone.
  let line = 0;
  function tell(text) {
    let e = document.getElementById('qbTell');
    if (!e) { e = document.createElement('div'); e.id = 'qbTell'; e.setAttribute('role', 'status'); e.translate = false; e.style.cssText = 'position:fixed;z-index:9999;left:16px;right:16px;bottom:calc(96px + env(safe-area-inset-bottom,0px));max-width:380px;margin:0 auto;padding:13px 16px;border-radius:12px;background:#F4F1EA;color:#0A1628;font:600 15px/1.4 -apple-system,Segoe UI,Arial,sans-serif;text-align:center;box-shadow:0 8px 30px rgba(0,0,0,.5)'; document.body.append(e); }
    e.textContent = text; e.hidden = false; clearTimeout(line); line = setTimeout(() => { e.hidden = true; }, 4000);
  }
  addEventListener('DOMContentLoaded', () => {
    if (get('t_told', false)) return;
    const e = document.createElement('div'); e.translate = false; e.setAttribute('role', 'dialog'); e.setAttribute('aria-label', 'Try-out version');
    e.style.cssText = 'position:fixed;inset:0;z-index:10000;display:grid;place-items:center;padding:24px;background:rgba(5,10,20,.82);font:400 16px/1.45 -apple-system,Segoe UI,Arial,sans-serif';
    e.innerHTML = '<div style="max-width:340px;padding:24px;border-radius:18px;background:#16213A;color:#F4F1EA;text-align:center"><b style="display:block;font-size:21px;margin-bottom:8px">Try-out version</b>Nothing here is real. Accounts and purchases are pretend and stay on this phone.<br><br><b>Use a made-up email and password.</b><button style="display:block;width:100%;margin-top:18px;padding:14px;border-radius:12px;background:#F2A33A;color:#0B1628;font:700 17px -apple-system,Segoe UI,Arial,sans-serif;text-align:center">OK</button></div>';
    e.querySelector('button').onclick = () => { set('t_told', true); e.remove(); };
    document.body.append(e);
  });
})();
