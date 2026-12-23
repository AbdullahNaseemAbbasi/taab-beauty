/*
 * Product feed for Meta and TikTok catalogues: /product-feed.csv
 *
 * Read from the database on request, so prices and stock follow the admin. The id
 * is the SKU, the same id the pixels send, so the platforms can match events to products.
 * Hidden products and the ones held back below are left out.
 */
const SITE_BRAND = "Naz & CO";

/* Held back from advertising until their paperwork is complete. Remove an entry once it is. */
const HELD_SKUS = new Set(["NZ-0054", "NZ-0113", "NZ-0180", "NZ-0185"]);
const HELD_BRANDS = new Set(["anastasia-beverly-hills", "apple", "dior", "fair-lady", "huda-beauty", "huda-matte-me", "hudamoji", "kiko-milano", "kryolan", "mac", "maybelline", "nars", "nyx", "physicians-formula", "rhode"]);
const HELD_NAMES = /\b(dupe|replica|first copy|master copy|apple|dior|fair lady|nars|rhode|huda|kiko|kryolan|kylie|maybelline|nyx|infallible)\b/i;

export const isHeld = (row) => HELD_SKUS.has(row.sku) || HELD_BRANDS.has(row.brand_id) || HELD_NAMES.test(row.name);

const env = (name) => globalThis.Netlify?.env.get(name) ?? process.env[name];
const cell = (value) => `"${String(value ?? "").replace(/\s+/g, " ").trim().replace(/"/g, '""')}"`;
const money = (amount) => `${Number(amount).toFixed(2)} PKR`;

/* Same rule as src/lib/images.js: a Burst slug or a full/relative URL. */
const imageUrl = (value, origin) =>
  /^https?:\/\//.test(value) ? value : value.startsWith("/") ? `${origin}${value}` : `https://burst.shopifycdn.com/photos/${value}.jpg?width=1200&format=pjpg&exif=0&iptc=0`;

const COLUMNS = ["id", "title", "description", "availability", "condition", "price", "sale_price", "link", "image_link", "additional_image_link", "brand", "mpn", "product_type"];

export function toFeed(products, categories, origin) {
  const shown = new Map(categories.map((row) => [row.id, row]));
  const rows = products
    .filter((row) => row.sku && row.price > 0 && row.images?.length && shown.has(row.category_id) && !isHeld(row))
    .map((row) => {
      const category = shown.get(row.category_id);
      const onSale = row.compare_at_price > row.price;
      const [image, ...more] = row.images.map((value) => imageUrl(value, origin));
      return [
        row.sku,
        row.name.slice(0, 150),
        (row.description || row.name).slice(0, 5000),
        row.stock > 0 ? "in stock" : "out of stock",
        "new",
        money(onSale ? row.compare_at_price : row.price),
        onSale ? money(row.price) : "",
        `${origin}/product/${row.slug}`,
        image,
        more.slice(0, 10).join(","),
        row.brands?.name || SITE_BRAND,
        row.sku,
        [category.departments?.name, category.name, row.subcategory].filter(Boolean).join(" > "),
      ].map(cell).join(",");
    });
  return `${COLUMNS.join(",")}\n${rows.join("\n")}\n`;
}

async function read(path) {
  const key = env("VITE_SUPABASE_ANON_KEY");
  const response = await fetch(`${env("VITE_SUPABASE_URL").replace(/\/+$/, "")}/rest/v1/${path}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

export default async (request) => {
  try {
    const [products, categories] = await Promise.all([
      read("products?select=sku,name,slug,description,price,compare_at_price,stock,images,brand_id,category_id,subcategory,brands(name)&active=eq.true&order=sku&limit=1000"),
      read("categories?select=id,name,departments!inner(name,active)&active=eq.true&departments.active=eq.true"),
    ]);
    return new Response(toFeed(products, categories, new URL(request.url).origin), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "public, max-age=900", "X-Robots-Tag": "noindex" },
    });
  } catch (error) {
    /* An error, not an empty file: an empty feed would delete the catalogue's products. */
    console.error("product feed", error?.message);
    return new Response("Feed unavailable", { status: 503 });
  }
};

export const config = { path: "/product-feed.csv", rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ["ip", "domain"] } };
