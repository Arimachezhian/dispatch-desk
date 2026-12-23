import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import vm from 'node:vm';
const ctx = vm.createContext({ window:{}, location:{ protocol:'file:' }, setTimeout });
vm.runInContext(['data.js','rules.js','ai.js'].map(f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8')).join('\n') + ';this.api={SHOPS,ITEMS,templateMessage,draftIsSafe,basicRead}', ctx);
const { SHOPS, ITEMS, templateMessage, draftIsSafe, basicRead } = ctx.api;
test('standard messages carry the approved numbers in all four languages', () => {
  for (const lang of ['hinglish','tamil','kannada','english']) for (const [pieces, ask, fromOffer] of [[20,15000,true],[30,0,false],[0,25000,false],[30,8000,false]]) {
    const d = { shop: SHOPS.murugan, item: ITEMS.cotton, pieces, ask, qty:30, fromOffer, when:'Monday', lang };
    assert.ok(draftIsSafe(templateMessage(d), d), lang + ' ' + templateMessage(d));
  }
});
test('keyword fallback handles Tamil and Kannada', () => {
  const a = basicRead('50 காட்டன் சேலை, 20 ஆயிரம் அனுப்பறேன்'); assert.deepEqual([a.item, a.qty, a.offer, a.language], ['cotton', 50, 20000, 'tamil']);
  const b = basicRead('40 ಕುರ್ತಿ ಬೇಕು, 10 ಸಾವಿರ ಕಳಿಸುತ್ತೇನೆ'); assert.deepEqual([b.item, b.qty, b.offer, b.language], ['kurti', 40, 10000, 'kannada']);
});
