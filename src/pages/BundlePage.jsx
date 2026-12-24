import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import useSeo from "../hooks/useSeo.js";
import NotFoundPage from "./NotFoundPage.jsx";
import Button from "../components/ui/Button.jsx";
import { Price, Badge } from "../components/ui/Typography.jsx";
import { Breadcrumbs, QuantityStepper } from "../components/ui/Navigation.jsx";
import { TruckIcon, CashIcon, CheckIcon, RefreshIcon } from "../components/ui/Icons.jsx";
import ProductGallery from "../components/product/ProductGallery.jsx";
import DispatchCountdown from "../components/commerce/DispatchCountdown.jsx";
import { useCatalog } from "../catalog/CatalogProvider.jsx";
import { formatPrice } from "../lib/format.js";
import { img, imageProps } from "../lib/images.js";
import { variantStock } from "../lib/catalog.js";
import { MAX_LINE_QUANTITY } from "../lib/cart.js";
import { bundleVariantId } from "../lib/bundles.js";
import { useStore } from "../store/StoreProvider.jsx";
import { ecommerce } from "../analytics/ecommerce.js";

/* One page per bundle deal (public.bundles), at /bundle/<slug>: the direct link used in ads. */
export default function BundlePage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { bundleBySlug, settings } = useCatalog();
  const bundle = bundleBySlug[slug] || null;
  const { addToCart, toast } = useStore();
  const [choices, setChoices] = useState({});
  const [quantity, setQuantity] = useState(1);

  useSeo(
    bundle
      ? { title: `${bundle.name} – Bundle Deal ${formatPrice(bundle.price)}`, description: bundle.description, path: `/bundle/${slug}`, image: img(bundle.images[0], 1200) }
      : { title: "Page Not Found", noindex: true }
  );

  useEffect(() => {
    if (!bundle) return;
    ecommerce.viewItem(bundle); // value = the bundle price
    setQuantity(1);
    /* Each choice starts on its first option in stock. */
    setChoices(Object.fromEntries(bundle.pickParts.map((part) => [part.product.id, part.product.variants.options.find((option) => option.stock >= part.quantity)?.id || null])));
  }, [bundle?.id]);

  if (!bundle) return <NotFoundPage />;

  const variantId = bundleVariantId(bundle, choices);
  const stock = bundle.variants && !variantId ? 0 : variantStock(bundle, variantId);
  const cash = settings.payments.advancePercent <= 0;
  const threshold = settings.shipping.freeShippingThreshold;
  const freeDelivery = bundle.price >= threshold;
  const add = (openDrawer = true) => {
    if (bundle.variants && !variantId) {
      toast("Please make your choice for every item first.", { type: "error" });
      return false;
    }
    return addToCart(bundle, { quantity, variantId, openDrawer });
  };

  return (
    <>
      <div className="wrap pt-5 sm:pt-6">
        <Breadcrumbs items={[{ label: "Shop", to: "/shop" }, { label: "Bundle deals", to: `/bundle/${slug}` }, { label: bundle.name, to: `/bundle/${slug}` }]} />
      </div>
      <section className="wrap grid grid-cols-1 gap-8 py-6 sm:py-8 lg:grid-cols-2 lg:gap-14">
        <div className="min-w-0">
          <ProductGallery key={bundle.id} product={bundle} shown={-1} />
        </div>
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <span className="text-[12px] font-bold uppercase tracking-[0.2em] text-teal">Bundle deal</span>
          <h1 className="mt-2 font-display text-[24px] font-extrabold leading-[1.15] tracking-[-0.02em] text-navy sm:text-[32px]">{bundle.name}</h1>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Price price={bundle.price} compareAtPrice={bundle.compareAtPrice} size="lg" />
            {bundle.saving > 0 && <Badge tone="coral">Save {formatPrice(bundle.saving)}</Badge>}
            {stock <= 0 ? <Badge tone="danger">Out of stock</Badge> : stock <= 5 ? <Badge tone="coral">Only {stock} left</Badge> : <Badge tone="success" className="gap-1"><CheckIcon className="size-3" /> In stock</Badge>}
          </div>
          <p className="mt-2 text-[14px] text-ink">
            {freeDelivery ? "Free delivery included." : `Delivery ${formatPrice(settings.shipping.shippingFee)}, free on orders of ${formatPrice(threshold)} or more.`}
          </p>

          <h2 className="mt-6 text-[14px] font-semibold text-navy">What's inside</h2>
          <ul className="mt-2 divide-y divide-line rounded-2xl border border-line">
            {bundle.parts.map((part) => (
              <li key={part.product.id} className="flex items-center gap-3 p-3">
                <img {...imageProps(part.product.images?.[0], { width: 120, sizes: "56px", alt: part.product.name })} className="size-14 shrink-0 rounded-lg object-cover" />
                <span className="min-w-0 flex-1">
                  <Link to={`/product/${part.product.slug}`} className="text-[14px] font-semibold text-navy hover:text-coral">
                    {part.quantity > 1 ? `${part.quantity} × ` : ""}{part.product.name}
                  </Link>
                  {part.pick && <span className="block text-[12px] text-ink">Colour of your choice</span>}
                </span>
                <span className="text-[13px] text-ink-light line-through">{formatPrice(part.product.price * part.quantity)}</span>
              </li>
            ))}
          </ul>

          <div className="mt-5 space-y-5">
            {bundle.pickParts.map((part) => (
              <div key={part.product.id}>
                <p className="text-[14px] font-semibold text-navy">
                  {part.product.name} – {part.product.variants.label}: <span className="font-normal text-ink">{part.product.variants.options.find((option) => option.id === choices[part.product.id])?.name || "Select"}</span>
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {part.product.variants.options.map((option) => {
                    const active = option.id === choices[part.product.id];
                    const out = option.stock < part.quantity;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setChoices((current) => ({ ...current, [part.product.id]: option.id }))}
                        aria-pressed={active}
                        disabled={out}
                        className={`min-w-11 rounded-full border-2 px-4 py-2 text-[14px] font-semibold ${active ? "border-navy bg-navy text-white" : "border-line bg-white text-navy hover:border-navy"} ${out ? "line-through opacity-50" : ""}`}
                      >
                        {option.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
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
              <Button onClick={() => add(false) && navigate("/checkout")} disabled={stock <= 0} className="w-full sm:w-auto sm:min-w-[160px]">
                Buy now
              </Button>
            </div>
            <p className="text-[12px] text-ink-light">Bundle price is fixed; discount codes cannot be added to bundle deals.</p>
          </div>

          {bundle.description && <p className="mt-6 text-[16px] leading-[1.7] text-ink">{bundle.description}</p>}
          <ul className="mt-6 grid gap-3 rounded-2xl bg-tint p-4 text-[13px] text-navy sm:grid-cols-2">
            <li className="flex items-center gap-2"><TruckIcon className="size-5 shrink-0 text-teal" /> {settings.shipping.estimatedDays}, free over {formatPrice(threshold)}</li>
            <li className="flex items-center gap-2"><RefreshIcon className="size-5 shrink-0 text-teal" /> 7-day easy returns</li>
          </ul>
        </div>
      </section>
    </>
  );
}
