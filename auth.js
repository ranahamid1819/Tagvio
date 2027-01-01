if (window.top !== window.self) { document.documentElement.style.display = 'none'; try { window.top.location = window.self.location.href; } catch (e) {} }
/* =====================================================================
   Tagvio accounts: login, signup, account menu, visitor stats
   ===================================================================== */

/* ---------- CONFIG: fill these in (all of them are public values) ---------- */
var CONFIG = {
  SUPABASE_URL:       'https://eooqnuwkkjdebtwcjbpy.supabase.co',   // Supabase > Project Settings > API (or Data API) > Project URL, e.g. https://abcd1234.supabase.co
  SUPABASE_ANON_KEY:  'sb_publishable_tGCcoc9m-QMguH9NL8fYaw_eJ8AllI0',   // the "anon public" or "publishable" key. NEVER the service_role / secret key
  GOOGLE_CLIENT_ID:   '892880696620-q4vc92116nsmp7imodsq425l41g0bphi.apps.googleusercontent.com',   // Google Cloud > Credentials > OAuth client ID, ends with .apps.googleusercontent.com
  TURNSTILE_SITE_KEY: '',   // Cloudflare > Turnstile > your widget > Site Key (leave empty to turn the check off)
  EMAIL_LOGIN:        false,   // true = also show email + password login. Turn on after email sending (Resend SMTP) is set up in Supabase
  SITE_NAME:          'Tagvio',
  SITE_URL:           'https://tagvio.online',   // where email links send people back to
  PRIVACY_URL:        '#privacy',
  TERMS_URL:          '#terms'
};
/* ------------------------------------------------------------------------- */

(function () {
'use strict';
var C = CONFIG, H = document.documentElement, $ = function (i) { return document.getElementById(i); };
var sb = null, user = null, profile = null, admin = false, ready = false, presence = null;
var justSignedIn = false, lastUid = null, busy = false, mode = 'in', pendingEmail = '';
var ACC_KEY = 'tg-accounts', VID_KEY = 'tg-vid', ADM_KEY = 'tg-adm';

/* ---------- small helpers ---------- */
function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function rnd(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
async function sha256(t) { var d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return Array.prototype.map.call(new Uint8Array(d), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
function fmtDate(d) { if (!d) return '–'; var x = new Date(d); return isNaN(x) ? '–' : x.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
function fmtDateTime(d) { if (!d) return '–'; var x = new Date(d); return isNaN(x) ? '–' : fmtDate(x) + ', ' + x.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
function ago(d) {
  if (!d) return 'Never'; var s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'Just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago';
  if (s < 86400) return Math.floor(s / 3600) + ' h ago'; if (s < 86400 * 7) { var n = Math.floor(s / 86400); return n + (n > 1 ? ' days ago' : ' day ago'); }
  return fmtDate(d);
}
function nameOf(p, u) { return (p && p.full_name) || (u && u.user_metadata && (u.user_metadata.full_name || u.user_metadata.name)) || ((p && p.email) || (u && u.email) || '').split('@')[0] || 'Account'; }
function initials(n) { var w = String(n || '?').trim().split(/\s+/); return ((w[0] || '?').charAt(0) + (w.length > 1 ? w[w.length - 1].charAt(0) : '')).toUpperCase(); }
function avatar(url, name, cls) {
  return '<span class="tg-av ' + (cls || '') + '">' + (url ? '<img class="tg-avimg" src="' + esc(url) + '" alt="" referrerpolicy="no-referrer">' : '') + '<i>' + esc(initials(name)) + '</i></span>';
}
// a broken picture falls back to the initials
document.addEventListener('error', function (e) { var t = e.target; if (t && t.classList && t.classList.contains('tg-avimg')) t.remove(); }, true);
function provOf(u, p) { var a = (u && u.app_metadata) || {}; var pv = (p && p.provider) || a.provider || 'email'; return pv === 'google' ? 'Google' : 'Email'; }
function hasPassword(u) { var a = (u && u.app_metadata && u.app_metadata.providers) || []; return a.indexOf('email') > -1; }
function toast(t) {
  var z = $('zToast'); if (!z) return; z.textContent = t; z.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(function () { z.classList.remove('on'); }, 3200);
}
var scripts = {};
function loadScript(src) {
  if (!scripts[src]) scripts[src] = new Promise(function (ok, no) {
    var s = document.createElement('script'); s.src = src; s.async = true; s.onload = ok;
    s.onerror = function () { delete scripts[src]; no(new Error('Could not load ' + src)); }; document.head.appendChild(s);
  });
  return scripts[src];
}
function dark() { var t = H.getAttribute('data-theme'); return t ? t === 'dark' : !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches); }
var ICON = {
  close: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  eye: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>',
  pen: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  down: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  user: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
  key: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  plus: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  out: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/></svg>',
  chart: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="M7 16v-4M12 16V8M17 16v-7"/></svg>',
  login: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5M15 12H3"/></svg>'
};

/* ---------- friendly error messages ---------- */
function errMsg(e) {
  var m = String((e && (e.message || e.error_description)) || e || ''), c = (e && (e.code || e.error_code)) || '', s = e && e.status;
  if (!navigator.onLine || /failed to fetch|networkerror|load failed|network request/i.test(m)) return 'No internet connection. Check your connection and try again.';
  if (c === 'invalid_credentials' || /invalid login credentials/i.test(m)) return 'Wrong email or password. Check them and try again.';
  if (c === 'email_not_confirmed' || /email not confirmed/i.test(m)) return 'Your email is not confirmed yet. Open the link we emailed you, or press "Resend email" below.';
  if (c === 'user_already_exists' || c === 'email_exists' || /already registered|already exists/i.test(m)) return 'An account with this email already exists. Log in instead.';
  if (c === 'weak_password' || /password should|weak password/i.test(m)) return 'This password is too weak. Use at least 8 characters, mixing letters and numbers.';
  if (c === 'same_password') return 'The new password must be different from your current password.';
  if (c === 'user_banned' || /banned/i.test(m)) return 'This account has been blocked. Message us on WhatsApp if you think this is a mistake.';
  if (c === 'captcha_failed' || /captcha/i.test(m)) return 'The security check failed. Please try again.';
  if (c === 'reauthentication_needed') return 'For your safety, log out, log in again, then change your password.';
  if (c === 'otp_expired' || (/expired/i.test(m) && !/jwt/i.test(m))) return 'This link has expired or was already used. Ask for a new one.';
  if (c === 'provider_disabled' || /provider is not enabled/i.test(m)) return 'Google login is not available right now. Please try again later.';
  if (c === 'email_address_invalid' || /invalid.*email|email.*invalid/i.test(m)) return 'Please enter a valid email address.';
  if (c === 'signup_disabled') return 'New signups are turned off right now.';
  if (s === 429 || /rate limit|too many/i.test(m)) return 'Too many tries. Please wait a minute, then try again.';
  return m || 'Something went wrong. Please try again.';
}

/* ---------- saved accounts (for Switch account) ---------- */
var TOK_KEY = 'tg-acct-tokens', TOK_MAX = 8 * 3600 * 1000;   // saved logins live in this tab only, for at most 8 hours
function tokens() {
  var t = {}; try { t = JSON.parse(sessionStorage.getItem(TOK_KEY) || '{}') || {}; } catch (e) {}
  var expired = [];
  Object.keys(t).forEach(function (id) { if (!t[id] || Date.now() - t[id].at > TOK_MAX) { if (t[id]) expired.push({ id: id, rt: t[id].rt }); delete t[id]; } });
  if (expired.length) {   // drop it now and end that login on the server too
    try { sessionStorage.setItem(TOK_KEY, JSON.stringify(t)); } catch (e) {}
    setTimeout(function () { if (sb) revoke(expired); }, 0);
  }
  return t;
}
setInterval(tokens, 5 * 60 * 1000);
function accounts() {
  try {
    var a = JSON.parse(ls(ACC_KEY) || '[]'), t = tokens(); if (!Array.isArray(a)) return [];
    a.forEach(function (x) { x.rt = t[x.id] ? t[x.id].rt : ''; });
    return a;
  } catch (e) { return []; }
}
function setAccounts(a) {
  var t = {};
  a = a.slice(0, 5).map(function (x) {
    var m = {}; Object.keys(x).forEach(function (k) { if (k !== 'rt') m[k] = x[k]; });
    if (x.rt) t[x.id] = { rt: x.rt, at: x.at || Date.now() };
    return m;
  });
  ls(ACC_KEY, a.length ? JSON.stringify(a) : null);
  try { if (Object.keys(t).length) sessionStorage.setItem(TOK_KEY, JSON.stringify(t)); else sessionStorage.removeItem(TOK_KEY); } catch (e) {}
}
// tokens that older versions left in localStorage: take them out now and revoke them once the client is ready
var oldTokens = (function () {
  try {
    var a = JSON.parse(ls(ACC_KEY) || '[]'); if (!Array.isArray(a)) return [];
    var out = a.filter(function (x) { return x && x.rt; }).map(function (x) { return { id: x.id, rt: x.rt }; });
    if (out.length) { a.forEach(function (x) { delete x.rt; }); ls(ACC_KEY, JSON.stringify(a)); }
    return out;
  } catch (e) { return []; }
})();
var tmpN = 0;
function tempClient() {
  return window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'tg-tmp-' + (++tmpN) }
  });
}
// end saved sessions on the server, not only in this browser
function revoke(list) {
  return Promise.all(list.filter(function (x) { return x && x.rt && !(user && x.id === user.id); }).map(async function (x) {
    try {
      var c = tempClient(), r = await c.auth.refreshSession({ refresh_token: x.rt });
      if (!r.error && r.data && r.data.session) await c.auth.signOut({ scope: 'local' });
    } catch (e) {}
  }));
}
function saveAccount(s) {
  if (!s || !s.user) return; var u = s.user, a = accounts().filter(function (x) { return x.id !== u.id; });
  a.unshift({ id: u.id, email: u.email, name: nameOf(profile && profile.id === u.id ? profile : null, u), avatar: (profile && profile.id === u.id ? profile.avatar_url : (u.user_metadata && (u.user_metadata.avatar_url || u.user_metadata.picture))) || '', provider: provOf(u, profile && profile.id === u.id ? profile : null), rt: admin ? '' : s.refresh_token, at: Date.now() });   // admin accounts: no saved token, so an admin must log in again to switch back
  setAccounts(a);
}
function forgetAccount(id) {
  var gone = accounts().filter(function (x) { return x.id === id; });
  setAccounts(accounts().filter(function (x) { return x.id !== id; }));
  if (sb) revoke(gone);
}

/* ---------- one-time cleanup of the old browser-only accounts ---------- */
(function () {
  if (ls('tg-old-cleaned')) return;
  try {
    var del = [];
    for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (/^(rz|tg)[-_]?(user|users|account|accounts|session|auth|login|profile|pass)/i.test(k) && k !== 'tg-auth' && k !== ACC_KEY) del.push(k); }
    del.forEach(function (k) { localStorage.removeItem(k); });
  } catch (e) {}
  ls('tg-old-cleaned', '1');
})();

/* ---------- visitor id: one random id per browser, so reloads count as one visitor ---------- */
var vid = ls(VID_KEY); if (!vid || !/^[a-f0-9]{24}$/.test(vid)) { vid = rnd(12); ls(VID_KEY, vid); }

/* =====================================================================
   Login dialog
   ===================================================================== */
var dlg, f = {};
function buildDialog() {
  if (dlg) return;
  dlg = document.createElement('dialog'); dlg.id = 'tgAuth'; dlg.className = 'zdlg tg-dlg'; dlg.setAttribute('aria-labelledby', 'tgAuthT');
  dlg.innerHTML =
    '<div class="card tg-card">' +
      '<button type="button" class="icon tg-x" id="tgX" aria-label="Close">' + ICON.close + '</button>' +
      '<div class="tg-head"><h2 id="tgAuthT">Log in</h2><p class="tg-sub" id="tgAuthS"></p></div>' +
      '<div class="msg info tg-note" id="tgNote" hidden></div>' +
      '<div class="tg-saved" id="tgSaved"></div>' +
      '<div class="tg-gwrap" id="tgGWrap"><div id="tgGoogle" class="tg-google"></div><div class="tg-gbusy" aria-hidden="true"><i class="tg-spin"></i></div></div>' +
      '<p class="tg-legal tg-glegal" id="tgGLegal" hidden>By continuing you agree to our <a href="' + esc(C.TERMS_URL) + '" data-close>Terms</a> and <a href="' + esc(C.PRIVACY_URL) + '" data-close>Privacy Policy</a>.</p>' +
      '<div class="tg-or" id="tgOr"><span>or</span></div>' +
      '<form id="tgForm" novalidate>' +
        '<div class="tg-f" id="tgFName"><label for="tgName">Full name</label><input type="text" id="tgName" autocomplete="name" maxlength="80" placeholder="Your name"></div>' +
        '<div class="tg-f" id="tgFEmail"><label for="tgEmail">Email</label><input type="email" id="tgEmail" autocomplete="email" inputmode="email" placeholder="you@example.com" maxlength="254"></div>' +
        '<div class="tg-f" id="tgFPass"><div class="tg-lrow"><label for="tgPass" id="tgPassL">Password</label><button type="button" class="tg-link" id="tgForgot">Forgot password?</button></div>' +
          '<div class="tg-pw"><input type="password" id="tgPass" autocomplete="current-password" placeholder="At least 8 characters" maxlength="128"><button type="button" class="tg-eye" id="tgEye" aria-label="Show password" aria-pressed="false">' + ICON.eye + '</button></div>' +
          '<small class="tg-hint" id="tgPassHint">At least 8 characters.</small></div>' +
        '<div class="tg-f" id="tgFPass2"><label for="tgPass2">Confirm new password</label><div class="tg-pw"><input type="password" id="tgPass2" autocomplete="new-password" placeholder="Type it again" maxlength="128"></div></div>' +
        '<div id="tgTs" class="tg-ts"></div>' +
        '<p class="tg-legal" id="tgLegal">By creating an account you agree to our <a href="' + esc(C.TERMS_URL) + '" data-close>Terms</a> and <a href="' + esc(C.PRIVACY_URL) + '" data-close>Privacy Policy</a>.</p>' +
        '<div class="tg-msg" id="tgMsg" role="alert" hidden></div>' +
        '<button type="submit" class="btn p tg-submit" id="tgSubmit"><i class="tg-spin"></i><span id="tgSubmitT">Log in</span></button>' +
        '<button type="button" class="btn tg-resend" id="tgResend" hidden>Resend email</button>' +
      '</form>' +
      '<div class="tg-sent" id="tgSent" hidden><div class="tg-sent-ic" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg></div><p id="tgSentT"></p></div>' +
      '<p class="tg-switch" id="tgSwitch"></p>' +
    '</div>';
  document.body.appendChild(dlg);
  ['Name', 'Email', 'Pass', 'Pass2', 'Form', 'Msg', 'Submit', 'SubmitT', 'Resend', 'Note', 'Saved', 'Switch', 'Sent', 'SentT', 'Eye', 'Forgot', 'GWrap', 'Or', 'Legal', 'Ts', 'PassL', 'PassHint'].forEach(function (k) { f[k] = $('tg' + k); });
  $('tgX').onclick = closeDialog;
  dlg.addEventListener('click', function (e) { if (e.target === dlg || (e.target.closest && e.target.closest('[data-close]'))) closeDialog(); });
  dlg.addEventListener('cancel', function (e) { if (busy) e.preventDefault(); });
  f.Eye.onclick = function () {
    var show = f.Pass.type === 'password'; f.Pass.type = f.Pass2.type = show ? 'text' : 'password';
    f.Eye.innerHTML = show ? ICON.eyeOff : ICON.eye; f.Eye.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); f.Eye.setAttribute('aria-pressed', show ? 'true' : 'false');
  };
  f.Forgot.onclick = function () { setMode('forgot'); };
  f.Form.addEventListener('submit', function (e) { e.preventDefault(); submit(); });
  f.Resend.onclick = resend;
  f.Switch.addEventListener('click', function (e) { var b = e.target.closest('[data-m]'); if (b) setMode(b.getAttribute('data-m')); });
  f.Saved.addEventListener('click', function (e) {
    var x = e.target.closest('[data-forget]'); if (x) { forgetAccount(x.getAttribute('data-forget')); drawSaved(); return; }
    var b = e.target.closest('[data-switch]'); if (b) switchTo(b.getAttribute('data-switch'));
  });
}
var TITLES = {
  in:     ['Log in to ' + C.SITE_NAME, 'Welcome back. Log in to use the tools.', 'Log in'],
  add:    ['Add another account', 'Log in with a different account. You can switch back any time.', 'Log in'],
  up:     ['Create your account', 'Free, no card needed.', 'Create account'],
  forgot: ['Reset your password', 'Enter your email and we will send you a link to choose a new password.', 'Send reset link'],
  reset:  ['Choose a new password', 'Type your new password twice.', 'Save new password'],
  pw:     ['Change password', 'Type your new password twice.', 'Save password'],
  sent:   ['Check your email', '', 'Resend email']
};
function setMode(m) {
  mode = m; var t = TITLES[m] || TITLES.in, social = (m === 'in' || m === 'up' || m === 'add');
  if (m === 'pw' && user && !hasPassword(user)) t = ['Set a password', 'Add a password so you can also log in with your email.', 'Save password'];
  $('tgAuthT').textContent = t[0]; $('tgAuthS').textContent = t[1]; f.SubmitT.textContent = t[2];
  var show = function (el, on) { el.hidden = !on; };
  show($('tgFName'), m === 'up'); show($('tgFEmail'), m === 'in' || m === 'up' || m === 'add' || m === 'forgot');
  show($('tgFPass'), m !== 'forgot' && m !== 'sent'); show($('tgFPass2'), m === 'reset' || m === 'pw');
  show(f.Forgot, m === 'in' || m === 'add'); show(f.PassHint, m === 'up' || m === 'reset' || m === 'pw'); show(f.Legal, m === 'up');
  f.PassL.textContent = (m === 'reset' || m === 'pw') ? 'New password' : 'Password';
  f.Pass.autocomplete = (m === 'in' || m === 'add') ? 'current-password' : 'new-password';
  show(f.Form, m !== 'sent'); show(f.Sent, m === 'sent'); show(f.Resend, false);
  if (social && !C.EMAIL_LOGIN) show(f.Form, false);
  var gOn = social && !!C.GOOGLE_CLIENT_ID; show(f.GWrap, gOn); show(f.Or, gOn && C.EMAIL_LOGIN);
  var emailOff = social && !C.EMAIL_LOGIN; $('tgGLegal').hidden = !emailOff;
  if (emailOff) { $('tgAuthS').textContent = m === 'add' ? 'Choose another Google account. You can switch back any time.' : 'Use your Google account. It takes one click and needs no password.'; if (m === 'up') $('tgAuthT').textContent = 'Log in to ' + C.SITE_NAME; }
  f.Ts.hidden = !(C.TURNSTILE_SITE_KEY && (m === 'in' || m === 'up' || m === 'add' || m === 'forgot' || m === 'sent'));
  if (m === 'sent') { f.SentT.innerHTML = 'We sent a confirmation link to <b>' + esc(pendingEmail) + '</b>. Open it to activate your account, then you are logged in automatically. Check your spam folder if you do not see it.'; f.Sent.appendChild(f.Ts); f.Sent.appendChild(f.Resend); f.Resend.hidden = false; f.Sent.appendChild(f.Msg); }
  else { f.Form.insertBefore(f.Ts, f.Legal); f.Form.insertBefore(f.Msg, f.Submit); f.Form.appendChild(f.Resend); }
  if (emailOff) $('tgGLegal').after(f.Msg);
  f.Switch.innerHTML = (social && !C.EMAIL_LOGIN) ? '' : m === 'up' ? 'Already have an account? <button type="button" class="tg-link" data-m="in">Log in</button>'
    : (m === 'in' || m === 'add') ? 'New to ' + esc(C.SITE_NAME) + '? <button type="button" class="tg-link" data-m="up">Create an account</button>'
    : (m === 'forgot' || m === 'sent') ? '<button type="button" class="tg-link" data-m="in">Back to log in</button>' : '';
  msg('');
  drawSaved();
  if (gOn) renderGoogle();
  if (!f.Ts.hidden) renderTurnstile();
  setTimeout(function () { var el = m === 'up' ? f.Name : (m === 'reset' || m === 'pw') ? f.Pass : f.Email; if (el && !el.closest('[hidden]') && !el.value) el.focus(); }, 60);
}
function msg(t, ok) { f.Msg.hidden = !t; f.Msg.className = 'tg-msg' + (ok ? ' ok' : ''); f.Msg.textContent = t || ''; }
function setBusy(on) {
  busy = on; f.Submit.disabled = on; f.Resend.disabled = on; f.Submit.classList.toggle('busy', on); f.GWrap.classList.toggle('busy', on);
  f.Saved.querySelectorAll('button').forEach(function (b) { b.disabled = on; });
}
function drawSaved() {
  var list = (mode === 'in' || mode === 'add') ? accounts().filter(function (a) { return a.rt && (!user || a.id !== user.id); }) : [];
  f.Saved.hidden = !list.length;
  f.Saved.innerHTML = list.length ? '<small>Continue as</small>' + list.map(function (a) {
    return '<div class="tg-srow"><button type="button" class="tg-sacc" data-switch="' + esc(a.id) + '">' + avatar(a.avatar, a.name) + '<span><b>' + esc(a.name) + '</b><em>' + esc(a.email) + '</em></span></button><button type="button" class="tg-sx" data-forget="' + esc(a.id) + '" aria-label="Remove ' + esc(a.email) + ' from this list">' + ICON.close + '</button></div>';
  }).join('') : '';
}
function openDialog(m, note) {
  buildDialog();
  if (!sb) { m = m || 'in'; note = 'Login is not available right now. Please reload the page and try again.'; }
  if (m === 'add' && !user) m = 'in';
  f.Note.hidden = !note; f.Note.textContent = note || '';
  f.Pass.value = f.Pass2.value = ''; f.Pass.type = f.Pass2.type = 'password'; f.Eye.innerHTML = ICON.eye;
  if ((m === 'in' || m === 'add' || m === 'up') && pendingEmail && !f.Email.value) f.Email.value = pendingEmail;
  if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
  setMode(m || 'in');
}
function closeDialog() { if (!dlg || busy) return; if (dlg.close) dlg.close(); else dlg.removeAttribute('open'); }

/* ---------- Cloudflare Turnstile ---------- */
var tsId = null;
async function renderTurnstile() {
  if (!C.TURNSTILE_SITE_KEY || tsId !== null) return;
  try {
    await loadScript('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit');
    for (var i = 0; i < 50 && !window.turnstile; i++) await new Promise(function (r) { setTimeout(r, 100); });
    if (tsId !== null) return;
    tsId = turnstile.render(f.Ts, { sitekey: C.TURNSTILE_SITE_KEY, theme: dark() ? 'dark' : 'light', size: 'flexible', appearance: 'interaction-only', 'refresh-expired': 'auto' });
  } catch (e) { tsId = null; }
}
async function captcha() {
  if (!C.TURNSTILE_SITE_KEY) return undefined;
  await renderTurnstile();
  for (var i = 0; i < 40; i++) {   // the check usually finishes by itself in a second or two
    var t = window.turnstile && tsId !== null ? turnstile.getResponse(tsId) : '';
    if (t) return t;
    await new Promise(function (r) { setTimeout(r, 250); });
  }
  throw new Error('Please complete the security check above, then try again.');
}
function resetCaptcha() { try { if (window.turnstile && tsId !== null) turnstile.reset(tsId); } catch (e) {} }

/* ---------- Google (Google Identity Services + signInWithIdToken with a nonce) ---------- */
var rawNonce = '';
async function renderGoogle() {
  var box = $('tgGoogle'); if (!box) return;
  try {
    await loadScript('https://accounts.google.com/gsi/client');
    for (var i = 0; i < 50 && !(window.google && google.accounts && google.accounts.id); i++) await new Promise(function (r) { setTimeout(r, 100); });
    rawNonce = rnd(32);
    var hashed = await sha256(rawNonce);   // Google gets the hashed nonce, Supabase gets the raw one
    google.accounts.id.initialize({ client_id: C.GOOGLE_CLIENT_ID, callback: onGoogle, nonce: hashed, auto_select: false, cancel_on_tap_outside: true, itp_support: true });
    box.innerHTML = '';
    var w = Math.max(220, Math.min(400, Math.floor(f.GWrap.clientWidth || 320)));
    google.accounts.id.renderButton(box, { type: 'standard', theme: dark() ? 'filled_black' : 'outline', size: 'large', text: 'continue_with', shape: 'pill', logo_alignment: 'center', width: w });
  } catch (e) {
    box.innerHTML = '<p class="tg-gerr">The Google button could not load. Check your internet connection, turn off any blocker for this page, then reload.</p>';
  }
}
async function onGoogle(resp) {
  if (busy) return; msg(''); setBusy(true);
  try {
    var tok = await captcha();
    justSignedIn = true;
    var r = await sb.auth.signInWithIdToken({ provider: 'google', token: resp.credential, nonce: rawNonce, options: tok ? { captchaToken: tok } : undefined });
    if (r.error) throw r.error;
  } catch (e) { justSignedIn = false; msg(errMsg(e)); setBusy(false); resetCaptcha(); renderGoogle(); return; }
  setBusy(false); resetCaptcha();
}

/* ---------- email + password ---------- */
var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
async function submit() {
  if (busy) return; msg('');
  if (!sb) { msg('Login is not set up yet.'); return; }
  var email = f.Email.value.trim().toLowerCase(), pass = f.Pass.value, name = f.Name.value.trim().replace(/\s+/g, ' ');
  if ((mode === 'in' || mode === 'add' || mode === 'up' || mode === 'forgot') && !EMAIL_RE.test(email)) { msg('Please enter a valid email address.'); f.Email.focus(); return; }
  if (mode === 'up' && name.length < 2) { msg('Please enter your full name.'); f.Name.focus(); return; }
  if ((mode === 'in' || mode === 'add') && !pass) { msg('Please enter your password.'); f.Pass.focus(); return; }
  if ((mode === 'up' || mode === 'reset' || mode === 'pw') && pass.length < 8) { msg('The password must have at least 8 characters.'); f.Pass.focus(); return; }
  if ((mode === 'reset' || mode === 'pw') && pass !== f.Pass2.value) { msg('The two passwords are not the same.'); f.Pass2.focus(); return; }
  if (!navigator.onLine) { msg(errMsg({ message: 'Failed to fetch' })); return; }
  setBusy(true);
  try {
    var tok, r;
    if (mode === 'in' || mode === 'add') {
      tok = await captcha(); justSignedIn = true; pendingEmail = email;
      r = await sb.auth.signInWithPassword({ email: email, password: pass, options: tok ? { captchaToken: tok } : undefined });
      if (r.error) { justSignedIn = false; if (r.error.code === 'email_not_confirmed' || /not confirmed/i.test(r.error.message)) f.Resend.hidden = false; throw r.error; }
    } else if (mode === 'up') {
      tok = await captcha();
      r = await sb.auth.signUp({ email: email, password: pass, options: { data: { full_name: name }, emailRedirectTo: C.SITE_URL, captchaToken: tok } });
      if (r.error) throw r.error;
      pendingEmail = email;
      if (r.data.user && Array.isArray(r.data.user.identities) && r.data.user.identities.length === 0) throw { code: 'user_already_exists' };
      if (r.data.session) { justSignedIn = true; }   // email confirmation is off: already logged in
      else { setBusy(false); resetCaptcha(); setMode('sent'); msg('Email sent. The link works once.', true); return; }
    } else if (mode === 'forgot') {
      tok = await captcha();
      r = await sb.auth.resetPasswordForEmail(email, { redirectTo: C.SITE_URL, captchaToken: tok });
      if (r.error) throw r.error;
      msg('If an account exists for ' + email + ', a reset link is on its way. Check your inbox and spam folder.', true);
    } else if (mode === 'reset' || mode === 'pw') {
      r = await sb.auth.updateUser({ password: pass });
      if (r.error) throw r.error;
      setBusy(false); closeDialog(); toast(mode === 'reset' ? 'Password changed. You are logged in.' : 'Password saved.'); return;
    }
  } catch (e) { msg(errMsg(e)); }
  setBusy(false); resetCaptcha();
}
async function resend() {
  if (busy) return; var email = (mode === 'sent' ? pendingEmail : f.Email.value.trim().toLowerCase());
  if (!EMAIL_RE.test(email)) { msg('Please enter your email address first.'); return; }
  setBusy(true);
  try {
    var tok = await captcha();
    var r = await sb.auth.resend({ type: 'signup', email: email, options: { emailRedirectTo: C.SITE_URL, captchaToken: tok } });
    if (r.error) throw r.error;
    msg('A new confirmation email is on its way to ' + email + '.', true);
  } catch (e) { msg(errMsg(e)); }
  setBusy(false); resetCaptcha();
}

/* =====================================================================
   Account button + menu (in the header)
   ===================================================================== */
var acctBox, menuOpen = false;
function renderAcct() {
  acctBox = acctBox || $('tgAcct'); if (!acctBox) return;
  var nav = $('tgAdminNav'); if (nav) nav.hidden = !admin;
  if (!user) {
    acctBox.innerHTML = '<button type="button" class="btn p tg-loginbtn" id="tgLogin">' + ICON.login + '<span>Log in</span></button>';
    $('tgLogin').onclick = function () { openDialog('in'); };
    menuOpen = false; return;
  }
  var p = profile || {}, nm = nameOf(p, user), pv = provOf(user, p);
  var others = accounts().filter(function (a) { return a.id !== user.id && a.rt; });
  acctBox.innerHTML =
    '<button type="button" class="tg-acbtn" id="tgAcBtn" aria-haspopup="true" aria-expanded="false" aria-controls="tgMenu" title="' + esc(user.email) + '">' + avatar(p.avatar_url, nm, 'sm') + '<span class="tg-acl">Account</span>' + ICON.down + '</button>' +
    '<div class="tg-menu" id="tgMenu" hidden>' +
      '<div class="tg-mh">' +
        '<div class="tg-avwrap">' + avatar(p.avatar_url, nm, 'lg') + '<button type="button" class="tg-pen" data-a="photo" aria-label="Change profile photo" title="Change photo">' + ICON.pen + '</button></div>' +
        '<div class="tg-mid"><b>' + esc(nm) + '</b><span>' + esc(user.email) + '</span><span class="tg-joined">Joined ' + esc(fmtDateTime(user.created_at || p.created_at)) + '</span><em class="tg-prov ' + (pv === 'Google' ? 'g' : 'e') + '">' + pv + '</em></div>' +
      '</div>' +
      '<dl class="tg-facts"><div><dt>Plan</dt><dd>' + esc((p.plan || 'free').replace(/^./, function (c) { return c.toUpperCase(); })) + '</dd></div><div><dt>Member since</dt><dd>' + fmtDate(p.created_at || user.created_at) + '</dd></div><div><dt>Last login</dt><dd title="' + esc(p.prev_login ? new Date(p.prev_login).toLocaleString() : '') + '">' + (p.prev_login ? ago(p.prev_login) : 'This is your first') + '</dd></div></dl>' +
      '<div class="tg-mlist">' +
        '<button type="button" data-a="profile">' + ICON.user + 'Edit profile</button>' +
        ((C.EMAIL_LOGIN || hasPassword(user)) ? '<button type="button" data-a="pw">' + ICON.key + (hasPassword(user) ? 'Change password' : 'Set a password') + '</button>' : '') +
        (admin ? '<button type="button" data-a="admin">' + ICON.chart + 'Admin dashboard</button>' : '') +
      '</div>' +
      '<div class="tg-msw"><small>' + (others.length ? 'Switch account' : 'Accounts') + '</small>' +
        others.map(function (a) {
          return '<div class="tg-srow"><button type="button" class="tg-sacc" data-switch="' + esc(a.id) + '">' + avatar(a.avatar, a.name, 'sm') + '<span><b>' + esc(a.name) + '</b><em>' + esc(a.email) + '</em></span></button><button type="button" class="tg-sx" data-forget="' + esc(a.id) + '" aria-label="Remove ' + esc(a.email) + ' from this list" title="Remove from list">' + ICON.close + '</button></div>';
        }).join('') +
        '<button type="button" class="tg-add" data-a="add">' + ICON.plus + 'Add another account</button>' +
      '</div>' +
      '<button type="button" class="tg-out" data-a="logout">' + ICON.out + 'Log out</button>' +
    '</div>';
  $('tgAcBtn').onclick = function (e) { e.stopPropagation(); toggleMenu(); };
  $('tgMenu').onclick = menuClick;
  if (menuOpen) toggleMenu(true);
}
function toggleMenu(force) {
  var m = $('tgMenu'), b = $('tgAcBtn'); if (!m || !b) return;
  menuOpen = force === undefined ? m.hidden : force;
  m.hidden = !menuOpen; b.setAttribute('aria-expanded', menuOpen ? 'true' : 'false');
  if (menuOpen) { var first = m.querySelector('button[data-a="profile"]'); if (first && force === undefined) first.focus(); }
}
document.addEventListener('click', function (e) { if (menuOpen && acctBox && !acctBox.contains(e.target)) toggleMenu(false); });
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && menuOpen) { toggleMenu(false); var b = $('tgAcBtn'); if (b) b.focus(); }
});
document.addEventListener('focusin', function (e) { if (menuOpen && acctBox && !acctBox.contains(e.target)) toggleMenu(false); });
function menuClick(e) {
  var x = e.target.closest('[data-forget]'); if (x) { e.stopPropagation(); forgetAccount(x.getAttribute('data-forget')); renderAcct(); toggleMenu(true); return; }
  var s = e.target.closest('[data-switch]'); if (s) { toggleMenu(false); switchTo(s.getAttribute('data-switch')); return; }
  var b = e.target.closest('[data-a]'); if (!b) return; var a = b.getAttribute('data-a');
  if (a === 'photo') { pickPhoto(); return; }
  toggleMenu(false);
  if (a === 'profile') openProfile();
  else if (a === 'pw') openDialog('pw');
  else if (a === 'add') openDialog('add');
  else if (a === 'admin') location.hash = '#admin';
  else if (a === 'logout') logout();
}

/* ---------- switch / log out ---------- */
async function switchTo(id) {
  var a = accounts().filter(function (x) { return x.id === id; })[0]; if (!a || !sb) return;
  if (user && a.id === user.id) return;
  if (!a.rt) { pendingEmail = a.email; openDialog('in', 'The saved login for ' + a.email + ' has expired. Please log in again.'); if (f.Email) f.Email.value = a.email; return; }
  if (dlg && dlg.open) setBusy(true);
  // try the saved login in a separate client, so a failure cannot end the current session
  var r;
  try {
    r = await tempClient().auth.refreshSession({ refresh_token: a.rt });
    if (!r.error && r.data && r.data.session) r = await sb.auth.setSession({ access_token: r.data.session.access_token, refresh_token: r.data.session.refresh_token });
  } catch (e) { r = { error: { name: 'AuthRetryableFetchError' } }; }
  if (dlg && dlg.open) setBusy(false);
  if (r.error && r.error.name === 'AuthRetryableFetchError') { toast('No connection. Try switching again.'); return; }
  if (r.error || !r.data || !r.data.session) {
    var acc = accounts(); acc.forEach(function (x) { if (x.id === id) delete x.rt; }); setAccounts(acc.filter(function (x) { return x.id !== id; }));
    pendingEmail = a.email; f.Email && (f.Email.value = a.email);
    openDialog('in', 'The saved login for ' + a.email + ' has expired. Please log in again.');
    return;
  }
  if (dlg && dlg.open) { busy = false; closeDialog(); }
  toast('Switched to ' + a.email);
}
async function logout() {
  if (!sb) return; var id = user && user.id;
  try { await sb.auth.signOut({ scope: 'local' }); } catch (e) {}
  settleLegacy(); resetKeys();
  var others = accounts();
  setAccounts([]);   // logging out ends every login saved in this browser (the current account and the ones added for switching)
  try { if (window.RZClearKeys) window.RZClearKeys(id); } catch (e) {}
  cloudUid = null; ls(OWN_KEY, null);
  toast('You are logged out.');
  await revoke(others);
}

/* =====================================================================
   API keys: saved in the account (encrypted on the server), held only in memory here
   ===================================================================== */
var keySeq = 0, keyAt = 0, keySynced = null, keyState = 'idle', keyBusy = null, keyNoted = {}, keyRetries = 0, keyTimer = 0;
/* Old plain-text keys left in this browser. Nothing in localStorage proves who a key belongs to, so they are NEVER
   used, imported or synced. The person can save a backup or delete them; typing a key into API Keys proves possession. */
var LEG = 'tg-legacy-keys', LEG_DAYS = 30;
function lsJson(k) { try { var v = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
function lsSave(k, list) { try { if (list.length) localStorage.setItem(k, JSON.stringify(list)); else localStorage.removeItem(k); return true; } catch (e) { return false; } }
function keyOf(x) { return typeof x === 'string' ? x.trim() : (x && typeof x.k === 'string' ? x.k.trim() : ''); }
// Collect every old location into one place. "hint" only limits who is offered the backup; it is not proof of ownership.
function settleLegacy() {
  var owner = ls(OWN_KEY), names = [], found = [], used = [];
  try { for (var i = 0; i < localStorage.length; i++) names.push(localStorage.key(i)); } catch (e) { return; }
  function take(kind, x, hint) {
    var key = keyOf(x); if (key) found.push({ kind: kind, provider: kind === 'ai' ? ((x && x.p) || guessAi(key)) : '', key: key, hint: hint });
  }
  names.forEach(function (n) {
    var m;
    if (n === 'rz-key') { var one = null; try { one = localStorage.getItem(n); } catch (e) {} take('ai', one, owner || null); }
    else if (n === 'rz-keys') lsJson(n).forEach(function (x) { take('ai', x, owner || null); });
    else if (n === 'tg-apify-keys') lsJson(n).forEach(function (x) { take('apify', x, owner || null); });
    else if ((m = /^rz-keys-u-(.+)$/.exec(n))) lsJson(n).forEach(function (x) { take('ai', x, m[1]); });
    else if ((m = /^tg-apify-keys-u-(.+)$/.exec(n))) lsJson(n).forEach(function (x) { take('apify', x, m[1]); });
    else if (n === 'tg-unowned-keys') lsJson(n).forEach(function (x) { if (x) take(x.kind === 'apify' ? 'apify' : 'ai', x.item, null); });
    else return;
    used.push(n);
  });
  var seen = {}, all = lsJson(LEG).concat(found).filter(function (e) {
    if (!e || !e.key || (e.due && e.due < Date.now())) return false;   // notice period over
    var id = e.kind + ' ' + e.hint + ' ' + e.key; if (seen[id]) return false; seen[id] = 1; return true;
  });
  if (lsSave(LEG, all)) used.forEach(function (n) { try { localStorage.removeItem(n); } catch (e) {} });   // only after the copy is written
}
function legMine() { var uid = user && user.id; return uid ? lsJson(LEG).filter(function (e) { return !e.hint || e.hint === uid; }) : []; }
function legDrop(match) { lsSave(LEG, lsJson(LEG).filter(function (e) { return !match(e); })); renderLegacy(); }
function legSeen() {   // the person has been shown the notice: start the clock
  var uid = user && user.id; if (!uid) return;
  lsSave(LEG, lsJson(LEG).map(function (e) { if ((!e.hint || e.hint === uid) && !e.due) e.due = Date.now() + LEG_DAYS * 86400000; return e; }));
  renderLegacy();
}
function legBackup() {
  var text = 'Tagvio: old API keys from this browser. Keep this file private and delete it after use.\r\n\r\n' +
    legMine().map(function (e) { return (e.kind === 'apify' ? 'Apify' : e.provider) + ': ' + e.key; }).join('\r\n') + '\r\n';
  var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = 'tagvio-old-api-keys.txt'; document.body.appendChild(a); a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
}
function renderLegacy() {
  var list = legMine();
  ['klist', 'fzKlist'].forEach(function (id) {
    var at = document.getElementById(id); if (!at) return;
    var box = document.getElementById(id + 'Old'); if (box) box.remove();
    if (!list.length) return;
    box = document.createElement('div'); box.id = id + 'Old'; box.setAttribute('role', 'note'); box.style.cssText = 'margin:10px 0;font-size:13px';
    var p = document.createElement('p'), due = Math.min.apply(null, list.map(function (e) { return e.due || Infinity; }));
    p.textContent = 'This browser still holds ' + list.length + ' old API key(s). Tagvio cannot confirm whose they are, so they are not used or synced. ' +
      'If they are yours, save a backup and add each key here.' + (due < Infinity ? ' They will be deleted from this browser on ' + new Date(due).toLocaleDateString() + '.' : '');
    box.appendChild(p);
    [['Save backup file', legBackup], ['Delete old keys', function () {
      if (confirm('Delete the old keys from this browser? Save a backup first if you still need them.')) legDrop(function (e) { return !e.hint || e.hint === (user && user.id); });
    }]].forEach(function (b) {
      var el = document.createElement('button'); el.type = 'button'; el.className = 'btn sm'; el.textContent = b[0]; el.style.marginRight = '8px'; el.onclick = b[1]; box.appendChild(el);
    });
    at.parentNode.insertBefore(box, at);
  });
}
document.addEventListener('click', function (e) { if (e.target && e.target.closest && e.target.closest('#apiBtn,#fzKeyBtn')) legSeen(); });
var REMOVED = 'open' + 'ai';   // service no longer offered: its old saved keys are ignored
function guessAi(k) { return /^sk-or-/.test(k) ? 'openrouter' : /^gsk_/.test(k) ? 'groq' : /^xai-/.test(k) ? 'xai' : /^sk-/.test(k) ? 'openai' : 'gemini'; }
function keyItems(ai, apify) {
  var out = [], seen = {};
  function push(kind, provider, key) {
    if (!key || seen[kind + key]) return;
    if (provider === REMOVED) return;
    seen[kind + key] = 1; out.push({ kind: kind, provider: provider, key: key });
  }
  ai.forEach(function (x) { push('ai', (x && x.p) || guessAi(keyOf(x)), keyOf(x)); });
  apify.forEach(function (x) { push('apify', '', keyOf(x)); });
  return out;
}
function setKeyState(s) { keyState = s; window.dispatchEvent(new CustomEvent('tg:keys-state', { detail: { state: s } })); }
function publishKeys(uid, keys, unreadable, synced) {
  setKeyState(synced ? 'ok' : 'failed');
  window.dispatchEvent(new CustomEvent('tg:keys', { detail: { uid: uid, keys: keys, unreadable: unreadable || [], synced: synced } }));
}
function resetKeys() { setTimeout(renderLegacy, 0); keySynced = null; keyNoted = {}; keyRetries = 0; keyBusy = null; clearTimeout(keyTimer); setKeyState('idle'); }
function note(id, text) { if (keyNoted[id]) return; keyNoted[id] = 1; toast(text); }
function keyError(kind, text) { var e = new Error(text); e.kind = kind; return e; }
async function classify(err) {
  var res = err && err.context, status = res && res.status, code = '';
  if (status) { try { code = (await res.clone().json()).code || ''; } catch (e) {} }
  if (!status) return keyError('network', 'No connection to the server. Check your internet and try again.');
  if (status === 401) return keyError('unauthorized', 'Your session has expired. Please log in again.');
  if (status === 403 && code === 'blocked') return keyError('blocked', 'This account is blocked.');
  if (status === 429) return keyError('rate', 'Too many requests. Wait a minute, then try again.');
  if (status === 404 || code === 'not_configured') return keyError('setup', 'Key storage is not set up on the server yet.');
  return keyError('server', 'The server could not reach your saved keys. Try again shortly.');
}
async function invokeKeys(body) {
  try { return await sb.functions.invoke('api-keys', { body: body }); } catch (e) { return { error: e }; }
}
async function keyCall(body) {
  var uid = user && user.id, seq = ++keySeq;
  if (!sb || !uid) throw keyError('unauthorized', 'Please log in first.');
  var r = await invokeKeys(body);
  if (r.error) {
    var err = await classify(r.error);
    if (err.kind === 'unauthorized') {   // refresh the session once, then retry
      var f = await sb.auth.refreshSession();
      if (!f.error && f.data && f.data.session) { r = await invokeKeys(body); err = r.error ? await classify(r.error) : null; }
      else if (f.error && f.error.name === 'AuthRetryableFetchError') err = keyError('network', 'No connection to the server. Check your internet and try again.');
      else { try { await sb.auth.signOut({ scope: 'local' }); } catch (e) {} }
    }
    if (err && err.kind === 'blocked') { toast(err.message); try { await sb.auth.signOut({ scope: 'local' }); } catch (e) {} }
    if (err) throw err;
  }
  if (!r.data || !Array.isArray(r.data.keys)) throw keyError('server', 'The server sent an unexpected answer.');
  var retired = r.data.keys.filter(function (k) { return k.provider === REMOVED; }).map(function (k) { return { id: k.id, kind: 'ai', provider: k.provider, retired: true }; });
  r.data.keys = r.data.keys.filter(function (k) { return k.provider !== REMOVED; });
  r.data.unreadable = (r.data.unreadable || []).concat(retired);
  if (!user || user.id !== uid) throw keyError('changed', 'The account changed. Please try again.');
  keySynced = uid; keyAt = Date.now();
  var stored = {}; r.data.keys.forEach(function (k) { stored[k.kind + ' ' + k.key] = 1; });
  legDrop(function (e) { return (!e.hint || e.hint === uid) && !!stored[e.kind + ' ' + e.key]; });
  if (seq === keySeq) publishKeys(uid, r.data.keys, r.data.unreadable, true);
  var lost = r.data.unreadable.filter(function (u) { return !u.retired; }).length;
  if (lost) note('unreadable', lost + ' saved key(s) can no longer be read. Add them again in API Keys.');
  return r.data;
}
// Remove old unencrypted copies, but only the keys for which drop(kind, key) is true. Returns false if a copy could not be cleared.
async function cleanOld(uid, drop) {
  try {
    var q = await sb.from('user_data').select('ai_keys,apify_keys').eq('user_id', uid).maybeSingle();
    if (q.error) return false;
    var patch = {};
    [['ai_keys', 'ai'], ['apify_keys', 'apify']].forEach(function (p) {
      var cur = q.data && Array.isArray(q.data[p[0]]) ? q.data[p[0]] : [];
      var rest = cur.filter(function (x) { return !drop(p[1], keyOf(x)); });
      if (rest.length !== cur.length) patch[p[0]] = rest;
    });
    if (Object.keys(patch).length) {
      var w = await sb.from('user_data').update(patch).eq('user_id', uid).select('user_id');
      if (w.error || !w.data || !w.data.length) return false;
    }
  } catch (e) { return false; }
  return true;
}
function cleanupFailed(uid) {
  note('cleanup', 'Your keys are saved, but an old unencrypted copy could not be removed yet. It will be tried again.');
  if (keyRetries++ < 3) { clearTimeout(keyTimer); keyTimer = setTimeout(function () { if (user && user.id === uid) syncKeys(); }, 60000); }
}
function syncKeys() {
  if (!keyBusy) keyBusy = doSync().finally(function () { keyBusy = null; });
  return keyBusy;
}
async function doSync() {
  setTimeout(function () { renderLegacy(); if (legMine().length) note('old', 'Old API keys are stored in this browser. Open API Keys to save a backup or delete them.'); }, 0);
  var uid = user && user.id; if (!sb || !uid) return;
  keyAt = Date.now();
  if (keySynced !== uid) setKeyState('loading');
  var old = null;
  try { var q = await sb.from('user_data').select('ai_keys,apify_keys').eq('user_id', uid).maybeSingle(); old = q.error ? null : q.data; } catch (e) {}
  if (!user || user.id !== uid) return;
  // only the account's own database row (protected by RLS) is imported; keys lying in the browser never are
  var items = keyItems((old && Array.isArray(old.ai_keys)) ? old.ai_keys : [], (old && Array.isArray(old.apify_keys)) ? old.apify_keys : []);
  var batch = items.slice(0, 40);
  try {
    var d = await keyCall(batch.length ? { op: 'import', items: batch } : { op: 'list' });
    // a copy may go only when the server has confirmed that key (read back from the database, or removed earlier by the user)
    var have = {}, done = {}, kept = 0;
    d.keys.forEach(function (k) { have[k.kind + ' ' + k.key] = 1; });
    batch.forEach(function (x, i) {
      var s = (d.results || [])[i];
      if (s === 'deleted' || ((s === 'stored' || s === 'exists') && have[x.kind + ' ' + x.key])) done[x.kind + ' ' + x.key] = 1; else kept++;
    });
    if (Object.keys(done).length && !(await cleanOld(uid, function (kind, key) { return !!done[kind + ' ' + key]; }))) cleanupFailed(uid);
    if (kept) note('kept', kept + ' old key(s) could not be imported (limit is 5 of each type, or the key is not valid). They are still kept in your account\'s old storage.');
  } catch (e) {
    // not reachable: keys already in the account's old column keep working for this visit
    if (user && user.id === uid && keySynced !== uid) {
      if (e.kind === 'unauthorized' || e.kind === 'blocked') setKeyState('idle');
      else publishKeys(uid, items.map(function (x) { return { id: null, kind: x.kind, provider: x.provider, key: x.key }; }), [], false);
      note('sync', e.message || 'Your saved keys could not be loaded.');
    }
  }
}
async function addApiKey(kind, provider, key) {
  var d = await keyCall({ op: 'add', items: [{ kind: kind, provider: provider, key: key }] });
  var s = (d.results || [])[0];
  if (s === 'limit') throw keyError('limit', 'You can save up to 5 keys. Remove one to add another.');
  if (s !== 'stored' && s !== 'exists') throw keyError('invalid', 'That key was not accepted.');
  // typing a key proves you hold it, so a set-aside copy of it can go
  legDrop(function (e) { return e.kind === kind && e.key === key; });
}
async function removeApiKey(id, kind, key) {
  if (!id) throw keyError('network', 'Your keys are not synced yet. Reload the page and try again.');
  var uid = user && user.id;
  await keyCall({ op: 'remove', id: id });
  if (key) legDrop(function (e) { return (!e.hint || e.hint === uid) && e.kind === kind && e.key === key; });
  if (key && !(await cleanOld(uid, function (k, v) { return k === kind && v === key; }))) cleanupFailed(uid);
}
// pick up keys added or removed on another device
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'visible' && user && Date.now() - keyAt > 30000) syncKeys();
});

/* =====================================================================
   Edit profile (name + photo)
   ===================================================================== */
var pdlg, photoInput;
function pickPhoto() {
  if (!photoInput) {
    photoInput = document.createElement('input'); photoInput.type = 'file'; photoInput.accept = 'image/jpeg,image/png,image/webp'; photoInput.hidden = true;
    photoInput.onchange = function () { var file = photoInput.files[0]; photoInput.value = ''; if (file) uploadPhoto(file); };
    document.body.appendChild(photoInput);
  }
  photoInput.click();
}
function ourPath(url) { var m = String(url || '').match(/\/storage\/v1\/object\/public\/avatars\/(.+)$/); return m ? decodeURIComponent(m[1].split('?')[0]) : null; }
async function uploadPhoto(file) {
  var pm = function (t, ok) { var e = $('tgPMsg'); if (e) { e.hidden = !t; e.className = 'tg-msg' + (ok ? ' ok' : ''); e.textContent = t || ''; } else if (t) toast(t); };
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { pm('Please choose a JPG, PNG or WebP image.'); return; }
  if (file.size > 2 * 1024 * 1024) { pm('This image is larger than 2 MB. Please choose a smaller one.'); return; }
  setPBusy(true); pm('');
  try {
    var ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
    var path = user.id + '/avatar-' + Date.now() + '.' + ext;
    var up = await sb.storage.from('avatars').upload(path, file, { cacheControl: '3600', upsert: false, contentType: file.type });
    if (up.error) throw up.error;
    var url = sb.storage.from('avatars').getPublicUrl(path).data.publicUrl;
    var old = profile && profile.avatar_url;
    var r = await sb.from('profiles').update({ avatar_url: url }).eq('id', user.id);
    if (r.error) throw r.error;
    if (ourPath(old)) sb.storage.from('avatars').remove([ourPath(old)]);
    profile.avatar_url = url; afterProfileChange(); pm('Photo updated.', true);
  } catch (e) { pm(errMsg(e)); }
  setPBusy(false);
}
async function removePhoto() {
  var old = profile && profile.avatar_url; if (!old) return; setPBusy(true);
  try {
    var r = await sb.from('profiles').update({ avatar_url: null }).eq('id', user.id); if (r.error) throw r.error;
    if (ourPath(old)) await sb.storage.from('avatars').remove([ourPath(old)]);
    profile.avatar_url = null; afterProfileChange();
  } catch (e) { var m = $('tgPMsg'); if (m) { m.hidden = false; m.className = 'tg-msg'; m.textContent = errMsg(e); } }
  setPBusy(false);
}
function afterProfileChange() {
  var s = accounts(); s.forEach(function (a) { if (a.id === user.id) { a.name = nameOf(profile, user); a.avatar = profile.avatar_url || ''; } }); setAccounts(s);
  renderAcct(); if (pdlg && pdlg.open) drawProfile();
}
function setPBusy(on) { if (!pdlg) return; pdlg.classList.toggle('busy', on); pdlg.querySelectorAll('button,input').forEach(function (b) { if (b.id !== 'tgPX') b.disabled = on; }); }
function openProfile() {
  if (!pdlg) {
    pdlg = document.createElement('dialog'); pdlg.id = 'tgProf'; pdlg.className = 'zdlg tg-dlg'; pdlg.setAttribute('aria-labelledby', 'tgProfT');
    document.body.appendChild(pdlg);
    pdlg.addEventListener('click', function (e) {
      if (e.target === pdlg) pdlg.close();
      var b = e.target.closest('[data-p]'); if (!b) return; var a = b.getAttribute('data-p');
      if (a === 'close') pdlg.close(); else if (a === 'pick') pickPhoto(); else if (a === 'remove') removePhoto();
    });
    pdlg.addEventListener('submit', async function (e) {
      e.preventDefault(); var inp = $('tgPName'), v = inp.value.trim().replace(/\s+/g, ' '), m = $('tgPMsg');
      if (v.length < 2) { m.hidden = false; m.className = 'tg-msg'; m.textContent = 'Please enter your name (at least 2 letters).'; inp.focus(); return; }
      setPBusy(true);
      var r = await sb.from('profiles').update({ full_name: v.slice(0, 80) }).eq('id', user.id);
      setPBusy(false);
      if (r.error) { m.hidden = false; m.className = 'tg-msg'; m.textContent = errMsg(r.error); return; }
      profile.full_name = v.slice(0, 80); afterProfileChange(); pdlg.close(); toast('Profile saved.');
    });
  }
  drawProfile(); if (pdlg.showModal) pdlg.showModal(); else pdlg.setAttribute('open', '');
}
function drawProfile() {
  var p = profile || {}, nm = nameOf(p, user), keep = $('tgPName') ? $('tgPName').value : null;
  pdlg.innerHTML =
    '<form class="card tg-card" novalidate>' +
      '<button type="button" class="icon tg-x" id="tgPX" data-p="close" aria-label="Close">' + ICON.close + '</button>' +
      '<div class="tg-head"><h2 id="tgProfT">Edit profile</h2><p class="tg-sub">Your name and photo show in your account menu.</p></div>' +
      '<div class="tg-pphoto"><div class="tg-avwrap">' + avatar(p.avatar_url, nm, 'xl') + '<button type="button" class="tg-pen" data-p="pick" aria-label="Change profile photo">' + ICON.pen + '</button></div>' +
        '<div class="tg-pbtns"><button type="button" class="btn sm" data-p="pick">Upload photo</button>' + (p.avatar_url ? '<button type="button" class="btn sm dg" data-p="remove">Remove photo</button>' : '') + '<small>JPG, PNG or WebP, up to 2 MB.</small></div></div>' +
      '<div class="tg-f"><label for="tgPName">Full name</label><input type="text" id="tgPName" maxlength="80" autocomplete="name" value="' + esc(keep != null ? keep : (p.full_name || '')) + '"></div>' +
      '<div class="tg-f"><label>Email</label><input type="text" value="' + esc(user.email) + '" readonly disabled></div>' +
      '<div class="tg-msg" id="tgPMsg" role="alert" hidden></div>' +
      '<div class="tg-row2"><button type="button" class="btn" data-p="close">Cancel</button><button type="submit" class="btn p">Save</button></div>' +
    '</form>';
}

/* =====================================================================
   Session handling
   ===================================================================== */
async function loadProfile() {
  var r = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
  profile = (r && r.data) || { id: user.id, email: user.email, full_name: nameOf(null, user), avatar_url: user.user_metadata && (user.user_metadata.avatar_url || user.user_metadata.picture), plan: 'free', created_at: user.created_at };
}
async function checkAdmin() {
  var r = await sb.rpc('is_admin'); admin = !r.error && r.data === true;
  if (admin) ls(ADM_KEY, '1'); else ls(ADM_KEY, null);
}
async function onAuth(ev, s) {
  if (ev === 'PASSWORD_RECOVERY') { user = s && s.user; openDialog('reset'); }
  user = (s && s.user) || null;
  if (user) {
    if (!isolate(user.id)) return;
    H.classList.add('rz-in');
    if (user.id !== lastUid || ev === 'USER_UPDATED') {
      var isNew = user.id !== lastUid;
      lastUid = user.id;
      try { await Promise.all([loadProfile(), checkAdmin()]); } catch (e) { admin = false; }
      if (isNew) { resetKeys(); syncKeys(); pullCloud(); signupCountry(); saveCountry(); }
      if (justSignedIn && (ev === 'SIGNED_IN' || ev === 'TOKEN_REFRESHED' || ev === 'INITIAL_SESSION')) {
        justSignedIn = false;
        toast(profile && profile.prev_login ? 'Welcome back, ' + nameOf(profile, user).split(' ')[0] + '!' : 'Welcome to ' + C.SITE_NAME + '!');
        if (dlg && dlg.open && mode !== 'reset') { busy = false; closeDialog(); }
      }
      touch(true);
    }
    saveAccount(s);
  } else {
    var gone = lastUid;
    lastUid = null; profile = null; admin = false; cloudUid = null; H.classList.remove('rz-in');
    if (gone) {   // wipe keys and private data from this page
      settleLegacy(); resetKeys();
      var saved = accounts().filter(function (x) { return x.id !== gone; });
      setAccounts([]); revoke(saved);   // a session that ended by itself also ends the saved logins of this tab
      try { if (window.RZClearKeys) window.RZClearKeys(gone); } catch (e) {}
    }
  }
  renderAcct();
  joinPresence();
  if (!ready) { ready = true; track(); }
  window.dispatchEvent(new CustomEvent('tg:auth', { detail: { user: user, admin: admin } }));
  if (admin && location.hash === '#admin' && !window.TGAdmin) loadAdmin();   // once admin.js is loaded it reacts to tg:auth by itself
}

/* ---------- one account's data is never used by another ---------- */
var tabUid = null;   // the last account this tab has shown
function isolate(id) {
  var own = ls(OWN_KEY);   // whose data is active in this browser
  // another tab has already switched accounts: this tab still holds the old account in memory, so start it again
  if (tabUid && tabUid !== id && own === id) { location.reload(); return false; }
  try {   // the old shared name history moves, once, to the account that was last used here
    var old = localStorage.getItem('tg-history');
    if (old) {
      var k = 'tg-history-' + (own || id);
      localStorage.removeItem('tg-history');
      if (!localStorage.getItem(k)) { try { localStorage.setItem(k, old); } catch (e) { localStorage.setItem('tg-history', old); } }
    }
  } catch (e) {}
  settleLegacy();   // before the owner changes
  if (own && own !== id) { resetKeys(); if (window.RZClearKeys) { try { window.RZClearKeys(own); } catch (e) {} } }
  ls(OWN_KEY, id); tabUid = id;
  return true;
}

/* ---------- saved data in the account: API keys + Finder scans (any device) ---------- */
var OWN_KEY = 'tg-data-owner', cloudUid = null;
function cloudOn() { return !!(sb && user && cloudUid === user.id); }
async function pullCloud() {
  var uid = user && user.id; if (!uid || !sb) return;
  try {
    var a = await sb.from('user_data').select('ai_keys,apify_keys').eq('user_id', uid).maybeSingle();
    if (a.error) throw a.error;
    var b = await sb.from('finder_scans').select('scan_key,saved_at').eq('user_id', uid);
    if (b.error) throw b.error;
    if (!user || user.id !== uid) return;
    var owner = ls(OWN_KEY);
    cloudUid = uid;
    window.dispatchEvent(new CustomEvent('tg:cloud', { detail: {
      uid: uid, fresh: !a.data, replace: !!owner && owner !== uid, prev: owner || null,
      scans: b.data || []
    } }));
    ls(OWN_KEY, uid);
  } catch (e) { console.warn('[Tagvio] saved account data could not load:', (e && e.message) || e); }
}
function saveData(patch) {
  if (!cloudOn()) return Promise.resolve(false);
  var row = Object.assign({ user_id: user.id, updated_at: new Date().toISOString() }, patch);
  return sb.from('user_data').upsert(row, { onConflict: 'user_id' }).then(function (r) { return !r.error; }, function () { return false; });
}
function scanSave(key, obj) {
  if (!sb || !user || !obj) return Promise.resolve(false);
  return sb.from('finder_scans').upsert({ user_id: user.id, scan_key: key, data: obj, saved_at: new Date(obj.t || Date.now()).toISOString() }, { onConflict: 'user_id,scan_key' })
    .then(function (r) { return !r.error; }, function () { return false; });
}
// rows by scan key; keys with quotes or backslashes are asked for one by one
function byKeys(keys, run) {
  var safe = keys.filter(function (k) { return !/["\\]/.test(k); }), odd = keys.filter(function (k) { return /["\\]/.test(k); });
  var jobs = odd.map(function (k) { return run(function (q) { return q.eq('scan_key', k); }); });
  if (safe.length) jobs.push(run(function (q) { return q.in('scan_key', safe); }));
  return Promise.all(jobs);
}
function scanDel(keys) {
  if (!sb || !user || !keys || !keys.length) return Promise.resolve(false);
  var uid = user.id;
  return byKeys(keys, function (f) { return f(sb.from('finder_scans').delete().eq('user_id', uid)).then(function (r) { return !r.error; }, function () { return false; }); })
    .then(function (a) { return a.every(Boolean); });
}
function scanGet(keys) {
  if (!sb || !user || !keys || !keys.length) return Promise.resolve([]);
  var uid = user.id;
  return byKeys(keys, function (f) { return f(sb.from('finder_scans').select('scan_key,data').eq('user_id', uid)).then(function (r) { return r.error ? [] : (r.data || []); }, function () { return []; }); })
    .then(function (a) { return [].concat.apply([], a); });
}

/* ---------- signup country (saved once for a new account; only admins can see it) ---------- */
function signupCountry() {
  if (!sb || !user || !user.created_at) return;
  var k = 'tg-ctry-' + user.id;
  if (ls(k) || Date.now() - new Date(user.created_at).getTime() > 864e5) return;
  sb.functions.invoke('signup-country', { body: {} }).then(function (r) { if (r && !r.error) ls(k, '1'); }, function () {});
}


/* ---------- country of every user (saved on login, every few days; only admins can see it) ----------
   1st choice: the visitor's real location from Cloudflare (/cdn-cgi/trace, works when the site runs behind Cloudflare)
   2nd choice: the device time zone (Asia/Dhaka -> BD). Needs country.sql in Supabase. */
var TZC = 'Asia/Dhaka:BD,Asia/Kolkata:IN,Asia/Calcutta:IN,Asia/Karachi:PK,Asia/Kathmandu:NP,Asia/Katmandu:NP,Asia/Colombo:LK,Asia/Thimphu:BT,Indian/Maldives:MV,Asia/Kabul:AF,Asia/Tehran:IR,Asia/Baghdad:IQ,Asia/Riyadh:SA,Asia/Dubai:AE,Asia/Muscat:OM,Asia/Qatar:QA,Asia/Bahrain:BH,Asia/Kuwait:KW,Asia/Aden:YE,Asia/Amman:JO,Asia/Beirut:LB,Asia/Damascus:SY,Asia/Jerusalem:IL,Asia/Tel_Aviv:IL,Asia/Gaza:PS,Asia/Hebron:PS,Europe/Istanbul:TR,Asia/Istanbul:TR,Asia/Nicosia:CY,Asia/Tbilisi:GE,Asia/Yerevan:AM,Asia/Baku:AZ,Asia/Tashkent:UZ,Asia/Samarkand:UZ,Asia/Almaty:KZ,Asia/Qyzylorda:KZ,Asia/Aqtobe:KZ,Asia/Bishkek:KG,Asia/Dushanbe:TJ,Asia/Ashgabat:TM,Asia/Shanghai:CN,Asia/Chongqing:CN,Asia/Urumqi:CN,Asia/Hong_Kong:HK,Asia/Macau:MO,Asia/Taipei:TW,Asia/Tokyo:JP,Asia/Seoul:KR,Asia/Pyongyang:KP,Asia/Ulaanbaatar:MN,Asia/Bangkok:TH,Asia/Ho_Chi_Minh:VN,Asia/Saigon:VN,Asia/Phnom_Penh:KH,Asia/Vientiane:LA,Asia/Yangon:MM,Asia/Rangoon:MM,Asia/Kuala_Lumpur:MY,Asia/Kuching:MY,Asia/Singapore:SG,Asia/Jakarta:ID,Asia/Makassar:ID,Asia/Jayapura:ID,Asia/Pontianak:ID,Asia/Manila:PH,Asia/Brunei:BN,Asia/Dili:TL,Europe/London:GB,Europe/Dublin:IE,Europe/Lisbon:PT,Atlantic/Madeira:PT,Atlantic/Azores:PT,Europe/Madrid:ES,Atlantic/Canary:ES,Europe/Paris:FR,Europe/Brussels:BE,Europe/Amsterdam:NL,Europe/Luxembourg:LU,Europe/Berlin:DE,Europe/Zurich:CH,Europe/Vienna:AT,Europe/Rome:IT,Europe/Malta:MT,Europe/Copenhagen:DK,Europe/Oslo:NO,Europe/Stockholm:SE,Europe/Helsinki:FI,Atlantic/Reykjavik:IS,Europe/Warsaw:PL,Europe/Prague:CZ,Europe/Bratislava:SK,Europe/Budapest:HU,Europe/Ljubljana:SI,Europe/Zagreb:HR,Europe/Belgrade:RS,Europe/Sarajevo:BA,Europe/Podgorica:ME,Europe/Skopje:MK,Europe/Tirane:AL,Europe/Athens:GR,Europe/Sofia:BG,Europe/Bucharest:RO,Europe/Chisinau:MD,Europe/Kiev:UA,Europe/Kyiv:UA,Europe/Minsk:BY,Europe/Vilnius:LT,Europe/Riga:LV,Europe/Tallinn:EE,Europe/Moscow:RU,Europe/Samara:RU,Asia/Yekaterinburg:RU,Asia/Novosibirsk:RU,Asia/Krasnoyarsk:RU,Asia/Irkutsk:RU,Asia/Vladivostok:RU,Europe/Kaliningrad:RU,Europe/Volgograd:RU,Africa/Cairo:EG,Africa/Tripoli:LY,Africa/Tunis:TN,Africa/Algiers:DZ,Africa/Casablanca:MA,Africa/Khartoum:SD,Africa/Addis_Ababa:ET,Africa/Nairobi:KE,Africa/Kampala:UG,Africa/Dar_es_Salaam:TZ,Africa/Kigali:RW,Africa/Mogadishu:SO,Africa/Lagos:NG,Africa/Accra:GH,Africa/Abidjan:CI,Africa/Dakar:SN,Africa/Douala:CM,Africa/Kinshasa:CD,Africa/Lubumbashi:CD,Africa/Luanda:AO,Africa/Lusaka:ZM,Africa/Harare:ZW,Africa/Maputo:MZ,Africa/Johannesburg:ZA,Africa/Windhoek:NA,Africa/Gaborone:BW,Indian/Mauritius:MU,Indian/Antananarivo:MG,America/New_York:US,America/Detroit:US,America/Chicago:US,America/Denver:US,America/Phoenix:US,America/Los_Angeles:US,America/Anchorage:US,Pacific/Honolulu:US,America/Indiana/Indianapolis:US,America/Kentucky/Louisville:US,America/Boise:US,America/Toronto:CA,America/Vancouver:CA,America/Edmonton:CA,America/Winnipeg:CA,America/Halifax:CA,America/St_Johns:CA,America/Regina:CA,America/Mexico_City:MX,America/Monterrey:MX,America/Tijuana:MX,America/Cancun:MX,America/Guatemala:GT,America/El_Salvador:SV,America/Tegucigalpa:HN,America/Managua:NI,America/Costa_Rica:CR,America/Panama:PA,America/Havana:CU,America/Jamaica:JM,America/Santo_Domingo:DO,America/Puerto_Rico:PR,America/Port_of_Spain:TT,America/Bogota:CO,America/Caracas:VE,America/Guayaquil:EC,America/Lima:PE,America/La_Paz:BO,America/Santiago:CL,America/Argentina/Buenos_Aires:AR,America/Buenos_Aires:AR,America/Argentina/Cordoba:AR,America/Montevideo:UY,America/Asuncion:PY,America/Sao_Paulo:BR,America/Fortaleza:BR,America/Recife:BR,America/Bahia:BR,America/Manaus:BR,America/Belem:BR,Australia/Sydney:AU,Australia/Melbourne:AU,Australia/Brisbane:AU,Australia/Perth:AU,Australia/Adelaide:AU,Australia/Hobart:AU,Australia/Darwin:AU,Pacific/Auckland:NZ,Pacific/Fiji:FJ,Pacific/Port_Moresby:PG';
function tzCountry() {
  try {
    var z = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; if (!z) return '';
    var m = TZC.match(new RegExp('(?:^|,)' + z.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&') + ':([A-Z]{2})(?:,|$)'));
    if (m) return m[1];
    var r = (navigator.language || '').match(/-([A-Z]{2})$/); return r ? r[1] : '';
  } catch (e) { return ''; }
}
async function ipCountry() {
  try {
    var c = new AbortController(), t = setTimeout(function () { c.abort(); }, 3000);
    var r = await fetch('/cdn-cgi/trace', { cache: 'no-store', signal: c.signal }); clearTimeout(t);
    if (!r.ok) return '';
    var m = (await r.text()).match(/^loc=([A-Z]{2})\s*$/m);
    return m && m[1] !== 'XX' && m[1] !== 'T1' ? m[1] : '';
  } catch (e) { return ''; }
}
async function saveCountry() {
  if (!sb || !user) return;
  var uid = user.id, k = 'tg-cc-' + uid;
  if (Date.now() - (+(ls(k) || 0)) < 3 * 864e5) return;
  var cc = await ipCountry(), src = 'ip';
  if (!cc) { cc = tzCountry(); src = 'tz'; }
  if (!cc || !user || user.id !== uid) return;
  try { var r = await sb.rpc('tg_set_country', { p_cc: cc, p_src: src }); if (!r.error) ls(k, String(Date.now())); } catch (e) {}
}

/* ---------- last seen ---------- */
var lastTouch = 0;
function touch(force) { if (!user || !sb) return; if (!force && Date.now() - lastTouch < 4 * 60000) return; lastTouch = Date.now(); sb.rpc('touch_seen').then(function () {}, function () {}); }
setInterval(function () { if (document.visibilityState === 'visible') touch(); }, 60000);

/* ---------- page views (admins and bots are not counted) ---------- */
var PAGES = ['home', 'tools', 'pricing', 'faq', 'privacy', 'terms', 'admin'];
function track() {
  if (!sb || navigator.webdriver || ls(ADM_KEY) === '1') return;
  var h = (location.hash || '').slice(1);
  if (h && PAGES.indexOf(h) < 0) return;   // an in-page anchor, not a page: do not count it
  var page = '/' + (h || 'home');
  if (page === '/admin') return;
  try {
    var last = JSON.parse(sessionStorage.getItem('tg-lv') || 'null');
    if (last && last.p === page && Date.now() - last.t < 15000) return;   // ignore quick double reloads
    sessionStorage.setItem('tg-lv', JSON.stringify({ p: page, t: Date.now() }));
  } catch (e) {}
  var ref = null;
  try {
    if (!sessionStorage.getItem('tg-ref')) {   // the referrer is only sent with the first page of a visit
      sessionStorage.setItem('tg-ref', '1');
      var host = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : '';
      ref = host && host !== location.hostname.replace(/^www\./, '') ? host.slice(0, 200) : '(direct)';
    }
  } catch (e) {}
  sb.from('visits').insert({ visitor_id: vid, user_id: user ? user.id : null, page: page, referrer: ref }).then(function () {}, function () {});
}
window.addEventListener('hashchange', function () { if (ready) track(); if (location.hash === '#admin' && admin) loadAdmin(); });

/* ---------- who is online (Supabase Realtime Presence; only random ids and one-way codes are shared, never emails or account ids) ---------- */
var trackedAs;
// a one-way code for the account id, so the online channel never carries the real id
function pid(id) {
  var a = 2166136261, b = 3266489917, t = 'tg-online:' + id;
  for (var i = 0; i < t.length; i++) { var c = t.charCodeAt(i); a = Math.imul(a ^ c, 16777619) >>> 0; b = Math.imul(b ^ c, 2246822519) >>> 0; b = (b << 13 | b >>> 19) >>> 0; }
  return a.toString(36) + '-' + b.toString(36);
}
function joinPresence() {
  if (!sb) return;
  if (!presence) {
    presence = sb.channel('tg-online', { config: { presence: { key: vid } } });
    presence.on('presence', { event: 'sync' }, function () { window.dispatchEvent(new Event('tg:presence')); });
    presence.subscribe(function (st) { if (st === 'SUBSCRIBED') { trackedAs = undefined; joinPresence(); } });
    return;
  }
  if (presence.state !== 'joined') return;
  var want = admin || ls(ADM_KEY) === '1' ? null : (user ? pid(user.id) : '');
  if (want === trackedAs) return; trackedAs = want;
  if (want === null) presence.untrack(); else presence.track({ u: want || null, t: Date.now() });
}

/* ---------- admin dashboard (loaded only for admins) ---------- */
var adminLoading = null;
function loadAdmin() {
  if (window.TGAdmin) { window.TGAdmin.show(); return; }
  if (!adminLoading) adminLoading = loadScript('admin.js?v=20270101a').then(function () { if (window.TGAdmin) window.TGAdmin.show(); }, function () { adminLoading = null; toast('The dashboard could not load. Try again.'); });
}

/* ---------- tools are for logged-in users ---------- */
document.addEventListener('click', function (e) {
  if (H.classList.contains('rz-in')) return;
  if (e.target.closest && e.target.closest('#tools .abar')) { e.preventDefault(); openDialog('up', 'Create an account or log in to use the tools.'); }
}, true);

/* ---------- errors that come back in an email link (expired link etc.) ---------- */
function linkError() {
  var h = location.hash || ''; if (!/error_code=|error=/.test(h)) return;
  var p = new URLSearchParams(h.slice(1)), code = p.get('error_code') || p.get('error'), d = (p.get('error_description') || '').replace(/\+/g, ' ');
  history.replaceState(null, '', location.pathname + location.search);
  setTimeout(function () { openDialog(/expired|otp/i.test(code + d) ? 'forgot' : 'in', errMsg({ code: code, message: d })); }, 300);
}

/* =====================================================================
   Start
   ===================================================================== */
window.RZAuth = {
  open: function (m, note) { openDialog(m === 'up' ? 'up' : m || 'in', note); },
  close: closeDialog, logout: logout,
  user: function () { return user; }, isAdmin: function () { return admin; }
};
window.TG = {
  get sb() { return sb; }, config: C, vid: vid, esc: esc, fmtDate: fmtDate, fmtDateTime: fmtDateTime, ago: ago, avatar: avatar, initials: initials, toast: toast, errMsg: errMsg, loadScript: loadScript,
  user: function () { return user; }, profile: function () { return profile; }, isAdmin: function () { return admin; }, presence: function () { return presence; }, pid: pid,
  cloudOn: cloudOn, saveData: saveData, addApiKey: addApiKey, removeApiKey: removeApiKey, syncKeys: syncKeys, keyState: function () { return keyState; }, scanSave: scanSave, scanDel: scanDel, scanGet: scanGet
};

function start() {
  settleLegacy();
  var ok = C.SUPABASE_URL && C.SUPABASE_ANON_KEY && window.supabase && window.supabase.createClient;
  if (!ok) {
    if (C.SUPABASE_URL && !window.supabase) console.warn('[Tagvio] supabase-js did not load.');
    H.classList.remove('rz-in'); renderAcct(); return;
  }
  if (/access_token=/.test(location.hash) && !/type=recovery/.test(location.hash)) justSignedIn = true;   // coming back from a confirmation link
  linkError();
  sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit', storageKey: 'tg-auth' }
  });
  // run the handler outside the auth callback (supabase-js advice), one event at a time
  var q = Promise.resolve();
  sb.auth.onAuthStateChange(function (ev, s) {
    q = q.then(function () { return onAuth(ev, s); }).then(function () { if (oldTokens.length) revoke(oldTokens.splice(0)); }).catch(function (e) { console.error(e); });
  });
  renderAcct();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
