-- Public quotation pricing is deliberately isolated from factory/internal costs.
create table if not exists public.crm_public_quote_prices (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products(id) on delete cascade,
  price_basis text not null check (price_basis in ('SKD_USD','CKD_USD','SKD_CNY','CKD_CNY')),
  currency text not null check (currency in ('USD','CNY')),
  unit_price numeric(16,4) not null check (unit_price > 0),
  min_order_quantity integer not null default 1 check (min_order_quantity > 0),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  is_active boolean not null default true,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(product_id,price_basis),
  check ((status='approved' and approved_by is not null and approved_at is not null) or status<>'approved')
);
create index if not exists crm_public_quote_prices_product_status_idx on public.crm_public_quote_prices(product_id,status,is_active);
alter table public.crm_public_quote_prices enable row level security;
drop policy if exists crm_public_quote_prices_admin_all on public.crm_public_quote_prices;
create policy crm_public_quote_prices_admin_all on public.crm_public_quote_prices for all to authenticated
using ((select private.crm_current_role())='admin')
with check ((select private.crm_current_role())='admin');
drop policy if exists crm_public_quote_prices_sales_read on public.crm_public_quote_prices;
create policy crm_public_quote_prices_sales_read on public.crm_public_quote_prices for select to authenticated
using ((select private.crm_current_role()) in ('admin','sales') and status='approved' and is_active=true);
grant select,insert,update,delete on public.crm_public_quote_prices to authenticated;

create table if not exists public.crm_quote_settings (
  id uuid primary key default gen_random_uuid(),
  singleton boolean not null default true unique check (singleton),
  quote_number_format text not null default 'YJ{YY}{MM}{DD}{SEQ3}',
  default_incoterm text not null default 'FOB',
  default_payment_terms text not null default '30% T/T deposit, balance payable by T/T before shipment.',
  default_validity_days integer not null default 30 check (default_validity_days between 1 and 365),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.crm_quote_settings(singleton) values(true) on conflict(singleton) do nothing;
alter table public.crm_quote_settings enable row level security;
drop policy if exists crm_quote_settings_admin_all on public.crm_quote_settings;
create policy crm_quote_settings_admin_all on public.crm_quote_settings for all to authenticated
using ((select private.crm_current_role())='admin')
with check ((select private.crm_current_role())='admin');
grant select,insert,update on public.crm_quote_settings to authenticated;

create table if not exists public.crm_quote_number_counters (
  quote_date date primary key,
  last_value integer not null check(last_value between 1 and 999)
);
alter table public.crm_quote_number_counters enable row level security;
revoke all on public.crm_quote_number_counters from anon,authenticated;

create or replace function public.crm_next_quote_number()
returns text
language plpgsql
security definer
set search_path=''
as $$
declare
  v_date date := (now() at time zone 'Asia/Shanghai')::date;
  v_seq integer;
  v_format text;
  v_result text;
begin
  insert into public.crm_quote_number_counters(quote_date,last_value)
  values(v_date,1)
  on conflict(quote_date) do update
    set last_value=public.crm_quote_number_counters.last_value+1
  returning last_value into v_seq;

  if v_seq > 999 then raise exception 'Daily quotation number limit reached'; end if;

  select quote_number_format into v_format
  from public.crm_quote_settings where singleton=true;

  v_format := coalesce(v_format,'YJ{YY}{MM}{DD}{SEQ3}');
  if position('{YY}' in v_format)=0 or position('{MM}' in v_format)=0
     or position('{DD}' in v_format)=0 or position('{SEQ3}' in v_format)=0
     or length(v_format)>60 then
    raise exception 'Invalid quotation number format';
  end if;
  v_result := replace(v_format,'{YY}',to_char(v_date,'YY'));
  v_result := replace(v_result,'{MM}',to_char(v_date,'MM'));
  v_result := replace(v_result,'{DD}',to_char(v_date,'DD'));
  v_result := replace(v_result,'{SEQ3}',lpad(v_seq::text,3,'0'));
  return v_result;
end;
$$;
revoke all on function public.crm_next_quote_number() from public,anon,authenticated;

create or replace function public.crm_create_public_quote(p_customer jsonb,p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_customer public.crm_customers%rowtype;
  v_quote_id uuid;
  v_quote_no text;
  v_owner uuid;
  v_line jsonb;
  v_line_no integer := 0;
  v_product public.products%rowtype;
  v_public_price public.crm_public_quote_prices%rowtype;
  v_basis text;
  v_quantity numeric(14,2);
  v_total_usd numeric(16,2) := 0;
  v_total_cny numeric(16,2) := 0;
  v_settings public.crm_quote_settings%rowtype;
  v_brand jsonb := '{}'::jsonb;
  v_seller jsonb := '{}'::jsonb;
begin
  if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>20 then
    raise exception 'Please select between 1 and 20 products';
  end if;
  if length(trim(coalesce(p_customer->>'email','')))>254
     or trim(coalesce(p_customer->>'email','')) !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'A valid business email is required';
  end if;
  if length(trim(coalesce(p_customer->>'contact_name','')))<2
     or length(trim(coalesce(p_customer->>'country','')))<2 then
    raise exception 'Contact name and country are required';
  end if;

  select user_id into v_owner from public.crm_user_profiles
  where role='admin' and is_active=true order by created_at asc limit 1;
  if v_owner is null then raise exception 'No active CRM administrator is available for website quote ownership'; end if;

  select * into v_customer from public.crm_customers
  where lower(email)=lower(trim(p_customer->>'email'))
  order by created_at asc limit 1;

  if not found then
    insert into public.crm_customers(company_name,contact_name,email,phone,whatsapp,country,city,address,owner_id,source,status,tags,notes)
    values(
      coalesce(nullif(trim(p_customer->>'company_name'),''),trim(p_customer->>'contact_name')),
      trim(p_customer->>'contact_name'),lower(trim(p_customer->>'email')),
      nullif(trim(p_customer->>'phone'),''),nullif(trim(p_customer->>'whatsapp'),''),
      trim(p_customer->>'country'),nullif(trim(p_customer->>'city'),''),null,
      v_owner,'website_quote','prospect',array['website','auto_quote'],'Website product quote request'
    ) returning * into v_customer;
  else
    update public.crm_customers set
      company_name=coalesce(nullif(trim(p_customer->>'company_name'),''),company_name),
      contact_name=coalesce(nullif(trim(p_customer->>'contact_name'),''),contact_name),
      phone=coalesce(nullif(trim(p_customer->>'phone'),''),phone),
      whatsapp=coalesce(nullif(trim(p_customer->>'whatsapp'),''),whatsapp),
      country=coalesce(nullif(trim(p_customer->>'country'),''),country),
      city=coalesce(nullif(trim(p_customer->>'city'),''),city),
      updated_at=now()
    where id=v_customer.id returning * into v_customer;
    v_owner := v_customer.owner_id;
  end if;

  select * into v_settings from public.crm_quote_settings where singleton=true;
  if not found then raise exception 'Quotation settings are missing'; end if;
  select to_jsonb(b) into v_brand from public.crm_branding_settings b
    where b.scope='company' and b.factory_id is null order by b.updated_at desc limit 1;
  v_seller := jsonb_build_object(
    'company_name',coalesce(v_brand->>'legal_name','YOUJIU'),
    'address',coalesce(v_brand->>'address',''),
    'telephone',coalesce(v_brand->>'telephone',''),
    'email',coalesce(v_brand->>'email',''),
    'website',coalesce(v_brand->>'website','https://www.almcp.com')
  );

  v_quote_no := public.crm_next_quote_number();
  insert into public.crm_quotes(
    quote_no,customer_id,owner_id,status,valid_until,incoterm,payment_terms,
    seller_snapshot,buyer_snapshot,branding_snapshot,total_usd,total_cny,remarks
  ) values (
    v_quote_no,v_customer.id,v_owner,'draft',
    (now() at time zone 'Asia/Shanghai')::date + v_settings.default_validity_days,
    v_settings.default_incoterm,v_settings.default_payment_terms,
    v_seller,
    jsonb_build_object('company_name',v_customer.company_name,'contact_name',v_customer.contact_name,
      'email',v_customer.email,'phone',v_customer.phone,'whatsapp',v_customer.whatsapp,
      'country',v_customer.country,'city',v_customer.city,'address',v_customer.address),
    coalesce(v_brand,'{}'::jsonb),0,0,'Automatically generated from website product selection'
  ) returning id into v_quote_id;

  for v_line in select value from jsonb_array_elements(p_items)
  loop
    v_line_no := v_line_no+1;
    select * into v_product from public.products
      where id=v_line->>'product_id' and published=true;
    if not found then raise exception 'Selected product is not currently published'; end if;
    v_basis := upper(coalesce(v_line->>'price_basis',''));
    select * into v_public_price from public.crm_public_quote_prices
      where product_id=v_product.id and price_basis=v_basis and status='approved' and is_active=true;
    if not found then raise exception 'A selected product does not have an approved public quotation price'; end if;
    v_quantity := (v_line->>'quantity')::numeric;
    if v_quantity is null or v_quantity < v_public_price.min_order_quantity then
      raise exception 'Quantity is below the minimum order quantity for %',v_product.name;
    end if;
    if v_public_price.currency='USD' then v_total_usd:=v_total_usd+v_public_price.unit_price*v_quantity;
    else v_total_cny:=v_total_cny+v_public_price.unit_price*v_quantity; end if;

    insert into public.crm_quote_items(
      quote_id,product_id,factory_id,line_no,model_code,product_name,description,
      price_basis,quantity,packing_quantity,unit_price,line_total,product_snapshot,image_url
    ) values (
      v_quote_id,v_product.id,v_product.factory_id,v_line_no,v_product.model_code,v_product.name,
      v_product.short_description,v_basis,v_quantity,
      (select packing_quantity_40hq from public.crm_product_prices where product_id=v_product.id),
      v_public_price.unit_price,v_public_price.unit_price*v_quantity,
      jsonb_build_object('id',v_product.id,'slug',v_product.slug,'name',v_product.name,
        'model_code',v_product.model_code,'category',v_product.category,
        'specifications',v_product.specifications,'certifications',v_product.certifications,
        'custom_attributes',v_product.custom_attributes,'min_order_quantity',v_public_price.min_order_quantity,
        'currency',v_public_price.currency),
      coalesce(v_product.hero_image,v_product.image)
    );
  end loop;

  update public.crm_quotes set total_usd=v_total_usd,total_cny=v_total_cny where id=v_quote_id;
  return jsonb_build_object('id',v_quote_id,'quote_no',v_quote_no,'customer_id',v_customer.id,
    'owner_id',v_owner,'recipient',v_customer.email,'total_usd',v_total_usd,'total_cny',v_total_cny);
end;
$$;
revoke all on function public.crm_create_public_quote(jsonb,jsonb) from public;
grant execute on function public.crm_create_public_quote(jsonb,jsonb) to anon,authenticated;

create or replace function public.crm_record_public_quote_email(
  p_quote_id uuid,p_recipient text,p_subject text,p_message_id text,p_success boolean,p_error text default null
)
returns void language plpgsql security definer set search_path=''
as $$
declare v_quote public.crm_quotes%rowtype;
begin
  if coalesce(auth.role(),'')<>'service_role' then raise exception 'Service role required'; end if;
  select * into v_quote from public.crm_quotes where id=p_quote_id for update;
  if not found then raise exception 'Quote not found'; end if;
  insert into public.crm_quote_email_logs(quote_id,customer_id,logged_by,recipient,subject,body,method,sent_at,provider_message_id,metadata)
  values(p_quote_id,v_quote.customer_id,v_quote.owner_id,p_recipient,p_subject,
    case when p_success then 'Automated website quotation email sent.' else coalesce(p_error,'Email send failed') end,
    'resend',now(),p_message_id,jsonb_build_object('delivery_confirmed',p_success,'source','website_auto_quote','error',p_error));
  if p_success then
    update public.crm_quotes set status='sent',sent_at=now(),updated_at=now() where id=p_quote_id;
  end if;
end;
$$;
revoke all on function public.crm_record_public_quote_email(uuid,text,text,text,boolean,text) from public,anon,authenticated;
grant execute on function public.crm_record_public_quote_email(uuid,text,text,text,boolean,text) to service_role;
