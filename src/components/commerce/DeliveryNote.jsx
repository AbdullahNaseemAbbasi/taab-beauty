import { useCatalog } from "../../catalog/CatalogProvider.jsx";
import { deliveryChargeText } from "../../lib/storeText.js";
import { TruckIcon } from "../ui/Icons.jsx";

export default function DeliveryNote() {
  const { settings } = useCatalog();
  return (
    <p className="flex items-start gap-2 rounded-xl bg-tint p-3 text-[13px] text-navy">
      <TruckIcon className="mt-0.5 size-4 shrink-0 text-teal" /> {deliveryChargeText(settings)}
    </p>
  );
}
