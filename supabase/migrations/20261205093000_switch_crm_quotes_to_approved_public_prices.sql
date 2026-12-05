-- Manual CRM quotations must use the same approved public prices as website quotations.
create or replace function public.crm_create_quote(p_quote jsonb,p_items jsonb)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare
  v_customer public.crm_customers%rowtype; v_quote_id uuid; v_quote_no text; v_owner uuid;
  v_line jsonb; v_line_no integer:=0; v_product public.products%rowtype;
  v_public_price public.crm_public_quote_prices%rowtype; v_basis text; v_quantity numeric(14,2);
begin
  if (select private.crm_current_role()) not in ('admin','sales') then raise exception 'Not authorized to create quotations'; end if;
  if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'A quotation must contain at least one product line'; end if;
  select * into v_customer from public.crm_customers where id=(p_quote->>'customer_id')::uuid;
  if not found then raise exception 'Customer not found or access denied'; end if;
  v_owner:=(select auth.uid());
  if (select private.crm_current_role())='sales' and v_customer.owner_id<>v_owner then raise exception 'Sales users can only quote their own customers'; end if;
  v_quote_no:=public.crm_next_quote_number();
  insert into public.crm_quotes(quote_no,customer_id,owner_id,status,valid_until,incoterm,trade_term,loading_port,destination_port,payment_terms,delivery_terms,packaging_terms,warranty_terms,remarks,seller_snapshot,buyer_snapshot,branding_snapshot)
  values(v_quote_no,v_customer.id,v_owner,'draft',nullif(p_quote->>'valid_until','')::date,nullif(p_quote->>'incoterm',''),nullif(p_quote->>'trade_term',''),
    nullif(p_quote->>'loading_port',''),nullif(p_quote->>'destination_port',''),nullif(p_quote->>'payment_terms',''),nullif(p_quote->>'delivery_terms',''),
    nullif(p_quote->>'packaging_terms',''),nullif(p_quote->>'warranty_terms',''),nullif(p_quote->>'remarks',''),
    coalesce(p_quote->'seller_snapshot','{}'::jsonb),
    jsonb_build_object('company_name',v_customer.company_name,'contact_name',v_customer.contact_name,'email',v_customer.email,'phone',v_customer.phone,
      'whatsapp',v_customer.whatsapp,'country',v_customer.country,'city',v_customer.city,'address',v_customer.address),
    coalesce(p_quote->'branding_snapshot','{}'::jsonb)) returning id into v_quote_id;
  for v_line in select value from jsonb_array_elements(p_items) loop
    v_line_no:=v_line_no+1;
    select * into v_product from public.products where id=v_line->>'product_id';
    if not found then raise exception 'Product in line % was not found or is not accessible',v_line_no; end if;
    v_basis:=upper(v_line->>'price_basis');
    if v_basis not in ('SKD_USD','SKD_CNY','CKD_USD','CKD_CNY') then raise exception 'Invalid price basis in line %',v_line_no; end if;
    select * into v_public_price from public.crm_public_quote_prices where product_id=v_product.id and price_basis=v_basis and status='approved' and is_active=true;
    if not found then raise exception 'Approved public quotation price is not configured for product %',v_product.name; end if;
    v_quantity:=(v_line->>'quantity')::numeric;
    if v_quantity is null or v_quantity<v_public_price.min_order_quantity then raise exception 'Quantity is below MOQ % for product %',v_public_price.min_order_quantity,v_product.name; end if;
    insert into public.crm_quote_items(quote_id,product_id,factory_id,line_no,model_code,product_name,description,price_basis,quantity,packing_quantity,unit_price,product_snapshot,image_url)
    values(v_quote_id,v_product.id,v_product.factory_id,v_line_no,v_product.model_code,v_product.name,v_product.short_description,
      v_basis,v_quantity,(select packing_quantity_40hq from public.crm_product_prices where product_id=v_product.id),v_public_price.unit_price,
      jsonb_build_object('id',v_product.id,'slug',v_product.slug,'name',v_product.name,'model_code',v_product.model_code,'category',v_product.category,
        'specifications',v_product.specifications,'certifications',v_product.certifications,'custom_attributes',v_product.custom_attributes,
        'min_order_quantity',v_public_price.min_order_quantity,'currency',v_public_price.currency),
      coalesce(v_product.hero_image,v_product.image));
  end loop;
  return jsonb_build_object('id',v_quote_id,'quote_no',v_quote_no);
end; $$;
