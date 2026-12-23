/* Search, filter, sort and recommendation helpers. All functions take the data they operate on. */

import { categoryWords } from "./shopNav.js";

const tokenize = (text) =>
  String(text || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/* Roman Urdu words and common spellings → the word used in the catalogue. */
const SAME_WORD = Object.fromEntries(
  Object.entries({
    fabric: "kapra kapre kapray kapde kapda",
    suit: "suits jora joray jore",
    men: "mens gents gent mardana mard",
    women: "womens lady zanana khawateen aurat",
    towel: "tolia toliya tauliya towals",
    earbuds: "earbud earpods airpod airpods handfree handsfree buds",
    earphones: "earphone headset",
    lipstick: "lipistic lipistick lali surkhi",
    makeup: "mekup mekap makup",
    perfume: "khushbu khushboo itar attar",
    soap: "saban sabun",
    hair: "baal",
    kajal: "surma kajol",
    charger: "chargar",
    unstitched: "unstiched unstich unstitch",
    skincare: "skin",
  }).flatMap(([word, others]) => others.split(" ").map((other) => [other, word]))
);

/* The words of a product, worked out once: its name, and everything else that describes it. */
const wordCache = new WeakMap();
function productWords(product) {
  let words = wordCache.get(product);
  if (!words) {
    const name = tokenize(product.name);
    const rest = tokenize([product.brand, product.category, product.subcategory, categoryWords(product), product.description, ...(product.tags || []), ...(product.concerns || [])].join(" "));
    words = { name, all: [...new Set([...name, ...rest])], known: new Set([...name, ...tokenize([product.brand, product.subcategory, categoryWords(product), ...(product.tags || [])].join(" "))]) };
    wordCache.set(product, words);
  }
  return words;
}

/* One letter wrong, missing, extra or swapped (two in words of eight letters or more). */
function similar(a, b) {
  const limit = a.length >= 8 ? 2 : 1;
  if (a[0] !== b[0] || Math.abs(a.length - b.length) > limit) return false;
  let before = [];
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
    }
    before = row;
    row = next;
  }
  return row[b.length] <= limit;
}

const starts = (words, token) => words.some((word) => word.startsWith(token) || (token.length >= 4 && word.includes(token)));

/*
 * Finds products by name, brand, category or description; name matches rank higher. Products matching
 * every word come first: the ones matching only some of them are listed only when none match all.
 * A word found nowhere in the store is compared with the store's own words to allow for spelling.
 */
export function searchProducts(query, list) {
  const typed = tokenize(query);
  if (!typed.length || !list) return [];
  const tokens = [...new Set(typed.map((token) => SAME_WORD[token] || token))].map((token) => {
    if (token.length < 4 || list.some((product) => starts(productWords(product).all, token))) return { options: [token] };
    const close = new Set();
    list.forEach((product) => productWords(product).known.forEach((word) => word.length >= 4 && similar(token, word) && close.add(word)));
    return { options: close.size ? [...close] : [token] };
  });
  const scored = list
    .map((product) => {
      const words = productWords(product);
      let score = 0;
      let matched = 0;
      tokens.forEach(({ options }) => {
        const inName = options.some((option) => starts(words.name, option));
        if (!inName && !options.some((option) => starts(words.all, option))) return;
        matched += 1;
        score += inName ? 4 : 1;
        if (options.some((option) => words.known.has(option))) score += 2;
      });
      return { product, score, matched };
    })
    .filter((entry) => entry.matched > 0);
  const complete = scored.filter((entry) => entry.matched === tokens.length);
  return (complete.length ? complete : scored).sort((a, b) => b.score - a.score || b.product.rating - a.product.rating).map((entry) => entry.product);
}

export const defaultFilters = {
  category: null,
  subcategories: [],
  brands: [],
  concerns: [],
  minPrice: null,
  maxPrice: null,
  inStock: false,
  onSale: false,
  minRating: 0,
};

export function filterProducts(list, filters = {}) {
  const f = { ...defaultFilters, ...filters };
  return list.filter((product) => {
    if (f.category && product.category !== f.category) return false;
    if (f.subcategories.length && !f.subcategories.includes(product.subcategory)) return false;
    if (f.brands.length && !f.brands.includes(product.brand)) return false;
    if (f.concerns.length && !f.concerns.some((concern) => product.concerns.includes(concern))) return false;
    if (f.minPrice != null && product.price < f.minPrice) return false;
    if (f.maxPrice != null && product.price > f.maxPrice) return false;
    if (f.inStock && product.stock <= 0) return false;
    if (f.onSale && !onSale(product)) return false;
    if (f.minRating && product.rating < f.minRating) return false;
    return true;
  });
}

const onSale = (product) => product.compareAtPrice > product.price;
const saving = (product) => (onSale(product) ? 1 - product.price / product.compareAtPrice : 0);

/* `when` hides an option from lists where it would change nothing. */
export const sortOptions = [
  { id: "featured", label: "Featured" },
  { id: "bestselling", label: "Best Selling", when: (product) => product.bestSeller },
  { id: "newest", label: "Newest" },
  { id: "price-asc", label: "Price: Low to High" },
  { id: "price-desc", label: "Price: High to Low" },
  { id: "name", label: "Name: A to Z" },
  { id: "sale", label: "On Sale", when: onSale },
  { id: "rating", label: "Top Rated", when: (product) => product.reviewCount > 0 },
];

export function sortProducts(list, sort = "featured") {
  const copy = [...list];
  switch (sort) {
    case "price-asc":
      return copy.sort((a, b) => a.price - b.price);
    case "price-desc":
      return copy.sort((a, b) => b.price - a.price);
    case "name":
      return copy.sort((a, b) => a.name.localeCompare(b.name));
    case "sale":
      return copy.sort((a, b) => saving(b) - saving(a));
    case "rating":
      return copy.sort((a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount);
    case "newest":
      /* New-arrival flag first, then the date the product was added, then id. */
      return copy.sort((a, b) => Number(b.newArrival) - Number(a.newArrival) || String(b.createdAt || "").localeCompare(String(a.createdAt || "")) || b.id.localeCompare(a.id));
    case "bestselling":
      return copy.sort((a, b) => Number(b.bestSeller) - Number(a.bestSeller) || b.reviewCount - a.reviewCount);
    default:
      return copy.sort((a, b) => Number(b.featured) - Number(a.featured) || Number(b.bestSeller) - Number(a.bestSeller) || b.rating - a.rating);
  }
}

/* Takes turns between groups (e.g. departments) so a short list shows a bit of everything. `order` lists the group keys in the order they should take their turns. */
export function interleaveBy(list, groupOf, order = []) {
  const groups = new Map();
  list.forEach((item) => {
    const key = groupOf(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  });
  const rank = (key) => (order.includes(key) ? order.indexOf(key) : order.length);
  const queues = [...groups.entries()].sort((a, b) => rank(a[0]) - rank(b[0])).map(([, queue]) => queue);
  const result = [];
  while (result.length < list.length) {
    queues.forEach((queue) => {
      if (queue.length) result.push(queue.shift());
    });
  }
  return result;
}

export function facetCounts(list, key) {
  const counts = {};
  list.forEach((product) => {
    const values = Array.isArray(product[key]) ? product[key] : [product[key]];
    values.forEach((value) => {
      if (!value) return;
      counts[value] = (counts[value] || 0) + 1;
    });
  });
  return counts;
}

export function variantStock(product, variantId) {
  if (!product.variants || !variantId) return product.stock;
  const option = product.variants.options.find((entry) => entry.id === variantId);
  return option ? option.stock : product.stock;
}

/**
 * Position of the first photo of a variant, or -1 when the photos do not say which variant they show.
 * Admins write it in the description, e.g. "Sky Blue (pictures 5-6)". Products with one photo per option
 * (more than the usual three shared photos) follow the order of the options.
 */
export function variantImageIndex(product, variantId) {
  const options = product?.variants?.options || [];
  const at = options.findIndex((entry) => entry.id === variantId);
  if (at < 0) return -1;
  const plain = (text) => text.toLowerCase().replace(/^\s*(-|and\s)\s*/, "").replace(/[^a-z0-9]+/g, " ").trim();
  const ranges = [...(product.description || "").matchAll(/([^(\n:,]+)\(pictures? (\d+)/gi)].map((match) => ({ label: plain(match[1].replace(/^.*\)\s*/, "")), index: Number(match[2]) - 1 }));
  if (!ranges.length) return options.length > 3 && options.length === product.images.length ? at : -1;
  if (ranges.length !== options.length) return -1;
  const taken = options.map((option) => {
    const name = plain(option.name);
    const exact = ranges.findIndex((range) => range.label === name);
    return exact >= 0 ? exact : ranges.findIndex((range) => range.label && (name.startsWith(`${range.label} `) || range.label.startsWith(`${name} `)));
  });
  /* A label worded differently from its option takes the one photo set nobody else matched. */
  const free = ranges.map((_, index) => index).filter((index) => !taken.includes(index));
  const range = ranges[taken[at] >= 0 ? taken[at] : free.length === 1 ? free[0] : -1];
  return range && range.index < product.images.length ? range.index : -1;
}

export const variantImage = (product, variantId) => product.images[Math.max(0, variantImageIndex(product, variantId))];

export function relatedProducts(products, product, limit = 4) {
  return products
    .filter((candidate) => candidate.id !== product.id && candidate.category === product.category)
    .sort((a, b) => b.rating - a.rating)
    .slice(0, limit);
}

export function reviewsForProduct(reviews, productId) {
  return reviews.filter((review) => review.productId === productId).sort((a, b) => new Date(b.date) - new Date(a.date));
}

export function ratingBreakdown(reviews, productId) {
  const list = reviewsForProduct(reviews, productId);
  const counts = [5, 4, 3, 2, 1].map((stars) => ({ stars, count: list.filter((review) => review.rating === stars).length }));
  return { total: list.length, counts };
}
