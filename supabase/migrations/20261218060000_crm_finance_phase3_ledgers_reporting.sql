-- YOUJIU CRM Finance Phase 3 completion: multi-allocation receipts, supplier disbursements and CNY reporting.
-- CNY is the management base currency. Original currencies and transaction-date FX snapshots are retained.

alter table public.crm_finance_projects
  add column if not exists estimated_revenue_cny numeric(16,2) check (estimated_revenue_cny is null or estimated_revenue_cny >= 0),
  add column if not exists estimated_cost_cny numeric(16,2) check (estimated_cost_cny is null or estimated_cost_cny >= 0);

alter table public.crm_order_payments
  add column if not exists fx_rate_to_cny numeric(18,8),
  add column if not exists amount_cny_snapshot numeric(16,2);

update public.crm_order_payments
set fx_rate_to_cny = case when currency = 'CNY' then 1 else null end,
    amount_cny_snapshot = case when currency = 'CNY' then amount else null end
where fx_rate_to_cny is null or amount_cny_snapshot is null;

create unique index if not exists crm_finance_projects_order_unique
  on public.crm_finance_projects(order_id) where order_id is not null;

create or replace function private.crm_finance_project_order_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare v_project_order_id uuid;
begin
  if new.project_id is not null and new.order_id is not null then
    select order_id into v_project_order_id from public.crm_finance_projects where id=new.project_id;
    if v_project_order_id is not null and v_project_order_id <> new.order_id then
      raise exception 'Cost record order must match the linked finance project order';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists crm_finance_payables_project_order_guard on public.crm_finance_payables;
create trigger crm_finance_payables_project_order_guard
before insert or update on public.crm_finance_payables
for each row execute function private.crm_finance_project_order_guard();
drop trigger if exists crm_finance_expenses_project_order_guard on public.crm_finance_expenses;
create trigger crm_finance_expenses_project_order_guard
before insert or update on public.crm_finance_expenses
for each row execute function private.crm_finance_project_order_guard();
revoke all on function private.crm_finance_project_order_guard() from public,anon,authenticated;

-- One supplier payable may be settled through several actual bank transfers.
create table if not exists public.crm_finance_payable_payments (
  id uuid primary key default gen_random_uuid(),
  payable_id uuid not null references public.crm_finance_payables(id) on delete restrict,
  amount numeric(16,2) not null check (amount > 0),
  currency text not null check (currency in ('USD','CNY','EUR','PKR','AED')),
  fx_rate_to_cny numeric(18,8) not null check (fx_rate_to_cny > 0),
  amount_cny_snapshot numeric(16,2) generated always as (round(amount * fx_rate_to_cny,2)) stored,
  paid_date date not null default current_date,
  payment_method text not null default 'bank_transfer',
  bank_reference text,
  proof_url text,
  notes text,
  paid_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.crm_finance_payables drop constraint if exists crm_finance_payables_cny_rate_chk;
alter table public.crm_finance_payables add constraint crm_finance_payables_cny_rate_chk check (currency <> 'CNY' or fx_rate_to_cny = 1);

create index if not exists crm_finance_payable_payments_payable_idx
  on public.crm_finance_payable_payments(payable_id,paid_date desc);

-- A single customer remittance can be allocated to multiple receivable milestones,
-- including milestones belonging to more than one order for the same customer.
create table if not exists public.crm_finance_receipt_batches (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.crm_customers(id) on delete restrict,
  remittance_amount numeric(16,2) not null check (remittance_amount > 0),
  received_amount numeric(16,2) not null check (received_amount > 0 and received_amount <= remittance_amount),
  bank_fee_amount numeric(16,2) not null default 0 check (bank_fee_amount >= 0),
  currency text not null check (currency in ('USD','CNY')),
  fx_rate_to_cny numeric(18,8) not null check (fx_rate_to_cny > 0),
  received_amount_cny numeric(16,2) generated always as (round(received_amount * fx_rate_to_cny,2)) stored,
  payer_name text,
  payer_date date,
  bank_reference text,
  remittance_reference text,
  payment_method text not null default 'bank_transfer',
  proof_url text,
  status text not null default 'submitted' check (status in ('submitted','verified','rejected')),
  submitted_by uuid not null default auth.uid() references auth.users(id),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  rejection_reason text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (bank_fee_amount <= remittance_amount)
);
alter table public.crm_finance_receipt_batches drop constraint if exists crm_finance_receipt_batches_cny_rate_chk;
alter table public.crm_finance_receipt_batches add constraint crm_finance_receipt_batches_cny_rate_chk check (currency <> 'CNY' or fx_rate_to_cny = 1);

create index if not exists crm_finance_receipt_batches_customer_idx
  on public.crm_finance_receipt_batches(customer_id,created_at desc);
create index if not exists crm_finance_receipt_batches_status_idx
  on public.crm_finance_receipt_batches(status,created_at desc);

alter table public.crm_finance_expenses
  add column if not exists source_receipt_batch_id uuid references public.crm_finance_receipt_batches(id) on delete restrict;
create unique index if not exists crm_finance_expenses_receipt_bank_fee_unique
  on public.crm_finance_expenses(source_receipt_batch_id,order_id)
  where source_receipt_batch_id is not null;

create table if not exists public.crm_finance_receipt_allocations (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.crm_finance_receipt_batches(id) on delete restrict,
  order_payment_id uuid not null references public.crm_order_payments(id) on delete restrict,
  allocated_amount numeric(16,2) not null check (allocated_amount > 0),
  amount_cny_snapshot numeric(16,2) not null check (amount_cny_snapshot >= 0),
  created_at timestamptz not null default now(),
  unique(batch_id,order_payment_id)
);
alter table public.crm_finance_payable_payments drop constraint if exists crm_finance_payable_payments_cny_rate_chk;
alter table public.crm_finance_payable_payments add constraint crm_finance_payable_payments_cny_rate_chk check (currency <> 'CNY' or fx_rate_to_cny = 1);

create index if not exists crm_finance_receipt_allocations_payment_idx
  on public.crm_finance_receipt_allocations(order_payment_id,batch_id);

-- Role and ownership checks are repeated in triggers because table-level insert policies
-- alone cannot safely enforce cross-table customer/order consistency.
create or replace function private.crm_finance_receipt_batch_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op='INSERT' then
    if new.submitted_by <> auth.uid() or new.status <> 'submitted' then
      raise exception 'A remittance must be submitted by the current user in submitted status';
    end if;
    if private.crm_current_role()='sales' and not exists (
      select 1 from public.crm_orders o
      where o.customer_id=new.customer_id and o.owner_id=auth.uid()
    ) then
      raise exception 'Sales users may only submit remittances for customers they own';
    end if;
    return new;
  end if;
  if old.status <> 'submitted' or new.status not in ('verified','rejected')
     or new.customer_id is distinct from old.customer_id
     or new.remittance_amount is distinct from old.remittance_amount
     or new.received_amount is distinct from old.received_amount
     or new.bank_fee_amount is distinct from old.bank_fee_amount
     or new.currency is distinct from old.currency
     or new.fx_rate_to_cny is distinct from old.fx_rate_to_cny
     or new.payer_name is distinct from old.payer_name
     or new.payer_date is distinct from old.payer_date
     or new.bank_reference is distinct from old.bank_reference
     or new.remittance_reference is distinct from old.remittance_reference
     or new.payment_method is distinct from old.payment_method
     or new.proof_url is distinct from old.proof_url
     or new.submitted_by <> old.submitted_by then
    raise exception 'Remittance evidence is immutable after submission; only finance review fields may change';
  end if;
  return new;
end;
$$;
drop trigger if exists crm_finance_receipt_batch_guard_trigger on public.crm_finance_receipt_batches;
create trigger crm_finance_receipt_batch_guard_trigger
before insert or update on public.crm_finance_receipt_batches
for each row execute function private.crm_finance_receipt_batch_guard();

create or replace function private.crm_finance_receipt_allocation_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_batch public.crm_finance_receipt_batches%rowtype;
  v_payment public.crm_order_payments%rowtype;
  v_customer_id uuid;
  v_owner_id uuid;
  v_role text;
  v_allocated numeric(16,2);
  v_received numeric(16,2);
  v_open numeric(16,2);
begin
  v_role := private.crm_current_role();
  select * into v_batch from public.crm_finance_receipt_batches where id = new.batch_id;
  select * into v_payment from public.crm_order_payments where id = new.order_payment_id for update;
  if v_batch.id is null or v_payment.id is null then raise exception 'Receipt batch or receivable milestone not found'; end if;
  if v_batch.currency <> v_payment.currency then raise exception 'Receipt currency must match the receivable currency'; end if;
  if abs(new.amount_cny_snapshot - round(new.allocated_amount * v_batch.fx_rate_to_cny,2)) > 0.01 then
    raise exception 'Allocation CNY snapshot must match the remittance FX rate';
  end if;
  select customer_id, owner_id into v_customer_id, v_owner_id
  from public.crm_orders where id = v_payment.order_id;
  if v_customer_id is distinct from v_batch.customer_id then raise exception 'Allocation order customer must match the remittance customer'; end if;
  if v_role not in ('admin','finance') and not (v_role = 'sales' and v_owner_id = auth.uid() and v_batch.submitted_by = auth.uid()) then
    raise exception 'Not permitted to allocate this customer remittance';
  end if;
  if v_batch.status <> 'submitted' then raise exception 'Only submitted remittances can be allocated'; end if;
  if tg_op = 'UPDATE' then raise exception 'Receipt allocation rows are immutable'; end if;
  select coalesce(sum(allocated_amount),0) into v_allocated
  from public.crm_finance_receipt_allocations where batch_id = new.batch_id;
  if v_allocated + new.allocated_amount > v_batch.received_amount then
    raise exception 'Total allocation cannot exceed the bank amount actually received';
  end if;
  select coalesce(sum(a.allocated_amount),0) into v_received
  from public.crm_finance_receipt_allocations a
  join public.crm_finance_receipt_batches b on b.id=a.batch_id
  where a.order_payment_id=new.order_payment_id and b.status='verified';
  select coalesce(sum(a.allocated_amount),0) into v_open
  from public.crm_finance_receipt_allocations a
  join public.crm_finance_receipt_batches b on b.id=a.batch_id
  where a.order_payment_id=new.order_payment_id and b.status='submitted';
  if v_payment.status='cancelled' then raise exception 'Cannot allocate to a cancelled receivable'; end if;
  if v_received + v_open + new.allocated_amount > v_payment.amount then
    raise exception 'Allocation exceeds the remaining receivable balance';
  end if;
  return new;
end;
$$;
drop trigger if exists crm_finance_receipt_allocation_guard_trigger on public.crm_finance_receipt_allocations;
create trigger crm_finance_receipt_allocation_guard_trigger
before insert or update on public.crm_finance_receipt_allocations
for each row execute function private.crm_finance_receipt_allocation_guard();

create or replace function private.crm_finance_payable_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare v_ledger_update boolean;
begin
  v_ledger_update := coalesce(current_setting('app.crm_finance_payment_ledger',true),'off')='on';
  if new.paid_amount is distinct from old.paid_amount and not v_ledger_update then
    raise exception 'paid_amount is derived from immutable supplier payment ledger entries';
  end if;
  if new.status is distinct from old.status then
    if old.status='pending_approval' and new.status in ('approved','rejected') then
      null;
    elsif v_ledger_update and old.status in ('approved','partially_paid') and new.status in ('partially_paid','paid') then
      null;
    else
      raise exception 'Invalid supplier payable status transition';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists crm_finance_payable_guard_trigger on public.crm_finance_payables;
create trigger crm_finance_payable_guard_trigger
before update on public.crm_finance_payables
for each row execute function private.crm_finance_payable_guard();
revoke all on function private.crm_finance_payable_guard() from public,anon,authenticated;

create or replace function private.crm_finance_payable_payment_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payable public.crm_finance_payables%rowtype;
  v_paid numeric(16,2);
begin
  select * into v_payable from public.crm_finance_payables where id=new.payable_id for update;
  if v_payable.id is null then raise exception 'Supplier payable not found'; end if;
  if v_payable.status not in ('approved','partially_paid') then raise exception 'Supplier payment requires an approved payable'; end if;
  if v_payable.currency <> new.currency then raise exception 'Supplier payment currency must match the payable currency'; end if;
  select coalesce(sum(amount),0) into v_paid from public.crm_finance_payable_payments where payable_id=new.payable_id;
  if v_paid > v_payable.amount then raise exception 'Supplier payments exceed the approved payable amount'; end if;
  perform set_config('app.crm_finance_payment_ledger','on',true);
  update public.crm_finance_payables
  set paid_amount=v_paid,
      status=case when v_paid >= amount then 'paid' else 'partially_paid' end,
      updated_at=now()
  where id=new.payable_id;
  perform set_config('app.crm_finance_payment_ledger','off',true);
  return new;
end;
$$;
drop trigger if exists crm_finance_payable_payment_after_insert_trigger on public.crm_finance_payable_payments;
create trigger crm_finance_payable_payment_after_insert_trigger
after insert on public.crm_finance_payable_payments
for each row execute function private.crm_finance_payable_payment_after_insert();

create or replace function public.crm_finance_submit_receipt_batch(
  p_customer_id uuid,
  p_remittance_amount numeric,
  p_received_amount numeric,
  p_bank_fee_amount numeric,
  p_currency text,
  p_fx_rate_to_cny numeric,
  p_payer_name text,
  p_payer_date date,
  p_bank_reference text,
  p_remittance_reference text,
  p_payment_method text,
  p_proof_url text,
  p_allocations jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_total numeric(16,2);
  v_role text;
  v_item record;
begin
  v_role := private.crm_current_role();
  if v_role not in ('admin','finance','sales') then raise exception 'Role cannot submit customer remittances'; end if;
  if p_currency not in ('USD','CNY') or p_remittance_amount<=0 or p_received_amount<=0
     or p_received_amount>p_remittance_amount or p_bank_fee_amount<0 or p_bank_fee_amount>p_remittance_amount
     or p_fx_rate_to_cny<=0 or (p_currency='CNY' and p_fx_rate_to_cny<>1) then
    raise exception 'Invalid remittance amount, currency or FX rate';
  end if;
  if jsonb_typeof(p_allocations)<>'array' or jsonb_array_length(p_allocations)=0 then
    raise exception 'At least one receivable allocation is required';
  end if;
  select coalesce(sum(x.allocated_amount),0) into v_total
  from jsonb_to_recordset(p_allocations) as x(order_payment_id uuid,allocated_amount numeric);
  if v_total<=0 or v_total>p_received_amount then
    raise exception 'Allocation total must be positive and cannot exceed bank received amount';
  end if;
  if v_role='sales' and not exists (
    select 1 from public.crm_orders o where o.customer_id=p_customer_id and o.owner_id=auth.uid()
  ) then raise exception 'Sales users may only submit remittances for their own customers'; end if;

  insert into public.crm_finance_receipt_batches(
    customer_id,remittance_amount,received_amount,bank_fee_amount,currency,fx_rate_to_cny,
    payer_name,payer_date,bank_reference,remittance_reference,payment_method,proof_url,
    status,submitted_by
  ) values (
    p_customer_id,p_remittance_amount,p_received_amount,p_bank_fee_amount,p_currency,p_fx_rate_to_cny,
    p_payer_name,p_payer_date,p_bank_reference,p_remittance_reference,coalesce(p_payment_method,'bank_transfer'),
    p_proof_url,'submitted',auth.uid()
  ) returning id into v_id;

  for v_item in
    select * from jsonb_to_recordset(p_allocations) as x(order_payment_id uuid,allocated_amount numeric)
  loop
    if v_item.allocated_amount is null or v_item.allocated_amount<=0 then raise exception 'Allocation amount must be positive'; end if;
    insert into public.crm_finance_receipt_allocations(batch_id,order_payment_id,allocated_amount,amount_cny_snapshot)
    values(v_id,v_item.order_payment_id,v_item.allocated_amount,round(v_item.allocated_amount*p_fx_rate_to_cny,2));
  end loop;
  return v_id;
end;
$$;
revoke all on function public.crm_finance_submit_receipt_batch(uuid,numeric,numeric,numeric,text,numeric,text,date,text,text,text,text,jsonb) from public,anon;
grant execute on function public.crm_finance_submit_receipt_batch(uuid,numeric,numeric,numeric,text,numeric,text,date,text,text,text,text,jsonb) to authenticated;

create or replace function public.crm_finance_verify_receipt_batch(p_batch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch public.crm_finance_receipt_batches%rowtype;
  v_row record;
  v_total numeric(16,2);
begin
  if private.crm_current_role() not in ('admin','finance') then
    raise exception 'Only finance or admin may verify customer remittances';
  end if;
  select * into v_batch from public.crm_finance_receipt_batches where id=p_batch_id for update;
  if v_batch.id is null or v_batch.status <> 'submitted' then raise exception 'Remittance is missing or already reviewed'; end if;
  select coalesce(sum(allocated_amount),0) into v_total
  from public.crm_finance_receipt_allocations where batch_id=p_batch_id;
  if v_total <= 0 then raise exception 'Allocate the remittance to at least one receivable milestone before verification'; end if;
  update public.crm_finance_receipt_batches
  set status='verified',reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now()
  where id=p_batch_id;
  -- Beneficiary bank charges become approved project/order costs, allocated proportionally.
  if v_batch.bank_fee_amount > 0 then
    insert into public.crm_finance_expenses(
      order_id,expense_category,description,vendor_name,expense_date,amount,currency,
      fx_rate_to_cny,fx_rate_date,invoice_reference,status,notes,source_receipt_batch_id,created_by,reviewed_by,reviewed_at
    )
    with grouped as (
      select p.order_id,sum(a.allocated_amount) as allocated
      from public.crm_finance_receipt_allocations a
      join public.crm_order_payments p on p.id=a.order_payment_id
      where a.batch_id=p_batch_id group by p.order_id
    ), ranked as (
      select g.*,
        row_number() over(order by g.order_id) as rn,
        count(*) over() as cnt,
        sum(round(v_batch.bank_fee_amount*g.allocated/nullif(v_total,0),2))
          over(order by g.order_id rows between unbounded preceding and 1 preceding) as prior_fee
      from grouped g
    )
    select order_id,'bank_fee','Customer remittance bank fee allocation','Bank',
      coalesce(v_batch.payer_date,current_date),
      case when rn=cnt then round(v_batch.bank_fee_amount-coalesce(prior_fee,0),2)
           else round(v_batch.bank_fee_amount*allocated/nullif(v_total,0),2) end,
      v_batch.currency,v_batch.fx_rate_to_cny,coalesce(v_batch.payer_date,current_date),
      v_batch.bank_reference,'approved','Automatically allocated from verified customer remittance',
      p_batch_id,auth.uid(),auth.uid(),now()
    from ranked
    where case when rn=cnt then round(v_batch.bank_fee_amount-coalesce(prior_fee,0),2)
               else round(v_batch.bank_fee_amount*allocated/nullif(v_total,0),2) end > 0
    on conflict (source_receipt_batch_id,order_id) where source_receipt_batch_id is not null do nothing;
  end if;
  for v_row in
    select p.id,p.amount,p.due_date,p.currency,
      (select coalesce(sum(a.allocated_amount),0)
       from public.crm_finance_receipt_allocations a
       join public.crm_finance_receipt_batches b on b.id=a.batch_id
       where a.order_payment_id=p.id and b.status='verified') as total_received,
      (select max(b.payer_date)
       from public.crm_finance_receipt_allocations a
       join public.crm_finance_receipt_batches b on b.id=a.batch_id
       where a.order_payment_id=p.id and b.status='verified') as last_received
    from public.crm_order_payments p
    join public.crm_finance_receipt_allocations a on a.order_payment_id=p.id
    where a.batch_id=p_batch_id
    group by p.id
  loop
    update public.crm_order_payments
    set status=case when v_row.total_received >= v_row.amount then 'received'
                    when due_date is not null and due_date < current_date then 'overdue'
                    else 'pending' end,
        received_date=case when v_row.total_received >= v_row.amount then coalesce(v_row.last_received,current_date) else v_row.last_received end,
        updated_at=now()
    where id=v_row.id;
  end loop;
  return jsonb_build_object(
    'batch_id',p_batch_id,
    'allocated_amount',v_total,
    'unallocated_overpayment',round(v_batch.received_amount-v_total,2),
    'bank_fee_amount',v_batch.bank_fee_amount,
    'currency',v_batch.currency
  );
end;
$$;
revoke all on function public.crm_finance_verify_receipt_batch(uuid) from public,anon;
grant execute on function public.crm_finance_verify_receipt_batch(uuid) to authenticated;

create or replace function private.crm_finance_receivable_fx_snapshot()
returns trigger
language plpgsql
set search_path = ''
as $$
declare v_rate numeric(18,8);
begin
  if new.currency='CNY' then
    new.fx_rate_to_cny:=1;
    new.amount_cny_snapshot:=round(new.amount,2);
  elsif new.fx_rate_to_cny is null then
    select rate_to_cny into v_rate
    from public.crm_finance_fx_rates
    where currency=new.currency and effective_date<=current_date
    order by effective_date desc limit 1;
    if v_rate is not null then
      new.fx_rate_to_cny:=v_rate;
      new.amount_cny_snapshot:=round(new.amount*v_rate,2);
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists crm_finance_receivable_fx_snapshot_trigger on public.crm_order_payments;
create trigger crm_finance_receivable_fx_snapshot_trigger
before insert on public.crm_order_payments
for each row execute function private.crm_finance_receivable_fx_snapshot();

create or replace function private.crm_finance_expense_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status <> 'submitted' then
    if new.amount is distinct from old.amount
       or new.currency is distinct from old.currency
       or new.fx_rate_to_cny is distinct from old.fx_rate_to_cny
       or new.expense_date is distinct from old.expense_date
       or new.expense_category is distinct from old.expense_category
       or new.project_id is distinct from old.project_id
       or new.order_id is distinct from old.order_id
       or new.proof_url is distinct from old.proof_url then
      raise exception 'Reviewed expense evidence and amount are immutable; reject and re-enter corrections';
    end if;
  end if;
  if new.status is distinct from old.status and not (old.status='submitted' and new.status in ('approved','rejected')) then
    raise exception 'Invalid expense review status transition';
  end if;
  return new;
end;
$$;
drop trigger if exists crm_finance_expense_guard_trigger on public.crm_finance_expenses;
create trigger crm_finance_expense_guard_trigger
before update on public.crm_finance_expenses
for each row execute function private.crm_finance_expense_guard();
revoke all on function private.crm_finance_expense_guard() from public,anon,authenticated;

-- RLS for the new finance ledgers.
alter table public.crm_finance_payable_payments enable row level security;
alter table public.crm_finance_receipt_batches enable row level security;
alter table public.crm_finance_receipt_allocations enable row level security;

drop policy if exists crm_finance_payable_payments_read on public.crm_finance_payable_payments;
create policy crm_finance_payable_payments_read on public.crm_finance_payable_payments
for select to authenticated using ((select private.crm_current_role()) in ('admin','finance'));
drop policy if exists crm_finance_payable_payments_write on public.crm_finance_payable_payments;
create policy crm_finance_payable_payments_write on public.crm_finance_payable_payments
for insert to authenticated with check (
  (select private.crm_current_role()) in ('admin','finance') and paid_by=(select auth.uid())
);

drop policy if exists crm_finance_receipt_batches_read on public.crm_finance_receipt_batches;
create policy crm_finance_receipt_batches_read on public.crm_finance_receipt_batches
for select to authenticated using (
  (select private.crm_current_role()) in ('admin','finance')
  or ((select private.crm_current_role())='sales' and submitted_by=(select auth.uid()))
);
drop policy if exists crm_finance_receipt_batches_insert on public.crm_finance_receipt_batches;
create policy crm_finance_receipt_batches_insert on public.crm_finance_receipt_batches
for insert to authenticated with check (
  status='submitted' and submitted_by=(select auth.uid())
  and (select private.crm_current_role()) in ('admin','finance','sales')
);
drop policy if exists crm_finance_receipt_batches_review on public.crm_finance_receipt_batches;
create policy crm_finance_receipt_batches_review on public.crm_finance_receipt_batches
for update to authenticated using (
  (select private.crm_current_role()) in ('admin','finance') and status='submitted'
) with check (
  (select private.crm_current_role()) in ('admin','finance')
  and status in ('verified','rejected') and reviewed_by=(select auth.uid()) and reviewed_at is not null
);

drop policy if exists crm_finance_receipt_allocations_read on public.crm_finance_receipt_allocations;
create policy crm_finance_receipt_allocations_read on public.crm_finance_receipt_allocations
for select to authenticated using (
  exists(select 1 from public.crm_finance_receipt_batches b where b.id=batch_id)
);
drop policy if exists crm_finance_receipt_allocations_insert on public.crm_finance_receipt_allocations;
create policy crm_finance_receipt_allocations_insert on public.crm_finance_receipt_allocations
for insert to authenticated with check (
  exists(select 1 from public.crm_finance_receipt_batches b
    where b.id=batch_id and b.status='submitted'
      and (select private.crm_current_role()) in ('admin','finance')
  )
  or exists(select 1 from public.crm_finance_receipt_batches b
    where b.id=batch_id and b.status='submitted'
      and (select private.crm_current_role())='sales' and b.submitted_by=(select auth.uid()))
);

revoke all on public.crm_finance_payable_payments,public.crm_finance_receipt_batches,public.crm_finance_receipt_allocations from anon,public;
grant select,insert on public.crm_finance_payable_payments to authenticated;
grant select,insert,update on public.crm_finance_receipt_batches to authenticated;
grant select,insert on public.crm_finance_receipt_allocations to authenticated;

-- Finance-only reporting views; security_invoker preserves underlying RLS.
-- Append-only audit coverage for all Phase 3 financial ledgers.
create or replace function private.crm_finance_audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_entity_id uuid;
begin
  if tg_op='DELETE' then v_entity_id:=old.id; else v_entity_id:=new.id; end if;
  insert into public.crm_finance_audit_log(entity_type,entity_id,action,old_data,new_data,actor_id)
  values (tg_table_name,v_entity_id,tg_op,
    case when tg_op='INSERT' then null else to_jsonb(old) end,
    case when tg_op='DELETE' then null else to_jsonb(new) end,auth.uid());
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.crm_finance_audit_row() from public,anon,authenticated;

drop trigger if exists crm_finance_projects_audit_trigger on public.crm_finance_projects;
create trigger crm_finance_projects_audit_trigger after insert or update or delete on public.crm_finance_projects for each row execute function private.crm_finance_audit_row();
drop trigger if exists crm_finance_payables_audit_trigger on public.crm_finance_payables;
create trigger crm_finance_payables_audit_trigger after insert or update or delete on public.crm_finance_payables for each row execute function private.crm_finance_audit_row();
drop trigger if exists crm_finance_expenses_audit_trigger on public.crm_finance_expenses;
create trigger crm_finance_expenses_audit_trigger after insert or update or delete on public.crm_finance_expenses for each row execute function private.crm_finance_audit_row();
drop trigger if exists crm_finance_fx_rates_audit_trigger on public.crm_finance_fx_rates;
create trigger crm_finance_fx_rates_audit_trigger after insert or update or delete on public.crm_finance_fx_rates for each row execute function private.crm_finance_audit_row();
drop trigger if exists crm_finance_payable_payments_audit_trigger on public.crm_finance_payable_payments;
create trigger crm_finance_payable_payments_audit_trigger after insert or update or delete on public.crm_finance_payable_payments for each row execute function private.crm_finance_audit_row();
drop trigger if exists crm_finance_receipt_batches_audit_trigger on public.crm_finance_receipt_batches;
create trigger crm_finance_receipt_batches_audit_trigger after insert or update or delete on public.crm_finance_receipt_batches for each row execute function private.crm_finance_audit_row();
drop trigger if exists crm_finance_receipt_allocations_audit_trigger on public.crm_finance_receipt_allocations;
create trigger crm_finance_receipt_allocations_audit_trigger after insert or update or delete on public.crm_finance_receipt_allocations for each row execute function private.crm_finance_audit_row();

create or replace view public.crm_finance_project_profit_report
with (security_invoker=true) as
select
  p.id as project_id,p.project_code,p.project_name,p.project_type,p.status,
  coalesce(p.estimated_revenue_cny,o.total_cny,0)::numeric(16,2) as expected_revenue_cny,
  p.estimated_cost_cny::numeric(16,2) as expected_cost_cny,
  case when p.estimated_cost_cny is null then null else (coalesce(p.estimated_revenue_cny,o.total_cny,0)-p.estimated_cost_cny)::numeric(16,2) end as expected_profit_cny,
  coalesce(o.total_cny,0)::numeric(16,2) as actual_revenue_cny,
  (coalesce(ap.payable_cost_cny,0)+coalesce(ex.expense_cost_cny,0))::numeric(16,2) as actual_cost_cny,
  (coalesce(o.total_cny,0)-coalesce(ap.payable_cost_cny,0)-coalesce(ex.expense_cost_cny,0))::numeric(16,2) as actual_profit_cny,
  coalesce(ap.fx_gain_loss_cny,0)::numeric(16,2) as payable_fx_gain_loss_cny,
  coalesce(rx.fx_gain_loss_cny,0)::numeric(16,2) as customer_fx_gain_loss_cny,
  (coalesce(o.total_cny,0)-coalesce(ap.payable_cost_cny,0)-coalesce(ex.expense_cost_cny,0)+coalesce(ap.fx_gain_loss_cny,0)+coalesce(rx.fx_gain_loss_cny,0))::numeric(16,2) as actual_profit_after_fx_cny
from public.crm_finance_projects p
left join public.crm_orders o on o.id=p.order_id
left join lateral (
  select sum(case when pay.status in ('approved','partially_paid','paid') then coalesce(pay.amount_cny_snapshot,pay.amount*coalesce(pay.fx_rate_to_cny,1)) else 0 end) as payable_cost_cny,
         sum(case when pay.status in ('partially_paid','paid') then
           (coalesce(pay.amount_cny_snapshot,pay.amount*coalesce(pay.fx_rate_to_cny,1)) * least(pay.paid_amount,pay.amount)/nullif(pay.amount,0))
           - coalesce((select sum(pp.amount_cny_snapshot) from public.crm_finance_payable_payments pp where pp.payable_id=pay.id),0)
         else 0 end) as fx_gain_loss_cny
  from public.crm_finance_payables pay where pay.project_id=p.id or pay.order_id=p.order_id
) ap on true
left join lateral (
  select sum(a.amount_cny_snapshot - (pmt.amount_cny_snapshot*a.allocated_amount/nullif(pmt.amount,0))) as fx_gain_loss_cny
  from public.crm_finance_receipt_allocations a
  join public.crm_finance_receipt_batches b on b.id=a.batch_id and b.status='verified'
  join public.crm_order_payments pmt on pmt.id=a.order_payment_id
  where pmt.order_id=p.order_id
) rx on true
left join lateral (
  select sum(amount_cny) as expense_cost_cny
  from public.crm_finance_expenses e
  where (e.project_id=p.id or e.order_id=p.order_id) and e.status in ('approved','paid')
) ex on true;

grant select on public.crm_finance_project_profit_report to authenticated;

create or replace view public.crm_finance_order_profit_report
with (security_invoker=true) as
select
  o.id as order_id,o.order_no,o.owner_id,o.buyer_snapshot->>'company_name' as customer_name,
  p.id as project_id,p.project_code,
  coalesce(p.estimated_revenue_cny,o.total_cny,0)::numeric(16,2) as expected_revenue_cny,
  p.estimated_cost_cny::numeric(16,2) as expected_cost_cny,
  case when p.estimated_cost_cny is null then null else (coalesce(p.estimated_revenue_cny,o.total_cny,0)-p.estimated_cost_cny)::numeric(16,2) end as expected_profit_cny,
  coalesce(o.total_cny,0)::numeric(16,2) as actual_revenue_cny,
  (coalesce(ap.payable_cost_cny,0)+coalesce(ex.expense_cost_cny,0))::numeric(16,2) as actual_cost_cny,
  (coalesce(o.total_cny,0)-coalesce(ap.payable_cost_cny,0)-coalesce(ex.expense_cost_cny,0))::numeric(16,2) as actual_profit_cny,
  coalesce(ap.fx_gain_loss_cny,0)::numeric(16,2) as payable_fx_gain_loss_cny,
  coalesce(rx.fx_gain_loss_cny,0)::numeric(16,2) as customer_fx_gain_loss_cny,
  (coalesce(o.total_cny,0)-coalesce(ap.payable_cost_cny,0)-coalesce(ex.expense_cost_cny,0)+coalesce(ap.fx_gain_loss_cny,0)+coalesce(rx.fx_gain_loss_cny,0))::numeric(16,2) as actual_profit_after_fx_cny
from public.crm_orders o
left join public.crm_finance_projects p on p.order_id=o.id
left join lateral (
  select
    sum(case when pay.status in ('approved','partially_paid','paid') then coalesce(pay.amount_cny_snapshot,pay.amount*coalesce(pay.fx_rate_to_cny,1)) else 0 end) as payable_cost_cny,
    sum(case when pay.status in ('partially_paid','paid') then
      (coalesce(pay.amount_cny_snapshot,pay.amount*coalesce(pay.fx_rate_to_cny,1))*least(pay.paid_amount,pay.amount)/nullif(pay.amount,0))
      - coalesce((select sum(pp.amount_cny_snapshot) from public.crm_finance_payable_payments pp where pp.payable_id=pay.id),0)
    else 0 end) as fx_gain_loss_cny
  from public.crm_finance_payables pay
  where pay.order_id=o.id or pay.project_id=p.id
) ap on true
left join lateral (
  select sum(e.amount_cny) as expense_cost_cny
  from public.crm_finance_expenses e
  where (e.order_id=o.id or e.project_id=p.id) and e.status in ('approved','paid')
) ex on true
left join lateral (
  select sum(a.amount_cny_snapshot-(pmt.amount_cny_snapshot*a.allocated_amount/nullif(pmt.amount,0))) as fx_gain_loss_cny
  from public.crm_finance_receipt_allocations a
  join public.crm_finance_receipt_batches b on b.id=a.batch_id and b.status='verified'
  join public.crm_order_payments pmt on pmt.id=a.order_payment_id
  where pmt.order_id=o.id
) rx on true;

grant select on public.crm_finance_order_profit_report to authenticated;

create or replace view public.crm_finance_fx_profit_report
with (security_invoker=true) as
select 'supplier_payment'::text as source_type,
  pp.id as transaction_id,pay.project_id,pay.order_id,pay.supplier_name,
  pp.currency,pp.amount,pp.fx_rate_to_cny,pp.amount_cny_snapshot,
  ((pay.amount_cny_snapshot * pp.amount / nullif(pay.amount,0)) - pp.amount_cny_snapshot)::numeric(16,2) as fx_gain_loss_cny,
  pp.paid_date as transaction_date
from public.crm_finance_payable_payments pp
join public.crm_finance_payables pay on pay.id=pp.payable_id
union all
select 'customer_receipt'::text as source_type,
  a.id as transaction_id,p.id as project_id,o.id as order_id,
  'Customer receipt'::text as supplier_name,b.currency,a.allocated_amount,b.fx_rate_to_cny,
  a.amount_cny_snapshot,
  (a.amount_cny_snapshot - (p.amount_cny_snapshot * a.allocated_amount / nullif(p.amount,0)))::numeric(16,2) as fx_gain_loss_cny,
  coalesce(b.payer_date,b.created_at::date) as transaction_date
from public.crm_finance_receipt_allocations a
join public.crm_finance_receipt_batches b on b.id=a.batch_id and b.status='verified'
join public.crm_order_payments p on p.id=a.order_payment_id
join public.crm_orders o on o.id=p.order_id
left join public.crm_finance_projects fp on fp.order_id=o.id;

grant select on public.crm_finance_fx_profit_report to authenticated;

-- Finance needs read-only customer identity fields to reconcile remittances and project profitability.
drop policy if exists crm_customers_read on public.crm_customers;
create policy crm_customers_read on public.crm_customers
for select to authenticated
using (
  (select private.crm_current_role()) in ('admin','finance')
  or ((select private.crm_current_role())='sales' and owner_id=(select auth.uid()))
);

-- Replace the old SECURITY DEFINER finance directory view with an invoker-safe view.
drop policy if exists crm_profiles_read_self_or_admin on public.crm_user_profiles;
create policy crm_profiles_read_self_or_admin on public.crm_user_profiles
for select to authenticated
using (
  user_id=(select auth.uid())
  or (select private.crm_current_role()) in ('admin','finance')
);
create or replace view public.crm_finance_sales_directory
with (security_invoker=true) as
select user_id,full_name,username
from public.crm_user_profiles p
where role='sales' and is_active=true
  and (select private.crm_current_role()) in ('admin','finance');
grant select on public.crm_finance_sales_directory to authenticated;

revoke all on function private.crm_finance_receipt_batch_guard() from public,anon,authenticated;
revoke all on function private.crm_finance_receivable_fx_snapshot() from public,anon,authenticated;
revoke all on function private.crm_finance_receipt_allocation_guard() from public,anon,authenticated;
revoke all on function private.crm_finance_payable_payment_after_insert() from public,anon,authenticated;

comment on table public.crm_finance_receipt_batches is 'Customer remittance batch; one bank transfer can be split across multiple receivable milestones. Unallocated received funds remain customer credit/overpayment.';
comment on table public.crm_finance_receipt_allocations is 'Immutable allocation detail from one customer remittance to one receivable milestone.';
comment on table public.crm_finance_payable_payments is 'Actual supplier disbursement ledger; supports multiple partial payments and private bank proof records.';
comment on view public.crm_finance_project_profit_report is 'Expected and actual project profit in CNY. Payables are counted as incurred costs once; payment ledger only contributes realized FX variance.';
