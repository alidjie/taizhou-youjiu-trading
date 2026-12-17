-- Create a contract-specific receivable schedule atomically.
-- Finance/admin only. No default percentage is imposed on every customer contract.
create or replace function public.crm_finance_create_payment_plan(
  p_order_id uuid,
  p_currency text,
  p_installments jsonb
) returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_role text;
  v_total numeric(18,2);
  v_count integer;
  v_percent_total numeric(9,4);
  v_allocated numeric(18,2) := 0;
  v_amount numeric(18,2);
  v_index integer := 0;
  v_item record;
begin
  v_role := private.crm_current_role();
  if v_role not in ('admin','finance') then
    raise exception 'Only finance or admin may create payment plans';
  end if;
  if p_currency not in ('USD','CNY') then
    raise exception 'Currency must be USD or CNY';
  end if;
  if jsonb_typeof(p_installments) <> 'array' then
    raise exception 'Installments must be a JSON array';
  end if;
  v_count := jsonb_array_length(p_installments);
  if v_count < 2 or v_count > 8 then
    raise exception 'A payment plan must contain between 2 and 8 milestones';
  end if;
  select case when p_currency='USD' then total_usd else total_cny end
    into v_total
  from public.crm_orders
  where id=p_order_id
  for update;
  if not found or coalesce(v_total,0) <= 0 then
    raise exception 'Order not found or has no positive total in selected currency';
  end if;
  if exists (
    select 1 from public.crm_order_payments
    where order_id=p_order_id and currency=p_currency and status <> 'cancelled'
  ) then
    raise exception 'An active payment plan already exists for this order and currency';
  end if;
  select sum(x.amount_percent)
    into v_percent_total
  from jsonb_to_recordset(p_installments) as x(
    payment_type text,
    stage_label text,
    amount_percent numeric,
    due_date date
  );
  if abs(coalesce(v_percent_total,0)-100) > 0.01 then
    raise exception 'Payment milestone percentages must total exactly 100';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_installments) as x(
      payment_type text,
      stage_label text,
      amount_percent numeric,
      due_date date
    )
    where x.payment_type not in ('deposit','balance','other')
       or x.amount_percent is null or x.amount_percent <= 0
       or x.due_date is null
       or coalesce(trim(x.stage_label),'') = ''
  ) then
    raise exception 'Each milestone needs a valid type, positive percentage, label and due date';
  end if;

  for v_item in
    select * from jsonb_to_recordset(p_installments) as x(
      payment_type text,
      stage_label text,
      amount_percent numeric,
      due_date date
    )
  loop
    v_index := v_index + 1;
    if v_index = v_count then
      v_amount := v_total - v_allocated;
    else
      v_amount := round(v_total * v_item.amount_percent / 100, 2);
      v_allocated := v_allocated + v_amount;
    end if;
    if v_amount <= 0 then
      raise exception 'Calculated installment amount must be positive';
    end if;
    insert into public.crm_order_payments(
      order_id,payment_type,amount,currency,status,due_date,reference,created_by
    ) values (
      p_order_id,v_item.payment_type,v_amount,p_currency,'pending',
      v_item.due_date,v_item.stage_label,auth.uid()
    );
  end loop;
  return v_count;
end;
$function$;

revoke all on function public.crm_finance_create_payment_plan(uuid,text,jsonb) from public, anon;
grant execute on function public.crm_finance_create_payment_plan(uuid,text,jsonb) to authenticated;
comment on function public.crm_finance_create_payment_plan(uuid,text,jsonb) is
'Atomically creates contract-specific receivable milestones. Finance/admin only; percentages must total 100; prevents duplicate active plans per order/currency.';
