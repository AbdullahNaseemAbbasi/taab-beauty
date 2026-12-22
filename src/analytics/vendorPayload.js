/*
 * Turns one of our events into the exact shape Meta and TikTok expect.
 *
 * Pure functions, shared by the browser pixels (tracking.js) and the server
 * function (netlify/functions/ad-events.mjs). Both sides must send the same
 * event name with the same event ID or the platforms count the event twice, so
 * the names and fields are defined only here.
 */
import { EVENTS, VENDOR_EVENTS } from "./events.js";

export const CURRENCY = "PKR";

const amount = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.round(number * 100) / 100 : undefined;
};

/* Drops empty fields: both platforms report null values as errors. */
const compact = (object) => Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined && value !== null && value !== ""));

const cleanItems = (items) => (Array.isArray(items) ? items.filter((item) => item?.item_id) : []);
const totalQuantity = (items) => items.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0);

export function metaEvent(event, payload = {}) {
  const name = VENDOR_EVENTS[event]?.meta;
  if (!name) return null;
  const items = cleanItems(payload.items);
  const value = amount(payload.value);
  return {
    name,
    data: compact({
      value,
      currency: value === undefined ? undefined : payload.currency || CURRENCY,
      content_type: items.length ? "product" : undefined,
      content_ids: items.length ? items.map((item) => String(item.item_id)) : undefined,
      contents: items.length ? items.map((item) => compact({ id: String(item.item_id), quantity: Number(item.quantity) || 1, item_price: amount(item.price) })) : undefined,
      content_name: items.length === 1 ? items[0].item_name : undefined,
      content_category: items.length === 1 ? items[0].item_category : undefined,
      num_items: event === EVENTS.BEGIN_CHECKOUT || event === EVENTS.PURCHASE ? totalQuantity(items) : undefined,
      search_string: event === EVENTS.SEARCH ? payload.search_term : undefined,
      order_id: payload.transaction_id,
    }),
  };
}

export function tiktokEvent(event, payload = {}) {
  const name = VENDOR_EVENTS[event]?.tiktok;
  if (!name) return null;
  const items = cleanItems(payload.items);
  const value = amount(payload.value);
  return {
    name,
    data: compact({
      value,
      currency: value === undefined ? undefined : payload.currency || CURRENCY,
      content_type: items.length ? "product" : undefined,
      contents: items.length
        ? items.map((item) =>
            compact({
              content_id: String(item.item_id),
              content_type: "product",
              content_name: item.item_name,
              content_category: item.item_category,
              brand: item.item_brand,
              quantity: Number(item.quantity) || 1,
              price: amount(item.price),
            })
          )
        : undefined,
      query: event === EVENTS.SEARCH ? payload.search_term : undefined,
      order_id: payload.transaction_id,
    }),
  };
}
