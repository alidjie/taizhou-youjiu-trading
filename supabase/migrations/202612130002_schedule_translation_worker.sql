-- Schedule the persistent translation worker every minute.
-- The job is intentionally created inactive. Activate it only after the worker route
-- has been deployed to the production domain and verified.

do $$
declare
  existing_job bigint;
  new_job bigint;
begin
  select jobid into existing_job
  from cron.job
  where jobname = 'youjiu-translation-worker'
  limit 1;

  if existing_job is not null then
    perform cron.alter_job(job_id := existing_job, schedule := '* * * * *', active := false);
  else
    select cron.schedule(
      'youjiu-translation-worker',
      '* * * * *',
      $worker$
        select net.http_post(
          url := 'https://www.almcp.com/api/translations/worker',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || (
              select decrypted_secret
              from vault.decrypted_secrets
              where name = 'translation_worker_secret'
              limit 1
            )
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 60000
        );
      $worker$
    ) into new_job;
    perform cron.alter_job(job_id := new_job, active := false);
  end if;
end;
$$;
