import { WhatsAppIcon } from "../ui/Icons.jsx";
import { site } from "../../config/site.js";
import { ecommerce } from "../../analytics/ecommerce.js";

/* Empty when no WhatsApp number is set in Admin → Settings; callers hide their WhatsApp buttons then. */
export function whatsappLink(message) {
  if (!site.contact.whatsapp) return "";
  return `https://wa.me/${site.contact.whatsapp}?text=${encodeURIComponent(message)}`;
}

/* Floating "Chat with us" button on large screens, tracked as an analytics event. Phones have it in the header, where it covers nothing. */
export default function WhatsAppButton() {
  const href = whatsappLink(`Hi ${site.name}, I have a question about an order.`);
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={() => ecommerce.whatsapp("floating_button")}
      aria-label="Chat with us on WhatsApp"
      className="fixed bottom-5 left-5 z-40 hidden items-center gap-2 rounded-full bg-[#25D366] py-3 pr-5 pl-4 text-[14px] font-semibold text-white shadow-float transition-transform hover:scale-105 lg:flex print:hidden"
    >
      <WhatsAppIcon className="size-5" />
      <span>Chat with us</span>
    </a>
  );
}
