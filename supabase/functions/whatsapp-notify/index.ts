// WhatsApp order messages through the official WhatsApp Business Platform (Cloud API).
//
// POST {"action":"process"} + header x-hook-secret  -> sends due messages from public.whatsapp_messages
// GET  ?hub.mode=subscribe&hub.verify_token=...      -> Meta webhook verification
// POST from Meta (X-Hub-Signature-256)               -> delivery receipts (sent / delivered / read / failed)
//
// Secrets (npx supabase secrets set ...), never in the frontend:
//   WA_TOKEN            permanent System User access token with whatsapp_business_messaging
//   WA_PHONE_NUMBER_ID  Cloud API phone number id of the NAZ & CO number
//   HOOK_SECRET         long random string, also saved in public.whatsapp_config.hook_secret
//   WA_VERIFY_TOKEN     any string, typed into the Meta webhook settings
//   WA_APP_SECRET       Meta app secret, used to check webhook signatures
//   WA_GRAPH_VERSION    optional, default v21.0
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.

import { createClient } from "npm:@supabase/supabase-js@2";

const env = (key: string) => Deno.env.get(key) ?? "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const GRAPH = `https://graph.facebook.com/${env("WA_GRAPH_VERSION") || "v21.0"}`;

type Row = { id: number; recipient: string; template: string; params: string[]; attempts: number };

function same(a: string, b: string) {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hmacHex(secret: string, body: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// WhatsApp rejects template parameters with new lines, tabs or 4+ spaces in a row.
const clean = (value: unknown) => String(value ?? "-").replace(/[\n\t]+/g, " ").replace(/ {4,}/g, "   ").trim().slice(0, 1000) || "-";

async function sendOne(row: Row, language: string) {
  const res = await fetch(`${GRAPH}/${env("WA_PHONE_NUMBER_ID")}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env("WA_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: row.recipient,
      type: "template",
      template: {
        name: row.template,
        language: { code: language },
        components: [{ type: "body", parameters: (row.params || []).map((text) => ({ type: "text", text: clean(text) })) }],
      },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok && data?.messages?.[0]?.id) {
    await db.from("whatsapp_messages").update({ status: "sent", wa_message_id: data.messages[0].id, last_error: null, updated_at: new Date().toISOString() }).eq("id", row.id);
    return true;
  }
  const error = data?.error ? `${data.error.code ?? res.status}: ${data.error.message ?? "error"}` : `HTTP ${res.status}`;
  // Retry after 5, 20 minutes; the database stops after 3 tries.
  const wait = 5 * row.attempts * row.attempts;
  await db.from("whatsapp_messages").update({
    status: "failed", last_error: error.slice(0, 500), updated_at: new Date().toISOString(),
    next_attempt_at: new Date(Date.now() + wait * 60_000).toISOString(),
  }).eq("id", row.id);
  return false;
}

async function processQueue() {
  if (!env("WA_TOKEN") || !env("WA_PHONE_NUMBER_ID")) return { error: "WhatsApp API secrets are not set" };
  const { data: config } = await db.from("whatsapp_config").select("enabled, language").eq("id", 1).single();
  if (!config?.enabled) return { skipped: "disabled" };
  const { data: rows, error } = await db.rpc("wa_claim", { p_limit: 20 });
  if (error) return { error: error.message };
  let sent = 0, failed = 0;
  for (const row of (rows || []) as Row[]) (await sendOne(row, config.language || "en")) ? sent++ : failed++;
  return { sent, failed };
}

async function receipts(body: string) {
  const payload = JSON.parse(body || "{}");
  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      for (const s of change.value?.statuses || []) {
        if (!["sent", "delivered", "read", "failed"].includes(s.status)) continue;
        const err = s.errors?.[0] ? `${s.errors[0].code}: ${s.errors[0].title ?? s.errors[0].message ?? ""}` : null;
        await db.rpc("wa_receipt", { p_wamid: s.id, p_status: s.status, p_error: err });
      }
    }
  }
}

Deno.serve(async (req) => {
  const url = new URL(req.url);

  if (req.method === "GET") {
    const ok = url.searchParams.get("hub.mode") === "subscribe" && same(url.searchParams.get("hub.verify_token") || "", env("WA_VERIFY_TOKEN"));
    return ok ? new Response(url.searchParams.get("hub.challenge") || "") : new Response("Forbidden", { status: 403 });
  }
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const body = await req.text();
  const signature = req.headers.get("x-hub-signature-256") || "";
  if (signature) {
    if (!env("WA_APP_SECRET") || !same(signature, `sha256=${await hmacHex(env("WA_APP_SECRET"), body)}`)) {
      return new Response("Bad signature", { status: 401 });
    }
    await receipts(body);
    return new Response("ok");
  }

  if (!same(req.headers.get("x-hook-secret") || "", env("HOOK_SECRET"))) return new Response("Forbidden", { status: 403 });
  const result = await processQueue();
  return Response.json(result);
});
