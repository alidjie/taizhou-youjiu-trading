-- YOUJIU CRM finance phase 2: least-privilege sales directory for receivables reporting.
-- The view exposes only active sales display fields and performs an explicit role check.
create or replace view public.crm_finance_sales_directory
with (security_invoker = false)
as
select p.user_id, p.full_name, p.username
from public.crm_user_profiles p
where p.role = 'sales'
  and p.is_active = true
  and private.crm_current_role() in ('admin','finance');

revoke all on public.crm_finance_sales_directory from public, anon;
grant select on public.crm_finance_sales_directory to authenticated;

comment on view public.crm_finance_sales_directory is
'Limited active sales display directory for finance receivables reporting. Access gated to admin and finance via private.crm_current_role().';
