grant execute on function public.crm_next_quote_number() to authenticated;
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
    case when p_success then 'Quotation email accepted by the configured email provider.' else coalesce(p_error,'Email send failed') end,
    'resend',now(),p_message_id,jsonb_build_object('provider_accepted',p_success,'source','quotation_email','error',p_error));
  if p_success then update public.crm_quotes set status='sent',sent_at=now(),updated_at=now() where id=p_quote_id; end if;
end; $$;
revoke all on function public.crm_record_public_quote_email(uuid,text,text,text,boolean,text) from public,anon,authenticated;
grant execute on function public.crm_record_public_quote_email(uuid,text,text,text,boolean,text) to service_role;