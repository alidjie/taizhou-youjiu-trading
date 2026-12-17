-- Harden the payment-plan RPC: execute as caller and let RLS enforce
-- order visibility and crm_order_payments INSERT permissions.
alter function public.crm_finance_create_payment_plan(uuid,text,jsonb) security invoker;
revoke all on function public.crm_finance_create_payment_plan(uuid,text,jsonb) from public, anon;
grant execute on function public.crm_finance_create_payment_plan(uuid,text,jsonb) to authenticated;
