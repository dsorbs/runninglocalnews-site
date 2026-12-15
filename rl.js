// Running Local site analytics: page views, clicks, scroll depth, videos, time on page, and the named events the pages
// send through rlTrack(). Everything goes to our own Worker (/t). Nothing typed into a form is ever sent: clicks inside
// [data-rl-private] (the address strip, login forms) are recorded by their data-track name only, never by their text.
// The Worker scrambles IP addresses with a daily key and never stores them; see /privacy/.
(function () {
  'use strict';
  if (window.__rl) return; window.__rl = 1;
  var API = 'https://rln-tips.djs2303-bda.workers.dev/t';
  var nav = navigator;
  var optOut = nav.globalPrivacyControl === true || nav.doNotTrack === '1' || window.doNotTrack === '1';
  function rid() { var a = new Uint8Array(12); (window.crypto || window.msCrypto).getRandomValues(a); var s = ''; for (var i = 0; i < a.length; i++) s += ('0' + a[i].toString(16)).slice(-2); return s; }
  var cid = '', sid = '', logged = 0;
  try { if (!optOut) { cid = localStorage.getItem('rl_cid') || ''; if (!cid) { cid = rid(); localStorage.setItem('rl_cid', cid); } } } catch (e) { cid = ''; }
  try { sid = sessionStorage.getItem('rl_sid') || ''; if (!sid) { sid = rid(); sessionStorage.setItem('rl_sid', sid); } } catch (e) { sid = rid(); }
  try { logged = localStorage.getItem('rl_token') ? 1 : 0; } catch (e) {}
  var path = location.pathname, q = [], timer = 0;

  function send() {
    clearTimeout(timer); timer = 0;
    while (q.length) {
      var body = JSON.stringify({ cid: cid, sid: sid, m: logged, e: q.splice(0, 50) });
      try {
        var ok = nav.sendBeacon && nav.sendBeacon(API, new Blob([body], { type: 'text/plain' }));
        if (!ok) fetch(API, { method: 'POST', body: body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(function () {});
      } catch (e) {}
    }
  }
  function push(ev) { ev.p = path; q.push(ev); if (q.length >= 40) send(); else if (!timer) timer = setTimeout(send, 4000); }
  function track(name, detail, value) {
    push({ t: 'event', n: String(name || '').slice(0, 60), d: detail == null ? '' : String(detail).slice(0, 120), v: typeof value === 'number' ? value : undefined });
  }
  // pages call rlTrack() before this file loads; those calls wait in window.rlq
  var early = window.rlq || [];
  window.rlTrack = track;

  // ---- the page view ----
  var ref = '';
  try { if (document.referrer) { var r = new URL(document.referrer); ref = r.host === location.host ? 'internal' : r.host.replace(/^www\./, ''); } } catch (e) {}
  var u = new URLSearchParams(location.search), us = u.get('utm_source') || '', um = u.get('utm_medium') || '', uc = u.get('utm_campaign') || '';
  if (!us && u.get('fbclid')) { us = 'meta'; um = um || 'ad or post link'; }   // Instagram and Facebook add fbclid to outbound links
  push({ t: 'view', r: ref, us: us, um: um, uc: uc, w: Math.round(window.innerWidth || 0) });
  for (var i = 0; i < early.length; i++) { var a = early[i]; track(a[0], a[1], a[2]); }

  // ---- clicks: what, where on the page, and where it goes ----
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('a, button, [data-track], summary') : null;
    if (!el) return;
    var priv = el.closest('[data-rl-private]');
    var label = el.getAttribute('data-track') || (priv ? '' : (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60));
    if (!label) label = priv ? (priv.getAttribute('data-rl-private') || 'private') : el.tagName.toLowerCase();
    var sec = el.closest('[data-section], section[id], header, footer, nav, aside, main');
    var where = sec ? (sec.getAttribute('data-section') || sec.id || sec.tagName.toLowerCase()) : '';
    var dest = '';
    if (el.tagName === 'A' && el.getAttribute('href')) {
      try { var h = new URL(el.getAttribute('href'), location.href); dest = h.protocol === 'mailto:' ? 'email' : h.protocol === 'tel:' ? 'phone' : h.host === location.host ? h.pathname + (h.hash && h.hash.length < 20 ? h.hash : '') : h.host.replace(/^www\./, ''); } catch (x) {}
    }
    push({ t: 'click', n: label, d: [where, dest].filter(Boolean).join(' → ') });
  }, true);

  // ---- how far down the page people get ----
  var marks = [25, 50, 75, 100], hit = {};
  function onScroll() {
    var d = document.documentElement, max = (d.scrollHeight - window.innerHeight) || 1, pct = Math.min(100, Math.round(window.scrollY / max * 100));
    for (var j = 0; j < marks.length; j++) if (pct >= marks[j] && !hit[marks[j]]) { hit[marks[j]] = 1; track('scroll', String(marks[j])); }
  }
  window.addEventListener('scroll', function () { if (!onScroll.q) onScroll.q = setTimeout(function () { onScroll.q = 0; onScroll(); }, 400); }, { passive: true });

  // ---- videos: started, halfway, finished (once each per video per page). Muted previews that play by themselves
  // don't count; a video counts once it plays with sound (they pressed play on the player, or unmuted the clip). ----
  var vseen = {};
  function vname(v) { var s = v.currentSrc || v.getAttribute('src') || ''; return s.split('/').pop().split('?')[0] || 'video'; }
  function vonce(v, k, ev) { var n = vname(v); if (!vseen[n + k]) { vseen[n + k] = 1; track(ev, n); } }
  function vcheck(e) {
    var v = e.target; if (!v || v.tagName !== 'VIDEO' || v.muted || v.paused) return;
    if (e.type !== 'timeupdate') vonce(v, ':p', 'video_play');
    else if (v.duration && v.currentTime / v.duration >= 0.5) vonce(v, ':h', 'video_half');
  }
  ['play', 'playing', 'volumechange', 'timeupdate'].forEach(function (t) { document.addEventListener(t, vcheck, true); });
  document.addEventListener('ended', function (e) { var v = e.target; if (v && v.tagName === 'VIDEO' && !v.muted) vonce(v, ':e', 'video_end'); }, true);

  // ---- time actually spent looking at the page ----
  var shown = document.visibilityState === 'visible' ? Date.now() : 0, spent = 0, left = false;
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') shown = Date.now();
    else { if (shown) spent += Date.now() - shown; shown = 0; send(); }
  });
  window.addEventListener('pagehide', function () {
    if (left) return; left = true;
    if (shown) spent += Date.now() - shown; shown = 0;
    q.push({ t: 'leave', p: path, v: Math.round(spent / 1000) });
    send();
  });
})();
