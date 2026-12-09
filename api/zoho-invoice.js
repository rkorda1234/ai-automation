// api/zoho-invoice.js
// Forwards an invoice request to the Zoho Billing incoming webhook.
// The webhook address (with its key) lives ONLY in Vercel:
//   Settings -> Environment Variables -> ZOHO_WEBHOOK_URL
// Never paste it into this file.

const SUPABASE_URL = 'https://jusytlefuvoyvprwgxph.supabase.co';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ZOHO_URL = process.env.ZOHO_WEBHOOK_URL;
  if (!ZOHO_URL) {
    console.error('[zoho-invoice] ZOHO_WEBHOOK_URL is not set in Vercel');
    return res.status(500).json({ error: 'Invoice service is not configured' });
  }

  // Only forward requests for a real lead saved by this site
  // (stops strangers from creating invoices through this endpoint).
  const { leadId, email } = req.body || {};
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!leadId || !email || !/^[0-9a-f-]{36}$/i.test(String(leadId))) {
    return res.status(400).json({ error: 'Missing or invalid lead' });
  }
  if (serviceKey) {
    try {
      const r = await fetch(
        `${SUPABASE_URL}/rest/v1/leads?id=eq.${encodeURIComponent(leadId)}&select=id`,
        { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } }
      );
      const rows = r.ok ? await r.json() : [];
      if (!Array.isArray(rows) || rows.length === 0) {
        return res.status(404).json({ error: 'Lead not found' });
      }
    } catch (err) {
      console.error('[zoho-invoice] lead check failed', err.message);
      return res.status(500).json({ error: 'Could not verify lead' });
    }
  }

  try {
    const zohoRes = await fetch(ZOHO_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body), // same payload Zoho receives today
    });

    const text = await zohoRes.text();
    let data;
    try { data = JSON.parse(text); } catch { data = { raw: text }; }

    return res.status(zohoRes.status).json(data);
  } catch (err) {
    console.error('[zoho-invoice proxy]', err.message);
    return res.status(500).json({ error: 'Proxy error' });
  }
}
