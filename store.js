// Audit trail in Supabase. A failure never blocks the merchant.
const SESSION = (() => {
  const make = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
  try { let v = localStorage.getItem('dd-session'); if (!v) localStorage.setItem('dd-session', v = make()); return v; } catch (e) { return make(); }
})();
async function audit(row) {
  if (window.claude) return; // the Claude preview blocks outside requests
  try {
    await fetch(CONFIG.SUPABASE_URL + '/rest/v1/decisions', {
      method: 'POST', keepalive: true,
      headers: { apikey: CONFIG.SUPABASE_KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ session_id: SESSION, ...row }),
    });
  } catch (e) {}
}
