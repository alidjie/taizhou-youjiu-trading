-- Factory assignment and production feedback, isolated from commercial order fields.
create table if not exists public.crm_factory_production_updates (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null references public.crm_order_items(id) on delete restrict,
  factory_id uuid not null references public.crm_factories(id) on delete restrict,
  update_type text not null check (update_type in ('progress','quality','issue','completion')),
  description text not null check (length(trim(description)) between 1 and 4000),
  planned_completion_date date,
  actual_completion_date date,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);
create index if not exists crm_factory_prod_updates_item_idx
  on public.crm_factory_production_updates(order_item_id,created_at desc);
alter table public.crm_factory_production_updates enable row level security;

drop policy if exists crm_factory_prod_updates_read on public.crm_factory_production_updates;
create policy crm_factory_prod_updates_read on public.crm_factory_production_updates
for select to authenticated
using (
  (select private.crm_current_role())='admin'
  or (
    (select private.crm_current_role())='factory'
    and factory_id=(select private.crm_current_factory_id())
  )
  or (
    (select private.crm_current_role())='sales'
    and exists(select 1 from public.crm_orders o join public.crm_order_items oi on oi.order_id=o.id
      where oi.id=crm_factory_production_updates.order_item_id and o.owner_id=(select auth.uid()))
  )
);

revoke all on public.crm_factory_production_updates from public,anon;
grant select on public.crm_factory_production_updates to authenticated;

create or replace function public.crm_assign_order_item_factory(p_order_item_id uuid,p_factory_id uuid)
returns uuid
language plpgsql
security invoker
set search_path=''
as $function$
declare v_item public.crm_order_items%rowtype;
begin
  if (select auth.uid()) is null or coalesce((select private.crm_current_role()),'') <> 'admin' then
    raise exception 'Only administrators can assign production factories';
  end if;
  if not exists(select 1 from public.crm_factories f where f.id=p_factory_id and f.status='active') then
    raise exception 'Selected factory is not active';
  end if;
  select * into v_item from public.crm_order_items where id=p_order_item_id for update;
  if not found then raise exception 'Order item not found'; end if;
  update public.crm_order_items set factory_id=p_factory_id where id=p_order_item_id;
  return p_order_item_id;
end;
$function$;
revoke all on function public.crm_assign_order_item_factory(uuid,uuid) from public;
grant execute on function public.crm_assign_order_item_factory(uuid,uuid) to authenticated;

create or replace function public.crm_add_factory_production_update(
 p_order_item_id uuid,p_update_type text,p_description text,
 p_planned_completion_date date default null,p_actual_completion_date date default null
)
returns uuid
language plpgsql
security definer
set search_path=''
as $function$
declare v_item public.crm_order_items%rowtype; v_factory_id uuid; v_update_id uuid;
begin
 if (select auth.uid()) is null or coalesce((select private.crm_current_role()),'') <> 'factory' then
   raise exception 'Only factory users can submit production updates';
 end if;
 v_factory_id := (select private.crm_current_factory_id());
 if v_factory_id is null then raise exception 'Factory account is not linked to a factory'; end if;
 if p_update_type not in ('progress','quality','issue','completion') then raise exception 'Invalid production update type'; end if;
 if p_description is null or length(trim(p_description)) not between 1 and 4000 then raise exception 'Production description is required';
 end if;
 select * into v_item from public.crm_order_items where id=p_order_item_id and factory_id=v_factory_id for update;
 if not found then raise exception 'This production item is not assigned to your factory'; end if;
 insert into public.crm_factory_production_updates(order_item_id,factory_id,update_type,description,planned_completion_date,actual_completion_date,created_by)
 values(p_order_item_id,v_factory_id,p_update_type,trim(p_description),p_planned_completion_date,p_actual_completion_date,(select auth.uid()))
 returning id into v_update_id;
 return v_update_id;
end;
$function$;
revoke all on function public.crm_add_factory_production_update(uuid,text,text,date,date) from public;
grant execute on function public.crm_add_factory_production_update(uuid,text,text,date,date) to authenticated;


-- Do not expose commercial order or item tables to factory accounts.
drop policy if exists crm_orders_factory_read on public.crm_orders;
drop policy if exists crm_order_items_factory_read on public.crm_order_items;
drop policy if exists crm_order_updates_factory_read on public.crm_order_updates;
drop policy if exists crm_factory_prod_updates_read on public.crm_factory_production_updates;
create policy crm_factory_prod_updates_read on public.crm_factory_production_updates
for select to authenticated
using (
  (select private.crm_current_role())='admin'
  or ((select private.crm_current_role())='factory' and factory_id=(select private.crm_current_factory_id()))
  or ((select private.crm_current_role())='sales' and exists(
    select 1 from public.crm_orders o join public.crm_order_items oi on oi.order_id=o.id
    where oi.id=crm_factory_production_updates.order_item_id and o.owner_id=(select auth.uid())
  ))
);

create or replace function public.crm_factory_get_workbench()
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare v_factory uuid; v_result jsonb;
begin
 if (select auth.uid()) is null or coalesce((select private.crm_current_role()),'') <> 'factory' then
   raise exception 'Factory account required';
 end if;
 v_factory := (select private.crm_current_factory_id());
 if v_factory is null then raise exception 'Factory account is not linked to a factory'; end if;
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',oi.id,'order_id',o.id,'order_no',o.order_no,'status',o.status,
   'expected_delivery_date',o.expected_delivery_date,'delivery_progress',o.delivery_progress,
   'line_no',oi.line_no,'model_code',oi.model_code,'product_name',oi.product_name,
   'description',oi.description,'quantity',oi.quantity,'packing_quantity',oi.packing_quantity,
   'production_updates',coalesce((
      select jsonb_agg(jsonb_build_object('id',u.id,'update_type',u.update_type,'description',u.description,
        'planned_completion_date',u.planned_completion_date,'actual_completion_date',u.actual_completion_date,'created_at',u.created_at)
        order by u.created_at desc)
      from public.crm_factory_production_updates u where u.order_item_id=oi.id
   ),'[]'::jsonb)
 ) order by o.expected_delivery_date nulls last,o.order_no,oi.line_no),'[]'::jsonb)
 into v_result
 from public.crm_order_items oi
 join public.crm_orders o on o.id=oi.order_id
 where oi.factory_id=v_factory;
 return v_result;
end;
$function$;
revoke all on function public.crm_factory_get_workbench() from public;
grant execute on function public.crm_factory_get_workbench() to authenticated;


-- Factory assignment is an administrator-only commercial/operational control.
-- Sales may create order lines through quote conversion, but cannot reassign or delete them directly.
drop policy if exists crm_order_items_update on public.crm_order_items;
create policy crm_order_items_update on public.crm_order_items
for update to authenticated
using ((select private.crm_current_role())='admin')
with check ((select private.crm_current_role())='admin');

drop policy if exists crm_order_items_delete on public.crm_order_items;
create policy crm_order_items_delete on public.crm_order_items
for delete to authenticated
using ((select private.crm_current_role())='admin');
