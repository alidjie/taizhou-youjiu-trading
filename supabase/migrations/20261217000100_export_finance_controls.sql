-- Export finance controls: staged payment notices, admin verification, and audit trail.
alter table public.crm_order_payments
  add column if not exists payment_method text,
  add column if not exists proof_url text,
  add column if not exists submitted_at timestamptz,
  add column if not exists reviewed_by uuid,
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_note text;

create table if not exists public.crm_order_payment_audit (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null,
  order_id uuid not null,
  action text not null,
  old_data jsonb,
  new_data jsonb,
  changed_by uuid,
  changed_at timestamptz not null default now()
);
alter table public.crm_order_payment_audit enable row level security;
drop policy if exists crm_order_payment_audit_admin_read on public.crm_order_payment_audit;
create policy crm_order_payment_audit_admin_read on public.crm_order_payment_audit
  for select to authenticated
  using ((select private.crm_current_role()) in ('admin','finance'));

drop policy if exists crm_order_payments_insert on public.crm_order_payments;
create policy crm_order_payments_insert on public.crm_order_payments
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.crm_orders o
      where o.id = crm_order_payments.order_id
        and (
          (select private.crm_current_role()) = 'admin'
          or (
            (select private.crm_current_role()) = 'sales'
            and o.owner_id = (select auth.uid())
            and public.crm_order_payments.status in ('pending','submitted')
          )
        )
    )
  );

drop policy if exists crm_order_payments_update on public.crm_order_payments;
create policy crm_order_payments_update on public.crm_order_payments
  for update to authenticated
  using (
    (select private.crm_current_role()) in ('admin','finance')
    and exists (select 1 from public.crm_orders o where o.id = crm_order_payments.order_id)
  )
  with check ((select private.crm_current_role()) in ('admin','finance'));

create or replace function private.log_crm_order_payment_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Authenticated user required for payment audit';
  end if;
  insert into public.crm_order_payment_audit
    (payment_id, order_id, action, old_data, new_data, changed_by)
  values (
    coalesce(new.id, old.id),
    coalesce(new.order_id, old.order_id),
    tg_op,
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) else null end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) else null end,
    (select auth.uid())
  );
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
revoke all on function private.log_crm_order_payment_audit() from public, anon, authenticated;
drop trigger if exists trg_crm_order_payment_audit on public.crm_order_payments;
create trigger trg_crm_order_payment_audit
  after insert or update or delete on public.crm_order_payments
  for each row execute function private.log_crm_order_payment_audit();

grant select on public.crm_order_payment_audit to authenticated;

-- Finance staff may read all orders and payment records, but only admin/finance may review.
drop policy if exists crm_order_payments_read on public.crm_order_payments;
create policy crm_order_payments_read on public.crm_order_payments
  for select to authenticated
  using (
    (select private.crm_current_role()) in ('admin','finance')
    or exists (
      select 1 from public.crm_orders o
      where o.id = crm_order_payments.order_id
        and (select private.crm_current_role()) = 'sales'
        and o.owner_id = (select auth.uid())
    )
  );

drop policy if exists crm_orders_read on public.crm_orders;
create policy crm_orders_read on public.crm_orders
  for select to authenticated
  using (
    (select private.crm_current_role()) in ('admin','finance')
    or ((select private.crm_current_role()) = 'sales' and owner_id = (select auth.uid()))
  );
