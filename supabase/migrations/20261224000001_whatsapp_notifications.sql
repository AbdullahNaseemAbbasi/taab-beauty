-- WhatsApp order notifications through the official WhatsApp Business Platform (Cloud API).
--
-- How it works
--   * Triggers on public.orders queue one row per (order, event, recipient) in
--     public.whatsapp_messages. The unique key stops duplicate messages.
--   * Each queued row pings the Edge Function "whatsapp-notify", which sends an
--     approved utility template and records sent / delivered / read / failed.
--   * Nothing is queued while whatsapp_config.enabled is false, so turning it on
--     never messages old orders. API keys live only in Edge Function secrets.
--
-- Events and when they fire
--   order_received      new order (customer)           owner_new_order  new order (owner)
--   order_confirmed     status -> confirmed            order_packed     status -> packed
--   order_dispatched    status -> shipped              out_for_delivery status -> out_for_delivery
--   order_delivered     status -> delivered            order_cancelled  status -> cancelled
--   payment_received    payment -> advance_paid / paid on an online-payment order (not COD)
--   delivery_failed, return_received: no matching status exists, so admins send these by hand.

create extension if not exists pg_net with schema extensions;

-- ------------------------------------------------------------------ config
create table if not exists public.whatsapp_config (
  id           int primary key default 1 check (id = 1),
  enabled      boolean not null default false,
  owner_phone  text,                 -- 92XXXXXXXXXX, gets owner_new_order
  function_url text,                 -- https://<ref>.supabase.co/functions/v1/whatsapp-notify
  language     text not null default 'en',
  updated_at   timestamptz not null default now()
);
-- owner_phone must be a different number from the API sender (+92 316 7381889 cannot message itself).
insert into public.whatsapp_config (id) values (1) on conflict (id) do nothing;
alter table public.whatsapp_config enable row level security;
drop policy if exists whatsapp_config_owner on public.whatsapp_config;
create policy whatsapp_config_owner on public.whatsapp_config for all using (public.is_owner()) with check (public.is_owner());
revoke all on public.whatsapp_config from anon;

-- ------------------------------------------------------------------ log / queue
create table if not exists public.whatsapp_messages (
  id              bigserial primary key,
  order_id        text not null references public.orders(id) on delete cascade,
  event           text not null,
  recipient       text not null default '',  -- 92XXXXXXXXXX, '' when the number is not valid
  template        text not null,
  params          jsonb not null default '[]',
  status          text not null default 'queued'
                  check (status in ('queued','sending','sent','delivered','read','failed','skipped')),
  wa_message_id   text,
  attempts        int not null default 0,
  last_error      text,
  next_attempt_at timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (order_id, event, recipient)
);
create index if not exists whatsapp_messages_due_idx on public.whatsapp_messages(status, next_attempt_at);
create index if not exists whatsapp_messages_wamid_idx on public.whatsapp_messages(wa_message_id);
alter table public.whatsapp_messages enable row level security;
drop policy if exists whatsapp_messages_admin_read on public.whatsapp_messages;
create policy whatsapp_messages_admin_read on public.whatsapp_messages for select using (public.is_admin());
revoke all on public.whatsapp_messages from anon;

-- ------------------------------------------------------------------ helpers
-- Pakistani mobile numbers -> 92XXXXXXXXXX (03XX..., +92..., 0092..., 3XX...). Anything else -> null.
create or replace function public.wa_number(p text) returns text language sql immutable as $$
  select case
    when d ~ '^923[0-9]{9}$'   then d
    when d ~ '^00923[0-9]{9}$' then substr(d, 3)
    when d ~ '^03[0-9]{9}$'    then '92' || substr(d, 2)
    when d ~ '^3[0-9]{9}$'     then '92' || d
  end from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as d) s
$$;

create or replace function public.wa_rs(p int) returns text language sql immutable as $$
  select to_char(coalesce(p, 0), 'FM999,999,999')
$$;

-- What the customer still has to pay the courier.
create or replace function public.wa_payable(o public.orders) returns int language sql stable as $$
  select case when o.payment_status = 'paid' then 0
              when o.payment_status = 'advance_paid' then greatest(o.total - coalesce(o.advance_amount, 0), 0)
              else o.total end
$$;

-- Consent ticked at checkout (customer.whatsappUpdates). Orders from before the checkbox have none.
create or replace function public.wa_consent(o public.orders) returns boolean language sql immutable as $$
  select coalesce(o.customer->>'whatsappUpdates', '') = 'true'
$$;

create or replace function public.wa_method(p text) returns text language sql immutable as $$
  select case p when 'cod' then 'Cash on Delivery' when 'bank' then 'Bank transfer' when 'easypaisa' then 'Easypaisa'
                when 'jazzcash' then 'JazzCash' when 'nayapay' then 'NayaPay' when 'sadapay' then 'SadaPay' when 'card' then 'Card'
                else coalesce(p, '') end
$$;

-- Ping the sender. Never blocks an order.
create or replace function public.wa_kick() returns void language plpgsql security definer set search_path = public, extensions as $$
declare c public.whatsapp_config%rowtype;
begin
  select * into c from public.whatsapp_config where id = 1;
  if not coalesce(c.enabled, false) or c.function_url is null then return; end if;
  -- Only wake the sender when something is due (new, retry, or stuck).
  if not exists (select 1 from public.whatsapp_messages
                 where (status = 'queued' or (status in ('failed', 'sending') and attempts < 3)) and next_attempt_at <= now()) then
    return;
  end if;
  perform net.http_post(url := c.function_url, body := '{"action":"process"}'::jsonb,
                        headers := jsonb_build_object('Content-Type', 'application/json'));
exception when others then null;
end $$;

-- Queue one message (deduplicated). Template name = 'nz_' || event.
create or replace function public.wa_queue(p_order text, p_event text, p_recipient text, p_params jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.whatsapp_messages (order_id, event, recipient, template, params, status, last_error)
  values (p_order, p_event, coalesce(public.wa_number(p_recipient), ''), 'nz_' || p_event, p_params,
          case when public.wa_number(p_recipient) is null then 'skipped' else 'queued' end,
          case when public.wa_number(p_recipient) is null then 'Not a valid Pakistani mobile number' end)
  on conflict (order_id, event, recipient) do nothing;
end $$;

-- Template parameters ({{1}}, {{2}}, ...) in the order the templates use them.
create or replace function public.wa_params(o public.orders, p_event text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_name  text := coalesce(nullif(trim(o.customer->>'name'), ''), 'Customer');
  v_items text;
  v_qty   int;
  v_note  text;
  v_addr  text := concat_ws(', ', nullif(trim(o.customer->>'address'), ''), nullif(trim(o.customer->>'city'), ''));
begin
  select string_agg(name || coalesce(' (' || variant_name || ')', '') || ' x' || quantity, '; ' order by id), sum(quantity)
    into v_items, v_qty from public.order_items where order_id = o.id;
  v_items := left(coalesce(v_items, '-'), 900);
  case p_event
    when 'order_received' then
      return jsonb_build_array(v_name, o.id, v_items, coalesce(v_qty, 0)::text, public.wa_rs(o.subtotal - coalesce(o.discount, 0)),
                               public.wa_rs(o.shipping), public.wa_rs(o.total), public.wa_method(o.payment_method));
    when 'owner_new_order' then
      return jsonb_build_array(o.id, v_name, coalesce(o.phone, '-'), v_items, coalesce(v_qty, 0)::text, public.wa_rs(o.total),
                               public.wa_method(o.payment_method), coalesce(nullif(trim(o.customer->>'city'), ''), '-'));
    when 'order_dispatched' then
      return jsonb_build_array(v_name, o.id, coalesce(o.courier, '-'), coalesce(o.tracking_code, '-'),
                               'https://nazandco.netlify.app/track-order', public.wa_rs(public.wa_payable(o)));
    when 'out_for_delivery' then
      return jsonb_build_array(v_name, o.id, public.wa_rs(public.wa_payable(o)));
    when 'order_cancelled' then
      select nullif(trim(e->>'note'), '') into v_note from jsonb_array_elements(o.timeline) e order by (e->>'at') desc nulls last limit 1;
      return jsonb_build_array(v_name, o.id, coalesce(v_note, 'Please contact us for details'));
    when 'payment_received' then
      return jsonb_build_array(v_name, public.wa_rs(case when o.payment_status = 'paid' then o.total else o.advance_amount end), o.id);
    else
      return jsonb_build_array(v_name, o.id);
  end case;
end $$;

-- ------------------------------------------------------------------ triggers
create or replace function public.wa_order_inserted() returns trigger
language plpgsql security definer set search_path = public as $$
declare c public.whatsapp_config%rowtype;
begin
  select * into c from public.whatsapp_config where id = 1;
  if not coalesce(c.enabled, false) then return new; end if;
  if public.wa_consent(new) then
    perform public.wa_queue(new.id, 'order_received', new.phone, public.wa_params(new, 'order_received'));
  end if;
  if c.owner_phone is not null then
    perform public.wa_queue(new.id, 'owner_new_order', c.owner_phone, public.wa_params(new, 'owner_new_order'));
  end if;
  perform public.wa_kick();
  return new;
exception when others then
  return new; -- notifications must never block an order
end $$;

create or replace function public.wa_order_updated() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_event text;
begin
  if not coalesce((select enabled from public.whatsapp_config where id = 1), false) then return new; end if;
  if not public.wa_consent(new) then return new; end if; -- old orders and opted-out customers get nothing
  if new.status is distinct from old.status then
    v_event := case new.status
      when 'confirmed' then 'order_confirmed' when 'packed' then 'order_packed' when 'shipped' then 'order_dispatched'
      when 'out_for_delivery' then 'out_for_delivery' when 'delivered' then 'order_delivered' when 'cancelled' then 'order_cancelled' end;
    if v_event is not null then perform public.wa_queue(new.id, v_event, new.phone, public.wa_params(new, v_event)); end if;
  end if;
  if new.payment_status is distinct from old.payment_status and new.payment_status in ('advance_paid', 'paid')
     and new.payment_method <> 'cod' and new.status <> 'delivered' then
    perform public.wa_queue(new.id, 'payment_received', new.phone, public.wa_params(new, 'payment_received'));
  end if;
  perform public.wa_kick();
  return new;
exception when others then
  return new;
end $$;

-- Order items are inserted after the order row, so the "new order" messages are queued
-- by a deferred constraint trigger that runs at commit, when the items exist.
drop trigger if exists orders_whatsapp_insert on public.orders;
create constraint trigger orders_whatsapp_insert after insert on public.orders
  deferrable initially deferred for each row execute function public.wa_order_inserted();
drop trigger if exists orders_whatsapp_update on public.orders;
create trigger orders_whatsapp_update after update of status, payment_status on public.orders
  for each row execute function public.wa_order_updated();

-- ------------------------------------------------------------------ admin actions
-- Resend (or retry) a logged message, or send a manual-only event for an order.
create or replace function public.admin_whatsapp_send(p_order_id text, p_event text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o public.orders%rowtype;
  v_recipient text;
begin
  if not public.is_admin() then raise exception 'Not authorised.'; end if;
  if p_event not in ('order_received','order_confirmed','order_packed','order_dispatched','out_for_delivery','order_delivered',
                     'order_cancelled','delivery_failed','return_received','payment_received') then
    raise exception 'Unknown message %.', p_event;
  end if;
  if not coalesce((select enabled from public.whatsapp_config where id = 1), false) then
    raise exception 'WhatsApp messages are not switched on yet.';
  end if;
  select * into o from public.orders where id = p_order_id;
  if not found then raise exception 'Order not found.'; end if;
  if not public.wa_consent(o) then raise exception 'This customer did not agree to WhatsApp order updates at checkout.'; end if;
  v_recipient := public.wa_number(o.phone);
  if v_recipient is null then raise exception 'The order phone number is not a valid Pakistani mobile number.'; end if;

  insert into public.whatsapp_messages (order_id, event, recipient, template, params)
  values (o.id, p_event, v_recipient, 'nz_' || p_event, public.wa_params(o, p_event))
  on conflict (order_id, event, recipient) do update
    set status = 'queued', params = excluded.params, attempts = 0, last_error = null, next_attempt_at = now(), updated_at = now();
  perform public.wa_kick();
  return jsonb_build_object('queued', true);
end $$;
revoke execute on function public.admin_whatsapp_send(text, text) from public, anon;
grant execute on function public.admin_whatsapp_send(text, text) to authenticated;

-- ------------------------------------------------------------------ sender helpers (service role only)
-- Claim due messages: new ones, and failed ones that still have retries left (max 3 tries).
create or replace function public.wa_claim(p_limit int default 20) returns setof public.whatsapp_messages
language sql security definer set search_path = public as $$
  update public.whatsapp_messages m set status = 'sending', attempts = m.attempts + 1, updated_at = now()
  where m.id in (
    select id from public.whatsapp_messages
    where ((status = 'queued' or (status = 'failed' and attempts < 3)) and next_attempt_at <= now())
       or (status = 'sending' and attempts < 3 and updated_at < now() - interval '10 minutes') -- sender crashed mid-way
    order by id limit greatest(p_limit, 1) for update skip locked)
  returning m.*
$$;

-- Delivery receipts from Meta never move a message backwards (read > delivered > sent).
create or replace function public.wa_receipt(p_wamid text, p_status text, p_error text default null) returns void
language sql security definer set search_path = public as $$
  update public.whatsapp_messages set
    status = p_status, last_error = coalesce(p_error, last_error), updated_at = now()
  where wa_message_id = p_wamid
    and (case p_status when 'failed' then 9 when 'read' then 3 when 'delivered' then 2 when 'sent' then 1 else 0 end)
      > (case status when 'read' then 3 when 'delivered' then 2 when 'sent' then 1 else 0 end)
$$;
revoke execute on function public.wa_claim(int) from public, anon, authenticated;
revoke execute on function public.wa_receipt(text, text, text) from public, anon, authenticated;
grant execute on function public.wa_claim(int) to service_role;
grant execute on function public.wa_receipt(text, text, text) to service_role;

revoke execute on function public.wa_kick() from public, anon, authenticated;

-- Server-side scheduler: retries and anything missed are sent every 5 minutes,
-- whether or not anyone has the site or admin open.
do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'whatsapp-notify';
  perform cron.schedule('whatsapp-notify', '*/5 * * * *', 'select public.wa_kick()');
exception when others then
  raise notice 'pg_cron not available: enable it in Database → Extensions, then re-run this block.';
end $$;
revoke execute on function public.wa_queue(text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.wa_params(public.orders, text) from public, anon, authenticated;
