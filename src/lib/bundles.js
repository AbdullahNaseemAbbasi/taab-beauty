/*
 * Bundle deals (public.bundles). A bundle is shown and carted as one product-like object, so the cart,
 * checkout and analytics code works unchanged; place_order expands it into its component products,
 * sets the bundle price and takes stock from each component.
 */

export const isBundle = (product) => Boolean(product?.isBundle);

/* The cart variant id for a set of choices { productId: optionId }; null until every choice is made. */
export function bundleVariantId(bundle, choices) {
  const parts = bundle.pickParts || [];
  if (!parts.length || parts.some((part) => !choices[part.product.id])) return null;
  return parts.length === 1 ? choices[parts[0].product.id] : parts.map((part) => `${part.product.id}=${choices[part.product.id]}`).join("|");
}

/* Returns null when a component is no longer in the store, so the deal disappears with it. */
export function buildBundle(row, productById) {
  const parts = (row.items || []).map((item) => ({ product: productById[item.product_id], quantity: item.quantity || 1, pick: Boolean(item.pick) }));
  if (!parts.length || parts.some((part) => !part.product)) return null;

  const separatePrice = parts.reduce((sum, part) => sum + part.product.price * part.quantity, 0);
  const pickParts = parts.filter((part) => part.pick && part.product.variants?.options?.length);
  const pickPart = pickParts.length === 1 ? pickParts[0] : null;
  /* Out of stock as soon as any component is. */
  const fixedStock = Math.min(...parts.filter((part) => !pickParts.includes(part)).map((part) => Math.floor((part.product.stock || 0) / part.quantity)), Infinity);
  const optionStock = (part, option) => Math.floor((option.stock || 0) / part.quantity);
  let variants;
  if (pickPart) {
    /* One choice: the option id is sent as it is (e.g. "brown"). */
    variants = { ...pickPart.product.variants, options: pickPart.product.variants.options.map((option) => ({ ...option, stock: Math.max(0, Math.min(fixedStock, optionStock(pickPart, option))) })) };
  } else if (pickParts.length > 1) {
    /* Several choices: every combination is one option, id "productId=optionId|productId=optionId" (parsed by place_order). */
    const combos = pickParts.reduce((list, part) => list.flatMap((combo) => part.product.variants.options.map((option) => [...combo, { part, option }])), [[]]);
    variants = {
      label: pickParts.map((part) => part.product.variants.label).join(" / "),
      display: "text",
      options: combos.map((combo) => ({
        id: combo.map(({ part, option }) => `${part.product.id}=${option.id}`).join("|"),
        name: combo.map(({ option }) => option.name).join(" / "),
        stock: Math.max(0, Math.min(fixedStock, ...combo.map(({ part, option }) => optionStock(part, option)))),
      })),
    };
  }
  const stock = variants ? Math.max(0, ...variants.options.map((option) => option.stock)) : Math.max(0, fixedStock === Infinity ? 0 : fixedStock);

  return {
    id: `bundle:${row.id}`,
    bundleId: row.id,
    isBundle: true,
    sku: `BUNDLE-${row.id}`,
    name: row.name,
    slug: row.slug,
    url: `/bundle/${row.slug}`,
    brand: "NAZ&CO Deal",
    category: "bundle",
    price: row.price,
    compareAtPrice: separatePrice > row.price ? separatePrice : null,
    saving: Math.max(separatePrice - row.price, 0),
    description: row.description || "",
    images: parts.map((part) => part.product.images?.[0]).filter(Boolean),
    parts,
    pickParts,
    variants,
    stock,
    sort: row.sort || 0,
  };
}
