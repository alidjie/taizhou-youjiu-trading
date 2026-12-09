-- Prevent a website inquiry from being converted into more than one CRM customer.
-- Existing data was checked before adding this partial unique index; NULL remains allowed.
create unique index if not exists crm_customers_source_inquiry_id_unique
  on public.crm_customers (source_inquiry_id)
  where source_inquiry_id is not null;
