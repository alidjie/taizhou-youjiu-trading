-- Customer-visible payment ledger for the Track Order portal.
-- Each row is a payment milestone; customer-facing API exposes only safe fields.
begin;

-- Separate customer-visible delivery updates from internal CRM notes.
alter table public.crm_order_updates
  add column if not exists customer_visible boolean not null default false;

create table if not exists public.crm_order_payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.crm_orders(id) on delete cascade,
  payment_type text not null default 'other' check (payment_type in ('deposit','balance','other')),
  amount numeric(14,2) not null check (amount > 0),
  currency text not null default 'USD' check (currency in ('USD','CNY')),
  status text not null default 'pending' check (status in ('pending','received','overdue','cancelled')),
  due_date date,
  received_date date,
  reference text,
  customer_visible_note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists crm_order_payments_order_idx
  on public.crm_order_payments(order_id, due_date, created_at);

alter table public.crm_order_payments enable row level security;

drop policy if exists crm_order_payments_read on public.crm_order_payments;
create policy crm_order_payments_read
  on public.crm_order_payments for select to authenticated
  using (exists (
    select 1 from public.crm_orders o
    where o.id = crm_order_payments.order_id
      and ((select private.crm_current_role()) = 'admin'
        or ((select private.crm_current_role()) = 'sales' and o.owner_id = (select auth.uid()))
      )
  ));

drop policy if exists crm_order_payments_insert on public.crm_order_payments;
create policy crm_order_payments_insert
  on public.crm_order_payments for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.crm_orders o
      where o.id = crm_order_payments.order_id
        and ((select private.crm_current_role()) = 'admin'
          or ((select private.crm_current_role()) = 'sales' and o.owner_id = (select auth.uid()))
        )
    )
  );

drop policy if exists crm_order_payments_update on public.crm_order_payments;
create policy crm_order_payments_update
  on public.crm_order_payments for update to authenticated
  using (exists (
    select 1 from public.crm_orders o
    where o.id = crm_order_payments.order_id
      and ((select private.crm_current_role()) = 'admin'
        or ((select private.crm_current_role()) = 'sales' and o.owner_id = (select auth.uid()))
      )
  ))
  with check (exists (
    select 1 from public.crm_orders o
    where o.id = crm_order_payments.order_id
      and ((select private.crm_current_role()) = 'admin'
        or ((select private.crm_current_role()) = 'sales' and o.owner_id = (select auth.uid()))
      )
  ));

drop policy if exists crm_order_payments_delete on public.crm_order_payments;
create policy crm_order_payments_delete
  on public.crm_order_payments for delete to authenticated
  using ((select private.crm_current_role()) = 'admin');

commit;
