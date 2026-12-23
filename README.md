# Dispatch desk (concept prototype)

A shop that still owes a textile wholesaler asks for more stock. How much to send, and how much to collect first?

All data is synthetic. Payment links and payments are simulated. Not an official product of any payments company.

## How it decides
1. AI reads the WhatsApp order, including any amount the shop offers to pay.
2. A scorecard rates the shop: value-weighted days past terms on the Dun & Bradstreet PAYDEX scale (60%), promises kept (25%), recent payment (15%). Weights and bands are assumptions.
3. Limit = average monthly purchase x 2 months x risk band.
4. The owner edits, approves or stops. Outcomes update the score.
5. Optional: a photo of the notebook page. AI copies the lines, code does the sums and checks the written total, the owner confirms. Unclear orders and unreadable pages are never guessed.

Balance changes need a reason, are marked "Added by you" and can be undone. Only payment-link payments are marked verified (simulated). The history stays on the device.

Use made-up data only: free AI tiers may use inputs to improve their models.

## Run
- `npm test` for rules and provider fallback.
- Deploy on Vercel (framework preset: Other, no build command). Add at least one key from `.env.example`.
- `npm run eval -- <url>` checks reading accuracy on the deployed site.

## Services
Vercel (hosting), Supabase (audit trail, insert-only), Gemini, Groq and OpenRouter free tiers (reading and drafting).
