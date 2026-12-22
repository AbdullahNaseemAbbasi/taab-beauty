-- Naz & CO · cash on delivery.
--
-- Orders no longer need an advance. With payments.cod_enabled on, a customer can pay the
-- courier in cash, or choose to send the full amount online first; either way nothing is
-- due before dispatch, and the 48-hour auto-cancel leaves these orders alone.
-- Orders already placed keep their own advance and balance: nothing in public.orders is changed.
-- Switching cod_enabled off in Admin → Settings brings the advance back.
--
-- The functions below are the live versions with only the payment rules changed.

begin;

alter table public.orders add column if not exists client_ref text;
create unique index if not exists orders_client_ref_key on public.orders (client_ref) where client_ref is not null;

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

  -- Lines are locked in a fixed order so two orders for the same items cannot deadlock.
  for v_line in select value from jsonb_array_elements(v_lines) order by value->>'productId', value->>'variantId' loop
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
      'variant_id', v_variant_id, 'variant_name', v_variant->>'name',
      'quantity', v_qty, 'unit_price', v_product.price, 'line_total', v_product.price * v_qty
    );
  end loop;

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

-- ------------------------------------------------------------- status changes
create or replace function public.update_order_status(
  p_order_id text,
  p_status text,
  p_note text default null,
  p_courier text default null,
  p_tracking text default null,
  p_payment_status text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o          public.orders%rowtype;
  v_old      text;
  v_new      text;
  v_pay      text;
  v_label    text;
  v_note     text := nullif(trim(coalesce(p_note, '')), '');
  v_courier  text;
  v_tracking text;
  v_released constant text[] := array['cancelled', 'returned', 'refunded', 'failed'];
begin
  if not public.is_admin() then raise exception 'Not authorised.'; end if;
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found.'; end if;

  if p_status is not null and p_status not in ('created','confirmed','processing','packed','shipped','out_for_delivery','delivered','cancelled','failed','returned','refunded') then
    raise exception 'Unknown status %.', p_status;
  end if;
  if p_payment_status is not null and p_payment_status not in ('pending','advance_paid','paid','failed','refunded') then
    raise exception 'Unknown payment status %.', p_payment_status;
  end if;

  v_old := o.status;
  v_new := coalesce(p_status, v_old);
  -- Delivered means the courier collected the balance (the whole amount on a cash order); refunded means the money went back.
  v_pay := coalesce(p_payment_status,
             case when v_new = 'delivered' and v_old <> 'delivered' and (o.payment_status = 'advance_paid' or (o.payment_status = 'pending' and o.advance_amount = 0)) then 'paid'
                  when v_new = 'refunded' then 'refunded'
                  else o.payment_status end);
  -- '' clears the courier or tracking number, null keeps it.
  v_courier  := case when p_courier is null then o.courier else nullif(trim(p_courier), '') end;
  v_tracking := case when p_tracking is null then o.tracking_code else nullif(trim(p_tracking), '') end;

  if v_new = v_old and v_pay = o.payment_status and v_note is null
     and v_courier is not distinct from o.courier and v_tracking is not distinct from o.tracking_code then
    return public.order_to_json(o);
  end if;

  if v_new = any(v_released) and o.stock_held then
    perform public.order_set_held(o, false);
  elsif not (v_new = any(v_released)) and not o.stock_held then
    perform public.order_set_held(o, true);
  end if;

  v_label := case
    when v_new = v_old and v_pay <> o.payment_status then case v_pay
      when 'advance_paid' then 'Advance payment received'
      when 'paid' then 'Full payment received'
      when 'refunded' then 'Payment refunded'
      when 'pending' then 'Payment marked as pending'
      when 'failed' then 'Payment failed'
      else 'Payment updated' end
    else case v_new
      when 'created' then case when o.advance_amount > 0 then 'Awaiting advance payment' else 'Order placed' end
      when 'confirmed' then case when v_pay in ('advance_paid', 'paid') and o.payment_status = 'pending' and o.advance_amount > 0 then 'Advance received, order confirmed' else 'Order confirmed' end
      when 'processing' then 'Processing'
      when 'packed' then 'Packed'
      when 'shipped' then 'Shipped' || coalesce(' with ' || v_courier, '')
      when 'out_for_delivery' then 'Out for delivery'
      when 'delivered' then 'Delivered'
      when 'cancelled' then 'Cancelled'
      when 'failed' then 'Payment failed'
      when 'returned' then 'Returned'
      when 'refunded' then 'Refunded'
      else v_new end
  end;
  if v_old = any(v_released) and not (v_new = any(v_released)) then
    v_label := 'Order reopened: ' || v_label;
  end if;

  update public.orders set
    status = v_new,
    courier = v_courier,
    tracking_code = v_tracking,
    payment_status = v_pay,
    timeline = timeline || jsonb_strip_nulls(jsonb_build_object(
      'status', v_new, 'label', v_label, 'at', now(), 'note', v_note,
      'tracking', case when p_tracking is not null or v_new = 'shipped' then v_tracking end
    ))
  where id = p_order_id
  returning * into o;

  return public.order_to_json(o);
end $$;

-- ---------------------------------------------------- unpaid order auto-cancel
-- Only orders that owe an advance are cancelled for not paying it.
create or replace function public.cancel_unpaid_orders() returns int
language plpgsql security definer set search_path = public as $$
declare
  v_hours int;
  v_count int := 0;
  o       public.orders%rowtype;
begin
  select least(168, greatest(12, public.setting_int(value->>'hold_hours', 48))) into v_hours from public.settings where key = 'payments';
  v_hours := coalesce(v_hours, 48);
  for o in select * from public.orders
            where status = 'created' and payment_status = 'pending' and advance_amount > 0
              and created_at < now() - make_interval(hours => v_hours)
            order by created_at
            for update skip locked loop
    perform public.order_set_held(o, false);
    update public.orders
       set status = 'cancelled',
           timeline = timeline || jsonb_build_object('status', 'cancelled', 'label', 'Cancelled: advance not received in time', 'at', now())
     where id = o.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- ---------------------------------------------------------------- abuse limits
create or replace function public.orders_rate_limit() returns trigger
language plpgsql set search_path = public as $$
declare v_phone text := right(regexp_replace(coalesce(new.phone, ''), '\D', '', 'g'), 10);
begin
  if (select count(*) from public.orders where right(phone, 10) = v_phone and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many orders from this number in the last hour. Please contact us on WhatsApp.';
  end if;
  if (select count(*) from public.orders where right(phone, 10) = v_phone and status = 'created' and payment_status = 'pending') >= 3 then
    raise exception 'This number already has 3 orders waiting to be confirmed. Please contact us on WhatsApp to add another.';
  end if;
  if new.ip_hash is not null
     and (select count(*) from public.orders where ip_hash = new.ip_hash and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Too many orders from your connection in the last hour. Please try again later or contact us on WhatsApp.';
  end if;
  if (select count(*) from public.orders where status = 'created' and created_at > now() - interval '10 minutes') >= 60 then
    raise exception 'We are receiving a lot of orders right now. Please try again in a few minutes.';
  end if;
  return new;
end $$;

-- --------------------------------------------------------------- notifications
create or replace function public.notify_new_order() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_topic   text;
  v_base    text;
  v_items   text;
  v_body    text;
  v_payload jsonb;
begin
  select nullif(value->>'ntfy_topic', ''), nullif(rtrim(value->>'admin_url', '/'), '')
    into v_topic, v_base from public.settings where key = 'notifications';
  if v_topic is null then return new; end if;

  select string_agg(quantity || ' × ' || name || coalesce(' (' || variant_name || ')', ''), E'\n' order by id)
    into v_items from public.order_items where order_id = new.id;
  v_body := format(E'Rs. %s · %s\n%s\nCity: %s\n\n%s',
    to_char(new.total, 'FM999,999,999'),
    case new.payment_method when 'bank' then 'Bank transfer' when 'easypaisa' then 'Easypaisa' when 'jazzcash' then 'JazzCash'
                            when 'nayapay' then 'NayaPay' when 'sadapay' then 'SadaPay' when 'cod' then 'Cash on Delivery' else new.payment_method end,
    case when new.advance_amount > 0 then format('Advance due: Rs. %s (%s%%)', to_char(new.advance_amount, 'FM999,999,999'), new.advance_percent)
         when new.payment_method = 'cod' then 'Collect the full amount on delivery'
         else 'Customer chose to pay online: check the transfer, otherwise collect on delivery' end,
    coalesce(nullif(new.customer->>'city', ''), 'not given'),
    coalesce(v_items, ''));

  v_payload := jsonb_build_object(
    'topic', v_topic,
    'title', 'New order ' || new.id,
    'message', v_body,
    'priority', 4,
    'tags', jsonb_build_array('shopping_bags')
  );
  if v_base is not null then
    v_payload := v_payload || jsonb_build_object('click', v_base || '/admin/orders?order=' || new.id);
  end if;

  perform net.http_post(url := 'https://ntfy.sh', body := v_payload, headers := '{"Content-Type": "application/json"}'::jsonb);
  return new;
exception when others then
  return new; -- notifications must never block an order
end $$;

-- ----------------------------------------------------------- dashboard, report
create or replace function public.admin_stats(p_days int default 7)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  since  timestamptz := now() - make_interval(days => greatest(coalesce(p_days, 7), 1));
  lost   constant text[] := array['cancelled', 'failed', 'returned', 'refunded'];
  result jsonb;
begin
  if not public.is_admin() then raise exception 'Not authorised.'; end if;
  select jsonb_build_object(
    'days', p_days,
    'orders', (select count(*) from public.orders where created_at >= since and not (status = any(lost))),
    'revenue_orders', (select count(*) from public.orders where created_at >= since and not (status = any(lost))),
    'revenue', (select coalesce(sum(total), 0) from public.orders where created_at >= since and not (status = any(lost))),
    'pending', (select count(*) from public.orders where status in ('created','confirmed','processing','packed')),
    'awaiting_payment', (select count(*) from public.orders where status = 'created' and payment_status = 'pending' and advance_amount > 0),
    'to_confirm', (select count(*) from public.orders where status = 'created' and advance_amount = 0),
    'advance_collected', (select coalesce(sum(case when payment_status = 'paid' then total else advance_amount end), 0) from public.orders
                           where created_at >= since and payment_status in ('advance_paid','paid') and status not in ('cancelled','failed','refunded')),
    'balance_due', (select coalesce(sum(total - advance_amount), 0) from public.orders
                     where (payment_status = 'advance_paid' or (payment_status = 'pending' and advance_amount = 0)) and not (status = any(lost)) and status <> 'delivered'),
    'new_customers', (select count(*) from public.customers where created_at >= since),
    'repeat_customers', (select count(*) from public.customers where orders_count >= 2),
    'pending_reviews', (select count(*) from public.reviews where status = 'pending'),
    'new_messages', (select count(*) from public.contact_messages where status = 'new'),
    'subscribers', (select count(*) from public.newsletter_subscribers),
    'funnel', coalesce((select jsonb_object_agg(event, c) from (
        select event, count(*) c from public.events
         where created_at >= since and event in ('page_view','view_item','add_to_cart','begin_checkout','add_payment_info','purchase','whatsapp_click','search')
         group by event) f), '{}'::jsonb),
    'sessions', (select count(distinct session_id) from public.events where created_at >= since and session_id is not null),
    'sources', coalesce((select jsonb_agg(jsonb_build_object('source', source, 'orders', c, 'revenue', r) order by r desc) from (
        select coalesce(attribution->'lastTouch'->>'source', 'direct') source, count(*) c, sum(total) r
          from public.orders where created_at >= since and not (status = any(lost)) group by 1) s), '[]'::jsonb),
    'top_products', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'slug', slug, 'units', u, 'revenue', r) order by r desc) from (
        select i.name, i.slug, sum(i.quantity) u, sum(i.line_total) r
          from public.order_items i join public.orders o on o.id = i.order_id
         where o.created_at >= since and not (o.status = any(lost))
         group by i.name, i.slug order by r desc limit 8) t), '[]'::jsonb),
    'low_stock', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'sku', sku, 'stock', stock) order by stock) from (
        select id, name, sku, stock from public.products p
         where active and (stock <= low_stock_threshold
               or exists (select 1 from jsonb_array_elements(coalesce(p.variants->'options', '[]'::jsonb)) o where public.setting_int(o->>'stock', 0) <= 0))
         order by stock limit 12) l), '[]'::jsonb),
    'daily', coalesce((select jsonb_agg(jsonb_build_object('day', d, 'orders', c, 'revenue', r) order by d) from (
        select (created_at at time zone 'Asia/Karachi')::date d, count(*) c, sum(total) r
          from public.orders where created_at >= since and not (status = any(lost)) group by 1) dd), '[]'::jsonb)
  ) into result;
  return result;
end $$;

create or replace view public.report_daily_sales with (security_invoker = true) as
  select (created_at at time zone 'Asia/Karachi')::date as day,
         count(*) filter (where status not in ('cancelled','failed','returned','refunded')) as orders,
         coalesce(sum(total) filter (where status not in ('cancelled','failed','returned','refunded')), 0) as revenue,
         coalesce(sum(discount) filter (where status not in ('cancelled','failed','returned','refunded')), 0) as discounts,
         coalesce(sum(shipping) filter (where status not in ('cancelled','failed','returned','refunded')), 0) as shipping_collected,
         round(avg(total) filter (where status not in ('cancelled','failed','returned','refunded'))) as average_order,
         count(*) filter (where status = 'created' and payment_status = 'pending' and advance_amount > 0) as awaiting_advance,
         coalesce(sum(case when payment_status = 'paid' then total when payment_status = 'advance_paid' then advance_amount else 0 end), 0) as payments_received,
         count(*) filter (where status = 'delivered') as delivered,
         count(*) filter (where status in ('cancelled','failed','returned','refunded')) as lost
    from public.orders
   group by 1
   order by 1 desc;

-- ------------------------------------------------------------ settings and FAQs
update public.settings set value = value || '{"cod_enabled": true, "advance_percent": 0}'::jsonb where key = 'payments';

update public.faqs set question = 'Do you offer cash on delivery?',
  answer = 'Yes, anywhere we deliver in Pakistan. You pay nothing in advance: place your order and pay the courier in cash when it arrives.'
 where question = 'Do you offer cash on delivery?';
update public.faqs set question = 'Can I pay online instead?',
  answer = 'Yes, if you prefer. Choose one of the online methods at checkout ({methods}), send the total to the account on your order page and share the receipt on WhatsApp with your order number.'
 where question = 'How do I pay the advance?';
update public.faqs set question = 'What if I paid online and then cancel?',
  answer = 'If you cancel before the order is dispatched, everything you paid is refunded within 3 working days.'
 where question = 'Will I get my advance back if I cancel?';
update public.faqs set question = 'Is it safe to pay online?',
  answer = 'Pay only into the account shown on this website, and keep your receipt. We never ask for a card PIN, a one-time password or your wallet password.'
 where question = 'Is it safe to pay in advance?';
update public.faqs set question = 'How long does delivery take?',
  answer = 'Orders confirmed before 2pm are dispatched the same day, otherwise the next working day. Karachi deliveries arrive the next business day. Lahore, Islamabad and other major cities take 2 to 3 business days; remote areas can take up to 5.'
 where question = 'How long does delivery take?';
update public.faqs set active = false where question = 'What if I do not pay the advance?';

commit;
