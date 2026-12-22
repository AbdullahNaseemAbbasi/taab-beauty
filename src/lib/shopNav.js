/*
 * The shop's four main sections, the buttons inside them and their permanent addresses (/shop/<slug>).
 *
 * This arranges what is already in the database: a section is one department shown under its
 * customer-facing name, and a group is one of its categories. Where a category holds several kinds of
 * product, `subcategories` picks some of them; the first group that matches a product owns it.
 * `types` are a second row of buttons inside a group.
 *
 * A category added later in Admin → Catalogue gets its own button by itself, and a new department
 * keeps its /department/<id> address.
 *
 * Plain data and functions only: the sitemap script and the link-preview edge function import this file too.
 * Published slugs must not change; they are in customers' chats and ads.
 */
export const sections = [
  {
    department: "clothes",
    slug: "fabrics",
    name: "Fabrics",
    allLabel: "All Fabrics",
    words: "fabric fabrics cloth clothing suit suits unstitched",
    groups: [
      { slug: "men", name: "Men", title: "Men's Fabrics", description: "Unstitched suits for men: wash & wear, cotton and latha.", categories: ["men"], words: "men gents" },
      { slug: "women", name: "Women", title: "Women's Fabrics", description: "Unstitched lawn and embroidered suits for women.", categories: ["women"], words: "women ladies" },
    ],
  },
  {
    department: "beauty",
    slug: "beauty",
    name: "Makeup & Beauty",
    allLabel: "All Products",
    words: "beauty cosmetics",
    groups: [
      {
        slug: "makeup",
        name: "Makeup",
        description: "Lipsticks, foundations, blush, mascara, eyeliner, eyeshadow and nails.",
        categories: ["makeup"],
        words: "makeup",
        types: [
          { slug: "lips", name: "Lips", description: "Lipsticks, lip glosses, lip oils, tints and balms.", subcategories: ["Lips"] },
          { slug: "face", name: "Face", description: "Foundations, concealers, powders, primers, blush and setting sprays.", subcategories: ["Face", "Cheeks"] },
          { slug: "eyes", name: "Eyes", description: "Mascaras, eyeliners, eyeshadow palettes, brows and lashes.", subcategories: ["Eyes"] },
          { slug: "nails", name: "Nails", description: "Stick-on nails and manicure sets.", subcategories: ["Nails"] },
        ],
      },
      { slug: "skincare", name: "Skincare", description: "Cleansers, moisturisers, serums, toners, sun care and facial kits.", categories: ["skincare"], words: "skincare skin care" },
      { slug: "haircare", name: "Haircare", description: "Shampoos, conditioners, hair masks, serums and styling.", categories: ["haircare"], words: "haircare hair care" },
      { slug: "fragrance", name: "Fragrance & Body", description: "Body lotions, hand creams, hair removal, perfumes and personal care.", categories: ["fragrance"], words: "fragrance body perfume" },
      { slug: "makeup-accessories", name: "Makeup Accessories", description: "Brushes, sponges, facial tools and cosmetic pouches.", categories: ["tools"], words: "makeup accessories tools" },
    ],
  },
  /* No buttons inside Electronics for now: everything is listed directly. */
  { department: "appliances", slug: "electronics", name: "Electronics", words: "electronics gadgets mobile accessories", groups: null },
  {
    department: "home-living",
    slug: "home-living",
    name: "Home & Living",
    allLabel: "All Products",
    words: "home living household",
    groups: [
      { slug: "towels-bath", name: "Towels & Bath", description: "Bath, hand, face and beach towels, and bath mats.", categories: ["kitchen"], nameExcludes: "kitchen", words: "towel towels bath" },
      { slug: "kitchen-towels", name: "Kitchen", description: "Kitchen towels for everyday use.", categories: ["kitchen"], words: "kitchen towel" },
    ],
  },
];

/* Other addresses that open the same page: database ids used by older /shop and /department links, and short forms. */
const ALIASES = { clothes: "fabrics", clothing: "fabrics", appliances: "electronics", kitchen: "home-living", tools: "makeup-accessories", "makeup-beauty": "beauty" };

/* Short addresses without /shop: /fabrics, /fabrics/men, /makeup/lips … [first part, the section it opens]. */
export const shortAddresses = [
  ["fabrics", "fabrics"],
  ["makeup", "beauty"],
  ["beauty", "beauty"],
  ["electronics", "electronics"],
  ["home-living", "home-living"],
];
const SHORT_CHILDREN = { "home-living/kitchen": "kitchen-towels", "makeup/accessories": "makeup-accessories", "makeup/fragrance-body": "fragrance" };

/* The slug behind a short address, e.g. ("fabrics", "men") → "men". */
export function shortSlug(first, child) {
  if (!child) return shortAddresses.find(([name]) => name === first)?.[1];
  return SHORT_CHILDREN[`${first}/${child}`] || child;
}

export const sectionByDepartment = Object.fromEntries(sections.map((section) => [section.department, section]));

const addressOf = (slug) => `/shop/${slug}`;

/* Finds a slug (or alias) in a list of sections or departments that carry `slug` and `groups`. */
export function findBySlug(list, wanted) {
  const slug = ALIASES[wanted] || wanted;
  for (const department of list) {
    if (department.slug === slug) return { department };
    for (const group of department.groups || []) {
      if (group.slug === slug) return { department, group };
      const type = group.types?.find((entry) => entry.slug === slug);
      if (type) return { department, group, type };
    }
  }
  return null;
}

function belongs(group, product) {
  return group.categories.includes(product.category) && !(group.nameExcludes && product.name.toLowerCase().includes(group.nameExcludes));
}

/*
 * Departments with the name, address and buttons customers see.
 * `departments` need {id, name}, `categories` {slug, name, department}, `products` {id, name, category, subcategory}.
 * Returns { departments, groupByProduct }; only buttons with products behind them are listed.
 */
export function buildShopNav({ departments, categories, products }) {
  const groupByProduct = new Map();
  const list = departments.map((department) => {
    const section = sectionByDepartment[department.id];
    const slug = section?.slug || department.id;
    const base = { ...department, name: section?.name || department.name, slug, path: section ? addressOf(slug) : `/department/${department.id}` };
    base.allLabel = section?.allLabel || `All ${base.name}`;
    if (section && !section.groups) return { ...base, groups: [] };

    const configured = section?.groups || [];
    const own = categories.filter((category) => category.department === department.id);
    const added = own
      .filter((category) => !configured.some((group) => group.categories.includes(category.slug)))
      .map((category) => ({ slug: category.slug, name: category.name, description: category.description || "", categories: [category.slug] }));

    const groups = [...configured, ...added]
      .map((group) => ({ ...group, path: addressOf(group.slug) }))
      .filter((group) => {
        const members = products.filter((product) => !groupByProduct.has(product.id) && belongs(group, product));
        if (group.types) group.types = group.types.filter((type) => members.some((product) => type.subcategories.includes(product.subcategory))).map((type) => ({ ...type, path: addressOf(type.slug) }));
        members.forEach((product) => groupByProduct.set(product.id, group));
        return members.length > 0;
      });
    return { ...base, groups };
  });
  return { departments: list, groupByProduct };
}

/* Words a shopper may type for a product's section or category ("ladies suit", "gents", "cosmetics"). */
export function categoryWords(product) {
  for (const section of sections) {
    if (!section.groups) {
      if (product.category === "electronics") return section.words;
      continue;
    }
    const group = section.groups.find((entry) => belongs(entry, product));
    if (group) return `${section.words} ${group.words}`;
  }
  return "";
}
