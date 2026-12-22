import { site } from "../config/site.js";

const formatter = new Intl.NumberFormat(site.currency.locale, { maximumFractionDigits: 0 });

export function formatPrice(amount) {
  return `${site.currency.symbol} ${formatter.format(Math.round(amount))}`;
}

export function discountPercent(price, compareAtPrice) {
  if (!compareAtPrice || compareAtPrice <= price) return 0;
  return Math.round(((compareAtPrice - price) / compareAtPrice) * 100);
}

export function formatDate(value, options = { day: "numeric", month: "short", year: "numeric" }) {
  return new Intl.DateTimeFormat("en-GB", options).format(new Date(value));
}

export function slugify(text) {
  return text
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/* "pack of 6", "set of 4" or "24 pcs" when a product's name says it is sold that way, so its price isn't read as the price of one. */
export function packLabel(name) {
  const text = String(name || "");
  const pack = text.match(/\b(pack|set|box) of (\d+)\b/i);
  if (pack) return `${pack[1].toLowerCase()} of ${pack[2]}`;
  const pieces = text.match(/\b(\d+)\s?pcs\b/i);
  return pieces ? `${pieces[1]} pcs` : null;
}
