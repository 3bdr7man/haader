-- =====================================================================
-- منصة حاضر — 18: طلبات رفع الحرمان (المرحلة الأولى)
--
-- الوثائق:
--   dreq/<رقم الطلب>  الطلب كاملاً: المتدرب والشعبة والسبب والعدد والتواريخ، ولقطة سجل الغياب
--                     وقت التقديم، والمرفقات، والحالة، وقرار المدرب، وقرار الإعادة، والسجل.
--   dlist/<الشعبة>    دخول المتدربين «قائمة المحرومين دون معالجة» وخروجهم منها.
--   meta/dreqcfg      الإعدادات (الأعذار، المهلة، عدد أيام القائمة، حدود المرفقات، رابط التواصل).
--   dreq_file         المرفقات (جدول مستقل لا يُقرأ إلا عبر الدوال).
--
-- القواعد:
--   - لا يُكتب في dreq و dlist إلا من دوال هذا الملف (زناد يرفض أي كتابة مباشرة، حتى من المسؤول).
--   - عدد الغيابات يُحسب على الخادم من كشف الشعبة بقواعد المنصة نفسها: «غ»، والتأخير بأكثر من
--     حد التأخير (lateLimit)، ولا يُقبل طلب يزيد عدده على المسجل أو يحدد تاريخاً ليس غياباً مسجلاً.
--   - قبول المدرب يعتمد العذر فقط ولا يمس الكشف. الإعادة من الحرمان قرار مستقل لمدرب الشعبة وحده،
--     بمرجع نظامي إلزامي، ويُسجَّل في قائمة المعادين وفي سجل مرات الإعادة.
--   - القراءة: المدرب طلبات شعبه، ورئيس القسم والمسؤول والاطلاع كل الطلبات (سياسات doc القائمة).
--     المرفقات: المتدرب صاحبها، ومدرب الشعبة، ورئيس القسم، والمسؤول؛ وكل اطلاع عليها يُسجَّل.
-- =====================================================================

-- ---------- المرفقات ----------
create table if not exists dreq_file (
  id    uuid primary key default gen_random_uuid(),
  tid   text not null,                 -- الرقم التدريبي لصاحب المرفق
  req   text,                          -- رقم الطلب بعد الإرسال (فارغ قبله)
  name  text not null,
  type  text not null,
  size  int  not null,
  sha   text not null,
  data  bytea not null,
  at    timestamptz not null default now()
);
create index if not exists dreq_file_tid_idx on dreq_file(tid);
create index if not exists dreq_file_req_idx on dreq_file(req);
alter table dreq_file enable row level security;
revoke all on dreq_file from anon, authenticated;

-- ---------- أدوات ----------
create or replace function dreq_dk(p_d text) returns text
language sql immutable as $$ select 'd' || substr(p_d, 7, 4) || substr(p_d, 4, 2) || substr(p_d, 1, 2) $$;

create or replace function dreq_iso() returns text
language sql stable as $$ select to_char(clock_timestamp() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') $$;

create or replace function dreq_today_serial() returns int
language sql stable as $$ select ((clock_timestamp() at time zone 'Asia/Riyadh')::date - date '1899-12-30')::int $$;

create or replace function dreq_hijri_today() returns text
language sql stable security definer set search_path = public as $$
  select r->>1 from doc d, jsonb_array_elements(d.data->'rows') r
  where d.col = 'meta' and d.id = 'calendar' and (r->>0)::int = dreq_today_serial() limit 1
$$;

-- أيام التدريب بعد تاريخ هجري حتى اليوم (الإجازات والأيام غير التدريبية في التقويم لا تُحسب)
create or replace function dreq_training_days_after(p_hijri text) returns int
language sql stable security definer set search_path = public as $$
  with cal as (select (r->>0)::int s, r->>1 h, r->>5 tr from doc d, jsonb_array_elements(d.data->'rows') r where d.col = 'meta' and d.id = 'calendar'),
       b as (select s from cal where h = p_hijri limit 1)
  select coalesce((select count(*)::int from cal, b where cal.s > b.s and cal.s <= dreq_today_serial() and cal.tr = 'نعم'), 0)
$$;

create or replace function dreq_cfg() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'reasons', jsonb_build_array('مراجعة المستشفى أو المركز الصحي', 'التنويم في المستشفى', 'موعد طبي أو مراجعة صحية', 'ظرف صحي طارئ',
      'وفاة أحد الأقارب', 'مرافقة مريض من أفراد الأسرة', 'حادث مروري', 'مراجعة جهة حكومية رسمية', 'ظروف قهرية أو طارئة', 'أسباب أخرى'),
    'other', 'أسباب أخرى', 'deadline', 7, 'unresolvedDays', 14, 'maxFiles', 5, 'maxMB', 5, 'maxCount', 7,
    'tg', 'https://t.me/gbgab')
  || coalesce((select data from doc where col = 'meta' and id = 'dreqcfg'), '{}'::jsonb)
$$;

create or replace function dreq_name(p_uid uuid) returns text
language sql stable security definer set search_path = public as $$ select coalesce((select name from app_user where id = p_uid), '') $$;

-- حالة المتدرب في الشعبة محسوبة من الكشف بقواعد المنصة (H.stat)
create or replace function dreq_sec_stat(p_crn text, p_tid text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  sec jsonb; rr jsonb; m jsonb; ps jsonb; pm jsonb; st jsonb;
  ll int; warn int; dep int; d text; c text; n int := 0; ab jsonb := '[]'::jsonb; codes jsonb := '{}'::jsonb;
  dep_d text; first_w text; wd boolean := false; rw boolean; rec int := 0;
begin
  select data into sec from doc where col = 'sections' and id = p_crn;
  if sec is null then return null; end if;
  select x into rr from jsonb_array_elements(sec->'rows') x where x->>'id' = p_tid limit 1;
  if rr is null then return null; end if;
  m := coalesce((select data->'m'->p_tid from doc where col = 'marks' and id = p_crn), '{}'::jsonb);
  st := coalesce((select data from doc where col = 'meta' and id = 'settings'), '{}'::jsonb);
  ll := coalesce((st->>'lateLimit')::int, 15);
  if sec->>'kind' = 'عملي' then warn := coalesce((st->>'warnP')::int, 8); dep := coalesce((st->>'depP')::int, 10);
  else warn := coalesce((st->>'warnT')::int, 4); dep := coalesce((st->>'depT')::int, 5); end if;
  for d in select jsonb_array_elements_text(coalesce(sec->'dates', '[]'::jsonb)) loop
    c := coalesce(m->>dreq_dk(d), '');
    if c <> '' then rec := rec + 1; codes := codes || jsonb_build_object(d, c); end if;
    if c = 'غ' or (c ~ '^م[0-9]+$' and substr(c, 2)::int > ll) then
      n := n + 1; ab := ab || to_jsonb(d);
      if n = dep and dep_d is null then dep_d := d; end if;
    end if;
    if c = 'سحب' then wd := true; if first_w is null then first_w := d; end if; end if;
  end loop;
  -- العملي: الانسحاب في الشعبة النظرية القرينة يسري عليه
  if not wd and sec->>'kind' = 'عملي' and coalesce(sec->>'pair', '') <> '' then
    select data into ps from doc where col = 'sections' and id = sec->>'pair';
    if ps is not null and ps->'rows' @> jsonb_build_array(jsonb_build_object('id', p_tid)) then
      pm := coalesce((select data->'m'->p_tid from doc where col = 'marks' and id = sec->>'pair'), '{}'::jsonb);
      for d in select jsonb_array_elements_text(coalesce(ps->'dates', '[]'::jsonb)) loop
        if pm->>dreq_dk(d) = 'سحب' then wd := true; if first_w is null then first_w := d; end if; exit; end if;
      end loop;
    end if;
  end if;
  rw := coalesce(rr->>'name', '') like '%تم سحبه%';
  return jsonb_build_object(
    'crn', p_crn, 'course', coalesce(sec->>'course', sec->>'title', ''), 'kind', coalesce(sec->>'kind', ''),
    'trainer', sec->>'trainer', 'trainerName', coalesce((select a.data->>'name' from doc a where a.col = 'accounts' and a.id = sec->>'trainer'), ''),
    'name', rr->>'name', 'abs', ab, 'absent', n, 'warn', warn, 'dep', dep, 'lateLimit', ll, 'recorded', rec,
    'wd', wd, 'real', rw, 'deprived', (not rw) and (n >= dep or wd),
    'depDate', coalesce(dep_d, first_w),
    'reinst', exists (select 1 from doc r, jsonb_array_elements(r.data->'rows') x where r.col = 'meta' and r.id = 'reinstated' and x->>'crn' = p_crn and x->>'id' = p_tid));
end $$;

-- كتابة نظامية في dreq و dlist (تتجاوز زناد المنع)
create or replace function dreq_put(p_col text, p_id text, p_data jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('haader.dreq', '1', true);
  perform set_config('haader.sys', '1', true);
  insert into doc (col, id, data) values (p_col, p_id, p_data)
    on conflict (col, id) do update set data = excluded.data;
  perform set_config('haader.sys', '', true);
  perform set_config('haader.dreq', '', true);
end $$;

create or replace function dreq_log(p_d jsonb, p_act text, p_by text, p_det text) returns jsonb
language sql stable as $$
  select jsonb_set(p_d, '{log}', coalesce(p_d->'log', '[]'::jsonb) || jsonb_build_array(jsonb_build_array(dreq_iso(), p_act, p_by, coalesce(p_det, ''))))
$$;

-- زناد المنع: لا كتابة ولا حذف مباشر في dreq و dlist
create or replace function dreq_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('haader.dreq', true), '') <> '1' then
    raise exception 'طلبات رفع الحرمان تُدار من خدمتها فقط، ولا تُعدَّل مباشرة.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists a3_dreq_guard on doc;
drop trigger if exists a3_dreq_guard_new on doc;
drop trigger if exists a3_dreq_guard_old on doc;
create trigger a3_dreq_guard_new before insert or update on doc
  for each row when (new.col in ('dreq', 'dlist')) execute function dreq_guard();
create trigger a3_dreq_guard_old before update or delete on doc
  for each row when (old.col in ('dreq', 'dlist')) execute function dreq_guard();
revoke execute on function dreq_guard() from public, anon, authenticated;

-- الحذف المباشر محمي أيضاً بالسياسة (إضافة dreq و dlist إلى ما لا يُحذف)
drop policy if exists doc_del on doc;
create policy doc_del on doc for delete to authenticated using (
  me_role() = 'admin' and col not in ('bviol', 'bcase', 'warnlog', 'logins', 'glog', 'glogs', 'dreq', 'dlist') and col not like 'glog%');

-- هل المستخدم الحالي مدرب هذه الشعبة (أياً كان دوره، عدا الاطلاع)
create or replace function dreq_owner(p_crn text) returns boolean
language sql stable security definer set search_path = public as $$
  select me_role() is not null and me_role() <> 'viewer' and my_legacy() is not null and doc_owner_of(p_crn) = my_legacy()
$$;

create or replace function dreq_get(p_id text) returns jsonb
language sql stable security definer set search_path = public as $$ select data from doc where col = 'dreq' and id = p_id $$;

-- ما يراه المتدرب من طلبه (دون سجل الاطلاع الداخلي)
create or replace function dreq_public(p_d jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select (p_d - 'log' - 'snap' - 'seen') || jsonb_build_object(
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'type', f.type, 'size', f.size) order by f.at) from dreq_file f where f.req = p_d->>'id'), '[]'::jsonb),
    'log', coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(p_d->'log', '[]'::jsonb)) x where x->>1 not in ('فتح الطلب', 'اطلاع على مرفق')), '[]'::jsonb),
    'snap', jsonb_build_object('absent', p_d->'snap'->'absent', 'dep', p_d->'snap'->'dep'))
$$;

-- ---------- المتدرب: بياناته ----------
create or replace function dreq_mine() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t text := my_trainee(); secs jsonb := '[]'::jsonb; q record; s jsonb; cfg jsonb := dreq_cfg(); days int;
begin
  if t is null then raise exception 'ليس حساب متدرب نشطاً' using errcode = '42501'; end if;
  for q in select d.id from doc d where d.col = 'sections' and d.data->'rows' @> jsonb_build_array(jsonb_build_object('id', t)) order by coalesce((d.data->>'order')::int, 0), d.id loop
    s := dreq_sec_stat(q.id, t);
    if s is null or (s->>'real')::boolean then continue; end if;
    days := case when (s->>'deprived')::boolean and not (s->>'reinst')::boolean and s->>'depDate' is not null then dreq_training_days_after(s->>'depDate') end;
    secs := secs || jsonb_build_array((s - 'trainer') || jsonb_build_object('days', days,
      'unresolved', coalesce(days >= (cfg->>'unresolvedDays')::int, false)));
  end loop;
  return jsonb_build_object('id', t, 'cfg', cfg, 'sections', secs,
    'requests', coalesce((select jsonb_agg(dreq_public(d.data) order by d.data->>'at' desc) from doc d where d.col = 'dreq' and d.data->>'tid' = t), '[]'::jsonb),
    'drafts', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'type', f.type, 'size', f.size) order by f.at) from dreq_file f where f.tid = t and f.req is null), '[]'::jsonb));
end $$;

-- ---------- المرفقات ----------
create or replace function dreq_file_put(p_name text, p_type text, p_b64 text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare t text := my_trainee(); b bytea; cfg jsonb := dreq_cfg(); mx int; ty text := lower(coalesce(p_type, '')); ok boolean; nm text; r dreq_file%rowtype;
begin
  if t is null then raise exception 'رفع المرفقات للمتدرب صاحب الطلب.' using errcode = '42501'; end if;
  if (select count(*) from dreq_file where tid = t and req is null) >= 20 then
    raise exception 'لديك مرفقات كثيرة لم تُرسل بعد. احذف ما لا تحتاجه منها.' using errcode = 'P0001'; end if;
  begin b := decode(regexp_replace(coalesce(p_b64, ''), '\s', '', 'g'), 'base64');
  exception when others then raise exception 'الملف تالف أو غير مقروء.' using errcode = 'P0001'; end;
  mx := coalesce((cfg->>'maxMB')::int, 5) * 1048576;
  if b is null or length(b) < 64 then raise exception 'الملف فارغ أو تالف.' using errcode = 'P0001'; end if;
  if length(b) > mx then raise exception 'حجم الملف أكبر من % ميجابايت.', cfg->>'maxMB' using errcode = 'P0001'; end if;
  ok := case ty
    when 'application/pdf' then substr(b, 1, 5) = '\x255044462d'::bytea
    when 'image/jpeg' then substr(b, 1, 3) = '\xffd8ff'::bytea
    when 'image/png' then substr(b, 1, 8) = '\x89504e470d0a1a0a'::bytea
    when 'image/webp' then substr(b, 1, 4) = '\x52494646'::bytea and substr(b, 9, 4) = '\x57454250'::bytea
    else false end;
  if not ok then raise exception 'الصيغ المقبولة: PDF أو صورة (JPG أو PNG أو WEBP)، ويجب أن يطابق محتوى الملف صيغته.' using errcode = 'P0001'; end if;
  nm := left(regexp_replace(coalesce(nullif(trim(p_name), ''), 'مرفق'), '[\\/<>:"|?*[:cntrl:]]', '_', 'g'), 120);
  insert into dreq_file (tid, name, type, size, sha, data) values (t, nm, ty, length(b), encode(digest(b, 'sha256'), 'hex'), b) returning * into r;
  return jsonb_build_object('id', r.id, 'name', r.name, 'type', r.type, 'size', r.size);
end $$;

create or replace function dreq_file_del(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare t text := my_trainee();
begin
  if t is null then raise exception 'للمتدرب صاحب المرفق.' using errcode = '42501'; end if;
  delete from dreq_file where id = p_id and tid = t and req is null;
  if not found then raise exception 'لا يُحذف مرفق أُرسل مع طلب.' using errcode = 'P0001'; end if;
  return true;
end $$;

create or replace function dreq_file_get(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f dreq_file%rowtype; t text := my_trainee(); r text := me_role(); d jsonb; okk boolean := false;
begin
  select * into f from dreq_file where id = p_id;
  if not found then raise exception 'المرفق غير موجود.' using errcode = 'P0001'; end if;
  if t is not null then okk := f.tid = t;
  elsif r in ('admin', 'head') then okk := f.req is not null;
  elsif r is not null and r <> 'viewer' and f.req is not null then okk := dreq_owner((dreq_get(f.req))->>'crn');
  end if;
  if not okk then raise exception 'لا تملك صلاحية الاطلاع على هذا المرفق.' using errcode = '42501'; end if;
  if t is null and f.req is not null then
    d := dreq_get(f.req);
    perform dreq_put('dreq', f.req, dreq_log(d, 'اطلاع على مرفق', dreq_name(auth.uid()), f.name));
  end if;
  return jsonb_build_object('name', f.name, 'type', f.type, 'size', f.size, 'b64', encode(f.data, 'base64'));
end $$;

-- ---------- تقديم الطلب ----------
create or replace function dreq_submit(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t text := my_trainee(); cfg jsonb := dreq_cfg(); vcrn text := trim(coalesce(p->>'crn', ''));
  s jsonb; rsn text := trim(coalesce(p->>'reason', '')); oth text := trim(coalesce(p->>'other', ''));
  cnt int; dates jsonb := coalesce(p->'dates', '[]'::jsonb); files jsonb := coalesce(p->'files', '[]'::jsonb);
  bad text; nf int; rid text; iso text := dreq_iso(); d jsonb; x text;
begin
  if t is null then raise exception 'تقديم الطلب للمتدرب بحسابه في المنصة.' using errcode = '42501'; end if;
  s := dreq_sec_stat(vcrn, t);
  if s is null then raise exception 'لست مسجلاً في هذه الشعبة، فلا يمكن تقديم طلب لها.' using errcode = 'P0001'; end if;
  if (s->>'real')::boolean then raise exception 'سُحبت من هذه الشعبة، فلا يمكن تقديم طلب لها.' using errcode = 'P0001'; end if;
  if (s->>'absent')::int = 0 then raise exception 'لا غياب مسجلاً لك في هذه الشعبة، فلا يوجد ما يُطلب رفعه.' using errcode = 'P0001'; end if;
  if not (cfg->'reasons') ? rsn then raise exception 'اختر سبب الغياب من القائمة.' using errcode = 'P0001'; end if;
  if rsn = cfg->>'other' and char_length(oth) < 5 then raise exception 'وضّح سبب الغياب عند اختيار «%».', rsn using errcode = 'P0001'; end if;
  begin cnt := (p->>'count')::int; exception when others then cnt := null; end;
  if cnt is null or cnt < 1 or cnt > coalesce((cfg->>'maxCount')::int, 7) then
    raise exception 'عدد اللقاءات بين 1 و%.', coalesce((cfg->>'maxCount')::int, 7) using errcode = 'P0001'; end if;
  if cnt > (s->>'absent')::int then
    raise exception 'سجل الحضور يُظهر % غيابات فقط في هذه الشعبة.', s->>'absent' using errcode = 'P0001'; end if;
  if jsonb_typeof(dates) <> 'array' then raise exception 'تواريخ اللقاءات غير صالحة.' using errcode = 'P0001'; end if;
  if (select count(distinct v) from jsonb_array_elements_text(dates) v) <> jsonb_array_length(dates) then
    raise exception 'تواريخ اللقاءات مكررة.' using errcode = 'P0001'; end if;
  if jsonb_typeof(files) <> 'array' then raise exception 'المرفقات غير صالحة.' using errcode = 'P0001'; end if;
  if jsonb_array_length(dates) <> cnt then
    raise exception 'حدد % من تواريخ غيابك المسجلة بعدد اللقاءات الذي اخترته.', cnt using errcode = 'P0001'; end if;
  select v into bad from jsonb_array_elements_text(dates) v where not (s->'abs') ? v limit 1;
  if bad is not null then raise exception 'التاريخ % ليس غياباً مسجلاً لك في هذه الشعبة.', bad using errcode = 'P0001'; end if;
  nf := jsonb_array_length(files);
  if nf < 1 then raise exception 'أرفق شاهداً واحداً على الأقل يثبت سبب الغياب.' using errcode = 'P0001'; end if;
  if nf > (cfg->>'maxFiles')::int then raise exception 'الحد الأعلى للمرفقات %.', cfg->>'maxFiles' using errcode = 'P0001'; end if;
  if (select count(*) from dreq_file f where f.id::text in (select jsonb_array_elements_text(files)) and f.tid = t and f.req is null) <> nf then
    raise exception 'أحد المرفقات غير صالح أو أُرسل مع طلب سابق. أعد رفعه.' using errcode = 'P0001'; end if;
  if exists (select 1 from doc r where r.col = 'dreq' and r.data->>'tid' = t and r.data->>'crn' = vcrn
      and r.data->>'status' in ('new', 'review', 'docs', 'accepted')
      and exists (select 1 from jsonb_array_elements_text(r.data->'dates') a where dates ? a)) then
    raise exception 'لديك طلب مفتوح لهذه الشعبة يشمل بعض هذه التواريخ. تابعه من «طلباتي».' using errcode = 'P0001'; end if;

  rid := 'R' || to_char(clock_timestamp() at time zone 'Asia/Riyadh', 'YYMMDD') || '-' || vcrn || '-'
        || upper(substr(md5(gen_random_uuid()::text), 1, 4));
  d := jsonb_build_object('id', rid, 'crn', vcrn, 'tid', t, 'name', s->>'name', 'course', s->>'course', 'kind', s->>'kind',
    'trainer', s->>'trainer', 'trainerName', s->>'trainerName',
    'reason', rsn, 'other', case when rsn = cfg->>'other' then oth else '' end, 'count', cnt,
    'dates', (select jsonb_agg(v order by dreq_dk(v)) from jsonb_array_elements_text(dates) v),
    'match', case when cnt = (s->>'absent')::int then 'ok' else 'partial' end,
    'snap', jsonb_build_object('at', iso, 'absent', (s->'absent')::int, 'abs', s->'abs', 'dep', (s->'dep')::int, 'warn', (s->'warn')::int,
      'deprived', s->'deprived', 'depDate', s->'depDate', 'recorded', s->'recorded'),
    'status', 'new', 'at', iso, 'log', '[]'::jsonb);
  d := dreq_log(d, 'تقديم الطلب', s->>'name', cnt || ' لقاء — ' || rsn);
  perform dreq_put('dreq', rid, d);
  update dreq_file set req = rid where id::text in (select jsonb_array_elements_text(files)) and tid = t and req is null;
  insert into audit (by_name, act, crn, trainee_id, det) values (s->>'name', 'dreq-submit', vcrn, t, 'طلب رفع حرمان ' || rid);
  return jsonb_build_object('ok', true, 'id', rid);
end $$;

-- ---------- استكمال المستندات ----------
create or replace function dreq_complete(p_id text, p_files jsonb, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t text := my_trainee(); d jsonb := dreq_get(p_id); cfg jsonb := dreq_cfg(); nf int := jsonb_array_length(coalesce(p_files, '[]'::jsonb)); have int;
begin
  if t is null or d is null or d->>'tid' <> t then raise exception 'الطلب غير موجود.' using errcode = '42501'; end if;
  if d->>'status' <> 'docs' then raise exception 'الطلب لا ينتظر مستندات.' using errcode = 'P0001'; end if;
  if nf < 1 then raise exception 'أرفق المستند المطلوب.' using errcode = 'P0001'; end if;
  select count(*) into have from dreq_file where req = p_id;
  if have + nf > (cfg->>'maxFiles')::int + 3 then raise exception 'تجاوزت الحد الأعلى للمرفقات.' using errcode = 'P0001'; end if;
  if (select count(*) from dreq_file f where f.id::text in (select jsonb_array_elements_text(p_files)) and f.tid = t and f.req is null) <> nf then
    raise exception 'أحد المرفقات غير صالح. أعد رفعه.' using errcode = 'P0001'; end if;
  update dreq_file set req = p_id where id::text in (select jsonb_array_elements_text(p_files)) and tid = t and req is null;
  d := jsonb_set(d, '{status}', '"review"');
  d := jsonb_set(d, '{docsReq}', coalesce(d->'docsReq', '{}'::jsonb) || jsonb_build_object('doneAt', dreq_iso(), 'note', left(coalesce(p_note, ''), 500)));
  d := dreq_log(d, 'استكمال المستندات', d->>'name', nf || ' مرفق' || case when coalesce(p_note, '') <> '' then ' — ' || left(p_note, 200) else '' end);
  perform dreq_put('dreq', p_id, d);
  return jsonb_build_object('ok', true);
end $$;

-- ---------- المدرب ومن يطلع ----------
create or replace function dreq_open(p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d jsonb := dreq_get(p_id); r text := me_role(); nm text := dreq_name(auth.uid()); lst jsonb;
begin
  if r is null or d is null then raise exception 'الطلب غير موجود.' using errcode = '42501'; end if;
  if not (r in ('admin', 'head', 'viewer') or dreq_owner(d->>'crn')) then raise exception 'الطلب ليس من شعبك.' using errcode = '42501'; end if;
  if dreq_owner(d->>'crn') and d->>'status' = 'new' then
    d := jsonb_set(d, '{status}', '"review"');
    d := d || jsonb_build_object('seenAt', dreq_iso());
    d := dreq_log(d, 'بدء المراجعة', nm, 'اطلع مدرب المقرر على الطلب');
    perform dreq_put('dreq', p_id, d);
  else
    select x into lst from jsonb_array_elements(coalesce(d->'log', '[]'::jsonb)) x
      where x->>1 = 'فتح الطلب' and x->>2 = nm order by x->>0 desc limit 1;
    if lst is null or (lst->>0)::timestamptz < now() - interval '30 minutes' then
      d := dreq_log(d, 'فتح الطلب', nm, '');
      perform dreq_put('dreq', p_id, d);
    end if;
  end if;
  return d;
end $$;

create or replace function dreq_decide(p_id text, p_dec text, p_text text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d jsonb := dreq_get(p_id); nm text := dreq_name(auth.uid()); tx text := trim(coalesce(p_text, '')); iso text := dreq_iso(); ns text;
begin
  if d is null then raise exception 'الطلب غير موجود.' using errcode = 'P0001'; end if;
  if not dreq_owner(d->>'crn') then raise exception 'قرار الطلب لمدرب المقرر وحده.' using errcode = '42501'; end if;
  if d->>'status' not in ('new', 'review', 'docs') then raise exception 'صدر قرار في هذا الطلب.' using errcode = 'P0001'; end if;
  if p_dec = 'accept' then ns := 'accepted';
  elsif p_dec = 'reject' then ns := 'rejected';
    if char_length(tx) < 3 then raise exception 'سبب الرفض إلزامي.' using errcode = 'P0001'; end if;
  elsif p_dec = 'docs' then ns := 'docs';
    if char_length(tx) < 3 then raise exception 'حدد المستندات المطلوبة.' using errcode = 'P0001'; end if;
  else raise exception 'قرار غير معروف.' using errcode = 'P0001'; end if;
  d := jsonb_set(d, '{status}', to_jsonb(ns));
  if ns = 'docs' then
    d := d || jsonb_build_object('docsReq', jsonb_build_object('text', left(tx, 1000), 'at', iso, 'by', nm));
    d := dreq_log(d, 'طلب استكمال مستندات', nm, left(tx, 300));
  else
    d := d || jsonb_build_object('decision', jsonb_build_object('dec', p_dec, 'text', left(tx, 1000), 'at', iso, 'by', my_legacy(), 'byName', nm));
    d := dreq_log(d, case when ns = 'accepted' then 'قبول العذر' else 'رفض الطلب' end, nm, left(tx, 300));
  end if;
  if d->>'seenAt' is null then d := d || jsonb_build_object('seenAt', iso); end if;
  perform dreq_put('dreq', p_id, d);
  insert into audit (by_id, by_name, act, crn, trainee_id, det) values (auth.uid(), nm, 'dreq-' || p_dec, d->>'crn', d->>'tid', p_id || ' — ' || left(tx, 200));
  return d;
end $$;

-- كتابة خانات الكشف والملاحظات (مستخدمة في الإعادة وإلغائها)
create or replace function dreq_set_marks(p_crn text, p_tid text, p_set jsonb, p_notes jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('haader.sys', '1', true);
  if p_set <> '{}'::jsonb then
    insert into doc (col, id, data) values ('marks', p_crn, jsonb_build_object('m', jsonb_build_object(p_tid, p_set)))
      on conflict (col, id) do update set data = jsonb_deep_merge(doc.data, excluded.data);
  end if;
  if p_notes <> '{}'::jsonb then
    insert into doc (col, id, data) values ('notes', p_crn, jsonb_build_object('n', jsonb_build_object(p_tid, p_notes)))
      on conflict (col, id) do update set data = jsonb_deep_merge(doc.data, excluded.data);
  end if;
  perform set_config('haader.sys', '', true);
end $$;

create or replace function dreq_meta_audit(p_rows jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if jsonb_array_length(p_rows) = 0 then return; end if;
  perform set_config('haader.sys', '1', true);
  insert into doc (col, id, data) values ('meta', 'audit', jsonb_build_object('rows', p_rows))
    on conflict (col, id) do update set data = jsonb_build_object('rows',
      (select coalesce(jsonb_agg(r order by n), '[]'::jsonb) from (
        select r, n from jsonb_array_elements(coalesce(doc.data->'rows', '[]'::jsonb) || (excluded.data->'rows')) with ordinality a(r, n)
        order by n desc limit 800) z));
  perform set_config('haader.sys', '', true);
end $$;

-- ---------- قرار الإعادة من الحرمان ----------
create or replace function dreq_reinstate(p_id text, p_ref text, p_ref_date text, p_rayat text, p_dates jsonb, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  d jsonb := dreq_get(p_id); nm text := dreq_name(auth.uid()); iso text := dreq_iso(); hij text := coalesce(dreq_hijri_today(), '');
  s jsonb; sec jsonb; m jsonb; dt text; c text; setm jsonb := '{}'::jsonb; notes jsonb := '{}'::jsonb; ch jsonb := '[]'::jsonb;
  nt text := coalesce(nullif(trim(p_note), ''), 'المتدرب كان محروماً وأُعيد من الحرمان'); old_n text; aud jsonb := '[]'::jsonb; bad text;
  ref text := trim(coalesce(p_ref, '')); dates jsonb := coalesce(p_dates, '[]'::jsonb);
begin
  if d is null then raise exception 'الطلب غير موجود.' using errcode = 'P0001'; end if;
  if not dreq_owner(d->>'crn') then raise exception 'قرار الإعادة من الحرمان لمدرب المقرر وحده.' using errcode = '42501'; end if;
  if d->>'status' <> 'accepted' then raise exception 'قرار الإعادة يصدر لطلب قُبل عذره فقط.' using errcode = 'P0001'; end if;
  if char_length(ref) < 2 then raise exception 'مرجع الإجراء النظامي إلزامي.' using errcode = 'P0001'; end if;
  s := dreq_sec_stat(d->>'crn', d->>'tid');
  if s is null or not (s->>'deprived')::boolean then raise exception 'المتدرب غير محروم في هذه الشعبة حالياً، فلا يصدر قرار إعادة.' using errcode = 'P0001'; end if;
  select data into sec from doc where col = 'sections' and id = d->>'crn';
  if jsonb_typeof(dates) <> 'array' then raise exception 'تواريخ غير صالحة.' using errcode = 'P0001'; end if;
  select v into bad from jsonb_array_elements_text(dates) v where not (sec->'dates') ? v limit 1;
  if bad is not null then raise exception 'التاريخ % خارج كشف الشعبة.', bad using errcode = 'P0001'; end if;
  m := coalesce((select data->'m'->(d->>'tid') from doc where col = 'marks' and id = d->>'crn'), '{}'::jsonb);
  for dt in select jsonb_array_elements_text(coalesce(sec->'dates', '[]'::jsonb)) loop
    c := coalesce(m->>dreq_dk(dt), '');
    if dates ? dt then
      if c <> 'ح' then
        setm := setm || jsonb_build_object(dreq_dk(dt), 'ح');
        ch := ch || jsonb_build_array(jsonb_build_object('d', dt, 'prev', c, 'code', 'ح'));
        old_n := coalesce((select data->'n'->(d->>'tid')->>dreq_dk(dt) from doc where col = 'notes' and id = d->>'crn'), '');
        notes := notes || jsonb_build_object(dreq_dk(dt), case when old_n = '' then '' else old_n || ' ' end
          || nt || ' — عُدّلت الحالة من «' || case when c = '' then 'فارغ' else c end || '» إلى «ح» بتاريخ ' || hij || 'هـ (طلب ' || p_id || ')');
        aud := aud || jsonb_build_array(jsonb_build_array(iso, d->>'crn', d->>'tid', d->>'name', dt, c, 'ح', 'إعادة من الحرمان ' || p_id, nm));
      end if;
    elsif c = 'سحب' then
      setm := setm || jsonb_build_object(dreq_dk(dt), 'أعيد من الحرمان');
      ch := ch || jsonb_build_array(jsonb_build_object('d', dt, 'prev', c, 'code', 'أعيد من الحرمان'));
      aud := aud || jsonb_build_array(jsonb_build_array(iso, d->>'crn', d->>'tid', d->>'name', dt, c, 'أعيد من الحرمان', 'إعادة من الحرمان ' || p_id, nm));
    end if;
  end loop;
  perform dreq_set_marks(d->>'crn', d->>'tid', setm, notes);
  perform dreq_meta_audit(aud);
  perform set_config('haader.sys', '1', true);
  insert into doc (col, id, data) values ('meta', 'reinstated', jsonb_build_object('rows', jsonb_build_array(jsonb_build_object(
      'crn', d->>'crn', 'id', d->>'tid', 'name', d->>'name', 'date', hij,
      'dates', coalesce((select string_agg(v, '، ' order by dreq_dk(v)) from jsonb_array_elements_text(dates) v), ''), 'note', nt, 'req', p_id))))
    on conflict (col, id) do update set data = jsonb_build_object('rows', coalesce(doc.data->'rows', '[]'::jsonb) || (excluded.data->'rows'));
  perform set_config('haader.sys', '', true);
  d := jsonb_set(d, '{status}', '"reinstated"');
  d := d || jsonb_build_object('reinst', jsonb_build_object('at', iso, 'hijri', hij, 'by', my_legacy(), 'byName', nm, 'ref', left(ref, 200),
    'refDate', left(coalesce(p_ref_date, ''), 40), 'rayat', left(coalesce(p_rayat, ''), 200), 'note', nt,
    'dates', (select coalesce(jsonb_agg(v order by dreq_dk(v)), '[]'::jsonb) from jsonb_array_elements_text(dates) v), 'changes', ch));
  d := dreq_log(d, 'قرار الإعادة من الحرمان', nm, 'المرجع: ' || left(ref, 120) || ' — ' || jsonb_array_length(ch) || ' خانة');
  perform dreq_put('dreq', p_id, d);
  insert into audit (by_id, by_name, act, crn, trainee_id, det) values (auth.uid(), nm, 'dreq-reinstate', d->>'crn', d->>'tid', p_id || ' — ' || left(ref, 120));
  return d;
end $$;

create or replace function dreq_reinst_cancel(p_id text, p_why text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d jsonb := dreq_get(p_id); nm text := dreq_name(auth.uid()); iso text := dreq_iso(); x jsonb; m jsonb; setm jsonb := '{}'::jsonb;
  w text := trim(coalesce(p_why, '')); aud jsonb := '[]'::jsonb; cur text;
begin
  if d is null then raise exception 'الطلب غير موجود.' using errcode = 'P0001'; end if;
  if not dreq_owner(d->>'crn') then raise exception 'إلغاء قرار الإعادة لمدرب المقرر وحده.' using errcode = '42501'; end if;
  if d->>'status' <> 'reinstated' then raise exception 'لا قرار إعادة قائماً في هذا الطلب.' using errcode = 'P0001'; end if;
  if char_length(w) < 3 then raise exception 'سبب الإلغاء إلزامي.' using errcode = 'P0001'; end if;
  m := coalesce((select data->'m'->(d->>'tid') from doc where col = 'marks' and id = d->>'crn'), '{}'::jsonb);
  for x in select jsonb_array_elements(coalesce(d->'reinst'->'changes', '[]'::jsonb)) loop
    cur := coalesce(m->>dreq_dk(x->>'d'), '');
    if cur = x->>'code' then   -- يُعاد ما غيّره القرار فقط، ولا يُمس ما عدّله المدرب بعده
      setm := setm || jsonb_build_object(dreq_dk(x->>'d'), x->>'prev');
      aud := aud || jsonb_build_array(jsonb_build_array(iso, d->>'crn', d->>'tid', d->>'name', x->>'d', cur, x->>'prev', 'إلغاء إعادة ' || p_id, nm));
    end if;
  end loop;
  perform dreq_set_marks(d->>'crn', d->>'tid', setm, '{}'::jsonb);
  perform dreq_meta_audit(aud);
  perform set_config('haader.sys', '1', true);
  update doc set data = jsonb_build_object('rows', (select coalesce(jsonb_agg(r), '[]'::jsonb) from jsonb_array_elements(coalesce(data->'rows', '[]'::jsonb)) r
      where coalesce(r->>'req', '') <> p_id))
    where col = 'meta' and id = 'reinstated';
  perform set_config('haader.sys', '', true);
  d := jsonb_set(d, '{status}', '"accepted"');
  d := d || jsonb_build_object('reinstHist', coalesce(d->'reinstHist', '[]'::jsonb) || jsonb_build_array((d->'reinst') || jsonb_build_object('cancelled',
    jsonb_build_object('at', iso, 'by', my_legacy(), 'byName', nm, 'why', left(w, 500)))));
  d := d - 'reinst';
  d := dreq_log(d, 'إلغاء قرار الإعادة', nm, left(w, 300));
  perform dreq_put('dreq', p_id, d);
  insert into audit (by_id, by_name, act, crn, trainee_id, det) values (auth.uid(), nm, 'dreq-reinst-cancel', d->>'crn', d->>'tid', p_id || ' — ' || left(w, 200));
  return d;
end $$;

-- ---------- مرات الإعادة لمتدرب في كل المقررات ----------
create or replace function dreq_counts(p_tid text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r text := me_role(); t text := my_trainee(); lst jsonb;
begin
  if not (coalesce(t = p_tid, false) or coalesce(r in ('admin', 'head', 'viewer'), false)
          or (r is not null and exists (select 1 from doc s where s.col = 'sections' and s.data->>'trainer' = my_legacy()
                and s.data->'rows' @> jsonb_build_array(jsonb_build_object('id', p_tid))))) then
    raise exception 'المتدرب ليس في شعبك.' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'crn', d.data->>'crn', 'course', d.data->>'course',
      'at', d.data->'reinst'->>'at', 'hijri', d.data->'reinst'->>'hijri', 'byName', d.data->'reinst'->>'byName', 'ref', d.data->'reinst'->>'ref')
      order by d.data->'reinst'->>'at'), '[]'::jsonb) into lst
    from doc d where d.col = 'dreq' and d.data->>'tid' = p_tid and d.data->>'status' = 'reinstated';
  return jsonb_build_object('tid', p_tid, 'list', lst, 'total', jsonb_array_length(lst),
    'courses', (select count(distinct x->>'course') from jsonb_array_elements(lst) x),
    'byCourse', coalesce((select jsonb_object_agg(k, n) from (select x->>'course' k, count(*) n from jsonb_array_elements(lst) x group by 1) z), '{}'::jsonb));
end $$;

-- ---------- قائمة المحرومين دون معالجة ----------
create or replace function dreq_unresolved() returns jsonb
language plpgsql security definer set search_path = public as $$
declare r text := me_role(); me text := my_legacy(); cfg jsonb := dreq_cfg(); lim int := (cfg->>'unresolvedDays')::int;
  q record; x jsonb; s jsonb; res jsonb := '[]'::jsonb; dl jsonb; e jsonb; iso text := dreq_iso(); days int; st text; ch boolean; tid text; now_in jsonb;
begin
  if r is null then raise exception 'للمدربين ورئيس القسم ومسؤول المنصة.' using errcode = '42501'; end if;
  for q in select d.id, d.data from doc d where d.col = 'sections'
      and (r in ('admin', 'head', 'viewer') or d.data->>'trainer' = me) order by coalesce((d.data->>'order')::int, 0), d.id loop
    now_in := '{}'::jsonb;
    for x in select jsonb_array_elements(coalesce(q.data->'rows', '[]'::jsonb)) loop
      s := dreq_sec_stat(q.id, x->>'id');
      if s is null or not (s->>'deprived')::boolean or (s->>'reinst')::boolean or s->>'depDate' is null then continue; end if;
      days := dreq_training_days_after(s->>'depDate');
      if days < lim then continue; end if;
      select coalesce((select rq.data->>'status' from doc rq where rq.col = 'dreq' and rq.data->>'crn' = q.id and rq.data->>'tid' = x->>'id'
          order by rq.data->>'at' desc limit 1), 'none') into st;
      now_in := now_in || jsonb_build_object(x->>'id', true);
      res := res || jsonb_build_array(jsonb_build_object('crn', q.id, 'course', s->>'course', 'kind', s->>'kind', 'tid', x->>'id', 'name', s->>'name',
        'trainer', s->>'trainer', 'trainerName', s->>'trainerName', 'depDate', s->>'depDate', 'days', days, 'absent', s->'absent', 'dep', s->'dep', 'req', st));
    end loop;
    -- سجل الدخول والخروج في dlist/<الشعبة>
    dl := coalesce((select data from doc where col = 'dlist' and id = q.id), jsonb_build_object('crn', q.id, 'e', '{}'::jsonb, 'hist', '[]'::jsonb));
    ch := false;
    for tid in select jsonb_object_keys(now_in) loop
      e := dl->'e'->tid;
      if e is null or e->>'out' is not null then
        dl := jsonb_set(dl, array['e', tid], jsonb_build_object('in', iso, 'name', (select o->>'name' from jsonb_array_elements(res) o where o->>'crn' = q.id and o->>'tid' = tid limit 1),
          'depDate', (select o->>'depDate' from jsonb_array_elements(res) o where o->>'crn' = q.id and o->>'tid' = tid limit 1)));
        if e is not null then dl := jsonb_set(dl, '{hist}', coalesce(dl->'hist', '[]'::jsonb) || jsonb_build_array(e)); end if;
        ch := true;
      end if;
    end loop;
    for tid in select k from jsonb_object_keys(coalesce(dl->'e', '{}'::jsonb)) k loop
      e := dl->'e'->tid;
      if e->>'out' is null and not now_in ? tid then
        s := dreq_sec_stat(q.id, tid);
        dl := jsonb_set(dl, array['e', tid], e || jsonb_build_object('out', iso, 'why',
          case when s is null then 'خرج من الشعبة' when (s->>'reinst')::boolean then 'أُعيد من الحرمان'
               when (s->>'real')::boolean then 'انسحب من الشعبة' else 'لم يعد محروماً' end));
        ch := true;
      end if;
    end loop;
    if ch and r <> 'viewer' then perform dreq_put('dlist', q.id, dl); end if;
  end loop;
  return jsonb_build_object('at', iso, 'limit', lim, 'list', res);
end $$;

-- قائمة مرفقات الطلب (الأسماء دون المحتوى) لمن يحق له فتحها
create or replace function dreq_files(p_id text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d jsonb := dreq_get(p_id); r text := me_role(); t text := my_trainee();
begin
  if d is null then raise exception 'الطلب غير موجود.' using errcode = 'P0001'; end if;
  if not (coalesce(t = d->>'tid', false) or coalesce(r in ('admin', 'head'), false) or dreq_owner(d->>'crn')) then
    raise exception 'لا تملك صلاحية الاطلاع على مرفقات هذا الطلب.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'type', f.type, 'size', f.size, 'at', f.at) order by f.at) from dreq_file f where f.req = p_id), '[]'::jsonb);
end $$;

-- ---------- الصلاحيات ----------
revoke all on function dreq_dk(text), dreq_iso(), dreq_today_serial(), dreq_hijri_today(), dreq_training_days_after(text), dreq_cfg(),
  dreq_name(uuid), dreq_sec_stat(text, text), dreq_put(text, text, jsonb), dreq_log(jsonb, text, text, text), dreq_owner(text), dreq_get(text),
  dreq_public(jsonb), dreq_set_marks(text, text, jsonb, jsonb), dreq_meta_audit(jsonb) from public, anon, authenticated;
revoke all on function dreq_mine(), dreq_file_put(text, text, text), dreq_file_del(uuid), dreq_file_get(uuid), dreq_submit(jsonb),
  dreq_complete(text, jsonb, text), dreq_open(text), dreq_decide(text, text, text),
  dreq_reinstate(text, text, text, text, jsonb, text), dreq_reinst_cancel(text, text), dreq_counts(text), dreq_unresolved(), dreq_files(text) from public, anon;
grant execute on function dreq_mine(), dreq_file_put(text, text, text), dreq_file_del(uuid), dreq_file_get(uuid), dreq_submit(jsonb),
  dreq_complete(text, jsonb, text), dreq_open(text), dreq_decide(text, text, text),
  dreq_reinstate(text, text, text, text, jsonb, text), dreq_reinst_cancel(text, text), dreq_counts(text), dreq_unresolved(), dreq_files(text) to authenticated;
