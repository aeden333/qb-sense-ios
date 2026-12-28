// Added for the app: what the site's pages find in the address bar and in the browser, given by the app.
// The page is one of the site's drills; its settings come after the #, and its links open screens of the app.
var qbSearch = '?' + location.hash.slice(1), qbPath = '/' + qbPage + '.html';
var qbTop = !/[?&]drive=/.test(qbSearch);
var qbGuest = /[?&]guest=/.test(qbSearch);
window.qbApp = true; // as inside the site's own app: no "add to home screen", the page already fills the screen
// The results, settings and plays the drills share. The app holds them, so they last while it is open. A guest starts afresh.
(function () {
  var kept = null, lang;
  try { for (var w = window; w !== w.parent && !kept; w = w.parent) kept = w.parent.qbStore || null; } catch (error) { /* not reachable: this page only */ }
  lang = kept && kept.local.qbsense_lang || 'en';
  if (qbGuest || !kept) kept = { local: {}, session: {} };
  kept.local.qbsense_lang = lang; // the language of the app, not the one of the browser (lang.js)
  window.qbStore = kept;
  function store(m) {
    return { getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; }, setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; },
      clear: function () { Object.keys(m).forEach(function (k) { delete m[k]; }); }, key: function (i) { return Object.keys(m)[i] || null; }, get length() { return Object.keys(m).length; } };
  }
  [['localStorage', kept.local], ['sessionStorage', kept.session]].forEach(function (pair) {
    try { Object.defineProperty(window, pair[0], { value: store(pair[1]), configurable: true }); } catch (error) { /* the browser's own */ }
  });
})();
// The signed-in player. Which drills are open is the app's business (index.html). The guest mode sets its own (guest.js).
var qbReal = null, qbHome = null;
try { for (qbHome = window; qbHome !== qbHome.parent; qbHome = qbHome.parent); qbReal = qbHome.qbReal || null; } catch (error) { /* not reachable */ }
if (!qbGuest) window.qbAccount = Object.assign({}, qbHome && qbHome.qbAccount || { uid: 'me', email: '', plan: 'none' });
// The phone: vibration and sharing go through the app, and Sound and Vibration are two switches of its Profile.
if (qbReal) {
  Object.defineProperty(navigator, 'vibrate', { configurable: true, value: function (pattern) { if (qbReal.sense().buzz) qbReal.buzz(pattern); return true; } });
  Object.defineProperty(navigator, 'share', { configurable: true, value: function (what) { return qbReal.share(what); } });
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: function () { return true; } });
}
// Rookie has the 2D views only, as on the site (plan-gate.js, limit3dView).
document.addEventListener('DOMContentLoaded', function () {
  var view = document.getElementById('view3d'), option = view && view.querySelector('option[value="3d"]');
  if (!option || qbGuest || window.qbAccount.plan !== 'starter') return;
  option.disabled = true;
  option.textContent = '3D quarterback view (Varsity)';
  if (view.value === '3d') { view.value = '2d'; view.dispatchEvent(new Event('change', { bubbles: true })); }
});
// Without a package a drill opens in the 3D view, as on the site (plan-gate.js, start3dView). 2D stays in the menu, and
// a player who picked it there keeps it while the app is open.
document.addEventListener('DOMContentLoaded', function () {
  var view = document.getElementById('view3d');
  if (!view || !qbTop || qbGuest || (window.qbAccount.plan || 'none') !== 'none') return;
  view.addEventListener('change', function (event) { if (event.isTrusted) sessionStorage.setItem('qbsense_own_view', view.value); });
  if (view.value === '3d' || sessionStorage.getItem('qbsense_own_view') === '2d' || /[?&]mine=/.test(qbSearch)) return;
  view.value = '3d';
  view.dispatchEvent(new Event('change', { bubbles: true }));
});
// A link to another drill opens it; any other page of the site is a screen of the app.
function qbGo(address) {
  var url = String(address).replace(/^\/+/, ''), hash = url.split('#')[1] || '', drill = /^([a-z0-9-]+)\.html(?:\?([^#]*))?/.exec(url);
  if (drill && !/^(index|landing|login|playbook)$/.test(drill[1])) parent.postMessage({ qbGame: 'open', page: drill[1], params: drill[2] || '' }, '*');
  else parent.postMessage({ qbGame: hash === 'signup' ? 'signup' : 'leave', tab: drill && drill[1] === 'playbook' ? 'playbook' : hash }, '*');
}
document.addEventListener('click', function (event) {
  var link = event.target instanceof Element && event.target.closest('a[href]');
  if (!link || event.defaultPrevented || link.hasAttribute('download')) return;
  var to = link.getAttribute('href');
  if (to.charAt(0) === '#' || /^(blob|https?|mailto|sms):/.test(to)) return;
  event.preventDefault();
  qbGo(to);
});
addEventListener('qbrepdone', function () { parent.postMessage({ qbGame: 'rep' }, '*'); });
// A drill is started with the first tap or key in it, or with the first snap of its 3D view: then it is one of the free drills.
// The same rule as on the site (plan-gate.js, countOnFirstPlay). Looking at a drill costs nothing.
(function () {
  if (!qbTop || qbGuest) return;
  var told = false;
  function tell() { if (!told) { told = true; parent.postMessage({ qbGame: 'start' }, '*'); } }
  function input(event) {
    if (event.target instanceof Element && event.target.closest('a, .qb-howto, #howTo')) return;
    if (event.type === 'keydown' && ['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'Escape'].indexOf(event.key) >= 0) return;
    tell();
  }
  addEventListener('pointerdown', input, true);
  addEventListener('keydown', input, true);
  addEventListener('message', function (event) { if (event.source !== parent && event.data && event.data.source === 'qb3d' && event.data.type === 'snapped') tell(); });
})();
// One of the player's own plays, asked for on its page of the app (mine=0 is the first).
addEventListener('qbready', function () {
  var k = new URLSearchParams(qbSearch).get('mine'), menu = document.getElementById('conceptPick');
  if (k === null || !menu) return;
  menu.value = 'mine:' + Number(k);
  menu.dispatchEvent(new Event('change'));
});
