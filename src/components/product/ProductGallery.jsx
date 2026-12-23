import { useEffect, useRef, useState } from "react";
import { imageProps } from "../../lib/images.js";
import { Badge } from "../ui/Typography.jsx";
import { discountPercent } from "../../lib/format.js";

export default function ProductGallery({ product, shown = -1 }) {
  const [active, setActive] = useState(0);
  const track = useRef(null);
  const percent = discountPercent(product.price, product.compareAtPrice);

  /* Choosing a colour or design brings up its own photo. */
  useEffect(() => {
    if (shown >= 0) track.current?.scrollTo({ left: shown * track.current.clientWidth });
  }, [shown]);

  return (
    <div className="lg:sticky lg:top-24">
      <div className="relative aspect-square overflow-hidden rounded-2xl border border-line bg-white">
        {/* Swipe on a phone, or use the thumbnails below. Later photos load when they are about to be seen. */}
        <div
          ref={track}
          onScroll={(event) => setActive(Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth))}
          className="no-scrollbar flex h-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
        >
          {product.images.map((slug, index) => (
            <img
              key={slug}
              {...imageProps(slug, { width: 1200, sizes: "(min-width: 1024px) 50vw, 100vw", alt: `${product.name} image ${index + 1}`, eager: index === 0 })}
              className="h-full w-full shrink-0 snap-center object-contain"
            />
          ))}
        </div>
        {product.images.length > 1 && (
          <span className="absolute right-3 bottom-3 rounded-full bg-navy/75 px-2.5 py-1 text-[12px] font-semibold text-white" aria-hidden="true">
            {active + 1} / {product.images.length}
          </span>
        )}
        <div className="pointer-events-none absolute top-4 left-4 flex gap-2">
          {percent > 0 && <Badge tone="coral">-{percent}%</Badge>}
          {product.newArrival && <Badge tone="teal">New</Badge>}
          {product.bestSeller && <Badge tone="navy">Best seller</Badge>}
        </div>
      </div>
      {product.images.length > 1 && (
        <div className="no-scrollbar mt-3 flex gap-3 overflow-x-auto lg:flex-wrap">
          {product.images.map((slug, index) => (
            <button
              key={slug}
              type="button"
              onClick={() => track.current?.scrollTo({ left: index * track.current.clientWidth })}
              aria-label={`Show image ${index + 1}`}
              title={`View image ${index + 1}`}
              aria-pressed={index === active}
              className={`size-20 shrink-0 overflow-hidden rounded-xl border-2 transition-colors ${index === active ? "border-navy" : "border-transparent hover:border-line"}`}
            >
              <img {...imageProps(slug, { width: 200, sizes: "80px", alt: "" })} className="h-full w-full bg-white object-contain" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
