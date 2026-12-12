-- Subscription mail now supplies automatic updates. Keep manual checks available.
select cron.alter_job(job_id := jobid, active := false)
  from cron.job
 where jobname = 'planet-suzy-background-check'
   and active;
