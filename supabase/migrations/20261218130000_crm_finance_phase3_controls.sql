-- Finance Phase 3 controls: payment-plan RPC, FX report correction, least-privilege grants.
-- No business rows are deleted or rewritten.

CREATE OR REPLACE FUNCTION public.crm_finance_create_payment_plan(
  p_order_id uuid,
  p_currency text,
  p_installments jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_role text;
  v_order public.crm_orders%rowtype;
  v_total numeric(16,2);
  v_count integer;
  v_percent_total numeric(12,4);
  v_valid boolean;
  v_item record;
  v_amount numeric(16,2);
  v_cny_amount numeric(16,2);
  v_fx_rate numeric(18,8);
  v_allocated numeric(16,2) := 0;
  v_cny_allocated numeric(16,2) := 0;
  v_inserted integer := 0;
BEGIN
  v_role := private.crm_current_role();
  IF auth.uid() IS NULL OR coalesce(v_role, '') NOT IN ('admin', 'finance') THEN
    RAISE EXCEPTION 'Only finance or admin may create contract payment plans';
  END IF;

  IF p_currency IS NULL OR p_currency NOT IN ('USD', 'CNY') THEN
    RAISE EXCEPTION 'Payment plan currency must be USD or CNY';
  END IF;

  IF coalesce(jsonb_typeof(p_installments), '') <> 'array' THEN
    RAISE EXCEPTION 'Installments must be supplied as a JSON array';
  END IF;
  IF jsonb_array_length(p_installments) < 2 OR jsonb_array_length(p_installments) > 12 THEN
    RAISE EXCEPTION 'Payment plan must contain between 2 and 12 installments';
  END IF;

  SELECT count(*),
         coalesce(sum(x.amount_percent), 0),
         bool_and(
           x.payment_type IN ('deposit', 'other', 'balance')
           AND nullif(btrim(x.stage_label), '') IS NOT NULL
           AND length(x.stage_label) <= 120
           AND x.amount_percent > 0
           AND x.due_date IS NOT NULL
         )
    INTO v_count, v_percent_total, v_valid
  FROM jsonb_to_recordset(p_installments) AS x(
    payment_type text,
    stage_label text,
    amount_percent numeric,
    due_date date
  );

  IF v_count < 2 OR NOT coalesce(v_valid, false)
     OR abs(v_percent_total - 100) > 0.01 THEN
    RAISE EXCEPTION 'Installments require valid types, labels, positive percentages, due dates, and a 100 percent total';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_order_id::text, 0));

  SELECT *
    INTO v_order
  FROM public.crm_orders
  WHERE id = p_order_id;

  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;
  IF v_order.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cannot create a payment plan for a cancelled order';
  END IF;

  v_total := CASE WHEN p_currency = 'USD' THEN v_order.total_usd ELSE v_order.total_cny END;
  IF v_total IS NULL OR v_total <= 0 THEN
    RAISE EXCEPTION 'Order total for the selected currency must be greater than zero';
  END IF;

  IF p_currency = 'CNY' THEN
    v_fx_rate := 1;
  ELSIF v_order.total_cny IS NOT NULL AND v_order.total_cny > 0 THEN
    v_fx_rate := v_order.total_cny / v_order.total_usd;
  ELSE
    v_fx_rate := NULL;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.crm_order_payments
    WHERE order_id = p_order_id
      AND status <> 'cancelled'
  ) THEN
    RAISE EXCEPTION 'An active payment plan already exists for this order; cancel the old plan before replacing it';
  END IF;

  FOR v_item IN
    SELECT
      e.ordinality,
      e.value ->> 'payment_type' AS payment_type,
      btrim(e.value ->> 'stage_label') AS stage_label,
      (e.value ->> 'amount_percent')::numeric AS amount_percent,
      (e.value ->> 'due_date')::date AS due_date
    FROM jsonb_array_elements(p_installments) WITH ORDINALITY AS e(value, ordinality)
    ORDER BY e.ordinality
  LOOP
    IF v_item.ordinality = v_count THEN
      v_amount := round(v_total - v_allocated, 2);
    ELSE
      v_amount := round(v_total * v_item.amount_percent / 100, 2);
    END IF;

    IF v_amount <= 0 THEN
      RAISE EXCEPTION 'Installment amount rounded to zero; adjust the percentage distribution';
    END IF;

    IF p_currency = 'CNY' THEN
      v_cny_amount := v_amount;
    ELSIF v_order.total_cny IS NOT NULL AND v_order.total_cny > 0 THEN
      IF v_item.ordinality = v_count THEN
        v_cny_amount := round(v_order.total_cny - v_cny_allocated, 2);
      ELSE
        v_cny_amount := round(v_order.total_cny * v_item.amount_percent / 100, 2);
      END IF;
    ELSE
      v_cny_amount := NULL;
    END IF;

    INSERT INTO public.crm_order_payments (
      order_id, payment_type, amount, currency, status, due_date,
      reference, created_by, fx_rate_to_cny, amount_cny_snapshot
    ) VALUES (
      p_order_id, v_item.payment_type, v_amount, p_currency, 'pending',
      v_item.due_date, v_item.stage_label, auth.uid(), v_fx_rate, v_cny_amount
    );

    v_allocated := v_allocated + v_amount;
    v_cny_allocated := v_cny_allocated + coalesce(v_cny_amount, 0);
    v_inserted := v_inserted + 1;
  END LOOP;

  IF v_allocated <> v_total THEN
    RAISE EXCEPTION 'Payment plan total does not reconcile to the order total';
  END IF;
  IF p_currency = 'USD' AND v_order.total_cny IS NOT NULL
     AND v_order.total_cny > 0 AND v_cny_allocated <> round(v_order.total_cny, 2) THEN
    RAISE EXCEPTION 'Payment plan CNY baseline does not reconcile to the order CNY total';
  END IF;

  RETURN v_inserted;
END;
$function$;

ALTER FUNCTION public.crm_finance_submit_receipt_batch(uuid, numeric, numeric, numeric, text, numeric, text, date, text, text, text, text, jsonb) SECURITY INVOKER;
ALTER FUNCTION public.crm_finance_verify_receipt_batch(uuid) SECURITY INVOKER;

REVOKE ALL ON FUNCTION public.crm_finance_create_payment_plan(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_finance_create_payment_plan(uuid, text, jsonb) TO authenticated, service_role;

CREATE OR REPLACE VIEW public.crm_finance_fx_profit_report
WITH (security_invoker = true)
AS
SELECT
  'supplier_payment'::text AS source_type,
  pp.id AS transaction_id,
  pay.project_id,
  pay.order_id,
  pay.supplier_name,
  pp.currency,
  pp.amount,
  pp.fx_rate_to_cny,
  pp.amount_cny_snapshot,
  (pay.amount_cny_snapshot * pp.amount / NULLIF(pay.amount, 0::numeric) - pp.amount_cny_snapshot)::numeric(16,2) AS fx_gain_loss_cny,
  pp.paid_date AS transaction_date
FROM public.crm_finance_payable_payments pp
JOIN public.crm_finance_payables pay ON pay.id = pp.payable_id
UNION ALL
SELECT
  'customer_receipt'::text AS source_type,
  a.id AS transaction_id,
  fp.id AS project_id,
  o.id AS order_id,
  'Customer receipt'::text AS supplier_name,
  b.currency,
  a.allocated_amount AS amount,
  b.fx_rate_to_cny,
  a.amount_cny_snapshot,
  (a.amount_cny_snapshot - p.amount_cny_snapshot * a.allocated_amount / NULLIF(p.amount, 0::numeric))::numeric(16,2) AS fx_gain_loss_cny,
  coalesce(b.payer_date, b.created_at::date) AS transaction_date
FROM public.crm_finance_receipt_allocations a
JOIN public.crm_finance_receipt_batches b
  ON b.id = a.batch_id AND b.status = 'verified'
JOIN public.crm_order_payments p ON p.id = a.order_payment_id
JOIN public.crm_orders o ON o.id = p.order_id
LEFT JOIN public.crm_finance_projects fp ON fp.order_id = o.id;

-- Report views are read-only API surfaces; RLS on underlying tables remains authoritative.
REVOKE ALL ON TABLE
  public.crm_finance_order_profit_report,
  public.crm_finance_project_profit_report,
  public.crm_finance_fx_profit_report,
  public.crm_finance_sales_directory
FROM anon, authenticated;
GRANT SELECT ON TABLE
  public.crm_finance_order_profit_report,
  public.crm_finance_project_profit_report,
  public.crm_finance_fx_profit_report,
  public.crm_finance_sales_directory
TO authenticated, service_role;

-- The audit trail is append-only; its SECURITY DEFINER triggers continue to write rows.
REVOKE ALL ON TABLE public.crm_finance_audit_log FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
ON TABLE public.crm_finance_audit_log FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.crm_finance_audit_log TO authenticated, service_role;

-- The legacy receipt ledger remains in use by the current FinanceDashboard.
REVOKE ALL ON TABLE public.crm_finance_receipts FROM anon;
DROP POLICY IF EXISTS crm_finance_receipts_delete ON public.crm_finance_receipts;

-- Prevent hard deletion of financial source records. Use rejection, cancellation,
-- correction/re-entry, or compensating entries so the audit trail remains intact.
REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER
ON TABLE
  public.crm_order_payments,
  public.crm_finance_receipts,
  public.crm_finance_projects,
  public.crm_finance_payables,
  public.crm_finance_payable_payments,
  public.crm_finance_expenses,
  public.crm_finance_fx_rates,
  public.crm_finance_receipt_batches,
  public.crm_finance_receipt_allocations
FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS crm_order_payments_delete ON public.crm_order_payments;

NOTIFY pgrst, 'reload schema';
