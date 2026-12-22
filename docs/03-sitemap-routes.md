# Step 3 and 4 · Sitemap and route architecture

## Sitemap

Departments and categories come from the database (Admin → Catalogue), so this tree shows the seeded ones; adding a department adds its menu entry, home-page slide and page automatically.

```
Home
├── Shop
│   ├── All products                 /shop
│   ├── Fabrics                      /shop/fabrics
│   │   └── Men · Women              /shop/men, /shop/women
│   ├── Makeup & Beauty              /shop/beauty
│   │   ├── Makeup                   /shop/makeup (Lips · Face · Eyes · Nails: /shop/lips …)
│   │   └── Skincare · Haircare · Fragrance & Body · Makeup Accessories
│   ├── Electronics                  /shop/electronics
│   ├── Home & Living                /shop/home-living
│   │   └── Towels & Bath · Kitchen  /shop/towels-bath, /shop/kitchen-towels
│   ├── New Arrivals                 /new-arrivals
│   └── Best Sellers                 /best-sellers
├── Product detail                   /product/:slug
├── Search                           /search?q=
├── Bag                              /cart
├── Checkout                         /checkout
├── Order confirmation               /order/:id
├── Tracking                         /track-order
├── Wishlist                         /wishlist
├── Compare                          /compare
├── My account                       /account
├── About                            /about
├── Contact                          /contact
├── FAQ                              /faq
├── Payment Policy                   /payment-policy
├── Shipping Policy                  /shipping-policy
├── Returns, Refunds & Warranty      /returns
├── Privacy Policy                   /privacy-policy
├── Terms & Conditions               /terms
├── Admin panel                      /admin/*
└── 404                              *
```

The Sale page and the Journal were removed on 4 October 2026 at the owner's request.

## Route table

| Route | Page component | Data | Index | Notes |
|-------|----------------|------|-------|-------|
| `/` | HomePage | departments, categories, products | yes | Department cards, hero (one slide per department), new arrivals, featured products, categories, best sellers, department rows |
| `/shop` | ShopPage (mode=all) | products | yes | Filters live in the query string so they are shareable and trackable |
| `/shop/:slug` | ShopPage | section, category or type from `src/lib/shopNav.js` | yes | Subcategory buttons above the grid; unknown slugs show the 404 page |
| `/fabrics` `/makeup` `/electronics` `/home-living` (+ `/:child`) `/department/:id` | ShopPage | same | canonical is `/shop/:slug` | Short and older addresses show the same page without a redirect |
| `/new-arrivals` `/best-sellers` | ShopPage (mode=collection) | collection filter | yes | |
| `/product/:slug` | ProductPage | product, reviews, bundles | yes | Ingredients for beauty; specifications, warranty and size buttons for other departments |
| `/search` | SearchPage | query | no | `search` event with result count |
| `/cart` | CartPage | store | no | Shows delivery and the total to pay |
| `/checkout` | CheckoutPage | store, payment settings | no | Guest checkout; Cash on Delivery first, online methods optional; `begin_checkout` → `purchase` |
| `/order/:id` | OrderConfirmationPage | order | no | Amount to pay; for online payment also the account and a WhatsApp receipt button |
| `/track-order` | TrackOrderPage | order lookup | yes | Order number + phone; shows payment status |
| `/wishlist` `/compare` | utility pages | store / localStorage | no | |
| `/account` | AccountPage | Supabase Auth, profile, `my_orders()` | no | Sign in, create account, reset password, saved details, order history |
| `/about` `/contact` `/faq` | content pages | settings, faqs | yes | FAQ answers quote the live settings |
| policies | PolicyPage | policies + live settings | yes | Payment wording and delivery fee are filled in from Admin → Settings |
| `/admin/*` | AdminApp (own layout) | admin API | no | Dashboard, orders, products, catalogue, customers, reviews, inbox, coupons, analytics, settings. Admins only |

## URL conventions

- Lowercase, hyphenated, no trailing slashes.
- Products: `/product/<slug>`; slugs are stable and never reused. Department and category ids are fixed once created.
- Filters: `?sub=Lips&brand=Naz%20%26%20CO&concern=dryness&min=1000&max=4000&sale=1&stock=1&sort=price-asc`. More products load while scrolling; there are no page numbers
- Campaign landing: any URL plus `?utm_source=instagram&utm_medium=paid_social&utm_campaign=summer_sale&utm_content=video_01` or `?ref=creator123`. Parameters are captured once and then dropped from internal navigation.

## SEO

- Per-page title, description, canonical, Open Graph and Twitter tags via `useSeo`.
- JSON-LD: Organization + WebSite (home), Product + Breadcrumb (product), FAQPage (faq), BreadcrumbList (shop).
- `noindex` on cart, checkout, order, search, wishlist, compare, account and admin.
- `public/sitemap.xml` and `public/robots.txt` are generated before every build (`scripts/sitemap.mjs`) using `VITE_SITE_URL`, or the Netlify site address when that is not set. They are not committed.
