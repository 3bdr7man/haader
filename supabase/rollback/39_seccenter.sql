-- تراجع عن 39_seccenter.sql
do $$ begin if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.unschedule('haader-perf-snap'); end if; exception when others then null; end $$;
drop function if exists sec_center(), perf_take(), login_fail(text); drop table if exists sec_event, perf_snap;
