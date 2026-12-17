-- Private bank receipt proof storage for YOUJIU CRM finance.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('crm-finance-proofs','crm-finance-proofs',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "Finance proof upload own folder" on storage.objects;
create policy "Finance proof upload own folder" on storage.objects
for insert to authenticated
with check (
 bucket_id='crm-finance-proofs'
 and (storage.foldername(name))[1]=auth.uid()::text
 and private.crm_current_role() in ('admin','finance','sales')
);

drop policy if exists "Finance proof read permitted folder" on storage.objects;
create policy "Finance proof read permitted folder" on storage.objects
for select to authenticated
using (
 bucket_id='crm-finance-proofs'
 and (
   private.crm_current_role() in ('admin','finance')
   or (storage.foldername(name))[1]=auth.uid()::text
 )
);

drop policy if exists "Finance proof delete finance only" on storage.objects;
create policy "Finance proof delete finance only" on storage.objects
for delete to authenticated
using (
 bucket_id='crm-finance-proofs'
 and private.crm_current_role() in ('admin','finance')
);
