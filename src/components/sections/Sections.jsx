import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import Button from "../ui/Button.jsx";
import RatingStars from "../ui/RatingStars.jsx";
import { SectionHeading } from "../ui/Typography.jsx";
import { trustIcons, InstagramIcon, ArrowIcon, ChevronLeftIcon, ChevronRightIcon, PauseIcon, PlayIcon } from "../ui/Icons.jsx";
import { imageProps } from "../../lib/images.js";
import { facetCounts, sortProducts } from "../../lib/catalog.js";
import { site } from "../../config/site.js";
import { useCatalog } from "../../catalog/CatalogProvider.jsx";
import { track } from "../../analytics/tracking.js";
import { EVENTS } from "../../analytics/events.js";

/* ---------- Page hero shared by inner pages; `compact` is for listing pages, where the products matter more ---------- */
export function PageHero({ eyebrow, title, description, image, imageAlt = "", primary, secondary, children, compact = false }) {
  return (
    <section className="relative overflow-hidden bg-tint">
      {image && (
        <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-[58%] max-w-[1000px] lg:block" aria-hidden="true">
          <img {...imageProps(image, { width: 1400, sizes: "58vw", alt: "", eager: true })} className="h-full w-full object-cover object-right [mask-image:linear-gradient(to_right,transparent,black_18%)]" />
        </div>
      )}
      <div className="wrap relative">
        <div className={`max-w-[560px] ${compact ? "py-5 lg:py-9" : "py-8 lg:py-12"}`}>
          {eyebrow && <p className={`text-[13px] font-extrabold uppercase tracking-[0.24em] text-navy sm:text-[14px] ${compact ? "hidden lg:block" : ""}`}>{eyebrow}</p>}
          {/* Never an empty heading: callers fall back to the page name when there is no tagline. */}
          {title && <h1 className={`font-display font-extrabold leading-[1.05] tracking-[-0.025em] text-navy ${compact ? "text-[28px] sm:text-[38px] lg:mt-3 lg:text-[44px]" : "mt-4 text-[38px] sm:text-[50px] lg:text-[58px]"}`}>{title}</h1>}
          {description && <p className={`max-w-[480px] text-ink ${compact ? "mt-2 text-[15px] leading-[1.55] lg:mt-4 lg:text-[17px]" : "mt-5 text-[17px] leading-[1.65]"}`}>{description}</p>}
          {(primary || secondary) && (
            <div className="mt-7 flex flex-wrap gap-3">
              {primary && (
                <Button to={primary.to} href={primary.href} arrow>
                  {primary.label}
                </Button>
              )}
              {secondary && (
                <Button to={secondary.to} variant="outline">
                  {secondary.label}
                </Button>
              )}
            </div>
          )}
          {children}
        </div>
        {/* Listing pages skip the phone photo, so the category buttons and products come first. */}
        {image && !compact && <img {...imageProps(image, { width: 900, sizes: "100vw", alt: imageAlt })} className="mb-10 aspect-[4/3] w-full rounded-2xl object-cover lg:hidden" />}
      </div>
    </section>
  );
}

export function PageHeader({ title, description, children }) {
  return (
    <div className="border-b border-line bg-tint">
      <div className="wrap py-5 sm:py-8">
        {children}
        <h1 className="font-display text-[28px] font-extrabold tracking-[-0.02em] text-navy sm:text-[38px]">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-[16px] text-ink">{description}</p>}
      </div>
    </div>
  );
}

/* ---------- Home hero: slides move sideways by themselves, one per department ---------- */
function HeroDots({ slides, active, onSelect, stopped, onToggle }) {
  if (slides.length < 2) return null;
  return (
    <div className="mt-5 flex flex-wrap items-center gap-2">
      <div className="flex flex-wrap items-center" role="group" aria-label="Choose a slide">
        {slides.map((slide, position) => (
          <button
            key={slide.id}
            type="button"
            aria-current={position === active ? "true" : undefined}
            aria-label={`Show slide ${position + 1}: ${slide.label}`}
            title={slide.label}
            onClick={() => onSelect(position)}
            className="group/dot grid h-7 min-w-6 place-items-center px-1"
          >
            <span className={`block h-2.5 rounded-full transition-all duration-300 ${position === active ? "w-8 bg-coral" : "w-2.5 bg-navy/25 group-hover/dot:bg-navy/50"}`} />
          </button>
        ))}
      </div>
      {/* Lets anyone stop the moving slides (WCAG 2.2.2). */}
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={stopped}
        aria-label={stopped ? "Play slides" : "Pause slides"}
        title={stopped ? "Play slides" : "Pause slides"}
        className="ml-1 grid size-7 place-items-center rounded-full border border-line bg-white text-navy hover:border-navy"
      >
        {stopped ? <PlayIcon className="size-3.5" /> : <PauseIcon className="size-3.5" />}
      </button>
    </div>
  );
}

export function HeroCarousel({ slides, interval = 4000 }) {
  const count = slides.length;
  /* `position` runs 0..count: the last place is a copy of the first slide, so the loop keeps moving in one direction. */
  const [position, setPosition] = useState(0);
  const [animated, setAnimated] = useState(true);
  const [paused, setPaused] = useState(false);
  /* Set by the pause button; unlike `paused` (hover, focus, touch) it stays until the visitor presses play. */
  const [stopped, setStopped] = useState(false);
  const touchStart = useRef(null);
  const positionRef = useRef(0);
  positionRef.current = position;
  const active = count ? position % count : 0;

  /* Moves without animation, then runs `then` once the browser has painted that position. */
  const jump = (target, then) => {
    setAnimated(false);
    setPosition(target);
    requestAnimationFrame(() => requestAnimationFrame(then));
  };

  const next = useCallback(() => {
    const slideTo = (target) => {
      setAnimated(true);
      setPosition(target);
    };
    /* Still on the copy (its transition end was missed, e.g. in a background tab): snap to the real first slide before moving on. */
    if (positionRef.current >= count) jump(0, () => slideTo(1));
    else slideTo(positionRef.current + 1);
  }, [count]);

  const previous = useCallback(() => {
    if (position > 0) {
      setAnimated(true);
      setPosition(position - 1);
      return;
    }
    /* From the first slide: jump (without animation) onto its copy at the end, then slide back one. */
    jump(count, () => {
      setAnimated(true);
      setPosition(count - 1);
    });
  }, [position, count]);

  const select = useCallback((target) => {
    setAnimated(true);
    setPosition(target);
  }, []);

  /* When the copy of the first slide has slid in, swap to the real first slide without moving. */
  const settle = () => {
    if (position !== count) return;
    setAnimated(false);
    setPosition(0);
  };

  /* Moves on by itself every few seconds. It waits while a button or link in the hero is being pointed at, focused or touched. */
  useEffect(() => {
    if (paused || stopped || count < 2) return undefined;
    const timer = setInterval(next, interval);
    return () => clearInterval(timer);
  }, [paused, stopped, count, interval, next]);

  /* If the departments change while the page is open, never point past the end. */
  useEffect(() => {
    if (position > count) setPosition(0);
  }, [count, position]);

  if (!count) return null;
  const track = count > 1 ? [...slides, { ...slides[0], id: `${slides[0].id}-copy`, copy: true }] : slides;

  return (
    <section
      className="relative overflow-hidden bg-tint"
      aria-roledescription="carousel"
      aria-label="Featured departments"
      onMouseOver={(event) => setPaused(Boolean(event.target.closest("a, button")))}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      onTouchStart={(event) => {
        touchStart.current = event.touches[0].clientX;
        setPaused(true);
      }}
      onTouchEnd={(event) => {
        setPaused(false);
        if (touchStart.current == null) return;
        const moved = event.changedTouches[0].clientX - touchStart.current;
        touchStart.current = null;
        if (moved < -50) next();
        if (moved > 50) previous();
      }}
    >
      <div
        className={`flex ${animated ? "transition-transform duration-700 ease-out" : ""}`}
        style={{ transform: `translateX(-${position * 100}%)` }}
        onTransitionEnd={(event) => event.target === event.currentTarget && settle()}
      >
        {track.map((slide, index) => {
          const current = index === position;
          const Heading = index === 0 ? "h1" : "h2";
          /* Only the first slide loads up front; each later photo starts loading one slide ahead of its turn. */
          const eager = index === 0 || index <= position + 1;
          return (
            <div key={slide.id} role="group" aria-roledescription="slide" aria-label={`${(index % count) + 1} of ${count}`} aria-hidden={!current} inert={!current} className="relative w-full shrink-0">
              {/* Large screens: the photo fills the right side of the slide. */}
              <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-[58%] max-w-[1000px] lg:block" aria-hidden="true">
                <img {...imageProps(slide.image, { width: 1600, sizes: "58vw", alt: "", eager })} fetchPriority={index === 0 ? "high" : "low"} className="h-full w-full object-cover object-center [mask-image:linear-gradient(to_right,transparent,black_16%)]" />
              </div>
              <div className="wrap relative">
                <div className="flex flex-col gap-5 py-5 sm:py-7 lg:min-h-[340px] lg:justify-center lg:py-8">
                  {/* Phones and tablets: the photo sits above the text, so every slide shows its picture first. */}
                  <img {...imageProps(slide.image, { width: 900, sizes: "100vw", alt: slide.imageAlt || "", eager })} fetchPriority={index === 0 ? "high" : "low"} className="aspect-[2/1] w-full rounded-2xl object-cover sm:aspect-[5/2] lg:hidden" />
                  <div className="max-w-[560px]">
                    <p className="text-[12px] font-extrabold uppercase tracking-[0.22em] text-navy sm:text-[14px]">{slide.eyebrow}</p>
                    <Heading className="mt-2 font-display text-[28px] font-extrabold leading-[1.1] tracking-[-0.03em] text-navy sm:text-[38px] xl:text-[46px]">
                      {slide.title}
                      {slide.accent && (
                        <>
                          {" "}
                          <span className="text-coral sm:block">{slide.accent}</span>
                        </>
                      )}
                    </Heading>
                    <p className="mt-3 max-w-[480px] text-[15px] leading-[1.6] text-ink sm:text-[16px]">{slide.text}</p>
                    <div className="mt-5 flex flex-wrap gap-3">
                      <Button to={slide.primary.to} arrow onClick={() => track(EVENTS.PROMO_CLICK, { promotion_name: `hero_${slide.id}` })}>
                        {slide.primary.label}
                      </Button>
                      {slide.secondary && (
                        <Button to={slide.secondary.to} variant="outline">
                          {slide.secondary.label}
                        </Button>
                      )}
                    </div>
                    <HeroDots slides={slides} active={active} onSelect={select} stopped={stopped} onToggle={() => setStopped((value) => !value)} />
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {count > 1 && (
        <div className="wrap pointer-events-none absolute inset-x-0 bottom-6 hidden justify-end lg:flex">
          <div className="pointer-events-auto flex gap-2">
            <button type="button" aria-label="Previous slide" title="Previous" onClick={previous} className="grid size-10 place-items-center rounded-full border border-line bg-white text-navy shadow-card hover:border-navy">
              <ChevronLeftIcon className="size-5" />
            </button>
            <button type="button" aria-label="Next slide" title="Next" onClick={next} className="grid size-10 place-items-center rounded-full border border-line bg-white text-navy shadow-card hover:border-navy">
              <ChevronRightIcon className="size-5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/* ---------- Trust signals (the payment one follows the advance setting) ---------- */
export function TrustSignals({ compact = false }) {
  const { settings } = useCatalog();
  const percent = settings.payments.advancePercent;
  const items = [
    { icon: "shield", title: "Quality Checked", text: "Every order is checked before dispatch." },
    { icon: "truck", title: "Nationwide Delivery", text: `${settings.shipping.estimatedDays} anywhere in Pakistan.` },
    percent >= 100
      ? { icon: "cash", title: "Advance Payment", text: "Pay by transfer to confirm your order." }
      : percent <= 0
        ? { icon: "cash", title: "Cash on Delivery", text: "Pay when your order arrives." }
        : { icon: "cash", title: `${percent}% Advance`, text: `Pay ${100 - percent}% when your order arrives.` },
    { icon: "refresh", title: "7-Day Returns", text: "Unused items in original packaging." },
  ];
  return (
    <ul className={`grid gap-3 sm:gap-4 ${compact ? "grid-cols-2" : "grid-cols-2 lg:grid-cols-4"}`}>
      {items.map((item) => {
        const Icon = trustIcons[item.icon];
        return (
          <li key={item.icon} className="flex items-center gap-2 rounded-2xl border border-line bg-white p-3 sm:gap-3 sm:p-4">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-mint text-navy sm:size-11">
              <Icon className="size-5" />
            </span>
            <span>
              <span className="block text-[13px] font-bold leading-tight text-navy sm:text-[14px]">{item.title}</span>
              {!compact && <span className="hidden text-[12px] text-ink sm:block">{item.text}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- Every category at a glance, in the order of the main departments: two product photos per tile ---------- */
export function CategoryCollage() {
  const { departments, products, categoryBySlug, departmentOf, groupOf } = useCatalog();
  const tiles = departments
    .flatMap((department) => {
      const own = products.filter((product) => departmentOf(product) === department.id);
      /* A department without groups (Electronics) is one tile of its own. */
      if (!department.groups.length) return [{ ...department, department, products: own }];
      return department.groups.map((group) => ({ ...group, department, products: own.filter((product) => groupOf(product) === group) }));
    })
    .map((tile) => {
      const photos = [...new Set(sortProducts(tile.products, "featured").map((product) => product.images[0]).filter(Boolean))].slice(0, 2);
      const spare = tile.categories ? categoryBySlug[tile.categories[0]]?.image : tile.image;
      if (photos.length < 2 && spare && !photos.includes(spare)) photos.push(spare);
      return { ...tile, count: tile.products.length, photos };
    })
    .filter((tile) => tile.count > 0 && tile.photos.length > 0);

  return (
    <ul className="grid grid-cols-2 gap-3 md:grid-cols-5 md:gap-4">
      {tiles.map(({ path, name, department, count, photos }) => (
        <li key={path}>
          <Link to={path} className="group block h-full overflow-hidden rounded-2xl border border-line bg-white transition-shadow hover:shadow-float">
            <span className={`grid aspect-[2/1] gap-0.5 bg-line ${photos.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
              {photos.map((photo) => (
                <span key={photo} className="overflow-hidden bg-white">
                  <img {...imageProps(photo, { width: 480, sizes: "(min-width: 1024px) 12vw, 25vw", alt: "" })} className="h-full w-full object-contain transition-transform duration-500 group-hover:scale-105" />
                </span>
              ))}
            </span>
            <span className="block px-3 py-2.5 sm:px-4 sm:py-3">
              <span className="block font-display text-[15px] font-extrabold text-navy group-hover:text-coral sm:text-[16px]">{name}</span>
              <span className="block text-[12px] text-ink">
                {name === department.name ? "" : `${department.name} · `}
                {count} product{count === 1 ? "" : "s"}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/* ---------- The main departments as large picture cards: two by two on phones, one row on large screens ---------- */
export function DepartmentGrid() {
  const { departments } = useCatalog();
  if (!departments.length) return null;
  return (
    <nav aria-label="Shop by department">
      <ul className={`grid grid-cols-2 gap-3 sm:gap-5 ${departments.length >= 4 ? "lg:grid-cols-4" : ""}`}>
        {departments.map((department) => (
          <li key={department.id}>
            <Link to={department.path} className="group block h-full overflow-hidden rounded-2xl border border-line bg-white shadow-card transition-shadow hover:shadow-float">
              <span className="block aspect-[3/2] overflow-hidden bg-tint">
                {department.image && <img {...imageProps(department.image, { width: 900, sizes: "(min-width: 1024px) 25vw, 50vw", alt: "", eager: true })} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />}
              </span>
              <span className="flex min-h-12 items-center justify-between gap-1.5 px-3 py-2 sm:px-4 sm:py-3">
                <span className="font-display text-[15px] font-extrabold leading-tight text-navy group-hover:text-coral sm:text-[19px]">{department.name}</span>
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-coral text-white sm:size-8" aria-hidden="true">
                  <ArrowIcon className="size-3.5 sm:size-4" />
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/* ---------- Brands with the most products first; the rest open on request ---------- */
const BRANDS_SHOWN = 12;
export function BrandStrip() {
  const { brands, products } = useCatalog();
  const [all, setAll] = useState(false);
  const counts = facetCounts(products, "brand");
  const stocked = brands.filter((brand) => counts[brand.name]).sort((a, b) => counts[b.name] - counts[a.name] || a.name.localeCompare(b.name));
  return (
    <>
      <ul className="flex flex-wrap justify-center gap-2 sm:gap-3">
        {(all ? stocked : stocked.slice(0, BRANDS_SHOWN)).map((brand) => (
          <li key={brand.id}>
            <Link to={`/shop?brand=${encodeURIComponent(brand.name)}`} className="flex min-h-11 items-center gap-2 rounded-full border border-line bg-white px-4 text-[14px] font-semibold text-navy hover:border-navy">
              {brand.name} <span className="text-[12px] font-normal text-ink">{counts[brand.name]}</span>
            </Link>
          </li>
        ))}
      </ul>
      {stocked.length > BRANDS_SHOWN && (
        <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="mx-auto mt-4 block min-h-11 px-4 text-[14px] font-semibold text-teal hover:underline">
          {all ? "Show fewer brands" : `Show all ${stocked.length} brands`}
        </button>
      )}
    </>
  );
}

/* ---------- Testimonials: the best approved customer reviews, one per product; the section stays hidden until there are some ---------- */
export function Testimonials({ bg = "white" }) {
  const { reviews, products } = useCatalog();
  const productsById = new Map(products.map((product) => [product.id, product]));
  const picks = [];
  const used = new Set();
  for (const review of [...reviews].sort((a, b) => b.rating - a.rating || (b.helpful || 0) - (a.helpful || 0))) {
    const product = productsById.get(review.productId);
    if (!product || used.has(product.id) || review.rating < 4 || !review.body?.trim()) continue;
    used.add(product.id);
    picks.push({ review, product });
    if (picks.length === 4) break;
  }
  if (!picks.length) return null;

  return (
    <Section eyebrow="Customer reviews" title="What customers say." bg={bg}>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {picks.map(({ review, product }) => (
          <figure key={review.id} className="flex flex-col rounded-2xl border border-line bg-white p-5 shadow-card">
            <RatingStars rating={review.rating} size="size-4" />
            <blockquote className="mt-3 line-clamp-6 flex-1 text-[15px] leading-[1.65] text-[#33475F]">“{review.body.trim()}”</blockquote>
            <figcaption className="mt-4 flex items-center gap-3">
              <span className="grid size-12 shrink-0 place-items-center rounded-full bg-tint font-display text-[18px] font-extrabold text-navy" aria-hidden="true">
                {review.author.trim().charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0">
                <span className="block text-[14px] font-bold text-navy">{review.author}</span>
                <Link to={`/product/${product.slug}`} className="block truncate text-[12px] text-ink-light hover:text-navy">
                  {[review.city, product.name].filter(Boolean).join(" · ")}
                </Link>
              </span>
            </figcaption>
          </figure>
        ))}
      </div>
    </Section>
  );
}

/* "@nazandco" from an Instagram profile link; null when the link has no handle in it. */
function instagramHandle(url) {
  try {
    const handle = new URL(url).pathname.split("/").filter(Boolean)[0];
    return handle ? `@${handle}` : null;
  } catch {
    return null;
  }
}

/* ---------- Instagram (shown only once a profile link is set in Admin → Settings) ---------- */
export function InstagramFeed() {
  if (!site.social.instagram) return null;
  const handle = instagramHandle(site.social.instagram);
  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center gap-5 rounded-2xl border border-line bg-white px-6 py-10 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-coral-50 text-coral">
        <InstagramIcon className="size-7" />
      </span>
      <p className="max-w-md text-[16px] leading-[1.65] text-ink">New arrivals, restocks, styling ideas and offers, posted first on Instagram{handle ? ` at ${handle}` : ""}.</p>
      <Button href={site.social.instagram} target="_blank" rel="noreferrer" variant="outline" onClick={() => track(EVENTS.SOCIAL_CLICK, { network: "instagram", placement: "home_feed_cta" })}>
        <InstagramIcon className="size-5" /> Follow us on Instagram
      </Button>
    </div>
  );
}

export function Section({ eyebrow, title, subtitle, action, align, bg = "white", children, id, className = "" }) {
  const bgClass = { white: "bg-white", tint: "bg-tint", navy: "bg-navy text-white" }[bg];
  return (
    <section id={id} className={`${bgClass} py-9 lg:py-14 ${className}`}>
      <div className="wrap">
        {title && <SectionHeading eyebrow={eyebrow} title={title} subtitle={subtitle} action={action} align={align} light={bg === "navy"} />}
        <div className={title ? "mt-6 lg:mt-8" : ""}>{children}</div>
      </div>
    </section>
  );
}
