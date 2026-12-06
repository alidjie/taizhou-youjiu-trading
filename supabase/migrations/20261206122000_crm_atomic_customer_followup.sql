-- Atomically append a customer follow-up and refresh the customer contact dates.
create or replace function public.crm_add_customer_followup(
  p_customer_id uuid,
  p_method text,
  p_summary text,
  p_next_followup_at timestamptz default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_followup_id uuid;
begin
  if v_user_id is null or coalesce((select private.crm_current_role()), '') not in ('admin','sales') then
    raise exception 'Not authorized to add customer follow-ups';
  end if;

  if p_method is null or p_method not in ('email','whatsapp','phone','meeting','other') then
    raise exception 'Invalid follow-up method';
  end if;
  if p_summary is null or length(trim(p_summary)) = 0 then
    raise exception 'Follow-up summary is required';
  end if;

  perform 1
  from public.crm_customers
  where id = p_customer_id
  for update;
  if not found then
    raise exception 'Customer not found or access denied';
  end if;

  insert into public.crm_customer_followups(
    customer_id, created_by, method, summary, followed_at, next_followup_at
  )
  values (
    p_customer_id, v_user_id, p_method, trim(p_summary), now(), p_next_followup_at
  )
  returning id into v_followup_id;

  update public.crm_customers
  set last_contacted_at = now(),
      next_followup_at = p_next_followup_at,
      updated_at = now()
  where id = p_customer_id;

  return v_followup_id;
end;
$function$;

revoke all on function public.crm_add_customer_followup(uuid,text,text,timestamptz) from public;
grant execute on function public.crm_add_customer_followup(uuid,text,text,timestamptz) to authenticated;
