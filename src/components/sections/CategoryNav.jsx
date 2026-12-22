import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { useCatalog } from "../../catalog/CatalogProvider.jsx";

const tab = "block whitespace-nowrap border-b-[3px] px-1 py-3 text-[14px] font-semibold transition-colors sm:text-[15px]";
const pill = "flex items-center whitespace-nowrap rounded-full border font-semibold transition-colors";

/* A row of tabs for all products and the main sections; it slides sideways on phones. */
export function SectionTabs({ activeId = null, allActive = false }) {
  const { departments } = useCatalog();
  const row = useRef(null);

  /* Bring the current section into view inside the row, without moving the page. */
  useEffect(() => {
    const node = row.current;
    const current = node?.querySelector('[aria-current="page"]');
    if (current) node.scrollLeft = current.offsetLeft - (node.clientWidth - current.offsetWidth) / 2;
  }, [activeId, allActive]);

  const tabs = [{ id: "all", name: "Shop All", path: "/shop", active: allActive }, ...departments.map((department) => ({ ...department, active: department.id === activeId }))];
  return (
    <nav aria-label="Shop sections" className="border-b border-line bg-white">
      <ul ref={row} className="wrap no-scrollbar relative flex gap-5 overflow-x-auto sm:gap-8">
        {tabs.map((entry) => (
          <li key={entry.id} className="shrink-0">
            <Link to={entry.path} aria-current={entry.active ? "page" : undefined} className={`${tab} ${entry.active ? "border-coral text-navy" : "border-transparent text-ink hover:text-navy"}`}>
              {entry.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/* All / Men / Women … as buttons above the products. They wrap, so every choice is visible at once. */
export function GroupButtons({ department, group, type }) {
  if (!department?.groups.length) return null;
  const all = { name: department.allLabel, path: department.path };
  return (
    <nav aria-label={`${department.name} categories`}>
      <ul className="flex flex-wrap gap-2 sm:gap-2.5">
        {[all, ...department.groups].map((entry) => {
          const active = entry === all ? !group : entry.slug === group?.slug;
          return (
            <li key={entry.path}>
              <Link to={entry.path} aria-current={active && !type ? "page" : undefined} className={`${pill} h-11 px-4 text-[14px] ${active ? "border-navy bg-navy text-white" : "border-line bg-tint text-navy hover:border-navy"}`}>
                {entry.name}
              </Link>
            </li>
          );
        })}
      </ul>
      {group?.types?.length > 1 && (
        <ul className="mt-2.5 flex flex-wrap gap-2" aria-label={`Kinds of ${group.name}`}>
          {group.types.map((entry) => (
            <li key={entry.path}>
              <Link to={entry.path} aria-current={entry.slug === type?.slug ? "page" : undefined} className={`${pill} h-10 px-3.5 text-[13px] ${entry.slug === type?.slug ? "border-coral bg-coral-50 text-navy" : "border-line bg-white text-navy hover:border-navy"}`}>
                {entry.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}
