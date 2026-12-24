-- 36: معالجة ثغرات الصلاحيات المكتشفة في مراجعة ديسمبر 2026. التراجع: supabase/rollback/36_harden.sql
-- لا يغيّر بيانات قائمة، ولا يسحب صلاحية تستخدمها الواجهة.

-- 1) قوائم توزيع المتدربين على المرشدين (bosla/t0..t9): يكتبها المسؤول وحده، كما في الواجهة.
--    كان المدرب يستطيع جعل نفسه مرشداً لأي متدرب فيقرأ حالاته السرية.
-- 2) المخالفات والحالات: لا تُنشأ باسم غير صاحبها، ولا يعدلها إلا مسجلها أو مرشد المتدرب أو رئيس القسم أو المسؤول.
-- 3) سجل الاستئذان: المدرب يغيّر صفوف شعبه وحدها، وتبقى صفوف غيره كما هي في القاعدة.
-- 4) سجل العمليات (meta/audit): إضافة فقط لغير المسؤول، واسم الفاعل من الحساب لا من المتصفح.
create or replace function sec_doc_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare r text := me_role(); me text := my_legacy(); nm text; o jsonb;
begin
  if r is null or r = 'admin' or coalesce(current_setting('haader.sys', true), '') = '1' then return new; end if;
  select name into nm from app_user where id = auth.uid();
  if new.col = 'bosla' then
    raise exception 'توزيع المتدربين على المرشدين يعدله مسؤول المنصة' using errcode = '42501';
  end if;
  -- إدراج سيتحول إلى تحديث: يفحصه زناد التحديث بالبيانات المدمجة
  if tg_op = 'INSERT' and exists (select 1 from doc where col = new.col and id = new.id) then return new; end if;

  if new.col in ('bviol', 'bcase') then
    if tg_op = 'INSERT' then
      if (new.data->>'by') is distinct from me then raise exception 'لا يُسجَّل السجل باسم حساب آخر' using errcode = '42501'; end if;
      if new.data ? 'dir' and r <> 'head' then raise exception 'الاعتماد لرئيس القسم' using errcode = '42501'; end if;
      new.data := new.data || jsonb_build_object('byName', nm);
      return new;
    end if;
    if r <> 'head' and (old.data->>'by') is distinct from me and advisor_of(old.data->>'id') is distinct from me then
      raise exception 'يعدّل السجل من سجّله أو مرشد المتدرب أو رئيس القسم' using errcode = '42501';
    end if;
    if (new.data->>'by') is distinct from (old.data->>'by') or (new.data->>'byName') is distinct from (old.data->>'byName')
       or (new.data->>'id') is distinct from (old.data->>'id') then
      raise exception 'لا يُغيَّر صاحب السجل ولا المتدرب' using errcode = '42501';
    end if;
    if r <> 'head' and (new.data->'dir') is distinct from (old.data->'dir') then raise exception 'الاعتماد لرئيس القسم' using errcode = '42501'; end if;
    return new;
  end if;

  o := case when tg_op = 'UPDATE' and jsonb_typeof(old.data->'rows') = 'array' then old.data->'rows' else '[]'::jsonb end;
  if jsonb_typeof(new.data->'rows') is distinct from 'array' then raise exception 'صيغة السجل غير صحيحة' using errcode = '22023'; end if;
  if new.id = 'excuses' then
    with mine as (select id as crn from doc where col = 'sections' and data->>'trainer' = me)
    select jsonb_build_object('rows', coalesce(jsonb_agg(x.e order by x.g, x.i), '[]'::jsonb)) into new.data from (
      select e, i, 0 as g from jsonb_array_elements(o) with ordinality a(e, i) where not exists (select 1 from mine where mine.crn = e->>'crn')
      union all
      select e, i, 1 from jsonb_array_elements(new.data->'rows') with ordinality b(e, i) where exists (select 1 from mine where mine.crn = e->>'crn')) x;
  else  -- audit
    with ex as (select e from jsonb_array_elements(o) t(e)),
    add as (select e, i from jsonb_array_elements(new.data->'rows') with ordinality t(e, i)
            where jsonb_typeof(e) = 'array' and jsonb_array_length(e) <= 12 and length(e::text) <= 2000 and not exists (select 1 from ex where ex.e = t.e) order by i desc limit 400),
    al as (select e, i, 0 as g from jsonb_array_elements(o) with ordinality t(e, i)
           union all select case when jsonb_array_length(e) >= 9 then jsonb_set(e, '{8}', to_jsonb(coalesce(nm, ''))) else e end, i, 1 from add),
    keep as (select e, i, g from al order by g desc, i desc limit 800)
    select jsonb_build_object('rows', coalesce(jsonb_agg(e order by g, i), '[]'::jsonb)) into new.data from keep;
  end if;
  return new;
end $$;
revoke execute on function sec_doc_guard() from public, anon, authenticated;
drop trigger if exists b0_sec_guard on doc;
create trigger b0_sec_guard before insert or update on doc for each row
  when (new.col in ('bviol', 'bcase') or (new.col = 'bosla' and new.id ~ '^t[0-9]$') or (new.col = 'meta' and new.id in ('excuses', 'audit')))
  execute function sec_doc_guard();

-- 5) جدول audit المحمي: تكتبه وظائف الخادم وحدها، والواجهة لا تكتب فيه مباشرة.
drop policy if exists ad_insert on audit;
revoke insert, update, delete, truncate on audit from anon, authenticated;

-- 6 و7) وظائف داخلية لا يستدعيها المتصفح
revoke execute on function ctl_bump(text), ctl_log(text, text, text, text, text, text), advisor_of(text) from public, anon, authenticated;

-- 8) صلاحيات زائدة للزائر على جدول الاستيراد
revoke all on roster_import from anon;

-- 9) ملح الدخول: الحساب غير الموجود يُرد عليه بملح لا يُحسب من خارج الخادم وبصيغة بريد مطابقة للموجود، فلا يُعرف هل الحساب مسجل
create table if not exists sec_key (k text primary key, v bytea not null);
alter table sec_key enable row level security; revoke all on sec_key from public, anon, authenticated;
insert into sec_key values ('salt', extensions.gen_random_bytes(32)) on conflict do nothing;
create or replace function login_salt(p_user text) returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare lg text := lower(trim(coalesce(p_user, ''))); c credential%rowtype;
  fake text := encode(substring(hmac(convert_to(left(lg, 200), 'UTF8'), (select v from sec_key where k = 'salt'), 'sha256') from 1 for 16), 'hex');
begin
  select * into c from credential where login = lg order by (kind = 'staff') desc limit 1;
  if found then
    if c.kind = 'trainee' and exists (select 1 from trainee_account where trainee_id = c.ref and temp and temp_exp < now()) then c.salt := fake; end if;
    return jsonb_build_object('email', haader_email(c.kind, c.login), 'salt', c.salt, 'iter', c.iter);
  end if;
  return jsonb_build_object('email', haader_email(case when lg ~ '^[0-9]+$' then 'trainee' else 'staff' end, lg), 'salt', fake, 'iter', 150000);
end $$;

-- 10) الجلسات المهجورة تنتهي: حسابات المنصة بعد 7 أيام دون استخدام، والمتدربون بعد 30 يوماً، والحد الأقصى 90 يوماً
create or replace function sess_clean() returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from auth.sessions s where s.created_at < now() - interval '90 days'
    or coalesce(s.refreshed_at at time zone 'UTC', s.updated_at, s.created_at) < now() - case when exists (select 1 from app_user u where u.id = s.user_id) then interval '7 days' else interval '30 days' end;
  get diagnostics n = row_count; return n;
end $$;
revoke execute on function sess_clean() from public, anon, authenticated;
do $$ begin if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.schedule('haader-sess-clean', '50 0 * * *', 'select public.sess_clean()'); end if; end $$;
