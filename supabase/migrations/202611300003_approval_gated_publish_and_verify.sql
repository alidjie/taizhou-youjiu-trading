create or replace function public.crm_approve_product_content(p_product_id text,p_score integer,p_breakdown jsonb,p_risks jsonb,p_keywords text[],p_note text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_role text := (select private.crm_current_role()); v_content jsonb; v_actor uuid := auth.uid();
begin
 if v_role is distinct from 'admin' then raise exception 'Only administrators may approve website content'; end if;
 if p_score < 70 or jsonb_array_length(coalesce(p_risks,'[]'::jsonb))>0 then raise exception 'Approval blocked: minimum score 70 and no risk flags required'; end if;
 select draft_content into v_content from public.product_website_content where product_id=p_product_id for update;
 if v_content is null then raise exception 'No website draft exists'; end if;
 insert into public.product_content_workflow(product_id,status,score_total,score_breakdown,risk_flags,keyword_targets,content_snapshot,approved_snapshot,approved_by,approved_at,updated_by,updated_at)
 values(p_product_id,'approved',p_score,p_breakdown,p_risks,p_keywords,v_content,v_content,v_actor,now(),v_actor,now())
 on conflict(product_id) do update set status='approved',score_total=excluded.score_total,score_breakdown=excluded.score_breakdown,risk_flags=excluded.risk_flags,keyword_targets=excluded.keyword_targets,content_snapshot=v_content,approved_snapshot=v_content,approved_by=v_actor,approved_at=now(),updated_by=v_actor,updated_at=now(),published_snapshot_hash=null,published_at=null;
 insert into public.product_content_review_log(product_id,action,from_status,to_status,actor_id,score_total,score_breakdown,risk_flags,content_snapshot,notes) values(p_product_id,'approve',null,'approved',v_actor,p_score,p_breakdown,p_risks,v_content,p_note);
 return jsonb_build_object('approved',true,'product_id',p_product_id,'approved_at',now());
end $$;
create or replace function public.crm_publish_product_website_content(p_product_id text)
returns jsonb language plpgsql set search_path='' as $$
declare v_role text := (select private.crm_current_role()); v_draft jsonb; v_work public.product_content_workflow%rowtype;
begin
 if v_role is distinct from 'admin' then raise exception 'Only CRM administrators may publish products to the website'; end if;
 select draft_content into v_draft from public.product_website_content where product_id=p_product_id for update;
 select * into v_work from public.product_content_workflow where product_id=p_product_id for update;
 if v_draft is null then raise exception 'Please save website draft before publishing'; end if;
 if v_work.status is distinct from 'approved' then raise exception 'Publishing blocked: content is not approved'; end if;
 if v_work.approved_snapshot is distinct from v_draft then raise exception 'Publishing blocked: draft differs from approved snapshot. Re-review required.'; end if;
 if coalesce(v_draft->>'name','')='' or coalesce(v_draft->>'slug','')='' or coalesce(v_draft->>'category','')='' or coalesce(v_draft->>'hero_image',v_draft->>'image','')='' or coalesce(v_draft->>'short_description','')='' or jsonb_typeof(coalesce(v_draft->'specifications','{}'::jsonb))<>'object' or not exists(select 1 from jsonb_each(coalesce(v_draft->'specifications','{}'::jsonb))) then raise exception 'Product incomplete'; end if;
 update public.product_website_content set published_content=v_draft,is_published=true,published_at=now() where product_id=p_product_id;
 update public.products set published=true,updated_at=now() where id=p_product_id;
 update public.product_content_workflow set status='published',published_snapshot_hash=md5(v_draft::text),published_at=now(),updated_at=now() where product_id=p_product_id;
 insert into public.product_content_review_log(product_id,action,from_status,to_status,actor_id,score_total,score_breakdown,risk_flags,content_snapshot) values(p_product_id,'publish','approved','published',auth.uid(),v_work.score_total,v_work.score_breakdown,v_work.risk_flags,v_draft);
 return jsonb_build_object('product_id',p_product_id,'published',true,'published_at',now(),'snapshot_hash',md5(v_draft::text));
end $$;
create or replace function public.crm_save_product_website_draft(p_product_id text,p_marketing_blocks jsonb default '[]'::jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare v_role text := (select private.crm_current_role()); v_factory uuid := (select private.crm_current_factory_id()); v_product public.products%rowtype; v_content jsonb; v_old jsonb; v_old_status text;
begin
 if v_role not in ('admin','factory') then raise exception 'Only CRM admins or factory users may save drafts'; end if;
 if jsonb_typeof(coalesce(p_marketing_blocks,'[]'::jsonb))<>'array' then raise exception 'Marketing blocks must be an array'; end if;
 select * into v_product from public.products where id=p_product_id;
 if not found then raise exception 'Product not found'; end if;
 if v_role='factory' and v_product.factory_id is distinct from v_factory then raise exception 'Factory scope violation'; end if;
 v_content:=jsonb_build_object('schema_version',1,'product_id',v_product.id,'slug',v_product.slug,'name',v_product.name,'model_code',v_product.model_code,'category',v_product.category,'image',v_product.image,'hero_image',v_product.hero_image,'gallery',to_jsonb(v_product.gallery),'short_description',v_product.short_description,'description',v_product.description,'specs',coalesce(v_product.specs,'[]'::jsonb),'features',coalesce(v_product.features,'[]'::jsonb),'specifications',coalesce(v_product.specifications,'{}'::jsonb),'certifications',to_jsonb(v_product.certifications),'featured',coalesce(v_product.featured,false),'published',false,'sort_order',coalesce(v_product.sort_order,0),'seo_title',v_product.seo_title,'seo_description',v_product.seo_description,'marketing_blocks',coalesce(p_marketing_blocks,'[]'::jsonb));
 select draft_content into v_old from public.product_website_content where product_id=p_product_id;
 select status into v_old_status from public.product_content_workflow where product_id=p_product_id;
 insert into public.product_website_content(product_id,draft_content,updated_by) values(v_product.id,v_content,auth.uid()) on conflict(product_id) do update set draft_content=excluded.draft_content,draft_updated_at=now(),updated_by=auth.uid();
 if v_old is distinct from v_content then update public.product_content_workflow set status='needs_revision',approved_snapshot=null,approved_by=null,approved_at=null,published_snapshot_hash=null,updated_at=now(),updated_by=auth.uid() where product_id=p_product_id; insert into public.product_content_review_log(product_id,action,from_status,to_status,actor_id,content_snapshot,notes) values(p_product_id,'draft_changed',v_old_status,'needs_revision',auth.uid(),v_content,'Draft changed; prior approval invalidated.'); end if;
 return jsonb_build_object('product_id',v_product.id,'draft_updated_at',now());
end $$;
create or replace function public.crm_verify_product_publication(p_product_id text)
returns jsonb language plpgsql set search_path='' as $$
declare v_role text := (select private.crm_current_role()); v_pub jsonb; v_work public.product_content_workflow%rowtype; v_ok boolean;
begin
 if v_role is distinct from 'admin' then raise exception 'Admin only'; end if;
 select published_content into v_pub from public.product_website_content where product_id=p_product_id;
 select * into v_work from public.product_content_workflow where product_id=p_product_id;
 v_ok:=v_pub is not null and v_work.approved_snapshot is not null and v_pub=v_work.approved_snapshot and md5(v_pub::text)=coalesce(v_work.published_snapshot_hash,'');
 if not v_ok then insert into public.product_content_review_log(product_id,action,from_status,to_status,actor_id,score_total,score_breakdown,risk_flags,content_snapshot,notes) values(p_product_id,'publication_check_failed',v_work.status,'publish_failed',auth.uid(),v_work.score_total,v_work.score_breakdown,v_work.risk_flags,coalesce(v_pub,'{}'::jsonb),'Website published content differs from approved version or hash.');
 else insert into public.product_content_review_log(product_id,action,from_status,to_status,actor_id,score_total,score_breakdown,risk_flags,content_snapshot,notes) values(p_product_id,'publication_check_passed',v_work.status,'published',auth.uid(),v_work.score_total,v_work.score_breakdown,v_work.risk_flags,v_pub,'Published content hash and approved snapshot match.'); end if;
 return jsonb_build_object('product_id',p_product_id,'consistent',v_ok,'published_hash',case when v_pub is not null then md5(v_pub::text) else null end,'checked_at',now());
end $$;