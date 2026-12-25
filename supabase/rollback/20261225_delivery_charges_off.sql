-- Undoes 20261225000006_delivery_charges.sql: flat fee everywhere, free from the threshold.
-- To restore the whole earlier place_order, run migrations/20261225000002_bundle_multi_pick.sql, then this line:
update public.settings set value = value || '{"free_shipping_threshold": 7000}'::jsonb where key = 'shipping';