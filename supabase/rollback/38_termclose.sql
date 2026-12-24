-- تراجع عن 38_termclose.sql: يعيد فتح ما أُغلق بنهاية الفصل ثم يزيل الميزة. لا يمس بيانات المتدربين.
do $$ begin if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.unschedule('haader-term-close'); end if; exception when others then null; end $$;
select term_reopen_ids((select array_agg(trainee_id) from trainee_account where closed_term is not null), 'undo', 'rollback', 'تراجع عن التحديث 38');
drop trigger if exists z8_term_reopen on doc; drop trigger if exists z8_term_reopen on doc_term; drop trigger if exists z8_term_reopen on term; drop trigger if exists b1_term_close_mark on doc; drop trigger if exists term_close_mark on trainee_account;

CREATE OR REPLACE FUNCTION public.acct_card(p_id text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object('id', p_id, 'name', acct_name(p_id), 'user', case when a.trainee_id is null then null else a.username end,
    'email', acct_mask_mail(coalesce(nullif(t.email, ''), p_id || '@tvtc.edu.sa')), 'tel', acct_mask_tel(t.mobile),
    'st', case when a.trainee_id is null then 'none' when a.st = 'disabled' then 'disabled' when a.last_login is null then 'never' else 'active' end,
    'temp', coalesce(a.temp, false), 'temp_exp', a.temp_exp, 'temp_dead', coalesce(a.temp and a.temp_exp < now(), false),
    'made', d.data->'made'->>'at', 'first', a.first_login, 'last', a.last_login, 'pw_at', d.data->>'pwAt',
    'recovery', exists (select 1 from trainee_recovery x where x.trainee_id = p_id), 'secs', acct_secs(p_id), 'can', acct_can(p_id),
    'open', (select r.id from pw_reset r where r.kind = 'trainee' and r.ref = p_id and r.status in ('new', 'link') order by r.at desc limit 1))
  from (select 1) one left join trainee_account a on a.trainee_id = p_id left join trainee t on t.id = p_id
    left join doc d on d.col = 'tacc' and d.id = p_id $function$;
drop function if exists login_closed(text), term_close_list(bigint), term_close_reopen(text,text), term_close_undo(bigint,text), term_close_now(text,text), term_close_save(text,jsonb), term_close_state(), term_close_tick(), term_reopen_trg(), term_reopen_sweep(text), term_reopen_ids(text[],text,text,text,text), term_close_exec(text,text,text,boolean), term_close_admins(text,text), term_dt(date), term_close_date(text), term_next_ids(text), term_after(text,text), term_close_mark();
drop table if exists term_close, term_close_run;
alter table trainee_account drop column if exists closed_term, drop column if exists closed_at, drop column if exists closed_prev, drop column if exists close_keep;
