// Decision engine: a transparent scorecard plus fixed caps. No AI does arithmetic here.
const LOT = 5;
const inr = n => '₹' + Math.round(n).toLocaleString('en-IN');
const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m-1] + s[m]) / 2; };
const floorLot = n => Math.floor(n / LOT) * LOT;
const round500 = n => Math.round(n / 500) * 500;

// Days beyond terms, weighted by invoice value (bigger bills count for more)
function daysBeyondTerms(shop) {
  const total = shop.invoices.reduce((a, [amt]) => a + amt, 0);
  return total ? shop.invoices.reduce((a, [amt, d]) => a + amt * d, 0) / total : null;
}
// Dun & Bradstreet's published PAYDEX scale, interpolated between its points
const PAYDEX = [[0,80],[15,70],[22,60],[30,50],[60,40],[90,30],[120,20],[180,0]];
function paydex(dbt) {
  if (dbt <= 0) return 80;
  for (let i = 1; i < PAYDEX.length; i++) {
    const [d0, s0] = PAYDEX[i-1], [d1, s1] = PAYDEX[i];
    if (dbt <= d1) return s0 + (s1 - s0) * (dbt - d0) / (d1 - d0);
  }
  return 0;
}
// Weights and bands are our starting assumption, to be tuned on real outcomes
const WEIGHTS = { timing: 0.6, promises: 0.25, recency: 0.15 };
const BANDS = [{ min:70, band:'A', factor:1 }, { min:50, band:'B', factor:0.75 }, { min:30, band:'C', factor:0.5 }, { min:0, band:'D', factor:0 }];
function score(shop) {
  if (!shop.invoices.length) return null;
  const dbt = daysBeyondTerms(shop);
  const timing = paydex(dbt);
  const promises = shop.promisesMade ? 100 * shop.promisesKept / shop.promisesMade : 75;
  const recency = shop.lastPaidDays === null ? 0 : shop.lastPaidDays <= 30 ? 100 : shop.lastPaidDays <= 60 ? 50 : 0;
  const total = Math.round(WEIGHTS.timing * timing + WEIGHTS.promises * promises + WEIGHTS.recency * recency);
  return { total, dbt: Math.round(dbt), timing: Math.round(timing), promises: Math.round(promises), recency, ...BANDS.find(b => total >= b.min) };
}
// Limit = average monthly purchase x credit period x risk band
function limitFor(shop) { const s = score(shop); return s ? round500(shop.monthly * TERMS_MONTHS * s.factor) : 0; }

function fitPieces(shop, item, want, limit, ask) {
  const fit = Math.max(0, Math.floor((limit - shop.due + ask) / item.rate));
  return fit >= want ? want : floorLot(fit);
}

function recommend(shop, item, qty, offer) {
  const s = score(shop), limit = limitFor(shop), usual = round500(median(shop.payments));
  const want = Math.min(qty, item.stock);
  const r = { qty, want, rate: item.rate, limit, usual, score: s, offer: offer || null, usedOffer: false, reasons: [] };

  if (!s) {
    r.pieces = Math.min(10, want); r.ask = r.pieces * item.rate; r.kind = 'trial'; r.confidence = 'Low';
    r.reasons = ['No payment history with you yet, so there is nothing to score.',
      `A first order of ${r.pieces} pieces, paid in advance, puts none of your money at risk.`];
    return r;
  }
  r.confidence = shop.invoices.length >= 6 && shop.promisesMade >= 4 ? 'High' : 'Medium';
  const old = shop.oldestDays > 90 && shop.lastPaidDays > 60;
  const over = shop.due + want * item.rate - limit;
  const base = shop.overdue > 0 ? Math.min(usual, shop.overdue) : (over > 0 ? Math.min(usual, shop.due) : 0);
  let ask = base, note = '';
  if (offer > 0) {
    if (offer >= base) { ask = Math.min(offer, shop.due); r.usedOffer = ask > 0; note = `They offered ${inr(offer)} themselves, so that is the amount to collect.`; }
    else if (!old && offer >= 0.6 * usual) { ask = offer; r.usedOffer = true; note = `They offered ${inr(offer)}, a bit under their usual ${inr(usual)}. Take it and send fewer pieces.`; }
    else note = `They offered ${inr(offer)}, well under their usual ${inr(usual)}, so ask for more.`;
  }
  r.ask = ask;
  r.pieces = old ? 0 : fitPieces(shop, item, want, limit, ask);
  r.rulesOnly = { ask: base, pieces: old ? 0 : fitPieces(shop, item, want, limit, base) };
  r.kind = r.pieces === 0 ? 'hold' : r.pieces < want ? 'part' : 'full';

  if (old) r.reasons.push(`Oldest bill is ${shop.oldestDays} days old and nothing has come in for ${shop.lastPaidDays} days.`);
  if (note) r.reasons.push(note);
  else if (r.ask) r.reasons.push(`${inr(r.ask)} is ${r.ask === usual ? 'what they usually pay in one go' : 'the full overdue amount'}.`);
  else r.reasons.push('Nothing is overdue, so no payment is needed first.');
  r.reasons.push(limit
    ? `Payment score ${s.total} (band ${s.band}) gives a credit limit of ${inr(limit)}.`
    : `Payment score ${s.total} (band ${s.band}): no new credit until old bills come down.`);
  if (!old && r.pieces < want) r.reasons.push(r.pieces ? `${r.pieces} pieces keeps them inside that limit.` : 'Any goods now would take them past it.');
  return r;
}
function exposure(shop, item, pieces, ask) { return shop.due - ask + pieces * item.rate; }
function maxAsk(shop, item, pieces) { return shop.due + pieces * item.rate; }

// Notebook page: the AI copies the lines, code does the sums
function ledgerFigures(page, today = TODAY) {
  const age = d => d ? Math.round((Date.parse(today) - Date.parse(d)) / 86400000) : Infinity;
  const lines = [...page.entries].sort((a, b) => age(b.date) - age(a.date));
  const billed = lines.reduce((a, l) => a + l.bill, 0), paid = lines.reduce((a, l) => a + l.paid, 0);
  const computed = billed - paid, total = page.balance ?? Math.max(0, computed);
  // bills inside the credit period are not late yet
  const recent = lines.filter(l => age(l.date) <= TERMS_MONTHS * 30).reduce((a, l) => a + l.bill, 0);
  // payments clear the oldest bills first
  let left = paid, oldestDays = null;
  for (const l of lines) {
    const used = Math.min(left, l.bill); left -= used;
    if (l.bill > used && l.date) { oldestDays = age(l.date); break; }
  }
  const check = page.balance === null || !lines.length ? 'unchecked' : computed === page.balance ? 'match' : 'mismatch';
  return { total, computed, check, overdue: lines.length ? Math.max(0, total - recent) : null, oldestDays };
}

// Balance history: payments through the link are verified, everything the owner enters is marked as his
const DUE_REASONS = { cash:'Cash or UPI received', return:'Goods returned', discount:'Discount or settlement',
  outside:'Goods sent outside the app', bounce:'Cheque bounced', notebook:'As per my notebook', fix:'Correcting a wrong figure' };
const liveLog = shop => (shop.log || []).filter(e => !e.undone);
function logDues(shop, by, reason, from, extra = {}) { (shop.log ||= []).push({ by, reason, from, to: shop.due, ...extra }); }
function adjustDues(shop, { total, overdue, oldestDays, reason, via }) {
  const before = { due: shop.due, overdue: shop.overdue, oldestDays: shop.oldestDays, lastPaidDays: shop.lastPaidDays };
  // only money actually received counts as recent payment behaviour
  if (reason === 'cash' && total < shop.due) shop.lastPaidDays = 0;
  Object.assign(shop, { due: total, overdue, oldestDays });
  logDues(shop, 'owner', DUE_REASONS[reason], before.due, { via, before });
}
const ownEntries = shop => liveLog(shop).filter(e => e.by === 'owner');
const ownPart = shop => ownEntries(shop).reduce((a, e) => a + e.to - e.from, 0);
// only the latest change can be undone, and only if the owner made it
const undoable = shop => { const last = liveLog(shop).pop(); return last && last.by === 'owner' ? last : null; };
function undoDues(shop) { const e = undoable(shop); if (e) { Object.assign(shop, e.before); e.undone = true; } return !!e; }
