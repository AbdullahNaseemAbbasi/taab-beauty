import { Link } from "react-router-dom";
import Logo from "../Logo.jsx";
import Newsletter from "./Newsletter.jsx";
import { socialIcons, PinIcon, MailIcon, PhoneIcon } from "../ui/Icons.jsx";
import { site, helpLinks, companyLinks, availablePaymentMethods, telHref } from "../../config/site.js";
import { useCatalog } from "../../catalog/CatalogProvider.jsx";
import { track } from "../../analytics/tracking.js";
import { EVENTS } from "../../analytics/events.js";
import { openConsentSettings } from "../../analytics/consent.js";
import { showConsentLink } from "./ConsentBanner.jsx";

const socialOrder = ["instagram", "tiktok", "facebook", "youtube"];
const WHATSAPP_CHANNEL_URL = "https://whatsapp.com/channel/0029VbA2B460LKZD2Uef2e2W";

function LinkColumn({ title, links }) {
  return (
    <div>
      <h3 className="text-[12px] font-bold uppercase tracking-[0.2em] text-cyan">{title}</h3>
      <ul className="mt-3 space-y-0.5">
        {links.map((link) => (
          <li key={link.to}>
            <Link to={link.to} className="inline-block py-2 text-[14px] text-white/85 transition-colors hover:text-coral lg:py-1">
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Footer() {
  /* Reading the catalogue here re-renders the footer when departments or store details change. */
  const { departments, products, settings } = useCatalog();
  const shopLinks = [
    { label: "All Products", to: "/shop" },
    ...departments.map((department) => ({ label: department.name, to: department.path })),
    { label: "New Arrivals", to: "/new-arrivals" },
    ...(products.some((product) => product.bestSeller) ? [{ label: "Best Sellers", to: "/best-sellers" }] : []),
  ];
  const socials = socialOrder.filter((key) => site.social[key]);
  const percent = settings.payments.advancePercent;
  const methods = availablePaymentMethods();

  return (
    <footer className="relative bg-navy-900 text-white print:hidden">
      <svg className="absolute inset-x-0 top-0 h-5 w-full text-white" viewBox="0 0 1440 20" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 0 H1440 V3 C1200 18 760 16 0 8 Z" fill="currentColor" />
      </svg>

      <div className="wrap pt-16 pb-[calc(2.5rem_+_var(--host-badge))]">
        <div className="grid gap-8 rounded-2xl bg-navy-800 p-6 sm:p-8 lg:grid-cols-[1.2fr_1fr] lg:items-center">
          <div>
            <p className="text-[12px] font-bold uppercase tracking-[0.2em] text-cyan">Newsletter</p>
            <h2 className="mt-2 font-display text-[24px] font-extrabold sm:text-[28px]">Hear about new arrivals first.</h2>
            <p className="mt-2 text-[15px] text-white/80">Launches, restocks and offers now and then. No spam, unsubscribe any time.</p>
          </div>
          <Newsletter source="footer" />
        </div>

        <div className="mt-14 grid grid-cols-2 gap-x-6 gap-y-10 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div className="col-span-2 md:col-span-1">
            <Logo variant="light" size="lg" />
            <p className="mt-4 max-w-sm text-[14px] leading-[1.7] text-white/80">{site.description}</p>
            <ul className="mt-5 space-y-2 text-[14px] text-white/80">
              {site.contact.address && <li className="flex items-start gap-2"><PinIcon className="mt-0.5 size-4 shrink-0 text-cyan" /> {site.contact.address}</li>}
              {site.contact.phone && <li className="flex items-center gap-2"><PhoneIcon className="size-4 text-cyan" /> <a href={telHref(site.contact.phone)} className="inline-block py-2 hover:text-coral lg:py-1">{site.contact.phone}</a></li>}
              {site.contact.email && <li className="flex items-center gap-2"><MailIcon className="size-4 text-cyan" /> <a href={`mailto:${site.contact.email}`} className="inline-block break-all py-2 hover:text-coral lg:py-1">{site.contact.email}</a></li>}
            </ul>
            {socials.length > 0 && (
              <ul className="mt-5 flex gap-3">
                {socials.map((key) => {
                  const Icon = socialIcons[key];
                  const label = `${site.name} on ${key.charAt(0).toUpperCase() + key.slice(1)}`;
                  return (
                    <li key={key}>
                      <a
                        href={site.social[key]}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={label}
                        title={label}
                        onClick={() => track(EVENTS.SOCIAL_CLICK, { network: key, placement: "footer" })}
                        className="grid size-10 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-coral"
                      >
                        <Icon className="size-5" />
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
            <a
              href={WHATSAPP_CHANNEL_URL}
              target="_blank"
              rel="noreferrer"
              onClick={() => track(EVENTS.SOCIAL_CLICK, { network: "whatsapp_channel", placement: "footer" })}
              className="mt-4 inline-block py-1 text-[14px] text-white/85 underline transition-colors hover:text-coral"
            >
              Follow our WhatsApp Channel
            </a>
          </div>
          <LinkColumn title="Shop" links={shopLinks} />
          <LinkColumn title="Help" links={helpLinks} />
          <LinkColumn title="Company" links={companyLinks} />
        </div>

        <div className="mt-12 flex flex-col gap-4 border-t border-white/10 pt-6 text-[12px] text-white/70 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} {site.legalName}. All rights reserved.</p>
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            {percent > 0 && <span>{percent >= 100 ? "Advance payment" : `${percent}% advance, ${100 - percent}% on delivery`}</span>}
            {methods.map((method) => (
              <span key={method.id}>{method.label}</span>
            ))}
            {showConsentLink && (
              <button type="button" onClick={openConsentSettings} className="-my-2 py-2 underline hover:text-coral">
                Cookie choices
              </button>
            )}
            <span>{site.shipping.couriers.join(" · ")}</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
