-- Finance ledger hardening: immutable approved terms and balanced receivables.
-- Existing business records are not rewritten or deleted.

CREATE OR REPLACE FUNCTION private.crm_order_payment_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  v_order_total numeric(16,2);
  v_existing_total numeric(16,2);
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(NEW.order_id::text, 0)
    );

    SELECT CASE
      WHEN NEW.currency = 'USD' THEN o.total_usd
      WHEN NEW.currency = 'CNY' THEN o.total_cny
      ELSE NULL
    END
    INTO v_order_total
    FROM public.crm_orders o
    WHERE o.id = NEW.order_id;

    IF v_order_total IS NULL OR v_order_total <= 0 THEN
      RAISE EXCEPTION 'Order total for the receivable currency must be greater than zero';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.crm_order_payments p
      WHERE p.order_id = NEW.order_id
        AND p.status <> 'cancelled'
        AND p.currency <> NEW.currency
    ) THEN
      RAISE EXCEPTION 'An order cannot mix USD and CNY receivable milestones';
    END IF;

    SELECT coalesce(sum(p.amount), 0)
    INTO v_existing_total
    FROM public.crm_order_payments p
    WHERE p.order_id = NEW.order_id
      AND p.currency = NEW.currency
      AND p.status <> 'cancelled';

    IF v_existing_total + NEW.amount > v_order_total THEN
      RAISE EXCEPTION 'Active receivable milestones cannot exceed the order total';
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.order_id IS DISTINCT FROM OLD.order_id
     OR NEW.payment_type IS DISTINCT FROM OLD.payment_type
     OR NEW.amount IS DISTINCT FROM OLD.amount
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.fx_rate_to_cny IS DISTINCT FROM OLD.fx_rate_to_cny
     OR NEW.amount_cny_snapshot IS DISTINCT FROM OLD.amount_cny_snapshot THEN
    RAISE EXCEPTION 'Receivable financial terms are immutable; cancel and recreate a corrected milestone';
  END IF;

  IF OLD.status IN ('received', 'cancelled')
     AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'Received or cancelled receivables cannot be reopened or changed';
  END IF;

  IF NEW.status = 'received' AND NEW.received_date IS NULL THEN
    NEW.received_date := current_date;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS crm_order_payments_guard_trigger ON public.crm_order_payments;
CREATE TRIGGER crm_order_payments_guard_trigger
BEFORE INSERT OR UPDATE ON public.crm_order_payments
FOR EACH ROW EXECUTE FUNCTION private.crm_order_payment_guard();

CREATE OR REPLACE FUNCTION private.crm_finance_payable_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  v_ledger_update boolean;
BEGIN
  v_ledger_update := coalesce(
    current_setting('app.crm_finance_payment_ledger', true), 'off'
  ) = 'on';

  IF NEW.project_id IS DISTINCT FROM OLD.project_id
     OR NEW.order_id IS DISTINCT FROM OLD.order_id
     OR NEW.supplier_name IS DISTINCT FROM OLD.supplier_name
     OR NEW.supplier_invoice_no IS DISTINCT FROM OLD.supplier_invoice_no
     OR NEW.payment_label IS DISTINCT FROM OLD.payment_label
     OR NEW.amount IS DISTINCT FROM OLD.amount
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.fx_rate_to_cny IS DISTINCT FROM OLD.fx_rate_to_cny
     OR NEW.fx_rate_date IS DISTINCT FROM OLD.fx_rate_date
     OR NEW.amount_cny_snapshot IS DISTINCT FROM OLD.amount_cny_snapshot
     OR NEW.due_date IS DISTINCT FROM OLD.due_date
     OR NEW.notes IS DISTINCT FROM OLD.notes
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Supplier payable terms are immutable; reject and re-enter corrections';
  END IF;

  IF NEW.paid_amount IS DISTINCT FROM OLD.paid_amount AND NOT v_ledger_update THEN
    RAISE EXCEPTION 'paid_amount is derived from immutable supplier payment ledger entries';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status = 'pending_approval'
       AND NEW.status IN ('approved', 'rejected') THEN
      IF NEW.status = 'approved'
         AND (NEW.approved_by IS DISTINCT FROM auth.uid() OR NEW.approved_at IS NULL) THEN
        RAISE EXCEPTION 'Approval must record the current finance reviewer and timestamp';
      END IF;
    ELSIF v_ledger_update
       AND OLD.status IN ('approved', 'partially_paid')
       AND NEW.status IN ('partially_paid', 'paid') THEN
      NULL;
    ELSE
      RAISE EXCEPTION 'Invalid supplier payable status transition';
    END IF;
  END IF;

  IF (NEW.approved_by IS DISTINCT FROM OLD.approved_by
      OR NEW.approved_at IS DISTINCT FROM OLD.approved_at)
     AND NOT (OLD.status = 'pending_approval'
              AND NEW.status IN ('approved', 'rejected')) THEN
    RAISE EXCEPTION 'Supplier approval metadata is immutable after review';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.crm_finance_expense_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF NEW.amount IS DISTINCT FROM OLD.amount
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.fx_rate_to_cny IS DISTINCT FROM OLD.fx_rate_to_cny
     OR NEW.fx_rate_date IS DISTINCT FROM OLD.fx_rate_date
     OR NEW.expense_date IS DISTINCT FROM OLD.expense_date
     OR NEW.expense_category IS DISTINCT FROM OLD.expense_category
     OR NEW.project_id IS DISTINCT FROM OLD.project_id
     OR NEW.order_id IS DISTINCT FROM OLD.order_id
     OR NEW.proof_url IS DISTINCT FROM OLD.proof_url
     OR NEW.description IS DISTINCT FROM OLD.description
     OR NEW.vendor_name IS DISTINCT FROM OLD.vendor_name
     OR NEW.invoice_reference IS DISTINCT FROM OLD.invoice_reference
     OR NEW.source_receipt_batch_id IS DISTINCT FROM OLD.source_receipt_batch_id
     OR NEW.notes IS DISTINCT FROM OLD.notes
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Expense evidence and financial terms are immutable; reject and re-enter corrections';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status <> 'submitted' OR NEW.status NOT IN ('approved', 'rejected') THEN
      RAISE EXCEPTION 'Invalid expense review status transition';
    END IF;
    IF NEW.reviewed_by IS DISTINCT FROM auth.uid() OR NEW.reviewed_at IS NULL THEN
      RAISE EXCEPTION 'Expense review must record the current reviewer and timestamp';
    END IF;
  ELSIF NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
     OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at THEN
    RAISE EXCEPTION 'Expense review metadata can only change during the review transition';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.crm_finance_receipt_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  v_currency text;
  v_payment_status text;
  v_payment_amount numeric(16,2);
  v_received numeric(16,2);
  v_open numeric(16,2);
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT currency, status, amount
    INTO v_currency, v_payment_status, v_payment_amount
    FROM public.crm_order_payments
    WHERE id = NEW.order_payment_id
    FOR UPDATE;

    IF v_currency IS NULL OR NEW.currency <> v_currency THEN
      RAISE EXCEPTION 'Receipt currency must match the selected receivable installment.';
    END IF;
    IF v_payment_status IN ('received', 'cancelled') THEN
      RAISE EXCEPTION 'Cannot submit another receipt for a received or cancelled receivable.';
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

    IF v_received + v_open + NEW.amount > v_payment_amount THEN
      RAISE EXCEPTION 'Receipt exceeds the remaining receivable balance across all receipt channels.';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status <> 'submitted' THEN
    RAISE EXCEPTION 'Only submitted receipts can be reviewed.';
  END IF;
  IF NEW.order_payment_id IS DISTINCT FROM OLD.order_payment_id
     OR NEW.amount IS DISTINCT FROM OLD.amount
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.payment_method IS DISTINCT FROM OLD.payment_method
     OR NEW.bank_reference IS DISTINCT FROM OLD.bank_reference
     OR NEW.remittance_reference IS DISTINCT FROM OLD.remittance_reference
     OR NEW.payer_name IS DISTINCT FROM OLD.payer_name
     OR NEW.payer_date IS DISTINCT FROM OLD.payer_date
     OR NEW.proof_url IS DISTINCT FROM OLD.proof_url
     OR NEW.submitted_by IS DISTINCT FROM OLD.submitted_by THEN
    RAISE EXCEPTION 'Receipt evidence fields are immutable after submission.';
  END IF;
  IF NEW.status NOT IN ('verified', 'rejected') THEN
    RAISE EXCEPTION 'Receipt review must set verified or rejected.';
  END IF;
  IF NEW.reviewed_by IS DISTINCT FROM auth.uid() OR NEW.reviewed_at IS NULL THEN
    RAISE EXCEPTION 'Receipt review must record the current reviewer and timestamp.';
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
  IF v_role NOT IN ('admin', 'finance')
     AND NOT (v_role = 'sales' AND v_owner_id = auth.uid() AND v_batch.submitted_by = auth.uid()) THEN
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

REVOKE UPDATE ON TABLE public.crm_finance_receipt_allocations
FROM PUBLIC, anon, authenticated;

-- New customer receipts must use the batch-and-allocation workflow. Keep the
-- legacy ledger readable/reviewable for historical records, but stop new inserts.
REVOKE INSERT ON TABLE public.crm_finance_receipts
FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS crm_finance_receipts_insert ON public.crm_finance_receipts;

NOTIFY pgrst, 'reload schema';
