-- Remove the remaining anonymous table-level read grant on order payment records.
REVOKE ALL ON TABLE public.crm_order_payments FROM anon;
