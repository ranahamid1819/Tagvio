/* =====================================================================
   Tagvio admin dashboard. Loaded only after the server says you are an admin.
   Every number comes from Supabase functions that check is_admin() again.
   ===================================================================== */
(function () {
'use strict';
var T = window.TG, $ = function (i) { return document.getElementById(i); }, esc = T.esc;
var st = { page: 0, size: 20, search: '', sort: 'created_at', desc: true, total: 0, rows: [] };
var built = false, timer = null, loading = false, lastStats = null;
var TZ = (function () { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { return 'UTC'; } })();
var SORTS = [['created_at', true, 'Newest members'], ['created_at', false, 'Oldest members'], ['last_login', true, 'Last login'], ['full_name', false, 'Name A to Z'], ['email', false, 'Email A to Z']];
function n(x) { return Number(x || 0).toLocaleString('en-US'); }
function root() { return $('tgAdminBody'); }

function build() {
  if (built) return; built = true;
  root().innerHTML =
    '<div class="ad-head"><div><h2>Admin dashboard</h2><p class="sub">Updated <span id="adUpd">just now</span> · refreshes every minute · your own visits are not counted</p></div>' +
      '<button type="button" class="btn" id="adRefresh"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/></svg>Refresh</button></div>' +
    '<div class="ad-cards" aria-live="polite">' +
      '<div class="ad-card ad-live"><small><i class="ad-dot" aria-hidden="true"></i>Online now</small><b id="adOn">–</b><span id="adOnSub">&nbsp;</span></div>' +
      tile('adToday', 'Visitors today') + tile('adWeek', 'Last 7 days') + tile('adMonth', 'Last 30 days') + tile('adAll', 'All time') +
      '<div class="ad-card"><small>Users</small><b id="adUsers">–</b><span id="adNew">&nbsp;</span></div>' +
    '</div>' +
    '<section class="card ad-sec"><div class="ad-sh"><div><h3>Visitors, last 14 days</h3><p class="sub">Unique visitors per day. Point at a bar to see page views.</p></div></div><div class="ad-chart" id="adChart"></div></section>' +
    '<div class="ad-two">' +
      '<section class="card ad-sec"><div class="ad-sh"><h3>Recent logins</h3></div><div class="ad-tw"><table class="ad-t"><thead><tr><th>Email</th><th>Method</th><th>When</th></tr></thead><tbody id="adLogins"></tbody></table></div></section>' +
      '<section class="card ad-sec"><div class="ad-sh"><div><h3>Top referrers</h3><p class="sub">Where visitors came from, last 30 days.</p></div></div><ul class="ad-refs" id="adRefs"></ul></section>' +
    '</div>' +
    '<section class="card ad-sec"><div class="ad-sh ad-uh"><h3>All users <small id="adUCount"></small></h3>' +
      '<div class="ad-tools"><input type="search" id="adQ" placeholder="Search name or email" aria-label="Search users" maxlength="100">' +
      '<select id="adSort" aria-label="Sort users">' + SORTS.map(function (s, i) { return '<option value="' + i + '">' + s[2] + '</option>'; }).join('') + '</select>' +
      '<button type="button" class="btn" id="adCsv"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>Download users CSV</button></div></div>' +
      '<div class="tg-msg" id="adUMsg" role="alert" hidden></div>' +
      '<div class="ad-tw"><table class="ad-t ad-ut"><thead><tr><th>User</th><th>Provider</th><th>Joined</th><th>Country</th><th>Last login</th><th><span class="ad-sr">Actions</span></th></tr></thead><tbody id="adURows"></tbody></table></div>' +
      '<div class="ad-pg"><button type="button" class="btn sm" id="adPrev">Previous</button><span id="adPInfo"></span><button type="button" class="btn sm" id="adNext">Next</button></div>' +
    '</section>' +
    '<dialog class="zdlg tg-dlg ad-confirm" id="adConfirm" aria-labelledby="adCT"><form class="card tg-card" method="dialog"><div class="tg-head"><h2 id="adCT"></h2><p class="tg-sub" id="adCP"></p></div><div class="tg-row2"><button type="submit" class="btn" value="no">Cancel</button><button type="submit" class="btn p" value="yes" id="adCYes">Confirm</button></div></form></dialog>';

  $('adRefresh').onclick = function () { refresh(true); };
  var qt; $('adQ').addEventListener('input', function () { clearTimeout(qt); var v = this.value; qt = setTimeout(function () { st.search = v.trim(); st.page = 0; loadUsers(); }, 300); });
  $('adSort').onchange = function () { var s = SORTS[+this.value]; st.sort = s[0]; st.desc = s[1]; st.page = 0; loadUsers(); };
  $('adPrev').onclick = function () { if (st.page > 0) { st.page--; loadUsers(); } };
  $('adNext').onclick = function () { if ((st.page + 1) * st.size < st.total) { st.page++; loadUsers(); } };
  $('adCsv').onclick = csv;
  $('adURows').addEventListener('click', userAction);
  window.addEventListener('tg:presence', online);
  var rz; window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { if (lastStats && location.hash === '#admin') chart(lastStats.chart || []); }, 200); });
}
function tile(id, label) { return '<div class="ad-card"><small>' + label + '</small><b id="' + id + '">–</b><span id="' + id + 'V">&nbsp;</span></div>'; }

/* ---------- numbers ---------- */
async function refresh(manual) {
  if (loading || !T.sb) return; loading = true;
  var b = $('adRefresh'); if (manual && b) { b.disabled = true; b.classList.add('spin'); }
  try {
    var r = await T.sb.rpc('admin_stats', { tz: TZ });
    if (!T.isAdmin()) return;
    if (r.error) throw r.error;
    stats(r.data); lastStats = r.data;
    await loadUsers(true);
    online();
    $('adUpd').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    if (/not allowed/i.test(e.message || '')) { denied(); return; }
    T.toast('Could not refresh: ' + T.errMsg(e));
  } finally { loading = false; if (b) { b.disabled = false; b.classList.remove('spin'); } }
}
function stats(d) {
  [['adToday', d.today], ['adWeek', d.week], ['adMonth', d.month], ['adAll', d.all]].forEach(function (x) {
    $(x[0]).textContent = n(x[1].unique); $(x[0] + 'V').textContent = n(x[1].views) + ' page views';
  });
  $('adUsers').textContent = n(d.users); $('adNew').textContent = '+' + n(d.new_today) + ' new today';
  chart(d.chart || []);
  $('adLogins').innerHTML = (d.logins || []).length ? d.logins.map(function (l) {
    return '<tr><td class="ad-em">' + esc(l.email) + '</td><td><em class="tg-prov ' + (l.provider === 'google' ? 'g' : 'e') + '">' + (l.provider === 'google' ? 'Google' : 'Email') + '</em></td><td title="' + esc(new Date(l.created_at).toLocaleString()) + '">' + T.ago(l.created_at) + '</td></tr>';
  }).join('') : '<tr><td colspan="3" class="ad-none">No logins yet.</td></tr>';
  var refs = d.referrers || [], max = Math.max.apply(null, refs.map(function (r) { return r.visitors; }).concat([1]));
  $('adRefs').innerHTML = refs.length ? refs.map(function (r) {
    return '<li><span class="ad-rh">' + esc(r.host) + '</span><span class="ad-rb"><i style="width:' + Math.max(3, r.visitors / max * 100).toFixed(1) + '%"></i></span><b>' + n(r.visitors) + '</b></li>';
  }).join('') : '<li class="ad-none">No visits yet.</li>';
}

/* ---------- 14-day bar chart (one series: unique visitors) ---------- */
function chart(rows) {
  var box = $('adChart'), W = Math.max(340, Math.min(1000, Math.round(box.clientWidth || 720))), Hh = W < 560 ? 200 : 230, L = 40, R = 8, Tp = 12, B = 30, cw = (W - L - R) / Math.max(1, rows.length);
  var max = Math.max(4, Math.max.apply(null, rows.map(function (r) { return r.unique; }).concat([0])));
  var step = Math.pow(10, Math.floor(Math.log10(max))), nice = Math.ceil(max / step) * step; if (nice / step > 5) step *= 2; nice = Math.ceil(max / step) * step;
  var y = function (v) { return Tp + (Hh - Tp - B) * (1 - v / nice); }, s = '';
  for (var g = 0; g <= nice; g += step) s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(g) + '" y2="' + y(g) + '" class="ad-grid"/><text x="' + (L - 8) + '" y="' + (y(g) + 4) + '" class="ad-ax" text-anchor="end">' + n(g) + '</text>';
  rows.forEach(function (r, i) {
    var bw = Math.min(26, cw * 0.56), x = L + i * cw + (cw - bw) / 2, top = y(r.unique), base = y(0), h = base - top, rr = Math.min(4, h);
    var d = new Date(r.day + 'T00:00:00'), lab = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    if (h > 0) s += '<path class="ad-bar" d="M' + x + ',' + base + 'V' + (top + rr) + 'Q' + x + ',' + top + ' ' + (x + rr) + ',' + top + 'H' + (x + bw - rr) + 'Q' + (x + bw) + ',' + top + ' ' + (x + bw) + ',' + (top + rr) + 'V' + base + 'Z"/>';
    var every = W < 560 ? 3 : 2;
    if ((rows.length - 1 - i) % every === 0) s += '<text x="' + (x + bw / 2) + '" y="' + (Hh - 10) + '" class="ad-ax" text-anchor="middle">' + esc(lab) + '</text>';
    s += '<rect class="ad-hit" x="' + (L + i * cw) + '" y="' + Tp + '" width="' + cw + '" height="' + (Hh - Tp - B) + '" tabindex="0" data-i="' + i + '" aria-label="' + esc(lab) + ': ' + r.unique + ' unique visitors, ' + r.views + ' page views"/>';
  });
  box.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + Hh + '" role="img" aria-label="Unique visitors per day for the last 14 days">' + s + '</svg><div class="ad-tip" hidden></div>' +
    '<button type="button" class="ad-tbtn" aria-expanded="false">Show as table</button><div class="ad-tab ad-tw" hidden><table class="ad-t"><thead><tr><th>Day</th><th>Unique visitors</th><th>Page views</th></tr></thead><tbody>' +
    rows.map(function (r) { return '<tr><td>' + esc(T.fmtDate(r.day + 'T00:00:00')) + '</td><td>' + n(r.unique) + '</td><td>' + n(r.views) + '</td></tr>'; }).join('') + '</tbody></table></div>';
  var tb = box.querySelector('.ad-tbtn'); tb.onclick = function () { var t = box.querySelector('.ad-tab'), o = t.hidden; t.hidden = !o; tb.textContent = o ? 'Hide table' : 'Show as table'; tb.setAttribute('aria-expanded', o ? 'true' : 'false'); };
  var tip = box.querySelector('.ad-tip'), svg = box.querySelector('svg');
  function showTip(el) {
    var r = rows[+el.getAttribute('data-i')]; if (!r) return;
    box.querySelectorAll('.ad-hit.on').forEach(function (x) { x.classList.remove('on'); }); el.classList.add('on');
    tip.innerHTML = '<b>' + esc(T.fmtDate(r.day + 'T00:00:00')) + '</b><span>' + n(r.unique) + ' unique visitors</span><span>' + n(r.views) + ' page views</span>';
    tip.hidden = false;
    var bb = el.getBoundingClientRect(), cb = box.getBoundingClientRect(), left = bb.left - cb.left + bb.width / 2;
    tip.style.left = Math.max(70, Math.min(cb.width - 70, left)) + 'px';
  }
  function hideTip() { tip.hidden = true; box.querySelectorAll('.ad-hit.on').forEach(function (x) { x.classList.remove('on'); }); }
  svg.addEventListener('mouseover', function (e) { if (e.target.classList.contains('ad-hit')) showTip(e.target); });
  svg.addEventListener('focusin', function (e) { if (e.target.classList.contains('ad-hit')) showTip(e.target); });
  svg.addEventListener('mouseleave', hideTip); svg.addEventListener('focusout', hideTip);
}

/* ---------- online now (only numbers here; the green dot in the users table shows who) ---------- */
function onlineNow() {
  var ch = T.presence && T.presence(), uids = {}, users = 0, guests = 0;
  if (ch) {
    var state = ch.presenceState();
    Object.keys(state).forEach(function (k) {
      var m = state[k] && state[k][0]; if (!m) return;
      if (m.u) { if (!uids[m.u]) { uids[m.u] = 1; users++; } } else guests++;
    });
  }
  return { uids: uids, users: users, guests: guests };
}
function online() {
  if (!$('adOn')) return;
  var o = onlineNow();
  $('adOn').textContent = n(o.users + o.guests);
  $('adOnSub').textContent = (o.users + o.guests) ? n(o.users) + ' logged in · ' + n(o.guests) + (o.guests === 1 ? ' guest' : ' guests') : 'Nobody right now';
  markOnline(o.uids);
}
function markOnline(uids) {
  uids = uids || onlineNow().uids;
  var me = T.user() && T.user().id; if (me) uids[T.pid(me)] = 1;   // you are online too (admins are not counted in the numbers)
  document.querySelectorAll('#adURows [data-on]').forEach(function (el) {
    var id = el.getAttribute('data-on'), on = !!(uids[T.pid(id)] || uids[id]);
    el.classList.toggle('on', on); el.title = on ? 'Online now' : 'Offline';
    el.setAttribute('aria-label', on ? 'Online now' : 'Offline');
  });
}

/* ---------- users ---------- */
async function loadUsers(quiet) {
  var m = $('adUMsg'); if (!quiet) $('adURows').classList.add('dim');
  var r;
  try { r = await T.sb.rpc('admin_users', { p_search: st.search, p_sort: st.sort, p_desc: st.desc, p_limit: st.size, p_offset: st.page * st.size }); }
  catch (ex) { r = { error: ex }; }
  if (!T.isAdmin() || !$('adURows')) return;
  $('adURows').classList.remove('dim');
  if (r.error) { m.hidden = false; m.textContent = T.errMsg(r.error); return; }
  m.hidden = true; st.rows = r.data || []; st.total = st.rows.length ? +st.rows[0].total : 0;
  if (!st.rows.length && st.page > 0) { st.page = 0; return loadUsers(quiet); }
  var me = T.user() && T.user().id;
  $('adURows').innerHTML = st.rows.length ? st.rows.map(function (u) {
    var acts = (u.is_admin || u.id === me) ? '' : '<button type="button" class="btn sm" data-act="' + (u.blocked ? 'unblock' : 'block') + '" data-id="' + esc(u.id) + '">' + (u.blocked ? 'Unblock' : 'Block') + '</button><button type="button" class="btn sm dg" data-act="delete" data-id="' + esc(u.id) + '">Delete</button>';
    return '<tr' + (u.blocked ? ' class="ad-blk"' : '') + '><td><div class="ad-user"><i class="ad-live-dot" data-on="' + esc(u.id) + '" role="img" aria-label="Offline"></i>' + T.avatar(u.avatar_url, u.full_name || u.email, 'sm') + '<span><b>' + esc(u.full_name || '–') + (u.is_admin ? ' <small class="ad-tag">Admin</small>' : u.blocked ? ' <small class="ad-tag bl">Blocked</small>' : '') + '</b><em>' + esc(u.email) + '</em></span></div></td>' +
      '<td><em class="tg-prov ' + (u.provider === 'google' ? 'g' : 'e') + '">' + (u.provider === 'google' ? 'Google' : 'Email') + '</em></td>' +
      '<td>' + esc(T.fmtDateTime(u.created_at)) + '</td><td data-cc="' + esc(u.id) + '">' + esc(cname(ctry[u.id])) + '</td><td title="' + esc(u.last_login ? new Date(u.last_login).toLocaleString() : '') + '">' + T.ago(u.last_login) + '</td><td class="ad-acts">' + acts + '</td></tr>';
  }).join('') : '<tr><td colspan="6" class="ad-none">' + (st.search ? 'No user matches "' + esc(st.search) + '".' : 'No users yet.') + '</td></tr>';
  $('adUCount').textContent = '(' + n(st.total) + ')';
  var from = st.total ? st.page * st.size + 1 : 0, to = Math.min(st.total, (st.page + 1) * st.size);
  $('adPInfo').textContent = from + '–' + to + ' of ' + n(st.total);
  $('adPrev').disabled = st.page === 0; $('adNext').disabled = to >= st.total;
  markOnline();
  countries(st.rows.map(function (u) { return u.id; }));
}
/* ---------- signup country (admins only) ---------- */
var ctry = {};
function cname(c) { if (!c) return '–'; try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(c) || c; } catch (e) { return c; } }
var ctryAsked = {};
async function countries(ids) {
  var need = ids.filter(function (id) { return !ctry[id] && !ctryAsked[id]; }); if (!need.length) return;
  need.forEach(function (id) { ctryAsked[id] = 1; });
  // two sources: the country saved at signup (admin_countries) and the one saved on every login (tg_admin_countries)
  var res = await Promise.all([
    T.sb.rpc('tg_admin_countries', { p_ids: need }).then(function (r) { return r; }, function () { return {}; }),
    T.sb.rpc('admin_countries', { p_ids: need }).then(function (r) { return r; }, function () { return {}; })
  ]);
  res.forEach(function (r) {
    if (!r || r.error) return;
    (r.data || []).forEach(function (x) { var c = String(x.country_code || '').toUpperCase(); if (/^[A-Z]{2}$/.test(c) && !ctry[x.user_id]) ctry[x.user_id] = c; });
  });
  if (res[0] && res[0].error && /function|schema cache|does not exist/i.test(res[0].error.message || '')) console.warn('[Tagvio] Run country.sql in Supabase so countries can show.');
  setTimeout(function () { need.forEach(function (id) { if (!ctry[id]) delete ctryAsked[id]; }); }, 60000);   // ask again later for people who have no country yet
  document.querySelectorAll('#adURows [data-cc]').forEach(function (td) { var c = ctry[td.getAttribute('data-cc')]; if (c) { td.textContent = cname(c); td.title = c; } });
}
function ask(title, text, yes, danger) {
  var d = $('adConfirm'); $('adCT').textContent = title; $('adCP').textContent = text;
  var y = $('adCYes'); y.textContent = yes; y.classList.toggle('ad-danger', !!danger);
  d.returnValue = ''; d.showModal();
  return new Promise(function (ok) { d.addEventListener('close', function h() { d.removeEventListener('close', h); ok(d.returnValue === 'yes'); }); });
}
async function userAction(e) {
  var b = e.target.closest('[data-act]'); if (!b) return;
  var id = b.getAttribute('data-id'), act = b.getAttribute('data-act'), u = st.rows.filter(function (x) { return x.id === id; })[0]; if (!u) return;
  var ok = act === 'delete' ? await ask('Delete this account?', 'This permanently deletes ' + u.email + ', their profile and photo. It cannot be undone.', 'Delete forever', true)
    : act === 'block' ? await ask('Block this user?', u.email + ' will not be able to log in. Someone already logged in is removed within about an hour, when their session expires.', 'Block user', true)
    : await ask('Unblock this user?', u.email + ' will be able to log in again.', 'Unblock');
  if (!ok) return;
  b.disabled = true; b.textContent = 'Working…';
  try {
    var r = await T.sb.functions.invoke('admin-users', { body: { action: act, user_id: id } });
    if (r.error) { var m = r.error.message; try { var j = await r.error.context.json(); if (j && j.error) m = j.error; } catch (x) {} throw new Error(m); }
    T.toast(act === 'delete' ? 'Account deleted.' : act === 'block' ? 'User blocked.' : 'User unblocked.');
  } catch (err) { T.toast('Could not ' + act + ': ' + (/Failed to send|fetch/i.test(err.message) ? 'the admin-users Edge Function is not deployed yet.' : err.message)); }
  refresh();
}
async function csv() {
  var b = $('adCsv'), t = b.innerHTML; b.disabled = true; b.textContent = 'Preparing…';
  try {
    var all = [], seen = {}, off = 0, PG = 1000, total = 0;
    for (;;) {   // page by page until every user is read; no fixed upper limit
      var pr = await T.sb.rpc('admin_users', { p_search: st.search, p_sort: st.sort, p_desc: st.desc, p_limit: PG, p_offset: off });
      if (pr.error) throw pr.error;
      var part = pr.data || []; if (!part.length || !T.isAdmin()) break;
      total = +part[0].total || total;
      var added = 0;
      part.forEach(function (u) { if (!seen[u.id]) { seen[u.id] = 1; all.push(u); added++; } });
      off += part.length;   // the server may send fewer rows than asked for
      if (!added || (total && off >= total)) break;
      b.textContent = 'Preparing… ' + all.length;
    }
    var short = total > all.length;
    if (!T.isAdmin()) return;
    var r = { data: all };
    var ids = all.map(function (u) { return u.id; });
    try { for (var i = 0; i < ids.length; i += 1000) await countries(ids.slice(i, i + 1000)); } catch (x) {}
    if (!T.isAdmin()) return;
    var q = function (v) { v = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var iso = function (d) { return d ? new Date(d).toISOString().replace('T', ' ').slice(0, 16) : ''; };
    var rows = [['Name', 'Email', 'Provider', 'Plan', 'Joined', 'Country', 'Last login', 'Last visit', 'Status']].concat((r.data || []).map(function (u) {
      return [u.full_name, u.email, u.provider, u.plan, iso(u.created_at), ctry[u.id] ? cname(ctry[u.id]) : '', iso(u.last_login), iso(u.last_seen), u.is_admin ? 'admin' : u.blocked ? 'blocked' : 'active'];
    }));
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + rows.map(function (x) { return x.map(q).join(','); }).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = 'tagvio-users-' + new Date().toISOString().slice(0, 10) + (short ? '-INCOMPLETE' : '') + '.csv'; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    var note = short ? 'INCOMPLETE export: only ' + all.length + ' of ' + total + ' users were saved. The list may have changed while it was read. Try again.' : all.length + ' users saved to CSV.';
    T.toast(note);
    if (short && $('adUMsg')) { $('adUMsg').hidden = false; $('adUMsg').textContent = note; }
  } catch (e) { T.toast('CSV failed: ' + T.errMsg(e)); }
  b.innerHTML = t; b.disabled = false;
}
function denied() {
  built = false; clearInterval(timer); timer = null;
  root().innerHTML = '<div class="card ad-deny"><h2>Admins only</h2><p class="sub">This page is only for site admins.</p></div>';
}

/* ---------- show / auto refresh ---------- */
function show() {
  if (!T.isAdmin()) { denied(); return; }
  build(); refresh();
  if (!timer) timer = setInterval(function () { if (location.hash === '#admin' && document.visibilityState === 'visible') refresh(); }, 60000);
}
window.addEventListener('tg:auth', function (e) {
  if (e.detail.admin) { if (location.hash === '#admin') show(); return; }
  // logged out or not an admin: remove every private number and email, whichever page is open
  st.rows = []; st.total = 0; st.search = ''; st.page = 0; lastStats = null; ctry = {}; ctryAsked = {};
  if (built || location.hash === '#admin') denied();
});
window.TGAdmin = { show: show };
})();
