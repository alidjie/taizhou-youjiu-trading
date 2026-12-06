-- Enforce the same quote conversion status rules at the database boundary.
-- Keep conversion idempotent: an existing order is returned before status validation.
create or replace function public.crm_convert_quote_to_order(p_quote_id uuid)
returns uuid
language plpgsql
set search_path = ''
as $function$
declare
  v_quote public.crm_quotes%rowtype;
  v_order_id uuid;
  v_order_no text;
begin
  if (select auth.uid()) is null
     or coalesce((select private.crm_current_role()), '') not in ('admin','sales') then
    raise exception 'Not authorized to convert quotes';
  end if;

  select * into v_quote
  from public.crm_quotes
  where id = p_quote_id
  for update;

  if not found then
    raise exception 'Quote not found or access denied';
  end if;

  select id into v_order_id
  from public.crm_orders
  where source_quote_id = p_quote_id;

  if v_order_id is not null then
    return v_order_id;
  end if;

  if v_quote.status not in ('sent','accepted') then
    raise exception 'Only sent or accepted quotations can be converted';
  end if;

  v_order_no := 'SO-' || to_char(current_date,'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));

  insert into public.crm_orders(
    order_no,source_quote_id,customer_id,owner_id,status,order_date,quote_valid_until,
    incoterm,trade_term,loading_port,destination_port,payment_terms,
    delivery_terms,packaging_terms,warranty_terms,delivery_progress,
    buyer_snapshot,seller_snapshot,branding_snapshot,total_usd,total_cny,notes
  ) values (
    v_order_no,p_quote_id,v_quote.customer_id,v_quote.owner_id,'ordered',current_date,v_quote.valid_until,
    v_quote.incoterm,v_quote.trade_term,v_quote.loading_port,v_quote.destination_port,v_quote.payment_terms,
    v_quote.delivery_terms,v_quote.packaging_terms,v_quote.warranty_terms,
    'Order created from quotation ' || v_quote.quote_no,
    v_quote.buyer_snapshot,v_quote.seller_snapshot,v_quote.branding_snapshot,
    v_quote.total_usd,v_quote.total_cny,v_quote.remarks
  ) returning id into v_order_id;

  insert into public.crm_order_items(
    order_id,source_quote_item_id,line_no,product_id,factory_id,model_code,product_name,
    description,price_basis,quantity,packing_quantity,unit_price,product_snapshot,image_url
  )
  select v_order_id,i.id,i.line_no,i.product_id,i.factory_id,i.model_code,i.product_name,
         i.description,i.price_basis,i.quantity,i.packing_quantity,i.unit_price,i.product_snapshot,i.image_url
  from public.crm_quote_items i
  where i.quote_id=p_quote_id
  order by i.line_no;

  update public.crm_quotes
  set status='converted',updated_at=now()
  where id=p_quote_id;

  insert into public.crm_order_updates(order_id,updated_by,status,progress_description)
  values (v_order_id,(select auth.uid()),'ordered','Order created from quotation ' || v_quote.quote_no);

  return v_order_id;
end;
$function$;

revoke all on function public.crm_convert_quote_to_order(uuid) from public;
grant execute on function public.crm_convert_quote_to_order(uuid) to authenticated;
