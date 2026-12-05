drop policy if exists crm_quote_settings_sales_read on public.crm_quote_settings;
create policy crm_quote_settings_sales_read on public.crm_quote_settings for select to authenticated
using ((select private.crm_current_role()) in ('admin','sales'));