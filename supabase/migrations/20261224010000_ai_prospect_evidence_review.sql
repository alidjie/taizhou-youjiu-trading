-- AI prospect evidence governance: explicit confidence, review queue, score history and safe ingestion.
alter table public.ai_prospect_leads
  add column if not exists evidence_confidence text not null default 'unverified',
  add column if not exists verification_status text not null default 'pending',
  add column if not exists verification_notes text,
  add column if not exists verified_by uuid references auth.users(id),
  add column if not exists verified_at timestamptz,
  add column if not exists last_scored_at timestamptz,
  add column if not exists qualification_score_history jsonb not null default '[]'::jsonb;

alter table public.ai_prospect_leads drop constraint if exists ai_prospect_leads_status_check;
alter table public.ai_prospect_leads add constraint ai_prospect_leads_status_check
  check (status = any (array['pool','pending_review','claimed','converted','rejected','matched_customer']));

alter table public.ai_prospect_leads drop constraint if exists ai_prospect_leads_evidence_confidence_check;
alter table public.ai_prospect_leads add constraint ai_prospect_leads_evidence_confidence_check
  check (evidence_confidence = any (array['high','medium','low','unverified']));
alter table public.ai_prospect_leads drop constraint if exists ai_prospect_leads_verification_status_check;
alter table public.ai_prospect_leads add constraint ai_prospect_leads_verification_status_check
  check (verification_status = any (array['pending','approved','rejected']));

create table if not exists public.crm_ai_prospect_audit_log (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.ai_prospect_leads(id) on delete set null,
  event_type text not null,
  old_score integer,
  new_score integer,
  old_confidence text,
  new_confidence text,
  evidence_snapshot jsonb not null default '{}'::jsonb,
  actor_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists crm_ai_prospect_audit_log_lead_created_idx
  on public.crm_ai_prospect_audit_log(lead_id, created_at desc);

alter table public.crm_ai_prospect_audit_log enable row level security;
drop policy if exists "Admins can read AI prospect audit log" on public.crm_ai_prospect_audit_log;
create policy "Admins can read AI prospect audit log" on public.crm_ai_prospect_audit_log
  for select to authenticated using ((select private.crm_current_role()) = 'admin');
revoke all on public.crm_ai_prospect_audit_log from anon, authenticated;
grant select on public.crm_ai_prospect_audit_log to authenticated;

-- Historical records have no structured confidence/review evidence. Preserve all original fields,
-- but quarantine them from the claimable pool until an administrator reviews them.
update public.ai_prospect_leads
set evidence_confidence='unverified',
    verification_status='pending',
    status=case when status='pool' then 'pending_review' else status end,
    verification_notes=coalesce(verification_notes,'历史线索：缺少结构化可信度及审核记录，需管理员复核。')
where verification_status='pending' and evidence_confidence='unverified';

insert into public.crm_ai_prospect_audit_log(lead_id,event_type,old_score,new_score,old_confidence,new_confidence,evidence_snapshot)
select id,'legacy_quarantined',qualification_score,qualification_score,null,'unverified',
       jsonb_build_object('source_urls',source_urls,'import_evidence',import_evidence,'qualification_notes',qualification_notes)
from public.ai_prospect_leads
where verification_status='pending' and evidence_confidence='unverified'
on conflict do nothing;

create or replace function public.crm_ingest_ai_prospect(
 p_company_name text,p_country text,p_website text default null,p_city text default null,p_company_type text default 'unknown',
 p_product_categories text[] default '{}',p_company_profile text default null,p_estimated_scale text default null,
 p_import_evidence text default null,p_contacts jsonb default '[]'::jsonb,p_source_urls jsonb default '[]'::jsonb,
 p_qualification_score integer default 0,p_qualification_notes text default null,p_raw_research jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
 v_role text := (select private.crm_current_role());
 v_domain text; v_key text; v_existing public.ai_prospect_leads%rowtype;
 v_customer public.crm_customers%rowtype; v_summary text; v_id uuid;
 v_confidence text; v_new_score integer;
 v_contacts jsonb; v_sources jsonb; v_raw jsonb;
begin
 if current_user not in ('postgres','service_role') and v_role is distinct from 'admin' then
  raise exception 'Only CRM administrators or the trusted database integration may ingest AI prospect research';
 end if;
 if nullif(trim(p_company_name),'') is null or nullif(trim(p_country),'') is null then
  raise exception 'Company name and country are required';
 end if;
 if jsonb_typeof(coalesce(p_contacts,'[]'::jsonb))<>'array' or jsonb_typeof(coalesce(p_source_urls,'[]'::jsonb))<>'array' then
  raise exception 'Contacts and source URLs must be JSON arrays';
 end if;
 v_raw:=coalesce(nullif(p_raw_research,'{}'::jsonb),'{}'::jsonb);
 v_confidence:=lower(coalesce(v_raw->>'evidence_confidence',v_raw->>'confidence','unverified'));
 if v_confidence not in ('high','medium','low') then v_confidence:='unverified'; end if;
 v_new_score:=least(100,greatest(0,coalesce(p_qualification_score,0)));
 v_domain:=lower(coalesce(p_website,''));
 v_domain:=regexp_replace(v_domain,'^https?://','');
 v_domain:=regexp_replace(v_domain,'^www[.]','');
 v_domain:=split_part(split_part(v_domain,'/',1),':',1);
 v_key:=coalesce(nullif(v_domain,''),lower(regexp_replace(trim(p_company_name),'[^a-zA-Z0-9]+','','g'))||'|'||lower(trim(p_country)));

 select * into v_customer from public.crm_customers c
 where lower(trim(c.country))=lower(trim(p_country)) and (
  (v_domain<>'' and lower(regexp_replace(regexp_replace(coalesce(c.website,''),'^https?://',''),'^www[.]','')) like v_domain||'%')
  or lower(trim(c.company_name))=lower(trim(p_company_name))
  or exists(select 1 from jsonb_array_elements(coalesce(p_contacts,'[]'::jsonb)) contact where
   (nullif(contact->>'email','') is not null and lower(contact->>'email')=lower(coalesce(c.email,'')))
   or (nullif(contact->>'whatsapp','') is not null and regexp_replace(contact->>'whatsapp','[^0-9]','','g')=regexp_replace(coalesce(c.whatsapp,''),'[^0-9]','','g'))
   or (nullif(contact->>'phone','') is not null and regexp_replace(contact->>'phone','[^0-9]','','g')=regexp_replace(coalesce(c.phone,''),'[^0-9]','','g'))
  )
 ) order by case when lower(trim(c.company_name))=lower(trim(p_company_name)) then 0 else 1 end limit 1;

 v_summary:='AI 市场情报更新：'||trim(p_company_name)||'；'||coalesce(p_company_profile,'')||
   case when p_import_evidence is not null then '；采购/进口证据：'||p_import_evidence else '' end;
 if v_customer.id is not null then
  insert into public.crm_ai_customer_alerts(customer_id,company_name,summary,contact_updates,source_urls,discovered_at)
  values(v_customer.id,trim(p_company_name),v_summary,coalesce(p_contacts,'[]'::jsonb),coalesce(p_source_urls,'[]'::jsonb),now())
  on conflict(customer_id,summary) do update
   set contact_updates=excluded.contact_updates,source_urls=excluded.source_urls,discovered_at=now(),is_read=false;
  return jsonb_build_object('result','matched_existing_customer','customer_id',v_customer.id,'company_name',v_customer.company_name);
 end if;

 select * into v_existing from public.ai_prospect_leads where dedupe_key=v_key for update;
 if found then
  v_contacts:=case when jsonb_array_length(coalesce(p_contacts,'[]'::jsonb))=0 then v_existing.contacts
    else (select coalesce(jsonb_agg(value),'[]'::jsonb) from (
      select distinct value from jsonb_array_elements(coalesce(v_existing.contacts,'[]'::jsonb))
      union select distinct value from jsonb_array_elements(coalesce(p_contacts,'[]'::jsonb))
    ) merged) end;
  v_sources:=case when jsonb_array_length(coalesce(p_source_urls,'[]'::jsonb))=0 then v_existing.source_urls
    else (select coalesce(jsonb_agg(value),'[]'::jsonb) from (
      select distinct value from jsonb_array_elements(coalesce(v_existing.source_urls,'[]'::jsonb))
      union select distinct value from jsonb_array_elements(coalesce(p_source_urls,'[]'::jsonb))
    ) merged) end;
  update public.ai_prospect_leads set
   company_name=trim(p_company_name),country=trim(p_country),city=coalesce(p_city,city),
   website=coalesce(nullif(p_website,''),website),domain=coalesce(nullif(v_domain,''),domain),
   company_type=coalesce(nullif(p_company_type,''),company_type),
   product_categories=case when cardinality(coalesce(p_product_categories,'{}'))>0 then p_product_categories else product_categories end,
   company_profile=coalesce(nullif(p_company_profile,''),company_profile),
   estimated_scale=coalesce(nullif(p_estimated_scale,''),estimated_scale),
   import_evidence=coalesce(nullif(p_import_evidence,''),import_evidence),
   contacts=v_contacts,source_urls=v_sources,
   qualification_score=case when v_new_score>0 then v_new_score else qualification_score end,
   qualification_score_history=case when v_new_score>0 and v_new_score is distinct from qualification_score
     then qualification_score_history||jsonb_build_array(jsonb_build_object('score',qualification_score,'recorded_at',now(),'reason','superseded_by_latest_research'))
     else qualification_score_history end,
   last_scored_at=case when v_new_score>0 then now() else last_scored_at end,
   qualification_notes=coalesce(nullif(p_qualification_notes,''),qualification_notes),
   last_verified_at=now(),last_seen_at=now(),raw_research=case when v_raw<>'{}'::jsonb then v_raw else raw_research end,
   evidence_confidence=case when v_confidence in ('high','medium') then v_confidence
     when v_confidence='low' and verification_status<>'approved' then 'low' else evidence_confidence end,
   status=case when status in ('rejected','converted','matched_customer','claimed') then status
               when verification_status='approved'
                and (case when v_new_score>0 then v_new_score else qualification_score end)>=50
                and (case when v_confidence in ('high','medium') then v_confidence else evidence_confidence end) in ('high','medium') then 'pool'
               else 'pending_review' end,
   updated_at=now()
  where id=v_existing.id returning id into v_id;
  if v_new_score>0 or v_confidence<>'unverified' then
   insert into public.crm_ai_prospect_audit_log(lead_id,event_type,old_score,new_score,old_confidence,new_confidence,evidence_snapshot,actor_id)
   values(v_id,'research_refresh',v_existing.qualification_score,
     case when v_new_score>0 then v_new_score else v_existing.qualification_score end,
     v_existing.evidence_confidence,case when v_confidence<>'unverified' then v_confidence else v_existing.evidence_confidence end,
     jsonb_build_object('source_urls',v_sources,'import_evidence',coalesce(p_import_evidence,v_existing.import_evidence),'raw_research',v_raw),auth.uid());
  end if;
  return jsonb_build_object('result','updated_existing_pool_lead','lead_id',v_id);
 end if;

 insert into public.ai_prospect_leads(
  company_name,normalized_company_name,country,city,website,domain,company_type,product_categories,
  company_profile,estimated_scale,import_evidence,contacts,source_urls,qualification_score,qualification_notes,
  last_verified_at,dedupe_key,raw_research,evidence_confidence,verification_status,status,last_scored_at
 ) values (
  trim(p_company_name),lower(trim(p_company_name)),trim(p_country),p_city,p_website,nullif(v_domain,''),
  coalesce(nullif(p_company_type,''),'unknown'),coalesce(p_product_categories,'{}'),p_company_profile,p_estimated_scale,
  p_import_evidence,coalesce(p_contacts,'[]'::jsonb),coalesce(p_source_urls,'[]'::jsonb),v_new_score,p_qualification_notes,
  now(),v_key,v_raw,v_confidence,
  case when v_new_score>=50 and v_confidence in ('high','medium') and nullif(trim(p_import_evidence),'') is not null
        and jsonb_array_length(coalesce(p_source_urls,'[]'::jsonb))>0 then 'approved' else 'pending' end,
  case when v_new_score>=50 and v_confidence in ('high','medium') and nullif(trim(p_import_evidence),'') is not null
        and jsonb_array_length(coalesce(p_source_urls,'[]'::jsonb))>0 then 'pool' else 'pending_review' end,
  case when v_new_score>0 then now() else null end
 ) returning id into v_id;
 insert into public.crm_ai_prospect_audit_log(lead_id,event_type,new_score,new_confidence,evidence_snapshot,actor_id)
 values(v_id,'ingested',v_new_score,v_confidence,jsonb_build_object('source_urls',coalesce(p_source_urls,'[]'::jsonb),'import_evidence',p_import_evidence,'raw_research',v_raw),auth.uid());
 return jsonb_build_object('result',case when v_new_score>=50 and v_confidence in ('high','medium') and nullif(trim(p_import_evidence),'') is not null and jsonb_array_length(coalesce(p_source_urls,'[]'::jsonb))>0 then 'new_public_pool_lead' else 'new_pending_review_lead' end,'lead_id',v_id);
end;
$function$;

create or replace function public.crm_claim_ai_prospect(p_lead_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_role text:=(select private.crm_current_role()); v_uid uuid:=(select auth.uid()); v_row public.ai_prospect_leads%rowtype;
begin
 if v_role not in ('admin','sales') then raise exception 'Only sales users can claim leads'; end if;
 select * into v_row from public.ai_prospect_leads where id=p_lead_id for update;
 if not found then raise exception 'Lead not found'; end if;
 if v_row.status in ('converted','rejected','matched_customer','pending_review')
   or v_row.qualification_score<50
   or v_row.evidence_confidence not in ('high','medium')
   or v_row.verification_status<>'approved' then
   raise exception 'Lead has not passed evidence review and qualification requirements';
 end if;
 if v_row.status='claimed' and v_row.claim_expires_at>now() and v_row.claimed_by is distinct from v_uid then
  raise exception 'This lead has already been claimed by another salesperson';
 end if;
 update public.ai_prospect_leads set status='claimed',claimed_by=v_uid,claimed_at=now(),
  claim_expires_at=now()+interval '30 days',updated_at=now() where id=p_lead_id;
 return jsonb_build_object('lead_id',p_lead_id,'claimed_by',v_uid,'claim_expires_at',now()+interval '30 days');
end;
$function$;

create or replace function public.crm_review_ai_prospect(
 p_lead_id uuid,p_decision text,p_confidence text default null,p_notes text default null
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_role text:=(select private.crm_current_role()); v_row public.ai_prospect_leads%rowtype;
begin
 if v_role is distinct from 'admin' then raise exception 'Only administrators may review AI prospect leads'; end if;
 if p_decision not in ('approve','reject') then raise exception 'Decision must be approve or reject'; end if;
 select * into v_row from public.ai_prospect_leads where id=p_lead_id for update;
 if not found then raise exception 'Lead not found'; end if;
 if v_row.status='claimed' and v_row.claim_expires_at>now() then
  raise exception 'An actively claimed lead cannot be reviewed or reassigned';
 end if;
 if p_decision='approve' then
  if v_row.qualification_score<50 then raise exception 'Score must be at least 50 before approval'; end if;
  if coalesce(p_confidence,v_row.evidence_confidence) not in ('high','medium') then raise exception 'Confidence must be high or medium'; end if;
  if jsonb_array_length(coalesce(v_row.source_urls,'[]'::jsonb))=0 or nullif(trim(v_row.import_evidence),'') is null then
   raise exception 'At least one source URL and explicit import/purchase evidence are required';
  end if;
  update public.ai_prospect_leads set evidence_confidence=coalesce(p_confidence,evidence_confidence),
   verification_status='approved',verification_notes=p_notes,verified_by=auth.uid(),verified_at=now(),
   status='pool',updated_at=now() where id=p_lead_id;
 else
  update public.ai_prospect_leads set verification_status='rejected',verification_notes=p_notes,
   verified_by=auth.uid(),verified_at=now(),status='rejected',updated_at=now() where id=p_lead_id;
 end if;
 insert into public.crm_ai_prospect_audit_log(lead_id,event_type,old_score,new_score,old_confidence,new_confidence,evidence_snapshot,actor_id)
 values(p_lead_id,'admin_'||p_decision,v_row.qualification_score,v_row.qualification_score,
  v_row.evidence_confidence,case when p_decision='approve' then coalesce(p_confidence,v_row.evidence_confidence) else v_row.evidence_confidence end,
  jsonb_build_object('notes',p_notes,'source_urls',v_row.source_urls,'import_evidence',v_row.import_evidence),auth.uid());
 return jsonb_build_object('lead_id',p_lead_id,'decision',p_decision,'status',case when p_decision='approve' then 'pool' else 'rejected' end);
end;
$function$;

drop policy if exists "Sales can read public prospect pool and own claims" on public.ai_prospect_leads;
create policy "Sales can read approved public prospect pool and own claims" on public.ai_prospect_leads
 for select to authenticated using (
  (select private.crm_current_role())='admin'
  or ((select private.crm_current_role())='sales' and (
    (status='pool' and verification_status='approved' and qualification_score>=50 and evidence_confidence in ('high','medium'))
    or (status='claimed' and claimed_by=(select auth.uid()) and (claim_expires_at is null or claim_expires_at>now())
    )
  ))
 );

revoke all on function public.crm_review_ai_prospect(uuid,text,text,text) from public,anon;
grant execute on function public.crm_review_ai_prospect(uuid,text,text,text) to authenticated;
revoke all on function public.crm_claim_ai_prospect(uuid) from public,anon;
grant execute on function public.crm_claim_ai_prospect(uuid) to authenticated;
revoke all on function public.crm_ingest_ai_prospect(text,text,text,text,text,text[],text,text,text,jsonb,jsonb,integer,text,jsonb) from public,anon,authenticated;
grant execute on function public.crm_ingest_ai_prospect(text,text,text,text,text,text[],text,text,text,jsonb,jsonb,integer,text,jsonb) to service_role;
