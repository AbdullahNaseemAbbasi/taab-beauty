import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import useSeo from "../hooks/useSeo.js";
import Button from "../components/ui/Button.jsx";
import { Field, Input, Select, Textarea, Radio } from "../components/ui/Form.jsx";
import { EmptyState } from "../components/ui/Feedback.jsx";
import { BagIcon, ShieldIcon, WhatsAppIcon, InfoIcon } from "../components/ui/Icons.jsx";
import { PageHeader } from "../components/sections/Sections.jsx";
import OrderSummary from "../components/commerce/OrderSummary.jsx";
import { whatsappLink } from "../components/layout/WhatsAppButton.jsx";
import { site, availablePaymentMethods } from "../config/site.js";
import { cities } from "../data/misc.js";
import { placeOrder, saveCheckout, cachedCreatorOffer } from "../api/orders.js";
import { isLive } from "../api/client.js";
import { hydrateOrder, couponApplies } from "../lib/cart.js";
import { estimateDelivery, formatDeliveryRange } from "../lib/shipping.js";
import { getAttribution, attributionForOrder } from "../analytics/attribution.js";
import DispatchCountdown from "../components/commerce/DispatchCountdown.jsx";
import { AccountDetails, paymentPlan } from "../components/commerce/PaymentPlan.jsx";
import { formatPrice } from "../lib/format.js";
import { useCatalog } from "../catalog/CatalogProvider.jsx";
import { useStore } from "../store/StoreProvider.jsx";
import { useAuth } from "../auth/AuthProvider.jsx";
import { ecommerce } from "../analytics/ecommerce.js";

const CUSTOMER_KEY = "naz:customer";
const phonePattern = /^(\+92|0)?3\d{9}$/;

function loadSavedCustomer() {
  try {
    return JSON.parse(localStorage.getItem(CUSTOMER_KEY) || "null") || {};
  } catch {
    return {};
  }
}

function checkoutSnapshot(form, cart) {
  return {
    sessionId: getAttribution().session?.id || null,
    phone: form.phone,
    name: form.name,
    email: form.email,
    city: form.city,
    subtotal: cart.totals.subtotal,
    lines: cart.lines.map((line) => ({ sku: line.product.sku, name: line.product.name, variant: line.variant?.name || null, quantity: line.quantity, price: line.unitPrice })),
    attribution: attributionForOrder(),
  };
}

export default function CheckoutPage() {
  const { cart, clearCart, applyCoupon, revalidateCoupon } = useStore();
  const { settings, productById, productBySlug, reload } = useCatalog();
  const navigate = useNavigate();
  useSeo({ title: "Checkout", path: "/checkout", noindex: true });

  /* Only methods that are switched on and have an account to pay into (set in Admin → Settings). */
  const enabledMethods = availablePaymentMethods();
  const plan = { ...paymentPlan(cart.totals.total, null), percent: settings.payments.advancePercent };
  const auth = useAuth();
  const [form, setForm] = useState(() => ({ name: "", phone: "", email: "", address: "", city: "Karachi", province: "Sindh", postalCode: "", instructions: "", notes: "", payment: "", ...loadSavedCustomer() }));
  /* A method remembered from an earlier visit may have been switched off since. */
  const payment = enabledMethods.some((method) => method.id === form.payment) ? form.payment : enabledMethods[0]?.id || "";
  const [errors, setErrors] = useState({});

  /* Signed-in customers get their saved details filled in (without overwriting what they already typed). */
  useEffect(() => {
    if (!auth.session) return;
    const profile = auth.profile || {};
    setForm((current) => ({
      ...current,
      name: current.name || profile.name || "",
      phone: current.phone || profile.phone || "",
      email: current.email || auth.user?.email || "",
      address: current.address || profile.address || "",
      city: current.address ? current.city : profile.city || current.city,
      province: current.address ? current.province : profile.province || current.province,
    }));
  }, [auth.session, auth.profile]);
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (cart.lines.length) ecommerce.beginCheckout(cart.lines, cart.coupon);
    const offer = cachedCreatorOffer();
    if (offer && !cart.coupon && cart.lines.length) applyCoupon(offer.code);
    else revalidateCoupon();
  }, []);

  /* add_payment_info is sent once per visit: on the first choice of method, or at submit if the default was kept. */
  const paymentInfoSent = useRef(false);
  const sendPaymentInfo = (method) => {
    if (paymentInfoSent.current) return;
    paymentInfoSent.current = true;
    ecommerce.addPaymentInfo(cart.lines, method);
  };
  const whatsappHelp = whatsappLink(`Hi ${site.name}, I need help with my checkout.`);
  const contactHint = site.contact.whatsapp ? "message us on WhatsApp" : "contact us";

  /* Save the checkout (phone + bag) once the number is valid, so abandoned carts can be followed up. */
  useEffect(() => {
    if (!cart.lines.length || !phonePattern.test(form.phone.replace(/[\s-]/g, ""))) return undefined;
    const timer = setTimeout(() => saveCheckout(checkoutSnapshot(form, cart)), 1200);
    return () => clearTimeout(timer);
  }, [form.phone, form.name, form.city, cart.totals.subtotal]);

  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  const delivery = estimateDelivery(form.city);

  function validate() {
    const next = {};
    if (form.name.trim().length < 3) next.name = "Please enter your full name.";
    if (!phonePattern.test(form.phone.replace(/[\s-]/g, ""))) next.phone = "Enter a valid Pakistani mobile number, e.g. 0300 1234567.";
    if (form.email && !/^\S+@\S+\.\S+$/.test(form.email)) next.email = "That email does not look right.";
    if (form.address.trim().length < 10) next.address = "Please enter your complete street address.";
    if (!form.city) next.city = "Select your city.";
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function submit(event) {
    event.preventDefault();
    setSubmitError("");
    if (!validate()) {
      document.querySelector("[aria-invalid='true']")?.focus();
      return;
    }
    if (!payment) {
      setSubmitError(`Online payment is being set up. Please ${contactHint} to place this order.`);
      return;
    }
    setSubmitting(true);
    sendPaymentInfo(payment);
    const customer = {
      name: form.name.trim(),
      phone: form.phone.replace(/[\s-]/g, ""),
      email: form.email.trim(),
      address: form.address.trim(),
      city: form.city,
      province: form.province,
      postalCode: form.postalCode.trim(),
      instructions: form.instructions.trim(),
    };
    try {
      localStorage.setItem(CUSTOMER_KEY, JSON.stringify({ ...customer, payment }));
    } catch {
      /* ignore */
    }
    try {
      /* A saved code that has not reached its minimum yet is left off the order instead of failing it. */
      const coupon = couponApplies(cart.coupon, cart.totals.subtotal) ? cart.coupon : null;
      const placed = await placeOrder({ customer, lines: cart.lines, coupon, payment, notes: form.notes, totals: cart.totals });
      const order = hydrateOrder(placed, { productById, productBySlug });
      ecommerce.purchase(order);
      saveCheckout({ ...checkoutSnapshot(form, cart), converted: true, orderId: order.id });
      if (auth.session && !auth.profile?.address) {
        auth.updateProfile({ name: customer.name, phone: customer.phone, address: customer.address, city: customer.city, province: customer.province }).catch(() => {});
      }
      clearCart();
      if (isLive) reload(); // refresh stock counts in the background
      navigate(`/order/${order.id}`, { state: { justPlaced: true, order } });
    } catch (error) {
      setSubmitError(error.message || "We could not place your order. Please try again.");
      setSubmitting(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  if (cart.lines.length === 0) {
    return (
      <>
        <PageHeader title="Checkout" />
        <section className="wrap py-10">
          <EmptyState icon={BagIcon} title="Nothing to check out yet" text="Your bag is empty. Add a product and come back." action={{ label: "Shop now", to: "/shop" }} />
        </section>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Checkout" description={auth.session ? "Your saved details are filled in. Check them and place your order." : "Guest checkout, no account needed. We only ask for what the courier requires."}>
        {!auth.session && auth.available && (
          <p className="mb-3 text-[14px] text-ink">
            Have an account? <Link to="/account" className="font-semibold text-teal hover:underline">Sign in</Link> to fill this in automatically.
          </p>
        )}
      </PageHeader>
      <form onSubmit={submit} noValidate className="wrap grid grid-cols-1 gap-8 py-8 sm:py-10 lg:grid-cols-[1fr_400px] lg:items-start">
        <div className="space-y-6 sm:space-y-8">
          {submitError && (
            <p role="alert" className="flex items-start gap-3 rounded-2xl border border-coral/40 bg-coral-50 p-4 text-[14px] text-navy">
              <InfoIcon className="mt-0.5 size-5 shrink-0 text-coral" /> {submitError}
            </p>
          )}

          <fieldset className="rounded-2xl border border-line bg-white p-4 sm:p-6">
            <legend className="px-1 font-display text-[20px] font-extrabold text-navy">1. Contact</legend>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Full name" required error={errors.name}>
                <Input value={form.name} onChange={update("name")} autoComplete="name" aria-invalid={Boolean(errors.name)} />
              </Field>
              <Field label="Mobile number" required error={errors.phone} hint="We send order updates on WhatsApp.">
                <Input type="tel" value={form.phone} onChange={update("phone")} autoComplete="tel" inputMode="tel" placeholder="0300 1234567" aria-invalid={Boolean(errors.phone)} />
              </Field>
              <Field label="Email (optional)" error={errors.email} className="sm:col-span-2">
                <Input type="email" value={form.email} onChange={update("email")} autoComplete="email" inputMode="email" aria-invalid={Boolean(errors.email)} />
              </Field>
            </div>
          </fieldset>

          <fieldset className="rounded-2xl border border-line bg-white p-4 sm:p-6">
            <legend className="px-1 font-display text-[20px] font-extrabold text-navy">2. Delivery address</legend>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Street address" required error={errors.address} className="sm:col-span-2">
                <Input value={form.address} onChange={update("address")} autoComplete="street-address" placeholder="House, street, area" aria-invalid={Boolean(errors.address)} />
              </Field>
              <Field label="City" required error={errors.city}>
                <Select value={form.city} onChange={(event) => { update("city")(event); ecommerce.addShippingInfo(cart.lines, event.target.value); }} autoComplete="address-level2">
                  {cities.map((city) => (
                    <option key={city}>{city}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Province" required>
                <Select value={form.province} onChange={update("province")} autoComplete="address-level1">
                  {site.shipping.provinces.map((province) => (
                    <option key={province}>{province}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Postal code (optional)">
                <Input value={form.postalCode} onChange={update("postalCode")} autoComplete="postal-code" inputMode="numeric" />
              </Field>
              <Field label="Delivery instructions (optional)" hint="Gate number, landmark, best time to call.">
                <Input value={form.instructions} onChange={update("instructions")} />
              </Field>
            </div>
            <div className="mt-4 space-y-2 rounded-xl bg-tint px-4 py-3 text-[13px] text-navy">
              <p>
                {delivery.express ? `${form.city}: ${site.shipping.expressDays.toLowerCase()} delivery.` : `${form.city}: ${settings.shipping.estimatedDays}.`} Expected <strong>{formatDeliveryRange(delivery)}</strong>.
              </p>
              <DispatchCountdown />
            </div>
          </fieldset>

          <fieldset className="rounded-2xl border border-line bg-white p-4 sm:p-6">
            <legend className="px-1 font-display text-[20px] font-extrabold text-navy">3. Payment</legend>
            <div className="mt-4 rounded-xl bg-coral-50 p-4 text-[14px] text-navy">
              <p className="font-semibold">
                {plan.advance <= 0
                  ? "Nothing to pay now: you pay the full amount when your order arrives."
                  : plan.balance > 0
                    ? `Pay ${formatPrice(plan.advance)} (${plan.percent}%) now, and ${formatPrice(plan.balance)} when your order arrives.`
                    : `Pay ${formatPrice(plan.advance)} now to confirm your order.`}
              </p>
              {plan.advance > 0 && (
                <p className="mt-1 text-ink">
                  We do not offer cash on delivery for the full amount. Your order is confirmed and packed as soon as the advance is received; unpaid orders are cancelled after {site.payments.holdHours} hours.{" "}
                  <Link to="/payment-policy" className="font-semibold text-teal hover:underline">How payment works</Link>
                </p>
              )}
            </div>
            {enabledMethods.length > 0 ? (
              <>
                <p className="mt-5 text-[14px] font-semibold text-navy">Send the advance by</p>
                <div className="mt-2 grid gap-3">
                  {enabledMethods.map((method) => (
                    <Radio key={method.id} name="payment" value={method.id} label={method.label} description={method.description} checked={payment === method.id} onChange={() => { setForm({ ...form, payment: method.id }); sendPaymentInfo(method.id); }} />
                  ))}
                </div>
                <div className="mt-4 rounded-xl bg-tint p-4">
                  <AccountDetails methodId={payment} />
                  <p className="mt-3 text-[13px] text-ink">
                    {plan.advance > 0
                      ? `Place the order first, then send ${formatPrice(plan.advance)} and share the receipt ${site.contact.whatsapp ? "on WhatsApp" : "through the Contact page"} with your order number. The details are repeated on the next page.`
                      : "The account details are repeated on the next page in case you prefer to pay before delivery."}
                  </p>
                </div>
              </>
            ) : (
              <p role="alert" className="mt-4 rounded-xl border border-coral/40 bg-white p-4 text-[14px] text-navy">
                Online payment is being set up. Please {contactHint} to place this order.
              </p>
            )}
            <Field label="Order notes (optional)" className="mt-4">
              <Textarea rows={3} value={form.notes} onChange={update("notes")} placeholder="Gift message, product questions, anything we should know." />
            </Field>
          </fieldset>
        </div>

        <div className="lg:sticky lg:top-24">
          <OrderSummary lines={cart.lines} totals={cart.totals} coupon={cart.coupon} />
          <Button type="submit" variant="navy" arrow className="mt-4 w-full" disabled={submitting || !payment}>
            {submitting ? "Placing order…" : plan.advance > 0 ? `Place order · pay ${formatPrice(plan.advance)} advance` : "Place order"}
          </Button>
          <p className="mt-3 flex items-start gap-2 text-[12px] text-ink-light">
            <ShieldIcon className="mt-0.5 size-4 shrink-0 text-teal" />
            <span>
              Your details are used only to deliver this order. By placing it you agree to our <Link to="/terms" className="underline">terms</Link>.
            </span>
          </p>
          {whatsappHelp ? (
            <a href={whatsappHelp} target="_blank" rel="noreferrer" onClick={() => ecommerce.whatsapp("checkout_help")} className="mt-4 flex items-center justify-center gap-2 rounded-full border border-line py-3 text-[14px] font-semibold text-navy hover:border-navy">
              <WhatsAppIcon className="size-4 text-[#25D366]" /> Need help? Chat with us
            </a>
          ) : (
            <Link to="/contact" className="mt-4 flex items-center justify-center gap-2 rounded-full border border-line py-3 text-[14px] font-semibold text-navy hover:border-navy">
              Need help? Contact us
            </Link>
          )}
        </div>
      </form>
    </>
  );
}
