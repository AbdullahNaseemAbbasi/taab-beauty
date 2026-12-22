import { useEffect, useState } from "react";
import { dispatchWindow } from "../../lib/shipping.js";
import { ClockIcon } from "../ui/Icons.jsx";
import { useCatalog } from "../../catalog/CatalogProvider.jsx";

/* "Order within 2h 15m and it can ship today" (with an advance: "Send your advance within …"); refreshes every minute. */
export default function DispatchCountdown({ className = "" }) {
  const cash = useCatalog().settings.payments.advancePercent <= 0;
  const [slot, setSlot] = useState(() => dispatchWindow());

  useEffect(() => {
    const timer = setInterval(() => setSlot(dispatchWindow()), 60_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <p className={`flex items-center gap-2 text-[13px] text-navy ${className}`}>
      <ClockIcon className="size-4 shrink-0 text-teal" />
      {slot.sameDay ? (
        <span>
          {cash ? "Order" : "Send your advance"} within <strong>{slot.hours > 0 ? `${slot.hours}h ` : ""}{slot.minutes}m</strong> and it {cash ? "can ship" : "ships"} today.
        </span>
      ) : (
        <span>{cash ? `Order now and it can ship ${slot.nextLabel}.` : `Send your advance today and it ships ${slot.nextLabel} morning.`}</span>
      )}
    </p>
  );
}
