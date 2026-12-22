/*
 * Server-side ad tracking: Meta Conversions API and TikTok Events API.
 *
 * The store posts each event here (src/api/adEvents.js) with the same event ID
 * the browser pixel used, so the platforms merge the two copies into one.
 *
 * Environment variables (Netlify, never in the code or prefixed with VITE_):
 *   META_CAPI_ACCESS_TOKEN       from Events Manager > dataset > Settings
 *   TIKTOK_EVENTS_ACCESS_TOKEN   from TikTok Events Manager > pixel > Settings
 * The pixel IDs are public: src/config/pixels.js, or VITE_META_PIXEL_ID / VITE_TIKTOK_PIXEL_ID when set.
 *
 * Names, phone numbers, emails and addresses are never accepted or sent.
 */
import { EVENTS } from "../../src/analytics/events.js";
import { metaEvent, tiktokEvent } from "../../src/analytics/vendorPayload.js";
import { META_PIXEL_ID, TIKTOK_PIXEL_ID } from "../../src/config/pixels.js";

const META_API_VERSION = "v26.0";
const TIKTOK_ENDPOINT = "https://business-api.tiktok.com/open_api/v1.3/event/track/";
const MAX_BODY = 60_000;
const MAX_EVENTS = 10;
const MAX_ITEMS = 20;
const TIMEOUT_MS = 6000;

const env = (name) => (Netlify.env.get(name) || "").trim();
const text = (value, max = 200) => (typeof value === "string" ? value.slice(0, max) : undefined);
const number = (value, max) => (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max ? value : undefined);
const matching = (value, pattern) => (typeof value === "string" && pattern.test(value) ? value : undefined);
const defined = (object) => Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined && value !== ""));

function readCookies(request) {
  const cookies = {};
  (request.headers.get("cookie") || "").split(";").forEach((entry) => {
    const at = entry.indexOf("=");
    if (at > 0) cookies[entry.slice(0, at).trim()] = entry.slice(at + 1).trim();
  });
  return cookies;
}

/* Only pages of this site are accepted as the place an event happened. */
function pageUrl(value, origin) {
  try {
    const url = new URL(value);
    return url.origin === origin ? url.href.slice(0, 1000) : origin;
  } catch {
    return origin;
  }
}

/* Keeps the known fields with sensible types and sizes, and nothing else. */
function cleanEvent(raw, origin) {
  if (!raw || typeof raw !== "object") return null;
  const id = matching(raw.event_id, /^[\w-]{6,80}$/);
  if (!id || !Object.values(EVENTS).includes(raw.event)) return null;
  const now = Math.floor(Date.now() / 1000);
  const time = Number(raw.event_time);
  const payload = raw.payload && typeof raw.payload === "object" ? raw.payload : {};
  const click = raw.click && typeof raw.click === "object" ? raw.click : {};
  return {
    event: raw.event,
    id,
    time: Number.isInteger(time) && time <= now && time > now - 86400 ? time : now,
    url: pageUrl(raw.url, origin),
    fbclid: matching(click.fbclid, /^[\w.-]{1,500}$/),
    fbclidAt: Number.isInteger(click.at) && click.at > 0 && click.at <= Date.now() ? click.at : undefined,
    ttclid: matching(click.ttclid, /^[\w.-]{1,1000}$/),
    payload: {
      value: number(payload.value, 100_000_000),
      search_term: text(payload.search_term, 100),
      transaction_id: text(payload.transaction_id, 60),
      items: (Array.isArray(payload.items) ? payload.items : []).slice(0, MAX_ITEMS).map((item) => ({
        item_id: text(item?.item_id, 100),
        item_name: text(item?.item_name),
        item_brand: text(item?.item_brand),
        item_category: text(item?.item_category),
        price: number(item?.price, 100_000_000),
        quantity: number(item?.quantity, 1000),
      })),
    },
  };
}

async function post(url, body, headers = {}) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const result = await response.json().catch(() => ({}));
  return { status: response.status, ok: response.ok, result };
}

async function sendToMeta(events, visitor, testCode) {
  const pixelId = env("VITE_META_PIXEL_ID") || META_PIXEL_ID;
  const token = env("META_CAPI_ACCESS_TOKEN");
  if (!token) return "not_configured";
  const data = events.flatMap((entry) => {
    const vendor = metaEvent(entry.event, entry.payload);
    if (!vendor) return [];
    const fbc = visitor.fbc || (entry.fbclid ? `fb.1.${entry.fbclidAt || entry.time * 1000}.${entry.fbclid}` : undefined);
    return {
      event_name: vendor.name,
      event_time: entry.time,
      event_id: entry.id,
      action_source: "website",
      event_source_url: entry.url,
      user_data: defined({ client_ip_address: visitor.ip, client_user_agent: visitor.userAgent, fbp: visitor.fbp, fbc }),
      custom_data: vendor.data,
    };
  });
  if (!data.length) return "skipped";
  const { ok, status, result } = await post(`https://graph.facebook.com/${META_API_VERSION}/${pixelId}/events`, defined({ data, access_token: token, test_event_code: testCode }));
  if (ok) return "sent";
  console.error("Meta Conversions API", status, result.error?.code, result.error?.message, result.error?.error_user_msg || "");
  return "failed";
}

async function sendToTikTok(events, visitor, testCode) {
  const pixelId = env("VITE_TIKTOK_PIXEL_ID") || TIKTOK_PIXEL_ID;
  const token = env("TIKTOK_EVENTS_ACCESS_TOKEN");
  if (!token) return "not_configured";
  const data = events.flatMap((entry) => {
    /* The browser's ttq.page() call carries no event ID, so a server copy could not be merged with it. */
    if (entry.event === EVENTS.PAGE_VIEW) return [];
    const vendor = tiktokEvent(entry.event, entry.payload);
    if (!vendor) return [];
    return {
      event: vendor.name,
      event_time: entry.time,
      event_id: entry.id,
      user: defined({ ip: visitor.ip, user_agent: visitor.userAgent, ttp: visitor.ttp, ttclid: entry.ttclid }),
      page: { url: entry.url },
      properties: vendor.data,
    };
  });
  if (!data.length) return "skipped";
  const { ok, status, result } = await post(TIKTOK_ENDPOINT, defined({ event_source: "web", event_source_id: pixelId, test_event_code: testCode, data }), { "Access-Token": token });
  /* TikTok answers HTTP 200 even for a rejected request; code 0 means accepted. */
  if (ok && result.code === 0) return "sent";
  console.error("TikTok Events API", status, result.code, result.message);
  return "failed";
}

const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export default async (request, context) => {
  if (request.method !== "POST") return reply(405, { error: "method_not_allowed" });
  const origin = new URL(request.url).origin;
  if (request.headers.get("origin") !== origin) return reply(403, { error: "wrong_origin" });

  let body;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY) return reply(413, { error: "too_large" });
    body = JSON.parse(raw);
  } catch {
    return reply(400, { error: "invalid_json" });
  }
  if (body?.consent !== "granted") return reply(403, { error: "no_consent" });

  const events = (Array.isArray(body.events) ? body.events : []).slice(0, MAX_EVENTS).map((entry) => cleanEvent(entry, origin)).filter(Boolean);
  if (!events.length) return reply(400, { error: "no_valid_events" });

  const cookies = readCookies(request);
  const visitor = {
    ip: context.ip,
    userAgent: text(request.headers.get("user-agent"), 500),
    fbp: matching(cookies._fbp, /^fb\.\d\.\d+\.\d+[\w.-]*$/),
    fbc: matching(cookies._fbc, /^fb\.\d\.\d+\.[\w.-]+$/),
    ttp: matching(cookies._ttp, /^[\w.-]{1,200}$/),
  };
  const test = body.events[0]?.test || {};
  const code = /^[A-Za-z0-9]{4,30}$/;

  const settle = (name) => (error) => {
    console.error(name, error?.name || "error");
    return "failed";
  };
  const [meta, tiktok] = await Promise.all([
    sendToMeta(events, visitor, matching(test.meta, code)).catch(settle("Meta Conversions API")),
    sendToTikTok(events, visitor, matching(test.tiktok, code)).catch(settle("TikTok Events API")),
  ]);
  return reply(200, { meta, tiktok });
};

export const config = {
  path: "/api/ad-events",
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
