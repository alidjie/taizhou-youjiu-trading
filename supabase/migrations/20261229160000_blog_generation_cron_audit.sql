-- Durable audit trail for scheduled YOUJIU Blog generation.
-- Keeps the existing Supabase Cron schedule and Cloudflare/OpenAI provider policy.

create table if not exists public.blog_generation_runs (
  id bigserial primary key,
  task_name text not null default 'youjiu-blog-ai-generation',
  scheduled_at timestamptz not null,
  started_at timestamptz not null default now(),
  request_id bigint,
  status text not null default 'queued'
    check (status in ('queued','succeeded','failed','timed_out','skipped')),
  http_status integer,
  response_body jsonb,
  article_id text,
  media_id uuid,
  error_message text,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint blog_generation_runs_scheduled_at_key unique (task_name, scheduled_at)
);

create index if not exists blog_generation_runs_status_started_idx
  on public.blog_generation_runs (status, started_at desc);

alter table public.blog_generation_runs enable row level security;
revoke all on table public.blog_generation_runs from anon, authenticated;
revoke all on sequence public.blog_generation_runs_id_seq from anon, authenticated;

create or replace function public.trigger_blog_generation()
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public, vault, net
as $$
declare
  v_scheduled_at timestamptz := date_trunc('minute', now());
  v_run_id bigint;
  v_request_id bigint;
  v_secret text;
begin
  insert into public.blog_generation_runs (scheduled_at, status)
  values (v_scheduled_at, 'queued')
  on conflict (task_name, scheduled_at) do nothing
  returning id into v_run_id;

  -- A repeated invocation in the same scheduled minute must not create a second article.
  if v_run_id is null then
    select id into v_run_id
    from public.blog_generation_runs
    where task_name = 'youjiu-blog-ai-generation'
      and scheduled_at = v_scheduled_at;
    return v_run_id;
  end if;

  select decrypted_secret into v_secret
  from vault.decrypted_secrets
  where name = 'blog_generation_secret'
  limit 1;

  if v_secret is null or length(v_secret) = 0 then
    update public.blog_generation_runs
    set status = 'failed',
        error_message = 'Vault secret blog_generation_secret is missing.',
        completed_at = now()
    where id = v_run_id;
    return v_run_id;
  end if;

  begin
    select net.http_post(
      url := 'https://www.almcp.com/api/automation/blog/generate',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || v_secret
      ),
      body := jsonb_build_object(
        'triggered_at', now(),
        'scheduled_at', v_scheduled_at,
        'run_id', v_run_id
      ),
      timeout_milliseconds := 240000
    ) into v_request_id;

    update public.blog_generation_runs
    set request_id = v_request_id
    where id = v_run_id;

    if v_request_id is null then
      update public.blog_generation_runs
      set status = 'failed',
          error_message = 'net.http_post returned no request ID.',
          completed_at = now()
      where id = v_run_id;
    end if;
  exception when others then
    update public.blog_generation_runs
    set status = 'failed',
        error_message = left(sqlerrm, 2000),
        completed_at = now()
    where id = v_run_id;
  end;

  return v_run_id;
end;
$$;

revoke all on function public.trigger_blog_generation() from public, anon, authenticated;
grant execute on function public.trigger_blog_generation() to postgres;

create or replace function public.try_parse_blog_generation_json(p_text text)
returns jsonb
language plpgsql
immutable
set search_path = pg_catalog
as $
begin
  if p_text is null or p_text = '' then return null; end if;
  return p_text::jsonb;
exception when others then
  return null;
end;
$;

revoke all on function public.try_parse_blog_generation_json(text) from public, anon, authenticated;
grant execute on function public.try_parse_blog_generation_json(text) to postgres;

create or replace function public.collect_blog_generation_http_results()
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public, net
as $$
declare
  v_count integer := 0;
begin
  with matched as (
    select r.id as run_id,
           h.status_code,
           h.content,
           h.error_msg,
           h.timed_out
    from public.blog_generation_runs r
    join net._http_response h on h.id = r.request_id
    where r.status = 'queued'
      and r.request_id is not null
  ),
  parsed as (
    select m.*,
      public.try_parse_blog_generation_json(m.content) as body_json
    from matched m
  )
  update public.blog_generation_runs r
  set http_status = p.status_code,
      response_body = case
        when p.body_json is null then null
        else jsonb_build_object(
          'ok', p.body_json->'ok',
          'status', p.body_json->'status',
          'error', p.body_json->'error',
          'article', p.body_json->'article'
        )
      end,
      article_id = nullif(p.body_json #>> '{article,id}', ''),
      media_id = case
        when p.body_json->>'media_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
      error_message = case
        when p.error_msg is not null then left(p.error_msg, 2000)
        when p.timed_out then 'HTTP request timed out.'
        when p.status_code < 200 or p.status_code >= 300
          then coalesce(left(p.body_json->>'error', 2000), 'HTTP request failed.')
        when coalesce((p.body_json->'ok' = 'true'::jsonb), false) is not true
          then coalesce(left(p.body_json->>'error', 2000), 'API response did not confirm success.')
        else null
      end,
      status = case
        when p.error_msg is not null or p.timed_out
          or p.status_code < 200 or p.status_code >= 300
          or coalesce((p.body_json->'ok' = 'true'::jsonb), false) is not true
          then 'failed'
        else 'succeeded'
      end,
      completed_at = now()
  from parsed p
  where r.id = p.run_id;

  get diagnostics v_count = row_count;

  update public.blog_generation_runs
  set status = 'timed_out',
      error_message = 'No HTTP response was recorded within 10 minutes; inspect Vercel/API execution logs.',
      completed_at = now()
  where status = 'queued'
    and request_id is not null
    and started_at < now() - interval '10 minutes';

  return v_count;
end;
$$;

revoke all on function public.collect_blog_generation_http_results() from public, anon, authenticated;
grant execute on function public.collect_blog_generation_http_results() to postgres;

-- Replace the untracked direct HTTP call with the auditable wrapper.
do $$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id
  from cron.job
  where jobname = 'youjiu-blog-ai-generation'
  limit 1;

  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;

  perform cron.schedule(
    'youjiu-blog-ai-generation',
    '0 1 * * 1,3,5',
    'select public.trigger_blog_generation();'
  );

  select jobid into v_job_id
  from cron.job
  where jobname = 'youjiu-blog-generation-response-audit'
  limit 1;

  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;

  perform cron.schedule(
    'youjiu-blog-generation-response-audit',
    '* * * * *',
    'select public.collect_blog_generation_http_results();'
  );
end;
$$;

          then (p.body_json->>'media_id')::uuid
        else null
      end,
      error_message = case
        when p.error_msg is not null then left(p.error_msg, 2000)
        when p.timed_out then 'HTTP request timed out.'
        when p.status_code < 200 or p.status_code >= 300
          then coalesce(left(p.body_json->>'error', 2000), 'HTTP request failed.')
        when coalesce((p.body_json->'ok' = 'true'::jsonb), false) is not true
          then coalesce(left(p.body_json->>'error', 2000), 'API response did not confirm success.')
        else null
      end,
      status = case
        when p.error_msg is not null or p.timed_out
          or p.status_code < 200 or p.status_code >= 300
          or coalesce((p.body_json->'ok' = 'true'::jsonb), false) is not true
          then 'failed'
        else 'succeeded'
      end,
      completed_at = now()
  from parsed p
  where r.id = p.run_id;

  get diagnostics v_count = row_count;

  update public.blog_generation_runs
  set status = 'timed_out',
      error_message = 'No HTTP response was recorded within 10 minutes; inspect Vercel/API execution logs.',
      completed_at = now()
  where status = 'queued'
    and request_id is not null
    and started_at < now() - interval '10 minutes';

  return v_count;
end;
$$;

revoke all on function public.collect_blog_generation_http_results() from public, anon, authenticated;
grant execute on function public.collect_blog_generation_http_results() to postgres;

-- Replace the untracked direct HTTP call with the auditable wrapper.
do $$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id
  from cron.job
  where jobname = 'youjiu-blog-ai-generation'
  limit 1;

  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;

  perform cron.schedule(
    'youjiu-blog-ai-generation',
    '0 1 * * 1,3,5',
    'select public.trigger_blog_generation();'
  );

  select jobid into v_job_id
  from cron.job
  where jobname = 'youjiu-blog-generation-response-audit'
  limit 1;

  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;

  perform cron.schedule(
    'youjiu-blog-generation-response-audit',
    '* * * * *',
    'select public.collect_blog_generation_http_results();'
  );
end;
$$;
