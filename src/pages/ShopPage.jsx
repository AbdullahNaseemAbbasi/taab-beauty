import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useParams, useSearchParams } from "react-router-dom";
import useSeo from "../hooks/useSeo.js";
import Overlay from "../components/ui/Modal.jsx";
import { Select } from "../components/ui/Form.jsx";
import { Breadcrumbs } from "../components/ui/Navigation.jsx";
import { EmptyState } from "../components/ui/Feedback.jsx";
import { BagIcon, CloseIcon, FilterIcon, SearchIcon } from "../components/ui/Icons.jsx";
import InfiniteProductGrid from "../components/product/InfiniteProductGrid.jsx";
import FilterSidebar from "../components/product/FilterSidebar.jsx";
import { GroupButtons, SectionTabs } from "../components/sections/CategoryNav.jsx";
import { DepartmentGrid, PageHero, PageHeader } from "../components/sections/Sections.jsx";
import NotFoundPage from "./NotFoundPage.jsx";
import { useCatalog } from "../catalog/CatalogProvider.jsx";
import { filterProducts, sortProducts, sortOptions } from "../lib/catalog.js";
import { findBySlug, shortSlug } from "../lib/shopNav.js";
import { formatPrice } from "../lib/format.js";
import { breadcrumbSchema } from "../lib/schema.js";
import { track } from "../analytics/tracking.js";
import { EVENTS } from "../analytics/events.js";

const listParam = (value) => (value ? value.split(",").filter(Boolean) : []);
const noFilters = { category: null, subcategories: [], brands: [], concerns: [], minPrice: null, maxPrice: null, inStock: false, onSale: false, minRating: 0 };

function filtersFromParams(params) {
  return {
    category: params.get("category") || null,
    subcategories: listParam(params.get("sub")),
    brands: listParam(params.get("brand")),
    concerns: listParam(params.get("concern")),
    minPrice: params.get("min") ? Number(params.get("min")) : null,
    maxPrice: params.get("max") ? Number(params.get("max")) : null,
    inStock: params.get("stock") === "1",
    onSale: params.get("sale") === "1",
    minRating: params.get("rating") ? Number(params.get("rating")) : 0,
  };
}

function paramsFromFilters(filters, sort, defaultSort) {
  const next = {};
  if (filters.category) next.category = filters.category;
  if (filters.subcategories?.length) next.sub = filters.subcategories.join(",");
  if (filters.brands?.length) next.brand = filters.brands.join(",");
  if (filters.concerns?.length) next.concern = filters.concerns.join(",");
  if (filters.minPrice != null) next.min = String(filters.minPrice);
  if (filters.maxPrice != null) next.max = String(filters.maxPrice);
  if (filters.inStock) next.stock = "1";
  if (filters.onSale) next.sale = "1";
  if (filters.minRating) next.rating = String(filters.minRating);
  if (sort && sort !== defaultSort) next.sort = sort;
  return next;
}

/* One removable chip per active filter: [label, the filters without it]. */
function activeFilters(filters, { categoryBySlug, concerns }) {
  const without = (key, value) => ({ ...filters, [key]: filters[key].filter((entry) => entry !== value) });
  const chips = [];
  if (filters.category) chips.push([categoryBySlug[filters.category]?.name || filters.category, { ...filters, category: null }]);
  filters.subcategories.forEach((value) => chips.push([value, without("subcategories", value)]));
  filters.brands.forEach((value) => chips.push([value, without("brands", value)]));
  filters.concerns.forEach((value) => chips.push([concerns.find((entry) => entry.id === value)?.name || value, without("concerns", value)]));
  if (filters.minPrice != null || filters.maxPrice != null) {
    const label = filters.minPrice == null ? `Up to ${formatPrice(filters.maxPrice)}` : filters.maxPrice == null ? `From ${formatPrice(filters.minPrice)}` : `${formatPrice(filters.minPrice)} to ${formatPrice(filters.maxPrice)}`;
    chips.push([label, { ...filters, minPrice: null, maxPrice: null }]);
  }
  if (filters.inStock) chips.push(["In stock", { ...filters, inStock: false }]);
  if (filters.onSale) chips.push(["On sale", { ...filters, onSale: false }]);
  if (filters.minRating) chips.push([`Rated ${filters.minRating} and up`, { ...filters, minRating: 0 }]);
  return chips;
}

/*
 * What an address shows. Older and short addresses (/department/clothes, /fabrics/men) open the same
 * view as /shop/fabrics or /shop/men without a redirect, so a shared link counts as one page view;
 * `path` is the preferred address, given to search engines as the canonical URL.
 */
function resolveView({ mode, short, collection, params, catalog }) {
  const { departments, departmentById, categoryBySlug, collections, products, groupOf, departmentOf } = catalog;
  if (mode === "all") return { all: true, list: products, name: "All Products", description: "Everything we carry, in one place.", seo: "Everything we carry, across every department, in one place.", path: "/shop", crumbs: [] };
  if (mode === "collection") {
    const found = collections[collection];
    const list = products.filter(found ? found.filter : () => false);
    /* With nothing added lately, New In still opens on the latest products instead of an empty page. */
    if (!list.length && collection === "new-arrivals") list.push(...sortProducts(products, "newest").slice(0, 24));
    return found ? { list, defaultSort: collection === "new-arrivals" ? "newest" : undefined, name: found.name, description: found.description, seo: found.description, path: `/${found.slug}`, crumbs: [{ label: found.name, to: `/${found.slug}` }] } : null;
  }

  const department = mode === "department" ? departmentById[params.department] : null;
  const found = department ? { department } : findBySlug(departments, mode === "short" ? shortSlug(short, params.child) : params.category || params.department);
  if (!found) return null;
  const { group, type } = found;
  const { image: departmentImage, ...parent } = found.department;
  const own = products.filter((product) => departmentOf(product) === parent.id);
  const inGroup = group ? own.filter((product) => groupOf(product) === group) : own;
  /* A category's own photo is used when it is one of ours; the seeded stock photos are not. */
  const groupImage = group && categoryBySlug[group.categories[0]]?.image;
  const shown = type || group || found.department;
  return {
    ...found,
    list: type ? inGroup.filter((product) => type.subcategories.includes(product.subcategory)) : inGroup,
    name: shown.title || shown.name,
    description: group ? shown.description : parent.tagline || parent.description,
    seo: group ? `${shown.description} Order online from Naz & CO, delivered across Pakistan.`.trim() : parent.description || parent.tagline,
    image: /^https?:/.test(groupImage || "") ? groupImage : departmentImage,
    path: shown.path,
    crumbs: [parent, group, type].filter(Boolean).map((entry) => ({ label: entry.name, to: entry.path })),
    tracked: shown.slug,
  };
}

export default function ShopPage({ mode = "all", short, collection }) {
  const params = useParams();
  const { pathname } = useLocation();
  const [search, setSearch] = useSearchParams();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const listTop = useRef(null);
  const catalog = useCatalog();
  const { products } = catalog;

  const view = useMemo(() => resolveView({ mode, short, collection, params, catalog }), [mode, short, collection, params.child, params.department, params.category, catalog]);
  const defaultSort = view?.defaultSort || "featured";
  const sort = search.get("sort") || defaultSort;
  const filters = filtersFromParams(search);
  const filterKey = JSON.stringify(filters);
  const base = view?.list || [];

  /* Nothing in this category at all (as opposed to filters hiding everything). */
  const nothingHere = base.length === 0;
  const filtered = useMemo(() => sortProducts(filterProducts(base, filters), sort), [base, filterKey, sort]);
  const crumbs = [{ label: "Shop", to: "/shop" }, ...(view?.crumbs || [])];

  /* This page's tags are applied after NotFoundPage's, so an unknown address must be noindex here as well. */
  useSeo(view ? { title: `${view.name} in Pakistan`, description: view.seo, path: view.path, image: /^https?:/.test(view.image || "") ? view.image : undefined, noindex: nothingHere, jsonLd: [breadcrumbSchema(crumbs)] } : { title: "Page Not Found", noindex: true });

  /* The only place a category visit is recorded: once per category opened, however the visitor got here. */
  useEffect(() => {
    if (view?.tracked) track(EVENTS.SELECT_CATEGORY, { category: view.tracked, placement: "category_page" });
  }, [view?.tracked]);

  /* Typing a price fires on every key, so the analytics event waits until the filters settle. */
  const filterTimer = useRef(null);
  useEffect(() => () => clearTimeout(filterTimer.current), []);

  if (!view) return <NotFoundPage />;

  /* Replaces the history entry, so Back leaves the category instead of undoing filters one by one. */
  const apply = (nextFilters, nextSort) => {
    setSearch(paramsFromFilters(nextFilters, nextSort, defaultSort), { replace: true });
    /* The list starts again from its first batch: bring its start back into view if it was scrolled past. */
    const top = listTop.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) window.scrollBy({ top: top - 90, behavior: "instant" });
  };
  const updateFilters = (next) => {
    clearTimeout(filterTimer.current);
    filterTimer.current = setTimeout(() => track(EVENTS.APPLY_FILTER, { ...next, placement: view.path }), 800);
    apply({ ...noFilters, ...next }, sort);
  };
  const clearFilters = () => updateFilters(noFilters);

  const chips = activeFilters(filters, catalog);
  const sidebar = <FilterSidebar key={view.path} baseProducts={base} filters={filters} onChange={updateFilters} showTypes={Boolean((view.group && !view.group.types) || filters.subcategories.length)} />;
  const clearButton = "shrink-0 text-[14px] font-semibold text-teal hover:underline";

  return (
    <>
      {!view.all && <SectionTabs activeId={view.department?.id} />}

      {view.department ? (
        <PageHero eyebrow={`Shop ${view.department.name}`} title={view.name} description={view.description} image={view.image} compact>
          <Breadcrumbs items={crumbs} className="mt-3 lg:mt-5" />
        </PageHero>
      ) : (
        <PageHeader title={view.name} description={view.description}>
          {view.crumbs.length > 0 && <Breadcrumbs items={crumbs} className="mb-3" />}
        </PageHeader>
      )}

      {(view.all || view.department?.groups.length > 0) && <div className="wrap pt-4 lg:pt-6">{view.all ? <DepartmentGrid /> : <GroupButtons department={view.department} group={view.group} type={view.type} />}</div>}

      <section className="wrap pt-3 pb-10 lg:pt-5 lg:pb-14">
        {nothingHere ? (
          <EmptyState
            icon={BagIcon}
            title="Products coming soon"
            text={products.length ? "Nothing here yet. Have a look at the rest of the store." : "We are adding our products to the store now. Message us if you are looking for something."}
            action={products.length ? { label: "Shop all products", to: "/shop" } : { label: "Contact us", to: "/contact" }}
          />
        ) : (
          <>
            {/* Stays under the header while scrolling, so filters are always one tap away. */}
            <div className="sticky top-[76px] z-30 -mx-5 flex items-center justify-between gap-3 bg-white/95 px-5 py-2.5 backdrop-blur sm:mx-0 sm:px-0 lg:static lg:py-0">
              <p className="text-[14px] text-ink" aria-live="polite">
                <strong className="text-navy">{filtered.length}</strong> product{filtered.length === 1 ? "" : "s"}
              </p>
              <div className="flex items-center gap-2 sm:gap-3">
                <button type="button" onClick={() => setDrawerOpen(true)} className="inline-flex h-11 items-center gap-2 rounded-full border border-line bg-white px-4 text-[14px] font-semibold text-navy lg:hidden">
                  <FilterIcon className="size-4" /> Filters
                  {chips.length > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-coral px-1.5 text-[11px] font-bold leading-5 text-white">{chips.length}</span>}
                </button>
                <label className="flex items-center gap-2 text-[14px] text-ink">
                  <span className="hidden sm:inline">Sort by</span>
                  <Select value={sort} onChange={(event) => apply(filters, event.target.value)} aria-label="Sort products" className="h-11 w-38 py-0 max-[359px]:pr-7 max-[359px]:pl-3 max-[359px]:text-[13px] sm:w-48">
                    {sortOptions.filter((option) => !option.when || option.id === sort || base.some(option.when)).map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </label>
              </div>
            </div>

            {chips.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-2 lg:mt-4">
                {chips.map(([label, next]) => (
                  <button key={label} type="button" onClick={() => updateFilters(next)} aria-label={`Remove filter: ${label}`} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-mint/50 px-3 text-[13px] font-semibold text-navy hover:bg-mint">
                    {label} <CloseIcon className="size-3.5" />
                  </button>
                ))}
                <button type="button" onClick={clearFilters} className={`${clearButton} px-1 py-2`}>
                  Clear Filters
                </button>
              </div>
            )}

            <div ref={listTop} className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-8 lg:mt-6 lg:grid-cols-[250px_minmax(0,1fr)]">
              <aside aria-label="Filters" className="hidden lg:block">
                <div className="sticky top-[100px] max-h-[calc(100vh-116px)] overflow-y-auto overscroll-contain pr-2">
                  <div className="flex items-center justify-between">
                    <p className="font-display text-[18px] font-extrabold text-navy">Filters</p>
                    {chips.length > 0 && (
                      <button type="button" onClick={clearFilters} className={clearButton}>
                        Clear Filters
                      </button>
                    )}
                  </div>
                  {sidebar}
                </div>
              </aside>
              <div className="min-w-0">
                {filtered.length ? (
                  <InfiniteProductGrid products={filtered} listKey={`${pathname}|${filterKey}|${sort}`} listName={view.path} columns="lg:grid-cols-3" eagerCount={2} />
                ) : (
                  <EmptyState icon={SearchIcon} title="No products match these filters" text="Try removing a filter or two, or browse the full range." action={{ label: "Clear Filters", to: pathname }} />
                )}
              </div>
            </div>
          </>
        )}
      </section>

      <Overlay open={drawerOpen} onClose={() => setDrawerOpen(false)} side="left" title="Filters">
        <div className="flex-1 overflow-y-auto px-5 pb-6">{sidebar}</div>
        <div className="flex items-center gap-4 border-t border-line p-4">
          {chips.length > 0 && (
            <button type="button" onClick={clearFilters} className={clearButton}>
              Clear Filters
            </button>
          )}
          <button type="button" onClick={() => setDrawerOpen(false)} className="h-12 flex-1 rounded-full bg-navy text-[15px] font-semibold text-white">
            Show {filtered.length} product{filtered.length === 1 ? "" : "s"}
          </button>
        </div>
      </Overlay>
    </>
  );
}
