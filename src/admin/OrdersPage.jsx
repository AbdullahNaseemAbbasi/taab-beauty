import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import Overlay from "../components/ui/Modal.jsx";
import Button from "../components/ui/Button.jsx";
import { Field, Input, Select, Textarea } from "../components/ui/Form.jsx";
import { Badge } from "../components/ui/Typography.jsx";
import { SearchIcon, WhatsAppIcon, PhoneIcon, CheckIcon } from "../components/ui/Icons.jsx";
import OrderSummary from "../components/commerce/OrderSummary.jsx";
import OrderTimeline from "../components/commerce/OrderTimeline.jsx";
import { orderPaymentLabel, paymentStatusLabel } from "../components/commerce/PaymentPlan.jsx";
import { fetchOrders, fetchOrder, updateOrderStatus, setPaymentStatus, subscribeToAdminChanges, fetchWhatsAppLog, sendWhatsAppMessage } from "../api/admin.js";
import { hydrateOrder } from "../lib/cart.js";
import { formatDate, formatPrice } from "../lib/format.js";
import { site, paymentLabel } from "../config/site.js";
import { useCatalog } from "../catalog/CatalogProvider.jsx";
import { useStore } from "../store/StoreProvider.jsx";
import { Async, Chips, DataTable, PageTitle, StatusBadge, useAsync } from "./ui.jsx";
import { CLOSED_STATUSES, COURIERS, ORDER_STATUSES, firstName, mapOrder, nextStatus, statusLabel, waLink } from "./helpers.js";

const filters = [
  { id: "open", label: "Open" },
  { id: "awaiting", label: "To confirm" },
  { id: "all", label: "All" },
  { id: "shipped", label: "Shipped" },
  { id: "delivered", label: "Delivered" },
  { id: "closed", label: "Cancelled / returned" },
];
const PAGE_SIZE = 100;

const WA_EVENTS = [
  ["order_received", "Order received"],
  ["owner_new_order", "New order (to you)"],
  ["order_confirmed", "Order confirmed"],
  ["order_packed", "Order packed"],
  ["order_dispatched", "Order dispatched"],
  ["out_for_delivery", "Out for delivery"],
  ["order_delivered", "Order delivered"],
  ["order_cancelled", "Order cancelled"],
  ["delivery_failed", "Delivery attempt failed"],
  ["return_received", "Return request received"],
  ["payment_received", "Online payment received"],
];
const waEventLabel = (id) => (WA_EVENTS.find(([key]) => key === id) || [id, id])[1];
const waTone = (status) => ({ delivered: "success", read: "success", sent: "teal", queued: "gold", sending: "gold" }[status] || "danger");

/* Automatic WhatsApp messages for this order, with resend and the two manual-only messages. */
function WhatsAppLog({ orderId, status }) {
  const [rows, setRows] = useState(null);
  const [event, setEvent] = useState("delivery_failed");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const load = () => fetchWhatsAppLog(orderId).then(setRows).catch(() => setRows(false));
  useEffect(() => { load(); }, [orderId, status]); // eslint-disable-line react-hooks/exhaustive-deps
  if (rows === false || rows === null) return null; // not set up yet
  async function send(which) {
    setBusy(true);
    setNote("");
    try {
      await sendWhatsAppMessage(orderId, which);
      setNote(`${waEventLabel(which)} queued.`);
      setTimeout(load, 2500);
    } catch (err) {
      setNote(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="rounded-2xl border border-line p-4">
      <h3 className="text-[12px] font-bold uppercase tracking-[0.2em] text-teal">Automatic WhatsApp messages</h3>
      {rows.length === 0 ? <p className="mt-2 text-[14px] text-ink">None sent for this order.</p> : (
        <ul className="mt-3 space-y-2 text-[14px]">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-navy">{waEventLabel(row.event)}</span>
              <Badge tone={waTone(row.status)}>{row.status}</Badge>
              <span className="text-[12px] text-ink-light">{formatDate(row.updated_at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
              {row.last_error && <span className="w-full text-[12px] text-coral">{row.last_error}</span>}
              {row.event !== "owner_new_order" && ["failed", "skipped"].includes(row.status) && (
                <button type="button" disabled={busy} onClick={() => send(row.event)} className="text-[13px] font-semibold text-teal hover:underline">Resend</button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Select value={event} onChange={(e) => setEvent(e.target.value)} className="h-10 w-60 py-0 text-[14px]" aria-label="WhatsApp message">
          {WA_EVENTS.filter(([key]) => key !== "owner_new_order").map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </Select>
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => send(event)}>Send to customer</Button>
      </div>
      {note && <p className="mt-2 text-[13px] text-ink">{note}</p>}
    </section>
  );
}

const paymentTone = (status) => ({ pending: "gold", advance_paid: "teal", paid: "success" }[status] || "danger");

/* The payment column of the order list. */
const rowPayment = (row) => orderPaymentLabel({ payment: row.payment_method, paymentStatus: row.payment_status, advance: { amount: row.advance_amount || 0 } });
const paymentColour = (row) => (row.payment_status === "paid" ? "text-success" : row.payment_status === "pending" && row.advance_amount > 0 ? "text-coral" : "");

/* Message suggested for the customer for the order's current step. */
function customerMessage(order, status, tracking, courier) {
  const name = firstName(order.customer?.name);
  const track = `${site.url}/track-order?id=${order.id}&phone=${order.phone}`;
  const { amount: advance, balance } = order.advance;
  const owes = balance > 0 && order.paymentStatus !== "paid";
  /* Outside Karachi the delivery charge is agreed with the customer and is not in the order total. */
  const pending = order.totals.delivery === "pending";
  const due = `${formatPrice(balance)}${pending ? " plus the delivery charge" : ""}`;
  const account = site.payments.methods.find((method) => method.id === order.payment);
  switch (status) {
    case "created":
      if (!advance) return `Hi ${name}, thank you for your ${site.name} order ${order.id}. The total is ${formatPrice(order.totals.total)}${order.payment === "cod" ? ", payable in cash when it arrives" : ""}.${pending ? ` Delivery to ${order.customer?.city || "your city"} is charged separately and we will tell you the amount here before we send your order.` : ""} Please reply YES to confirm your order and delivery address: ${order.customer?.address || ""}, ${order.customer?.city || ""}.`;
      return `Hi ${name}, thank you for your ${site.name} order ${order.id}. To confirm it, please send the advance of ${formatPrice(advance)} by ${paymentLabel(order.payment)}${account?.accountNumber ? ` to ${[account.bank, account.accountTitle, account.accountNumber].filter(Boolean).join(", ")}` : ""} and share the receipt here.${balance > 0 ? ` The remaining ${formatPrice(balance)} is paid on delivery.` : ""}`;
    case "confirmed":
      if (!advance) return `Hi ${name}, your ${site.name} order ${order.id} is confirmed and we are packing it now. Track it here: ${track}`;
      return `Hi ${name}, we have received your advance${advance ? ` of ${formatPrice(advance)}` : ""}. Your ${site.name} order ${order.id} is confirmed and we are packing it now. Track it here: ${track}`;
    case "packed":
      return `Hi ${name}, your ${site.name} order ${order.id} is packed and will be handed to the courier today.`;
    case "shipped":
      return `Hi ${name}, your ${site.name} order ${order.id} has shipped${courier ? ` with ${courier}` : ""}${tracking ? `. Tracking number: ${tracking}` : ""}.${owes ? ` ${due} is payable to the courier on delivery.` : ""} Track it here: ${track}`;
    case "out_for_delivery":
      return `Hi ${name}, your ${site.name} order ${order.id} is out for delivery today.${owes ? ` Please keep ${due} ready for the courier.` : ""}`;
    case "delivered":
      return `Hi ${name}, your ${site.name} order ${order.id} was delivered. We hope you love it! A quick review on the product page would mean a lot.`;
    case "cancelled":
      return `Hi ${name}, your ${site.name} order ${order.id} has been cancelled. Anything you already paid will be returned as described in our payment policy. Message us here if this was a mistake.`;
    default:
      return `Hi ${name}, an update on your ${site.name} order ${order.id}: ${statusLabel(status)}. Track it here: ${track}`;
  }
}

function OrderDrawer({ row, onClose, onChanged }) {
  const catalog = useCatalog();
  const { toast } = useStore();
  const order = hydrateOrder(mapOrder(row), catalog);
  const [form, setForm] = useState({ status: nextStatus(order.status), courier: order.courier || "TCS", tracking: order.trackingCode || "", note: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sendWhatsApp, setSendWhatsApp] = useState(true);
  const needsCourier = ["shipped", "out_for_delivery"].includes(form.status);
  const source = order.attribution?.lastTouch;
  const { amount: advance, balance, percent } = order.advance;
  const closed = CLOSED_STATUSES.includes(order.status);
  const closing = !closed && CLOSED_STATUSES.includes(form.status);
  const reopening = closed && !CLOSED_STATUSES.includes(form.status);
  const paidInFull = order.paymentStatus === "paid";
  /* Orders without an advance are confirmed after checking them with the customer, not after a payment. */
  const owesAdvance = advance > 0 && order.paymentStatus === "pending";

  async function saveStatus(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    /* Opened now, while the tap still counts, so the browser does not block it; filled in once the update is saved. */
    const chat = sendWhatsApp ? window.open("", "_blank") : null;
    try {
      await updateOrderStatus(order.id, { status: form.status, note: form.note, courier: needsCourier ? form.courier : null, tracking: needsCourier ? form.tracking.trim() : null });
      const link = waLink(order.phone, customerMessage(order, form.status, needsCourier ? form.tracking.trim() : "", needsCourier ? form.courier : ""));
      if (chat) chat.location.href = link;
      else if (sendWhatsApp) window.location.href = link;
      toast(`Order ${order.id} marked as ${statusLabel(form.status).toLowerCase()}.`);
      onChanged(true);
      /* Closing an order puts its items back on sale; reopening takes them out again. */
      if (closing || reopening) catalog.reload();
    } catch (saveError) {
      chat?.close();
      setError(saveError.message);
    } finally {
      setBusy(false);
    }
  }

  function setPaymentManually(value) {
    if (value === order.paymentStatus) return;
    if (!window.confirm(`Change the payment of ${order.id} to “${paymentStatusLabel(value)}”? This is added to the timeline the customer sees.`)) return;
    recordPayment(value, {}, "Payment status updated.");
  }

  async function recordPayment(status, options, message) {
    setBusy(true);
    setError("");
    /* Confirming an order also opens the confirmation message on WhatsApp (same switch as the update form). */
    const chat = sendWhatsApp && options?.status === "confirmed" ? window.open("", "_blank") : null;
    try {
      await setPaymentStatus(order.id, status, options);
      if (chat) chat.location.href = waLink(order.phone, customerMessage(order, "confirmed", order.trackingCode, order.courier));
      toast(message);
      onChanged(false);
    } catch (saveError) {
      chat?.close();
      setError(saveError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Overlay open onClose={onClose} side="right" title={`Order ${order.id}`} panelClass="!max-w-2xl">
      <div className="flex-1 space-y-6 overflow-y-auto p-5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={order.status} />
          <Badge tone={owesAdvance || order.paymentStatus !== "pending" ? paymentTone(order.paymentStatus) : "mint"}>{orderPaymentLabel(order)}</Badge>
          <span className="text-[13px] text-ink">{formatDate(order.placedAt, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
        </div>

        <section className="rounded-2xl border border-line p-4">
          <h3 className="text-[12px] font-bold uppercase tracking-[0.2em] text-teal">Customer</h3>
          <p className="mt-2 text-[16px] font-semibold text-navy">{order.customer.name}</p>
          <p className="text-[14px] text-ink">{order.customer.address}</p>
          <p className="text-[14px] text-ink">{order.customer.city}{order.customer.province ? `, ${order.customer.province}` : ""} {order.customer.postalCode || ""}</p>
          {order.customer.instructions && <p className="mt-1 text-[13px] text-ink-light">Delivery note: {order.customer.instructions}</p>}
          {order.notes && <p className="mt-1 text-[13px] text-ink-light">Order note: {order.notes}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <a href={`tel:${order.phone}`} className="inline-flex h-10 items-center gap-2 rounded-full border border-line px-4 text-[14px] font-semibold text-navy hover:border-navy">
              <PhoneIcon className="size-4" /> {order.phone}
            </a>
            <a href={waLink(order.phone, customerMessage(order, order.status, order.trackingCode, order.courier))} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-full bg-[#25D366] px-4 text-[14px] font-semibold text-white">
              <WhatsAppIcon className="size-4" /> {owesAdvance && !closed ? "Ask for the advance on WhatsApp" : order.status === "created" ? "Confirm on WhatsApp" : "Message on WhatsApp"}
            </a>
          </div>
        </section>

        <section className={`rounded-2xl border p-4 ${owesAdvance && !closed ? "border-coral/50 bg-coral-50" : "border-line"}`}>
          <h3 className="text-[12px] font-bold uppercase tracking-[0.2em] text-teal">Payment</h3>
          <dl className="mt-3 grid grid-cols-[1fr_auto] gap-y-1.5 text-[14px] text-navy">
            <dt className="text-ink">Payment method</dt><dd className="font-semibold">{paymentLabel(order.payment)}</dd>
            {advance > 0 && (<><dt className="text-ink">Advance{percent ? ` (${percent}%)` : ""}</dt><dd className="font-semibold">{formatPrice(advance)}</dd></>)}
            <dt className="text-ink">To collect on delivery</dt><dd className="font-semibold">{paidInFull ? "Paid in full" : formatPrice(balance)}{order.totals.delivery === "pending" ? " + delivery" : ""}</dd>
            <dt className="text-ink">Order total</dt><dd className="font-bold">{formatPrice(order.totals.total)}</dd>
          </dl>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {!owesAdvance && order.status === "created" && (
              <Button variant="navy" size="sm" disabled={busy} onClick={() => recordPayment(null, { status: "confirmed" }, `Order ${order.id} is confirmed.`)}>
                <CheckIcon className="size-4" /> Confirm order
              </Button>
            )}
            {!advance && order.paymentStatus === "pending" && !closed && (
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => recordPayment("paid", { note: `${formatPrice(balance)} received.` }, "Order marked as paid in full.")}>
                <CheckIcon className="size-4" /> Payment received
              </Button>
            )}
            {owesAdvance && !closed && (
              <Button
                variant="navy"
                size="sm"
                disabled={busy}
                onClick={() => recordPayment("advance_paid", { status: order.status === "created" ? "confirmed" : null, note: `Advance of ${formatPrice(advance)} received by ${paymentLabel(order.payment)}.` }, `Advance recorded. Order ${order.id} is confirmed.`)}
              >
                <CheckIcon className="size-4" /> Advance received, confirm order
              </Button>
            )}
            {order.paymentStatus === "advance_paid" && !closed && balance > 0 && (
              <Button variant="navy" size="sm" disabled={busy} onClick={() => recordPayment("paid", { note: `Balance of ${formatPrice(balance)} received.` }, "Order marked as paid in full.")}>
                <CheckIcon className="size-4" /> Balance received
              </Button>
            )}
            <label className="flex items-center gap-2 text-[13px] text-ink">
              Set manually
              <Select value={order.paymentStatus} disabled={busy} onChange={(event) => setPaymentManually(event.target.value)} className="h-11 w-48 py-0 text-[14px]" aria-label="Payment status">
                {["pending", "advance_paid", "paid", "failed", "refunded"].map((value) => (
                  <option key={value} value={value}>{paymentStatusLabel(value)}</option>
                ))}
              </Select>
            </label>
          </div>
          {owesAdvance && !closed && <p className="mt-3 text-[13px] text-ink">Check your bank or wallet app before confirming. The order stays unconfirmed, and is not packed, until the advance arrives.</p>}
        </section>

        <form onSubmit={saveStatus} className="rounded-2xl border border-line bg-tint p-4">
          <h3 className="text-[12px] font-bold uppercase tracking-[0.2em] text-teal">Update order</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="New status">
              <Select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
                {ORDER_STATUSES.map((status) => (
                  <option key={status.id} value={status.id}>{status.label}</option>
                ))}
              </Select>
            </Field>
            {needsCourier && (
              <>
                <Field label="Courier">
                  <Select value={form.courier} onChange={(event) => setForm({ ...form, courier: event.target.value })}>
                    {COURIERS.map((courier) => (
                      <option key={courier}>{courier}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Tracking number" className="sm:col-span-2">
                  <Input value={form.tracking} onChange={(event) => setForm({ ...form, tracking: event.target.value })} placeholder="e.g. 7781992034" />
                </Field>
              </>
            )}
            <Field label="Note for the customer (optional)" className="sm:col-span-2">
              <Textarea rows={2} value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} placeholder="Shown on the tracking page" />
            </Field>
          </div>
          {form.status === "confirmed" && owesAdvance && <p className="mt-3 text-[13px] text-coral">The advance has not been recorded yet. Use “Advance received, confirm order” above so the payment is saved too.</p>}
          {needsCourier && owesAdvance && <p className="mt-3 text-[13px] text-coral">No advance has been recorded for this order. Ship it only if you have checked the payment.</p>}
          {needsCourier && !form.tracking.trim() && <p className="mt-3 text-[13px] text-ink">Add the tracking number so the customer can follow the parcel.</p>}
          {needsCourier && balance > 0 && !paidInFull && <p className="mt-3 text-[13px] text-ink">Book the parcel with the courier to collect {formatPrice(balance)} on delivery.</p>}
          {closing && <p className="mt-3 text-[13px] text-ink">The items go back into stock automatically. Refund anything the customer paid separately, then set the payment to Refunded.</p>}
          {reopening && <p className="mt-3 rounded-xl bg-coral-50 px-4 py-3 text-[13px] text-navy">This order is {statusLabel(order.status).toLowerCase()}. Saving puts it back in progress and takes its items out of stock again. It fails if there isn’t enough stock left.</p>}
          {error && <p role="alert" className="mt-3 rounded-xl bg-coral-50 px-4 py-3 text-[14px] text-navy">{error}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button type="submit" variant="navy" size="sm" disabled={busy}>
              {busy ? "Saving…" : "Save update"}
            </Button>
            <label className="flex items-center gap-2 text-[13px] font-semibold text-navy">
              <input type="checkbox" className="size-4 accent-navy" checked={sendWhatsApp} onChange={(event) => setSendWhatsApp(event.target.checked)} />
              Open WhatsApp with the message after saving
            </label>
            <a href={waLink(order.phone, customerMessage(order, form.status, form.tracking, form.courier))} target="_blank" rel="noreferrer" className="text-[13px] font-semibold text-teal hover:underline">
              Preview / send without saving
            </a>
          </div>
        </form>

        <WhatsAppLog orderId={order.id} status={order.status} />

        <OrderSummary lines={order.lines} totals={order.totals} coupon={order.coupon} advance={order.advance} editable={false} title="Items" />

        <section className="rounded-2xl border border-line p-4">
          <h3 className="text-[12px] font-bold uppercase tracking-[0.2em] text-teal">Where this order came from</h3>
          <dl className="mt-3 grid grid-cols-[120px_1fr] gap-y-1.5 text-[14px]">
            <dt className="text-ink">Source</dt><dd className="font-semibold capitalize text-navy">{source?.source || "direct"}</dd>
            {source?.utm_campaign && (<><dt className="text-ink">Campaign</dt><dd className="text-navy">{source.utm_campaign}</dd></>)}
            {source?.utm_content && (<><dt className="text-ink">Ad</dt><dd className="text-navy">{source.utm_content}</dd></>)}
            {(order.attribution?.creatorRef || order.creatorId) && (<><dt className="text-ink">Creator</dt><dd className="capitalize text-navy">{order.attribution?.creatorRef || order.creatorId}</dd></>)}
            {source?.landingPage && (<><dt className="text-ink">Landing page</dt><dd className="truncate text-navy">{source.landingPage}</dd></>)}
            <dt className="text-ink">Device</dt><dd className="capitalize text-navy">{order.attribution?.device || "unknown"}</dd>
          </dl>
        </section>

        <section className="rounded-2xl border border-line p-4">
          <h3 className="mb-4 text-[12px] font-bold uppercase tracking-[0.2em] text-teal">Timeline</h3>
          <OrderTimeline order={order} />
        </section>
      </div>
    </Overlay>
  );
}

export default function OrdersPage() {
  const [params, setParams] = useSearchParams();
  /* ?filter=awaiting (from the dashboard) opens a given list. */
  const linkedFilter = params.get("filter");
  const [status, setStatus] = useState(() => (filters.some((filter) => filter.id === linkedFilter) ? linkedFilter : "open"));
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [pages, setPages] = useState(1);
  const [selected, setSelected] = useState(null);
  const { toast } = useStore();
  const orders = useAsync(() => fetchOrders({ status, search, limit: PAGE_SIZE * pages }), [status, search, pages]);
  const selectedId = useRef(null);
  selectedId.current = selected?.id || null;

  const changeFilter = (value) => {
    setStatus(value);
    setPages(1);
  };

  const loadOrder = (id, openWhatsApp = false) =>
    fetchOrder(id)
      .then((row) => {
        setSelected(row);
        if (!openWhatsApp) return;
        /* "Confirm on WhatsApp" in the phone notification: open the customer's chat with the message ready to send. */
        const order = mapOrder(row);
        setParams({ order: id }, { replace: true });
        window.location.href = waLink(order.phone, customerMessage(order, order.status, order.trackingCode, order.courier));
      })
      .catch((error) => toast(error.message, { type: "error" }));

  /* /admin/orders?order=NZ-... opens that order directly (used by phone notifications); &wa=1 also opens WhatsApp. */
  const linkedOrder = params.get("order");
  useEffect(() => {
    if (linkedOrder) loadOrder(linkedOrder, params.get("wa") === "1");
  }, [linkedOrder]);

  /* New and changed orders show up without refreshing the page, including the one that is open. */
  useEffect(
    () =>
      subscribeToAdminChanges(({ table, row }) => {
        if (table !== "orders") return;
        orders.reload();
        if (selectedId.current && row?.id === selectedId.current) fetchOrder(row.id).then((fresh) => selectedId.current === fresh.id && setSelected(fresh)).catch(() => {});
      }),
    [orders.reload]
  );

  const closeDrawer = () => {
    setSelected(null);
    if (linkedOrder || linkedFilter) setParams({}, { replace: true });
  };

  return (
    <div className="space-y-5">
      <PageTitle title="Orders" subtitle="Confirm, pack, ship and track every order." />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Chips options={filters} value={status} onChange={changeFilter} />
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setSearch(searchInput);
            setPages(1);
            if (searchInput) setStatus("all");
          }}
          className="relative w-full sm:w-72"
        >
          <SearchIcon className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-ink-light" />
          <Input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Order no., name or phone" aria-label="Search orders" className="h-11 py-0 pl-10" />
        </form>
      </div>

      <Async state={orders} rows={5}>
        {(rows) => (
          <>
          <DataTable
            rows={rows}
            onRowClick={setSelected}
            empty={search ? "No orders match that search." : "No orders in this view."}
            minWidth="min-w-[900px]"
            card={(row) => (
              <>
                <span className="flex items-center justify-between gap-3">
                  <span className="font-semibold">{row.id}</span>
                  <StatusBadge status={row.status} />
                </span>
                <span className="mt-2 block font-semibold">{row.customer?.name}</span>
                <span className="block text-[13px] text-ink-light">{row.customer?.city} · {row.phone}</span>
                <span className="mt-3 flex items-end justify-between gap-3 border-t border-line pt-3">
                  <span className="text-[13px] text-ink">
                    {formatDate(row.created_at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                    <span className={`block font-semibold ${paymentColour(row) || "text-navy"}`}>{rowPayment(row)}</span>
                  </span>
                  <strong className="text-[16px]">{formatPrice(row.total)}</strong>
                </span>
              </>
            )}
            columns={[
              { key: "id", label: "Order", render: (row) => <span className="font-semibold">{row.id}</span> },
              { key: "created_at", label: "Placed", render: (row) => formatDate(row.created_at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) },
              { key: "customer", label: "Customer", render: (row) => (<span><span className="block font-semibold">{row.customer?.name}</span><span className="block text-[12px] text-ink-light">{row.customer?.city} · {row.phone}</span></span>) },
              { key: "items", label: "Items", render: (row) => (row.order_items || []).reduce((sum, item) => sum + item.quantity, 0) },
              {
                key: "payment",
                label: "Payment",
                render: (row) => (
                  <span>
                    <span className={`block font-semibold ${paymentColour(row)}`}>{rowPayment(row)}</span>
                    <span className="block text-[12px] text-ink-light">{paymentLabel(row.payment_method)}{row.advance_amount > 0 ? ` · advance ${formatPrice(row.advance_amount)}` : ""}</span>
                  </span>
                ),
              },
              { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
              { key: "total", label: "Total", align: "right", render: (row) => <strong>{formatPrice(row.total)}</strong> },
            ]}
          />
          {rows.length >= PAGE_SIZE * pages && (
            <div className="flex justify-center">
              <Button variant="ghost" size="sm" disabled={orders.loading} onClick={() => setPages((count) => count + 1)}>
                {orders.loading ? "Loading…" : "Load more orders"}
              </Button>
            </div>
          )}
          </>
        )}
      </Async>

      {selected && (
        <OrderDrawer
          key={selected.id + selected.status + selected.payment_status}
          row={selected}
          onClose={closeDrawer}
          onChanged={(close = true) => {
            orders.reload();
            if (close) closeDrawer();
            else loadOrder(selected.id);
          }}
        />
      )}
    </div>
  );
}
