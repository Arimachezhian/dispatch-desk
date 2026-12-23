// AI reads the order (including any offer to pay) and drafts the message. Numbers are checked before use.
const AI = { sample: null };
AI.ready = (async () => {
  try { AI.sample = window.claude && window.claude.use ? await window.claude.use('sample') : null; } catch (e) { AI.sample = null; }
})();
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);
async function claudeSample() { try { await withTimeout(AI.ready, 2500); } catch (e) {} return AI.sample; }
async function server(body) {
  if (window.claude || !location.protocol.startsWith('http')) return null;
  try {
    const res = await withTimeout(fetch('/api/ai', { method:'POST', headers:{ 'Content-Type':'application/json' }, body: JSON.stringify(body) }), 25000);
    return res.ok ? await res.json() : null;
  } catch (e) { return null; }
}

function basicRead(text) {
  const t = text.toLowerCase().replace(/,(?=\d)/g, '');
  let offer = null, m = t.match(/(\d+(?:\.\d+)?)\s*(hazaar|hazar|thousand|k)\b/);
  if (m) offer = Math.round(+m[1] * 1000);
  else if ((m = t.match(/(?:₹|rs\.?)\s*(\d{3,8})/))) offer = +m[1];
  const rest = m ? t.replace(m[0], ' ') : t;
  const qty = (rest.match(/\d{1,4}/) || [])[0];
  const item = /banarasi|silk/.test(t) ? 'banarasi' : /cotton/.test(t) ? 'cotton' : /georgette/.test(t) ? 'georgette' : /dress|material|suit/.test(t) ? 'dress' : /kurt/.test(t) ? 'kurti' : null;
  return { item: item || 'cotton', qty: qty ? +qty : 10, offer, offerWhen: null, promise: null, note: 'Basic keyword reading. Check item, quantity and offer.', confidence: 'low' };
}
function cleanRead(r) {
  if (!r || !ITEMS[r.item] || !Number.isInteger(r.qty) || r.qty < 1 || r.qty > 5000) return null;
  const offer = Number.isInteger(r.offer) && r.offer > 0 && r.offer <= 10000000 ? r.offer : null;
  const str = v => v ? String(v).slice(0, 160) : null;
  return { item: r.item, qty: r.qty, offer, offerWhen: offer ? str(r.offerWhen) : null, promise: str(r.promise), note: str(r.note) || '', confidence: ['high','medium','low'].includes(r.confidence) ? r.confidence : 'medium' };
}
async function readOrder(text, saved) {
  const sample = await claudeSample();
  if (sample) {
    try {
      const r = cleanRead(await withTimeout(sample.json(readPrompt(text)), 20000));
      if (r) return { ...r, source: 'Claude' };
    } catch (e) {}
  } else {
    const res = await server({ task: 'read', text });
    const r = res && cleanRead(res.data);
    if (r) return { ...r, source: res.provider };
  }
  return { ...(saved || basicRead(text)), source: saved ? 'saved' : 'basic' };
}

function templateMessage(d) {
  const { shop, item, pieces, ask, qty, fromOffer, when } = d;
  if (!pieces) return `Namaste ${shop.person}, order mil gaya. Purana hisaab thoda zyada ho gaya hai. ${inr(ask)} bhej dijiye, phir maal ki baat karte hain. Dhanyavaad.`;
  if (!ask) return `Namaste ${shop.person}, aapke ${pieces} ${item.short} aaj pack kar rahe hain. Dhanyavaad.`;
  const rest = pieces < qty ? ` Baaki ${qty - pieces} hisaab thoda halka hote hi bhej denge.` : '';
  if (fromOffer) return `Namaste ${shop.person}, ${pieces} ${item.short} ready hain. Aapne jo ${inr(ask)} ${when ? when + ' ko ' : ''}bola hai, woh aate hi nikal denge.${rest} Dhanyavaad.`;
  return `Namaste ${shop.person}, ${pieces} ${item.short} ready hain. ${inr(ask)} bhej dijiye to turant nikal denge.${rest} Dhanyavaad.`;
}
// A live draft is used only if it carries the exact numbers the owner approved
function draftIsSafe(text, d) {
  const flat = text.replace(/,(?=\d)/g, '');
  const amounts = (flat.match(/(?:₹|Rs\.?)\s*\d+/gi) || []).map(s => +s.replace(/\D/g, ''));
  if (d.ask && !amounts.includes(d.ask)) return false;
  if (amounts.some(a => a !== d.ask)) return false;
  if (d.pieces && !new RegExp(`(^|\\D)${d.pieces}(\\D|$)`).test(flat)) return false;
  return !/legal|police|notice|court|block|https?:/i.test(text);
}
async function draftMessage(d) {
  const facts = { person: d.shop.person, item: d.item.short, qty: d.qty, pieces: d.pieces, ask: d.ask, fromOffer: d.fromOffer, when: d.when || null };
  const sample = await claudeSample();
  let text = '', by = 'Claude';
  if (sample) {
    try { text = (await withTimeout(sample(draftPrompt(facts)), 20000)).text || ''; } catch (e) {}
  } else {
    const res = await server({ task: 'draft', facts });
    if (res) { text = res.data || ''; by = res.provider; }
  }
  text = String(text).trim();
  return text && draftIsSafe(text, d) ? { text, by } : null;
}
