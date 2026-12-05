create table if not exists public.crm_quote_email_tokens (
  quote_id uuid primary key references public.crm_quotes(id) on delete cascade,
  token uuid not null unique,
  created_at timestamptz not null default now()
);
alter table public.crm_quote_email_tokens enable row level security;
revoke all on public.crm_quote_email_tokens from public,anon,authenticated;

create or replace function public.crm_create_public_quote_with_email(p_customer jsonb,p_items jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_created jsonb; v_quote public.crm_quotes%rowtype; v_token uuid:=gen_random_uuid(); v_items jsonb;
begin
  v_created:=public.crm_create_public_quote(p_customer,p_items);
  select * into v_quote from public.crm_quotes where id=(v_created->>'id')::uuid;
  if not found then raise exception 'Quotation record not found after creation'; end if;
  insert into public.crm_quote_email_tokens(quote_id,token) values(v_quote.id,v_token);
  select coalesce(jsonb_agg(jsonb_build_object('line_no',i.line_no,'model_code',i.model_code,'product_name',i.product_name,
    'description',i.description,'price_basis',i.price_basis,'quantity',i.quantity,'unit_price',i.unit_price,'line_total',i.line_total,
    'packing_quantity',i.packing_quantity,'image_url',i.image_url,'product_snapshot',i.product_snapshot) order by i.line_no),'[]'::jsonb)
    into v_items from public.crm_quote_items i where i.quote_id=v_quote.id;
  return jsonb_build_object('id',v_quote.id,'quote_no',v_quote.quote_no,'customer_id',v_quote.customer_id,'owner_id',v_quote.owner_id,
    'recipient',v_quote.buyer_snapshot->>'email','total_usd',v_quote.total_usd,'total_cny',v_quote.total_cny,
    'buyer_snapshot',v_quote.buyer_snapshot,'seller_snapshot',v_quote.seller_snapshot,'branding_snapshot',v_quote.branding_snapshot,
    'valid_until',v_quote.valid_until,'incoterm',v_quote.incoterm,'payment_terms',v_quote.payment_terms,'items',v_items,'email_token',v_token);
end; $$;
revoke all on function public.crm_create_public_quote_with_email(jsonb,jsonb) from public;
grant execute on function public.crm_create_public_quote_with_email(jsonb,jsonb) to anon,authenticated;

drop function if exists public.crm_record_public_quote_email(uuid,text,text,text,boolean,text);
create or replace function public.crm_record_public_quote_email(
  p_quote_id uuid,p_email_token uuid,p_recipient text,p_subject text,p_message_id text,p_success boolean,p_error text default null
)
returns void language plpgsql security definer set search_path=''
as $$
declare v_quote public.crm_quotes%rowtype;
begin
  perform 1 from public.crm_quote_email_tokens t where t.quote_id=p_quote_id and t.token=p_email_token
    and t.created_at>now()-interval '1 day' for update;
  if not found then raise exception 'Invalid or expired quotation email token'; end if;
  select * into v_quote from public.crm_quotes where id=p_quote_id for update;
  if not found then raise exception 'Quote not found'; end if;
  insert into public.crm_quote_email_logs(quote_id,customer_id,logged_by,recipient,subject,body,method,sent_at,provider_message_id,metadata)
  values(p_quote_id,v_quote.customer_id,v_quote.owner_id,p_recipient,p_subject,
    case when p_success then 'Automated website quotation email accepted by the configured email provider.' else coalesce(p_error,'Email send failed') end,
    'resend',now(),p_message_id,jsonb_build_object('provider_accepted',p_success,'source','website_auto_quote','error',p_error));
  if p_success then
    update public.crm_quotes set status='sent',sent_at=now(),updated_at=now() where id=p_quote_id;
    delete from public.crm_quote_email_tokens where quote_id=p_quote_id;
  end if;
end; $$;
revoke all on function public.crm_record_public_quote_email(uuid,uuid,text,text,text,boolean,text) from public;
grant execute on function public.crm_record_public_quote_email(uuid,uuid,text,text,text,boolean,text) to anon,authenticated;