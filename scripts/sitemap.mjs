/* Generates public/sitemap.xml and public/robots.txt (runs automatically before every build).
 * Products, categories and departments come from the live database, so items added or hidden
 * in the admin are reflected. Categories and departments with no products yet are left out. */
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { buildShopNav } from "../src/lib/shopNav.js";

/* Netlify passes its variables in the environment; locally they live in .env. */
if (existsSync(".env")) {
  readFileSync(".env", "utf8")
    .split(/\r?\n/)
    .forEach((line) => {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
    });
}

/* VITE_SITE_URL when a domain is set; otherwise the address Netlify gives the site (URL). */
const base = (process.env.VITE_SITE_URL || process.env.URL || "http://localhost:5173").replace(/\/+$/, "");
const today = new Date().toISOString().slice(0, 10);

async function liveCatalogue() {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  const get = async (path) => {
    const response = await fetch(`${url.replace(/\/+$/, "")}/rest/v1/${path}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    return response.json();
  };
  try {
    const [departments, categories, products] = await Promise.all([
      get("departments?select=id,name&active=eq.true&order=sort_order"),
      get("categories?select=id,name,department&active=eq.true&order=sort_order"),
      get("products?select=id,name,slug,category_id,subcategory,best_seller,updated_at&active=eq.true&order=created_at"),
    ]);
    const departmentIds = new Set(departments.map((row) => row.id));
    const visibleCategories = categories.filter((row) => departmentIds.has(row.department));
    const categoryIds = new Set(visibleCategories.map((row) => row.id));
    const visibleProducts = products.filter((row) => categoryIds.has(row.category_id));
    /* The same addresses the menus and buttons use. */
    const nav = buildShopNav({
      departments,
      categories: visibleCategories.map((row) => ({ slug: row.id, name: row.name, department: row.department })),
      products: visibleProducts.map((row) => ({ id: row.id, name: row.name, category: row.category_id, subcategory: row.subcategory })),
    });
    const stocked = new Set(visibleProducts.map((row) => visibleCategories.find((category) => category.id === row.category_id).department));
    return {
      sections: nav.departments.filter((row) => stocked.has(row.id)).flatMap((row) => [row.path, ...row.groups.flatMap((group) => [group.path, ...(group.types || []).map((type) => type.path)])]),
      bestSellers: visibleProducts.some((row) => row.best_seller),
      products: visibleProducts.map((row) => ({ slug: row.slug, lastmod: row.updated_at?.slice(0, 10) })),
    };
  } catch (error) {
    console.warn(`sitemap: could not read the database (${error.message}); listing the fixed pages only.`);
    return null;
  }
}

const live = await liveCatalogue();
const catalogue = live || { sections: [], products: [] };

const entries = [
  ["/", "daily", 1.0],
  ["/shop", "daily", 0.9],
  ...catalogue.sections.map((path) => [path, "weekly", 0.8]),
  ["/deals", "weekly", 0.8],
  ["/new-arrivals", "weekly", 0.7],
  ...(catalogue.bestSellers ? [["/best-sellers", "weekly", 0.7]] : []),
  ...catalogue.products.map((product) => [`/product/${product.slug}`, "weekly", 0.7, product.lastmod]),
  ["/about", "monthly", 0.5],
  ["/contact", "monthly", 0.5],
  ["/faq", "monthly", 0.5],
  ["/track-order", "monthly", 0.4],
  ["/payment-policy", "yearly", 0.4],
  ["/shipping-policy", "yearly", 0.3],
  ["/returns", "yearly", 0.3],
  ["/privacy-policy", "yearly", 0.3],
  ["/terms", "yearly", 0.3],
];

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.map(([path, freq, priority, lastmod]) => `  <url><loc>${base}${path}</loc><lastmod>${lastmod || today}</lastmod><changefreq>${freq}</changefreq><priority>${priority}</priority></url>`).join("\n")}
</urlset>
`;
writeFileSync("public/sitemap.xml", xml);

const robots = `User-agent: *
Allow: /
Disallow: /cart
Disallow: /checkout
Disallow: /order/
Disallow: /account
Disallow: /wishlist
Disallow: /compare
Disallow: /search
Disallow: /admin

Sitemap: ${base}/sitemap.xml
`;
writeFileSync("public/robots.txt", robots);
console.log(`sitemap.xml: ${entries.length} URLs${live ? " from the database" : ""} (${base})`);
