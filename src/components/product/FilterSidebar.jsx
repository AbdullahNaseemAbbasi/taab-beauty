import { useState } from "react";
import { Checkbox, Input } from "../ui/Form.jsx";
import { ChevronDownIcon, SearchIcon } from "../ui/Icons.jsx";
import { useCatalog } from "../../catalog/CatalogProvider.jsx";
import { facetCounts } from "../../lib/catalog.js";
import { site } from "../../config/site.js";

/* Lists longer than this start closed and get a search box. */
const LONG_LIST = 8;

function Group({ title, count = 0, defaultOpen = true, children }) {
  const [open] = useState(defaultOpen);
  return (
    <details open={open} className="group border-b border-line py-4">
      <summary className="flex cursor-pointer list-none items-center justify-between text-[14px] font-bold uppercase tracking-wide text-navy [&::-webkit-details-marker]:hidden">
        <span>
          {title}
          {count > 0 && <span className="ml-2 rounded-full bg-coral px-2 py-0.5 text-[11px] text-white">{count}</span>}
        </span>
        <ChevronDownIcon className="size-4 text-ink-light transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-3 space-y-2.5">{children}</div>
    </details>
  );
}

function BrandList({ brands, counts, selected, onToggle }) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const long = brands.length > LONG_LIST;
  const shown = term ? brands.filter((brand) => brand.name.toLowerCase().includes(term)) : brands;
  return (
    <Group title="Brand" count={selected.length} defaultOpen={!long || selected.length > 0}>
      {long && (
        <label className="relative block">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-light" />
          {/* 16px text: iPhones zoom the page into a smaller field. */}
          <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${brands.length} brands`} aria-label="Search brands" className="h-11 py-0 pl-10 text-[16px]" />
        </label>
      )}
      <div className={`space-y-2.5 ${long ? "max-h-64 overflow-y-auto overscroll-contain py-1" : ""}`}>
        {shown.map((brand) => (
          <Checkbox key={brand.id} label={`${brand.name} (${counts[brand.name] || 0})`} checked={selected.includes(brand.name)} onChange={() => onToggle(brand.name)} />
        ))}
        {!shown.length && <p className="text-[13px] text-ink">No brand matches “{query.trim()}”.</p>}
      </div>
    </Group>
  );
}

/* The optional filters. Categories are not here: they are the buttons above the products. */
export default function FilterSidebar({ baseProducts, filters, onChange, showTypes = false }) {
  const catalog = useCatalog();
  const brandCounts = facetCounts(baseProducts, "brand");
  const concernCounts = facetCounts(baseProducts, "concerns");
  const typeCounts = facetCounts(baseProducts, "subcategory");
  const types = [...new Set([...Object.keys(typeCounts), ...filters.subcategories])];
  /* Only offer brands and concerns that exist in this list (plus any already ticked). */
  const brands = catalog.brands.filter((brand) => brandCounts[brand.name] || filters.brands.includes(brand.name));
  const concerns = catalog.concerns.filter((concern) => concernCounts[concern.id] || filters.concerns.includes(concern.id));

  const toggle = (key, value) => {
    const list = filters[key] || [];
    onChange({ ...filters, [key]: list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value] });
  };

  return (
    <div>
      {showTypes && types.length > 1 && (
        <Group title="Type" count={filters.subcategories.length}>
          {types.map((type) => (
            <Checkbox key={type} label={`${type} (${typeCounts[type] || 0})`} checked={filters.subcategories.includes(type)} onChange={() => toggle("subcategories", type)} />
          ))}
        </Group>
      )}

      <Group title={`Price (${site.currency.symbol})`}>
        <div className="flex items-center gap-2">
          <Input type="number" min="0" inputMode="numeric" placeholder="Min" aria-label="Minimum price" className="text-[16px]" value={filters.minPrice ?? ""} onChange={(event) => onChange({ ...filters, minPrice: event.target.value ? Number(event.target.value) : null })} />
          <span className="text-ink-light">to</span>
          <Input type="number" min="0" inputMode="numeric" placeholder="Max" aria-label="Maximum price" className="text-[16px]" value={filters.maxPrice ?? ""} onChange={(event) => onChange({ ...filters, maxPrice: event.target.value ? Number(event.target.value) : null })} />
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          {[
            ["Under 2,000", null, 2000],
            ["2,000 to 5,000", 2000, 5000],
            ["5,000 to 10,000", 5000, 10000],
            ["Over 10,000", 10000, null],
          ].map(([label, min, max]) => {
            const active = filters.minPrice === min && filters.maxPrice === max;
            return (
              <button key={label} type="button" aria-pressed={active} onClick={() => onChange({ ...filters, minPrice: active ? null : min, maxPrice: active ? null : max })} className={`rounded-full border px-3 py-1.5 text-[12px] ${active ? "border-navy bg-navy text-white" : "border-line text-navy hover:border-navy"}`}>
                {label}
              </button>
            );
          })}
        </div>
      </Group>

      {brands.length > 0 && <BrandList brands={brands} counts={brandCounts} selected={filters.brands} onToggle={(name) => toggle("brands", name)} />}

      {concerns.length > 0 && (
        <Group title="Concern" count={filters.concerns.length} defaultOpen={concerns.length <= LONG_LIST || filters.concerns.length > 0}>
          {concerns.map((concern) => (
            <Checkbox key={concern.id} label={`${concern.name} (${concernCounts[concern.id] || 0})`} checked={filters.concerns.includes(concern.id)} onChange={() => toggle("concerns", concern.id)} />
          ))}
        </Group>
      )}

      <Group title="More">
        <Checkbox label="In stock only" checked={filters.inStock || false} onChange={() => onChange({ ...filters, inStock: !filters.inStock })} />
        {baseProducts.some((product) => product.compareAtPrice > product.price) && <Checkbox label="On sale" checked={filters.onSale || false} onChange={() => onChange({ ...filters, onSale: !filters.onSale })} />}
        {baseProducts.some((product) => product.rating >= 4.5) && <Checkbox label="Rated 4.5 and up" checked={filters.minRating === 4.5} onChange={() => onChange({ ...filters, minRating: filters.minRating === 4.5 ? 0 : 4.5 })} />}
      </Group>
    </div>
  );
}
