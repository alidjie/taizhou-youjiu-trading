-- Capture buyer contact channels and the channel they explicitly prefer.
alter table public.inquiries add column if not exists wechat text, add column if not exists preferred_contact_method text not null default 'email';
alter table public.inquiries drop constraint if exists inquiries_preferred_contact_method_check;
alter table public.inquiries add constraint inquiries_preferred_contact_method_check check (preferred_contact_method = any (array['email','whatsapp','wechat','phone']));
alter table public.crm_customers add column if not exists wechat text, add column if not exists preferred_contact_method text;
alter table public.crm_customers drop constraint if exists crm_customers_preferred_contact_method_check;
alter table public.crm_customers add constraint crm_customers_preferred_contact_method_check check (preferred_contact_method is null or preferred_contact_method = any (array['email','whatsapp','wechat','phone']));
comment on column public.inquiries.phone is 'Buyer-provided telephone/mobile number; distinct from WhatsApp.';
comment on column public.inquiries.whatsapp is 'Buyer-provided WhatsApp number.';
comment on column public.inquiries.wechat is 'Buyer-provided WeChat ID.';
comment on column public.inquiries.preferred_contact_method is 'Contact channel explicitly selected by the buyer on the inquiry form.';
comment on column public.crm_customers.wechat is 'Customer WeChat ID copied from a reviewed website inquiry.';
comment on column public.crm_customers.preferred_contact_method is 'Customer preferred communication channel, confirmed from inquiry or by sales.';
