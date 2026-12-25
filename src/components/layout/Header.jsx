import { useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import Logo from "../Logo.jsx";
import MegaMenu from "./MegaMenu.jsx";
import { IconButton } from "../ui/Button.jsx";
import { BagIcon, HeartIcon, MenuIcon, SearchIcon, UserIcon, WhatsAppIcon } from "../ui/Icons.jsx";
import { whatsappLink } from "./WhatsAppButton.jsx";
import { ecommerce } from "../../analytics/ecommerce.js";
import { site } from "../../config/site.js";
import { useStore } from "../../store/StoreProvider.jsx";
import { useCatalog } from "../../catalog/CatalogProvider.jsx";

/* Departments shown in the bar; any beyond this are reached through the Shop menu. */
const MAX_NAV_DEPARTMENTS = 6;

const linkClass = ({ isActive }) =>
  `relative whitespace-nowrap py-1 text-[15px] font-semibold text-navy transition-colors hover:text-coral ${
    isActive ? "after:absolute after:inset-x-0 after:-bottom-1.5 after:h-[2px] after:rounded-full after:bg-coral" : ""
  }`;

/* Pages about one product or an order in progress keep the screen for that; the search icon is still in the header. */
const NO_SEARCH_BAR = /^\/(product|cart|checkout|order|account|track-order)(\/|$)/;

/* A search field under the header on phones and tablets; it opens the same search as the icon. */
export function MobileSearchBar() {
  const { pathname } = useLocation();
  const { setUI } = useStore();
  if (NO_SEARCH_BAR.test(pathname)) return null;
  return (
    <div className="wrap bg-white pt-3 pb-1 lg:hidden print:hidden">
      <button type="button" onClick={() => setUI({ searchOpen: true })} className="flex h-11 w-full items-center gap-3 rounded-full border border-line bg-tint px-4 text-left text-[15px] text-ink">
        <SearchIcon className="size-5 shrink-0 text-navy" /> Search products and brands
      </button>
    </div>
  );
}

export default function Header() {
  const { cart, wishlist, setUI } = useStore();
  const { departments, bundles } = useCatalog();
  const [megaOpen, setMegaOpen] = useState(false);
  const whatsapp = whatsappLink(`Hi ${site.name}, I need some help.`);

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-white/95 backdrop-blur print:hidden">
      <div className="wrap flex h-[76px] items-center justify-between gap-2 lg:gap-4 lg:h-[84px]">
        <div className="flex items-center gap-2 lg:hidden">
          <IconButton label="Open menu" onClick={() => setUI({ menuOpen: true })}>
            <MenuIcon className="size-6" />
          </IconButton>
          {/* On phones WhatsApp sits here instead of floating over the Add to Cart buttons. */}
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noreferrer" onClick={() => ecommerce.whatsapp("header")} aria-label="Chat with us on WhatsApp" title="WhatsApp" className="-ml-1 grid size-11 place-items-center rounded-full text-[#1faa54] hover:bg-tint">
              <WhatsAppIcon className="size-6" />
            </a>
          )}
        </div>

        <Link to="/" aria-label={`${site.name} home`} title={`${site.name} home`} className="shrink-0">
          <Logo />
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-5 lg:flex xl:gap-7" onMouseLeave={() => setMegaOpen(false)}>
          <div className="relative" onMouseEnter={() => setMegaOpen(true)}>
            <NavLink to="/shop" end className={linkClass} aria-haspopup="true" aria-expanded={megaOpen} onFocus={() => setMegaOpen(true)}>
              Shop
            </NavLink>
            <MegaMenu open={megaOpen} onClose={() => setMegaOpen(false)} />
          </div>
          {departments.slice(0, MAX_NAV_DEPARTMENTS).map((department) => (
            <NavLink key={department.id} to={department.path} className={linkClass} onFocus={() => setMegaOpen(false)}>
              {department.name}
            </NavLink>
          ))}
          {bundles.length > 0 && (
            <NavLink to="/deals" className={linkClass} onFocus={() => setMegaOpen(false)}>
              Deals
            </NavLink>
          )}
          <NavLink to="/new-arrivals" className={linkClass} onFocus={() => setMegaOpen(false)}>
            New In
          </NavLink>
        </nav>

        <div className="flex items-center gap-1">
          <IconButton label="Search products" onClick={() => setUI({ searchOpen: true })}>
            <SearchIcon className="size-[22px]" />
          </IconButton>
          <Link to="/account" aria-label="My account" title="My account" className="hidden size-11 place-items-center rounded-full text-navy hover:bg-tint sm:grid">
            <UserIcon className="size-[22px]" />
          </Link>
          <Link to="/wishlist" aria-label={`Wishlist, ${wishlist.length} items`} title="Wishlist" className="relative hidden size-11 place-items-center rounded-full text-navy hover:bg-tint sm:grid">
            <HeartIcon className="size-[22px]" />
            {wishlist.length > 0 && <span className="absolute -top-0.5 -right-0.5 grid min-w-5 place-items-center rounded-full bg-coral px-1 text-[11px] font-bold text-white">{wishlist.length}</span>}
          </Link>
          <IconButton label="Your cart" badge={cart.totals.itemCount} onClick={() => setUI({ cartOpen: true })}>
            <BagIcon className="size-[22px]" />
          </IconButton>
        </div>
      </div>
    </header>
  );
}
