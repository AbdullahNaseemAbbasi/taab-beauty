import { Link } from "react-router-dom";
import { useCatalog } from "../../catalog/CatalogProvider.jsx";
import { images } from "../../data/images.js";
import { imageProps } from "../../lib/images.js";
import { sortProducts } from "../../lib/catalog.js";
import { ArrowIcon } from "../ui/Icons.jsx";

/* One column per department, straight from the database. */
export default function MegaMenu({ open, onClose }) {
  const { departments, products } = useCatalog();
  if (!open) return null;
  const columns = Math.min(Math.max(departments.length, 1), 5);
  /* The promo shows the newest product; it stays hidden until there is one. */
  const newest = sortProducts(products.filter((product) => product.newArrival), "newest")[0];
  return (
    <div className="absolute top-full left-0 z-40 w-max max-w-[min(1100px,90vw)] pt-5" onMouseLeave={onClose}>
      <div className="grid gap-7 rounded-2xl border border-line bg-white p-7 shadow-float" style={{ gridTemplateColumns: `repeat(${columns}, minmax(150px, 1fr))${newest ? " 220px" : ""}` }}>
        {departments.map((department) => (
          <div key={department.id}>
            <Link to={department.path} onClick={onClose} className="font-display text-[16px] font-extrabold text-navy hover:text-coral">
              {department.name}
            </Link>
            <ul className="mt-3 space-y-2">
              {department.groups.map((group) => (
                <li key={group.path}>
                  <Link to={group.path} onClick={onClose} className="text-[14px] text-ink hover:text-navy">
                    {group.name}
                  </Link>
                </li>
              ))}
              <li>
                <Link to={department.path} onClick={onClose} className="text-[14px] font-semibold text-teal hover:underline">
                  All {department.name}
                </Link>
              </li>
            </ul>
          </div>
        ))}
        {newest && (
          <Link to="/new-arrivals" onClick={onClose} className="group relative min-h-[200px] overflow-hidden rounded-xl bg-tint" style={{ gridColumn: "-2 / -1", gridRow: "1 / span 3" }}>
            <img {...imageProps(newest.images[0] || images.promo.pink, { width: 480, sizes: "220px", alt: "New arrivals" })} className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-navy/80 to-transparent p-4 text-white">
              <span className="block text-[12px] font-bold uppercase tracking-wider text-cyan">Just in</span>
              <span className="mt-1 flex items-center gap-2 font-display text-[16px] font-extrabold">
                New arrivals <ArrowIcon className="size-4" />
              </span>
            </span>
          </Link>
        )}
      </div>
    </div>
  );
}
