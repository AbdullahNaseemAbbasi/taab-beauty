import useSeo from "../hooks/useSeo.js";
import Button from "../components/ui/Button.jsx";
import { Breadcrumbs } from "../components/ui/Navigation.jsx";
import { PageHeader } from "../components/sections/Sections.jsx";
import DealGrid, { availableDeals } from "../components/product/DealGrid.jsx";
import { useCatalog } from "../catalog/CatalogProvider.jsx";
import { formatPrice } from "../lib/format.js";

/* Every bundle deal on one page. */
export default function DealsPage() {
  const { bundles, settings } = useCatalog();
  const deals = availableDeals(bundles);
  const { shippingFee, freeShippingThreshold } = settings.shipping;
  useSeo({ title: "Makeup Deals", description: "Makeup and beauty bundle deals from NAZ & CO, delivered across Pakistan.", path: "/deals" });

  return (
    <>
      <PageHeader title="Makeup deals" description={`Sets that cost less than buying each item alone. Delivery ${formatPrice(shippingFee)}, free on orders of ${formatPrice(freeShippingThreshold)} or more.`}>
        <Breadcrumbs items={[{ label: "Deals", to: "/deals" }]} />
      </PageHeader>
      <div className="wrap py-6 sm:py-10">
        {deals.length > 0 ? (
          <DealGrid deals={deals} listName="deals_page" eagerCount={4} />
        ) : (
          <div className="py-10 text-center">
            <p className="text-[16px] text-ink">No deals are available right now.</p>
            <Button to="/shop" className="mt-5">Shop all products</Button>
          </div>
        )}
      </div>
    </>
  );
}
