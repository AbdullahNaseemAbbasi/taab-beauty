import { useMemo } from "react";
import { Link } from "react-router-dom";
import useSeo from "../hooks/useSeo.js";
import Button from "../components/ui/Button.jsx";
import { WhatsAppIcon } from "../components/ui/Icons.jsx";
import { whatsappLink } from "../components/layout/WhatsAppButton.jsx";
import { ProductGrid, ProductCarousel } from "../components/product/ProductGrid.jsx";
import DealGrid, { availableDeals } from "../components/product/DealGrid.jsx";
import { Section, HeroCarousel, TrustSignals, CategoryCollage, DepartmentGrid, BrandStrip, Testimonials, InstagramFeed } from "../components/sections/Sections.jsx";
import { images } from "../data/images.js";
import { site } from "../config/site.js";
import { sortProducts, interleaveBy } from "../lib/catalog.js";
import { organizationSchema, websiteSchema } from "../lib/schema.js";
import { useStore } from "../store/StoreProvider.jsx";
import { useCatalog } from "../catalog/CatalogProvider.jsx";

/* "Clothing, Beauty and Appliances" from the department names. */
function listNames(names) {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export default function HomePage() {
  useSeo({ path: "/", jsonLd: [organizationSchema(), websiteSchema()] });
  const { recent } = useStore();
  const { products, bundles, brands, departments, departmentOf, settings } = useCatalog();
  const deals = availableDeals(bundles).slice(0, 8);
  const percent = settings.payments.advancePercent;
  const names = departments.map((department) => department.name);
  const order = departments.map((department) => department.id);
  /* Departments with products, so the section backgrounds keep alternating when one is empty. */
  const stocked = departments.filter((department) => products.some((product) => departmentOf(product) === department.id));
  const hasBestSellers = products.some((product) => product.bestSeller);
  const hasNewArrivals = products.some((product) => product.newArrival);
  const showBrands = brands.some((brand) => products.some((product) => product.brand === brand.name));
  const whatsapp = whatsappLink(`Hi ${site.name}, I am looking for something. Can you help?`);

  /* The first slide introduces the store; then every department gets its own slide. */
  const slides = useMemo(
    () => [
      {
        id: "store",
        label: site.name,
        eyebrow: percent <= 0 ? "Cash on Delivery" : names.join(" · "),
        title: "Good things,",
        accent: "delivered home.",
        text: `${listNames(names)}, chosen with care and checked before they ship. ${percent >= 100 ? "Pay in advance to confirm your order." : percent <= 0 ? "Pay when your order arrives." : `Pay ${percent}% in advance and the rest when your order arrives.`}`,
        image: images.hero.home,
        imageAlt: images.hero.homeAlt,
        primary: hasBestSellers ? { label: "Shop best sellers", to: "/best-sellers" } : products.length ? { label: "Shop all products", to: "/shop" } : { label: "Contact us", to: "/contact" },
        secondary: hasBestSellers ? { label: "Browse everything", to: "/shop" } : undefined,
      },
      ...departments.map((department) => ({
        id: department.id,
        label: department.name,
        eyebrow: `Shop ${department.name}`,
        title: department.tagline || department.name,
        text: department.description,
        image: department.image,
        imageAlt: department.name,
        primary: { label: `${stocked.includes(department) ? "Shop" : "Explore"} ${department.name}`, to: department.path },
        secondary: hasNewArrivals ? { label: "New arrivals", to: "/new-arrivals" } : undefined,
      })),
    ],
    [departments, percent, products]
  );

  /* Short lists take turns between departments so the page shows a bit of everything. */
  const pick = (list, sort, limit) => interleaveBy(sortProducts(list, sort), departmentOf, order).slice(0, limit);
  const bestSellers = pick(products.filter((product) => product.bestSeller), "rating", 12);
  const newArrivals = pick(products.filter((product) => product.newArrival), "newest", 8);
  const offers = pick(products.filter((product) => product.compareAtPrice > product.price), "sale", 8);
  const featured = pick(products.filter((product) => product.featured), "featured", 8);

  return (
    <>
      {/* The four departments come first, so shoppers reach any of them without opening the menu. */}
      {products.length > 0 && (
        <section className="bg-white pt-3 pb-5 sm:py-6">
          <div className="wrap">
            <DepartmentGrid />
          </div>
        </section>
      )}

      {deals.length > 0 && (
        <Section eyebrow="Bundle deals" title="Makeup deals." action={{ label: "View all deals", to: "/deals" }} align="left" bg="tint">
          <DealGrid deals={deals} listName="home_deals" />
        </Section>
      )}

      <HeroCarousel slides={slides} />

      <section className="bg-white py-6 sm:py-8">
        <div className="wrap">
          <TrustSignals />
        </div>
      </section>

      {products.length === 0 && (
        <Section eyebrow="Coming soon" title="Our products are on their way." subtitle="We are adding them to the store now. Message us if you are looking for something, or subscribe below to hear when they arrive." bg="tint">
          <div className="flex flex-wrap justify-center gap-3">
            {whatsapp && (
              <Button href={whatsapp} target="_blank" rel="noreferrer" variant="whatsapp">
                <WhatsAppIcon className="size-5" /> Chat on WhatsApp
              </Button>
            )}
            <Button to="/contact" variant={whatsapp ? "ghost" : "navy"}>
              Contact us
            </Button>
          </div>
        </Section>
      )}

      {newArrivals.length > 0 && (
        <Section eyebrow="New arrivals" title="Just added." action={{ label: "View all new arrivals", to: "/new-arrivals" }} align="left" bg="tint">
          <ProductGrid products={newArrivals} listName="home_new_arrivals" />
        </Section>
      )}

      {featured.length > 0 && (
        <Section eyebrow="Featured products" title="Picked for you." action={{ label: "View all products", to: "/shop" }} align="left" bg="white">
          <ProductGrid products={featured} listName="home_featured" />
        </Section>
      )}

      {offers.length > 0 && (
        <Section eyebrow="Special offers" title="Reduced prices." action={{ label: "View all offers", to: "/shop?sale=1&sort=sale" }} align="left" bg="tint">
          <ProductGrid products={offers} listName="home_offers" />
        </Section>
      )}

      {products.length > 0 && (
        <Section eyebrow="Shop by category" title="Everything we carry, at a glance." subtitle="Tap a category to see all of it." bg="white">
          <CategoryCollage />
        </Section>
      )}

      {bestSellers.length > 0 && (
        <Section eyebrow="Best sellers" title="Our most popular picks." action={{ label: "View all best sellers", to: "/best-sellers" }} align="left" bg="white">
          <ProductCarousel products={bestSellers} listName="home_best_sellers" />
        </Section>
      )}

      {recent.length > 0 && (
        <Section eyebrow="Still thinking about this?" title="Recently viewed." bg="tint" align="left">
          <ProductCarousel products={recent.slice(0, 8)} listName="home_recently_viewed" />
        </Section>
      )}

      {showBrands && (
        <Section eyebrow="Shop by brand" title="Find your favourite brand." bg="tint">
          <BrandStrip />
        </Section>
      )}

      <Testimonials bg="white" />

      {site.social.instagram && (
        <Section eyebrow="Instagram" title="Follow along on Instagram." bg="tint">
          <InstagramFeed />
        </Section>
      )}

      {products.length > 0 && (
        <section className="border-t border-line bg-tint py-12">
          <div className="wrap flex flex-col items-center justify-between gap-6 text-center lg:flex-row lg:text-left">
            <div>
              <h2 className="font-display text-[26px] font-extrabold text-navy sm:text-[30px]">Not sure what to pick?</h2>
              <p className="mt-2 text-[16px] text-ink">{site.contact.whatsapp ? "Message us on WhatsApp" : "Send us a message"} and a real person will help you choose. Free, no pressure.</p>
            </div>
            <Link to="/contact" className="inline-flex h-[52px] shrink-0 items-center gap-2 rounded-full bg-navy px-7 text-[15px] font-semibold text-white hover:bg-navy-800">
              Get a free recommendation
            </Link>
          </div>
        </section>
      )}
    </>
  );
}
