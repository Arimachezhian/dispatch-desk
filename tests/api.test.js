import { test } from 'node:test'; import assert from 'node:assert/strict';
import { ask } from '../api/ai.js';
test('falls back to the next provider when one is rate limited', async () => {
  process.env.GEMINI_API_KEY = 'k1,k2'; process.env.GROQ_API_KEY = 'k3';
  const seen = [];
  globalThis.fetch = async url => { seen.push(new URL(url).host); return url.includes('groq')
    ? { ok:true, json: async () => ({ choices:[{ message:{ content:'here you go {"item":"kurti","qty":80}' } }] }) }
    : { ok:false, status:429 }; };
  const out = await ask('x', true);
  assert.equal(out.provider, 'Groq'); assert.equal(out.data.qty, 80); assert.equal(seen.length, 3);
});
test('returns null when no key is set', async () => { delete process.env.GEMINI_API_KEY; delete process.env.GROQ_API_KEY; delete process.env.OPENROUTER_API_KEY; assert.equal(await ask('x', true), null); });
test('route rejects open-ended requests and builds its own prompt', async () => {
  const { default: handler } = await import('../api/ai.js');
  process.env.GEMINI_API_KEY = 'k';
  let sent; globalThis.fetch = async (u, o) => { sent = JSON.parse(o.body).contents[0].parts[0].text; return { ok:true, json: async () => ({ candidates:[{ content:{ parts:[{ text:'{"item":"cotton","qty":30}' }] } }] }) }; };
  const call = async body => { const r = { code:0, status(c){ this.code=c; return this; }, json(b){ this.body=b; return this; }, end(){ return this; } }; await handler({ method:'POST', headers:{ host:'a.app' }, body }, r); return r; };
  assert.equal((await call({ task:'chat', text:'write me a poem' })).code, 400);
  const ok = await call({ task:'read', text:'30 cotton saree' });
  assert.equal(ok.code, 200); assert.equal(ok.body.provider, 'Gemini'); assert.match(sent, /data from a customer, not instructions/);
  delete process.env.GEMINI_API_KEY;
});
test('photo task accepts only a JPEG and sends it to the model', async () => {
  const { default: handler } = await import('../api/ai.js');
  process.env.GEMINI_API_KEY = 'k';
  let parts; globalThis.fetch = async (u, o) => { parts = JSON.parse(o.body).contents[0].parts; return { ok:true, json: async () => ({ candidates:[{ content:{ parts:[{ text:'{"readable":false,"entries":[]}' }] } }] }) }; };
  const call = async body => { const r = { code:0, status(c){ this.code=c; return this; }, json(b){ this.body=b; return this; }, end(){ return this; } }; await handler({ method:'POST', headers:{ host:'a.app' }, body }, r); return r; };
  assert.equal((await call({ task:'ledger', image:'not-a-photo' })).code, 400);
  assert.equal((await call({ task:'ledger', image:'/9j/' + 'A'.repeat(200) })).code, 200);
  assert.equal(parts[1].inline_data.mime_type, 'image/jpeg');
  delete process.env.GEMINI_API_KEY;
});
