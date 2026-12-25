import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Price, Badge } from "../ui/Typography.jsx";
import { imageProps } from "../../lib/images.js";
import { formatPrice } from "../../lib/format.js";
import { ecommerce } from "../../analytics/ecommerce.js";

/*
 * Deal posters in public/deals, with the price printed on each. A poster is shown only while the deal
 * still has that price; after a price change the deal falls back to its product photo.
 */
const POSTER_PRICES = { B2: 1149, B1: 1199, B3: 1299, B5: 1999, B4: 2249, D3: 2290, B7: 3299, B8: 3299, B6: 3499, D1: 4990, D2: 7000, B9: 7499 };

const posterOf = (bundle) => (POSTER_PRICES[bundle.bundleId] === bundle.price ? `/deals/${bundle.bundleId.toLowerCase()}.webp` : null);

/* Deals that can be bought now, lowest price first. */
export const availableDeals = (bundles) => bundles.filter((bundle) => bundle.stock > 0).sort((a, b) => a.price - b.price);

export default function DealGrid({ deals, listName = "deals", eagerCount = 0 }) {
  useEffect(() => {
    if (deals.length) ecommerce.viewItemList(deals, listName);
  }, [listName, deals.map((deal) => deal.id).join(",")]);

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-4">
      {deals.map((deal, index) => {
        const poster = posterOf(deal);
        const image = poster ? { src: poster, alt: `${deal.name}, ${formatPrice(deal.price)}`, width: 800, height: 1000, loading: index < eagerCount ? "eager" : "lazy", decoding: "async" } : imageProps(deal.images[0], { width: 500, sizes: "(min-width: 1024px) 25vw, 50vw", alt: deal.name });
        return (
          <Link key={deal.id} to={deal.url} className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-white">
            <img {...image} className="aspect-[4/5] w-full object-cover" />
            <span className="flex flex-1 flex-col items-start gap-2 p-3 sm:p-4">
              <span className="font-display text-[15px] font-extrabold text-navy group-hover:text-coral sm:text-[17px]">{deal.name}</span>
              <Price price={deal.price} compareAtPrice={deal.compareAtPrice} size="sm" />
              {deal.saving > 0 && <Badge tone="coral">Save {formatPrice(deal.saving)}</Badge>}
              <span className="mt-auto w-full rounded-full bg-navy py-2.5 text-center text-[14px] font-semibold text-white group-hover:bg-navy-800">Shop now</span>
            </span>
          </Link>
        );
      })}
    </div>
  );
}
