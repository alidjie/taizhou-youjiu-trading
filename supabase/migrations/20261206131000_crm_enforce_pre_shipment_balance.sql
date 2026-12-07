-- Enforce payment terms that explicitly require full settlement before shipment.
-- This migration is ordered after crm_order_payments is created.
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
  v_paid_usd numeric(14,2) := 0;
  v_paid_cny numeric(14,2) := 0;
begin
  if v_user_id is null or coalesce((select private.crm_current_role()), '') <> 'admin' then
    raise exception 'Only administrators can change order status or delivery milestones';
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

  if p_status = 'shipped'
     and coalesce(v_order.payment_terms,'') ~* '(before shipment|prior to shipment|balance before shipping|before dispatch|发货前|装运前|出货前)' then
    select
      coalesce(sum(amount) filter (where currency = 'USD' and status = 'received'),0),
      coalesce(sum(amount) filter (where currency = 'CNY' and status = 'received'),0)
    into v_paid_usd,v_paid_cny
    from public.crm_order_payments
    where order_id = p_order_id;

    if v_paid_usd < v_order.total_usd or v_paid_cny < v_order.total_cny then
      raise exception 'Shipment blocked: payment terms require full payment before shipment. Confirm all USD/CNY receipts before changing status to shipped.';
    end if;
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


-- Factory users can read only orders containing items assigned to their factory.
drop policy if exists crm_orders_factory_read on public.crm_orders;
create policy crm_orders_factory_read on public.crm_orders
for select to authenticated
using (
  exists (
    select 1
    from public.crm_user_profiles fp
    join public.crm_order_items oi on oi.factory_id = fp.factory_id
    where fp.user_id = (select auth.uid())
      and fp.role = 'factory'
      and fp.is_active = true
      and oi.order_id = crm_orders.id
  )
);

-- Factory users may read only their own factory's assigned order lines.
drop policy if exists crm_order_items_factory_read on public.crm_order_items;
create policy crm_order_items_factory_read on public.crm_order_items
for select to authenticated
using (
  exists (
    select 1 from public.crm_user_profiles fp
    where fp.user_id = (select auth.uid())
      and fp.role = 'factory'
      and fp.is_active = true
      and fp.factory_id = crm_order_items.factory_id
  )
);

-- Factory users may read production timeline entries only for orders assigned to them.
drop policy if exists crm_order_updates_factory_read on public.crm_order_updates;
create policy crm_order_updates_factory_read on public.crm_order_updates
for select to authenticated
using (
  exists (
    select 1
    from public.crm_user_profiles fp
    join public.crm_order_items oi on oi.factory_id = fp.factory_id
    where fp.user_id = (select auth.uid())
      and fp.role = 'factory'
      and fp.is_active = true
      and oi.order_id = crm_order_updates.order_id
  )
);

-- Order status and delivery milestones are administrator-controlled.
drop policy if exists crm_orders_update on public.crm_orders;
create policy crm_orders_update on public.crm_orders
for update to authenticated
using ((select private.crm_current_role()) = 'admin')
with check ((select private.crm_current_role()) = 'admin');

-- Prevent sales and factory users from writing order timeline/status history directly.
drop policy if exists crm_order_updates_insert on public.crm_order_updates;
create policy crm_order_updates_insert on public.crm_order_updates
for insert to authenticated
with check (
  updated_by = (select auth.uid())
  and (select private.crm_current_role()) = 'admin'
);
