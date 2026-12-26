-- Store the official WeCom external-contact identifier separately from a buyer's personal WeChat ID.
-- A WeChat ID is not a WeCom external_userid and must never be used as a provider recipient.
alter table public.crm_customers
  add column if not exists wecom_external_userid text,
  add column if not exists wecom_contact_verified_at timestamptz;

create unique index if not exists crm_customers_wecom_external_userid_unique
  on public.crm_customers(wecom_external_userid)
  where wecom_external_userid is not null and length(trim(wecom_external_userid)) > 0;

comment on column public.crm_customers.wecom_external_userid is
  'Official WeCom external contact user ID obtained from the enterprise WeChat customer-contact integration; distinct from the buyer personal WeChat ID.';
comment on column public.crm_customers.wecom_contact_verified_at is
  'Timestamp when an administrator verified the WeCom external contact mapping.';
