-- تراجع عن 36_harden.sql: يعيد السلوك السابق كما كان، ولا يمس البيانات
drop trigger if exists b0_sec_guard on doc; drop function if exists sec_doc_guard(), sess_clean();
do $$ begin if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.unschedule('haader-sess-clean'); end if; exception when others then null; end $$;
drop policy if exists ad_insert on audit; create policy ad_insert on audit for insert to authenticated with check (by_id = auth.uid());
grant insert, update, delete, truncate on audit to anon, authenticated;
grant execute on function ctl_bump(text), ctl_log(text, text, text, text, text, text), advisor_of(text) to authenticated;
grant all on roster_import to anon;
CREATE OR REPLACE FUNCTION public.login_salt(p_user text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare lg text := lower(trim(coalesce(p_user, ''))); c credential%rowtype;
begin
  select * into c from credential where login = lg order by (kind = 'staff') desc limit 1;
  if found then
    if c.kind = 'trainee' and exists (select 1 from trainee_account where trainee_id = c.ref and temp and temp_exp < now()) then
      c.salt := encode(substring(digest('haader-salt:' || lg, 'sha256') from 1 for 16), 'hex');
    end if;
    return jsonb_build_object('email', haader_email(c.kind, c.login), 'salt', c.salt, 'iter', c.iter);
  end if;
  -- اسم غير موجود: ملح ثابت مشتق منه، فلا يُعرف من الرد هل الحساب موجود
  return jsonb_build_object('email', haader_email('staff', lg),
    'salt', encode(substring(digest('haader-salt:' || lg, 'sha256') from 1 for 16), 'hex'), 'iter', 150000);
end $function$

;
drop table if exists sec_key;
