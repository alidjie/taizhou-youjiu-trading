-- Configurable deposit/balance milestones per order and currency.
create table if not exists public.crm_order_payment_plan (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.crm_orders(id) on delete restrict,
  stage text not null check (stage in ('deposit','balance','other')),
  currency text not null check (currency in ('USD','CNY')),
  percentage numeric(5,2) not null check (percentage > 0 and percentage <= 100),
  planned_amount numeric(14,2) not null check (planned_amount > 0),
  due_date date,
  notes text,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(order_id,currency,stage)
);

create index if not exists crm_order_payment_plan_order_idx
  on public.crm_order_payment_plan(order_id,currency,due_date);

alter table public.crm_order_payment_plan enable row level security;

drop policy if exists crm_order_payment_plan_read on public.crm_order_payment_plan;
create policy crm_order_payment_plan_read on public.crm_order_payment_plan
for select to authenticated
using (
  exists (
    select 1 from public.crm_orders o
    where o.id = crm_order_payment_plan.order_id
      and (
        (select private.crm_current_role()) = 'admin'
        or (o.owner_id = (select auth.uid()) and (select private.crm_current_role()) = 'sales')
      )
  )
);

drop policy if exists crm_order_payment_plan_insert on public.crm_order_payment_plan;
create policy crm_order_payment_plan_insert on public.crm_order_payment_plan
for insert to authenticated
with check (
  created_by = (select auth.uid())
  and exists (
    select 1 from public.crm_orders o
    where o.id = crm_order_payment_plan.order_id
      and (
        (select private.crm_current_role()) = 'admin'
        or (o.owner_id = (select auth.uid()) and (select private.crm_current_role()) = 'sales')
      )
  )
);

drop policy if exists crm_order_payment_plan_update on public.crm_order_payment_plan;
create policy crm_order_payment_plan_update on public.crm_order_payment_plan
for update to authenticated
using (
  exists (
    select 1 from public.crm_orders o
    where o.id = crm_order_payment_plan.order_id
      and (
        (select private.crm_current_role()) = 'admin'
        or (o.owner_id = (select auth.uid()) and (select private.crm_current_role()) = 'sales')
      )
  )
)
with check (
  exists (
    select 1 from public.crm_orders o
    where o.id = crm_order_payment_plan.order_id
      and (
        (select private.crm_current_role()) = 'admin'
        or (o.owner_id = (select auth.uid()) and (select private.crm_current_role()) = 'sales')
      )
  )
);

revoke all on public.crm_order_payment_plan from anon;
grant select,insert,update on public.crm_order_payment_plan to authenticated;

create or replace function public.crm_upsert_order_payment_plan(
  p_order_id uuid,
  p_plan jsonb
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_order public.crm_orders%rowtype;
  v_item jsonb;
  v_currency text;
  v_stage text;
  v_percentage numeric(5,2);
  v_total numeric(14,2);
  v_amount numeric(14,2);
  v_count integer := 0;
  v_id uuid;
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null or coalesce((select private.crm_current_role()), '') not in ('admin','sales') then
    raise exception 'Not authorized to manage order payment plans';
  end if;
  if p_plan is null or jsonb_typeof(p_plan) <> 'array' or jsonb_array_length(p_plan) = 0 then
    raise exception 'Payment plan must contain at least one milestone';
  end if;

  select * into v_order from public.crm_orders where id = p_order_id for update;
  if not found then raise exception 'Order not found or access denied'; end if;

  for v_item in select value from jsonb_array_elements(p_plan)
  loop
    v_currency := upper(coalesce(v_item->>'currency',''));
    v_stage := lower(coalesce(v_item->>'stage',''));
    v_percentage := (v_item->>'percentage')::numeric;
    if v_currency not in ('USD','CNY') or v_stage not in ('deposit','balance','other') then
      raise exception 'Invalid payment plan currency or stage';
    end if;
    if v_percentage is null or v_percentage <= 0 or v_percentage > 100 then
      raise exception 'Payment plan percentage must be greater than 0 and no more than 100';
    end if;

    if (
      select count(*) from jsonb_array_elements(p_plan) x
      where upper(coalesce(x->>'currency','')) = v_currency
        and lower(coalesce(x->>'stage','')) = v_stage
    ) > 1 then
      raise exception 'A payment stage can appear only once per currency in one plan update';
    end if;

    if coalesce((
      select sum(percentage) from public.crm_order_payment_plan
      where order_id = p_order_id and currency = v_currency and stage <> v_stage
    ),0) + v_percentage > 100 then
      raise exception 'Payment plan percentages cannot exceed 100%% across all stages for a currency';
    end if;

    v_total := case when v_currency = 'USD' then v_order.total_usd else v_order.total_cny end;
    if v_total <= 0 then raise exception 'Order has no total amount in %', v_currency; end if;
    v_amount := round(v_total * v_percentage / 100,2);

    insert into public.crm_order_payment_plan(
      order_id,stage,currency,percentage,planned_amount,due_date,notes,created_by
    ) values (
      p_order_id,v_stage,v_currency,v_percentage,v_amount,
      nullif(v_item->>'due_date','')::date,
      nullif(trim(v_item->>'notes'),''),
      v_user_id
    )
    on conflict(order_id,currency,stage) do update
    set percentage=excluded.percentage,
        planned_amount=excluded.planned_amount,
        due_date=excluded.due_date,
        notes=excluded.notes,
        updated_at=now()
    where not exists (
      select 1 from public.crm_order_payments pay
      where pay.order_id=p_order_id
        and pay.currency=v_currency
        and pay.stage=v_stage
        and pay.status='received'
    )
    returning id into v_id;

    if v_id is null then
      raise exception 'Cannot change the % % payment milestone after a receipt has been confirmed',v_currency,v_stage;
    end if;
    v_count := v_count + 1;
    v_id := null;
  end loop;

  return v_count;
end;
$function$;

revoke all on function public.crm_upsert_order_payment_plan(uuid,jsonb) from public;
grant execute on function public.crm_upsert_order_payment_plan(uuid,jsonb) to authenticated;
