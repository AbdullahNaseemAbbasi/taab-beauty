-- Naz & CO · delivery charges (owner's decision, 25 Dec 2026).
-- Karachi: the flat fee from settings.shipping.shipping_fee on every order, whatever its size.
-- Out of Karachi: the charge is not in the order total. The order is marked customer.deliveryPending = true
-- and the shop tells the customer the amount. There is no free delivery over an amount any more.
-- Patches the live place_order in place; fails without changing anything if the expected lines are not found once.
-- Apply after the website version that shows deliveryPending is live.
-- Rollback: supabase/rollback/20261225_delivery_charges_off.sql

begin;

do $m$
declare
  v_def  text := replace(pg_get_functiondef('public.place_order(jsonb)'::regprocedure), chr(13), '');
  v_old  text[] := array[
$q$  v_threshold    int;
$q$,
$q$  v_threshold := public.setting_int(v_shipping_cfg->>'free_shipping_threshold', 7000);
$q$,
$q$  if (v_subtotal - v_discount) >= v_threshold or v_coupon_type = 'shipping' then v_shipping := 0; else v_shipping := v_fee; end if;
$q$,
$q$v_customer || jsonb_build_object('phone', v_phone), v_phone,$q$];
  v_new  text[] := array[
$q$  v_karachi      boolean;
  v_dc_pending   boolean;
$q$,
'',
$q$  -- The flat fee is for Karachi only (same test as isKarachi in src/lib/cart.js).
  v_karachi := lower(trim(coalesce(v_customer->>'city', ''))) = 'khi' or coalesce(v_customer->>'city', '') ~* '(karachi|کراچی)';
  v_dc_pending := not v_karachi and v_coupon_type is distinct from 'shipping';
  if v_karachi and v_coupon_type is distinct from 'shipping' then v_shipping := v_fee; else v_shipping := 0; end if;
$q$,
$q$v_customer || jsonb_build_object('phone', v_phone, 'deliveryPending', v_dc_pending), v_phone,$q$];
begin
  if position('v_dc_pending' in v_def) > 0 then return; end if; -- already applied
  for i in 1..array_length(v_old, 1) loop
    if (length(v_def) - length(replace(v_def, v_old[i], ''))) / length(v_old[i]) <> 1 then
      raise exception 'place_order is not the expected version (part %); nothing changed.', i;
    end if;
    v_def := replace(v_def, v_old[i], v_new[i]);
  end loop;
  execute v_def;
end $m$;

update public.settings set value = value - 'free_shipping_threshold' where key = 'shipping';

commit;