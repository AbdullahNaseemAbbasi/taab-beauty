-- Naz & CO · bundle deals (D1-D3).
--
-- public.bundles holds each deal: its price and its component products. A bundle line in an
-- order is expanded into one order item per component (labelled with the bundle), so stock is
-- taken from, and on cancellation returned to, each component. The bundle saving is stored as
-- the order discount. Discount codes cannot be used with a bundle.
-- Product prices and stock are not changed. place_order below is the live version (from
-- 20261223000001_cash_on_delivery.sql) with only the bundle handling added.

begin;

create table if not exists public.bundles (
  id          text primary key,
  slug        text not null unique,
  name        text not null,
  description text,
  price       int  not null check (price > 0),
  items       jsonb not null check (jsonb_typeof(items) = 'array'),
  active      boolean not null default true,
  sort        int not null default 0,
  created_at  timestamptz not null default now()
);
alter table public.bundles enable row level security;
drop policy if exists bundles_public_read on public.bundles;
create policy bundles_public_read on public.bundles for select using (active or public.is_owner());
drop policy if exists bundles_owner_write on public.bundles;
create policy bundles_owner_write on public.bundles for all using (public.is_owner()) with check (public.is_owner());
grant select on public.bundles to anon, authenticated;

insert into public.bundles (id, slug, name, description, price, items, sort) values
  ('D1', 'lip-cheek-glow-duo', 'Lip & Cheek Glow Duo',
   'Seven Cool 2-in-1 Lip & Cheek Tint (Pack of 6) + Romantic May Mousse Liquid Blush (Pack of 6).', 4990,
   '[{"product_id":"p-seven-cool-2-in-1-lip-and-cheek-tint-pack-of-6","quantity":1},{"product_id":"p-romantic-may-mousse-liquid-blush-pack-of-6","quantity":1}]', 1),
  ('D2', 'complete-glam-set', 'Complete Glam Set',
   'Lip & Cheek Tint (Pack of 6) + Mousse Liquid Blush (Pack of 6) + 24 pcs Makeup Brush Kit. Free delivery.', 7000,
   '[{"product_id":"p-seven-cool-2-in-1-lip-and-cheek-tint-pack-of-6","quantity":1},{"product_id":"p-romantic-may-mousse-liquid-blush-pack-of-6","quantity":1},{"product_id":"p-24-pcs-makeup-brush-kit","quantity":1}]', 2),
  ('D3', 'brush-kit-pouch', 'Brush Kit + Pouch',
   '24 pcs Makeup Brush Kit + Envelope Mini Leather Cosmetic Pouch in your choice of colour.', 2290,
   '[{"product_id":"p-24-pcs-makeup-brush-kit","quantity":1},{"product_id":"p-envelope-mini-leather-cosmetic-pouch","quantity":1,"pick":true}]', 3)
on conflict (id) do nothing;

-- ---------------------------------------------------------------- place order
create or replace function public.place_order(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_lines        jsonb := p_payload->'lines';
  v_line         jsonb;
  v_customer     jsonb := coalesce(p_payload->'customer', '{}'::jsonb);
  v_phone        text;
  v_payment      text := coalesce(nullif(p_payload->>'payment', ''), 'bank');
  v_payments     jsonb;
  v_shipping_cfg jsonb;
  v_method       jsonb;
  v_percent      int;
  v_advance      int;
  v_coupon_code  text := nullif(upper(trim(coalesce(p_payload->>'couponCode', ''))), '');
  v_coupon       public.coupons%rowtype;
  v_coupon_type  text;
  v_creator      text;
  v_product      public.products%rowtype;
  v_variant      jsonb;
  v_variant_id   text;
  v_variant_idx  int;
  v_qty          int;
  v_stock        int;
  v_subtotal     int := 0;
  v_discount     int := 0;
  v_shipping     int := 0;
  v_threshold    int;
  v_fee          int;
  v_total        int;
  v_items        jsonb := '[]'::jsonb;
  v_item         jsonb;
  v_order_id     text;
  v_timeline     jsonb;
  v_customer_id  uuid;
  v_cod          boolean;
  v_ref          text := nullif(p_payload->>'clientRef', '');
  o              public.orders%rowtype;
  v_bundle       jsonb;
  v_comp         jsonb;
  v_expanded     jsonb := '[]'::jsonb;
  v_bundle_qty   int;
  v_comp_sum     int;
  v_bundle_disc  int := 0;
  v_has_bundle   boolean := false;
begin
  -- Release stock held by long-unpaid orders first (the scheduled job does this too).
  begin
    perform public.cancel_unpaid_orders();
  exception when others then
    null;
  end;

  if v_lines is null or jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) = 0 then
    raise exception 'Your bag is empty.';
  end if;
  if jsonb_array_length(v_lines) > 20 then raise exception 'Please place orders of up to 20 different items, or contact us for bigger orders.'; end if;
  if jsonb_typeof(v_customer) <> 'object' or octet_length(v_customer::text) > 2000
     or octet_length(coalesce(p_payload->>'notes', '')) > 1000 or octet_length(coalesce(p_payload->'attribution', 'null'::jsonb)::text) > 4000 then
    raise exception 'Some of the order details are too long.';
  end if;

  -- Pakistani mobile numbers only, stored as 03xxxxxxxxx.
  v_phone := regexp_replace(coalesce(v_customer->>'phone', ''), '\D', '', 'g');
  v_phone := case
    when v_phone ~ '^03\d{9}$' then v_phone
    when v_phone ~ '^923\d{9}$' then '0' || substr(v_phone, 3)
    when v_phone ~ '^00923\d{9}$' then '0' || substr(v_phone, 5)
    when v_phone ~ '^3\d{9}$' then '0' || v_phone
    else null end;
  if v_phone is null then raise exception 'Please enter a Pakistani mobile number, like 0300 1234567.'; end if;
  -- The same checkout sent twice (double tap, slow connection, retry) returns the order it already made.
  if v_ref is not null then
    if v_ref !~ '^[0-9A-Za-z-]{16,64}$' then raise exception 'Please refresh the page and try again.'; end if;
    perform pg_advisory_xact_lock(hashtextextended(v_ref, 0));
    select * into o from public.orders where client_ref = v_ref and phone = v_phone;
    if found then return public.order_to_json(o); end if;
  end if;
  if length(trim(coalesce(v_customer->>'name', ''))) < 3 then raise exception 'Please enter your full name.'; end if;
  if length(trim(coalesce(v_customer->>'address', ''))) < 10 then raise exception 'Please enter your complete street address.'; end if;

  -- With cash on delivery on, nothing is due in advance whatever the method; online payment is the customer's choice.
  -- An online method must be switched on and have a real account number.
  select value into v_payments from public.settings where key = 'payments';
  v_cod := coalesce((v_payments->>'cod_enabled')::boolean, false);
  v_percent := case when v_cod then 0 else least(100, greatest(0, public.setting_int(v_payments->>'advance_percent', 50))) end;
  select m into v_method from jsonb_array_elements(coalesce(v_payments->'methods', '[]'::jsonb)) m
   where m->>'id' = v_payment
     and coalesce((m->>'enabled')::boolean, false)
     and length(trim(coalesce(m->>'account_number', ''))) > 0
     and upper(regexp_replace(m->>'account_number', '\s', '', 'g')) !~ '(00000000|1234567|DEMO)';
  if v_method is null and not (v_cod and v_payment = 'cod') then raise exception 'That payment method is not available right now.'; end if;

  -- Bundle lines become one line per component, so stock, order items and cancellations work per product.
  -- The bundle price comes from public.bundles; the difference to the component prices is the bundle discount.
  for v_line in select value from jsonb_array_elements(v_lines) loop
    if nullif(v_line->>'bundleId', '') is null then
      v_expanded := v_expanded || jsonb_build_array(v_line);
    else
      v_bundle_qty := public.setting_int(v_line->>'quantity', 1);
      if v_bundle_qty < 1 then v_bundle_qty := 1; end if;
      if v_bundle_qty > 10 then raise exception 'You can order up to 10 of each bundle. For bigger orders please contact us.'; end if;
      select to_jsonb(b) into v_bundle from public.bundles b where b.id = v_line->>'bundleId' and b.active;
      if v_bundle is null then raise exception 'This bundle deal is no longer available.'; end if;
      v_has_bundle := true;
      v_comp_sum := 0;
      for v_comp in select value from jsonb_array_elements(v_bundle->'items') loop
        v_comp_sum := v_comp_sum + coalesce((select p.price from public.products p where p.id = v_comp->>'product_id'), 0) * coalesce((v_comp->>'quantity')::int, 1);
        v_expanded := v_expanded || jsonb_build_array(jsonb_build_object(
          'productId', v_comp->>'product_id',
          'variantId', case when coalesce((v_comp->>'pick')::boolean, false) then nullif(v_line->>'variantId', '') else nullif(v_comp->>'variant_id', '') end,
          'quantity', coalesce((v_comp->>'quantity')::int, 1) * v_bundle_qty,
          'bundleLabel', 'Bundle ' || (v_bundle->>'id') || ': ' || (v_bundle->>'name')));
      end loop;
      v_bundle_disc := v_bundle_disc + greatest(v_comp_sum - (v_bundle->>'price')::int, 0) * v_bundle_qty;
    end if;
  end loop;

  -- Lines are locked in a fixed order so two orders for the same items cannot deadlock.
  for v_line in select value from jsonb_array_elements(v_expanded) order by value->>'productId', value->>'variantId' loop
    v_qty := public.setting_int(v_line->>'quantity', 1);
    if v_qty < 1 then v_qty := 1; end if;
    if v_qty > 10 then raise exception 'You can order up to 10 of each item. For bigger orders please contact us.'; end if;
    v_variant_id := nullif(v_line->>'variantId', '');
    v_variant := null;
    v_variant_idx := null;
    select * into v_product from public.products where id = v_line->>'productId' and active for update;
    if not found then raise exception 'One of the products in your bag is no longer available.'; end if;

    if v_variant_id is not null then
      select opt, (ord - 1)::int into v_variant, v_variant_idx
        from jsonb_array_elements(coalesce(v_product.variants->'options', '[]'::jsonb)) with ordinality as t(opt, ord)
       where opt->>'id' = v_variant_id;
      if v_variant is null then raise exception 'The selected option of % is not available.', v_product.name; end if;
      v_stock := coalesce((v_variant->>'stock')::int, 0);
      if v_stock < v_qty then raise exception 'Only % left of % (%).', v_stock, v_product.name, v_variant->>'name'; end if;
      update public.products
         set variants = jsonb_set(variants, array['options', v_variant_idx::text, 'stock'], to_jsonb(v_stock - v_qty)),
             stock = greatest(stock - v_qty, 0)
       where id = v_product.id;
    else
      if v_product.variants is not null and jsonb_array_length(coalesce(v_product.variants->'options', '[]'::jsonb)) > 0 then
        raise exception 'Please choose an option for %.', v_product.name;
      end if;
      if v_product.stock < v_qty then raise exception 'Only % left of %.', v_product.stock, v_product.name; end if;
      update public.products set stock = stock - v_qty where id = v_product.id;
    end if;

    v_subtotal := v_subtotal + v_product.price * v_qty;
    v_items := v_items || jsonb_build_object(
      'product_id', v_product.id, 'sku', v_product.sku, 'name', v_product.name, 'slug', v_product.slug,
      'variant_id', v_variant_id, 'variant_name', nullif(concat_ws(' · ', v_variant->>'name', nullif(v_line->>'bundleLabel', '')), ''),
      'quantity', v_qty, 'unit_price', v_product.price, 'line_total', v_product.price * v_qty
    );
  end loop;

  if v_coupon_code is not null and v_has_bundle then
    raise exception 'Discount codes cannot be combined with bundle deals.';
  end if;
  if v_coupon_code is not null then
    select * into v_coupon from public.coupons
     where upper(code) = v_coupon_code and active
       and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at >= now())
       and (usage_limit is null or used_count < usage_limit)
     for update;
    if not found then raise exception 'That discount code is not valid.'; end if;
    if v_subtotal < v_coupon.min_order then raise exception 'This code needs a minimum order of Rs. %.', v_coupon.min_order; end if;
    v_coupon_type := v_coupon.type;
    v_creator := v_coupon.creator_id;
    if v_coupon_type = 'percent' then v_discount := round(v_subtotal * least(greatest(v_coupon.value, 0), 100) / 100.0);
    elsif v_coupon_type = 'fixed' then v_discount := least(greatest(v_coupon.value, 0), v_subtotal);
    end if;
    update public.coupons set used_count = used_count + 1 where code = v_coupon.code;
  end if;

  v_discount := least(v_discount + v_bundle_disc, v_subtotal);

  select value into v_shipping_cfg from public.settings where key = 'shipping';
  v_threshold := public.setting_int(v_shipping_cfg->>'free_shipping_threshold', 7000);
  v_fee := greatest(0, public.setting_int(v_shipping_cfg->>'shipping_fee', 250));
  if (v_subtotal - v_discount) >= v_threshold or v_coupon_type = 'shipping' then v_shipping := 0; else v_shipping := v_fee; end if;
  v_total := greatest(v_subtotal - v_discount + v_shipping, 0);
  v_advance := ceil(v_total * v_percent / 100.0)::int;

  loop
    v_order_id := 'NZ-' || to_char(now() at time zone 'Asia/Karachi', 'YYMMDD') || '-' || lpad((floor(random() * 9000) + 1000)::int::text, 4, '0');
    exit when not exists (select 1 from public.orders where id = v_order_id);
  end loop;

  -- An admin confirms every order: a cash order after checking it with the customer, the others once the advance arrives.
  v_timeline := jsonb_build_array(jsonb_build_object('status', 'created', 'label', case when v_advance > 0 then 'Order placed, awaiting advance payment' else 'Order placed' end, 'at', now()));

  insert into public.customers (phone, name, email, city, orders_count, total_spent, first_order_at, last_order_at)
  values (v_phone, trim(v_customer->>'name'), nullif(trim(coalesce(v_customer->>'email', '')), ''), v_customer->>'city', 1, v_total, now(), now())
  on conflict (phone) do update
     set name = excluded.name,
         email = coalesce(excluded.email, public.customers.email),
         city = coalesce(excluded.city, public.customers.city),
         orders_count = public.customers.orders_count + 1,
         total_spent = public.customers.total_spent + excluded.total_spent,
         last_order_at = now()
  returning id into v_customer_id;

  insert into public.orders (id, customer_id, user_id, status, payment_method, payment_status, advance_percent, advance_amount,
                             customer, phone, subtotal, discount, shipping, total,
                             coupon_code, creator_id, notes, attribution, timeline, stock_held, ip_hash, client_ref)
  values (v_order_id, v_customer_id, auth.uid(), 'created', v_payment, 'pending', v_percent, v_advance,
          v_customer || jsonb_build_object('phone', v_phone), v_phone,
          v_subtotal, v_discount, v_shipping, v_total, v_coupon_code, v_creator, nullif(trim(coalesce(p_payload->>'notes', '')), ''),
          p_payload->'attribution', v_timeline, true, public.request_ip_hash(), v_ref);

  for v_item in select * from jsonb_array_elements(v_items) loop
    insert into public.order_items (order_id, product_id, sku, name, slug, variant_id, variant_name, quantity, unit_price, line_total)
    values (v_order_id, v_item->>'product_id', v_item->>'sku', v_item->>'name', v_item->>'slug', v_item->>'variant_id', v_item->>'variant_name',
            (v_item->>'quantity')::int, (v_item->>'unit_price')::int, (v_item->>'line_total')::int);
  end loop;

  select * into o from public.orders where id = v_order_id;
  return public.order_to_json(o);
end $$;

commit;
