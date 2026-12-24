-- تحسين الأداء: لا تغيّر أي قاعدة صلاحية ولا أي نتيجة، بل طريقة حسابها فقط. التراجع: rollback/37_perf.sql
-- 1) بصمة خفيفة للمجموعات: تسأل عنها الصفحة المفتوحة دورياً، فلا تعيد تنزيل مجموعة لم تتغير
create or replace function doc_state(p_cols text[]) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if me_role() is null then raise exception 'انتهت الجلسة. سجّل الدخول من جديد.' using errcode = '42501'; end if;
  return (select coalesce(jsonb_object_agg(c, s), '{}'::jsonb) from (
    select c, (select count(*) || ':' || coalesce(extract(epoch from max(d.updated_at))::text, '') from doc d where d.col = c) s
    from (select distinct unnest(p_cols[1:80]) c) q where c is not null) z);
end $$;
revoke execute on function doc_state(text[]) from public, anon;
grant execute on function doc_state(text[]) to authenticated;

-- 2) سياسة القراءة: المسؤول ورئيس القسم يُحسب دورهما مرة واحدة لكل استعلام بدل مرة لكل صف، وغيرهما بالدالة نفسها كما كان
drop policy if exists doc_read on doc;
create policy doc_read on doc for select to authenticated using (
  case when (select me_role()) = 'admin' then true
       when (select me_role()) = 'head' then col <> 'logins'
       else doc_may_see2(col, id, crn, data) end);

-- 3) نطاق المتدربين في مركز الحسابات: مجموعة واحدة بدل فحص كل الشعب لكل متدرب
create or replace function acct_scope(p_mine boolean default false) returns setof text language sql stable security definer set search_path = public as $$
  with r as materialized (select x->>'id' id, coalesce(d.data->>'trainer', (select s.data->>'trainer' from doc s where s.col = 'sections' and s.id = d.id)) tr
      from doc d, lateral jsonb_array_elements(d.data->'rows') x where d.col in ('sections', 'gsec')),
    me as materialized (select me_role() rl, my_legacy() lg),
    mine as materialized (select distinct r.id from r, me where r.tr = me.lg)
  select q.id from (select d.id from doc d where d.col = 'tacc' union select r.id from r) q, me
  where q.id ~ '^[0-9]{6,12}$'
    and (coalesce(me.rl in ('admin', 'head'), false) or (coalesce(me.rl = 'trainer', false) and q.id in (select id from mine)))
    and (not coalesce(p_mine, false) or q.id in (select id from mine)) $$;

-- البحث: تُصفّى الأسماء والحالات أولاً، ثم تُبنى بطاقات النتائج المعروضة وحدها (كانت تُبنى لكل متدربي الكلية)
create or replace function acct_find(p_q text default '', p_f text default '', p_mine boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare q text := acct_norm(p_q); dg text := regexp_replace(q, '[\s+-]', '', 'g'); out jsonb; txt boolean := q <> '' and strpos(q, '@') = 0 and dg !~ '^[0-9]+$';
begin
  if me_role() is null or me_role() = 'viewer' then raise exception 'لا تملك صلاحية البحث في الحسابات.' using errcode = '42501'; end if;
  if length(q) < 2 and coalesce(p_f, '') = '' then return jsonb_build_object('n', 0, 'rows', '[]'::jsonb); end if;
  with s as materialized (
    select i, acct_norm(acct_name(i)) nm from acct_scope(p_mine) i left join trainee t on t.id = i left join trainee_account a on a.trainee_id = i
    where (q = '' or txt or (dg ~ '^[0-9]+$' and (i like '%' || dg || '%' or (length(dg) >= 7 and regexp_replace(coalesce(t.mobile, ''), '\D', '', 'g') like '%' || regexp_replace(dg, '^(00966|966|0)', ''))))
        or (strpos(q, '@') > 0 and (q = i || '@tvtc.edu.sa' or q = lower(btrim(coalesce(t.email, ''))))))
      and case coalesce(p_f, '') when '' then true when 'all' then a.trainee_id is not null
        when 'active' then a.st is distinct from 'disabled' and a.last_login is not null when 'inactive' then a.trainee_id is not null and (a.st = 'disabled' or a.last_login is null)
        when 'none' then a.trainee_id is null when 'temp' then coalesce(a.temp, false) else false end),
  h as (select i, nm from s where not txt or not exists (select 1 from regexp_split_to_table(q, ' ') w where strpos(nm, w) = 0))
  select jsonb_build_object('n', (select count(*) from h), 'rows', coalesce((select jsonb_agg(acct_card(i) order by nm, i) from (select i, nm from h order by nm, i limit 200) z), '[]'::jsonb)) into out;
  return out;
end $$;

-- متابعة التحضير: لا يُعاد الحساب لكل الشعب ما دامت الكشوف والتقويم لم تتغير خلال الدقيقة نفسها
create table if not exists att_sync_state (term text primary key, sig text not null, n int not null);
alter table att_sync_state enable row level security; revoke all on att_sync_state from public, anon, authenticated;
create or replace function att_sync_sig(p_term text) returns text language sql stable security definer set search_path = public as $$
  select concat_ws('|', to_char(now(), 'YYYYMMDDHH24MI'),
    (select count(*) || ':' || max(updated_at) from doc where col in ('sections', 'marks')), (select updated_at from doc where col = 'meta' and id = 'calendar'),
    (select count(*) || ':' || max(last_at) || ':' || count(*) filter (where status = 'open') from att_alert where term = p_term)) $$;
revoke execute on function att_sync_sig(text) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION public.att_sync(p_crn text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare a text := term_active_id(); n int; sg text;
begin
  if a is null then return 0; end if;
  -- البصمة: آخر تغيير في الشعب والكشوف والتقويم والتنبيهات، والدقيقة الحالية (لأن انتهاء المحاضرة يغيّر حالتها)
  if p_crn is null then
    sg := att_sync_sig(a);
    select s.n into n from att_sync_state s where s.term = a and s.sig = sg; if found then return n; end if;
  end if;
  perform pg_advisory_xact_lock(hashtext('haader.att_sync'));
  if p_crn is null then select s.n into n from att_sync_state s where s.term = a and s.sig = sg; if found then return n; end if; end if;
  create temp table if not exists att_tmp (crn text, course text, date_h text, serial int, day text, week text, event text, n_all int, n_miss int, n_pres int, n_abs int, n_oth int, state text) on commit drop;
  truncate att_tmp; insert into att_tmp select * from att_days(p_crn);
  insert into att_alert as x (term, crn, date_h, serial, week, day, course, state, n_all, n_miss, n_pres, n_abs, n_oth)
    select a, crn, date_h, serial, week, day, course, state, n_all, n_miss, n_pres, n_abs, n_oth from att_tmp where state in ('none', 'part')
  on conflict (term, crn, date_h) do update set state = excluded.state, n_all = excluded.n_all, n_miss = excluded.n_miss, n_pres = excluded.n_pres, n_abs = excluded.n_abs, n_oth = excluded.n_oth,
      week = excluded.week, serial = excluded.serial, day = excluded.day, course = excluded.course,
      last_at = now(), status = 'open', reopened = x.reopened + (x.status <> 'open')::int, seen_at = case when x.status = 'open' then x.seen_at end, closed_at = null, closed_by = null, closed_why = null
    where (x.status, x.state, x.n_all, x.n_miss, x.n_pres, x.n_abs, x.n_oth, x.week) is distinct from ('open', excluded.state, excluded.n_all, excluded.n_miss, excluded.n_pres, excluded.n_abs, excluded.n_oth, excluded.week);
  update att_alert x set status = case when t.state = 'done' then 'done' else 'void' end, closed_at = now(), last_at = now(),
      n_all = coalesce(t.n_all, x.n_all), n_miss = case when t.state = 'done' then 0 else x.n_miss end, n_pres = coalesce(t.n_pres, x.n_pres), n_abs = coalesce(t.n_abs, x.n_abs), n_oth = coalesce(t.n_oth, x.n_oth),
      closed_why = case when t.state = 'done' then 'اكتمل التحضير' when t.state = 'off' then 'أصبح اليوم بلا تدريب في التقويم' when t.state = 'wait' then 'لم ينته موعد المحاضرة' else 'لم يعد التاريخ في جدول الشعبة' end,
      closed_by = case when t.state = 'done' then coalesce((select l.by_name from att_log l where l.term = a and l.crn = x.crn and l.date_h = x.date_h and l.n_saved > 0 order by l.at desc limit 1),
        (select u.name from doc m join app_user u on u.id = m.updated_by where m.col = 'marks' and m.id = x.crn)) end
    from (select y.term, y.crn, y.date_h, z.state, z.n_all, z.n_pres, z.n_abs, z.n_oth from att_alert y left join att_tmp z on z.crn = y.crn and z.date_h = y.date_h
          where y.term = a and y.status = 'open' and (p_crn is null or y.crn = p_crn)) t
    where x.term = t.term and x.crn = t.crn and x.date_h = t.date_h and coalesce(t.state, 'x') not in ('none', 'part');
  select count(*) into n from att_alert where term = a and status = 'open';
  if p_crn is null then insert into att_sync_state values (a, att_sync_sig(a), n) on conflict (term) do update set sig = excluded.sig, n = excluded.n; end if;
  return n;
end $function$;

-- 4) فهارس: البحث عن شعب المتدرب، وعن حساب المتدرب من جلسته
create index if not exists doc_rows_gin on doc using gin ((data->'rows') jsonb_path_ops) where col in ('sections', 'gsec');
create index if not exists trainee_account_user_idx on trainee_account (user_id);
analyze doc; analyze trainee_account;
