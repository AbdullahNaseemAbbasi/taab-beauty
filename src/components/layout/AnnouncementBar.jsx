import { Link } from "react-router-dom";
import { site } from "../../config/site.js";
import { formatPrice } from "../../lib/format.js";
import { useCatalog } from "../../catalog/CatalogProvider.jsx";
import { track } from "../../analytics/tracking.js";
import { EVENTS } from "../../analytics/events.js";

/* The line is set in Admin → Settings; when it is empty it is built from the delivery and advance settings. */
export function announcementText(settings) {
  if (settings.contact.announcement) return settings.contact.announcement;
  const threshold = formatPrice(settings.shipping.freeShippingThreshold).replace(" ", "\u00a0"); // keeps "Rs. 7,000" on one line
  const percent = settings.payments.advancePercent;
  if (percent <= 0) return `Cash on Delivery · Free delivery over ${threshold}`;
  const payment = percent >= 100 ? "Pay in advance to confirm your order." : `Pay ${percent}% in advance, the rest on delivery.`;
  return `Free delivery on orders over ${threshold}. ${payment}`;
}

export default function AnnouncementBar() {
  const { settings, products, status } = useCatalog();
  return (
    <div className="bg-navy text-white print:hidden">
      <div className="wrap flex min-h-10 items-center justify-center gap-3 py-2 text-center text-[13px] leading-snug">
        {/* Empty until the store's own settings are here, so a default line is never shown first. */}
        <span>{status === "loading" ? "" : announcementText(settings)}</span>
        {products.some((product) => product.newArrival) && (
          <Link
            to={site.announcement.link.to}
            onClick={() => track(EVENTS.PROMO_CLICK, { promotion_name: "announcement_bar" })}
            className="hidden shrink-0 font-semibold text-cyan underline-offset-2 hover:underline sm:inline"
          >
            {site.announcement.link.label}
          </Link>
        )}
      </div>
    </div>
  );
}
