const $app = document.getElementById('app');
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone = o => JSON.parse(JSON.stringify(o));
const fresh = () => ({ v:5, view:'home', shops: clone(SHOPS), orders: clone(ORDERS), cur:null, jobs:{}, receipts:[], events:[] });
let S = fresh(), toastTimer, shot = null; // the notebook photo is shown, never saved

const order = () => S.orders.find(o => o.id === S.cur);
const job = () => S.jobs[S.cur];
const shopOf = o => S.shops[o.shop];
const itemOf = j => ITEMS[j.read.item];
const save = () => { try { localStorage.setItem('dd-state', JSON.stringify(S)); } catch (e) {} };
function go(view) { S.view = view; render(); window.scrollTo(0, 0); $app.scrollTop = 0; }

const I = {
  back:'<path d="M19 12H5M11 18l-6-6 6-6"/>', qr:'<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 20h1"/>',
  link:'<path d="M3 6h18v12H3zM3 10h18M7 14h3"/>', page:'<path d="M6 3h9l4 4v14H6zM9 12h7M9 16h5"/>', more:'<path d="M5 12h.01M12 12h.01M19 12h.01"/>',
  share:'<path d="M18 8a3 3 0 100-6 3 3 0 000 6zM6 15a3 3 0 100-6 3 3 0 000 6zM18 22a3 3 0 100-6 3 3 0 000 6zM8.6 10.6l6.8-4M8.6 13.4l6.8 4"/>',
  truck:'<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7M7 19a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM17 19a1.5 1.5 0 100-3 1.5 1.5 0 000 3z"/>',
  home:'<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>', txn:'<path d="M7 4v14M3 14l4 4 4-4M17 20V6M13 10l4-4 4 4"/>', grid:'<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>',
  user:'<path d="M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c1-4 4-6 8-6s7 2 8 6"/>', repeat:'<path d="M4 8h13l-3-3M20 16H7l3 3"/>', chev:'<path d="M9 6l6 6-6 6"/>',
};
const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;

async function openOrder(id) {
  S.cur = id;
  const j = S.jobs[id];
  if (j) return go(j.stage === 'reading' ? 'order' : j.stage);
  S.jobs[id] = { stage:'reading' }; go('order');
  const o = order(), read = await readOrder(o.text, o.saved);
  const nj = S.jobs[id]; if (!nj || nj.stage !== 'reading') return;
  nj.read = read; nj.stage = 'order'; decide(nj, o); if (S.cur === id) render();
}
function decide(j, o) {
  if (!j.read.item || !j.read.qty) { j.rec = null; return; } // unclear order: ask, don't guess
  j.rec = recommend(shopOf(o), ITEMS[j.read.item], j.read.qty, j.read.offer);
  j.pieces = j.rec.pieces; j.ask = j.rec.ask; j.reason = '';
}
const edited = j => j.pieces !== j.rec.pieces || j.ask !== j.rec.ask;
const fromOffer = j => j.rec.usedOffer && j.ask === j.rec.ask;
const details = (j, o) => ({ shop: shopOf(o), item: itemOf(j), pieces: j.pieces, ask: j.ask, qty: j.read.qty, fromOffer: fromOffer(j), when: j.read.offerWhen, lang: j.read.language });
function record(event) {
  const o = order(), j = job(), s = shopOf(o), r = j.rec;
  S.events.unshift({ shop: o.shop, event, pieces: j.pieces, ask: j.ask });
  audit({ shop: s.name, event, order_text: o.text.slice(0, 600), suggested_pieces: r.pieces, suggested_ask: r.ask, approved_pieces: j.pieces, approved_ask: j.ask,
    offer_amount: j.read.offer || null, payment_score: r.score ? r.score.total : null, reason: j.reason || null, read_by: j.read.source });
}

async function approve() {
  const o = order(), j = job();
  j.stage = 'send'; j.message = templateMessage(details(j, o)); j.draftBy = null; j.drafting = true; j.touched = false;
  j.linkId = 'DEMO-' + o.id.toUpperCase() + '-' + j.ask;
  record('approved'); go('send');
  const live = await draftMessage(details(j, o));
  j.drafting = false;
  if (live && !j.touched && j.stage === 'send') { j.message = live.text; j.draftBy = live.by; }
  if (S.cur === o.id && S.view === 'send') render(); else save();
}
function send() { const j = job(); if (j.ask > 0) { j.stage = 'wait'; go('wait'); } else finish(); }
function snapshot(s) { const sc = score(s); return { due: s.due, overdue: s.overdue, score: sc && sc.total, band: sc && sc.band, limit: limitFor(s) }; }
function finish() {
  const o = order(), j = job(), s = shopOf(o);
  j.before = snapshot(s); j.missed = false;
  if (j.ask) {
    const was = s.due;
    s.due -= j.ask; s.overdue = Math.max(0, s.overdue - j.ask); s.payments.push(j.ask); s.lastPaidDays = 0; if (!s.overdue) s.oldestDays = 0;
    if (fromOffer(j)) { s.promisesMade++; s.promisesKept++; }
    logDues(s, 'verified', 'Paid by payment link', was);
    S.receipts.unshift({ who: s.name, amount: j.ask, link: j.linkId });
    record('paid');
  }
  j.after = snapshot(s); j.stage = 'done'; go('done');
}
function missed() {
  const o = order(), j = job(), s = shopOf(o);
  j.before = snapshot(s); j.missed = true; s.promisesMade++; record('missed');
  j.after = snapshot(s); j.stage = 'done'; go('done');
}
function dispatch() {
  const o = order(), j = job(), s = shopOf(o);
  const was = s.due;
  s.due += j.pieces * itemOf(j).rate; logDues(s, 'app', 'Goods dispatched', was); j.dispatched = true; j.after = snapshot(s); record('dispatched'); render();
}
function setVal(key, v) {
  const o = order(), j = job(), s = shopOf(o), item = itemOf(j);
  v = Math.round(+v || 0);
  if (key === 'pieces') j.pieces = Math.max(0, Math.min(v, j.read.qty, item.stock)); else j.ask = v;
  j.ask = Math.max(0, Math.min(j.ask, maxAsk(s, item, j.pieces)));
  render();
}

const head = (title, sub, back) => `<header><button class="back" data-a="${back}" aria-label="Back">${icon('back')}</button><h1>${title}${sub ? `<small>${sub}</small>` : ''}</h1></header>`;
const nav = cur => `<nav>${[['home','Home','home'],['txns','Transactions','txn'],['products','Products','grid'],['account','Account','user']].map(([v,t,i]) => `<button data-a="${v}" ${cur===v?'aria-current="page"':''}>${icon(i)}${t}</button>`).join('')}</nav>`;
const row = (ic, title, sub, act, extra='') => `<button class="item ${extra}" data-a="${act}"><span class="ic">${icon(ic)}</span><div><b>${title}</b><p>${sub}</p></div>${icon('chev')}</button>`;
const owes = s => s.overdue ? `<span class="tag bad">${inr(s.overdue)} overdue</span>` : s.due ? `<span class="tag good">${inr(s.due)} due, none late</span>` : '<span class="tag warn">No history</span>';
const stageTag = j => !j ? '' : j.stage==='order' && j.read && !j.rec ? '<span class="tag warn">Needs your input</span>' : j.dispatched ? '<span class="tag good">Dispatched</span>' : j.stage==='wait' ? '<span class="tag warn">Waiting for payment</span>' : j.stage==='done' ? (j.missed ? '<span class="tag bad">Payment missed</span>' : '<span class="tag good">Ready to dispatch</span>') : j.stage==='stopped' ? '<span class="tag bad">Not sending</span>' : '';
const overdueTotal = () => Object.values(S.shops).reduce((a, s) => a + s.overdue, 0);
const waiting = () => S.orders.filter(o => !S.jobs[o.id] || ['reading','order','send'].includes(S.jobs[o.id].stage)).length;
const deskRow = () => row('truck', 'Dispatch desk <span class="tag blue">New</span>', `${waiting()} WhatsApp orders to decide, ${inr(overdueTotal())} overdue`, 'desk', 'new');
const sourceText = src => src === 'saved' ? 'Saved sample reading (no AI reachable)' : src === 'basic' ? 'Keyword reading (no AI reachable)' : `Read by ${esc(src)} just now`;

const VIEWS = {
  home() {
    const got = 48500 + S.receipts.reduce((a, r) => a + r.amount, 0);
    return `<div class="hero"><div class="who"><span class="avatar">SK</span>Shree Kamal Textiles</div>
      <p class="label" style="margin-top:22px">COLLECTED TODAY</p><p class="big">${inr(got)}<small>.00</small></p>
      <div class="settle"><p class="label">NEXT SETTLEMENT</p><b>${inr(112000)}</b><span>Arriving tomorrow</span></div></div>
      <main class="sheet"><div class="tiles">${[['qr','QR<br>Codes'],['link','Payment<br>Links'],['page','Payment<br>Pages'],['more','More<br>Options']].map(([i,t]) => `<button data-a="${i==='more'?'products':'soon'}"><i>${icon(i)}</i><span>${t}</span></button>`).join('')}</div>
      ${deskRow()}
      ${row('share', 'Your payment link', 'pay.example/@shreekamaltextiles', 'soon')}
      <h2>Payment Trends</h2><div class="bars" role="img" aria-label="Sample weekly collections">${[38,55,42,70,48,82,64].map(h=>`<i style="height:${h}%"></i>`).join('')}</div><div class="axis">${['Thu','Fri','Sat','Sun','Mon','Tue','Wed'].map(d=>`<span>${d}</span>`).join('')}</div>
      <p class="mute" style="margin-top:18px;text-align:center"><button class="link" data-a="reset">Reset demo data</button></p></main>` + nav('home');
  },
  txns() {
    const rows = [...S.receipts.map(r => [r.who, 'Payment link · today', r.amount]), ['Meera Boutique','UPI · today',18500], ['Kavya Fashions','UPI · today',30000], ['Ritu Collections','Card · 22 Dec',7000]];
    return `<main><h1 class="page">Transactions</h1><div class="list">${rows.map(([w,m,a]) => `<div class="item"><div><b>${esc(w)}</b><p>${m}</p></div><div style="flex:none;text-align:right"><b>${inr(a)}</b><br><span class="tag good">Captured</span></div></div>`).join('')}</div></main>` + nav('txns');
  },
  products() {
    return `<main><h1 class="page">Products</h1><h2>Share and Collect</h2><div class="row" style="justify-content:flex-start;gap:14px"><div class="qr" role="img" aria-label="Placeholder pattern, not a working QR"></div><div><b>Shree Kamal Textiles</b><p class="mute">Sample pattern, not a working QR</p></div></div>
      <div class="list">${row('truck','Dispatch desk <span class="tag blue">New</span>','Decide what to send before you dispatch','desk')}${row('link','Payment Links','Collect payments by sharing a link','soon')}${row('qr','QR Codes','Collect payments with a QR','soon')}${row('page','Payment Pages','Create a branded payment page','soon')}${row('repeat','Subscriptions','Automate recurring payments','soon')}</div></main>` + nav('products');
  },
  account() {
    return `<main><h1 class="page">Account</h1><div class="list">${row('user','Shree Kamal Textiles','Business profile','soon')}${row('txn','Settlements','Bank transfers and timing','soon')}${row('page','Reports','Download statements','soon')}${row('share','Help and support','Raise a ticket','soon')}</div></main>` + nav('account');
  },
  desk() {
    return head('Dispatch desk', `${inr(overdueTotal())} overdue`, 'home') + `<main>` +
      S.orders.map(o => { const s = shopOf(o), j = S.jobs[o.id], sc = score(s);
        return `<button class="card" data-a="open" data-id="${o.id}"><span class="row"><b>${esc(s.name)}</b><span class="mute">${esc(o.time)}</span></span><span class="clip">${esc(o.text)}</span><span class="row">${stageTag(j) || owes(s)}<span class="mute">${sc ? `Score ${sc.total} · ${sc.band}` : 'No score yet'}</span></span></button>`; }).join('') +
      `<button class="btn alt" data-a="paste">Add a WhatsApp message</button></main>`;
  },
  paste() {
    return head('Add an order', 'Paste what the shop sent', 'desk') + `<main><h2><label for="pshop">Shop</label></h2><select id="pshop">${Object.entries(S.shops).map(([k,s])=>`<option value="${k}">${esc(s.name)}</option>`).join('')}</select>
      <h2><label for="ptext">Message</label></h2><textarea id="ptext" rows="4" maxlength="500" placeholder="Hinglish, Tamil, Kannada or English. For example: Bhai 30 cotton saree bhej do"></textarea>
      <button class="btn" data-a="addPaste">Read this order</button></main>`;
  },
  order() {
    const o = order(), j = job(), s = shopOf(o);
    let h = head(esc(s.name), `${s.town} · buying since ${s.since}`, 'desk') + `<main><div class="bubble">${esc(o.text)}</div>`;
    if (j.stage === 'reading') return h + `<p class="card" role="status">Reading the message…</p></main>`;
    if (j.read.english && j.read.language !== 'english') h += `<p class="meaning"><b>In English:</b> ${esc(j.read.english)}</p>`;
    if (!j.rec) return h + unclearForm(j, o) + '</main>';
    const item = itemOf(j), r = j.rec, sc = r.score;
    h += `<div class="card"><div class="row"><b>${j.read.qty} × ${item.name}</b><b>${inr(j.read.qty*item.rate)}</b></div>
      ${j.read.offer ? `<p><span class="tag good">Offers ${inr(j.read.offer)}${j.read.offerWhen ? ' on ' + esc(j.read.offerWhen) : ''}</span></p>` : ''}
      ${j.read.promise ? `<p>Promise: ${esc(j.read.promise)}</p>` : ''}${j.read.note ? `<p class="mute">${esc(j.read.note)}</p>` : ''}
      ${j.read.confidence === 'low' ? '<span class="tag warn">Check this before deciding</span>' : ''}
      <details id="fix"><summary class="mute">${sourceText(j.read.source)}. Fix it</summary>
        <label class="mute" for="fitem">Item</label><select id="fitem">${Object.entries(ITEMS).map(([k,v])=>`<option value="${k}" ${k===j.read.item?'selected':''}>${v.name}</option>`).join('')}</select>
        <label class="mute" for="fqty">Pieces</label><input id="fqty" class="field" type="number" min="1" max="5000" value="${j.read.qty}">
        <label class="mute" for="foffer">Amount they offered (leave blank if none)</label><input id="foffer" class="field" type="number" min="0" value="${j.read.offer || ''}">
        <button class="link" data-a="fix">Update suggestion</button></details></div>`;

    const word = r.kind === 'hold' ? `Hold the goods. Ask for ${inr(r.ask)}.` : r.kind === 'trial' ? `Send ${r.pieces}, paid in advance.` :
      r.ask ? `Send ${r.pieces} of ${r.qty}. Collect ${inr(r.ask)} first.` : r.pieces === r.qty ? `Send all ${r.qty}.` : `Send ${r.pieces} of ${r.qty}.`;
    const differs = r.rulesOnly && (r.rulesOnly.ask !== r.ask || r.rulesOnly.pieces !== r.pieces);
    h += `<h2>Suggestion</h2><div class="card"><span class="tag ${r.confidence==='High'?'good':'warn'}">${r.confidence} confidence</span>
      <p class="answer">${word}</p>${ownNote(s)}<ul class="why">${r.reasons.map(x=>`<li>${x}</li>`).join('')}</ul>
      ${differs ? `<p class="vs">Without reading their offer, fixed rules would send ${r.rulesOnly.pieces} and ask ${inr(r.rulesOnly.ask)}.</p>` : ''}
      ${sc ? `<details id="how"><summary class="mute">How the score works</summary><dl>
        <dt>Pays ${sc.dbt} days past terms (60% weight)</dt><dd>${sc.timing}</dd><dt>Promises kept (25%)</dt><dd>${sc.promises}</dd><dt>Recent payment (15%)</dt><dd>${sc.recency}</dd><dt>Payment score</dt><dd>${sc.total} · ${sc.band}</dd>
        <dt>Monthly purchase × 2 months × ${sc.factor}</dt><dd>${inr(r.limit)}</dd></dl><p class="mute">Timing uses Dun &amp; Bradstreet's PAYDEX scale. Weights and bands are our assumption.</p></details>` : ''}</div>`;

    const exp = exposure(s, item, j.pieces, j.ask), over = exp > r.limit;
    const n = Math.min(j.read.qty, 80), lit = Math.round(j.pieces / j.read.qty * n);
    h += `<h2>Your call</h2><div class="card">
      <div class="tally" role="img" aria-label="${j.pieces} of ${j.read.qty} pieces will be sent">${Array.from({length:n},(_,i)=>`<i class="${i<lit?'send':''}"></i>`).join('')}</div>
      <p class="mute">${j.pieces} going now, ${j.read.qty-j.pieces} held back</p>
      <div class="stepper"><label for="pieces">Pieces to send<span>${inr(j.pieces*item.rate)} of goods</span></label><div class="ctl">
        <button data-a="step" data-k="pieces" data-d="-5" aria-label="5 fewer pieces" ${j.pieces<=0?'disabled':''}>−</button><input id="pieces" type="number" inputmode="numeric" data-k="pieces" value="${j.pieces}">
        <button data-a="step" data-k="pieces" data-d="5" aria-label="5 more pieces" ${j.pieces>=Math.min(j.read.qty,item.stock)?'disabled':''}>+</button></div></div>
      <div class="stepper"><label for="ask">Collect first<span>rupees</span></label><div class="ctl">
        <button data-a="step" data-k="ask" data-d="-5000" aria-label="₹5,000 less" ${j.ask<=0?'disabled':''}>−</button><input id="ask" type="number" inputmode="numeric" data-k="ask" value="${j.ask}">
        <button data-a="step" data-k="ask" data-d="5000" aria-label="₹5,000 more" ${j.ask>=maxAsk(s,item,j.pieces)?'disabled':''}>+</button></div></div>
      <p style="margin-top:10px">After this they will owe <b>${inr(exp)}</b></p>
      ${r.limit ? `<div class="meter ${over?'over':''}"><b style="width:${Math.min(100, exp/r.limit*100)}%"></b></div><p class="mute">${over ? `<span class="tag bad">${inr(exp-r.limit)} over the limit of ${inr(r.limit)}</span>` : `Within the limit of ${inr(r.limit)}`}</p>`
        : (j.pieces && exp > 0 ? '<span class="tag bad">This is credit with no limit behind it</span>' : '<p class="mute">No new credit</p>')}
      ${edited(j) ? `<p style="margin-top:8px"><b>You changed the suggestion.</b> Why? <span class="mute">Optional</span></p><div class="chips">${['Festival season','Old relationship','I spoke to them','Need the cash','Stock is short'].map(c=>`<button data-a="reason" data-v="${c}" aria-pressed="${j.reason===c}">${c}</button>`).join('')}</div>` : ''}
      </div>
      <details class="card" id="know"><summary>What we know about ${esc(s.name)}</summary><dl>
      <dt>Owes you now</dt><dd>${inr(s.due)}</dd><dt>Of which overdue</dt><dd>${inr(s.overdue)}</dd><dt>Oldest unpaid bill</dt><dd>${s.oldestDays} days</dd>
      <dt>Last payment</dt><dd>${s.lastPaidDays===null?'Never':s.lastPaidDays+' days ago'}</dd><dt>Promises kept</dt><dd>${s.promisesKept} of ${s.promisesMade}</dd>
      <dt>Recent payments</dt><dd>${s.payments.slice(-5).map(p=>p/1000+'k').join(', ')||'None'}</dd></dl>${history(s)}</details>
      <button class="btn alt" data-a="ledger">Update dues: notebook or by hand</button>
      <button class="btn" data-a="approve" ${!j.pieces && !j.ask ? 'disabled':''}>Approve</button><button class="btn alt" data-a="stop">Don't send anything</button></main>`;
    return h;
  },
  ledger() {
    const o = order(), j = job(), s = shopOf(o), l = j.ledger;
    const top = head('Update dues', esc(s.name), 'editAgain') + '<main>';
    const pick = `<input id="lcam" type="file" accept="image/*" capture="environment" class="hidden-file"><label class="btn" for="lcam">Take a photo</label>
      <input id="lfile" type="file" accept="image/*" class="hidden-file"><label class="btn alt" for="lfile">Choose from gallery</label>
      ${o.shop === 'laxmi' ? '<button class="btn alt" data-a="sample">Try the sample Laxmi page</button>' : ''}<button class="btn alt" data-a="typeDues">Type the figures instead</button>
      <p class="mute" style="margin-top:10px">Prototype: use made-up pages only. The photo is read by an outside AI service and this app does not save it.</p>`;
    const photo = shot ? `<img class="shot" src="${shot}" alt="The notebook page you chose">` : '';
    const fields = (total, overdue, preset) => `<label class="mute" for="ltotal">Total they owe (₹)</label><input id="ltotal" class="field" type="number" inputmode="numeric" min="0" value="${total ?? ''}">
      <label class="mute" for="loverdue">Of which overdue, older than 60 days (₹)</label><input id="loverdue" class="field" type="number" inputmode="numeric" min="0" value="${overdue ?? ''}">
      <label class="mute" for="lreason">Why is it changing?</label><select id="lreason"><option value="">Pick a reason</option>${Object.entries(DUE_REASONS).map(([k,v])=>`<option value="${k}" ${k===preset?'selected':''}>${v}</option>`).join('')}</select>
      <p class="change" id="lchange" role="status">${changeText(s.due, total)}</p>
      <p class="mute">Saved as <span class="tag warn">Added by you</span>. You can undo it.</p>
      <button class="btn" data-a="useDues">Confirm change</button>`;
    if (l.step === 'reading') return top + photo + '<p class="card" role="status">Reading the page…</p></main>';
    if (l.step === 'typing') return top + `<p class="mute">The app has ${inr(s.due)}, of which ${inr(s.overdue)} overdue.</p>` + fields() + '</main>';
    if (l.step === 'unreadable' || l.step === 'unavailable') return top + photo + `<p class="card" role="alert"><b>${l.step === 'unreadable' ? "Couldn't read this page" : "Photo reading isn't available here"}</b><br>
      ${l.step === 'unreadable' ? 'Nothing has been filled in. Retake it flat in good light, or type the figures.' : 'Nothing has been filled in. Type the figures, or try again on the hosted site.'}</p>${pick}</main>`;
    if (l.step === 'review') {
      const f = l.figures, other = l.page.shop && !l.page.shop.toLowerCase().includes(s.name.split(' ')[0].toLowerCase());
      const check = f.check === 'match' ? `<span class="tag good">Lines add up to ${inr(f.computed)}</span>` : f.check === 'mismatch'
        ? `<span class="tag bad">Lines add to ${inr(f.computed)}, the page says ${inr(l.page.balance)}. Check before using.</span>` : '<span class="tag warn">No total to check against</span>';
      return top + photo + (other ? `<p class="card" role="alert"><span class="tag bad">Check the shop</span> This page says “${esc(l.page.shop)}”.</p>` : '') +
        `<div class="card">${check}<table class="lines">${l.page.entries.map(e => `<tr><td>${e.date ? e.date.slice(8) + '/' + e.date.slice(5,7) : '?'}</td><td>${esc(e.label)}</td><td>${e.bill ? inr(e.bill) : '−' + inr(e.paid)}</td></tr>`).join('')}</table>
        <p class="mute">${l.source === 'saved' ? 'Saved sample reading (no AI reachable)' : `Read by ${esc(l.source)} just now`}</p></div>
        <p>The app has ${inr(s.due)}. Correct anything before using the page.</p>${fields(f.total, f.overdue, 'notebook')}<button class="btn alt" data-a="ledger">Try another photo</button></main>`;
    }
    return top + `<p class="card">Take a photo of the page or old bill for this shop. You check the figures before anything changes.</p>${pick}</main>`;
  },
  send() {
    const o = order(), j = job(), s = shopOf(o), item = itemOf(j);
    const fee = j.ask * 0.02 * 1.18;
    const msg = `<h2><label for="message">Message</label></h2><textarea id="message" rows="5">${esc(j.message)}</textarea>
      <p class="mute" role="status">${j.drafting ? 'Writing a better draft…' : j.draftBy ? `Drafted by ${esc(j.draftBy)}. Edit anything.` : 'Standard draft. Edit anything.'}</p>`;
    if (!j.ask) return head('Send message', esc(s.name), 'editAgain') + `<main>${msg}<button class="btn" data-a="send">Send and release goods</button></main>`;
    return head('New Payment link', '', 'editAgain') + `<main><p class="amount">${inr(j.ask)}</p>
      <p class="desc">${j.pieces ? `Part payment before dispatch of ${j.pieces} ${item.short}` : 'Payment towards old bills'}</p>
      <h2>Customer Details</h2><div class="card"><b>${esc(s.person)}</b><p class="mute">${esc(s.name)} · +91 90000 00000 (made up)</p></div>
      ${msg}<p class="mute" style="margin-top:8px">Link: pay.example/${j.linkId} <span class="tag warn">Simulated</span><br>Assumed fee about ${inr(fee)} (2% + GST)</p>
      <button class="btn" data-a="send">Send on WhatsApp</button><p class="mute" style="text-align:center;margin-top:6px">Nothing is really sent in this prototype.</p></main>`;
  },
  wait() {
    const o = order(), j = job(), s = shopOf(o);
    return head('Waiting for payment', esc(s.name), 'desk') + `<main><div class="bubble">${esc(j.message)}<br><b>pay.example/${j.linkId}</b></div>
      <div class="card"><p class="answer">${inr(j.ask)} not received yet</p><p>${j.pieces ? `${j.pieces} pieces stay in your godown until it arrives.` : 'No goods are being sent.'}</p></div>
      <div class="demo"><b>Demo controls</b><p class="mute">These stand in for what the app would learn from the payment.</p><button class="btn" data-a="paid">Shop pays ${inr(j.ask)}</button><button class="btn alt" data-a="missed">Date passes, nothing paid</button></div></main>`;
  },
  done() {
    const o = order(), j = job(), s = shopOf(o), item = itemOf(j), b = j.before, a = j.after;
    const title = j.missed ? 'Payment missed' : !j.pieces ? 'Payment received' : j.dispatched ? 'Dispatched' : 'Dispatch released';
    const change = (x, y) => x === y ? y : `${x} → ${y}`;
    return head(title, esc(s.name), 'desk') + `<main><div class="card">
      ${j.missed ? `<span class="tag bad">${inr(j.ask)} not received</span><p class="answer">Keep the goods in the godown</p>`
        : `<span class="tag good">${j.ask ? inr(j.ask) + ' received' : 'No advance needed'}</span><p class="answer">${j.pieces ? `${j.dispatched ? 'Sent' : 'Pack'} ${j.pieces} × ${item.name}` : 'No goods to pack yet'}</p>`}
      ${!j.missed && j.pieces < j.read.qty ? `<p class="mute">${j.read.qty-j.pieces} pieces still on hold</p>` : ''}
      ${!j.missed && j.pieces && !j.dispatched ? '<button class="btn" data-a="dispatch">Mark as dispatched</button>' : ''}</div>
      <h2>What changes next time</h2><div class="card"><dl>
      <dt>Payment score</dt><dd>${a.score === null ? 'Not scored yet' : change(b.score, a.score)}</dd><dt>Risk band</dt><dd>${a.band ? change(b.band, a.band) : 'New'}</dd>
      <dt>Credit limit</dt><dd>${change(inr(b.limit), inr(a.limit))}</dd><dt>Overdue</dt><dd>${change(inr(b.overdue), inr(a.overdue))}</dd><dt>Owes you in total</dt><dd>${change(inr(b.due), inr(a.due))}</dd></dl>
      <p class="mute" style="margin-top:8px">${edited(j) ? `Recorded: we suggested ${j.rec.pieces} pieces and ${inr(j.rec.ask)}, you chose ${j.pieces} and ${inr(j.ask)}${j.reason ? ' (' + j.reason.toLowerCase() + ')' : ''}.` : 'Recorded: you accepted the suggestion as it was.'}</p></div>
      <button class="btn alt" data-a="desk">Back to orders</button></main>`;
  },
  stopped() {
    const s = shopOf(order());
    return head('Nothing sent', esc(s.name), 'desk') + `<main><p class="card">No message, no link and no goods. The order stays here if you change your mind.</p>
      <button class="btn" data-a="editAgain">Decide again</button><button class="btn alt" data-a="desk">Back to orders</button></main>`;
  },
};

function unclearForm(j, o) {
  const missing = !j.read.item && !j.read.qty ? 'which item or how many' : !j.read.item ? 'which item' : 'how many';
  return `<div class="card"><span class="tag warn">Not enough to decide</span><p class="answer">The message doesn't say ${missing}.</p>
    <p class="mute">${j.read.note ? esc(j.read.note) + '. ' : ''}No suggestion until you fill this in. ${sourceText(j.read.source)}.</p>
    <label class="mute" for="fitem">Item</label><select id="fitem"><option value="">Pick an item</option>${Object.entries(ITEMS).map(([k,v])=>`<option value="${k}" ${k===j.read.item?'selected':''}>${v.name}</option>`).join('')}</select>
    <label class="mute" for="fqty">Pieces</label><input id="fqty" class="field" type="number" inputmode="numeric" min="1" max="5000" value="${j.read.qty || ''}">
    <label class="mute" for="foffer">Amount they offered (leave blank if none)</label><input id="foffer" class="field" type="number" min="0" value="${j.read.offer || ''}">
    <button class="btn" data-a="fix">Get suggestion</button></div>
    <div class="card"><b>Or ask the shop</b><p class="bubble" style="margin:8px 0 0">${esc(clarifyMessage(shopOf(o), j.read.language))}</p><button class="btn alt" data-a="askShop">Send this question</button></div>`;
}

function showLedger(step, extra = {}) { job().ledger = { step, ...extra }; if (S.view === 'ledger') render(); }
async function readPhoto(src, sample) {
  const id = S.cur, j = job();
  shot = src; showLedger('reading');
  let out;
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
    const k = Math.min(1, 1400 / Math.max(img.width, img.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    out = await readLedger(c.toDataURL('image/jpeg', 0.85).split(',')[1]);
  } catch (e) { out = { status:'unreadable' }; }
  if (sample && out.status === 'unavailable') out = { status:'ok', page: SAMPLE_LEDGER, source:'saved' };
  if (S.cur !== id || S.jobs[id] !== j || j.ledger?.step !== 'reading') return; // owner moved on
  showLedger(out.status === 'ok' ? 'review' : out.status, out.status === 'ok' ? { page: out.page, source: out.source, figures: ledgerFigures(out.page) } : {});
}
const signed = v => (v < 0 ? '−' : '+') + inr(Math.abs(v));
const changeText = (was, total) => total === undefined || total === null || total === '' ? `Now ${inr(was)}` : `${inr(was)} → ${inr(+total)}${+total === was ? ' (no change)' : ` (${signed(total - was)})`}`;
function ownNote(s) {
  if (!ownEntries(s).length) return '';
  const part = ownPart(s), text = part > 0 ? `${inr(part)} of the ${inr(s.due)} they owe comes from your own entries.`
    : part < 0 ? `Your own entries lower what they owe by ${inr(-part)}.` : 'You changed how much of the balance is overdue.';
  return `<p class="vs"><span class="tag warn">Added by you</span> ${text}</p>`;
}
function history(s) {
  const log = s.log || [];
  if (!log.length) return '';
  const last = undoable(s);
  const tag = e => e.by === 'verified' ? '<span class="tag good">Verified</span>' : e.by === 'app' ? '<span class="tag blue">From the app</span>' : '<span class="tag warn">Added by you</span>';
  return `<p style="margin-top:12px"><b>Balance history</b></p><ul class="hist">${log.slice().reverse().map(e => `<li class="${e.undone ? 'undone' : ''}">
    <div class="row"><b>${signed(e.to - e.from)}</b>${e.undone ? '<span class="tag">Undone</span>' : tag(e)}</div>
    <span class="mute">${esc(e.reason)}${e.via ? ' · ' + esc(e.via) : ''} · ${inr(e.from)} → ${inr(e.to)}</span>
    ${e === last ? '<button class="link" data-a="undoDues">Undo</button>' : ''}</li>`).join('')}</ul>
    <p class="mute">Only payment-link payments count as verified (simulated here).</p>`;
}
// every undecided order from this shop is worked out again
function redecide(shopId) {
  S.orders.filter(x => x.shop === shopId).forEach(x => { const k = S.jobs[x.id]; if (k && k.stage === 'order' && k.read) decide(k, x); });
}
function useDues() {
  const j = job(), o = order(), s = shopOf(o);
  const num = id => { const v = document.getElementById(id).value.trim(); return v === '' ? null : Math.round(+v); };
  const total = num('ltotal'), overdue = num('loverdue'), reason = document.getElementById('lreason').value;
  if (!(total >= 0 && total <= 1e8) || !(overdue >= 0)) return toast('Fill both figures');
  if (overdue > total) return toast('Overdue cannot be more than the total');
  const same = total === s.due && overdue === s.overdue;
  if (!same && !reason) return toast('Pick a reason');
  if (!same) {
    const via = j.ledger.step === 'review' ? 'notebook photo' : 'typed';
    adjustDues(s, { total, overdue, reason, via, oldestDays: overdue ? j.ledger.figures?.oldestDays ?? s.oldestDays : 0 });
    redecide(o.shop);
  }
  j.ledger = null; shot = null; j.stage = 'order'; go('order'); toast(same ? 'Figures match. Nothing changed.' : 'Dues updated. Suggestion recalculated.');
}

function render() {
  const open = [...$app.querySelectorAll('details[open]')].map(d => d.id);
  const focus = document.activeElement && document.activeElement.id;
  $app.innerHTML = `<p class="concept">Working prototype · sample data · not an official Razorpay app</p>` + VIEWS[S.view]();
  open.forEach(id => { const d = document.getElementById(id); if (d) d.open = true; });
  if (focus) { const el = document.getElementById(focus); if (el) el.focus(); }
  save();
}
function toast(text) {
  clearTimeout(toastTimer); document.querySelector('.toast')?.remove();
  const t = Object.assign(document.createElement('div'), { className:'toast', textContent:text, role:'status' });
  document.body.append(t); toastTimer = setTimeout(() => t.remove(), 1800);
}
const ACTIONS = {
  ...Object.fromEntries(['home','txns','products','account','desk','paste'].map(v => [v, () => go(v)])),
  soon: () => toast('Not built in this concept'),
  reset: () => { S = fresh(); go('home'); },
  open: b => openOrder(b.dataset.id),
  addPaste: () => {
    const text = document.getElementById('ptext').value.trim(); if (!text) return document.getElementById('ptext').focus();
    const id = 'p' + (S.orders.length + 1);
    S.orders.unshift({ id, shop: document.getElementById('pshop').value, time:'Now', text });
    openOrder(id);
  },
  ledger: () => { shot = null; job().ledger = { step:'pick' }; go('ledger'); },
  sample: () => readPhoto('sample-ledger.jpg', true),
  typeDues: () => { shot = null; showLedger('typing'); },
  useDues,
  undoDues: () => { const o = order(); if (undoDues(shopOf(o))) { redecide(o.shop); render(); toast('Change undone'); } },
  askShop: () => toast('Simulated: nothing is really sent'),
  fix: () => {
    const o = order(), j = job(), q = Math.round(+document.getElementById('fqty').value);
    if (!document.getElementById('fitem').value) return toast('Pick an item');
    if (!(q > 0 && q <= 5000)) return toast('Pieces must be 1 to 5,000');
    j.read.item = document.getElementById('fitem').value; j.read.qty = q;
    j.read.offer = Math.max(0, Math.round(+document.getElementById('foffer').value || 0)) || null;
    j.read.confidence = 'high'; decide(j, o); render();
  },
  step: b => setVal(b.dataset.k, job()[b.dataset.k] + +b.dataset.d),
  reason: b => { job().reason = job().reason === b.dataset.v ? '' : b.dataset.v; render(); },
  approve, send, paid: finish, missed, dispatch,
  stop: () => { record('stopped'); job().stage = 'stopped'; go('stopped'); },
  editAgain: () => { job().stage = 'order'; job().ledger = null; shot = null; go('order'); },
};
$app.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) ACTIONS[b.dataset.a](b); });
$app.addEventListener('input', e => {
  if (e.target.id === 'ltotal') document.getElementById('lchange').textContent = changeText(shopOf(order()).due, e.target.value);
});
$app.addEventListener('change', e => {
  if (e.target.dataset.k) return setVal(e.target.dataset.k, e.target.value);
  const file = (e.target.id === 'lcam' || e.target.id === 'lfile') && e.target.files[0];
  if (!file) return;
  const reader = new FileReader(); reader.onload = () => readPhoto(reader.result, false); reader.readAsDataURL(file);
});
$app.addEventListener('input', e => { if (e.target.id === 'message') { job().message = e.target.value; job().touched = true; save(); } });

function start(saved) {
  if (!saved) { try { saved = JSON.parse(localStorage.getItem('dd-state')); } catch (e) {} }
  if (saved && saved.v === 5) { S = saved; for (const id in S.jobs) { if (S.jobs[id].stage === 'reading') delete S.jobs[id]; else S.jobs[id].ledger = null; } if (S.view === 'ledger') S.view = 'desk'; if (S.cur && !S.jobs[S.cur] && ['order','send','wait','done','stopped'].includes(S.view)) S.view = 'desk'; }
  render();
}
window.claude?.hot?.snapshot?.(() => S);
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data);
