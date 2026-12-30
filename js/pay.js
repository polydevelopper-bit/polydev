/* PolyDev checkout: card, Apple Pay and Google Pay. No account needed.
   Plain ES2017 (no ?. / ?? / optional catch) so it also runs on older browsers.
   Flow: email entry -> create() checkout -> watch() payment status -> report() the confirmed order to the orders service -> confirmation. */
(function () {
var CFG = window.RW_PAY = {
  apiHost: 'checkout.polydev-payment.workers.dev',  //dry-morning-3c35.polydev-payment.workers.dev
  currency: 'USD', presets: [3, 5, 10, 25, 50, 100], defaultAmount: 10, minAmount: 1, maxAmount: 10000
};
var E = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
var usd = function (n) { return '$' + (Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, ''); };
var ready = function () { return !!CFG.apiHost && !/^YOUR-/i.test(CFG.apiHost); };
var rnd = function () { return Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(5)), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); };
var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
var load = function () { try { return JSON.parse(localStorage.getItem('rw-orders') || '[]'); } catch (_) { return []; } };
var store = function (a) { try { localStorage.setItem('rw-orders', JSON.stringify(a.slice(-60))); } catch (_) {} };
var upd = function (o) { var a = load(), i = a.findIndex(function (x) { return x.id === o.id; }); if (i >= 0) a[i] = o; else a.push(o); store(a); };
var isPaid = function (ref) { return load().some(function (o) { return o.ref === ref && o.paid; }); };
var order = function (ref) { return load().filter(function (o) { return o.ref === ref && o.paid; }).pop() || null; };   // newest paid order of a product
var pending = function (ref) { return load().some(function (o) { return o.ref === ref && !o.paid && Date.now() - o.t < 864e5 * 3; }); };
var down = function (m) { var e = new Error(m); e.down = true; return e; };   // processor/network problem -> shows the help link
var GENERIC = 'The checkout could not be created. Please try again in a moment.';
var nice = function (e) { return /failed to fetch|networkerror|load failed|cors/i.test(e.message) ? 'Could not reach the payment server (offline or blocked). Please try again.' : e.message; };

/* ---------- order reporting: only CONFIRMED payments are ever sent ---------- */
var ordersUrl = function () { var o = window.POLYDEV && window.POLYDEV.orders; return (o && o.endpoint) || ''; };
function outbox() { try { return JSON.parse(localStorage.getItem('rw-outbox') || '[]'); } catch (_) { return []; } }
function setOutbox(a) { try { localStorage.setItem('rw-outbox', JSON.stringify(a.slice(-30))); } catch (_) {} }
var isProduct = function (ref) { var p = window.POLYDEV && window.POLYDEV.products; return !!p && Object.prototype.hasOwnProperty.call(p, ref); };
function report(o) {
  if (!isProduct(o.ref)) return;   // donations are never sent to the orders service
  if (!ordersUrl()) { try { console.warn('[PolyDev] orders service not configured'); } catch (_) {} return; }
  var p = { id: o.id, product: o.ref, name: o.name || '', amount: o.amount, currency: CFG.currency, email: o.email, ipn: o.ipn || '', t: Date.now(), n: 0 };
  var box = outbox().filter(function (x) { return x.id !== p.id; }); box.push(p); setOutbox(box);   // kept until the service has really accepted it
  flush();
}
var flushing = false;
function flush() {
  if (flushing || !ordersUrl()) return; if (!outbox().length) return; flushing = true;
  var drop = function () { setOutbox(outbox().slice(1)); next(); };
  var retryLater = function () { var b = outbox(); if (b.length) { b[0].n = (b[0].n || 0) + 1; if (b[0].n >= 12) b.shift(); setOutbox(b); } flushing = false; };
  var next = function () {
    var cur = outbox(); if (!cur.length) { flushing = false; return; }
    fetch(ordersUrl(), { method: 'POST', keepalive: true, headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(cur[0]) }).then(function (r) {
      if (r.ok || r.status === 409) drop();                                                   // stored (or already stored)
      else if (r.status === 402 || r.status === 408 || r.status === 429 || r.status >= 500) retryLater();   // temporary: try again on the next visit
      else drop();                                                                             // rejected for good: retrying cannot help
    }, retryLater);                                                                            // network error: try again later
  };
  next();
}

async function create(ref, amount, email, name) {
  if (!ready()) throw new Error('Payments are not available right now.');
  var a = Math.round(Number(amount) * 100) / 100;
  if (!(a >= CFG.minAmount)) throw new Error('Minimum is ' + usd(CFG.minAmount) + '.');
  if (a > CFG.maxAmount) throw new Error('Maximum is ' + usd(CFG.maxAmount) + '.');
  if (!/^https?:$/.test(location.protocol)) throw new Error('Please open the site from its https:// address.');
  if (!EMAIL_RE.test(email || '')) throw new Error('Please enter a valid email address.');
  var id = ref + '-' + Date.now().toString(36) + rnd();                 // unique per order
  var cb = new URL('index.html', location.href); cb.search = ''; cb.hash = ''; cb.searchParams.set('order', id);
  var rc; try { rc = await fetch('https://' + CFG.apiHost + '/control/wallet.php?callback=' + encodeURIComponent(cb.href)); } catch (_) { throw down('Could not reach the payment server. Please try again in a few minutes.'); }
  var jc; try { jc = await rc.json(); } catch (_) { throw down(GENERIC); }
  if (!jc.address_in) throw down(GENERIC);
  /* address_in already arrives URL-encoded: do NOT encode it again */
  var url = 'https://' + CFG.apiHost + '/pay.php?address=' + jc.address_in + '&amount=' + a + '&provider=hosted&email=' + encodeURIComponent(email) + '&currency=' + encodeURIComponent(CFG.currency);
  var o = { id: id, ref: ref, name: name || '', amount: a, email: email, ipn: jc.ipn_token || '', url: url, t: Date.now(), paid: false, mode: 'card' }; upd(o);
  return o;
}
async function check(o) {
  if (!o.ipn) return false;
  var j = await fetch('https://' + CFG.apiHost + '/control/payment-status.php?ipn_token=' + encodeURIComponent(o.ipn)).then(function (r) { return r.json(); }).catch(function () { return null; });
  if (!j || String(j.status || '').toLowerCase() !== 'paid') return false;
  o.paid = true; o.coin = 'card'; o.tx = j.txid_in || ''; upd(o); report(o); return true;
}
async function recheck(ref) {
  var o = load().filter(function (x) { return x.ref === ref && !x.paid; }).pop();
  if (!o) { toast('No pending payment found on this device.'); return false; }
  toast('Checking your payment…'); var ok = await check(o);
  toast(ok ? '✓ Payment found!' : 'Not seen yet. It can take a minute or two to confirm.'); return ok;
}
/* page load: re-check orders that were started but not confirmed (tab closed, phone locked, ...) and retry unsent reports */
async function autoCheck() {
  var p = load().filter(function (o) { return !o.paid && o.ipn && Date.now() - o.t < 864e5 * 3; }).slice(-3), any = false;
  for (var i = 0; i < p.length; i++) { if (await check(p[i]) && isProduct(p[i].ref)) any = true; }
  return any;
}

/* ---------- UI ---------- */
var M = null;
var onKey = function (e) { if (e.key === 'Escape') close(); };
function close() { if (M) { M.remove(); M = null; } document.removeEventListener('keydown', onKey); }   // closing the window does NOT stop payment watching
function modal(html) {
  close(); M = document.createElement('div'); M.className = 'pm';
  M.innerHTML = '<div class="pm-b" role="dialog" aria-modal="true"><button class="pm-x" aria-label="Close">×</button>' + html + '</div>';
  M.addEventListener('click', function (e) { if (e.target === M || e.target.closest('.pm-x')) close(); });
  document.body.appendChild(M); document.addEventListener('keydown', onKey); return M;
}
function toast(t) { var d = document.createElement('div'); d.className = 'pm-t'; d.textContent = t; document.body.appendChild(d); setTimeout(function () { d.classList.add('out'); }, 2600); setTimeout(function () { d.remove(); }, 3100); }
function burst() {
  var h = document.createElement('div'), cols = ['#d6f21a', '#3b82f6', '#ffb454', '#a3e635', '#22d3c5'], s = ''; h.className = 'pm-fx';
  for (var i = 0; i < 24; i++) s += '<i style="--x:' + (Math.random() * 100) + '%;--d:' + (Math.random() * .5).toFixed(2) + 's;--r:' + (Math.random() * 720 - 360) + 'deg;--c:' + cols[i % 5] + '"></i>';
  h.innerHTML = s; document.body.appendChild(h); setTimeout(function () { h.remove(); }, 2600);
}
/* typo helper: catches common domain misspellings before checkout */
var TYPOS = { 'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.cm': 'gmail.com',
  'hotmial.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'yahoo.con': 'yahoo.com',
  'outlok.com': 'outlook.com', 'outlook.con': 'outlook.com', 'icloud.con': 'icloud.com', 'protonmail.con': 'protonmail.com' };
function suggest(v) { var m = /^([^\s@]+)@([^\s@]+)$/.exec((v || '').trim().toLowerCase()); return m && TYPOS[m[2]] ? m[1] + '@' + TYPOS[m[2]] : ''; }

function open(o) {
  var fixed = o.price > 0, title = o.title || 'Pay';
  if (!ready()) { modal('<div class="pm-k">Almost there</div><h3>' + E(title) + '</h3><p class="by">Payments are temporarily unavailable. Please try again shortly or contact <a href="mailto:polydevbit@protonmail.com">polydevbit@protonmail.com</a>.</p>'); return; }
  var def = o.amount || CFG.defaultAmount;
  var m = modal('<div class="pm-k">' + (fixed ? 'Source code' : 'Support') + '</div><h3>' + E(title) + '</h3>' + (o.note ? '<p class="by">' + E(o.note) + '</p>' : '') +
    (fixed ? '<div class="pm-amt"><b>' + usd(o.price) + '</b><span>' + E(CFG.currency) + '</span></div><p class="pm-fee">Price of the source code. Some payment providers add a small processing fee; it is shown on their page <b>before</b> you confirm.</p>'
      : '<div class="pm-chips">' + CFG.presets.map(function (a) { return '<button type="button" class="chip' + (a === def ? ' on' : '') + '" data-a="' + a + '">' + usd(a) + '</button>'; }).join('') + '</div><label class="pm-c">Or any amount (' + E(CFG.currency) + ')<input class="pm-ai" type="number" min="' + CFG.minAmount + '" step="0.01" inputmode="decimal" value="' + def + '"></label>') +
    (!fixed ? '' : '<div class="pm-mail"><b>📧 Your download is delivered by email</b><span>Enter the address where you want to receive your ' + E(o.kind || 'purchase') + ' download link. Please double-check it: the link is sent only to this address.</span></div>') +
    '<label class="pm-c">Email address<input class="pm-em" type="email" autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="you@example.com"></label>' +
    (!fixed ? '' : '<label class="pm-c">Confirm email address<input class="pm-em2" type="email" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="re-enter your email"></label>') +
    '<div class="pm-sg" aria-live="polite"></div>' +
    '<button type="button" class="btn pri pm-go pm-card"><svg class="pm-ic" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M6 15h4"/></svg><span>Pay with card / Apple Pay / Google Pay →</span></button>' +
    '<p class="pm-s">No account needed. Secure checkout opens in a new tab. ' + (fixed ? 'Your email is used only for your download and order support.' : 'Your email is passed to the payment provider for checkout.') + '</p><div class="pm-st" aria-live="polite"></div>' +
    '<ol class="pm-steps">' +
    '<li><b>Pick any provider</b> on the checkout page (card, Apple Pay or Google Pay are the simplest).</li>' +
    '<li><b>Pay the total it shows.</b> That is final. Do not change the amount or add money to cover fees.</li>' +
    '<li><b>Come back here.</b> ' + (fixed ? 'Once your payment is confirmed, your ' + E(o.kind || 'purchase') + ' download link is sent to your email shortly.' : 'This page confirms your support once the payment goes through.') + '</li></ol>');
  var inp = m.querySelector('.pm-ai'), em = m.querySelector('.pm-em'), em2 = m.querySelector('.pm-em2'), sg = m.querySelector('.pm-sg'), st = m.querySelector('.pm-st'), btn = m.querySelector('.pm-card');
  Array.prototype.forEach.call(m.querySelectorAll('.pm-chips .chip'), function (c) {
    c.onclick = function () { inp.value = c.dataset.a; Array.prototype.forEach.call(m.querySelectorAll('.pm-chips .chip'), function (x) { x.classList.toggle('on', x === c); }); };
  });
  if (inp) inp.oninput = function () { Array.prototype.forEach.call(m.querySelectorAll('.pm-chips .chip'), function (x) { x.classList.toggle('on', x.dataset.a === inp.value); }); };
  var hint = function () {
    var s = suggest(em.value);
    if (s) { sg.innerHTML = 'Did you mean <button type="button" class="lnk pm-use">' + E(s) + '</button>?'; sg.querySelector('.pm-use').onclick = function () { em.value = s; sg.textContent = ''; if (em2) { em2.value = ''; em2.focus(); } }; }
    else if (em2 && em2.value && em.value.trim().toLowerCase() !== em2.value.trim().toLowerCase()) { sg.className = 'pm-sg bad'; sg.textContent = 'The two email addresses do not match yet.'; return; }
    else sg.textContent = '';
    sg.className = 'pm-sg';
  };
  em.onblur = hint; if (em2) { em2.onblur = hint; em2.oninput = function () { if (sg.className.indexOf('bad') > -1) hint(); }; }
  btn.onclick = async function () {
    var amt = fixed ? o.price : parseFloat(inp.value), label = btn.innerHTML, e1 = (em.value || '').trim(), e2 = em2 ? (em2.value || '').trim() : e1;
    st.className = 'pm-st';
    if (!EMAIL_RE.test(e1)) { st.className = 'pm-st bad'; st.textContent = fixed ? 'Please enter a valid email address. Your download link is sent there.' : 'Please enter a valid email address.'; em.focus(); return; }
    if (e1.toLowerCase() !== e2.toLowerCase()) { st.className = 'pm-st bad'; st.textContent = 'The two email addresses do not match. Please check them.'; em2.focus(); return; }
    var tab = window.open('', '_blank');     // opened synchronously inside the click so popup blockers allow it
    btn.disabled = true; btn.textContent = 'Creating your checkout…'; st.textContent = '';
    try {
      var ord = await create(o.ref, amt, e1, o.name);
      if (tab) { try { tab.opener = null; } catch (_) {} tab.location.href = ord.url; }
      wait(m, ord, o, !!tab); watch(ord, o);
    } catch (e) { if (tab) tab.close(); btn.disabled = false; btn.innerHTML = label; st.className = 'pm-st bad'; st.innerHTML = E(nice(e)) + (e.down ? ' <a href="broken/">More info</a>' : ''); }
  };
}
function wait(m, ord, o, opened) {
  if (M) M.dataset.order = ord.id;
  m.querySelector('.pm-b').innerHTML = '<button class="pm-x" aria-label="Close">×</button><div class="pm-k">' + usd(ord.amount) + ' ' + E(CFG.currency) + '</div><h3>' + (opened ? 'Complete the payment in the checkout tab' : 'Open the checkout to pay') + '</h3>' +
    (opened ? '<div class="pm-spin"></div>' : '') +
    '<p class="by">' + (opened ? 'Finish paying in the checkout tab, then come back here and keep this page open. It confirms your payment automatically.' : 'Your browser blocked the new tab. Tap the button below to open the checkout, pay, then come back here.') + '</p>' +
    (!isProduct(ord.ref) ? '' : '<div class="pm-mail"><b>📧 Your download link will be sent to:</b><span class="pm-addr">' + E(ord.email) + '</span><span>Not right? Close this window and start again before paying.</span></div>') +
    '<p><a class="btn ' + (opened ? 'sm' : 'pri') + '" href="' + E(ord.url) + '" target="_blank" rel="noopener">' + (opened ? 'Re-open checkout ↗' : 'Open checkout ↗') + '</a> <button type="button" class="btn sm dark pm-chk">I\'ve paid — check now</button></p><div class="pm-st" aria-live="polite"></div>';
  var st = m.querySelector('.pm-st');
  m.querySelector('.pm-chk').onclick = async function () { st.className = 'pm-st'; st.textContent = 'Checking…'; var w = watchers.get(ord.id), ok = w ? await w.now() : false; if (!ok) st.textContent = 'Not seen yet — it can take a minute or two to confirm.'; };
  m.querySelector('.pm-x').onclick = close;
}
/* background watcher: survives closing the modal; also fires the moment the buyer returns to this tab */
var watchers = new Map();
function watch(ord, o) {
  var started = Date.now(), timer = 0, busy = false, stopped = false;
  var now = async function () {
    if (stopped || busy) return false; busy = true; var ok = false; try { ok = await check(ord); } catch (_) {} busy = false;
    if (ok) { stopped = true; clearTimeout(timer); watchers.delete(ord.id); finish(ord, o); return true; }
    return false;
  };
  var loop = async function () { await now(); if (stopped) return; var age = Date.now() - started; if (age > 30 * 60e3) { watchers.delete(ord.id); return; } timer = setTimeout(loop, age < 180e3 ? 8000 : 20000); };
  watchers.set(ord.id, { now: now }); timer = setTimeout(loop, 6000);
}
var wakeAll = function () { if (!document.hidden) watchers.forEach(function (w) { w.now(); }); };
document.addEventListener('visibilitychange', wakeAll); addEventListener('focus', wakeAll);
function finish(ord, o) {
  if (M && M.dataset.order === ord.id) return done(M, ord, o);
  burst(); toast(isProduct(ord.ref) ? '✓ Payment received. Your download link is on its way.' : '✓ Thank you for your support!'); if (o.onPaid) o.onPaid();
}
function done(m, ord, o) {
  burst();
  m.querySelector('.pm-b').innerHTML = '<button class="pm-x" aria-label="Close">×</button><div class="pm-ok">✓</div>' + (o.afterHtml ? o.afterHtml(ord) : '<h3>Payment received!</h3>') +
    '<p><button type="button" class="btn pri pm-fin">Close</button></p>';
  m.querySelector('.pm-x').onclick = m.querySelector('.pm-fin').onclick = function () { close(); if (o.onPaid) o.onPaid(); };
}

flush();   // retry any order reports that could not be sent earlier
window.RWPay = { cfg: CFG, ready: ready, open: open, isPaid: isPaid, order: order, pending: pending, recheck: recheck, toast: toast, autoCheck: autoCheck };
})();
