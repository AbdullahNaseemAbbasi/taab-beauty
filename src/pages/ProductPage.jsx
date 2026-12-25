import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import useSeo from "../hooks/useSeo.js";
import NotFoundPage from "./NotFoundPage.jsx";
import Button from "../components/ui/Button.jsx";
import RatingStars from "../components/ui/RatingStars.jsx";
import { Price, Badge } from "../components/ui/Typography.jsx";
import { Breadcrumbs, QuantityStepper, Accordion } from "../components/ui/Navigation.jsx";
import { HeartIcon, ShareIcon, WhatsAppIcon, TruckIcon, ShieldIcon, RefreshIcon, CompareIcon, CheckIcon, CashIcon } from "../components/ui/Icons.jsx";
import ProductGallery from "../components/product/ProductGallery.jsx";
import ReviewSection from "../components/product/ReviewSection.jsx";
import StockAlertForm from "../components/product/StockAlertForm.jsx";
import DispatchCountdown from "../components/commerce/DispatchCountdown.jsx";
import { ProductCarousel } from "../components/product/ProductGrid.jsx";
import { Section } from "../components/sections/Sections.jsx";
import { whatsappLink } from "../components/layout/WhatsAppButton.jsx";
import { useCatalog } from "../catalog/CatalogProvider.jsx";
import { fetchProductBySlug } from "../api/catalog.js";
import { isLive } from "../api/client.js";
import { site } from "../config/site.js";
import { formatPrice, packLabel } from "../lib/format.js";
import { deliveryChargeText } from "../lib/storeText.js";
import { img } from "../lib/images.js";
import { variantStock, variantImageIndex, relatedProducts, reviewsForProduct } from "../lib/catalog.js";
import { MAX_LINE_QUANTITY } from "../lib/cart.js";
import { productSchema, breadcrumbSchema } from "../lib/schema.js";
import { useStore } from "../store/StoreProvider.jsx";
import { ecommerce } from "../analytics/ecommerce.js";
import { track } from "../analytics/tracking.js";
import { EVENTS } from "../analytics/events.js";

function VariantSelector({ product, value, onChange }) {
  if (!product.variants) return null;
  const selected = product.variants.options.find((option) => option.id === value);
  /* Sizes and other options without a colour are shown as text buttons instead of swatches. */
  const asText = product.variants.display === "text" || product.variants.options.every((option) => !option.hex);
  return (
    <div>
      <p className="text-[14px] font-semibold text-navy">
        {product.variants.label}: <span className="font-normal text-ink">{selected ? selected.name : "Select"}</span>
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {product.variants.options.map((option) => {
          const out = option.stock <= 0;
          const active = option.id === value;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => onChange(option.id)}
              aria-pressed={active}
              aria-label={`${option.name}${out ? " (sold out)" : ""}`}
              title={out ? `${option.name} (sold out, tap to get notified)` : option.name}
              className={
                asText
                  ? `min-w-11 rounded-full border-2 px-4 py-2 text-[14px] font-semibold transition-colors ${active ? "border-navy bg-navy text-white" : "border-line bg-white text-navy hover:border-navy"} ${out ? "line-through opacity-50" : ""}`
                  : `relative size-10 rounded-full border-2 transition-transform ${active ? "scale-110 border-navy" : "border-white"} ${out ? "opacity-40" : ""} hover:scale-105 shadow-card`
              }
              style={asText ? undefined : { backgroundColor: option.hex }}
            >
              {asText ? option.name : out && <span className="absolute inset-0 grid place-items-center text-white">✕</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function StockStatus({ stock }) {
  if (stock <= 0) return <Badge tone="danger">Out of stock</Badge>;
  if (stock <= 5) return <Badge tone="coral">Only {stock} left</Badge>;
  return (
    <Badge tone="success" className="gap-1">
      <CheckIcon className="size-3" /> In stock
    </Badge>
  );
}

export default function ProductPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { products, productBySlug, categoryBySlug, departmentById, groupOf, reviews, settings, updateProduct } = useCatalog();
  const product = productBySlug[slug] || null;
  const { addToCart, isWishlisted, toggleWishlist, toggleCompare, isCompared, addRecent, recent, toast, setUI } = useStore();
  const [variantId, setVariantId] = useState(() => product?.variants?.options.find((option) => option.stock > 0)?.id || null);
  const [quantity, setQuantity] = useState(1);

  const category = product ? categoryBySlug[product.category] : null;
  const productReviews = product ? reviewsForProduct(reviews, product.id) : [];
  const department = category ? departmentById[category.department] : null;
  const group = product ? groupOf(product) : null;
  const crumbs = product ? [{ label: "Shop", to: "/shop" }, ...[department, group].filter(Boolean).map((entry) => ({ label: entry.name, to: entry.path })), { label: product.name, to: `/product/${product.slug}` }] : [];
  const cash = settings.payments.advancePercent <= 0;

  /* An unknown slug renders NotFoundPage; this page's tags run after the child's, so they must say noindex too. */
  useSeo(
    product
      ? {
          title: product.brand ? `${product.name} by ${product.brand}` : product.name,
          description: product.description,
          path: `/product/${slug}`,
          type: "product",
          image: img(product.images[0], 1200),
          jsonLd: [productSchema(product, productReviews), breadcrumbSchema(crumbs)],
        }
      : { title: "Page Not Found", noindex: true }
  );

  useEffect(() => {
    if (!product) return;
    ecommerce.viewItem(product);
    addRecent(product.id);
    setQuantity(1);
    setVariantId(product.variants?.options.find((option) => option.stock > 0)?.id || null);
    if (isLive) {
      fetchProductBySlug(product.slug)
        .then((fresh) => fresh && updateProduct(fresh))
        .catch(() => {});
    }
  }, [product?.id]);

  /* The mobile add-to-bag bar exists only on a real product page, not on its 404. */
  const found = Boolean(product);
  useEffect(() => {
    if (!found) return undefined;
    setUI({ stickyBar: true });
    return () => setUI({ stickyBar: false });
  }, [found, setUI]);

  const stock = product ? variantStock(product, variantId) : 0;
  const related = useMemo(() => (product ? relatedProducts(products, product) : []), [product?.id, products]);
  const recentOthers = recent.filter((entry) => entry.id !== product?.id).slice(0, 4);

  if (!product) return <NotFoundPage />;

  const pack = packLabel(product.name);
  const needsVariant = product.variants && !variantId;
  const add = (openDrawer = true) => {
    if (needsVariant) {
      toast(`Please choose a ${product.variants.label.toLowerCase()} first.`, { type: "error" });
      return false;
    }
    return addToCart(product, { quantity, variantId, openDrawer });
  };
  const buyNow = () => {
    if (add(false)) navigate("/checkout");
  };
  const askLink = whatsappLink(`Hi ${site.name}, I have a question about ${product.name} (${product.sku}).`);
  const share = async () => {
    const url = `${site.url}/product/${product.slug}`;
    track(EVENTS.PRODUCT_SHARE, { item_id: product.sku });
    try {
      if (navigator.share) await navigator.share({ title: product.name, url });
      else {
        await navigator.clipboard.writeText(url);
        toast("Link copied to clipboard.");
      }
    } catch {
      /* user cancelled */
    }
  };

  /* Beauty products list ingredients; electronics and kitchen items list specifications and warranty. */
  const isBeauty = (category?.department || "beauty") === "beauty";
  const specs = product.specs || [];
  const accordion = [
    product.benefits.length > 0 && { title: isBeauty ? "Benefits" : "Highlights", content: <ul className="list-disc space-y-1.5 pl-5">{product.benefits.map((benefit) => <li key={benefit}>{benefit}</li>)}</ul> },
    product.ingredients.length > 0 && { title: "Ingredients", content: <p>{product.ingredients.join(", ")}.</p> },
    product.howToUse && { title: isBeauty ? "How to use" : "Use and care", content: <p>{product.howToUse}</p> },
    {
      title: "Specifications",
      content: (
        <dl className="grid grid-cols-[130px_minmax(0,1fr)] gap-x-3 [overflow-wrap:anywhere] gap-y-2">
          {specs.map((spec) => (
            <div key={spec.label} className="contents">
              <dt className="font-semibold text-navy">{spec.label}</dt><dd>{spec.value}</dd>
            </div>
          ))}
          {product.size && (<><dt className="font-semibold text-navy">{isBeauty ? "Size" : "In the box"}</dt><dd>{product.size}</dd></>)}
          <dt className="font-semibold text-navy">SKU</dt><dd>{product.sku}</dd>
          {product.brand && (<><dt className="font-semibold text-navy">Brand</dt><dd>{product.brand}</dd></>)}
          <dt className="font-semibold text-navy">Category</dt><dd>{category?.name || product.category}{product.subcategory ? ` / ${product.subcategory}` : ""}</dd>
        </dl>
      ),
    },
    product.warranty && { title: "Warranty", content: <p>{product.warranty}</p> },
    {
      title: "Shipping & returns",
      content: (
        <p>
          {cash ? "Cash on Delivery available. Orders confirmed before 2pm are dispatched the same day." : "Dispatched the same day when the advance arrives before 2pm."} {settings.shipping.estimatedDays} across Pakistan, next business day in {site.shipping.expressCities.join(", ")}. {deliveryChargeText(settings)}{" "}
          {isBeauty ? "Unopened products can be returned within 7 days." : "Unused items in their original packaging can be returned within 7 days, and anything that arrives faulty is replaced."}
        </p>
      ),
    },
  ].filter(Boolean);

  return (
    <>
      <div className="wrap pt-5 sm:pt-6">
        <Breadcrumbs items={crumbs} />
      </div>

      {/* grid-cols-1 = minmax(0, 1fr): without it the column grows to fit the long thumbnail strip and design buttons, and phones (iOS WebKit most of all) zoom the whole page out. */}
      <section className="wrap grid grid-cols-1 gap-8 py-6 sm:py-8 lg:grid-cols-2 lg:gap-14">
        <div className="min-w-0">
          <ProductGallery key={product.id} product={product} shown={variantImageIndex(product, variantId)} />
        </div>

        <div className="min-w-0 [overflow-wrap:anywhere]">
          {product.brand && (
            <Link to={`/shop?brand=${encodeURIComponent(product.brand)}`} className="-my-2 inline-block py-2 text-[12px] font-bold uppercase tracking-[0.2em] text-teal hover:underline">
              {product.brand}
            </Link>
          )}
          <h1 className="mt-2 font-display text-[24px] font-extrabold leading-[1.15] tracking-[-0.02em] text-navy sm:text-[32px]">{product.name}</h1>
          {product.reviewCount > 0 && (
            <a href="#reviews" className="mt-3 inline-flex">
              <RatingStars rating={product.rating} count={product.reviewCount} showValue size="size-4" />
            </a>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Price price={product.price} compareAtPrice={product.compareAtPrice} size="lg" />
            {pack && <span className="text-[14px] text-ink">for {pack}</span>}
            <StockStatus stock={stock} />
          </div>

          <div className="mt-5 space-y-5">
            <VariantSelector product={product} value={variantId} onChange={setVariantId} />
            {stock <= 0 && <StockAlertForm product={product} variant={product.variants?.options.find((option) => option.id === variantId) || null} />}
            {stock > 0 && (
              <div className="space-y-2">
                {cash && (
                  <p className="flex items-center gap-2 text-[14px] font-semibold text-navy">
                    <CashIcon className="size-5 shrink-0 text-teal" /> Cash on Delivery available
                  </p>
                )}
                <DispatchCountdown />
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <QuantityStepper value={quantity} min={1} max={Math.max(Math.min(stock, MAX_LINE_QUANTITY), 1)} onChange={setQuantity} />
              <Button variant="navy" onClick={() => add(true)} disabled={stock <= 0} className="flex-1 sm:min-w-[200px] sm:flex-none">
                {stock <= 0 ? "Sold out" : "Add to Cart"}
              </Button>
              <Button onClick={buyNow} disabled={stock <= 0} className="w-full sm:w-auto sm:min-w-[160px]">
                Buy now
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => toggleWishlist(product)} aria-pressed={isWishlisted(product.id)} className={`inline-flex h-10 items-center gap-2 rounded-full border px-4 text-[14px] font-semibold ${isWishlisted(product.id) ? "border-coral text-coral" : "border-line text-navy hover:border-navy"}`}>
                <HeartIcon filled={isWishlisted(product.id)} className="size-4" /> {isWishlisted(product.id) ? "Saved" : "Save"}
              </button>
              <button type="button" onClick={() => toggleCompare(product)} aria-pressed={isCompared(product.id)} className={`inline-flex h-10 items-center gap-2 rounded-full border px-4 text-[14px] font-semibold ${isCompared(product.id) ? "border-teal text-teal" : "border-line text-navy hover:border-navy"}`}>
                <CompareIcon className="size-4" /> Compare
              </button>
              <button type="button" onClick={share} className="inline-flex h-10 items-center gap-2 rounded-full border border-line px-4 text-[14px] font-semibold text-navy hover:border-navy">
                <ShareIcon className="size-4" /> Share
              </button>
              {askLink && (
                <a
                  href={askLink}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => ecommerce.whatsapp("product_page", product)}
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-[#25D366]/10 px-4 text-[14px] font-semibold text-[#128C4A] hover:bg-[#25D366]/20"
                >
                  <WhatsAppIcon className="size-4" /> Ask about this product
                </a>
              )}
            </div>
          </div>

          <p className="mt-6 text-[16px] leading-[1.7] text-ink">{product.description}</p>

          <ul className="mt-6 grid gap-3 rounded-2xl bg-tint p-4 text-[13px] text-navy sm:grid-cols-3">
            <li className="flex items-center gap-2"><TruckIcon className="size-5 shrink-0 text-teal" /> {settings.shipping.estimatedDays}, {formatPrice(settings.shipping.shippingFee)} in Karachi</li>
            <li className="flex items-center gap-2"><ShieldIcon className="size-5 shrink-0 text-teal" /> {product.warranty ? "Checked, with warranty" : "Checked before dispatch"}</li>
            <li className="flex items-center gap-2"><RefreshIcon className="size-5 shrink-0 text-teal" /> 7-day easy returns</li>
          </ul>

          <Accordion items={accordion} className="mt-7" />
        </div>
      </section>

      <div className="wrap">
        <ReviewSection product={product} />
      </div>

      {related.length > 0 && (
        <Section eyebrow="You may also like" title={`More from ${(group || department).name}.`} action={{ label: `All ${(group || department).name}`, to: (group || department).path }} align="left" bg="white">
          <ProductCarousel products={related} listName="related_products" />
        </Section>
      )}

      {recentOthers.length > 0 && (
        <Section eyebrow="Recently viewed" title="Still thinking about these?" bg="tint" align="left">
          <ProductCarousel products={recentOthers} listName="recently_viewed" />
        </Section>
      )}

      {/* Sticky add-to-cart for mobile */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-line bg-white/95 px-4 pt-3 pb-[calc(0.75rem_+_var(--host-badge))] backdrop-blur lg:hidden">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold text-navy">{product.name}</p>
          <p className="font-display text-[16px] font-extrabold text-navy">{formatPrice(product.price * quantity)}</p>
        </div>
        <Button variant="navy" size="sm" onClick={() => add(true)} disabled={stock <= 0}>
          {stock <= 0 ? "Sold out" : "Add to Cart"}
        </Button>
      </div>
      <div className="h-[calc(5rem_+_var(--host-badge))] lg:hidden" aria-hidden="true" />
    </>
  );
}
