-- 32_gsync.sql — مطابقة الدرجات مع رايات، وتوسيع سجل تعديل الدرجات
-- • سجل التعديل يشمل كل تغيير لدرجة محفوظة: من صفحة التعديل، والإدخال، والاستيراد، والمطابقة مع رايات.
-- • الدرجة السابقة لا يعيدها الخادم إلا لمسؤول المنصة (الصلاحية الإشرافية).
-- • rayat_read: ما قُرئ من رايات (ملف أو جسر) كما هو، منفصلاً عن درجات حاضر. لا يكتب شيء هنا في رايات.
-- • grade_sync_apply: يعتمد في حاضر ما اختاره المدرب من آخر قراءة. معاملة واحدة، والقيمة من القراءة المحفوظة لا من المتصفح.

alter table grade_edit add column if not exists src text not null default 'edit';
alter table grade_edit add column if not exists status text not null default 'done';
alter table grade_edit alter column new_val drop not null;

create table if not exists rayat_read (
  id text primary key, at timestamptz not null default now(), term text not null default term_active_id(), crn text not null,
  src text not null check (src in ('file', 'bridge')), file text not null default '', comps jsonb not null, rows jsonb not null, names jsonb not null default '{}'::jsonb,
  n int not null, by_uid uuid not null, by_name text not null
);
create index if not exists rayat_read_crn_idx on rayat_read (term, crn, at desc);
alter table rayat_read enable row level security;
revoke all on rayat_read from public, anon, authenticated, service_role;
drop trigger if exists a_rayat_read_row on rayat_read;
create trigger a_rayat_read_row before update or delete on rayat_read for each row execute function grade_edit_frozen();

create or replace function grade_edit_src() returns trigger language plpgsql set search_path = public as $$
begin if new.src = 'edit' then new.src := coalesce(nullif(current_setting('haader.gsrc', true), ''), 'edit'); end if; return new; end $$;
drop trigger if exists b_grade_edit_src on grade_edit;
create trigger b_grade_edit_src before insert on grade_edit for each row execute function grade_edit_src();

-- كل تغيير لدرجة محفوظة من أي مسار آخر (الإدخال، الاستيراد، التراجع). المجموع المشتق من بنوده لا يُكرر
create or replace function gmarks_edit_log() returns trigger language plpgsql security definer set search_path = public as $$
declare sec jsonb; c record; mx numeric; nm text;
begin
  if coalesce(current_setting('haader.ge', true), '') = '1' or old.data is not distinct from new.data then return null; end if;
  select data into sec from doc where col = 'gsec' and id = new.id; if sec is null then return null; end if;
  select name into nm from app_user where id = auth.uid();
  for c in
    with o as (select t.key tid, k.key k, i.key it, grade_num(i.value) v from jsonb_each(case when jsonb_typeof(old.data->'s') = 'object' then old.data->'s' else '{}' end) t, jsonb_each(case when jsonb_typeof(t.value) = 'object' then t.value else '{}' end) k, jsonb_each(case when jsonb_typeof(k.value) = 'object' then k.value else '{}' end) i),
    si as (select tid, k, it, v ov, grade_num(new.data->'s'->tid->k->it) nv from o where v is not null and v is distinct from grade_num(new.data->'s'->tid->k->it)),
    gi as (select t.key tid, k.key k, ''::text it, grade_num(k.value) ov, grade_num(new.data->'g'->t.key->k.key) nv from jsonb_each(case when jsonb_typeof(old.data->'g') = 'object' then old.data->'g' else '{}' end) t, jsonb_each(case when jsonb_typeof(t.value) = 'object' then t.value else '{}' end) k)
    select * from si union all
    select * from gi where ov is not null and ov is distinct from nv and new.data->'s'->tid->k is not distinct from old.data->'s'->tid->k
  loop
    mx := case when c.it = '' then grade_comp_max(sec, c.k) else (select (y->>'max')::numeric from jsonb_array_elements(case when jsonb_typeof(sec->'items'->c.k) = 'array' then sec->'items'->c.k else '[]' end) y where y->>'n' = c.it limit 1) end;
    insert into grade_edit (id, key, crn, course, trainee_id, trainee_name, comp, item, label, max_val, old_val, new_val, by_uid, by_legacy, by_name, src)
    select x.i, x.i, new.id, coalesce(sec->>'name', ''), c.tid, coalesce((select y->>'name' from jsonb_array_elements(sec->'rows') y where y->>'id' = c.tid limit 1), ''), c.k, c.it,
      coalesce(nullif(c.it, ''), nullif((select y->>'desc' from jsonb_array_elements(sec->'comps') y where y->>'k' = c.k limit 1), ''), c.k), coalesce(mx, 0), c.ov, c.nv,
      coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'), coalesce(my_legacy(), ''), coalesce(nm, 'إجراء إداري'), case when coalesce(current_setting('haader.sys', true), '') = '1' then 'import' else 'entry' end
    from (select 'GE' || to_char(clock_timestamp() at time zone 'Asia/Riyadh', 'YYMMDDHH24MISS') || '-' || new.id || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)) i) x;
  end loop;
  return null;
end $$;
drop trigger if exists z_gmarks_edit_log on doc;
create trigger z_gmarks_edit_log after update on doc for each row when (new.col = 'gmarks') execute function gmarks_edit_log();

-- grade_edit_set يسجّل بنفسه بتفصيله، فيُغلَّف ليتجاوز الزناد السابق
do $$ begin
  if to_regprocedure('public.grade_edit_core(jsonb)') is null then alter function grade_edit_set(jsonb) rename to grade_edit_core; end if;
end $$;
create or replace function grade_edit_set(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin perform set_config('haader.ge', '1', true); r := grade_edit_core(p); perform set_config('haader.ge', '', true); return r; end $$;

create or replace function grade_edit_log(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare rl text := me_role(); me text := my_legacy(); vt text := coalesce(nullif(p->>'term', ''), term_active_id()); vq text := ar_norm(coalesce(p->>'q', '')); lim int := greatest(1, least(coalesce((p->>'limit')::int, 200), 2000)); res jsonb;
begin
  if rl is null or rl not in ('admin', 'trainer') then raise exception 'سجل تعديل الدرجات لمدرب الشعبة ولمسؤول المنصة.' using errcode = '42501'; end if;
  with s as (
    select g.* from grade_edit g where g.term = vt and (rl = 'admin' or grade_owner(g.crn) = me or (g.term <> term_active_id() and g.by_legacy = me))
      and (coalesce(p->>'crn', '') = '' or g.crn = p->>'crn')
      and (vq = '' or strpos(ar_norm(g.trainee_name), vq) > 0 or strpos(g.trainee_id, vq) > 0))
  select jsonb_build_object('n', (select count(*) from s), 'sup', rl = 'admin', 'rows', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'at', at, 'crn', crn, 'course', course, 'tid', trainee_id, 'name', trainee_name,
      'k', comp, 'item', item, 'label', label, 'max', max_val, 'new', new_val, 'by', by_name, 'reason', reason, 'src', src, 'status', status)
      || case when rl = 'admin' then jsonb_build_object('old', old_val) else '{}'::jsonb end order by at desc)
    from (select * from s order by at desc limit lim) z), '[]'::jsonb)) into res;
  return res;
end $$;

-- p: {term, crn, src, file, code, termCode, comps:{k:max|null}, rows:{tid:{k:v|null}}, names:{tid:name}}
create or replace function rayat_read_save(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare vcrn text := coalesce(p->>'crn', ''); me text := my_legacy(); sec jsonb; c record; t record; f record; mx numeric; v numeric; rid text; hit int; tot int;
begin
  if me_role() is null or me is null then raise exception 'سجّل الدخول أولاً.' using errcode = '42501'; end if;
  if grade_owner(vcrn) is distinct from me or not grade_may(vcrn) then raise exception 'مطابقة الدرجات لمدرب الشعبة وحده، والشعبة % غير مسندة إليك.', vcrn using errcode = '42501'; end if;
  if p->>'term' is distinct from term_active_id() then raise exception 'المطابقة متاحة في الفصل التدريبي النشط وحده.' using errcode = '42501'; end if;
  select data into sec from doc where col = 'gsec' and id = vcrn;
  if coalesce(p->>'termCode', '') <> '' and coalesce(sec->>'termCode', '') <> '' and p->>'termCode' <> sec->>'termCode' then raise exception 'الملف للفصل % والشعبة % في الفصل %.', p->>'termCode', vcrn, sec->>'termCode' using errcode = 'P0001'; end if;
  if jsonb_typeof(p->'comps') is distinct from 'object' or p->'comps' = '{}'::jsonb or jsonb_typeof(p->'rows') is distinct from 'object' or p->'rows' = '{}'::jsonb or length(p::text) > 400000 then raise exception 'لا درجات صالحة في الملف.' using errcode = 'P0001'; end if;
  for c in select key k, value m from jsonb_each(p->'comps') loop
    mx := grade_comp_max(sec, c.k); if mx is null then raise exception 'المكوّن % غير موجود في الشعبة %.', c.k, vcrn using errcode = 'P0001'; end if;
    if grade_num(c.m) is not null and grade_num(c.m) <> mx then raise exception 'حد المكوّن % في رايات % وفي حاضر %. صحّح التوزيع قبل المطابقة.', c.k, grade_num(c.m), mx using errcode = 'P0001'; end if;
  end loop;
  for t in select key tid, value g from jsonb_each(p->'rows') loop
    if t.tid !~ '^\d{6,12}$' or jsonb_typeof(t.g) <> 'object' then raise exception 'رقم تدريبي غير صالح في الملف: %.', left(t.tid, 20) using errcode = 'P0001'; end if;
    for f in select key k, value val from jsonb_each(t.g) loop
      if not p->'comps' ? f.k then raise exception 'المكوّن % غير معرّف في الملف.', f.k using errcode = 'P0001'; end if;
      if jsonb_typeof(f.val) not in ('null', 'number') then raise exception 'قيمة غير رقمية للمتدرب %.', t.tid using errcode = 'P0001'; end if;
      v := grade_num(f.val); if v is not null and grade_check(f.k, v, grade_comp_max(sec, f.k)) is not null then raise exception 'درجة المتدرب % في الملف: %', t.tid, grade_check(f.k, v, grade_comp_max(sec, f.k)) using errcode = 'P0001'; end if;
    end loop;
  end loop;
  -- ملف شعبة أخرى يُكشف من متدربيه
  select count(*) filter (where exists (select 1 from jsonb_array_elements(sec->'rows') y where y->>'id' = x)), count(*) into hit, tot from jsonb_object_keys(p->'rows') x;
  if hit * 2 < tot then raise exception 'أغلب متدربي الملف ليسوا في الشعبة % (% من %). تأكد أنه ملف هذه الشعبة.', vcrn, hit, tot using errcode = 'P0001'; end if;
  rid := 'RR' || to_char(clock_timestamp() at time zone 'Asia/Riyadh', 'YYMMDDHH24MISS') || '-' || vcrn || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 4));
  insert into rayat_read (id, crn, src, file, comps, rows, names, n, by_uid, by_name)
    values (rid, vcrn, case when p->>'src' = 'bridge' then 'bridge' else 'file' end, left(coalesce(p->>'file', ''), 200), p->'comps', p->'rows', coalesce(p->'names', '{}'::jsonb), tot, auth.uid(), coalesce((select name from app_user where id = auth.uid()), me));
  return rayat_read_get(vcrn);
end $$;

-- آخر قراءة لكل مكوّن (قد يأتي كل مكوّن في ملف)
create or replace function rayat_read_get(p_crn text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare res jsonb;
begin
  if me_role() is null or not (me_role() = 'admin' or grade_owner(p_crn) = my_legacy()) then raise exception 'قراءات رايات لمدرب الشعبة ولمسؤول المنصة.' using errcode = '42501'; end if;
  with l as (select distinct on (k) k, r.* from rayat_read r, jsonb_object_keys(r.comps) k where r.crn = p_crn and r.term = term_active_id() order by k, r.at desc)
  select jsonb_build_object('comps', coalesce(jsonb_object_agg(k, jsonb_build_object('id', id, 'at', at, 'src', src, 'file', file, 'by', by_name,
      'g', (select coalesce(jsonb_object_agg(t.key, t.value->k), '{}'::jsonb) from jsonb_each(rows) t where t.value ? k), 'names', names)), '{}'::jsonb)) into res from l;
  return res;
end $$;

-- p: {key, term, crn, ok, rows:[{tid, name, k, old, new, rid}]}
create or replace function grade_sync_apply(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; i int := 0; cur jsonb; one jsonb; done jsonb := '[]'::jsonb;
begin
  if coalesce(p->>'key', '') !~ '^[A-Za-z0-9-]{12,50}$' then raise exception 'معرّف العملية غير صالح.' using errcode = 'P0001'; end if;
  if jsonb_typeof(p->'rows') is distinct from 'array' or jsonb_array_length(p->'rows') not between 1 and 300 then raise exception 'اختر درجة واحدة على الأقل.' using errcode = 'P0001'; end if;
  cur := rayat_read_get(p->>'crn')->'comps';
  perform set_config('haader.gsrc', 'rayat', true);
  for r in select x from jsonb_array_elements(p->'rows') x loop
    i := i + 1;
    if cur->(r->>'k')->>'id' is distinct from r->>'rid' then raise exception 'وصلت قراءة أحدث من رايات. أعد المقارنة قبل الاعتماد.' using errcode = 'P0001'; end if;
    if grade_num(r->'new') is null or grade_num(cur->(r->>'k')->'g'->(r->>'tid')) is distinct from grade_num(r->'new') then raise exception 'درجة المتدرب % لا تطابق قراءة رايات المحفوظة.', r->>'tid' using errcode = 'P0001'; end if;
    one := grade_edit_set(jsonb_build_object('key', (p->>'key') || '-' || i, 'term', p->'term', 'crn', p->'crn', 'tid', r->'tid', 'name', r->'name', 'k', r->'k', 'item', '', 'old', r->'old', 'new', r->'new', 'reason', 'اعتماد درجة رايات، القراءة ' || (r->>'rid'), 'ok', p->'ok'));
    done := done || one;
  end loop;
  perform set_config('haader.gsrc', '', true);
  return jsonb_build_object('n', i, 'rows', done);
end $$;

revoke all on function grade_edit_src(), gmarks_edit_log(), grade_edit_core(jsonb), grade_edit_set(jsonb), grade_edit_log(jsonb), rayat_read_save(jsonb), rayat_read_get(text), grade_sync_apply(jsonb) from public, anon, authenticated;
grant execute on function grade_edit_set(jsonb), grade_edit_log(jsonb), rayat_read_save(jsonb), rayat_read_get(text), grade_sync_apply(jsonb) to authenticated;
notify pgrst, 'reload schema';
