-- Preserve the agreed CRM rule: only administrators can change order status.
-- Sales users may continue updating their own orders' delivery progress and customer-visible updates.
create or replace function public.crm_guard_order_status_admin_only()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.status is distinct from old.status
     and coalesce((select private.crm_current_role()), '') <> 'admin' then
    raise exception 'Only CRM administrators can change order status'
      using errcode = '42501';
  end if;
  return new;
end;
$function$;

drop trigger if exists crm_orders_status_admin_only on public.crm_orders;
create trigger crm_orders_status_admin_only
before update of status on public.crm_orders
for each row
execute function public.crm_guard_order_status_admin_only();

-- Sales users may read and update their own orders, but order deletion is admin-only.
drop policy if exists crm_orders_delete on public.crm_orders;
create policy crm_orders_delete
  on public.crm_orders
  for delete
  to authenticated
  using ((select private.crm_current_role()) = 'admin');

revoke all on function public.crm_guard_order_status_admin_only() from public, anon, authenticated;
