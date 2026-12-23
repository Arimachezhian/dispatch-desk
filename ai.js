// AI reads the order (including any offer to pay) and drafts the message. Numbers are checked before use.
const AI = { sample: null };
AI.ready = (async () => {
  try { AI.sample = window.claude && window.claude.use ? await window.claude.use('sample') : null; } catch (e) { AI.sample = null; }
})();
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);
async function claudeSample() { try { await withTimeout(AI.ready, 2500); } catch (e) {} return AI.sample; }
async function server(body, ms = 25000) {
  if (window.claude || !location.protocol.startsWith('http')) return null;
  try {
    const res = await withTimeout(fetch('/api/ai', { method:'POST', headers:{ 'Content-Type':'application/json' }, body: JSON.stringify(body) }), ms);
    return res.ok ? await res.json() : null;
  } catch (e) { return null; }
}

const LANGS = ['hinglish', 'tamil', 'kannada', 'english'];
function guessLanguage(text) {
  if (/[\u0B80-\u0BFF]/.test(text)) return 'tamil';
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kannada';
  return /\b(bhai|bhej|chahiye|hazaar|hai|dunga|karunga)\b/i.test(text) ? 'hinglish' : 'english';
}
function basicRead(text) {
  const t = text.toLowerCase().replace(/,(?=\d)/g, '');
  let offer = null, m = t.match(/(\d+(?:\.\d+)?)\s*(?:(?:hazaar|hazar|thousand|k)\b|ஆயிரம்|ಸಾವಿರ)/);
  if (m) offer = Math.round(+m[1] * 1000);
  else if ((m = t.match(/(?:₹|rs\.?)\s*(\d{3,8})/))) offer = +m[1];
  const rest = m ? t.replace(m[0], ' ') : t;
  const qty = (rest.match(/\d{1,4}/) || [])[0];
  const item = /banarasi|silk|பனாரஸ்|ಬನಾರಸ್/.test(t) ? 'banarasi' : /cotton|காட்டன்|ಕಾಟನ್/.test(t) ? 'cotton' : /georgette|ஜார்ஜெட்|ಜಾರ್ಜೆಟ್/.test(t) ? 'georgette' : /dress|material|suit|மெட்டீரியல்|ಮೆಟೀರಿಯಲ್/.test(t) ? 'dress' : /kurt|குர்த்தி|ಕುರ್ತಿ/.test(t) ? 'kurti' : null;
  return { item, qty: qty ? +qty : null, offer, offerWhen: null, promise: null, note: 'Basic keyword reading. Check item, quantity and offer.', language: guessLanguage(text), english: null, confidence: 'low' };
}
function cleanRead(r) {
  if (!r || typeof r !== 'object' || !('item' in r || 'qty' in r)) return null;
  // A missing item or quantity stays missing. The owner fills it in; nothing is guessed.
  const item = ITEMS[r.item] ? r.item : null, q = Number(r.qty), qty = Number.isInteger(q) && q >= 1 && q <= 5000 ? q : null;
  const offer = Number.isInteger(r.offer) && r.offer > 0 && r.offer <= 10000000 ? r.offer : null;
  const str = v => v ? String(v).slice(0, 160) : null;
  return { item, qty, offer, offerWhen: offer ? str(r.offerWhen) : null, promise: str(r.promise), note: str(r.note) || '', language: LANGS.includes(r.language) ? r.language : null, english: r.english ? String(r.english).slice(0, 500) : null, confidence: ['high','medium','low'].includes(r.confidence) ? r.confidence : 'medium' };
}
async function readOrder(text, saved) {
  const sample = await claudeSample();
  if (sample) {
    try {
      const r = cleanRead(await withTimeout(sample.json(readPrompt(text)), 20000));
      if (r) return { ...r, language: r.language || guessLanguage(text), source: 'Claude' };
    } catch (e) {}
  } else {
    const res = await server({ task: 'read', text });
    const r = res && cleanRead(res.data);
    if (r) return { ...r, language: r.language || guessLanguage(text), source: res.provider };
  }
  return { ...(saved || basicRead(text)), source: saved ? 'saved' : 'basic' };
}

const TEMPLATES = {
  hinglish: {
    hold: (p, a) => `Namaste ${p}, order mil gaya. Purana hisaab thoda zyada ho gaya hai. ${a} bhej dijiye, phir maal ki baat karte hain. Dhanyavaad.`,
    free: (p, n, i) => `Namaste ${p}, aapke ${n} ${i} aaj pack kar rahe hain. Dhanyavaad.`,
    rest: m => ` Baaki ${m} hisaab thoda halka hote hi bhej denge.`,
    offer: (p, n, i, a, rest, when) => `Namaste ${p}, ${n} ${i} ready hain. Aapne jo ${a} ${when ? when + ' ko ' : ''}bola hai, woh aate hi nikal denge.${rest} Dhanyavaad.`,
    ask: (p, n, i, a, rest) => `Namaste ${p}, ${n} ${i} ready hain. ${a} bhej dijiye to turant nikal denge.${rest} Dhanyavaad.`,
  },
  tamil: {
    hold: (p, a) => `வணக்கம் ${p}, ஆர்டர் கிடைத்தது. பழைய பாக்கி கொஞ்சம் அதிகமாக இருக்கிறது. ${a} அனுப்புங்கள், பிறகு சரக்கு பற்றி பேசலாம். நன்றி.`,
    free: (p, n, i) => `வணக்கம் ${p}, உங்கள் ${n} ${i} இன்று பேக் செய்கிறோம். நன்றி.`,
    rest: m => ` மீதி ${m} பழைய பாக்கி கொஞ்சம் குறைந்ததும் அனுப்புகிறோம்.`,
    offer: (p, n, i, a, rest) => `வணக்கம் ${p}, ${n} ${i} தயாராக உள்ளன. நீங்கள் சொன்ன ${a} வந்ததும் அனுப்பி விடுகிறோம்.${rest} நன்றி.`,
    ask: (p, n, i, a, rest) => `வணக்கம் ${p}, ${n} ${i} தயாராக உள்ளன. ${a} அனுப்பினால் உடனே அனுப்பி விடுகிறோம்.${rest} நன்றி.`,
  },
  kannada: {
    hold: (p, a) => `ನಮಸ್ಕಾರ ${p}, ಆರ್ಡರ್ ಸಿಕ್ಕಿದೆ. ಹಳೆಯ ಬಾಕಿ ಸ್ವಲ್ಪ ಜಾಸ್ತಿ ಆಗಿದೆ. ${a} ಕಳಿಸಿ, ನಂತರ ಮಾಲಿನ ಬಗ್ಗೆ ಮಾತಾಡೋಣ. ಧನ್ಯವಾದ.`,
    free: (p, n, i) => `ನಮಸ್ಕಾರ ${p}, ನಿಮ್ಮ ${n} ${i} ಇವತ್ತು ಪ್ಯಾಕ್ ಮಾಡುತ್ತಿದ್ದೇವೆ. ಧನ್ಯವಾದ.`,
    rest: m => ` ಉಳಿದ ${m} ಹಳೆಯ ಬಾಕಿ ಸ್ವಲ್ಪ ಕಡಿಮೆ ಆದ ಮೇಲೆ ಕಳಿಸುತ್ತೇವೆ.`,
    offer: (p, n, i, a, rest) => `ನಮಸ್ಕಾರ ${p}, ${n} ${i} ರೆಡಿ ಇವೆ. ನೀವು ಹೇಳಿದ ${a} ಬಂದ ತಕ್ಷಣ ಕಳಿಸುತ್ತೇವೆ.${rest} ಧನ್ಯವಾದ.`,
    ask: (p, n, i, a, rest) => `ನಮಸ್ಕಾರ ${p}, ${n} ${i} ರೆಡಿ ಇವೆ. ${a} ಕಳಿಸಿದರೆ ತಕ್ಷಣ ಕಳಿಸುತ್ತೇವೆ.${rest} ಧನ್ಯವಾದ.`,
  },
  english: {
    hold: (p, a) => `Hello ${p}, we have your order. The old balance has built up, so please send ${a} first and then we can talk about the goods. Thank you.`,
    free: (p, n, i) => `Hello ${p}, we are packing your ${n} ${i} today. Thank you.`,
    rest: m => ` The other ${m} will follow once the balance comes down a little.`,
    offer: (p, n, i, a, rest, when) => `Hello ${p}, ${n} ${i} are ready. We will send them as soon as the ${a} you mentioned${when ? ' for ' + when : ''} comes in.${rest} Thank you.`,
    ask: (p, n, i, a, rest) => `Hello ${p}, ${n} ${i} are ready. Send ${a} and we will dispatch right away.${rest} Thank you.`,
  },
};
function templateMessage(d) {
  const { shop, item, pieces, ask, qty, fromOffer, when } = d;
  const lang = TEMPLATES[d.lang] ? d.lang : 'hinglish', T = TEMPLATES[lang];
  const code = { tamil:'ta', kannada:'kn' }[lang];
  const person = code && shop.native ? shop.native : shop.person, name = code ? item[code] : item.short;
  if (!pieces) return T.hold(person, inr(ask));
  if (!ask) return T.free(person, pieces, name);
  const rest = pieces < qty ? T.rest(qty - pieces) : '';
  return T[fromOffer ? 'offer' : 'ask'](person, pieces, name, inr(ask), rest, when);
}
// A live draft is used only if it carries the exact numbers the owner approved
function draftIsSafe(text, d) {
  const flat = text.replace(/,(?=\d)/g, '');
  const amounts = (flat.match(/(?:₹|Rs\.?)\s*\d+|\d+\s*₹/gi) || []).map(s => +s.replace(/\D/g, ''));
  if (d.ask && !amounts.includes(d.ask)) return false;
  if (amounts.some(a => a !== d.ask)) return false;
  if (d.pieces && !new RegExp(`(^|\\D)${d.pieces}(\\D|$)`).test(flat)) return false;
  return !/legal|police|notice|court|block|https?:|போலீஸ்|கோர்ட்|சட்ட|நோட்டீஸ்|ಪೊಲೀಸ್|ಕೋರ್ಟ್|ಕಾನೂನು|ನೋಟಿಸ್/i.test(text);
}
async function draftMessage(d) {
  const facts = { person: d.shop.person, item: d.item.short, qty: d.qty, pieces: d.pieces, ask: d.ask, fromOffer: d.fromOffer, when: d.when || null, lang: d.lang };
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

// ---- A shop's question when the order is unclear
const CLARIFY = {
  hinglish: p => `Namaste ${p}, order mil gaya. Kaunsa maal aur kitne piece bhejna hai? Dhanyavaad.`,
  tamil: p => `வணக்கம் ${p}, ஆர்டர் கிடைத்தது. எந்த சரக்கு, எத்தனை பீஸ் அனுப்ப வேண்டும்? நன்றி.`,
  kannada: p => `ನಮಸ್ಕಾರ ${p}, ಆರ್ಡರ್ ಸಿಕ್ಕಿದೆ. ಯಾವ ಮಾಲು, ಎಷ್ಟು ಪೀಸ್ ಕಳಿಸಬೇಕು? ಧನ್ಯವಾದ.`,
  english: p => `Hello ${p}, we got your message. Which item and how many pieces should we send? Thank you.`,
};
function clarifyMessage(shop, lang) {
  return (CLARIFY[lang] || CLARIFY.hinglish)(['tamil','kannada'].includes(lang) && shop.native ? shop.native : shop.person);
}

// ---- Notebook page
const rupees = v => Number.isInteger(v) && v >= 0 && v <= 100000000;
// Anything doubtful makes the whole page unreadable, so no half-read figure reaches the sums
function cleanLedger(r) {
  if (!r || r.readable === false || !Array.isArray(r.entries) || r.entries.length > 80) return null;
  if (!r.entries.every(e => e && rupees(e.bill || 0) && rupees(e.paid || 0))) return null;
  if (r.balance != null && !rupees(r.balance)) return null;
  const entries = r.entries.map(e => ({ date: /^\d{4}-\d\d-\d\d$/.test(e.date) && !isNaN(Date.parse(e.date)) ? e.date : null,
    label: String(e.label || '').slice(0, 60), bill: e.bill || 0, paid: e.paid || 0 }));
  if (r.balance == null && !entries.some(e => e.bill)) return null;
  return { shop: r.shop ? String(r.shop).slice(0, 80) : null, balance: r.balance ?? null, entries };
}
async function readLedger(image) {
  const res = await server({ task:'ledger', image }, 40000);
  if (!res) return { status:'unavailable' };
  const page = cleanLedger(res.data);
  return page ? { status:'ok', page, source: res.provider } : { status:'unreadable' };
}
