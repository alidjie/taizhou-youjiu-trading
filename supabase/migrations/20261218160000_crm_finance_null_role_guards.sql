-- Explicitly reject missing authenticated identity or missing CRM role.
-- This closes SQL three-valued-logic gaps in IF role NOT IN (...) checks.

CREATE OR REPLACE FUNCTION public.crm_finance_submit_receipt_batch(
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
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_id uuid;
  v_total numeric(16,2);
  v_role text;
  v_item record;
BEGIN
  v_role := private.crm_current_role();
  IF auth.uid() IS NULL OR coalesce(v_role, '') NOT IN ('admin', 'finance', 'sales') THEN
    RAISE EXCEPTION 'Role cannot submit customer remittances';
  END IF;

  IF p_currency NOT IN ('USD', 'CNY') OR p_remittance_amount <= 0 OR p_received_amount <= 0
     OR p_received_amount > p_remittance_amount OR p_bank_fee_amount < 0
     OR p_bank_fee_amount > p_remittance_amount OR p_fx_rate_to_cny <= 0
     OR (p_currency = 'CNY' AND p_fx_rate_to_cny <> 1) THEN
    RAISE EXCEPTION 'Invalid remittance amount, currency or FX rate';
  END IF;

  IF jsonb_typeof(p_allocations) <> 'array' OR jsonb_array_length(p_allocations) = 0 THEN
    RAISE EXCEPTION 'At least one receivable allocation is required';
  END IF;

  SELECT coalesce(sum(x.allocated_amount), 0)
  INTO v_total
  FROM jsonb_to_recordset(p_allocations) AS x(order_payment_id uuid, allocated_amount numeric);

  IF v_total <= 0 OR v_total > p_received_amount THEN
    RAISE EXCEPTION 'Allocation total must be positive and cannot exceed bank received amount';
  END IF;

  IF v_role = 'sales' AND NOT EXISTS (
    SELECT 1 FROM public.crm_orders o
    WHERE o.customer_id = p_customer_id AND o.owner_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Sales users may only submit remittances for their own customers';
  END IF;

  INSERT INTO public.crm_finance_receipt_batches(
    customer_id, remittance_amount, received_amount, bank_fee_amount, currency, fx_rate_to_cny,
    payer_name, payer_date, bank_reference, remittance_reference, payment_method, proof_url,
    status, submitted_by
  ) VALUES (
    p_customer_id, p_remittance_amount, p_received_amount, p_bank_fee_amount, p_currency, p_fx_rate_to_cny,
    p_payer_name, p_payer_date, p_bank_reference, p_remittance_reference, coalesce(p_payment_method, 'bank_transfer'),
    p_proof_url, 'submitted', auth.uid()
  ) RETURNING id INTO v_id;

  FOR v_item IN
    SELECT * FROM jsonb_to_recordset(p_allocations) AS x(order_payment_id uuid, allocated_amount numeric)
  LOOP
    IF v_item.allocated_amount IS NULL OR v_item.allocated_amount <= 0 THEN
      RAISE EXCEPTION 'Allocation amount must be positive';
    END IF;
    INSERT INTO public.crm_finance_receipt_allocations(
      batch_id, order_payment_id, allocated_amount, amount_cny_snapshot
    ) VALUES (
      v_id, v_item.order_payment_id, v_item.allocated_amount,
      round(v_item.allocated_amount * p_fx_rate_to_cny, 2)
    );
  END LOOP;

  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.crm_finance_verify_receipt_batch(p_batch_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_batch public.crm_finance_receipt_batches%rowtype;
  v_row record;
  v_total numeric(16,2);
BEGIN
  IF auth.uid() IS NULL
     OR coalesce(private.crm_current_role(), '') NOT IN ('admin', 'finance') THEN
    RAISE EXCEPTION 'Only finance or admin may verify customer remittances';
  END IF;

  SELECT * INTO v_batch
  FROM public.crm_finance_receipt_batches
  WHERE id = p_batch_id
  FOR UPDATE;

  IF v_batch.id IS NULL OR v_batch.status <> 'submitted' THEN
    RAISE EXCEPTION 'Remittance is missing or already reviewed';
  END IF;

  SELECT coalesce(sum(allocated_amount), 0)
  INTO v_total
  FROM public.crm_finance_receipt_allocations
  WHERE batch_id = p_batch_id;

  IF v_total <= 0 THEN
    RAISE EXCEPTION 'Allocate the remittance to at least one receivable milestone before verification';
  END IF;

  UPDATE public.crm_finance_receipt_batches
  SET status = 'verified', reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
  WHERE id = p_batch_id;

  IF v_batch.bank_fee_amount > 0 THEN
    INSERT INTO public.crm_finance_expenses(
      order_id, expense_category, description, vendor_name, expense_date, amount, currency,
      fx_rate_to_cny, fx_rate_date, invoice_reference, status, notes, source_receipt_batch_id,
      created_by, reviewed_by, reviewed_at
    )
    WITH grouped AS (
      SELECT p.order_id, sum(a.allocated_amount) AS allocated
      FROM public.crm_finance_receipt_allocations a
      JOIN public.crm_order_payments p ON p.id = a.order_payment_id
      WHERE a.batch_id = p_batch_id
      GROUP BY p.order_id
    ), ranked AS (
      SELECT g.*,
        row_number() OVER (ORDER BY g.order_id) AS rn,
        count(*) OVER () AS cnt,
        sum(round(v_batch.bank_fee_amount * g.allocated / nullif(v_total, 0), 2))
          OVER (ORDER BY g.order_id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS prior_fee
      FROM grouped g
    )
    SELECT order_id, 'bank_fee', 'Customer remittance bank fee allocation', 'Bank',
      coalesce(v_batch.payer_date, current_date),
      CASE WHEN rn = cnt THEN round(v_batch.bank_fee_amount - coalesce(prior_fee, 0), 2)
           ELSE round(v_batch.bank_fee_amount * allocated / nullif(v_total, 0), 2) END,
      v_batch.currency, v_batch.fx_rate_to_cny, coalesce(v_batch.payer_date, current_date),
      v_batch.bank_reference, 'approved', 'Automatically allocated from verified customer remittance',
      p_batch_id, auth.uid(), auth.uid(), now()
    FROM ranked
    WHERE CASE WHEN rn = cnt THEN round(v_batch.bank_fee_amount - coalesce(prior_fee, 0), 2)
               ELSE round(v_batch.bank_fee_amount * allocated / nullif(v_total, 0), 2) END > 0
    ON CONFLICT (source_receipt_batch_id, order_id)
      WHERE source_receipt_batch_id IS NOT NULL DO NOTHING;
  END IF;

  FOR v_row IN
    SELECT p.id, p.amount, p.due_date, p.currency,
      (SELECT coalesce(sum(a.allocated_amount), 0)
       FROM public.crm_finance_receipt_allocations a
       JOIN public.crm_finance_receipt_batches b ON b.id = a.batch_id
       WHERE a.order_payment_id = p.id AND b.status = 'verified') AS total_received,
      (SELECT max(b.payer_date)
       FROM public.crm_finance_receipt_allocations a
       JOIN public.crm_finance_receipt_batches b ON b.id = a.batch_id
       WHERE a.order_payment_id = p.id AND b.status = 'verified') AS last_received
    FROM public.crm_order_payments p
    JOIN public.crm_finance_receipt_allocations a ON a.order_payment_id = p.id
    WHERE a.batch_id = p_batch_id
    GROUP BY p.id
  LOOP
    UPDATE public.crm_order_payments
    SET status = CASE WHEN v_row.total_received >= v_row.amount THEN 'received'
                      WHEN v_row.due_date IS NOT NULL AND v_row.due_date < current_date THEN 'overdue'
                      ELSE 'pending' END,
        received_date = CASE WHEN v_row.total_received >= v_row.amount
                             THEN coalesce(v_row.last_received, current_date)
                             ELSE v_row.last_received END,
        updated_at = now()
    WHERE id = v_row.id;
  END LOOP;

  RETURN jsonb_build_object(
    'batch_id', p_batch_id,
    'allocated_amount', v_total,
    'unallocated_overpayment', round(v_batch.received_amount - v_total, 2),
    'bank_fee_amount', v_batch.bank_fee_amount,
    'currency', v_batch.currency
  );
END;
$function$;

CREATE OR REPLACE FUNCTION private.crm_finance_receipt_batch_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  v_role text;
BEGIN
  v_role := private.crm_current_role();

  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NULL OR coalesce(v_role, '') NOT IN ('admin', 'finance', 'sales') THEN
      RAISE EXCEPTION 'Role cannot submit customer remittances';
    END IF;
    IF NEW.submitted_by IS DISTINCT FROM auth.uid() OR NEW.status <> 'submitted' THEN
      RAISE EXCEPTION 'A remittance must be submitted by the current user in submitted status';
    END IF;
    IF v_role = 'sales' AND NOT EXISTS (
      SELECT 1 FROM public.crm_orders o
      WHERE o.customer_id = NEW.customer_id AND o.owner_id = auth.uid()
    ) THEN
      RAISE EXCEPTION 'Sales users may only submit remittances for customers they own';
    END IF;
    RETURN NEW;
  END IF;

  IF auth.uid() IS NULL OR coalesce(v_role, '') NOT IN ('admin', 'finance') THEN
    RAISE EXCEPTION 'Only finance or admin may review customer remittances';
  END IF;
  IF OLD.status <> 'submitted' OR NEW.status NOT IN ('verified', 'rejected')
     OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
     OR NEW.remittance_amount IS DISTINCT FROM OLD.remittance_amount
     OR NEW.received_amount IS DISTINCT FROM OLD.received_amount
     OR NEW.bank_fee_amount IS DISTINCT FROM OLD.bank_fee_amount
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.fx_rate_to_cny IS DISTINCT FROM OLD.fx_rate_to_cny
     OR NEW.payer_name IS DISTINCT FROM OLD.payer_name
     OR NEW.payer_date IS DISTINCT FROM OLD.payer_date
     OR NEW.bank_reference IS DISTINCT FROM OLD.bank_reference
     OR NEW.remittance_reference IS DISTINCT FROM OLD.remittance_reference
     OR NEW.payment_method IS DISTINCT FROM OLD.payment_method
     OR NEW.proof_url IS DISTINCT FROM OLD.proof_url
     OR NEW.submitted_by IS DISTINCT FROM OLD.submitted_by THEN
    RAISE EXCEPTION 'Remittance evidence is immutable after submission; only finance review fields may change';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.crm_finance_receipt_allocation_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  v_batch public.crm_finance_receipt_batches%rowtype;
  v_payment public.crm_order_payments%rowtype;
  v_customer_id uuid;
  v_owner_id uuid;
  v_role text;
  v_allocated numeric(16,2);
  v_received numeric(16,2);
  v_open numeric(16,2);
BEGIN
  v_role := private.crm_current_role();

  SELECT * INTO v_batch
  FROM public.crm_finance_receipt_batches
  WHERE id = NEW.batch_id
  FOR UPDATE;

  SELECT * INTO v_payment
  FROM public.crm_order_payments
  WHERE id = NEW.order_payment_id
  FOR UPDATE;

  IF v_batch.id IS NULL OR v_payment.id IS NULL THEN
    RAISE EXCEPTION 'Receipt batch or receivable milestone not found';
  END IF;
  IF v_batch.currency <> v_payment.currency THEN
    RAISE EXCEPTION 'Receipt currency must match the receivable currency';
  END IF;
  IF abs(NEW.amount_cny_snapshot - round(NEW.allocated_amount * v_batch.fx_rate_to_cny, 2)) > 0.01 THEN
    RAISE EXCEPTION 'Allocation CNY snapshot must match the remittance FX rate';
  END IF;

  SELECT customer_id, owner_id
  INTO v_customer_id, v_owner_id
  FROM public.crm_orders
  WHERE id = v_payment.order_id;

  IF v_customer_id IS DISTINCT FROM v_batch.customer_id THEN
    RAISE EXCEPTION 'Allocation order customer must match the remittance customer';
  END IF;
  IF auth.uid() IS NULL OR NOT (
    coalesce(v_role, '') IN ('admin', 'finance')
    OR (v_role = 'sales' AND v_owner_id = auth.uid() AND v_batch.submitted_by = auth.uid())
  ) THEN
    RAISE EXCEPTION 'Not permitted to allocate this customer remittance';
  END IF;
  IF v_batch.status <> 'submitted' THEN
    RAISE EXCEPTION 'Only submitted remittances can be allocated';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Receipt allocation rows are immutable';
  END IF;

  SELECT coalesce(sum(allocated_amount), 0)
  INTO v_allocated
  FROM public.crm_finance_receipt_allocations
  WHERE batch_id = NEW.batch_id;

  IF v_allocated + NEW.allocated_amount > v_batch.received_amount THEN
    RAISE EXCEPTION 'Total allocation cannot exceed the bank amount actually received';
  END IF;

  SELECT
    coalesce((SELECT sum(r.amount)
              FROM public.crm_finance_receipts r
              WHERE r.order_payment_id = NEW.order_payment_id AND r.status = 'verified'), 0)
    + coalesce((SELECT sum(a.allocated_amount)
                FROM public.crm_finance_receipt_allocations a
                JOIN public.crm_finance_receipt_batches b ON b.id = a.batch_id
                WHERE a.order_payment_id = NEW.order_payment_id AND b.status = 'verified'), 0)
  INTO v_received;

  SELECT
    coalesce((SELECT sum(r.amount)
              FROM public.crm_finance_receipts r
              WHERE r.order_payment_id = NEW.order_payment_id AND r.status = 'submitted'), 0)
    + coalesce((SELECT sum(a.allocated_amount)
                FROM public.crm_finance_receipt_allocations a
                JOIN public.crm_finance_receipt_batches b ON b.id = a.batch_id
                WHERE a.order_payment_id = NEW.order_payment_id AND b.status = 'submitted'), 0)
  INTO v_open;

  IF v_payment.status IN ('cancelled', 'received') THEN
    RAISE EXCEPTION 'Cannot allocate to a received or cancelled receivable';
  END IF;
  IF v_received + v_open + NEW.allocated_amount > v_payment.amount THEN
    RAISE EXCEPTION 'Allocation exceeds the remaining receivable balance';
  END IF;

  RETURN NEW;
END;
$function$;

NOTIFY pgrst, 'reload schema';
