# Dispatch desk: architecture

A concept prototype for a textile wholesaler: a shop that still owes money wants more stock. How much to send, and how much to collect first?

## Flow

```
WhatsApp order (text)          Notebook photo (optional)
        |                               |
        +----------> /api/ai <----------+
              Gemini, then Groq, then OpenRouter
                          |
              item, quantity, offer, ledger lines
                          |
                  rules.js  (no AI)
          payment score, credit limit, safe split
                          |
          Owner: change, approve or stop
                          |
      Draft message (checked) + payment link (simulated)
                          |
      Outcome updates the shop record on the device
      Decision row saved to Supabase (insert-only)
```

## Files

| File | What it does |
| --- | --- |
| index.html, style.css | App shell and look |
| app.js | Screens and flow |
| rules.js | Score, limit, split and notebook sums |
| ai.js | Calls the AI, checks its output, fallback templates |
| prompts.js | The three prompts, shared by browser and server |
| api/ai.js | Server route with provider fallback and input checks |
| data.js | Made-up shops and orders |
| store.js | Decision log |
| tests/ | Rules, API, language and notebook tests |

## Design choices

- AI reads and drafts. It never does the money maths.
- A missing item or quantity stays missing, and the owner is asked.
- A draft is used only if its amount and piece count match what was approved.
- AI provider keys sit only in Vercel environment variables. The key in config.js is Supabase's publishable key, which is meant for browsers.

## Limits

Payments and WhatsApp sending are simulated. All data is made up. There is no login and no sync between devices.

## Run

`npm test` runs the tests. Deploy on Vercel with no build step and at least one key from `.env.example`.
