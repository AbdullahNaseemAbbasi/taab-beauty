import { Link } from "react-router-dom";
import { ChevronRightIcon, MinusIcon, PlusIcon } from "./Icons.jsx";

export function Breadcrumbs({ items, className = "" }) {
  return (
    <nav aria-label="Breadcrumb" className={`text-[13px] text-ink-light ${className}`}>
      {/* Phones: one line that scrolls sideways (a long product name is cut with …); wider screens wrap. */}
      <ol className="no-scrollbar flex items-center gap-1.5 overflow-x-auto whitespace-nowrap sm:flex-wrap sm:overflow-visible sm:whitespace-normal">
        <li className="shrink-0">
          <Link to="/" className="inline-block py-2 hover:text-navy sm:py-1">
            Home
          </Link>
        </li>
        {items.map((item, index) => (
          <li key={item.to || item.label} className="flex shrink-0 items-center gap-1.5">
            <ChevronRightIcon className="size-3.5 shrink-0" />
            {index === items.length - 1 || !item.to ? (
              <span className="max-w-[70vw] truncate font-medium text-navy sm:max-w-none sm:whitespace-normal" aria-current="page">
                {item.label}
              </span>
            ) : (
              <Link to={item.to} className="inline-block py-2 hover:text-navy sm:py-1">
                {item.label}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function QuantityStepper({ value, onChange, min = 1, max = 99, size = "md", className = "" }) {
  const dims = size === "sm" ? "h-9" : "h-12";
  const btn = size === "sm" ? "w-9" : "w-12";
  return (
    <div className={`inline-flex items-center rounded-full border border-line ${dims} ${className}`} role="group" aria-label="Quantity">
      <button type="button" aria-label="Decrease quantity" title="Decrease quantity" disabled={value <= min} onClick={() => onChange(value - 1)} className={`grid h-full ${btn} place-items-center text-navy disabled:opacity-30`}>
        <MinusIcon className="size-4" />
      </button>
      <span className="min-w-8 text-center text-[15px] font-semibold text-navy" aria-live="polite">
        {value}
      </span>
      <button type="button" aria-label="Increase quantity" title="Increase quantity" disabled={value >= max} onClick={() => onChange(value + 1)} className={`grid h-full ${btn} place-items-center text-navy disabled:opacity-30`}>
        <PlusIcon className="size-4" />
      </button>
    </div>
  );
}

export function Accordion({ items, defaultOpen = 0, className = "" }) {
  return (
    <div className={`divide-y divide-line rounded-2xl border border-line bg-white ${className}`}>
      {items.map((item, index) => (
        <details key={item.title} open={index === defaultOpen} className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-[16px] font-semibold text-navy [&::-webkit-details-marker]:hidden">
            {item.title}
            <PlusIcon className="size-4 shrink-0 transition-transform group-open:rotate-45" />
          </summary>
          <div className="px-5 pb-5 text-[15px] leading-[1.7] text-ink">{item.content}</div>
        </details>
      ))}
    </div>
  );
}
