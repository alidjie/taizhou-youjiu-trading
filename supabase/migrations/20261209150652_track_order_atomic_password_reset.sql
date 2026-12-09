-- Consume Track Order password reset links exactly once and update credentials atomically.
create or replace function public.crm_track_order_consume_reset_token(
  p_token_hash text,
  p_password_hash text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_token public.crm_order_portal_reset_tokens%rowtype;
begin
  select * into v_token
    from public.crm_order_portal_reset_tokens
   where token_hash = p_token_hash
     and used_at is null
     and expires_at > now()
   for update;

  if not found then
    return false;
  end if;

  update public.crm_order_portal_reset_tokens
     set used_at = now()
   where id = v_token.id;

  update public.crm_order_portal_credentials
     set password_hash = p_password_hash,
         password_changed_at = now(),
         failed_attempts = 0,
         locked_until = null,
         updated_at = now()
   where order_id = v_token.order_id;

  if not found then
    raise exception 'Track Order credentials not found';
  end if;

  insert into public.crm_order_security_events(order_id,event_type,actor_type,details)
  values (v_token.order_id,'password_reset_completed','customer','{}'::jsonb);

  return true;
end;
$function$;

revoke all on function public.crm_track_order_consume_reset_token(text,text) from public, anon, authenticated;
grant execute on function public.crm_track_order_consume_reset_token(text,text) to service_role;
