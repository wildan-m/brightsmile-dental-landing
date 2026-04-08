/**
 * Sample lead proxy - Vercel / Next.js API route style.
 *
 * Receives the landing-page form payload, forwards it to Salesforce
 * Web-to-Lead, and returns 200 on success. Deploy as `api/lead.js`
 * and point CONFIG.endpoint in app.js at `/api/lead`.
 *
 * Required env vars:
 *   SF_ORG_ID       - Salesforce 18-char org ID
 *   SF_RETURN_URL   - URL Salesforce expects (can be a dummy, it is ignored)
 *
 * Why a proxy? Posting directly to Salesforce from the browser leaks the
 * org ID and cannot enforce the honeypot + IP-based rate limiting we want.
 */

const SF_ENDPOINT =
  "https://webto.salesforce.com/servlet/servlet.WebToLead?encoding=UTF-8";

// Simple in-memory rate limiter - swap with Redis in production.
const recent = new Map();
const WINDOW_MS = 60 * 1000;
const MAX_PER_WINDOW = 5;

function rateLimited(ip) {
  const now = Date.now();
  const arr = (recent.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  arr.push(now);
  recent.set(ip, arr);
  return arr.length > MAX_PER_WINDOW;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "method_not_allowed" });
    return;
  }

  const ip =
    req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
    req.socket.remoteAddress ||
    "unknown";

  if (rateLimited(ip)) {
    res.status(429).json({ error: "rate_limited" });
    return;
  }

  const body = req.body || {};

  // Drop honeypot submissions silently with a 200 so bots do not retry.
  if (body.company) {
    res.status(200).json({ ok: true });
    return;
  }

  // Minimal validation - trust the browser less, not more.
  const required = ["name", "phone", "email", "reason"];
  for (const key of required) {
    if (!body[key] || typeof body[key] !== "string") {
      res.status(400).json({ error: "missing_" + key });
      return;
    }
  }

  // Salesforce Web-to-Lead expects form-encoded fields. Map the landing
  // page field names to standard Lead fields + custom attribution fields.
  const params = new URLSearchParams();
  params.set("oid", process.env.SF_ORG_ID || "");
  params.set("retURL", process.env.SF_RETURN_URL || "https://brightsmile.example");
  params.set("first_name", body.name.split(" ")[0] || body.name);
  params.set("last_name", body.name.split(" ").slice(1).join(" ") || "(none)");
  params.set("email", body.email);
  params.set("phone", body.phone);
  params.set("lead_source", "Web");
  params.set("description", "Reason: " + body.reason);

  // Custom fields - adjust the field IDs to your SF org.
  params.set("00N0000000AAAAA", body.utm_source || "");
  params.set("00N0000000BBBBB", body.utm_medium || "");
  params.set("00N0000000CCCCC", body.utm_campaign || "");
  params.set("00N0000000DDDDD", body.utm_term || "");
  params.set("00N0000000EEEEE", body.utm_content || "");
  params.set("00N0000000FFFFF", body.gclid || "");
  params.set("00N0000000GGGGG", body.landing_page || "");
  params.set("00N0000000HHHHH", body.referrer || "");

  try {
    const sfRes = await fetch(SF_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
    });

    if (!sfRes.ok) {
      console.error("Salesforce returned non-200", sfRes.status);
      res.status(502).json({ error: "upstream_error" });
      return;
    }

    res.status(200).json({ ok: true });
  } catch (err) {
    console.error("Lead proxy failed", err);
    res.status(500).json({ error: "proxy_error" });
  }
}
