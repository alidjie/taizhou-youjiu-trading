-- YOUJIU AI Blog generation schedule.
-- This creates a separate, initially inactive content-generation job.
-- The existing youjiu-cms-auto-publish job remains responsible for publishing approved/scheduled drafts.

create extension if not exists pg_net with schema extensions;

do $$
declare
  existing_job bigint;
  new_job bigint;
begin
  select jobid into existing_job
  from cron.job
  where jobname = 'youjiu-blog-ai-generation'
  limit 1;

  if existing_job is not null then
    perform cron.unschedule(existing_job);
  end if;

  select cron.schedule(
    'youjiu-blog-ai-generation',
    '0 1 * * 1,3',
    $blog$
      select net.http_post(
        url := 'https://www.almcp.com/api/automation/blog/generate',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || (
            select decrypted_secret
            from vault.decrypted_secrets
            where name = 'blog_generation_secret'
            limit 1
          )
        ),
        body := jsonb_build_object('triggered_at', now()),
        timeout_milliseconds := 240000
      );
    $blog$
  ) into new_job;

  perform cron.alter_job(job_id := new_job, active := false);
end;
$$;
