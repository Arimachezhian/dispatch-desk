import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import vm from 'node:vm';
const ctx = vm.createContext({});
vm.runInContext(['data.js','rules.js'].map(f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8')).join('\n') + ';this.api={SHOPS,ORDERS,ITEMS,recommend,score,limitFor}', ctx);
const { SHOPS, ORDERS, ITEMS, recommend, limitFor } = ctx.api;
const run = id => { const o = ORDERS.find(x => x.id === id); return recommend(SHOPS[o.shop], ITEMS[o.saved.item], o.saved.qty, o.saved.offer); };
test('offer in the message changes the suggestion', () => { const r = run('o1'); assert.equal(r.ask, 25000); assert.equal(r.pieces, 15); assert.equal(r.rulesOnly.ask, 30000); assert.equal(r.rulesOnly.pieces, 20); });
test('very old debt holds the goods', () => assert.equal(run('o5').pieces, 0));
test('new shop pays in advance', () => { const r = run('o6'); assert.equal(r.kind, 'trial'); assert.equal(r.ask, r.pieces * 420); });
test('a tiny offer does not lower the ask', () => assert.equal(recommend(SHOPS.laxmi, ITEMS.banarasi, 40, 5000).ask, 30000));
test('a big offer is capped at what they owe', () => assert.equal(recommend(SHOPS.laxmi, ITEMS.banarasi, 40, 500000).ask, 84000));
test('one missed promise lowers the limit', () => { const s = { ...SHOPS.laxmi }; assert.equal(limitFor(s), 100000); s.promisesMade++; assert.equal(limitFor(s), 75000); });
test('Tamil, Kannada and English sample orders', () => {
  assert.deepEqual([run('o7').pieces, run('o7').ask], [50, 20000]);
  assert.deepEqual([run('o8').pieces, run('o8').ask], [40, 8000]);
  assert.deepEqual([run('o9').pieces, run('o9').ask, run('o9').rulesOnly.pieces], [20, 15000, 25]);
});
