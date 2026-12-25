-- تراجع عن 41_guide.sql. الإيقاف دون حذف يكفي غالباً: update guide.cfg set on_ = false;
-- هذا الملف يعيد الدالتين والقيد كما كانت ويبقي بيانات المخطط guide (تُحذف يدوياً بقرار منفصل).
do $$ begin if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.unschedule('haader-guide-daily'); end if; exception when others then null; end $$;
drop trigger if exists z_guide_role on app_user;
drop function if exists guide_me(), guide_open(bigint), guide_ack(bigint), guide_notif_read(bigint), guide_board(), guide_find(text), guide_note(bigint), guide_save(jsonb), guide_close(bigint, text),
  guide_logs(int), guide_admin(), guide_member_set(text, boolean), guide_cfg_set(jsonb), guide_enter(boolean), guide_pw(text, int, text);
-- لا يُحذف حساب: حساب مشرف الإرشاد المستقل يُعطَّل قبل إعادة القيد
update doc set data = data || '{"active": false, "role": "viewer"}'::jsonb where col = 'accounts' and data->>'role' = 'guide';
create or replace function me_role() returns text language sql stable security definer set search_path = public as $$
  select role from app_user where id = auth.uid() and active and (role = 'admin' or coalesce(ctl_gate_open(), true)) $$;
create or replace function my_legacy() returns text language sql stable security definer set search_path = public as $$
  select legacy_id from app_user where id = auth.uid() and active and (role = 'admin' or coalesce(ctl_gate_open(), true)) $$;
alter table app_user drop constraint if exists app_user_role_check;
alter table app_user add constraint app_user_role_check check (role in ('admin', 'trainer', 'head', 'viewer'));
