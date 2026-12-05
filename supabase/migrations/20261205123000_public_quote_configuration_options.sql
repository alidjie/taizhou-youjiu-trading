create or replace function public.crm_get_public_quote_options(p_product_ids text[])
returns table(product_id text,price_basis text,currency text,min_order_quantity integer,packing_quantity_40hq integer)
language sql security definer set search_path=''
as $$
  select p.product_id,p.price_basis,p.currency,p.min_order_quantity,cp.packing_quantity_40hq
  from public.crm_public_quote_prices p
  join public.products pr on pr.id=p.product_id and pr.published=true
  left join public.crm_product_prices cp on cp.product_id=p.product_id
  where p.product_id=any(coalesce(p_product_ids,array[]::text[])) and p.status='approved' and p.is_active=true
  order by p.product_id,case p.price_basis when 'SKD_USD' then 1 when 'CKD_USD' then 2 when 'SKD_CNY' then 3 else 4 end;
$$;
revoke all on function public.crm_get_public_quote_options(text[]) from public;
grant execute on function public.crm_get_public_quote_options(text[]) to anon,authenticated;