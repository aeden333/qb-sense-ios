// What the pages ask of the iPhone. In the app every question goes to the Swift side (QBSense/Bridge.swift), which answers
// with a promise. In a normal browser, for looking at the pages, a small stand-in answers.
//   net {url,method,headers,body}  -> {status,text}   the QB Sense server and the log-in service, nothing else
//   save text                                         everything the app remembers, as one text
//   secret {set}                   -> the log-in, kept in the iPhone's keychain ({set:''} forgets it)
//   products [ids]                 -> [{id,price,value,trial}]  trial: free days this buyer still has, 0 without
//   buy {id,token}                 -> {result:'bought'|'pending'|'cancelled', id}
//   purchases {restore}            -> [{id}]          what this Apple Account pays for; restore: ask the App Store again
//   finish id, manage              done with a purchase; Apple's page for changing or cancelling
//   age                            -> {state:'shared'|'declined'|'none', lower, upper}
//   remind {on,days,time,title,text} -> {ok}
//   page {data,page}               -> {pages,image}   one page of a PDF as a picture
//   share {text,url,image}, open url, turn 'side'|'up' (-> true if the phone turns the screen), buzz [ms]
window.qbDevice = (function () {
  'use strict';
  var native = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.qb;
  var phone = window.qbPhone || {}; // put there by the app before the page starts: { saved, secret, info }
  function read(key) { try { return localStorage.getItem(key) || ''; } catch (error) { return ''; } }
  function write(key, text) { try { localStorage.setItem(key, text); } catch (error) { /* only for this visit */ } }
  var browser = {
    net: function (q) { return fetch(q.url, { method: q.method, headers: q.headers, body: q.body || undefined }).then(function (r) { return r.text().then(function (text) { return { status: r.status, text: text }; }); }); },
    save: function (text) { write('qbsense_app', text); },
    secret: function (q) { write('qbsense_app_login', q.set); },
    products: function () { return []; }, purchases: function () { return []; },
    buy: function () { return { result: 'cancelled' }; },
    age: function () { return { state: 'none' }; },
    remind: function () { return { ok: false }; },
    turn: function () { return false; },
    open: function (url) { window.open(url, '_blank', 'noopener'); }
  };
  var api = {
    saved: function () { return native ? phone.saved || '' : read('qbsense_app'); },
    login: function () { return native ? phone.secret || '' : read('qbsense_app_login'); },
    info: phone.info || { version: "1.0", lang: (navigator.language || "en").slice(0, 2), store: "USA" }
  };
  ['net', 'save', 'secret', 'products', 'buy', 'purchases', 'finish', 'manage', 'age', 'remind', 'page', 'share', 'open', 'turn', 'buzz'].forEach(function (name) {
    api[name] = function (data) {
      try { return Promise.resolve(native ? native.postMessage({ name: name, data: data === undefined ? null : data }) : (browser[name] || function () {})(data)); } catch (error) { return Promise.reject(error); }
    };
  });
  return api;
})();
