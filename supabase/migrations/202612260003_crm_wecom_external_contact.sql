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

-- Only administrators may create or change the official provider identity mapping.
create or replace function private.enforce_crm_wecom_external_contact_admin()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if current_user in ('postgres', 'service_role') then
    return new;
  end if;

  if (select private.crm_current_role()) is distinct from 'admin' then
    if tg_op = 'INSERT' then
      if nullif(trim(new.wecom_external_userid), '') is not null
         or new.wecom_contact_verified_at is not null then
        raise exception 'Only CRM administrators may set a WeCom external contact mapping';
      end if;
    elsif nullif(trim(new.wecom_external_userid), '') is distinct from nullif(trim(old.wecom_external_userid), '')
       or new.wecom_contact_verified_at is distinct from old.wecom_contact_verified_at then
      raise exception 'Only CRM administrators may change a WeCom external contact mapping';
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists crm_customers_wecom_external_contact_admin on public.crm_customers;
create trigger crm_customers_wecom_external_contact_admin
before insert or update of wecom_external_userid, wecom_contact_verified_at
on public.crm_customers
for each row execute function private.enforce_crm_wecom_external_contact_admin();
