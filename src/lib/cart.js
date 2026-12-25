/* Pure cart maths. No data access here: callers pass the product index and shipping settings in. */

/* Same limits as place_order in the database. */
export const MAX_LINE_QUANTITY = 10;
export const MAX_LINES = 20;

export function lineKey(productId, variantId) {
  return variantId ? `${productId}:${variantId}` : productId;
}

/* Attaches product objects and prices to the compact stored lines; drops lines whose product no longer exists. */
export function enrichLines(lines, productById) {
  return lines
    .map((line) => {
      const product = productById[line.productId];
      if (!product) return null;
      const variant = product.variants?.options.find((option) => option.id === line.variantId) || null;
      /* Bags saved before the per-line limit existed are capped here so checkout never sends more than the server accepts. */
      const quantity = Math.min(line.quantity, MAX_LINE_QUANTITY);
      return {
        ...line,
        quantity,
        key: lineKey(line.productId, line.variantId),
        product,
        variant,
        unitPrice: product.price,
        lineTotal: product.price * quantity,
      };
    })
    .filter(Boolean);
}

/* A saved coupon only counts once the bag reaches its minimum order. */
export function couponApplies(coupon, subtotal) {
  return Boolean(coupon) && !(coupon.minOrder && subtotal < coupon.minOrder);
}

export function couponDiscount(coupon, subtotal) {
  if (!couponApplies(coupon, subtotal)) return 0;
  if (coupon.type === "percent") return Math.round((subtotal * coupon.value) / 100);
  if (coupon.type === "fixed") return Math.min(coupon.value, subtotal);
  return 0;
}

const defaultShipping = { shippingFee: 250 };

/* The flat delivery fee is for Karachi only. Same test as place_order in the database. */
export function isKarachi(city) {
  const typed = String(city ?? "").trim().toLowerCase();
  return typed === "khi" || typed.includes("karachi") || typed.includes("کراچی");
}

/*
 * totals.delivery says what the delivery line means:
 * "fee" = the amount in totals.shipping, "pending" = outside Karachi, we tell the customer the charge later
 * (not in the total), "unknown" = no city given yet, "free" = a free delivery code.
 */
export function computeTotals(enrichedLines, coupon = null, shipping = defaultShipping, city = "") {
  const subtotal = enrichedLines.reduce((sum, line) => sum + line.lineTotal, 0);
  /* A bundle already carries its deal price; discount codes do not stack on it (same rule as place_order). */
  if (enrichedLines.some((line) => line.product?.isBundle)) coupon = null;
  const discount = couponDiscount(coupon, subtotal);
  const afterDiscount = Math.max(subtotal - discount, 0);
  const freeCode = coupon?.type === "shipping" && couponApplies(coupon, subtotal);
  const delivery = freeCode ? "free" : !String(city ?? "").trim() ? "unknown" : isKarachi(city) ? "fee" : "pending";
  const fee = enrichedLines.length > 0 && delivery === "fee" ? shipping.shippingFee : 0;
  return {
    subtotal,
    discount,
    shipping: fee,
    delivery,
    total: afterDiscount + fee,
    itemCount: enrichedLines.reduce((sum, line) => sum + line.quantity, 0),
  };
}

/* Attaches catalogue products to an order's lines so summaries can show images and names. */
export function hydrateOrder(order, { productById = {}, productBySlug = {} } = {}) {
  if (!order) return null;
  return {
    ...order,
    /* place_order marks orders whose delivery charge the customer is still to be told. */
    totals: { ...order.totals, delivery: order.totals?.shipping > 0 ? "fee" : order.customer?.deliveryPending ? "pending" : "free" },
    lines: (order.lines || []).map((line) => {
      const product = (line.productId && productById[line.productId]) || (line.slug && productBySlug[line.slug]) || null;
      const unitPrice = line.unitPrice ?? product?.price ?? 0;
      return {
        ...line,
        key: lineKey(line.productId || line.slug, line.variantId),
        product: product || { id: line.productId, slug: line.slug, name: line.name || "Product", images: [], price: unitPrice },
        unitPrice,
        lineTotal: line.lineTotal ?? unitPrice * line.quantity,
      };
    }),
  };
}
