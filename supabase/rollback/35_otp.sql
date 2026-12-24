-- تراجع عن 35_otp.sql: يعيد السلوك السابق ولا يمس كلمات المرور ولا الحسابات
drop trigger if exists z9_pw_notify on doc;
drop function if exists acct_pw_notify(), otp_begin(text, text, text, text[]), otp_sent(uuid, boolean, text), otp_verify(uuid, text), otp_tel(text), otp_clean();
do $$ begin if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.unschedule('haader-otp-clean'); end if; exception when others then null; end $$;
drop table if exists pw_otp, pw_otp_ip;
