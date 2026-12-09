-- YOUJIU CMS scheduled publishing
-- Additive migration: preserves existing content and manual publish behavior.

create extension if not exists pg_cron with schema pg_catalog;

grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

alter table public.blog_posts
  add column if not exists scheduled_publish_at timestamptz,
  add column if not exists publish_attempts integer not null default 0,
  add column if not exists publish_last_error text;

alter table public.faqs
  add column if not exists scheduled_publish_at timestamptz,
  add column if not exists publish_attempts integer not null default 0,
  add column if not exists publish_last_error text;

create index if not exists blog_posts_due_publication_idx
  on public.blog_posts (scheduled_publish_at)
  where status = 'draft' and scheduled_publish_at is not null;

create index if not exists faqs_due_publication_idx
  on public.faqs (scheduled_publish_at)
  where status = 'draft' and scheduled_publish_at is not null;

create table if not exists public.cms_publication_logs (
  id bigint generated always as identity primary key,
  content_type text not null check (content_type in ('blog', 'faq')),
  content_id text not null,
  content_title text not null,
  scheduled_at timestamptz,
  executed_at timestamptz not null default now(),
  result text not null check (result in ('published', 'failed')),
  attempt integer not null default 1,
  error_message text,
  created_at timestamptz not null default now()
);

create index if not exists cms_publication_logs_recent_idx
  on public.cms_publication_logs (executed_at desc);

alter table public.cms_publication_logs enable row level security;

drop policy if exists "CMS admins can read publication logs" on public.cms_publication_logs;
create policy "CMS admins can read publication logs"
  on public.cms_publication_logs for select to authenticated
  using ((select public.is_cms_admin()));

grant select on public.cms_publication_logs to authenticated;
grant all on public.cms_publication_logs to service_role;

create or replace function public.process_scheduled_cms_publications()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row record;
  v_error text;
  v_attempt integer;
  v_blog_published integer := 0;
  v_faq_published integer := 0;
  v_failed integer := 0;
begin
  -- Lock due rows independently so overlapping runs cannot publish twice.
  for v_row in
    select id, title, scheduled_publish_at
    from public.blog_posts
    where status = 'draft'
      and scheduled_publish_at is not null
      and scheduled_publish_at <= now()
    order by scheduled_publish_at, created_at
    for update skip locked
    limit 25
  loop
    begin
      update public.blog_posts
      set status = 'published',
          published_at = now(),
          scheduled_publish_at = null,
          publish_attempts = publish_attempts + 1,
          publish_last_error = null,
          updated_at = now()
      where id = v_row.id
        and status = 'draft'
        and scheduled_publish_at <= now();

      if found then
        select publish_attempts into v_attempt
        from public.blog_posts where id = v_row.id;

        insert into public.cms_publication_logs
          (content_type, content_id, content_title, scheduled_at, result, attempt)
        values
          ('blog', v_row.id, v_row.title, v_row.scheduled_publish_at, 'published', v_attempt);

        v_blog_published := v_blog_published + 1;
      end if;
    exception when others then
      get stacked diagnostics v_error = message_text;
      update public.blog_posts
      set publish_attempts = publish_attempts + 1,
          publish_last_error = left(v_error, 2000),
          scheduled_publish_at = case
            when publish_attempts + 1 < 5 then now() + interval '5 minutes'
            else null
          end,
          updated_at = now()
      where id = v_row.id and status = 'draft';

      select publish_attempts into v_attempt
      from public.blog_posts where id = v_row.id;

      insert into public.cms_publication_logs
        (content_type, content_id, content_title, scheduled_at, result, attempt, error_message)
      values
        ('blog', v_row.id, v_row.title, v_row.scheduled_publish_at, 'failed',
         coalesce(v_attempt, 1), left(v_error, 2000));

      v_failed := v_failed + 1;
    end;
  end loop;

  for v_row in
    select id, question, revision_of, scheduled_publish_at
    from public.faqs
    where status = 'draft'
      and scheduled_publish_at is not null
      and scheduled_publish_at <= now()
    order by scheduled_publish_at, created_at
    for update skip locked
    limit 25
  loop
    begin
      update public.faqs
      set status = 'published',
          published_at = now(),
          reviewed_at = coalesce(reviewed_at, now()),
          scheduled_publish_at = null,
          publish_attempts = publish_attempts + 1,
          publish_last_error = null,
          updated_at = now()
      where id = v_row.id
        and status = 'draft'
        and scheduled_publish_at <= now();

      if found then
        if v_row.revision_of is not null then
          update public.faqs
          set status = 'archived', updated_at = now()
          where id = v_row.revision_of and status = 'published';
        end if;

        select publish_attempts into v_attempt
        from public.faqs where id = v_row.id;

        insert into public.cms_publication_logs
          (content_type, content_id, content_title, scheduled_at, result, attempt)
        values
          ('faq', v_row.id::text, v_row.question, v_row.scheduled_publish_at, 'published', v_attempt);

        v_faq_published := v_faq_published + 1;
      end if;
    exception when others then
      get stacked diagnostics v_error = message_text;
      update public.faqs
      set publish_attempts = publish_attempts + 1,
          publish_last_error = left(v_error, 2000),
          scheduled_publish_at = case
            when publish_attempts + 1 < 5 then now() + interval '5 minutes'
            else null
          end,
          updated_at = now()
      where id = v_row.id and status = 'draft';

      select publish_attempts into v_attempt
      from public.faqs where id = v_row.id;

      insert into public.cms_publication_logs
        (content_type, content_id, content_title, scheduled_at, result, attempt, error_message)
      values
        ('faq', v_row.id::text, v_row.question, v_row.scheduled_publish_at, 'failed',
         coalesce(v_attempt, 1), left(v_error, 2000));

      v_failed := v_failed + 1;
    end;
  end loop;

  return jsonb_build_object(
    'blog_published', v_blog_published,
    'faq_published', v_faq_published,
    'failed', v_failed,
    'executed_at', now()
  );
end;
$$;

revoke all on function public.process_scheduled_cms_publications() from public, anon, authenticated;
grant execute on function public.process_scheduled_cms_publications() to service_role;

do $$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id
  from cron.job
  where jobname = 'youjiu-cms-auto-publish';

  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;

  perform cron.schedule(
    'youjiu-cms-auto-publish',
    '* * * * *',
    'select public.process_scheduled_cms_publications();'
  );
end;
$$;
