/*
 * The customer's choice about advertising cookies.
 *
 * "granted" or "denied", or null while they have not answered. Nothing is loaded
 * from or sent to Meta, TikTok or Google until it is "granted". A browser that
 * sends the Global Privacy Control signal counts as "denied" without being asked.
 */
const KEY = "naz:ad-consent";
const listeners = new Set();
let memory = null; // used when storage is unavailable, so the choice still holds for this visit

export function getConsent() {
  if (typeof window === "undefined") return null;
  let saved = memory;
  try {
    saved = localStorage.getItem(KEY) || memory;
  } catch {
    /* storage unavailable */
  }
  if (saved === "granted" || saved === "denied") return saved;
  return navigator.globalPrivacyControl ? "denied" : null;
}

/* The ad platforms' own cookies on this site. */
function clearAdCookies() {
  const names = ["_fbp", "_fbc", "_ttp", "_tt_enable_cookie", "ttcsid"];
  document.cookie.split(";").forEach((entry) => {
    const name = entry.split("=")[0].trim();
    if (!names.includes(name) && !name.startsWith("ttcsid_")) return;
    const expired = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
    document.cookie = expired;
    document.cookie = `${expired}; domain=${window.location.hostname}`;
    document.cookie = `${expired}; domain=.${window.location.hostname}`;
  });
}

export function setConsent(choice) {
  const previous = getConsent();
  memory = choice;
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    /* storage unavailable */
  }
  listeners.forEach((listener) => listener(choice));
  if (choice === "denied") {
    clearAdCookies();
    /* Scripts that are already running can only be removed by loading the page again. */
    if (previous === "granted") window.location.reload();
  }
}

export function onConsentChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/* The footer link asks the banner to open again. */
const OPEN_EVENT = "naz:open-consent";
export const openConsentSettings = () => window.dispatchEvent(new Event(OPEN_EVENT));
export function onOpenConsentSettings(listener) {
  window.addEventListener(OPEN_EVENT, listener);
  return () => window.removeEventListener(OPEN_EVENT, listener);
}
