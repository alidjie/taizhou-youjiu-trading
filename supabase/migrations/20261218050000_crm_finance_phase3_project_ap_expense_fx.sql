-- YOUJIU CRM Finance Phase 3: project, supplier payable, export expense and FX foundations.
-- Profit reporting base currency is CNY. Original transaction amounts and FX snapshots are retained.

create table if not exists public.crm_finance_projects (
  id uuid primary key default gen_random_uuid(),
  project_code text not null unique,
  project_name text not null,
  project_type text not null check (project_type in ('trade','ckd_skd')),
  customer_id uuid references public.crm_customers(id) on delete set null,
  order_id uuid references public.crm_orders(id) on delete set null,
  country text,
  status text not null default 'planning' check (status in ('planning','active','on_hold','completed','cancelled')),
  owner_id uuid references auth.users(id) on delete set null,
  budget_cny numeric(16,2) check (budget_cny is null or budget_cny >= 0),
  description text,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists crm_finance_projects_order_idx on public.crm_finance_projects(order_id);
create index if not exists crm_finance_projects_owner_idx on public.crm_finance_projects(owner_id,status);

create table if not exists public.crm_finance_payables (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.crm_finance_projects(id) on delete restrict,
  order_id uuid references public.crm_orders(id) on delete restrict,
  supplier_name text not null,
  supplier_invoice_no text,
  payment_label text not null,
  amount numeric(16,2) not null check (amount > 0),
  currency text not null check (currency in ('USD','CNY','EUR','PKR','AED')),
  amount_cny_snapshot numeric(16,2) check (amount_cny_snapshot is null or amount_cny_snapshot >= 0),
  fx_rate_to_cny numeric(18,8) check (fx_rate_to_cny is null or fx_rate_to_cny > 0),
  fx_rate_date date,
  due_date date,
  paid_amount numeric(16,2) not null default 0 check (paid_amount >= 0 and paid_amount <= amount),
  status text not null default 'planned' check (status in ('planned','pending_approval','approved','partially_paid','paid','rejected','cancelled')),
  payment_method text,
  payment_reference text,
  proof_url text,
  notes text,
  created_by uuid not null default auth.uid() references auth.users(id),
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint crm_finance_payables_scope_chk check (project_id is not null or order_id is not null)
);

create index if not exists crm_finance_payables_project_idx on public.crm_finance_payables(project_id,status,due_date);
create index if not exists crm_finance_payables_order_idx on public.crm_finance_payables(order_id,status,due_date);
create index if not exists crm_finance_payables_supplier_idx on public.crm_finance_payables(supplier_name);

create table if not exists public.crm_finance_expenses (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.crm_finance_projects(id) on delete restrict,
  order_id uuid references public.crm_orders(id) on delete restrict,
  expense_category text not null check (expense_category in ('domestic_transport','packing','inspection','customs','port_charges','ocean_freight','insurance','bank_fee','commission','local_assembly','local_logistics','travel','marketing','other')),
  description text not null,
  vendor_name text,
  expense_date date not null default current_date,
  amount numeric(16,2) not null check (amount > 0),
  currency text not null check (currency in ('USD','CNY','EUR','PKR','AED')),
  fx_rate_to_cny numeric(18,8) not null check (fx_rate_to_cny > 0),
  fx_rate_date date not null,
  amount_cny numeric(16,2) generated always as (round(amount * fx_rate_to_cny, 2)) stored,
  invoice_reference text,
  proof_url text,
  status text not null default 'submitted' check (status in ('submitted','approved','rejected','paid')),
  notes text,
  created_by uuid not null default auth.uid() references auth.users(id),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint crm_finance_expenses_scope_chk check (project_id is not null or order_id is not null)
);

create index if not exists crm_finance_expenses_project_idx on public.crm_finance_expenses(project_id,expense_date);
create index if not exists crm_finance_expenses_order_idx on public.crm_finance_expenses(order_id,expense_date);
create index if not exists crm_finance_expenses_status_idx on public.crm_finance_expenses(status,expense_date);

create table if not exists public.crm_finance_fx_rates (
  id uuid primary key default gen_random_uuid(),
  currency text not null check (currency in ('USD','CNY','EUR','PKR','AED')),
  rate_to_cny numeric(18,8) not null check (rate_to_cny > 0),
  effective_date date not null,
  source text not null default 'manual',
  notes text,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  unique(currency,effective_date)
);

create index if not exists crm_finance_fx_rates_date_idx on public.crm_finance_fx_rates(currency,effective_date desc);

alter table public.crm_finance_projects enable row level security;
alter table public.crm_finance_payables enable row level security;
alter table public.crm_finance_expenses enable row level security;
alter table public.crm_finance_fx_rates enable row level security;

drop policy if exists crm_finance_projects_read on public.crm_finance_projects;
create policy crm_finance_projects_read on public.crm_finance_projects
for select to authenticated
using (
  (select private.crm_current_role()) in ('admin','finance')
  or ((select private.crm_current_role()) = 'sales' and owner_id = (select auth.uid()))
);

drop policy if exists crm_finance_projects_write on public.crm_finance_projects;
create policy crm_finance_projects_write on public.crm_finance_projects
for all to authenticated
using ((select private.crm_current_role()) in ('admin','finance'))
with check ((select private.crm_current_role()) in ('admin','finance'));

drop policy if exists crm_finance_payables_read on public.crm_finance_payables;
create policy crm_finance_payables_read on public.crm_finance_payables
for select to authenticated
using ((select private.crm_current_role()) in ('admin','finance'));

drop policy if exists crm_finance_payables_write on public.crm_finance_payables;
create policy crm_finance_payables_write on public.crm_finance_payables
for all to authenticated
using ((select private.crm_current_role()) in ('admin','finance'))
with check ((select private.crm_current_role()) in ('admin','finance'));

drop policy if exists crm_finance_expenses_read on public.crm_finance_expenses;
create policy crm_finance_expenses_read on public.crm_finance_expenses
for select to authenticated
using ((select private.crm_current_role()) in ('admin','finance'));

drop policy if exists crm_finance_expenses_write on public.crm_finance_expenses;
create policy crm_finance_expenses_write on public.crm_finance_expenses
for all to authenticated
using ((select private.crm_current_role()) in ('admin','finance'))
with check ((select private.crm_current_role()) in ('admin','finance'));

drop policy if exists crm_finance_fx_rates_read on public.crm_finance_fx_rates;
create policy crm_finance_fx_rates_read on public.crm_finance_fx_rates
for select to authenticated
using ((select private.crm_current_role()) in ('admin','finance'));

drop policy if exists crm_finance_fx_rates_write on public.crm_finance_fx_rates;
create policy crm_finance_fx_rates_write on public.crm_finance_fx_rates
for all to authenticated
using ((select private.crm_current_role()) in ('admin','finance'))
with check ((select private.crm_current_role()) in ('admin','finance'));

revoke all on public.crm_finance_projects, public.crm_finance_payables, public.crm_finance_expenses, public.crm_finance_fx_rates from anon, public;
grant select, insert, update, delete on public.crm_finance_projects, public.crm_finance_payables, public.crm_finance_expenses, public.crm_finance_fx_rates to authenticated;

comment on table public.crm_finance_projects is 'Trade and CKD/SKD project cost/profit accounting units; CNY is the management base currency.';
comment on table public.crm_finance_payables is 'Supplier and project payable commitments with original currency and optional CNY FX snapshot.';
comment on table public.crm_finance_expenses is 'Export, logistics, bank and CKD/SKD local project expenses with immutable transaction FX snapshot.';
comment on table public.crm_finance_fx_rates is 'Manual, dated currency-to-CNY reference rates; actual transactions retain their own FX snapshot.';
