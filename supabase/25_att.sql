-- ====================================================================
-- منصة حاضر — متابعة التحضير غير المكتمل واستكماله
--
-- الاكتشاف: تواريخ كل شعبة (من جدولها) ∩ التقويم التدريبي، مقابل الكشف المحفوظ. الإجازات والأيام غير التدريبية
--   والمنسحبون خارج الحساب، بقواعد المنصة نفسها (H.dateState).
-- الحفظ: att_save يكتب لمن لم تُسجَّل حالته فقط، والفحص داخل المعاملة لا في المتصفح. تعديل حالة مسجلة يحتاج
--   طلباً صريحاً (p_over) ومعه الحالة التي رآها المدرب، فإن تغيّرت بعد ذلك لا تُستبدل.
-- التحقق: att_verify في طلب مستقل يعيد قراءة المحفوظ، وعليه وحده تُبنى حالة العملية.
-- لا يحذف شيئاً. المتدرب لا يتكرر في اليوم والشعبة لأن الكشف مفهرس بالرقم والتاريخ.
-- ====================================================================
create table if not exists att_log (
  id text primary key, term text, at timestamptz not null default now(), done_at timestamptz,
  by_uid uuid, by_legacy text, by_name text,
  crn text not null, course text, date_h text not null, serial int, week text,
  kind text not null check (kind in ('all_p', 'all_a', 'sel', 'one', 'edit')), over boolean not null default false,
  status text not null default 'running' check (status in ('running', 'ok', 'partial', 'fail')),
  n_target int not null default 0, n_saved int not null default 0, n_kept int not null default 0, n_fail int not null default 0,
  lines jsonb not null default '[]'::jsonb
);
create index if not exists att_log_idx on att_log (term, at desc);
create table if not exists att_alert (
  term text not null, crn text not null, date_h text not null, serial int, week text, day text, course text,
  state text not null, n_all int, n_miss int, n_pres int, n_abs int, n_oth int,
  status text not null default 'open' check (status in ('open', 'done', 'void')),
  first_at timestamptz not null default now(), last_at timestamptz not null default now(), reopened int not null default 0,
  seen_at timestamptz, closed_at timestamptz, closed_by text, closed_why text,
  primary key (term, crn, date_h)
);
alter table att_log enable row level security; alter table att_alert enable row level security;
revoke all on att_log, att_alert from anon, authenticated;

-- الشعبة لمدربها وحده. والشعبة بلا مدرب لمسؤول المنصة حتى تُربط
create or replace function att_may(p_crn text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(me_role() is not null and me_role() <> 'viewer' and my_legacy() is not null and exists (select 1 from doc where col = 'sections' and id = p_crn)
    and case when exists (select 1 from doc a where a.col = 'accounts' and a.id = doc_owner_of(p_crn)) then doc_owner_of(p_crn) = my_legacy() else me_role() = 'admin' end, false)
$$;
create or replace function att_see(p_crn text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(me_role() in ('admin', 'head', 'viewer') or (me_role() is not null and doc_owner_of(p_crn) = my_legacy()), false)
$$;
-- تعديل حالة مسجلة في يوم سابق: الصلاحية القائمة «تعديل الأيام السابقة» نفسها
create or replace function att_can_past() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(me_role() = 'admin' or (select (data->'perms'->>'past')::boolean from doc where col = 'accounts' and id = my_legacy()), false)
$$;
create or replace function att_holiday(p text) returns boolean language sql immutable as $$
  select coalesce(p in ('إج', 'إجازة اليوم الوطني', 'إجازة إضافية', 'إجازة الخريف', 'الاختبارات النهائية'), false) $$;

-- المتدربون الفعليون في كل شعبة وحالة كل منهم في كل تاريخ من جدولها
create or replace function att_cells(p_crn text default null) returns table (crn text, date_h text, tid text, name text, code text, active boolean)
language sql stable security definer set search_path = public as $$
  with sec as (select d.id, d.data from doc d where d.col = 'sections' and (p_crn is null or d.id = p_crn)),
  src as (select id, data from sec union select d.id, d.data from doc d join sec s on d.id = s.data->>'pair' where d.col = 'sections' and s.data->>'kind' = 'عملي'),
  cell as (select s.id, r->>'id' tid, r->>'name' nm, x.d, coalesce(k.data->'m'->(r->>'id')->>dreq_dk(x.d), '') c
    from src s cross join lateral jsonb_array_elements(coalesce(s.data->'rows', '[]'::jsonb)) r
    cross join lateral jsonb_array_elements_text(coalesce(s.data->'dates', '[]'::jsonb)) x(d)
    left join doc k on k.col = 'marks' and k.id = s.id),
  wd as (select distinct id, tid from cell where c = 'سحب')
  select c.id, c.d, c.tid, c.nm, c.c,
    coalesce(c.nm, '') <> '' and c.nm not like '%تم سحبه%' and not exists (select 1 from wd where wd.id = c.id and wd.tid = c.tid)
      and not (s.data->>'kind' = 'عملي' and exists (select 1 from wd where wd.id = s.data->>'pair' and wd.tid = c.tid))
  from cell c join sec s on s.id = c.id
$$;

-- حالة كل يوم في كل شعبة: off لا تدريب، wait لم ينته، none لم يُحضَّر، part جزئي، done مكتمل
create or replace function att_days(p_crn text default null) returns table (crn text, course text, date_h text, serial int, day text, week text, event text,
  n_all int, n_miss int, n_pres int, n_abs int, n_oth int, state text)
language sql stable security definer set search_path = public as $$
  with cal as (select (r->>0)::int s, r->>1 h, r->>2 dy, r->>3 wk, coalesce(r->>4, '') ev, r->>5 = 'نعم' tr from doc d, jsonb_array_elements(d.data->'rows') r where d.col = 'meta' and d.id = 'calendar'),
  g as (select c.crn, c.date_h, bool_or(att_holiday(c.code)) hol, count(*) filter (where c.active)::int n,
      count(*) filter (where c.active and c.code = '')::int miss, count(*) filter (where c.active and c.code in ('ح', 'ث'))::int p, count(*) filter (where c.active and c.code = 'غ')::int a
    from att_cells(p_crn) c group by 1, 2),
  t as (select dreq_today_serial() d, extract(hour from now() at time zone 'Asia/Riyadh')::int * 60 + extract(minute from now() at time zone 'Asia/Riyadh')::int m)
  select g.crn, coalesce(s.data->>'course', s.data->>'title', ''), g.date_h, cal.s, cal.dy, cal.wk, cal.ev, g.n, g.miss, g.p, g.a, g.n - g.miss - g.p - g.a,
    case when not cal.tr or g.hol then 'off' when g.n = 0 then 'off'
      when g.miss = 0 then 'done'
      when cal.s > t.d or (cal.s = t.d and t.m < coalesce((select max(split_part(x->>'start', ':', 1)::int * 60 + split_part(x->>'start', ':', 2)::int + coalesce((x->>'dur')::int, 0))
          from jsonb_array_elements(coalesce(s.data->'meets', '[]'::jsonb)) x where x->>'day' = cal.dy), 1440)) then 'wait'
      when g.miss = g.n then 'none' else 'part' end
  from g join doc s on s.col = 'sections' and s.id = g.crn join cal on cal.h = g.date_h cross join t
$$;

-- تحديث التنبيهات: صف واحد لكل شعبة ويوم فلا يتكرر، ويُغلق حين يكتمل، ويبقى في السجل
create or replace function att_sync(p_crn text default null) returns int
language plpgsql security definer set search_path = public as $$
declare a text := term_active_id(); n int;
begin
  if a is null then return 0; end if;
  perform pg_advisory_xact_lock(hashtext('haader.att_sync'));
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
  return n;
end $$;

create or replace function att_alerts(p_term text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a text := coalesce(nullif(p_term, ''), term_active_id());
begin
  if me_role() is null then raise exception 'انتهت الجلسة. سجّل الدخول من جديد.' using errcode = '42501'; end if;
  if a = term_active_id() then perform att_sync(); end if;
  return jsonb_build_object('term', a, 'at', now(), 'rows', coalesce((select jsonb_agg(to_jsonb(x) || jsonb_build_object('may', att_may(x.crn)) order by x.status = 'open' desc, x.serial desc, x.crn)
    from (select * from att_alert z where z.term = a and att_see(z.crn) order by z.status = 'open' desc, z.last_at desc limit 500) x), '[]'::jsonb));
end $$;
create or replace function att_seen(p_keys text[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update att_alert set seen_at = now() where term = term_active_id() and status = 'open' and seen_at is null and crn || '|' || date_h = any (p_keys) and att_may(crn);
  get diagnostics n = row_count; return n;
end $$;

-- الحفظ. p_set: {الرقم: ح أو غ}. p_seen: الحالة التي رآها المدرب لمن يريد تعديله (مع p_over فقط)
create or replace function att_save(p_id text, p_crn text, p_date text, p_set jsonb, p_kind text default 'sel', p_over boolean default false, p_seen jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  sec jsonb; cal jsonb; mk jsonb; k text; v text; old text; nm text; who text; act boolean; res text; dk text; a text := term_active_id(); past boolean;
  patch jsonb := '{}'::jsonb; ln jsonb := '[]'::jsonb; au jsonb := '[]'::jsonb; ex text[] := '{}'; sv int := 0; kp int := 0; fl int := 0;
begin
  if me_role() is null then raise exception 'انتهت الجلسة. سجّل الدخول من جديد.' using errcode = '42501'; end if;
  if coalesce(p_id, '') !~ '^[A-Za-z0-9_-]{8,60}$' then raise exception 'رقم العملية غير صحيح' using errcode = 'P0001'; end if;
  if exists (select 1 from att_log where id = p_id and by_uid = auth.uid()) then return jsonb_build_object('id', p_id, 'again', true); end if;
  if not att_may(p_crn) then raise exception 'الشعبة % غير مسندة إليك', p_crn using errcode = '42501'; end if;
  if a is null then raise exception 'لا يوجد فصل تدريبي نشط' using errcode = '42501'; end if;
  if coalesce(req_term(), a) <> a then raise exception 'تغيّر الفصل النشط بعد فتح هذه الصفحة. حدّث الصفحة ثم أعد المحاولة' using errcode = '42501'; end if;
  if jsonb_typeof(p_set) is distinct from 'object' or p_set = '{}'::jsonb then raise exception 'حدد حالة متدرب واحد على الأقل' using errcode = 'P0001'; end if;
  select data into sec from doc where col = 'sections' and id = p_crn;
  if sec->>'state' = 'مغلقة' then raise exception 'الشعبة % مغلقة، فلا يُعدَّل فيها التحضير', p_crn using errcode = '42501'; end if;
  select r into cal from doc d, jsonb_array_elements(d.data->'rows') r where d.col = 'meta' and d.id = 'calendar' and r->>1 = p_date limit 1;
  if cal is null then raise exception 'التاريخ % غير موجود في التقويم التدريبي', p_date using errcode = 'P0001'; end if;
  if cal->>5 is distinct from 'نعم' then raise exception 'لا تدريب في % (%)', p_date, coalesce(nullif(cal->>4, ''), 'يوم غير تدريبي') using errcode = 'P0001'; end if;
  if not coalesce(sec->'dates' ? p_date, false) then raise exception 'لا تدريب للشعبة % في %', p_crn, p_date using errcode = 'P0001'; end if;
  if (cal->>0)::int > dreq_today_serial() then raise exception 'لم يحن يوم % بعد', p_date using errcode = 'P0001'; end if;
  past := (cal->>0)::int < dreq_today_serial();
  if p_over and past and not att_can_past() then raise exception 'تعديل حالة مسجلة في يوم سابق يحتاج صلاحية «تعديل الأيام السابقة» من مسؤول المنصة' using errcode = '42501'; end if;

  insert into doc (col, id, data) values ('marks', p_crn, '{"m":{}}'::jsonb) on conflict (col, id) do nothing;
  select data into mk from doc where col = 'marks' and id = p_crn for update;   -- يمنع كتابة جهازين في الوقت نفسه
  if exists (select 1 from att_cells(p_crn) c where c.date_h = p_date and att_holiday(c.code)) then raise exception 'اليوم % مسجل إجازة في كشف الشعبة', p_date using errcode = 'P0001'; end if;
  dk := dreq_dk(p_date); select name into who from app_user where id = auth.uid();
  for k, v in select key, value from jsonb_each_text(p_set) loop
    nm := null; act := false; old := '';
    select c.name, c.active, c.code into nm, act, old from att_cells(p_crn) c where c.date_h = p_date and c.tid = k limit 1;
    if nm is null then res := 'unknown';
    elsif coalesce(v, '') not in ('ح', 'غ') then res := 'bad';
    elsif not act then res := 'inactive';
    elsif old = v then res := 'same';
    elsif old = '' then res := 'saved';
    elsif not p_over then res := 'kept';
    elsif old in ('سحب', 'أعيد من الحرمان', 'ث', 'ملغ') then res := 'locked';
    elsif coalesce(p_seen->>k, '') <> old then res := 'changed';
    else res := 'saved'; if old = 'س' then ex := ex || k; end if; end if;
    if res = 'saved' then
      sv := sv + 1; patch := patch || jsonb_build_object(k, jsonb_build_object(dk, v));
      au := au || jsonb_build_array(jsonb_build_array(dreq_iso(), p_crn, k, nm, p_date, old, v, case when p_kind in ('all_p', 'all_a') then 'تحضير جماعي' else 'استكمال التحضير' end, coalesce(who, '')));
    elsif res in ('same', 'kept', 'changed', 'locked') then kp := kp + 1; else fl := fl + 1; end if;
    ln := ln || jsonb_build_array(jsonb_build_object('id', k, 'name', coalesce(nm, ''), 'old', coalesce(old, ''), 'new', v, 'res', res));
  end loop;

  if sv > 0 then
    perform set_config('haader.sys', '1', true);
    update doc set data = jsonb_deep_merge(data, jsonb_build_object('m', patch)) where col = 'marks' and id = p_crn;
    if cardinality(ex) > 0 then   -- الاستئذان الملغى بالتعديل يُرفع من سجل الاستئذان كما في التعديل اليدوي، والحالة السابقة في سجل العملية
      update doc set data = jsonb_set(data, '{rows}', coalesce((select jsonb_agg(r) from jsonb_array_elements(data->'rows') r where not (r->>'crn' = p_crn and r->>'date' = p_date and r->>'id' = any (ex))), '[]'::jsonb))
        where col = 'meta' and id = 'excuses' and jsonb_typeof(data->'rows') = 'array';
    end if;
    insert into doc (col, id, data) values ('meta', 'lectures', jsonb_build_object('l', jsonb_build_object(p_crn || '_' || dk, jsonb_build_object('at', dreq_iso(), 'by', my_legacy()))))
      on conflict (col, id) do update set data = case when doc.data->'l' ? (p_crn || '_' || dk) then doc.data else jsonb_deep_merge(doc.data, excluded.data) end;
    perform set_config('haader.sys', '', true);
    perform dreq_meta_audit(au);
  end if;
  insert into att_log (id, term, by_uid, by_legacy, by_name, crn, course, date_h, serial, week, kind, over, n_target, n_saved, n_kept, n_fail, lines)
    values (p_id, a, auth.uid(), my_legacy(), who, p_crn, coalesce(sec->>'course', sec->>'title', ''), p_date, (cal->>0)::int, cal->>3,
      case when p_kind in ('all_p', 'all_a', 'sel', 'one', 'edit') then p_kind else 'sel' end, p_over, jsonb_array_length(ln), sv, kp, fl, ln);
  return jsonb_build_object('id', p_id, 'again', false);
end $$;

-- التحقق: طلب مستقل بعد الحفظ يقرأ الكشف من القاعدة ويقارنه بما طُلب
create or replace function att_verify(p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare g att_log; mk jsonb; l jsonb; now_c text; out jsonb := '[]'::jsonb; ok int := 0; bad int := 0; dk text;
begin
  select * into g from att_log where id = p_id and (by_uid = auth.uid() or me_role() = 'admin');
  if g.id is null then raise exception 'لم تُسجَّل هذه العملية، فلم يُحفظ شيء. أعد المحاولة' using errcode = 'P0001'; end if;
  if g.term is distinct from term_active_id() then raise exception 'العملية من فصل سابق' using errcode = 'P0001'; end if;
  select data into mk from doc where col = 'marks' and id = g.crn; dk := dreq_dk(g.date_h);
  for l in select x from jsonb_array_elements(g.lines) x loop
    now_c := coalesce(mk->'m'->(l->>'id')->>dk, '');
    if l->>'res' in ('saved', 'lost') then
      if now_c = l->>'new' then ok := ok + 1; l := l || '{"res":"saved"}'; else bad := bad + 1; l := l || '{"res":"lost"}'; end if;
    end if;
    out := out || jsonb_build_array(l || jsonb_build_object('now', now_c));
  end loop;
  update att_log set lines = out, done_at = coalesce(done_at, now()), n_saved = ok, n_fail = (select count(*) from jsonb_array_elements(out) x where x->>'res' in ('lost', 'bad', 'unknown', 'inactive')),
    status = case when bad = 0 and not exists (select 1 from jsonb_array_elements(out) x where x->>'res' not in ('saved', 'same')) then 'ok' when ok > 0 then 'partial' else 'fail' end
    where id = p_id returning * into g;
  perform att_sync(g.crn);
  return to_jsonb(g) || jsonb_build_object('day', (select to_jsonb(d) from att_days(g.crn) d where d.date_h = g.date_h),
    'codes', (select jsonb_object_agg(c.tid, c.code) from att_cells(g.crn) c where c.date_h = g.date_h));
end $$;

create or replace function att_log_list(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if me_role() is null then raise exception 'انتهت الجلسة. سجّل الدخول من جديد.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.at desc) from (select * from att_log g
    where g.term = coalesce(nullif(p->>'term', ''), term_active_id()) and (att_see(g.crn) or g.by_uid = auth.uid())
      and (coalesce(p->>'crn', '') = '' or g.crn = p->>'crn') and (coalesce(p->>'date', '') = '' or g.date_h = p->>'date')
    order by g.at desc limit 300) x), '[]'::jsonb);
end $$;

do $$ declare f text; begin
  foreach f in array array['att_may(text)', 'att_see(text)', 'att_can_past()', 'att_cells(text)', 'att_days(text)', 'att_sync(text)', 'att_alerts(text)', 'att_seen(text[])', 'att_save(text, text, text, jsonb, text, boolean, jsonb)', 'att_verify(text)', 'att_log_list(jsonb)'] loop
    execute 'revoke all on function ' || f || ' from public, anon, authenticated';
  end loop;
  foreach f in array array['att_alerts(text)', 'att_seen(text[])', 'att_save(text, text, text, jsonb, text, boolean, jsonb)', 'att_verify(text)', 'att_log_list(jsonb)'] loop
    execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $$;

-- فحص كل ساعة في وقت الدوام، فيُسجَّل التنبيه ولو لم يفتح أحد المنصة
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('haader-att-sync', '7 4-19 * * *', 'select public.att_sync()');
  end if;
end $$;
