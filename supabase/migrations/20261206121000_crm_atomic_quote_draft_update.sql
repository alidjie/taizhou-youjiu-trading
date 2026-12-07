-- Atomically save quote terms and quantities without allowing direct unit-price edits.
create or replace function public.crm_update_quote_draft(
  p_quote_id uuid,
  p_terms jsonb,
  p_items jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_quote public.crm_quotes%rowtype;
  v_item jsonb;
  v_item_id uuid;
  v_quantity numeric(14,2);
  v_updated integer;
  v_seen integer := 0;
  v_existing integer;
begin
  if coalesce((select private.crm_current_role()), '') not in ('admin','sales') then
    raise exception 'Not authorized to update quotations';
  end if;
  if p_terms is null or jsonb_typeof(p_terms) <> 'object' then
    raise exception 'Quote terms must be an object';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Quote items must be an array';
  end if;

  select * into v_quote
  from public.crm_quotes
  where id = p_quote_id
  for update;
  if not found then
    raise exception 'Quote not found or access denied';
  end if;
  if v_quote.status <> 'draft' then
    raise exception 'Only draft quotations can be edited; sent or accepted quotations must be revised through a new version';
  end if;

  select count(*) into v_existing
  from public.crm_quote_items
  where quote_id = p_quote_id;

  if jsonb_array_length(p_items) <> v_existing or v_existing = 0
     or (select count(distinct value->>'id') from jsonb_array_elements(p_items)) <> v_existing then
    raise exception 'All existing quote lines must be retained exactly once';
  end if;

  update public.crm_quotes
  set valid_until = nullif(p_terms->>'valid_until','')::date,
      incoterm = nullif(p_terms->>'incoterm',''),
      loading_port = nullif(p_terms->>'loading_port',''),
      destination_port = nullif(p_terms->>'destination_port',''),
      payment_terms = nullif(p_terms->>'payment_terms',''),
      delivery_terms = nullif(p_terms->>'delivery_terms',''),
      packaging_terms = nullif(p_terms->>'packaging_terms',''),
      warranty_terms = nullif(p_terms->>'warranty_terms',''),
      remarks = nullif(p_terms->>'remarks',''),
      updated_at = now()
  where id = p_quote_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_item_id := (v_item->>'id')::uuid;
    v_quantity := (v_item->>'quantity')::numeric;
    if v_item_id is null or v_quantity is null or v_quantity <= 0 then
      raise exception 'Quote item quantity must be greater than zero';
    end if;

    update public.crm_quote_items
    set line_no = v_seen + 1,
        quantity = v_quantity
    where id = v_item_id
      and quote_id = p_quote_id;

    get diagnostics v_updated = row_count;
    if v_updated <> 1 then
      raise exception 'Quote item % does not belong to this quotation', v_item_id;
    end if;
    v_seen := v_seen + 1;
  end loop;

  return p_quote_id;
end;
$function$;

revoke all on function public.crm_update_quote_draft(uuid,jsonb,jsonb) from public;
grant execute on function public.crm_update_quote_draft(uuid,jsonb,jsonb) to authenticated;
