-- Corrective security and reliability migration for product publication workflow.
-- Allow the failure state used by publish/verification routines.
alter table public.product_content_workflow drop constraint if exists product_content_workflow_status_check;
alter table public.product_content_workflow add constraint product_content_workflow_status_check check (status in ('generated','reviewing','needs_revision','approved','published','publish_failed'));
-- Align live error logger permissions with invoker-mode publishing RPC.
alter table public.product_publish_errors enable row level security;
drop policy if exists publish_errors_admin_insert on public.product_publish_errors;
create policy publish_errors_admin_insert on public.product_publish_errors
 for insert to authenticated
 with check (exists(select 1 from public.cms_admins a where a.user_id=auth.uid()));
drop policy if exists publish_errors_admin_select on public.product_publish_errors;
create policy publish_errors_admin_select on public.product_publish_errors
 for select to authenticated
 using (exists(select 1 from public.cms_admins a where a.user_id=auth.uid()));
grant select,insert on public.product_publish_errors to authenticated;

-- Approval relies on the persisted scoring result and draft snapshot, not caller arguments.
create or replace function public.crm_approve_product_content(p_product_id text,p_score integer,p_breakdown jsonb,p_risks jsonb,p_keywords text[],p_note text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_role text := (select private.crm_current_role()); v_content jsonb; v_actor uuid := auth.uid(); v_work public.product_content_workflow%rowtype;
begin
 if v_role is distinct from 'admin' then raise exception 'Only administrators may approve website content'; end if;
 select draft_content into v_content from public.product_website_content where product_id=p_product_id for update;
 if v_content is null then raise exception 'No website draft exists'; end if;
 select * into v_work from public.product_content_workflow where product_id=p_product_id for update;
 if not found or v_work.score_total < 70 or jsonb_array_length(coalesce(v_work.risk_flags,'[]'::jsonb))>0 then raise exception 'Approval blocked: persisted review score must be >=70 and risks cleared'; end if;
 if v_work.content_snapshot is distinct from v_content then raise exception 'Approval blocked: scored snapshot differs from saved website draft. Re-score.'; end if;
 insert into public.product_content_workflow(product_id,status,content_snapshot,approved_snapshot,approved_by,approved_at,updated_by,updated_at,published_snapshot_hash,published_at)
 values(p_product_id,'approved',v_content,v_content,v_actor,now(),v_actor,now(),null,null)
 on conflict(product_id) do update set status='approved',content_snapshot=v_content,approved_snapshot=v_content,approved_by=v_actor,approved_at=now(),updated_by=v_actor,updated_at=now(),published_snapshot_hash=null,published_at=null;
 insert into public.product_content_review_log(product_id,action,from_status,to_status,actor_id,score_total,score_breakdown,risk_flags,content_snapshot,notes) values(p_product_id,'approve',v_work.status,'approved',v_actor,v_work.score_total,v_work.score_breakdown,v_work.risk_flags,v_content,p_note);
 return jsonb_build_object('approved',true,'product_id',p_product_id,'approved_at',now());
end $$;
