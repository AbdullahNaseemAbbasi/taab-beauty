/*
 * Single entry point for analytics. Every component calls track() and nothing
 * else. track() pushes a normalized event to window.dataLayer (for Google Tag
 * Manager / GA4) and, once the customer has allowed advertising cookies, sends
 * it to the Meta and TikTok pixels and to our server function (Conversions API /
 * Events API) under one shared event ID. In development the events are printed to the console so the
 * funnel can be verified without any vendor account.
 */
import { site } from "../config/site.js";
import { EVENTS, VENDOR_EVENTS } from "./events.js";
import { getAttribution, getCreatorRef } from "./attribution.js";
import { getConsent, onConsentChange } from "./consent.js";
import { metaEvent, tiktokEvent } from "./vendorPayload.js";
import { queueEvent } from "../api/events.js";
import { queueAdEvent, dropAdEvents } from "../api/adEvents.js";

const { analytics } = site;
let initialized = false;
let vendorsLoaded = false;
/* Events from before the customer answered the cookie question: sent if they accept, thrown away if they decline. */
let waiting = [];
const MAX_WAITING = 30;

function loadScript(src, id) {
  if (document.getElementById(id)) return;
  const script = document.createElement("script");
  script.async = true;
  script.src = src;
  script.id = id;
  document.head.appendChild(script);
}

/* Starts the ad tools now if they are already allowed, otherwise as soon as the customer accepts. */
export function initAnalytics() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  captureTestCodes();
  onConsentChange(applyConsent);
  applyConsent(getConsent());
}

function applyConsent(consent) {
  if (consent === "granted") {
    loadVendors();
    const events = waiting;
    waiting = [];
    events.forEach(sendToVendors);
  } else if (consent === "denied") {
    waiting = [];
    dropAdEvents();
  }
}

/* Injects vendor scripts only when an ID is present. Nothing loads in dummy mode. */
function loadVendors() {
  if (vendorsLoaded || navigator.webdriver) return;
  vendorsLoaded = true;
  window.dataLayer = window.dataLayer || [];

  if (analytics.gtmId) {
    window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
    loadScript(`https://www.googletagmanager.com/gtm.js?id=${analytics.gtmId}`, "gtm-script");
  }

  if (analytics.gaId && !analytics.gtmId) {
    loadScript(`https://www.googletagmanager.com/gtag/js?id=${analytics.gaId}`, "ga-script");
    window.gtag = function gtag() {
      window.dataLayer.push(arguments);
    };
    window.gtag("js", new Date());
    window.gtag("config", analytics.gaId);
  }

  /* Same queue shape as Meta's official base code (fbevents.js replays `queue` and expects push/_fbq). */
  if (analytics.metaPixelId && !window.fbq) {
    const fbq = function () {
      fbq.callMethod ? fbq.callMethod.apply(fbq, arguments) : fbq.queue.push(arguments);
    };
    fbq.push = fbq;
    fbq.queue = [];
    fbq.loaded = true;
    fbq.version = "2.0";
    window.fbq = fbq;
    if (!window._fbq) window._fbq = fbq;
    loadScript("https://connect.facebook.net/en_US/fbevents.js", "meta-pixel");
    /* Page views and events are sent by track() only: no automatic page views on navigation, no automatic button clicks. */
    window.fbq.disablePushState = true;
    /* Without this Meta's script sends only the first page view and drops the ones for later pages. */
    window.fbq.allowDuplicatePageViews = true;
    window.fbq("set", "autoConfig", false, analytics.metaPixelId);
    window.fbq("init", analytics.metaPixelId);
  }

  /* TikTok's official bootstrap: an array of [method, ...args] calls plus the per-pixel `_i` record the SDK looks for. */
  if (analytics.tiktokPixelId && !window.ttq) {
    const id = analytics.tiktokPixelId;
    const ttq = [];
    ttq.methods = ["page", "track", "identify", "instances", "debug", "on", "off", "once", "ready", "alias", "group", "enableCookie", "disableCookie", "holdConsent", "revokeConsent", "grantConsent"];
    ttq.setAndDefer = (target, method) => {
      target[method] = (...args) => target.push([method, ...args]);
    };
    ttq.methods.forEach((method) => ttq.setAndDefer(ttq, method));
    ttq.instance = (pixel) => {
      const instance = ttq._i[pixel] || [];
      ttq.methods.forEach((method) => ttq.setAndDefer(instance, method));
      return instance;
    };
    const src = "https://analytics.tiktok.com/i18n/pixel/events.js";
    ttq._i = { [id]: Object.assign([], { _u: src }) };
    ttq._t = { [id]: Date.now() };
    ttq._o = { [id]: {} };
    window.TiktokAnalyticsObject = "ttq";
    window.ttq = ttq;
    loadScript(`${src}?sdkid=${id}&lib=ttq`, "tiktok-pixel");
  }
}

/*
 * Codes from the "Test events" tab in Meta / TikTok Events Manager. Open the store once with
 * ?meta_test=TEST123 or ?tiktok_test=TEST123 and this tab's server events show up in that tool.
 */
const TEST_KEY = "naz:ad-test";
function captureTestCodes() {
  const query = new URLSearchParams(window.location.search);
  const codes = { meta: query.get("meta_test") || undefined, tiktok: query.get("tiktok_test") || undefined };
  if (!codes.meta && !codes.tiktok) return;
  try {
    sessionStorage.setItem(TEST_KEY, JSON.stringify(codes));
  } catch {
    /* storage unavailable */
  }
}
function testCodes() {
  try {
    return JSON.parse(sessionStorage.getItem(TEST_KEY) || "null") || undefined;
  } catch {
    return undefined;
  }
}

/* The ad click that brought this visit, for the server copy of the event. */
function adClick() {
  const { last } = getAttribution();
  if (!last?.fbclid && !last?.ttclid) return undefined;
  return { fbclid: last.fbclid, ttclid: last.ttclid, at: Date.parse(last.timestamp) || undefined };
}

/* Google's tag counts the first page view by itself, whatever its config says; track() sends the later ones. */
let googleCountedFirstView = false;
function sendToGoogle(event, payload) {
  if (!window.gtag || !analytics.gaId || analytics.gtmId) return;
  if (event === EVENTS.PAGE_VIEW && !googleCountedFirstView) {
    googleCountedFirstView = true;
    return;
  }
  window.gtag("event", VENDOR_EVENTS[event].ga, payload);
}

function sendToVendors({ event, id, payload, time, url }) {
  if (analytics.metaPixelId && window.fbq) {
    const { name, data } = metaEvent(event, payload);
    window.fbq("track", name, data, { eventID: id });
  }
  if (analytics.tiktokPixelId && window.ttq) {
    const { name, data } = tiktokEvent(event, payload);
    if (event === EVENTS.PAGE_VIEW) window.ttq.page();
    else window.ttq.track(name, data, { event_id: id });
  }
  sendToGoogle(event, payload);
  if (analytics.metaPixelId || analytics.tiktokPixelId) {
    const { value, items, search_term, transaction_id } = payload;
    queueAdEvent({ event, event_id: id, event_time: time, url, click: adClick(), test: testCodes(), payload: { value, items, search_term, transaction_id } });
  }
}

function forwardToVendors(event, id, payload) {
  if (!VENDOR_EVENTS[event]) return;
  const consent = getConsent();
  if (consent === "denied") return;
  const entry = { event, id, payload: { ...payload, currency: payload.currency || site.currency.code }, time: Math.floor(Date.now() / 1000), url: window.location.origin + cleanPath(window.location.pathname + window.location.search) };
  if (consent === "granted" && vendorsLoaded) sendToVendors(entry);
  else if (waiting.length < MAX_WAITING) waiting.push(entry);
}

/* Tracks one event. Attribution and session context are appended automatically. */
export function track(event, payload = {}) {
  if (typeof window === "undefined") return;
  const attribution = getAttribution();
  /* One ID for every copy of this event. An order always gets the same one, so it can never count twice. */
  const eventId = event === EVENTS.PURCHASE && payload.transaction_id ? `purchase-${payload.transaction_id}` : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const record = {
    event,
    event_id: eventId,
    ...payload,
    currency: payload.currency || site.currency.code,
    session_id: attribution.session?.id || null,
    source: attribution.last?.source || null,
    campaign: attribution.last?.utm_campaign || null,
    ad_content: attribution.last?.utm_content || null,
    creator_ref: getCreatorRef(),
    /* Page views carry the cleaned path with its query string; other events just the path. */
    page_path: event === EVENTS.PAGE_VIEW && payload.page_path ? payload.page_path : window.location.pathname,
    timestamp: new Date().toISOString(),
  };

  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push(record);
  /* Automated browsers (site tests, scrapers) stay out of the store's numbers and the ad pixels. */
  if (navigator.webdriver) return record;
  forwardToVendors(event, eventId, payload);
  queueEvent(record); // first-party copy in the database

  if (analytics.debug) {
    // eslint-disable-next-line no-console
    console.debug(`[analytics] ${event}`, record);
  }
  return record;
}

/* Query parameters that identify a person never go to analytics or ad pixels (e.g. a tracking link with ?phone=). */
const PRIVATE_PARAMS = ["phone", "email", "tel", "name"];

export function cleanPath(path) {
  const [pathname, query = ""] = String(path || "").split("?");
  const params = new URLSearchParams(query);
  PRIVATE_PARAMS.forEach((key) => params.delete(key));
  const rest = params.toString();
  return rest ? `${pathname}?${rest}` : pathname;
}

export function trackPageView(path, title) {
  /* Pixels read the address bar themselves, so private parameters are dropped from it too (without telling the router). */
  if (typeof window !== "undefined") {
    const current = window.location.pathname + window.location.search;
    const cleaned = cleanPath(current);
    if (cleaned !== current) window.history.replaceState(window.history.state, "", cleaned + window.location.hash);
  }
  return track(EVENTS.PAGE_VIEW, { page_path: cleanPath(path), page_title: title });
}
