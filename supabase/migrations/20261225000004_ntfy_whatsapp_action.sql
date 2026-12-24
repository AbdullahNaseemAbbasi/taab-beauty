-- Naz & CO · "Confirm on WhatsApp" button on the new-order phone notification (ntfy).
-- The button opens /admin/orders?order=<id>&wa=1, which opens the customer's WhatsApp chat with the
-- confirmation message ready to send from the shop's own WhatsApp. No customer details are sent to ntfy
-- beyond what the notification already carried. Patches the live notify_new_order in place: only the
-- 'click' line changes; it fails without changing anything if that line is not found exactly once.
-- Rollback: supabase/rollback/20261225_ntfy_whatsapp_action_off.sql

do $m$
declare
  v_def text := pg_get_functiondef('public.notify_new_order()'::regprocedure);
  v_old text := $q$jsonb_build_object('click', v_base || '/admin/orders?order=' || new.id)$q$;
  v_new text := $q$jsonb_build_object('click', v_base || '/admin/orders?order=' || new.id,
      'actions', jsonb_build_array(
        jsonb_build_object('action', 'view', 'label', 'Confirm on WhatsApp', 'url', v_base || '/admin/orders?order=' || new.id || '&wa=1', 'clear', true),
        jsonb_build_object('action', 'view', 'label', 'Open order', 'url', v_base || '/admin/orders?order=' || new.id)))$q$;
begin
  if position('Confirm on WhatsApp' in v_def) > 0 then return; end if; -- already applied
  if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'notify_new_order is not the expected version; nothing changed.';
  end if;
  execute replace(v_def, v_old, v_new);
end $m$;
