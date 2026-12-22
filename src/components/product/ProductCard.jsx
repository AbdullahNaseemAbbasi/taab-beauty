import { Link } from "react-router-dom";
import RatingStars from "../ui/RatingStars.jsx";
import { Badge, Price } from "../ui/Typography.jsx";
import { HeartIcon, CompareIcon } from "../ui/Icons.jsx";
import { imageProps } from "../../lib/images.js";
import { discountPercent } from "../../lib/format.js";
import { useStore } from "../../store/StoreProvider.jsx";
import { ecommerce } from "../../analytics/ecommerce.js";
import { useVariant } from "../../analytics/experiments.js";

export default function ProductCard({ product, listName = "product_grid", eager = false }) {
  const { addToCart, isWishlisted, toggleWishlist, isCompared, toggleCompare } = useStore();
  const ctaVariant = useVariant("productCardCta");
  const percent = discountPercent(product.price, product.compareAtPrice);
  const soldOut = product.stock <= 0;
  const wishlisted = isWishlisted(product.id);
  const compared = isCompared(product.id);
  const href = `/product/${product.slug}`;

  return (
    <article className="group relative flex h-full flex-col rounded-2xl border border-line bg-white p-2 transition-shadow sm:p-3 hover:shadow-float">
      <Link to={href} onClick={() => ecommerce.selectItem(product, listName)} className={`relative block aspect-square overflow-hidden rounded-xl bg-white ${product.images[1] ? "card-photo-bounce" : ""}`}>
        <img
          {...imageProps(product.images[0], { width: 640, sizes: "(min-width: 1024px) 25vw, 50vw", alt: product.name, eager })}
          className={`h-full w-full object-contain transition-transform duration-500 group-hover:scale-105 ${soldOut ? "opacity-60" : ""}`}
        />
        {product.images[1] && (
          <img
            {...imageProps(product.images[1], { width: 640, sizes: "(min-width: 1024px) 25vw, 50vw", alt: "" })}
            className="absolute inset-0 hidden h-full w-full bg-white object-contain opacity-0 lg:block transition-opacity duration-300 group-hover:opacity-100"
          />
        )}
        <div className="absolute top-2 left-2 flex flex-col gap-1.5">
          {soldOut ? <Badge tone="navy">Out of stock</Badge> : null}
          {!soldOut && percent > 0 && <Badge tone="coral">-{percent}%</Badge>}
          {!soldOut && product.newArrival && <Badge tone="teal">New</Badge>}
          {!soldOut && product.bestSeller && !product.newArrival && <Badge tone="navy">Best seller</Badge>}
        </div>
      </Link>

      <div className="absolute top-3 right-3 flex flex-col gap-1.5 sm:top-5 sm:right-5">
        <button
          type="button"
          aria-label={wishlisted ? "Remove from wishlist" : "Add to wishlist"}
          title={wishlisted ? "Remove from wishlist" : "Save to wishlist"}
          aria-pressed={wishlisted}
          onClick={() => toggleWishlist(product)}
          className={`grid size-10 place-items-center rounded-full bg-white/90 shadow-card backdrop-blur-sm transition-colors ${wishlisted ? "text-coral" : "text-navy hover:text-coral"}`}
        >
          <HeartIcon filled={wishlisted} className="size-[18px]" />
        </button>
        <button
          type="button"
          aria-label={compared ? "Remove from compare" : "Add to compare"}
          title={compared ? "Remove from compare" : "Compare this product"}
          aria-pressed={compared}
          onClick={() => toggleCompare(product)}
          className={`hidden size-10 place-items-center rounded-full bg-white/90 shadow-card backdrop-blur-sm transition-opacity lg:grid ${compared ? "text-teal" : "text-navy hover:text-teal lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 lg:focus-visible:opacity-100"}`}
        >
          <CompareIcon className="size-[18px]" />
        </button>
      </div>

      <div className="mt-2.5 flex flex-1 flex-col px-1">
        {product.brand && <span className="truncate text-[11px] font-semibold uppercase tracking-[0.1em] text-ink">{product.brand}</span>}
        <h3 className="mt-1 line-clamp-2 text-[14px] sm:text-[15px] font-semibold leading-snug text-navy">
          <Link to={href} onClick={() => ecommerce.selectItem(product, listName)} className="hover:text-coral">
            {product.name}
          </Link>
        </h3>
        {product.reviewCount > 0 && <RatingStars rating={product.rating} count={product.reviewCount} size="size-3.5" className="mt-2" />}
        <Price price={product.price} compareAtPrice={product.compareAtPrice} size="sm" className="mt-1.5" />
        {product.variants && <span className="mt-1 text-[12px] text-ink">{product.variants.options.length} {product.variants.label.toLowerCase()} options</span>}
        <div className="mt-auto pt-3">
          {soldOut ? (
            <Link to={href} className="flex h-11 items-center justify-center rounded-full border border-line text-[14px] font-semibold text-ink">
              Notify me
            </Link>
          ) : product.variants ? (
            <Link to={href} className="flex h-11 items-center justify-center truncate rounded-full bg-navy px-2 text-[14px] font-semibold text-white hover:bg-navy-800">
              Choose {product.variants.label.toLowerCase()}
            </Link>
          ) : (
            <button type="button" onClick={() => addToCart(product)} className="h-11 w-full rounded-full bg-navy text-[14px] font-semibold text-white hover:bg-navy-800">
              {ctaVariant === "B" ? "Add to my bag" : "Add to bag"}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
