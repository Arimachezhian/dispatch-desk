import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import vm from 'node:vm';
const ctx = vm.createContext({ window:{}, location:{ protocol:'file:' }, setTimeout });
vm.runInContext(['data.js','rules.js','ai.js'].map(f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8')).join('\n') + ';this.api={adjustDues,undoDues,undoable,ownPart,logDues,SHOPS,ITEMS,SAMPLE_LEDGER,recommend,ledgerFigures,cleanLedger,cleanRead,basicRead,draftIsSafe}', ctx);
const { adjustDues, undoDues, undoable, ownPart, logDues, SHOPS, ITEMS, SAMPLE_LEDGER, recommend, ledgerFigures, cleanLedger, cleanRead, basicRead, draftIsSafe } = ctx.api;
test('sample page: totals, overdue, oldest bill', () => {
  const f = ledgerFigures(SAMPLE_LEDGER);
  assert.deepEqual([f.total, f.computed, f.check, f.overdue, f.oldestDays], [96000, 96000, 'match', 52000, 72]);
});
test('the notebook figure changes the suggestion', () => {
  const r = recommend({ ...SHOPS.laxmi, due:96000 }, ITEMS.banarasi, 40, 25000);
  assert.deepEqual([r.pieces, r.ask], [10, 25000]);
});
test('a total that does not add up is flagged', () => assert.equal(ledgerFigures({ ...SAMPLE_LEDGER, balance:69000 }).check, 'mismatch'));
test('doubtful pages are rejected whole', () => {
  assert.equal(cleanLedger({ readable:false, entries:[], balance:5000 }), null);
  assert.equal(cleanLedger({ readable:true, entries:[{ bill:'4O00', paid:0 }], balance:null }), null);
  assert.equal(cleanLedger({ readable:true, entries:[], balance:null }), null);
});
test('unclear orders are not filled in', () => {
  for (const r of [basicRead('Bhai wahi wala maal bhej do jaldi.'), cleanRead({ item:null, qty:null })]) assert.deepEqual([r.item, r.qty], [null, null]);
  assert.equal(cleanRead({}), null);
});
test('amount may sit before or after the rupee sign', () => {
  const d = { pieces:40, ask:8000 };
  assert.ok(draftIsSafe('40 pieces, 8000 ₹ please', d)); assert.ok(!draftIsSafe('40 pieces, 9000 ₹ please', d));
});
const shop = () => JSON.parse(JSON.stringify(SHOPS.laxmi));
test('an owner change is marked, counted and can be undone', () => {
  const s = shop(); adjustDues(s, { total:96000, overdue:52000, oldestDays:72, reason:'notebook', via:'notebook photo' });
  assert.deepEqual([s.due, ownPart(s), s.log[0].by], [96000, 12000, 'owner']);
  assert.ok(undoDues(s)); assert.deepEqual([s.due, s.oldestDays, ownPart(s)], [84000, 48, 0]);
});
test('only money received counts as a recent payment', () => {
  const a = shop(), b = shop(), change = { total:74000, overdue:42000, oldestDays:48, via:'typed' };
  adjustDues(a, { ...change, reason:'cash' }); adjustDues(b, { ...change, reason:'discount' });
  assert.deepEqual([a.lastPaidDays, b.lastPaidDays], [0, 19]);
});
test('nothing can be undone past a verified payment', () => {
  const s = shop(); adjustDues(s, { total:96000, overdue:52000, oldestDays:72, reason:'fix', via:'typed' });
  s.due -= 25000; logDues(s, 'verified', 'Paid by payment link', 96000);
  assert.equal(undoable(s), null); assert.equal(undoDues(s), false);
});
