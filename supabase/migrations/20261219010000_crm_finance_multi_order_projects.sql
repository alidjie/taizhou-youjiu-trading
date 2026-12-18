-- Multi-order finance projects: one project can group many orders,
-- while each order remains assigned to at most one finance project.
begin;

create table if not exists public.crm_finance_project_orders (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.crm_finance_projects(id) on delete restrict,
  order_id uuid not null references public.crm_orders(id) on delete restrict,
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id),
  constraint crm_finance_project_orders_project_order_key unique (project_id, order_id),
  constraint crm_finance_project_orders_order_key unique (order_id)
);

create index if not exists crm_finance_project_orders_project_idx
  on public.crm_finance_project_orders(project_id);

-- Preserve every existing project/order association before removing the old
-- one-order-per-project restriction.
insert into public.crm_finance_project_orders(project_id, order_id, created_by)
select p.id, p.order_id, p.created_by
from public.crm_finance_projects p
where p.order_id is not null
on conflict (order_id) do nothing;

drop index if exists public.crm_finance_projects_order_unique;

alter table public.crm_finance_project_orders enable row level security;

drop policy if exists crm_finance_project_orders_read on public.crm_finance_project_orders;
create policy crm_finance_project_orders_read
on public.crm_finance_project_orders
for select to authenticated
using (
  (select private.crm_current_role()) in ('admin','finance')
  or (
    (select private.crm_current_role()) = 'sales'
    and exists (
      select 1 from public.crm_finance_projects p
      where p.id = project_id and p.owner_id = (select auth.uid())
    )
  )
);

drop policy if exists crm_finance_project_orders_write on public.crm_finance_project_orders;
create policy crm_finance_project_orders_write
on public.crm_finance_project_orders
for all to authenticated
using ((select private.crm_current_role()) in ('admin','finance'))
with check ((select private.crm_current_role()) in ('admin','finance'));

revoke all on public.crm_finance_project_orders from anon;
grant select, insert, update, delete on public.crm_finance_project_orders to authenticated;

create or replace function public.crm_finance_set_project_orders(
  p_project_id uuid,
  p_order_ids uuid[]
) returns void
language plpgsql
security invoker
set search_path = public, private
as $$
declare
  v_role text := coalesce(private.crm_current_role(), '');
  v_order_count integer;
  v_distinct_count integer;
begin
  if auth.uid() is null or v_role not in ('admin','finance') then
    raise exception 'Finance project management permission required';
  end if;
  if p_project_id is null then
    raise exception 'Project ID is required';
  end if;

  select count(*), count(distinct x)
    into v_order_count, v_distinct_count
  from unnest(coalesce(p_order_ids, array[]::uuid[])) as x
  where x is not null;

  if v_order_count <> v_distinct_count then
    raise exception 'Duplicate order IDs are not allowed';
  end if;

  if exists (
    select 1
    from unnest(coalesce(p_order_ids, array[]::uuid[])) as x
    left join public.crm_orders o on o.id = x
    where x is not null and o.id is null
  ) then
    raise exception 'One or more selected orders do not exist';
  end if;

  -- Lock the project and ensure it exists before replacing its order links.
  perform 1 from public.crm_finance_projects where id = p_project_id for update;
  if not found then
    raise exception 'Finance project not found';
  end if;

  delete from public.crm_finance_project_orders
  where project_id = p_project_id;

  insert into public.crm_finance_project_orders(project_id, order_id, created_by)
  select p_project_id, x, auth.uid()
  from unnest(coalesce(p_order_ids, array[]::uuid[])) as x
  where x is not null;

  -- Keep the legacy single-order field populated with the first selected order
  -- for older screens/integrations; all new reporting uses the junction table.
  update public.crm_finance_projects
  set order_id = (coalesce(p_order_ids, array[]::uuid[]))[1],
      updated_at = now()
  where id = p_project_id;
end;
$$;

revoke all on function public.crm_finance_set_project_orders(uuid, uuid[]) from public, anon;
grant execute on function public.crm_finance_set_project_orders(uuid, uuid[]) to authenticated;

-- Keep payable/expense records from pointing to an unrelated order and project.
create or replace function private.crm_finance_validate_project_order_link()
returns trigger
language plpgsql
security invoker
set search_path = public, private
as $$
begin
  if new.project_id is not null and new.order_id is not null
     and not exists (
       select 1
       from public.crm_finance_project_orders po
       where po.project_id = new.project_id and po.order_id = new.order_id
     ) then
    raise exception 'Selected order is not linked to the selected finance project';
  end if;
  return new;
end;
$$;

drop trigger if exists crm_finance_payables_project_order_guard on public.crm_finance_payables;
create trigger crm_finance_payables_project_order_guard
before insert or update of project_id, order_id on public.crm_finance_payables
for each row execute function private.crm_finance_validate_project_order_link();

drop trigger if exists crm_finance_expenses_project_order_guard on public.crm_finance_expenses;
create trigger crm_finance_expenses_project_order_guard
before insert or update of project_id, order_id on public.crm_finance_expenses
for each row execute function private.crm_finance_validate_project_order_link();

-- Order profitability remains order-scoped. Project-only costs are included
-- in an order report only when the project has exactly one linked order;
-- multi-order shared costs stay at project level to avoid multiplying them.
create or replace view public.crm_finance_order_profit_report as
select
  o.id as order_id,
  o.order_no,
  o.owner_id,
  (o.buyer_snapshot ->> 'company_name') as customer_name,
  p.id as project_id,
  p.project_code,
  coalesce(p.estimated_revenue_cny, o.total_cny, 0)::numeric(16,2) as expected_revenue_cny,
  p.estimated_cost_cny as expected_cost_cny,
  case when p.estimated_cost_cny is null then null::numeric
       else (coalesce(p.estimated_revenue_cny, o.total_cny, 0) - p.estimated_cost_cny)::numeric(16,2)
  end as expected_profit_cny,
  coalesce(o.total_cny, 0)::numeric(16,2) as actual_revenue_cny,
  (coalesce(ap.payable_cost_cny,0) + coalesce(ex.expense_cost_cny,0))::numeric(16,2) as actual_cost_cny,
  (coalesce(o.total_cny,0) - coalesce(ap.payable_cost_cny,0) - coalesce(ex.expense_cost_cny,0))::numeric(16,2) as actual_profit_cny,
  coalesce(ap.fx_gain_loss_cny,0)::numeric(16,2) as payable_fx_gain_loss_cny,
  coalesce(rx.fx_gain_loss_cny,0)::numeric(16,2) as customer_fx_gain_loss_cny,
  (coalesce(o.total_cny,0) - coalesce(ap.payable_cost_cny,0) - coalesce(ex.expense_cost_cny,0)
    + coalesce(ap.fx_gain_loss_cny,0) + coalesce(rx.fx_gain_loss_cny,0))::numeric(16,2) as actual_profit_after_fx_cny
from public.crm_orders o
left join public.crm_finance_project_orders po on po.order_id = o.id
left join public.crm_finance_projects p on p.id = po.project_id
left join lateral (
  select
    sum(case when pay.status = any(array['approved','partially_paid','paid'])
      then coalesce(pay.amount_cny_snapshot, pay.amount * coalesce(pay.fx_rate_to_cny,1)) else 0 end) as payable_cost_cny,
    sum(case when pay.status = any(array['partially_paid','paid'])
      then (coalesce(pay.amount_cny_snapshot, pay.amount * coalesce(pay.fx_rate_to_cny,1))
        * least(pay.paid_amount,pay.amount) / nullif(pay.amount,0))
        - coalesce((select sum(pp.amount_cny_snapshot) from public.crm_finance_payable_payments pp where pp.payable_id=pay.id),0)
      else 0 end) as fx_gain_loss_cny
  from public.crm_finance_payables pay
  where pay.order_id = o.id
     or (p.id is not null and pay.project_id = p.id and pay.order_id is null
         and (select count(*) from public.crm_finance_project_orders pox where pox.project_id=p.id)=1)
) ap on true
left join lateral (
  select sum(e.amount_cny) as expense_cost_cny
  from public.crm_finance_expenses e
  where e.status = any(array['approved','paid'])
    and (e.order_id = o.id
      or (p.id is not null and e.project_id = p.id and e.order_id is null
          and (select count(*) from public.crm_finance_project_orders pox where pox.project_id=p.id)=1))
) ex on true
left join lateral (
  select sum(a.amount_cny_snapshot - (pmt.amount_cny_snapshot * a.allocated_amount / nullif(pmt.amount,0))) as fx_gain_loss_cny
  from public.crm_finance_receipt_allocations a
  join public.crm_finance_receipt_batches b on b.id=a.batch_id and b.status='verified'
  join public.crm_order_payments pmt on pmt.id=a.order_payment_id
  where pmt.order_id=o.id
) rx on true;

create or replace view public.crm_finance_project_profit_report as
select
  p.id as project_id,
  p.project_code,
  p.project_name,
  p.project_type,
  p.status,
  coalesce(p.estimated_revenue_cny, ord.revenue_cny, 0)::numeric(16,2) as expected_revenue_cny,
  p.estimated_cost_cny as expected_cost_cny,
  case when p.estimated_cost_cny is null then null::numeric
       else (coalesce(p.estimated_revenue_cny, ord.revenue_cny, 0)-p.estimated_cost_cny)::numeric(16,2)
  end as expected_profit_cny,
  coalesce(ord.revenue_cny,0)::numeric(16,2) as actual_revenue_cny,
  (coalesce(ap.payable_cost_cny,0)+coalesce(ex.expense_cost_cny,0))::numeric(16,2) as actual_cost_cny,
  (coalesce(ord.revenue_cny,0)-coalesce(ap.payable_cost_cny,0)-coalesce(ex.expense_cost_cny,0))::numeric(16,2) as actual_profit_cny,
  coalesce(ap.fx_gain_loss_cny,0)::numeric(16,2) as payable_fx_gain_loss_cny,
  coalesce(rx.fx_gain_loss_cny,0)::numeric(16,2) as customer_fx_gain_loss_cny,
  (coalesce(ord.revenue_cny,0)-coalesce(ap.payable_cost_cny,0)-coalesce(ex.expense_cost_cny,0)
    +coalesce(ap.fx_gain_loss_cny,0)+coalesce(rx.fx_gain_loss_cny,0))::numeric(16,2) as actual_profit_after_fx_cny
from public.crm_finance_projects p
left join lateral (
  select sum(o.total_cny) as revenue_cny
  from public.crm_finance_project_orders po
  join public.crm_orders o on o.id=po.order_id
  where po.project_id=p.id
) ord on true
left join lateral (
  select
    sum(case when pay.status = any(array['approved','partially_paid','paid'])
      then coalesce(pay.amount_cny_snapshot,pay.amount*coalesce(pay.fx_rate_to_cny,1)) else 0 end) as payable_cost_cny,
    sum(case when pay.status = any(array['partially_paid','paid'])
      then (coalesce(pay.amount_cny_snapshot,pay.amount*coalesce(pay.fx_rate_to_cny,1))
        * least(pay.paid_amount,pay.amount) / nullif(pay.amount,0))
        - coalesce((select sum(pp.amount_cny_snapshot) from public.crm_finance_payable_payments pp where pp.payable_id=pay.id),0)
      else 0 end) as fx_gain_loss_cny
  from public.crm_finance_payables pay
  where pay.project_id=p.id
     or pay.order_id in (select po.order_id from public.crm_finance_project_orders po where po.project_id=p.id)
) ap on true
left join lateral (
  select sum(e.amount_cny) as expense_cost_cny
  from public.crm_finance_expenses e
  where e.status=any(array['approved','paid'])
    and (e.project_id=p.id
      or e.order_id in (select po.order_id from public.crm_finance_project_orders po where po.project_id=p.id))
) ex on true
left join lateral (
  select sum(a.amount_cny_snapshot - (pmt.amount_cny_snapshot*a.allocated_amount/nullif(pmt.amount,0))) as fx_gain_loss_cny
  from public.crm_finance_receipt_allocations a
  join public.crm_finance_receipt_batches b on b.id=a.batch_id and b.status='verified'
  join public.crm_order_payments pmt on pmt.id=a.order_payment_id
  where pmt.order_id in (select po.order_id from public.crm_finance_project_orders po where po.project_id=p.id)
) rx on true;

create or replace view public.crm_finance_fx_profit_report as
select
  'supplier_payment'::text as source_type,
  pp.id as transaction_id,
  coalesce(pay.project_id, po.project_id) as project_id,
  pay.order_id,
  pay.supplier_name,
  pp.currency,
  pp.amount,
  pp.fx_rate_to_cny,
  pp.amount_cny_snapshot,
  ((pay.amount_cny_snapshot*pp.amount/nullif(pay.amount,0))-pp.amount_cny_snapshot)::numeric(16,2) as fx_gain_loss_cny,
  pp.paid_date as transaction_date
from public.crm_finance_payable_payments pp
join public.crm_finance_payables pay on pay.id=pp.payable_id
left join public.crm_finance_project_orders po on po.order_id=pay.order_id
union all
select
  'customer_receipt'::text as source_type,
  a.id as transaction_id,
  po.project_id,
  o.id as order_id,
  'Customer receipt'::text as supplier_name,
  b.currency,
  a.allocated_amount as amount,
  b.fx_rate_to_cny,
  a.amount_cny_snapshot,
  (a.amount_cny_snapshot-(pmt.amount_cny_snapshot*a.allocated_amount/nullif(pmt.amount,0)))::numeric(16,2) as fx_gain_loss_cny,
  coalesce(b.payer_date,b.created_at::date) as transaction_date
from public.crm_finance_receipt_allocations a
join public.crm_finance_receipt_batches b on b.id=a.batch_id and b.status='verified'
join public.crm_order_payments pmt on pmt.id=a.order_payment_id
join public.crm_orders o on o.id=pmt.order_id
left join public.crm_finance_project_orders po on po.order_id=o.id;

commit;
