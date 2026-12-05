alter table public.crm_customers drop constraint if exists crm_customers_source_check;
alter table public.crm_customers add constraint crm_customers_source_check
check (source = any (array['manual','website_inquiry','referral','trade_show','website','website_quote','other']::text[]));

alter table public.crm_quote_email_logs drop constraint if exists crm_quote_email_logs_method_check;
alter table public.crm_quote_email_logs add constraint crm_quote_email_logs_method_check
check (method = any (array['email_client','copied','manual','provider_api','resend']::text[]));