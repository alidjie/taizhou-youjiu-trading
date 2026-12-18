-- Use transaction advisory locks in the allocation trigger.
-- SELECT FOR UPDATE is filtered by UPDATE RLS policies and therefore cannot
-- be used by Sales on their own submitted batch or receivable rows.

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

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('finance-batch:' || NEW.batch_id::text, 0)
  );
  SELECT * INTO v_batch
  FROM public.crm_finance_receipt_batches
  WHERE id = NEW.batch_id;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('finance-payment:' || NEW.order_payment_id::text, 0)
  );
  SELECT * INTO v_payment
  FROM public.crm_order_payments
  WHERE id = NEW.order_payment_id;

  IF v_batch.id IS NULL OR v_payment.id IS NULL THEN
    RAISE EXCEPTION 'Receipt batch or receivable milestone not found or not visible to this user';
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
