/*
 * Bundle deals (public.bundles). A bundle is shown and carted as one product-like object, so the cart,
 * checkout and analytics code works unchanged; place_order expands it into its component products,
 * sets the bundle price and takes stock from each component.
 */

export const isBundle = (product) => Boolean(product?.isBundle);

/* Returns null when a component is no longer in the store, so the deal disappears with it. */
export function buildBundle(row, productById) {
  const parts = (row.items || []).map((item) => ({ product: productById[item.product_id], quantity: item.quantity || 1, pick: Boolean(item.pick) }));
  if (!parts.length || parts.some((part) => !part.product)) return null;

  const separatePrice = parts.reduce((sum, part) => sum + part.product.price * part.quantity, 0);
  const pickPart = parts.find((part) => part.pick && part.product.variants?.options?.length);
  /* Out of stock as soon as any component is. */
  const fixedStock = Math.min(...parts.filter((part) => part !== pickPart).map((part) => Math.floor((part.product.stock || 0) / part.quantity)), Infinity);
  const variants = pickPart
    ? {
        ...pickPart.product.variants,
        options: pickPart.product.variants.options.map((option) => ({ ...option, stock: Math.max(0, Math.min(fixedStock, Math.floor((option.stock || 0) / pickPart.quantity))) })),
      }
    : undefined;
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
    pickPart: pickPart || null,
    variants,
    stock,
    sort: row.sort || 0,
  };
}
