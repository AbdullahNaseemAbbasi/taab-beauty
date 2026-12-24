-- Rollback for 20261225000004: removes the WhatsApp buttons from the new-order notification.
do $m$
declare
  v_def text := pg_get_functiondef('public.notify_new_order()'::regprocedure);
  v_start int := position($q$jsonb_build_object('click', v_base || '/admin/orders?order=' || new.id,$q$ in v_def);
  v_end int;
begin
  if v_start = 0 then return; end if;
  v_end := position($q$|| new.id)))$q$ in substr(v_def, v_start));
  execute substr(v_def, 1, v_start - 1) || $q$jsonb_build_object('click', v_base || '/admin/orders?order=' || new.id)$q$
       || substr(v_def, v_start + v_end - 1 + length($q$|| new.id)))$q$));
end $m$;
