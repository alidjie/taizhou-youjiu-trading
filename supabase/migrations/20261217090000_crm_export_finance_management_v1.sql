-- YOUJIU CRM export finance foundation v1
-- Separate receivable installments from customer payment submissions and finance approval.

alter table public.crm_user_profiles drop constraint if exists crm_user_profiles_role_check;
alter table public.crm_user_profiles add constraint crm_user_profiles_role_check
  check (role = any (array['admin','finance','sales','factory']::text[]));
alter table public.crm_user_profiles drop constraint if exists crm_user_factory_role_check;
alter table public.crm_user_profiles add constraint crm_user_factory_role_check
  check (
    (role = 'factory' and factory_id is not null)
    or (role in ('admin','finance','sales') and factory_id is null)
  );

-- Finance users can read all orders; order editing remains admin/sales only.
drop policy if exists crm_orders_read on public.crm_orders;
create policy crm_orders_read on public.crm_orders
for select to authenticated
using (
  (select private.crm_current_role()) in ('admin','finance')
  or ((select private.crm_current_role()) = 'sales' and owner_id = (select auth.uid()))
);

-- Sales may create receivable schedule entries for their own orders, but cannot
-- change a schedule after creation or mark it received.
drop policy if exists crm_order_payments_read on public.crm_order_payments;
create policy crm_order_payments_read on public.crm_order_payments
for select to authenticated
using (
  exists (
    select 1 from public.crm_orders o
    where o.id = crm_order_payments.order_id
      and (
        (select private.crm_current_role()) in ('admin','finance')
        or ((select private.crm_current_role()) = 'sales' and o.owner_id = (select auth.uid()))
      )
  )
);

drop policy if exists crm_order_payments_insert on public.crm_order_payments;
create policy crm_order_payments_insert on public.crm_order_payments
for insert to authenticated
with check (
  created_by = (select auth.uid())
  and status = 'pending'
  and exists (
    select 1 from public.crm_orders o
    where o.id = crm_order_payments.order_id
      and (
        (select private.crm_current_role()) in ('admin','finance')
        or ((select private.crm_current_role()) = 'sales' and o.owner_id = (select auth.uid()))
      )
  )
);

drop policy if exists crm_order_payments_update on public.crm_order_payments;
create policy crm_order_payments_update on public.crm_order_payments
for update to authenticated
using (
  (select private.crm_current_role()) in ('admin','finance')
)
with check (
  (select private.crm_current_role()) in ('admin','finance')
);

create table if not exists public.crm_finance_receipts (
  id uuid primary key default gen_random_uuid(),
  order_payment_id uuid not null references public.crm_order_payments(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  currency text not null check (currency in ('USD','CNY')),
  payment_method text not null default 'bank_transfer',
  bank_reference text,
  remittance_reference text,
  proof_url text,
  payer_name text,
  payer_date date,
  status text not null default 'submitted' check (status in ('submitted','verified','rejected')),
  submitted_by uuid not null references auth.users(id),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  rejection_reason text,
  internal_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists crm_finance_receipts_payment_idx on public.crm_finance_receipts(order_payment_id, created_at desc);
create index if not exists crm_finance_receipts_status_idx on public.crm_finance_receipts(status, created_at desc);

alter table public.crm_finance_receipts enable row level security;

drop policy if exists crm_finance_receipts_read on public.crm_finance_receipts;
create policy crm_finance_receipts_read on public.crm_finance_receipts
for select to authenticated
using (
  exists (
    select 1
    from public.crm_order_payments p
    join public.crm_orders o on o.id = p.order_id
    where p.id = crm_finance_receipts.order_payment_id
      and (
        (select private.crm_current_role()) in ('admin','finance')
        or ((select private.crm_current_role()) = 'sales' and o.owner_id = (select auth.uid()))
      )
  )
);

drop policy if exists crm_finance_receipts_insert on public.crm_finance_receipts;
create policy crm_finance_receipts_insert on public.crm_finance_receipts
for insert to authenticated
with check (
  status = 'submitted'
  and submitted_by = (select auth.uid())
  and reviewed_by is null
  and reviewed_at is null
  and exists (
    select 1
    from public.crm_order_payments p
    join public.crm_orders o on o.id = p.order_id
    where p.id = crm_finance_receipts.order_payment_id
      and (
        (select private.crm_current_role()) in ('admin','finance')
        or ((select private.crm_current_role()) = 'sales' and o.owner_id = (select auth.uid()))
      )
  )
);

drop policy if exists crm_finance_receipts_update on public.crm_finance_receipts;
create policy crm_finance_receipts_update on public.crm_finance_receipts
for update to authenticated
using (
  (select private.crm_current_role()) in ('admin','finance')
  and status = 'submitted'
)
with check (
  (select private.crm_current_role()) in ('admin','finance')
  and status in ('verified','rejected')
  and reviewed_by = (select auth.uid())
  and reviewed_at is not null
);

drop policy if exists crm_finance_receipts_delete on public.crm_finance_receipts;
create policy crm_finance_receipts_delete on public.crm_finance_receipts
for delete to authenticated
using ((select private.crm_current_role()) = 'admin');

create table if not exists public.crm_finance_audit_log (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id uuid not null,
  action text not null,
  old_data jsonb,
  new_data jsonb,
  actor_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists crm_finance_audit_entity_idx on public.crm_finance_audit_log(entity_type, entity_id, created_at desc);
alter table public.crm_finance_audit_log enable row level security;

drop policy if exists crm_finance_audit_read on public.crm_finance_audit_log;
create policy crm_finance_audit_read on public.crm_finance_audit_log
for select to authenticated
using ((select private.crm_current_role()) in ('admin','finance'));

create or replace function private.crm_finance_receipt_after_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment_id uuid;
  v_old_verified numeric(14,2);
  v_new_verified numeric(14,2);
  v_due numeric(14,2);
  v_currency text;
begin
  if tg_op = 'DELETE' then v_payment_id := old.order_payment_id; else v_payment_id := new.order_payment_id; end if;
  insert into public.crm_finance_audit_log(entity_type, entity_id, action, old_data, new_data, actor_id)
  values ('receipt', case when tg_op = 'DELETE' then old.id else new.id end, tg_op, case when tg_op = 'INSERT' then null else to_jsonb(old) end,
          case when tg_op = 'DELETE' then null else to_jsonb(new) end, auth.uid());

  select amount, currency into v_due, v_currency
  from public.crm_order_payments where id = v_payment_id;

  select coalesce(sum(amount),0) into v_new_verified
  from public.crm_finance_receipts
  where order_payment_id = v_payment_id and status = 'verified' and currency = v_currency;

  if v_due is not null then
    update public.crm_order_payments
    set status = case when v_new_verified >= v_due then 'received'
                      when due_date is not null and due_date < current_date then 'overdue'
                      else 'pending' end,
        received_date = case when v_new_verified >= v_due then coalesce((select max(payer_date) from public.crm_finance_receipts where order_payment_id = v_payment_id and status = 'verified' and currency = v_currency), current_date) else null end,
        updated_at = now()
    where id = v_payment_id;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists crm_finance_receipt_audit_trigger on public.crm_finance_receipts;
create trigger crm_finance_receipt_audit_trigger
after insert or update or delete on public.crm_finance_receipts
for each row execute function private.crm_finance_receipt_after_change();


create or replace function private.crm_finance_receipt_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_currency text;
begin
  if tg_op = 'INSERT' then
    select currency into v_currency from public.crm_order_payments where id = new.order_payment_id;
    if v_currency is null or new.currency <> v_currency then
      raise exception 'Receipt currency must match the selected receivable installment.';
    end if;
    return new;
  end if;
  if old.status <> 'submitted' then
    raise exception 'Only submitted receipts can be reviewed.';
  end if;
  if new.order_payment_id <> old.order_payment_id
     or new.amount <> old.amount
     or new.currency <> old.currency
     or new.payment_method <> old.payment_method
     or new.bank_reference is distinct from old.bank_reference
     or new.remittance_reference is distinct from old.remittance_reference
     or new.payer_name is distinct from old.payer_name
     or new.payer_date is distinct from old.payer_date
     or new.submitted_by <> old.submitted_by then
    raise exception 'Receipt evidence fields are immutable after submission.';
  end if;
  if new.status not in ('verified','rejected') then
    raise exception 'Receipt review must set verified or rejected.';
  end if;
  return new;
end;
$$;

drop trigger if exists crm_finance_receipt_guard_trigger on public.crm_finance_receipts;
create trigger crm_finance_receipt_guard_trigger
before insert or update on public.crm_finance_receipts
for each row execute function private.crm_finance_receipt_guard();

create or replace function private.crm_finance_payment_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if tg_op = 'DELETE' then v_id := old.id; else v_id := new.id; end if;
  insert into public.crm_finance_audit_log(entity_type, entity_id, action, old_data, new_data, actor_id)
  values ('receivable', v_id, tg_op,
          case when tg_op = 'INSERT' then null else to_jsonb(old) end,
          case when tg_op = 'DELETE' then null else to_jsonb(new) end, auth.uid());
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists crm_finance_payment_audit_trigger on public.crm_order_payments;
create trigger crm_finance_payment_audit_trigger
after insert or update or delete on public.crm_order_payments
for each row execute function private.crm_finance_payment_audit();

-- The audit table is append-only for application users.
revoke insert, update, delete on public.crm_finance_audit_log from anon, authenticated;
grant select on public.crm_finance_audit_log to authenticated;
grant select, insert, update, delete on public.crm_finance_receipts to authenticated;

revoke all on function private.crm_finance_receipt_after_change() from public, anon, authenticated;
revoke all on function private.crm_finance_receipt_guard() from public, anon, authenticated;
revoke all on function private.crm_finance_payment_audit() from public, anon, authenticated;
