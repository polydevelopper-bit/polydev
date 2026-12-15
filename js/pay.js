/* PolyDev checkout: card, Apple Pay and Google Pay, straight from the browser. No account needed.
   Every payment on the site (project donations, paid files) goes through the one worker address below. */
(()=>{
const CFG=window.RW_PAY={
  apiHost:'dry-morning-3c35.cantoosimen5.workers.dev',   // <- your Cloudflare worker address, no https://
  currency:'USD', presets:[3,5,10,25], minAmount:1
};
const E=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const usd=n=>'$'+(Math.round(n*100)/100).toFixed(2).replace(/\.00$/,'');
const ready=()=>!!CFG.apiHost&&!/^YOUR-/i.test(CFG.apiHost);
const rnd=()=>Array.from(crypto.getRandomValues(new Uint8Array(5)),b=>b.toString(16).padStart(2,'0')).join('');
const load=()=>{try{return JSON.parse(localStorage.getItem('rw-orders')||'[]')}catch{return[]}};
const store=a=>{try{localStorage.setItem('rw-orders',JSON.stringify(a.slice(-60)))}catch{}};
const upd=o=>{const a=load(),i=a.findIndex(x=>x.id===o.id);if(i>=0)a[i]=o;else a.push(o);store(a)};
const isPaid=ref=>load().some(o=>o.ref===ref&&o.paid);
const pending=ref=>load().some(o=>o.ref===ref&&!o.paid&&Date.now()-o.t<864e5*3);
const down=m=>Object.assign(new Error(m),{down:true});   // processor/network problem → shows the help link
const GENERIC='The checkout could not be created. Please try again in a moment.';
const nice=e=>/failed to fetch|networkerror|load failed|cors/i.test(e.message)?'Could not reach the payment server (offline or blocked). Please try again.':e.message;

async function create(ref,amount,email){
  if(!ready())throw new Error('Payments are not available right now.');
  const a=Math.round(Number(amount)*100)/100;
  if(!(a>=CFG.minAmount))throw new Error('Minimum is '+usd(CFG.minAmount)+'.');
  if(!/^https?:$/.test(location.protocol))throw new Error('Please open the site from its https:// address.');
  if(!/^\S+@\S+\.\S+$/.test(email||''))throw new Error('Please enter a valid email for your receipt.');
  const id=ref+'-'+Date.now().toString(36)+rnd();                 // unique per order
  const cb=new URL('index.html',location.href);cb.search='';cb.hash='';cb.searchParams.set('order',id);
  let rc;try{rc=await fetch(`https://${CFG.apiHost}/control/wallet.php?callback=${encodeURIComponent(cb.href)}`)}catch{throw down('Could not reach the payment server. Please try again in a few minutes.')}
  let jc;try{jc=await rc.json()}catch{console.debug('[pay] bad response',rc.status);throw down(GENERIC)}
  if(!jc.address_in){console.debug('[pay] refused',jc);throw down(GENERIC)}
  /* address_in already arrives URL-encoded: do NOT encode it again */
  const url=`https://${CFG.apiHost}/pay.php?address=${jc.address_in}&amount=${a}&provider=hosted&email=${encodeURIComponent(email)}&currency=${encodeURIComponent(CFG.currency)}`;
  const o={id,ref,amount:a,ipn:jc.ipn_token||'',url,t:Date.now(),paid:false,mode:'card'};upd(o);return o;
}
async function check(o){
  if(!o.ipn)return false;
  const j=await fetch(`https://${CFG.apiHost}/control/payment-status.php?ipn_token=${encodeURIComponent(o.ipn)}`).then(r=>r.json()).catch(()=>null);
  if(!j||String(j.status||'').toLowerCase()!=='paid')return false;
  o.paid=true;o.coin='card';o.tx=j.txid_in||'';upd(o);return true;
}
async function recheck(ref){const o=load().filter(x=>x.ref===ref&&!x.paid).pop();if(!o){toast('No pending payment found on this device.');return false}
  toast('Checking your payment…');const ok=await check(o);toast(ok?'✓ Payment found — unlocked!':'Not seen yet. It can take a minute or two to confirm.');return ok}

/* ---------- UI ---------- */
const INFO=`<div class="pm-info">
  <ol class="pm-steps">
    <li><b>Pick any provider</b> on the checkout page (card, Apple Pay or Google Pay are the simplest).</li>
    <li><b>Pay the total it shows.</b> That is final. Do not change the amount and do not add money to "reach" the price.</li>
    <li><b>Come back here.</b> Your download unlocks automatically once the payment is confirmed.</li>
  </ol>
  <details class="pm-faq"><summary>Checkout shows “You get … USDC”, lower than the price. Why?</summary>
    <p>Some providers (for example MoonPay) are crypto payment processors. They turn your card payment into USDC and send it to us automatically. “You get” is the amount after their fees and exchange rate. You do <b>not</b> receive crypto, you do not need a wallet and you do not need to top up anything.</p>
    <p>You pay exactly the “You spend” amount and your purchase is credited in full. If you prefer, go back and pick another provider.</p>
  </details>
  <details class="pm-faq"><summary>Why can the total differ slightly between providers?</summary>
    <p>Each provider applies its own processing fee and shows it before you pay. Whatever total you see on the final screen is all you will be charged.</p>
  </details>
</div>`;

let M=null,T=null;
const onKey=e=>{if(e.key==='Escape')close()};
function close(){clearInterval(T);T=null;if(M){M.remove();M=null}document.removeEventListener('keydown',onKey)}
function modal(html){close();M=document.createElement('div');M.className='pm';M.innerHTML=`<div class="pm-b" role="dialog" aria-modal="true"><button class="pm-x" aria-label="Close">×</button>${html}</div>`;
  M.addEventListener('click',e=>{if(e.target===M||e.target.closest('.pm-x'))close()});document.body.appendChild(M);document.addEventListener('keydown',onKey);return M}
function toast(t){const d=document.createElement('div');d.className='pm-t';d.textContent=t;document.body.appendChild(d);setTimeout(()=>d.classList.add('out'),2600);setTimeout(()=>d.remove(),3100)}
function burst(){const h=document.createElement('div');h.className='pm-fx';h.innerHTML=Array.from({length:28},(_,i)=>`<i style="--x:${Math.random()*100}%;--d:${(Math.random()*.5).toFixed(2)}s;--r:${Math.random()*720-360}deg;--c:${['#d6f21a','#3b82f6','#ffb454','#a3e635','#22d3c5'][i%5]}"></i>`).join('');document.body.appendChild(h);setTimeout(()=>h.remove(),2600)}

function open(o){
  const fixed=o.price>0,title=o.title||'Pay';
  if(!ready()){modal(`<div class="pm-k">Almost there</div><h3>${E(title)}</h3><p class="by">Payments aren't available right now. Please email <a href="mailto:polydevbit@protonmail.com">polydevbit@protonmail.com</a> and I'll sort it out.</p>`);return}
  const def=o.amount||CFG.presets[Math.min(1,CFG.presets.length-1)];
  const m=modal(`<div class="pm-k">${fixed?'Source code':'Support'}</div><h3>${E(title)}</h3>${o.note?`<p class="by">${E(o.note)}</p>`:''}
    ${fixed?`<div class="pm-amt"><b>${usd(o.price)}</b><span>${E(CFG.currency)}</span></div><p class="pm-fee">Price of the source code. Some payment providers add a small processing fee; it is shown on their page <b>before</b> you confirm.</p>`
    :`<div class="pm-chips">${CFG.presets.map(a=>`<button type="button" class="chip${a===def?' on':''}" data-a="${a}">${usd(a)}</button>`).join('')}</div><label class="pm-c">Or any amount (${E(CFG.currency)})<input class="pm-ai" type="number" min="${CFG.minAmount}" step="0.01" inputmode="decimal" value="${def}"></label>`}
    <label class="pm-c">Email (for your receipt)<input class="pm-em" type="email" autocomplete="email" placeholder="you@example.com"></label>
    <button type="button" class="btn pri pm-go pm-card"><svg class="pm-ic" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M6 15h4"/></svg><span>Pay with card / Apple Pay / Google Pay →</span></button>
    <p class="pm-s">No account needed. Secure checkout opens in a new tab.</p><div class="pm-st" aria-live="polite"></div>${INFO}`);
  const inp=m.querySelector('.pm-ai'),em=m.querySelector('.pm-em'),st=m.querySelector('.pm-st'),btn=m.querySelector('.pm-card');
  m.querySelectorAll('.pm-chips .chip').forEach(c=>c.onclick=()=>{inp.value=c.dataset.a;m.querySelectorAll('.pm-chips .chip').forEach(x=>x.classList.toggle('on',x===c))});
  inp&&(inp.oninput=()=>m.querySelectorAll('.pm-chips .chip').forEach(x=>x.classList.toggle('on',x.dataset.a===inp.value)));
  btn.onclick=async()=>{
    const amt=fixed?o.price:parseFloat(inp.value),label=btn.innerHTML;
    if(!/^\S+@\S+\.\S+$/.test((em.value||'').trim())){st.className='pm-st bad';st.textContent='Enter your email first (it is used for your receipt).';em.focus();return}
    const tab=window.open('','_blank');
    btn.disabled=true;btn.textContent='Creating your checkout…';st.className='pm-st';st.textContent='';
    try{
      const ord=await create(o.ref,amt,em.value.trim());
      if(tab){tab.opener=null;tab.location.href=ord.url}
      wait(m,ord,o);
    }catch(e){if(tab)tab.close();btn.disabled=false;btn.innerHTML=label;st.className='pm-st bad';st.innerHTML=E(nice(e))+(e.down?' <a href="broken/">More info</a>':'')}
  };
}
function wait(m,ord,o){
  m.querySelector('.pm-b').innerHTML=`<button class="pm-x" aria-label="Close">×</button><div class="pm-k">${usd(ord.amount)} ${E(CFG.currency)}</div><h3>Complete the payment in the checkout tab</h3>
    <div class="pm-spin"></div><p class="by">Finish paying in the checkout tab and keep this window open. Pay the total shown there. It is final, so no top-up is needed even if it says “You get … USDC”. We'll notice when it goes through.</p>
    <p><a class="btn sm" href="${E(ord.url)}" target="_blank" rel="noopener">Re-open checkout ↗</a> <button type="button" class="btn sm dark pm-chk">I've paid — check now</button></p><div class="pm-st" aria-live="polite"></div>`;
  const st=m.querySelector('.pm-st');let n=0,busy=false;
  const run=async manual=>{if(busy)return;busy=true;if(manual){st.className='pm-st';st.textContent='Checking…'}
    const ok=await check(ord);busy=false;
    if(ok)return done(m,ord,o);
    if(manual){st.textContent='Not seen yet — it can take a minute or two to confirm.'}
    if(++n>40){clearInterval(T)}};
  m.querySelector('.pm-chk').onclick=()=>run(true);
  m.querySelector('.pm-x').onclick=close;
  clearInterval(T);T=setInterval(()=>run(false),30000);
}
function done(m,ord,o){clearInterval(T);burst();
  m.querySelector('.pm-b').innerHTML=`<button class="pm-x" aria-label="Close">×</button><div class="pm-ok">✓</div><h3>${o.price>0?'Unlocked!':'Thank you!'}</h3><p class="by">${o.price>0?'Your download is ready on this page.':'Your support keeps the tracker — and the builders — going.'}</p><p><button type="button" class="btn pri pm-fin">Done</button></p>`;
  m.querySelector('.pm-x').onclick=m.querySelector('.pm-fin').onclick=()=>{close();o.onPaid&&o.onPaid()}}

window.RWPay={cfg:CFG,ready,open,isPaid,pending,recheck,toast};
})();
