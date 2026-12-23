// Server route: tries free model providers in order so one rate limit does not stop the demo.
// Keys live in Vercel environment variables. A variable may hold several keys, comma separated.
import '../prompts.js';

const openaiStyle = (url, modelVar, fallback) => ({
  call: async (key, prompt, signal) => {
    const res = await fetch(url, { method:'POST', signal,
      headers:{ Authorization:`Bearer ${key}`, 'Content-Type':'application/json' },
      body: JSON.stringify({ model: process.env[modelVar] || fallback, temperature: 0.2, messages:[{ role:'user', content: prompt }] }) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return (await res.json()).choices?.[0]?.message?.content;
  },
});
export const PROVIDERS = [
  { name:'Gemini', env:'GEMINI_API_KEY', call: async (key, prompt, signal, json) => {
    const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method:'POST', signal,
      headers:{ 'x-goog-api-key': key, 'Content-Type':'application/json' },
      body: JSON.stringify({ contents:[{ parts:[{ text: prompt }] }], generationConfig: json ? { responseMimeType:'application/json' } : {} }) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return (await res.json()).candidates?.[0]?.content?.parts?.map(p => p.text || '').join('');
  } },
  { name:'Groq', env:'GROQ_API_KEY', ...openaiStyle('https://api.groq.com/openai/v1/chat/completions', 'GROQ_MODEL', 'openai/gpt-oss-20b') },
  { name:'OpenRouter', env:'OPENROUTER_API_KEY', ...openaiStyle('https://openrouter.ai/api/v1/chat/completions', 'OPENROUTER_MODEL', 'openrouter/free') },
];
const keysFor = p => (process.env[p.env] || '').split(',').map(k => k.trim()).filter(Boolean);
const parseJson = t => JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));

export async function ask(prompt, json) {
  for (const p of PROVIDERS) for (const key of keysFor(p)) {
    try {
      const text = await p.call(key, prompt, AbortSignal.timeout(7000), json);
      if (!text) throw new Error('empty reply');
      return { provider: p.name, data: json ? parseJson(text) : text.trim() };
    } catch (e) { console.warn(p.name, e.message); }
  }
  return null;
}

const int = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
const word = v => typeof v === 'string' && /^[\p{L}\p{M}\p{N} .]{1,40}$/u.test(v);
const LANGS = ['hinglish', 'tamil', 'kannada', 'english'];
export default async function handler(req, res) {
  if (req.method === 'GET') return res.status(200).json({ configured: PROVIDERS.filter(p => keysFor(p).length).map(p => p.name) });
  if (req.method !== 'POST') return res.status(405).end();
  const origin = req.headers.origin;
  if (origin && new URL(origin).host !== req.headers.host) return res.status(403).end();
  const { task, text, facts: f } = req.body || {};
  let out;
  if (task === 'read' && typeof text === 'string' && text.length > 0 && text.length <= 500) out = await ask(globalThis.PROMPTS.readPrompt(text), true);
  else if (task === 'draft' && f && word(f.person) && word(f.item) && int(f.qty, 5000) && int(f.pieces, 5000) && int(f.ask, 1e8) && (f.when == null || word(f.when)) && (f.lang == null || LANGS.includes(f.lang)))
    out = await ask(globalThis.PROMPTS.draftPrompt({ ...f, fromOffer: !!f.fromOffer }), false);
  else return res.status(400).json({ error:'bad request' });
  return out ? res.status(200).json(out) : res.status(503).json({ error:'no provider answered' });
}
