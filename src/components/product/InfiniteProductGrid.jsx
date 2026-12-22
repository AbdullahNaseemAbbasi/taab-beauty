import { useEffect, useRef } from "react";
import { ProductGrid } from "./ProductGrid.jsx";
import useBatches from "../../hooks/useBatches.js";

/* Starts the next batch well before the visitor reaches the end of the list. */
const LOAD_AHEAD = "900px 0px";

/* A product grid that keeps adding products while the visitor scrolls, until all of them are shown. */
export default function InfiniteProductGrid({ products, listKey, ...gridProps }) {
  const { visible, hasMore, showMore } = useBatches(products, listKey);
  const sentinel = useRef(null);

  /* Watches again after every batch, so a batch that doesn't fill the screen is followed by another. */
  useEffect(() => {
    if (!hasMore || !sentinel.current) return undefined;
    const observer = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && showMore(), { rootMargin: LOAD_AHEAD });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [hasMore, visible.length, listKey, showMore]);

  return (
    <>
      <ProductGrid products={visible} {...gridProps} />
      {hasMore ? (
        <div ref={sentinel} className="flex justify-center py-10" role="status" aria-label="Loading more products">
          <span className="size-7 animate-spin rounded-full border-[3px] border-line border-t-coral" aria-hidden="true" />
        </div>
      ) : (
        products.length > 0 && <p className="pt-10 text-center text-[14px] text-ink">{products.length === 1 ? "That is the only product here." : `You have seen all ${products.length} products.`}</p>
      )}
    </>
  );
}
