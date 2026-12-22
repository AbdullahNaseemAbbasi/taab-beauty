import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Button from "../ui/Button.jsx";
import { site } from "../../config/site.js";
import { getConsent, setConsent, onOpenConsentSettings } from "../../analytics/consent.js";

const hasAdTools = Object.values({ meta: site.analytics.metaPixelId, tiktok: site.analytics.tiktokPixelId, ga: site.analytics.gaId, gtm: site.analytics.gtmId }).some(Boolean);

/* Asks once whether advertising cookies are allowed. Both answers are one tap; the footer link opens it again. */
export default function ConsentBanner() {
  const [open, setOpen] = useState(() => hasAdTools && getConsent() === null);
  useEffect(() => onOpenConsentSettings(() => setOpen(true)), []);
  if (!open) return null;

  const choose = (choice) => {
    setOpen(false);
    setConsent(choice);
  };

  return (
    <section aria-label="Cookie choices" className="fixed inset-x-3 bottom-[calc(0.75rem_+_var(--host-badge))] z-50 mx-auto max-w-2xl rounded-2xl border border-line bg-white p-4 shadow-float sm:p-5 print:hidden">
      <div className="sm:flex sm:items-center sm:gap-5">
        <p className="text-[13px] leading-relaxed text-ink sm:flex-1 sm:text-[14px]">
          May we use Meta and TikTok cookies to see which ads work and show you relevant ones? The store works the same either way.{" "}
          <Link to="/privacy-policy" className="font-semibold text-teal hover:underline">
            Privacy policy
          </Link>
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:mt-0 sm:flex">
          <Button variant="ghost" size="sm" onClick={() => choose("denied")}>
            Decline
          </Button>
          <Button variant="navy" size="sm" onClick={() => choose("granted")}>
            Accept
          </Button>
        </div>
      </div>
    </section>
  );
}

export const showConsentLink = hasAdTools;
