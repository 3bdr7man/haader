-- تراجع عن 38_termclose.sql: يعيد فتح ما أُغلق بنهاية الفصل ثم يزيل الميزة. لا يمس بيانات المتدربين.
do $$ begin if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.unschedule('haader-term-close'); end if; exception when others then null; end $$;
select term_reopen_ids((select array_agg(trainee_id) from trainee_account where closed_term is not null), 'undo', 'rollback', 'تراجع عن التحديث 38');
drop trigger if exists z8_term_reopen on doc; drop trigger if exists z8_term_reopen on doc_term; drop trigger if exists z8_term_reopen on term; drop trigger if exists b1_term_close_mark on doc; drop trigger if exists term_close_mark on trainee_account;
drop function if exists login_closed(text), term_close_list(bigint), term_close_reopen(text,text), term_close_undo(bigint,text), term_close_now(text,text), term_close_save(text,jsonb), term_close_state(), term_close_tick(), term_reopen_trg(), term_reopen_sweep(text), term_reopen_ids(text[],text,text,text,text), term_close_exec(text,text,text,boolean), term_close_admins(text,text), term_dt(date), term_close_date(text), term_next_ids(text), term_after(text,text), term_close_mark();
drop table if exists term_close, term_close_run;
alter table trainee_account drop column if exists closed_term, drop column if exists closed_at, drop column if exists closed_prev, drop column if exists close_keep;
