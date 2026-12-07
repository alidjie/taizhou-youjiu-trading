-- Atomically update order status/delivery fields and append the matching timeline event.
create or replace function public.crm_update_order_progress(
  p_order_id uuid,
  p_status text,
  p_progress_description text,
  p_expected_delivery_date date default null,
  p_actual_delivery_date date default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_order public.crm_orders%rowtype;
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null or coalesce((select private.crm_current_role()), '') not in ('admin','sales') then
    raise exception 'Not authorized to update order progress';
  end if;

  if p_status is null or p_status not in ('ordered','production','shipped','completed','cancelled') then
    raise exception 'Invalid order status';
  end if;

  if p_progress_description is null or length(trim(p_progress_description)) = 0 then
    raise exception 'Progress description is required';
  end if;

  select * into v_order
  from public.crm_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found or access denied';
  end if;

  update public.crm_orders
  set status = p_status,
      delivery_progress = trim(p_progress_description),
      expected_delivery_date = p_expected_delivery_date,
      actual_delivery_date = p_actual_delivery_date,
      updated_at = now()
  where id = p_order_id;

  insert into public.crm_order_updates(
    order_id, updated_by, status, progress_description,
    expected_delivery_date, actual_delivery_date
  )
  values (
    p_order_id, v_user_id, p_status, trim(p_progress_description),
    p_expected_delivery_date, p_actual_delivery_date
  );

  return p_order_id;
end;
$function$;

revoke all on function public.crm_update_order_progress(uuid,text,text,date,date) from public;
grant execute on function public.crm_update_order_progress(uuid,text,text,date,date) to authenticated;
