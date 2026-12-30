/* PolyDev page logic. Plain ES2017 on purpose (no ?. / ?? / optional catch binding) so it runs on old browsers too. */
(function () {
var P = window.POLYDEV, root = document.documentElement;
var $ = function (s) { return document.querySelector(s); };
var E = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
var usd = function (n) { return '$' + (Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, ''); };
var ytId = function (u) { var m = /(?:[?&]v=|youtu\.be\/|\/embed\/)([\w-]{11})/.exec(u || ''); return m ? m[1] : ''; };
$('#yt').href = $('#ch').href = P.channel; $('#yr').textContent = new Date().getFullYear();

/* ---------- theme (icons are inline SVG: no emoji glyphs, so Android looks the same as desktop) ---------- */
var tc = document.querySelector('meta[name=theme-color]');
var sync = function () { tc.content = root.dataset.theme === 'dark' ? '#062a30' : '#effcfb'; }; sync();
$('#theme').onclick = function () {
  var t = root.dataset.theme === 'dark' ? 'light' : 'dark'; root.dataset.theme = t; sync();
  try { localStorage.setItem('pd-theme', t); } catch (_) {}
};

/* ---------- what the buyer sees after paying (text lives in POLYDEV.afterPayment, index.html) ---------- */
function afterMsg(ord) {
  var A = P.afterPayment || {}, who = ord && ord.email ? '<b>' + E(ord.email) + '</b>' : 'the email you used at checkout';
  return E(A.message || 'Thank you for your purchase! Your {kind} download link is being sent to {email} and should arrive shortly.').replace(/\{kind\}/g, E((P.products[ord && ord.ref] || {}).kind || 'purchase')).replace(/\{email\}/g, who);
}
function metaHtml(ord) {
  var A = P.afterPayment || {}, subj = encodeURIComponent('Order ' + ord.id), body = encodeURIComponent('Hello,\n\nI have a question about my order.\nOrder ID: ' + ord.id + '\n');
  return '<div class="meta"><div>Order ID: <code>' + E(ord.id) + '</code></div><div>' + E(A.note || 'Questions about your order?') + ' <a href="mailto:' + E(P.email) + '?subject=' + subj + '&body=' + body + '">Contact support</a></div></div>';
}
function afterHtml(ord) {
  if (!P.products[ord.ref]) return '<h3>Thank you for your support!</h3><p class="by">Your ' + usd(ord.amount) + ' payment was received. It helps me make the next devlog.</p><div class="dl">' + metaHtml(ord) + '</div>';
  var A = P.afterPayment || {};
  return '<h3>' + E(A.headline || 'Payment received!') + '</h3><p class="by">' + afterMsg(ord) + '</p><div class="dl">' + metaHtml(ord) + '</div>';
}

/* ---------- devlogs + shop ---------- */
function buyBlock(ref, p) {
  var ord = RWPay.order(ref);
  if (ord) return '<div class="own"><div class="dl"><h4>✓ Purchased. Thank you!</h4><p>' + afterMsg(ord) + '</p>' + metaHtml(ord) + '</div></div>';
  return '<div class="buy"><div class="price">' + usd(p.price) + '<small>' + E(RWPay.cfg.currency) + ' · one-time · provider fees may apply</small></div><button class="btn pri" type="button" data-buy="' + E(ref) + '">Buy source code</button></div>' +
    '<button class="lnk" type="button" data-chk="' + E(ref) + '">' + (RWPay.pending(ref) ? 'Payment started? Check it now' : 'Already paid? Check payment') + '</button>';
}
function render() {
  $('#logs').innerHTML = P.devlogs.map(function (d) {
    var p = P.products[d.product], id = ytId(d.url), href = E(d.url || P.channel);
    return '<article class="log">' +
      '<a class="th" href="' + href + '"' + (id ? ' data-yt="' + id + '"' : '') + ' target="_blank" rel="noopener" aria-label="Watch Devlog #' + d.n + ' on YouTube"><img src="' + E(d.img) + '"' + (d.img640 ? ' srcset="' + E(d.img640) + ' 640w, ' + E(d.img) + ' 960w" sizes="(max-width:860px) 92vw, 560px"' : '') + ' width="960" height="540" alt="Devlog #' + d.n + ': ' + E(d.title) + '" loading="lazy" decoding="async"><i class="play"></i></a>' +
      '<div><span class="tag">Devlog #' + d.n + '</span><h3>' + E(d.title) + '</h3><p>' + E(d.desc) + '</p>' +
      '<div class="chips">' + (d.tags || []).map(function (t) { return '<span>' + E(t) + '</span>'; }).join('') + '</div>' +
      '<div class="row"><a class="btn" href="' + href + '" target="_blank" rel="noopener">▶ Watch on YouTube</a>' + (p ? '<a class="btn pri" href="#p-' + E(d.product) + '">Get the source · ' + usd(p.price) + '</a>' : '') + '</div></div></article>';
  }).join('') + '<div class="next"><div><b>Devlog #' + P.devlogs.length + ' is in the works</b><p>Subscribe so you do not miss it.</p></div><a class="btn" href="' + E(P.channel) + '" target="_blank" rel="noopener">Subscribe</a></div>';
  $('#shop').innerHTML = Object.keys(P.products).map(function (ref) {
    var p = P.products[ref], d = P.devlogs.filter(function (x) { return x.product === ref; })[0], url = d && d.url;
    return '<article class="prod" id="p-' + E(ref) + '"><div class="pi">' +
      (url ? '<a class="shot" href="' + E(url) + '" target="_blank" rel="noopener" aria-label="Watch the ' + E(p.name) + ' devlog on YouTube">' : '<div class="shot">') +
      '<img src="' + E(p.img) + '"' + (p.img640 ? ' srcset="' + E(p.img640) + ' 640w, ' + E(p.img) + ' 960w" sizes="(max-width:860px) 92vw, 560px"' : '') + ' alt="' + E(p.name) + ' preview" loading="lazy" decoding="async" width="960" height="540">' + (url ? '<i class="play"></i></a>' : '</div>') +
      (url ? '<a class="pcap" href="' + E(url) + '" target="_blank" rel="noopener">▶ See it in action · Devlog #' + d.n + '</a>' : '') + '</div>' +
      '<div class="pb"><span class="tag">Full project</span><h3>' + E(p.name) + '</h3><p class="mute">' + E(p.blurb) + '</p>' +
      '<ul>' + p.features.map(function (f) { return '<li>' + E(f) + '</li>'; }).join('') + '</ul>' + buyBlock(ref, p) + '</div></article>';
  }).join('');
}
document.addEventListener('click', function (e) {
  var s = e.target.closest('[data-support]');
  if (s) RWPay.open({ ref: 'support', title: 'Support development', name: 'Support', amount: Number(s.dataset.support) || 0, afterHtml: afterHtml });
  var b = e.target.closest('[data-buy]');
  if (b) {
    var ref = b.dataset.buy, p = P.products[ref];
    RWPay.open({ ref: ref, title: p.name + ' source code', name: p.name, kind: p.kind, price: p.price, note: 'One-time payment. The complete Unity project, yours to use in your own games.', onPaid: render, afterHtml: afterHtml });
  }
  var c = e.target.closest('[data-chk]');
  if (c) RWPay.recheck(c.dataset.chk).then(function (ok) { if (ok) render(); });
  /* click the devlog thumbnail: play it right here (ctrl/cmd/middle click still opens YouTube) */
  var th = e.target.closest('.th[data-yt]');
  if (th && !th.classList.contains('on') && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) {
    e.preventDefault(); th.classList.add('on'); th.removeAttribute('href');
    th.innerHTML = '<div class="vid"><iframe src="https://www.youtube-nocookie.com/embed/' + th.dataset.yt + '?autoplay=1&rel=0&playsinline=1" title="Devlog video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>';
  }
});
render();
if (location.hash.indexOf('#p-') === 0) setTimeout(function () { var el = document.getElementById(location.hash.slice(1)); if (el) el.scrollIntoView(); }, 60);
/* orders that were started but never confirmed on this device (tab closed, phone locked...) */
RWPay.autoCheck().then(function (ok) { if (ok) { render(); RWPay.toast('✓ Payment received. Your download link is on its way.'); } });

/* ---------- hero: the 2D active ragdoll (js/ragdoll.js) ---------- */
try {
  PolyRagdoll.mount($('#rag'), { groundOffset: 100 });
} catch (err) { try { console.warn('ragdoll disabled', err); } catch (_) {} var s = $('#stage'); if (s) s.style.display = 'none'; }
})();
