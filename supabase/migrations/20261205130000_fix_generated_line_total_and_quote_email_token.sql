create or replace function public.crm_create_public_quote(p_customer jsonb,p_items jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  v_customer public.crm_customers%rowtype; v_quote_id uuid; v_quote_no text; v_owner uuid;
  v_line jsonb; v_line_no integer:=0; v_product public.products%rowtype;
  v_public_price public.crm_public_quote_prices%rowtype; v_basis text; v_quantity numeric(14,2);
  v_total_usd numeric(16,2):=0; v_total_cny numeric(16,2):=0;
  v_settings public.crm_quote_settings%rowtype; v_brand jsonb:='{}'::jsonb; v_seller jsonb:='{}'::jsonb;
  v_email_token uuid:=gen_random_uuid(); v_items jsonb:='[]'::jsonb;
begin
  if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>20 then raise exception 'Please select between 1 and 20 products'; end if;
  if length(trim(coalesce(p_customer->>'email','')))>254 or trim(p_customer->>'email') !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'A valid business email is required'; end if;
  if length(trim(coalesce(p_customer->>'contact_name','')))<2 or length(trim(coalesce(p_customer->>'country','')))<2 then raise exception 'Contact name and country are required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(lower(trim(p_customer->>'email')),0));
  select user_id into v_owner from public.crm_user_profiles where role='admin' and is_active=true order by created_at asc limit 1;
  if v_owner is null then raise exception 'No active CRM administrator is available for website quote ownership'; end if;
  select * into v_customer from public.crm_customers where lower(email)=lower(trim(p_customer->>'email')) order by created_at asc limit 1;
  if not found then
    insert into public.crm_customers(company_name,contact_name,email,phone,whatsapp,country,city,address,owner_id,source,status,tags,notes)
    values(coalesce(nullif(trim(p_customer->>'company_name'),''),trim(p_customer->>'contact_name')),trim(p_customer->>'contact_name'),lower(trim(p_customer->>'email')),
      nullif(trim(p_customer->>'phone'),''),nullif(trim(p_customer->>'whatsapp'),''),trim(p_customer->>'country'),nullif(trim(p_customer->>'city'),''),null,
      v_owner,'website_quote','prospect',array['website','auto_quote'],'Website product quote request') returning * into v_customer;
  else
    update public.crm_customers set company_name=coalesce(nullif(trim(p_customer->>'company_name'),''),company_name),
      contact_name=coalesce(nullif(trim(p_customer->>'contact_name'),''),contact_name),phone=coalesce(nullif(trim(p_customer->>'phone'),''),phone),
      whatsapp=coalesce(nullif(trim(p_customer->>'whatsapp'),''),whatsapp),country=coalesce(nullif(trim(p_customer->>'country'),''),country),
      city=coalesce(nullif(trim(p_customer->>'city'),''),city),updated_at=now()
      where id=v_customer.id returning * into v_customer;
    v_owner:=v_customer.owner_id;
  end if;
  select * into v_settings from public.crm_quote_settings where singleton=true;
  if not found then raise exception 'Quotation settings are missing'; end if;
  select to_jsonb(b) into v_brand from public.crm_branding_settings b where b.scope='company' and b.factory_id is null order by b.updated_at desc limit 1;
  v_seller:=jsonb_build_object('company_name',coalesce(v_brand->>'legal_name','YOUJIU'),'address',coalesce(v_brand->>'address',''),
    'telephone',coalesce(v_brand->>'telephone',''),'email',coalesce(v_brand->>'email',''),'website',coalesce(v_brand->>'website','https://www.almcp.com'));
  v_quote_no:=public.crm_next_quote_number();
  insert into public.crm_quotes(quote_no,customer_id,owner_id,status,valid_until,incoterm,payment_terms,seller_snapshot,buyer_snapshot,branding_snapshot,total_usd,total_cny,remarks)
  values(v_quote_no,v_customer.id,v_owner,'draft',(now() at time zone 'Asia/Shanghai')::date+v_settings.default_validity_days,
    v_settings.default_incoterm,v_settings.default_payment_terms,v_seller,
    jsonb_build_object('company_name',v_customer.company_name,'contact_name',v_customer.contact_name,'email',v_customer.email,'phone',v_customer.phone,
      'whatsapp',v_customer.whatsapp,'country',v_customer.country,'city',v_customer.city,'address',v_customer.address),
    coalesce(v_brand,'{}'::jsonb),0,0,'Automatically generated from website product selection') returning id into v_quote_id;
  insert into public.crm_quote_email_tokens(quote_id,token) values(v_quote_id,v_email_token);
  for v_line in select value from jsonb_array_elements(p_items) loop
    v_line_no:=v_line_no+1;
    select * into v_product from public.products where id=v_line->>'product_id' and published=true;
    if not found then raise exception 'Selected product is not currently published'; end if;
    v_basis:=upper(coalesce(v_line->>'price_basis',''));
    select * into v_public_price from public.crm_public_quote_prices where product_id=v_product.id and price_basis=v_basis and status='approved' and is_active=true;
    if not found then raise exception 'A selected product does not have an approved public quotation price'; end if;
    v_quantity:=(v_line->>'quantity')::numeric;
    if v_quantity is null or v_quantity<v_public_price.min_order_quantity then raise exception 'Quantity is below MOQ % for product %',v_public_price.min_order_quantity,v_product.name; end if;
    if v_public_price.currency='USD' then v_total_usd:=v_total_usd+v_public_price.unit_price*v_quantity; else v_total_cny:=v_total_cny+v_public_price.unit_price*v_quantity; end if;
    insert into public.crm_quote_items(quote_id,product_id,factory_id,line_no,model_code,product_name,description,price_basis,quantity,packing_quantity,unit_price,product_snapshot,image_url)
    values(v_quote_id,v_product.id,v_product.factory_id,v_line_no,v_product.model_code,v_product.name,v_product.short_description,v_basis,v_quantity,
      (select packing_quantity_40hq from public.crm_product_prices where product_id=v_product.id),v_public_price.unit_price,
      jsonb_build_object('id',v_product.id,'slug',v_product.slug,'name',v_product.name,'model_code',v_product.model_code,'category',v_product.category,
        'specifications',v_product.specifications,'certifications',v_product.certifications,'custom_attributes',v_product.custom_attributes,
        'min_order_quantity',v_public_price.min_order_quantity,'currency',v_public_price.currency),
      coalesce(v_product.hero_image,v_product.image));
  end loop;
  update public.crm_quotes set total_usd=v_total_usd,total_cny=v_total_cny where id=v_quote_id;
  select coalesce(jsonb_agg(jsonb_build_object('line_no',i.line_no,'model_code',i.model_code,'product_name',i.product_name,
    'description',i.description,'price_basis',i.price_basis,'quantity',i.quantity,'unit_price',i.unit_price,'line_total',i.line_total,
    'packing_quantity',i.packing_quantity,'image_url',i.image_url,'product_snapshot',i.product_snapshot) order by i.line_no),'[]'::jsonb)
    into v_items from public.crm_quote_items i where i.quote_id=v_quote_id;
  return jsonb_build_object('id',v_quote_id,'quote_no',v_quote_no,'customer_id',v_customer.id,'owner_id',v_owner,'recipient',v_customer.email,
    'total_usd',v_total_usd,'total_cny',v_total_cny,'buyer_snapshot',jsonb_build_object('company_name',v_customer.company_name,'contact_name',v_customer.contact_name,
      'email',v_customer.email,'country',v_customer.country,'city',v_customer.city,'address',v_customer.address),
    'seller_snapshot',v_seller,'branding_snapshot',coalesce(v_brand,'{}'::jsonb),'valid_until',(now() at time zone 'Asia/Shanghai')::date+v_settings.default_validity_days,
    'incoterm',v_settings.default_incoterm,'payment_terms',v_settings.default_payment_terms,'items',v_items,'email_token',v_email_token);
end; $$;

create or replace function public.crm_create_public_quote_with_email(p_customer jsonb,p_items jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$ begin return public.crm_create_public_quote(p_customer,p_items); end; $$;
revoke all on function public.crm_create_public_quote_with_email(jsonb,jsonb) from public;
grant execute on function public.crm_create_public_quote_with_email(jsonb,jsonb) to anon,authenticated;