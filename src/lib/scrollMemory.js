/*
 * Remembers, for every entry in the tab's history, how far the visitor had scrolled (`y`) and how many
 * products a list was showing (`n`), so Back returns to the same product instead of the top of the page.
 */
const STORAGE_KEY = "nazco.scroll";
const MAX_ENTRIES = 60;

function load() {
  try {
    const saved = new Map(JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "[]"));
    /* The first page of a visit has no history key; a link opened again in the same tab starts at the top. */
    if (performance.getEntriesByType("navigation")[0]?.type === "navigate") saved.delete("default");
    return saved;
  } catch {
    return new Map();
  }
}

const entries = load();

export const recall = (key) => entries.get(key) || {};

export function remember(key, values) {
  const next = { ...recall(key), ...values };
  entries.delete(key);
  entries.set(key, next);
  if (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value);
}

/* Written when the page is left or hidden, so a refresh keeps its place too. */
export function persist() {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...entries]));
  } catch {
    /* Storage is off or full: Back still works within this page load. */
  }
}
