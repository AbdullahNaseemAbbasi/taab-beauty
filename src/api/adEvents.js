/*
 * Sends ad events to our own server function, which passes them to Meta's
 * Conversions API and TikTok's Events API (the access tokens stay on the server).
 * Only called after the customer has allowed advertising cookies.
 *
 * Events wait briefly so the pixels can set their cookies first; the function
 * reads those cookies from the request. Failures are swallowed: tracking must
 * never break the storefront.
 */
const ENDPOINT = "/api/ad-events";
const DELAY_MS = 2000;
const MAX_BATCH = 10; // same limit as the function
let queue = [];
let timer = null;

function flush() {
  clearTimeout(timer);
  timer = null;
  while (queue.length) {
    const events = queue.splice(0, MAX_BATCH);
    try {
      fetch(ENDPOINT, {
        method: "POST",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consent: "granted", events }),
      }).catch(() => {});
    } catch {
      /* ignore */
    }
  }
}

export function queueAdEvent(event) {
  queue.push(event);
  if (queue.length >= MAX_BATCH) flush();
  else if (!timer) timer = setTimeout(flush, DELAY_MS);
}

export function dropAdEvents() {
  clearTimeout(timer);
  timer = null;
  queue = [];
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
  window.addEventListener("pagehide", flush);
}
