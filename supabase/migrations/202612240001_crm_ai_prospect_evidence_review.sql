-- Enforce human-reviewed evidence and confidence before AI prospect leads can be claimed.
-- Existing prospects are intentionally moved into the review queue; their source data is preserved.

alter table public.ai_prospect_leads
  add column if not exists review_status text not null default 'pending'
    check (review_status in ('pending','approved','rejected')),
  add column if not exists confidence_level text not null default 'unverified'
    check (confidence_level in ('high','medium','low','unverified')),
  add column if not exists reviewed_by uuid references auth.users(id) on delete set null,
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_notes text;

create index if not exists ai_prospect_leads_review_idx
  on public.ai_prospect_leads(review_status, confidence_level, qualification_score desc, discovered_at desc);

create schema if not exists private;

create table if not exists private.crm_ai_prospect_review_log (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.ai_prospect_leads(id) on delete cascade,
  reviewer_id uuid references auth.users(id) on delete set null,
  previous_review_status text,
  new_review_status text not null,
  confidence_level text not null,
  notes text,
  created_at timestamptz not null default now()
);

revoke all on private.crm_ai_prospect_review_log from public, anon, authenticated;

create or replace function private.crm_reset_prospect_review_on_research_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if row(
    new.company_name, new.country, new.city, new.website, new.domain,
    new.company_type, new.product_categories, new.company_profile,
    new.estimated_scale, new.import_evidence, new.contacts, new.source_urls,
    new.qualification_score, new.qualification_notes, new.raw_research
  ) is distinct from row(
    old.company_name, old.country, old.city, old.website, old.domain,
    old.company_type, old.product_categories, old.company_profile,
    old.estimated_scale, old.import_evidence, old.contacts, old.source_urls,
    old.qualification_score, old.qualification_notes, old.raw_research
  ) then
    new.review_status := 'pending';
    new.confidence_level := 'unverified';
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.review_notes := null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_ai_prospect_review_reset on public.ai_prospect_leads;
create trigger trg_ai_prospect_review_reset
before update on public.ai_prospect_leads
for each row execute function private.crm_reset_prospect_review_on_research_change();

create or replace function public.crm_review_ai_prospect(
  p_lead_id uuid,
  p_decision text,
  p_confidence_level text default 'unverified',
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := (select private.crm_current_role());
  v_uid uuid := (select auth.uid());
  v_row public.ai_prospect_leads%rowtype;
  v_next_status text;
begin
  if v_uid is null or v_role is distinct from 'admin' then
    raise exception 'Only an authenticated CRM administrator can review prospect leads';
  end if;

  if p_decision is null or p_decision not in ('approve','reject') then
    raise exception 'Decision must be approve or reject';
  end if;

  if p_decision = 'approve' then
    if p_confidence_level is null or p_confidence_level not in ('high','medium') then
      raise exception 'Approved leads must have high or medium confidence';
    end if;
    v_next_status := 'approved';
  else
    v_next_status := 'rejected';
  end if;

  select * into v_row
  from public.ai_prospect_leads
  where id = p_lead_id
  for update;

  if not found then
    raise exception 'Prospect lead not found';
  end if;

  if p_decision = 'approve' then
    if v_row.qualification_score < 50 then
      raise exception 'Lead score must be at least 50 before approval';
    end if;
    if nullif(trim(coalesce(v_row.import_evidence,'')), '') is null then
      raise exception 'Import or purchasing evidence is required before approval';
    end if;
    if jsonb_typeof(coalesce(v_row.source_urls,'[]'::jsonb)) <> 'array'
       or jsonb_array_length(coalesce(v_row.source_urls,'[]'::jsonb)) = 0 then
      raise exception 'At least one source URL is required before approval';
    end if;
    if v_row.status in ('converted','matched_customer','rejected') then
      raise exception 'This lead cannot be approved in its current status';
    end if;
  end if;

  update public.ai_prospect_leads
  set review_status = v_next_status,
      confidence_level = case when p_decision = 'approve' then p_confidence_level else 'low' end,
      status = case when p_decision = 'reject' then 'rejected' else
        case when status = 'rejected' then 'pool' else status end end,
      reviewed_by = v_uid,
      reviewed_at = now(),
      review_notes = nullif(trim(coalesce(p_notes,'')), ''),
      updated_at = now()
  where id = p_lead_id;

  insert into private.crm_ai_prospect_review_log(
    lead_id, reviewer_id, previous_review_status, new_review_status, confidence_level, notes
  ) values (
    p_lead_id, v_uid, v_row.review_status, v_next_status,
    case when p_decision = 'approve' then p_confidence_level else 'low' end,
    nullif(trim(coalesce(p_notes,'')), '')
  );

  return jsonb_build_object(
    'lead_id', p_lead_id,
    'review_status', v_next_status,
    'confidence_level', case when p_decision = 'approve' then p_confidence_level else 'low' end,
    'reviewed_at', now()
  );
end;
$$;

revoke all on function public.crm_review_ai_prospect(uuid,text,text,text) from public, anon;
grant execute on function public.crm_review_ai_prospect(uuid,text,text,text) to authenticated;

create or replace function public.crm_claim_ai_prospect(p_lead_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := (select private.crm_current_role());
  v_uid uuid := (select auth.uid());
  v_row public.ai_prospect_leads%rowtype;
begin
  if v_uid is null or v_role not in ('admin','sales') then
    raise exception 'Only authenticated sales users or CRM administrators can claim leads';
  end if;

  select * into v_row
  from public.ai_prospect_leads
  where id = p_lead_id
  for update;

  if not found then
    raise exception 'Lead not found';
  end if;

  if v_row.status in ('converted','rejected','matched_customer') then
    raise exception 'This lead is no longer available';
  end if;

  if v_row.review_status is distinct from 'approved'
     or v_row.confidence_level not in ('high','medium')
     or v_row.qualification_score < 50 then
    raise exception 'This lead has not passed evidence review and cannot be claimed';
  end if;

  if nullif(trim(coalesce(v_row.import_evidence,'')), '') is null
     or jsonb_typeof(coalesce(v_row.source_urls,'[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(v_row.source_urls,'[]'::jsonb)) = 0 then
    raise exception 'This lead is missing required purchasing evidence or source URLs';
  end if;

  if v_row.status = 'claimed'
     and v_row.claim_expires_at > now()
     and v_row.claimed_by is distinct from v_uid then
    raise exception 'This lead has already been claimed by another salesperson';
  end if;

  update public.ai_prospect_leads
  set status = 'claimed',
      claimed_by = v_uid,
      claimed_at = now(),
      claim_expires_at = now() + interval '30 days',
      updated_at = now()
  where id = p_lead_id;

  return jsonb_build_object(
    'lead_id', p_lead_id,
    'claimed_by', v_uid,
    'claim_expires_at', now() + interval '30 days'
  );
end;
$$;

revoke all on function public.crm_claim_ai_prospect(uuid) from public, anon;
grant execute on function public.crm_claim_ai_prospect(uuid) to authenticated;

drop policy if exists "Sales can read public prospect pool and own claims" on public.ai_prospect_leads;
create policy "Sales can read reviewed prospect pool and own claims"
on public.ai_prospect_leads for select to authenticated
using (
  (select private.crm_current_role()) = 'admin'
  or (
    (select private.crm_current_role()) = 'sales'
    and (
      (status = 'pool' and review_status = 'approved' and confidence_level in ('high','medium') and qualification_score >= 50)
      or (status = 'claimed' and claim_expires_at <= now() and review_status = 'approved')
      or (claimed_by = (select auth.uid()) and (claim_expires_at is null or claim_expires_at > now()))
    )
  )
);
