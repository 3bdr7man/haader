-- ====================================================================
-- منصة حاضر — إدارة الفصول التدريبية، المرحلة الثانية (يكمل 21_terms.sql)
--
-- 1) تواريخ هجرية وميلادية لكل فصل، والاسم يحمل العام («الفصل التدريبي الأول 1448»)
-- 2) معرّف الفصل على كل سجل: doc، audit، grade_import، sync_run، roster_import، dreq_file
-- 3) منع الخلط: المتصفح يرسل الفصل الذي يعمل عليه (ترويسة الطلب)، فإن كان غير الفصل
--    النشط رُفضت الكتابة. تبويب بقي مفتوحاً على فصل انتهى لا يكتب في الفصل الجديد.
-- 4) شعب الفصل القادم: إنشاء كامل بالمقرر والمدرب والمتدربين والنوع والحالة
-- 5) الإغلاق بعد بلوغ تاريخ النهاية وحده، والتفعيل بعد تحديد تاريخي الفصل الجديد
-- 6) لوحة الفصل، ومقارنة الأعوام، والبحث في الأرشيف، والتصحيح الموثق في فصل سابق
-- 7) صلاحية «مدير التدريب» يمنحها مسؤول المنصة لحساب محدد
-- 8) التحقق من النسخة الاحتياطية باستعادتها فعلياً في جداول مؤقتة ومقارنتها
--
-- لا يُحذف شيء ولا يُنقل شيء من بيانات الفصل الحالي هنا.
-- ====================================================================

-- ---------- التاريخ الهجري: تقويم أم القرى (وهو تقويم المنصة ورايات) ----------
-- أطوال الشهور من 1440 إلى 1500: ‏1 = ثلاثون يوماً، 0 = تسعة وعشرون، بدءاً من 01/01/1440 (2018-09-11)
create or replace function hijri_bits() returns text language sql immutable set search_path = public as $$ select '010111010100101011011010010101011010101010101011010110010101011101001001011101100100101110101010010110110101001010110110101001010110111001001101101100100101101101010010101101101010010110101101001010101110100100101111010010010111011001001011011010100101011010101100101011010110010101011101010010011101101001001101110100010110110110010101010110101010010110110101001011011010100101011011010010101101010110010101011011001010011011100100101011101010010011110101001010110110100101010110101010101010101101010100101111010010010111011001001011101010100101101101010010101101101010010101101101001010101110100101010110110010100110110101010011010110101010010111010101000111011010010011011101001001101101010101010101101010101001101011010100101011'::text $$;
create or replace function hijri_of(p_d date) returns text
language plpgsql immutable set search_path = public as $$
declare b text := hijri_bits(); n int := p_d - date '2018-09-11'; l int;
begin
  if p_d is null then return null; end if;
  if n < 0 then raise exception 'التاريخ خارج نطاق التقويم (1440 إلى 1500)' using errcode = 'P0001'; end if;
  for i in 1 .. length(b) loop
    l := 29 + substr(b, i, 1)::int;
    if n < l then return lpad((n + 1)::text, 2, '0') || '/' || lpad(((i - 1) % 12 + 1)::text, 2, '0') || '/' || (1440 + (i - 1) / 12)::text; end if;
    n := n - l;
  end loop;
  raise exception 'التاريخ خارج نطاق التقويم (1440 إلى 1500)' using errcode = 'P0001';
end $$;

create or replace function greg_of(p_h text) returns date
language plpgsql immutable set search_path = public as $$
declare a text[]; y int; m int; d int; b text := hijri_bits(); k int;
begin
  if p_h is null or btrim(p_h) = '' then return null; end if;
  a := regexp_match(translate(btrim(p_h), '٠١٢٣٤٥٦٧٨٩-.', '0123456789//'), '^(\d{1,2})/(\d{1,2})/(1[4-5]\d\d)$');
  if a is null then raise exception 'التاريخ الهجري يُكتب هكذا: 29/07/1448' using errcode = 'P0001'; end if;
  d := a[1]::int; m := a[2]::int; y := a[3]::int; k := (y - 1440) * 12 + m;
  if m not between 1 and 12 or k < 1 or k > length(b) or d < 1 or d > 29 + substr(b, k, 1)::int then raise exception 'تاريخ هجري غير صحيح: %', p_h using errcode = 'P0001'; end if;
  return date '2018-09-11' + (k - 1) * 29 + length(replace(left(b, k - 1), '0', '')) + d - 1;
end $$;
create or replace function riyadh_today() returns date language sql stable set search_path = public as $$ select (now() at time zone 'Asia/Riyadh')::date $$;

-- ---------- الفصول: الحقول الجديدة ----------
alter table term add column if not exists starts_h text;
alter table term add column if not exists ends_h text;
alter table term add column if not exists open_early boolean not null default false;   -- إتاحة الشعب قبل انتهاء الفصل السابق
alter table term add column if not exists close_note text;

create table if not exists term_manager (
  legacy_id text primary key, by_uid uuid, at timestamptz not null default now()
);
alter table term_manager enable row level security;
revoke all on term_manager from anon, authenticated;

-- مسؤول المنصة، أو من منحه صلاحية إدارة الشعب («مدير التدريب»)
create or replace function term_may_manage() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(me_role() = 'admin' or (me_role() in ('head', 'trainer') and exists (select 1 from term_manager where legacy_id = my_legacy())), false)
$$;

create or replace function term_manager_set(p_legacy text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform term_need_admin();
  if not exists (select 1 from app_user where legacy_id = p_legacy and active and role in ('head', 'trainer')) then
    raise exception 'تُمنح هذه الصلاحية لحساب مدرب أو رئيس قسم نشط' using errcode = 'P0001'; end if;
  if p_on then insert into term_manager (legacy_id, by_uid) values (p_legacy, auth.uid()) on conflict do nothing;
  else delete from term_manager where legacy_id = p_legacy; end if;
  perform term_logit(null, case when p_on then 'manager_on' else 'manager_off' end, jsonb_build_object('account', p_legacy, 'name', (select name from app_user where legacy_id = p_legacy limit 1)));
  return term_managers();
end $$;
create or replace function term_managers() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when me_role() = 'admin' then coalesce((select jsonb_agg(jsonb_build_object('id', u.legacy_id, 'name', u.name, 'role', u.role,
    'on', exists (select 1 from term_manager m where m.legacy_id = u.legacy_id)) order by u.name) from app_user u where u.active and u.role in ('head', 'trainer')), '[]'::jsonb) end
$$;

-- هل فُتح إنشاء شعب الفصل القادم؟ بعد انتهاء الفصل السابق له (بتاريخه أو بإغلاقه)، أو بإتاحة مبكرة من المسؤول
create or replace function term_prev(p_term text) returns text
language sql stable security definer set search_path = public as $$
  select p.id from term p, term t where t.id = p_term and (p.year_id, p.seq) < (t.year_id, t.seq) order by p.year_id desc, p.seq desc limit 1
$$;
create or replace function term_sections_open(p_term text) returns boolean
language sql stable security definer set search_path = public as $$
  select case t.status when 'active' then true when 'future' then
      t.open_early or not exists (select 1 from term p where p.id = term_prev(p_term)
                                  and not (p.status in ('closed', 'archived') or (p.status = 'active' and p.ends is not null and riyadh_today() > p.ends)))
    else false end
  from term t where t.id = p_term
$$;

-- ---------- معرّف الفصل على كل سجل ----------
alter table doc add column if not exists term text references term (id);
alter table audit add column if not exists term text;
alter table grade_import add column if not exists term text;
alter table sync_run add column if not exists term text;
alter table roster_import add column if not exists term text;
alter table dreq_file add column if not exists term text;

do $$
declare t text := term_active_id(); n0 bigint; n1 bigint; h0 text; h1 text;
begin
  if t is null then return; end if;
  lock table doc in share row exclusive mode;
  select count(*), md5(coalesce(string_agg(col || '|' || id || '|' || data::text || '|' || updated_at::text, E'\n' order by col, id), '')) into n0, h0 from doc;
  alter table doc disable trigger user;
  update doc set term = t where term is null and term_scope_of(col, id) = 'term';
  alter table doc enable trigger user;
  select count(*), md5(coalesce(string_agg(col || '|' || id || '|' || data::text || '|' || updated_at::text, E'\n' order by col, id), '')) into n1, h1 from doc;
  if n0 <> n1 or h0 <> h1 then raise exception 'تغيّر محتوى doc أثناء وضع معرّف الفصل، أُلغي الترحيل'; end if;
  alter table audit disable trigger user;
  update audit set term = t where term is null;
  alter table audit enable trigger user;
  update grade_import set term = t where term is null;
  update sync_run set term = t where term is null;
  update roster_import set term = t where term is null;
  update dreq_file set term = t where term is null;
end $$;
alter table audit alter column term set default term_active_id();
alter table grade_import alter column term set default term_active_id();
alter table sync_run alter column term set default term_active_id();
alter table roster_import alter column term set default term_active_id();
alter table dreq_file alter column term set default term_active_id();
create index if not exists doc_term_idx on doc (term);
create index if not exists grade_import_term_idx on grade_import (term, crn, at desc);

-- الفصل الذي يعمل عليه المتصفح: يُرسله مع كل طلب في ترويسة X-Client-Info (haader-term=1448-1)؛ فارغ لمن لا يرسله
create or replace function req_term() returns text
language plpgsql stable set search_path = public as $$
declare h json;
begin
  h := nullif(current_setting('request.headers', true), '')::json;
  return coalesce(nullif(btrim(h->>'x-haader-term'), ''), (regexp_match(coalesce(h->>'x-client-info', ''), 'haader-term=([0-9]{4}-[1-3])'))[1]);
exception when others then return null;
end $$;

-- الحارس: لا كتابة بلا فصل نشط، ولا من صفحة تعمل على فصل آخر، ولا في شعبة مغلقة، ويضع معرّف الفصل
create or replace function term_write_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare a text; rq text;
begin
  if coalesce(term_scope_of(new.col, new.id), '') <> 'term' then new.term := null; return new; end if;
  a := term_active_id();
  if a is null and exists (select 1 from term) then
    raise exception 'لا يوجد فصل تدريبي نشط، فالبيانات للاطلاع فقط حتى يفعّل مسؤول المنصة فصلاً' using errcode = '42501';
  end if;
  rq := req_term();
  if rq is not null and rq <> a then
    raise exception 'هذه الصفحة تعمل على الفصل % والفصل النشط الآن %. حدّث الصفحة؛ لم يُحفظ شيء حتى لا تختلط بيانات الفصلين', rq, a using errcode = '42501';
  end if;
  if new.col in ('marks', 'notes', 'gmarks', 'qrs') and coalesce(current_setting('haader.sys', true), '') <> '1'
     and coalesce(me_role(), '') <> 'admin'
     and exists (select 1 from doc s where s.col = 'sections' and s.id = coalesce(nullif(new.data->>'crn', ''), new.id) and s.data->>'state' = 'مغلقة') then
    raise exception 'الشعبة % مغلقة، فلا يُعدَّل فيها التحضير ولا الدرجات', coalesce(nullif(new.data->>'crn', ''), new.id) using errcode = '42501';
  end if;
  new.term := a;
  return new;
end $$;

-- التراجع عن استيراد درجات من فصل سابق يكتب في الفصل الحالي: يُمنع
create or replace function grade_import_term_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.term is distinct from term_active_id() and new.status is distinct from old.status then
    raise exception 'عملية الاستيراد هذه من الفصل %، فلا يُتراجع عنها داخل الفصل الحالي', old.term using errcode = '42501'; end if;
  return new;
end $$;
drop trigger if exists a0_gi_term on grade_import;
create trigger a0_gi_term before update on grade_import for each row execute function grade_import_term_guard();

create or replace function grades_imports(p_crn text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'at', at, 'by', by_name, 'file', file, 'overwrite', overwrite,
    'add', n_add, 'chg', n_chg, 'same', n_same, 'kept', n_kept, 'bad', n_bad, 'status', status, 'undone_at', undone_at,
    'undone_by', undone_by, 'changes', changes, 'skip', undo_skip, 'wb', wb) order by at desc), '[]'::jsonb)
  from grade_import where crn = p_crn and term is not distinct from coalesce(req_term(), term_active_id())
    and (grade_may(p_crn) or me_role() in ('admin', 'head'))
$$;

-- النقل بين الفصول: كما كان، مع معرّف الفصل
create or replace function term_move_in(p_term text) returns int
language plpgsql security definer set search_path = public as $$
declare n_in int; n_del int;
begin
  if exists (select 1 from doc where term_scope_of(col, id) = 'term') then
    raise exception 'ما زالت في المنصة بيانات فصل نشط، فلا تُدمج معها بيانات فصل آخر';
  end if;
  insert into doc (col, id, data, crn, updated_at, updated_by, term)
    select col, id, data, crn, updated_at, updated_by, p_term from doc_term where term = p_term;
  get diagnostics n_in = row_count;
  delete from doc_term where term = p_term;
  get diagnostics n_del = row_count;
  if n_in <> n_del then raise exception 'اختلف عدد السجلات المنقولة (% مقابل %)، أُلغيت العملية كاملة', n_in, n_del; end if;
  return n_in;
end $$;

-- ---------- التقويم التدريبي للفصل: يُبنى من تاريخيه (الأحد إلى الخميس)، والإجازات تُحدد في صفحة التقويم ----------
create or replace function term_week_name(n int) returns text language sql immutable set search_path = public as $$
  select 'الأسبوع ' || coalesce((array['الأول','الثاني','الثالث','الرابع','الخامس','السادس','السابع','الثامن','التاسع','العاشر','الحادي عشر','الثاني عشر',
    'الثالث عشر','الرابع عشر','الخامس عشر','السادس عشر','السابع عشر','الثامن عشر','التاسع عشر','العشرون','الحادي والعشرون','الثاني والعشرون'])[n], n::text)
$$;
create or replace function term_calendar_rows(p_from date, p_to date) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_array((d - date '1899-12-30'), hijri_of(d),
      (array['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'])[extract(dow from d)::int + 1],
      term_week_name((d - (p_from - extract(dow from p_from)::int)) / 7 + 1),
      case when extract(dow from d) in (5, 6) then 'عطلة نهاية الأسبوع' else '' end,
      case when extract(dow from d) in (5, 6) then 'لا' else 'نعم' end) order by d), '[]'::jsonb)
  from (select g::date d from generate_series(p_from, p_to, interval '1 day') g) x
$$;
create or replace function term_dates_of(p_cal jsonb, p_meets jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg(r->>1 order by (r->>0)::int), '[]'::jsonb) from jsonb_array_elements(coalesce(p_cal->'rows', '[]'::jsonb)) r
  where r->>2 in (select m->>'day' from jsonb_array_elements(coalesce(p_meets, '[]'::jsonb)) m) and r->>3 <> 'إجازة منتصف العام'
$$;

-- يُبنى تقويم الفصل القادم من تاريخيه، وتُحدَّث تواريخ شعبه المجهزة
create or replace function term_calendar_make(p_term text) returns int
language plpgsql security definer set search_path = public as $$
declare t term; cal jsonb;
begin
  select * into t from term where id = p_term;
  if t.status <> 'future' or t.starts is null or t.ends is null then return 0; end if;
  cal := jsonb_build_object('rows', term_calendar_rows(t.starts, t.ends));
  insert into doc_term (term, col, id, data, crn, updated_at, updated_by) values (p_term, 'meta', 'calendar', cal, null, now(), auth.uid())
    on conflict (term, col, id) do update set data = excluded.data, updated_at = now(), updated_by = excluded.updated_by;
  update doc_term set data = jsonb_set(data, '{dates}', term_dates_of(cal, data->'meets')), updated_at = now() where term = p_term and col = 'sections';
  return jsonb_array_length(cal->'rows');
end $$;

-- ---------- حالة الفصول ----------
create or replace function term_state() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when me_role() is null then null else jsonb_build_object(
    'active', term_active_id(), 'default', term_active_id(), 'today', riyadh_today(), 'today_h', hijri_of(riyadh_today()),
    'admin', me_role() = 'admin', 'manage', term_may_manage(),
    'years', coalesce((select jsonb_agg(jsonb_build_object('id', y.id, 'label', y.label,
        'terms', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'seq', t.seq, 'name', t.name, 'starts', t.starts, 'ends', t.ends,
                   'starts_h', t.starts_h, 'ends_h', t.ends_h, 'open_early', t.open_early, 'open', term_sections_open(t.id),
                   'ended', t.ends is not null and riyadh_today() > t.ends, 'prev', term_prev(t.id),
                   'status', t.status, 'note', t.note, 'staged', (select count(*) from doc_term d where d.term = t.id and d.col = 'sections'),
                   'snapshot', (select s.stats from term_snapshot s where s.term = t.id)) order by t.seq) from term t where t.year_id = y.id), '[]'::jsonb))
      order by y.id) from training_year y), '[]'::jsonb)
  ) end
$$;

create or replace function term_year_add(p_year int) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform term_need_admin();
  if p_year is null or p_year < 1400 or p_year > 1600 then raise exception 'سنة غير صالحة'; end if;
  if exists (select 1 from training_year where id = p_year) then raise exception 'العام التدريبي % موجود مسبقاً', p_year; end if;
  insert into training_year (id, created_by) values (p_year, auth.uid());
  insert into term (id, year_id, seq, name, created_by, updated_by) values
    (p_year || '-1', p_year, 1, 'الفصل التدريبي الأول ' || p_year, auth.uid(), auth.uid()),
    (p_year || '-2', p_year, 2, 'الفصل التدريبي الثاني ' || p_year, auth.uid(), auth.uid());
  perform term_logit(null, 'year_add', jsonb_build_object('year', p_year));
  return term_state();
end $$;
create or replace function term_summer_add(p_year int) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform term_need_admin();
  if not exists (select 1 from training_year where id = p_year) then raise exception 'العام التدريبي غير موجود'; end if;
  if exists (select 1 from term where year_id = p_year and seq = 3) then raise exception 'الفصل الصيفي موجود مسبقاً'; end if;
  insert into term (id, year_id, seq, name, created_by, updated_by) values (p_year || '-3', p_year, 3, 'الفصل الصيفي ' || p_year, auth.uid(), auth.uid());
  perform term_logit(p_year || '-3', 'summer_add');
  return term_state();
end $$;

-- حفظ بيانات الفصل: يكفي أحد التاريخين (هجري أو ميلادي) ويُحسب الآخر
create or replace function term_save(p_term text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t term; s date; e date; nm text := btrim(coalesce(p->>'name', '')); n int := 0; o text;
begin
  perform term_need_admin();
  select * into t from term where id = p_term for update;
  if not found then raise exception 'الفصل غير موجود'; end if;
  if t.status = 'archived' then raise exception 'الفصل المؤرشف لا يُعدَّل'; end if;
  if nm = '' then raise exception 'اكتب اسم الفصل'; end if;
  s := coalesce(greg_of(p->>'starts_h'), nullif(p->>'starts', '')::date);
  e := coalesce(greg_of(p->>'ends_h'), nullif(p->>'ends', '')::date);
  if s is not null and e is not null and e < s then raise exception 'تاريخ النهاية قبل تاريخ البداية' using errcode = 'P0001'; end if;
  select x.name into o from term x where x.id <> p_term and s is not null and e is not null and x.starts is not null and x.ends is not null and daterange(x.starts, x.ends, '[]') && daterange(s, e, '[]') limit 1;
  if o is not null then raise exception 'تتداخل هذه التواريخ مع «%»', o using errcode = 'P0001'; end if;
  update term set name = nm, starts = s, ends = e, starts_h = case when s is null then null else hijri_of(s) end, ends_h = case when e is null then null else hijri_of(e) end,
    note = nullif(btrim(coalesce(p->>'note', '')), ''), open_early = case when status = 'future' then coalesce((p->>'open_early')::boolean, open_early) else open_early end,
    updated_at = now(), updated_by = auth.uid() where id = p_term;
  if t.status = 'future' and s is not null and e is not null and (t.starts is distinct from s or t.ends is distinct from e) then n := term_calendar_make(p_term); end if;
  perform term_logit(p_term, 'update', jsonb_build_object('name', nm, 'starts', s, 'ends', e, 'starts_h', hijri_of(s), 'ends_h', hijri_of(e), 'open_early', p->'open_early', 'calendar_days', n,
    'before', jsonb_build_object('name', t.name, 'starts', t.starts, 'ends', t.ends, 'open_early', t.open_early)));
  return term_state();
end $$;
create or replace function term_update(p_term text, p_name text, p_starts date, p_ends date, p_note text default null) returns jsonb
language sql security definer set search_path = public as $$
  select term_save(p_term, jsonb_build_object('name', p_name, 'starts', p_starts, 'ends', p_ends, 'note', p_note))
$$;

-- الإغلاق يشترط بلوغ تاريخ النهاية
create or replace function term_need_ended(p_term text) returns void
language plpgsql stable security definer set search_path = public as $$
declare t term;
begin
  select * into t from term where id = p_term;
  if t.ends is null then raise exception 'حدد تاريخ نهاية «%» قبل إغلاقه', t.name using errcode = 'P0001'; end if;
  if riyadh_today() < t.ends then raise exception 'لم ينتهِ «%» بعد: نهايته % هـ، فلا يُغلق قبلها', t.name, coalesce(t.ends_h, t.ends::text) using errcode = 'P0001'; end if;
end $$;

create or replace function term_activate(p_term text, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t term; cur text; n_out int := 0; n_in int := 0;
begin
  perform term_need_admin();
  lock table term in exclusive mode;
  select * into t from term where id = p_term;
  if not found then raise exception 'الفصل غير موجود'; end if;
  if t.status = 'active' then raise exception 'الفصل نشط مسبقاً'; end if;
  if t.status = 'archived' then raise exception 'الفصل المؤرشف لا يُعاد فتحه'; end if;
  if t.status = 'closed' and nullif(trim(coalesce(p_reason, '')), '') is null then
    raise exception 'إعادة فتح فصل منتهٍ تحتاج سبباً مكتوباً';
  end if;
  cur := term_active_id();
  if t.status = 'future' then
    if t.starts is null or t.ends is null then raise exception 'حدد تاريخي بداية ونهاية «%» قبل تفعيله', t.name using errcode = 'P0001'; end if;
    if cur is not null then perform term_need_ended(cur); end if;
    if not exists (select 1 from doc_term where term = p_term and col = 'meta' and id = 'calendar') then perform term_calendar_make(p_term); end if;
  end if;
  lock table doc in exclusive mode;                                   -- لا كتابة أثناء النقل
  perform term_check_known();
  if to_regprocedure('haader_backup.take(text,text)') is not null then   -- نسخة احتياطية قبل النقل
    perform haader_backup.take('before_term_change', 'قبل تفعيل ' || p_term);
  end if;
  alter table doc disable trigger user;
  if cur is not null then
    n_out := term_move_out(cur);
    update term set status = 'closed', updated_at = now(), updated_by = auth.uid() where id = cur;
  end if;
  n_in := term_move_in(p_term);
  alter table doc enable trigger user;
  update term set status = 'active', updated_at = now(), updated_by = auth.uid() where id = p_term;
  perform term_logit(p_term, case when t.status = 'closed' then 'reopen' else 'activate' end,
    jsonb_build_object('from', cur, 'moved_out', n_out, 'moved_in', n_in, 'reason', nullif(trim(coalesce(p_reason, '')), '')));
  return term_state();
end $$;

create or replace function term_close(p_term text, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform term_need_admin();
  lock table term in exclusive mode;
  if term_active_id() is distinct from p_term then raise exception 'يُغلق الفصل النشط وحده'; end if;
  perform term_need_ended(p_term);
  lock table doc in exclusive mode;
  perform term_check_known();
  if to_regprocedure('haader_backup.take(text,text)') is not null then
    perform haader_backup.take('before_term_change', 'قبل إغلاق ' || p_term);
  end if;
  alter table doc disable trigger user;
  n := term_move_out(p_term);
  alter table doc enable trigger user;
  update term set status = 'closed', close_note = nullif(trim(coalesce(p_reason, '')), ''), updated_at = now(), updated_by = auth.uid() where id = p_term;
  perform term_logit(p_term, 'close', jsonb_build_object('moved_out', n, 'reason', nullif(trim(coalesce(p_reason, '')), '')));
  return term_state();
end $$;

-- ---------- شعب الفصل ----------
create or replace function term_doc(p_term text, p_col text, p_id text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when p_term = term_active_id() then (select data from doc where col = p_col and id = p_id)
              else (select data from doc_term where term = p_term and col = p_col and id = p_id) end
$$;
create or replace function term_doc_put(p_term text, p_col text, p_id text, p_data jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_term = term_active_id() then
    perform set_config('haader.sys', '1', true);
    insert into doc (col, id, data) values (p_col, p_id, p_data) on conflict (col, id) do update set data = excluded.data;
    perform set_config('haader.sys', '', true);
  else
    insert into doc_term (term, col, id, data, crn, updated_at, updated_by)
      values (p_term, p_col, p_id, p_data, case when p_col in ('sections', 'marks', 'notes', 'gsec', 'gmarks') then p_id end, now(), auth.uid())
      on conflict (term, col, id) do update set data = excluded.data, updated_at = now(), updated_by = excluded.updated_by;
  end if;
end $$;

/* p: {crn, code, course, kind: نظري|عملي|كلاهما, trainer, rows:[{id,name}], meets:[{day,start,dur}], pair, state, dist:{term,crn}, edit:bool} */
create or replace function term_section_save(p_term text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t term; v_crn text := btrim(coalesce(p->>'crn', '')); old jsonb; s jsonb; cal jsonb; r jsonb; rows jsonb := '[]'::jsonb; bad jsonb := '[]'::jsonb;
  tid text; nm text; cur text; seen text[] := '{}'; md text := coalesce(nullif(btrim(p->>'kind'), ''), 'نظري'); kd text; org jsonb; ord int; n int := 0;
  d jsonb; g jsonb; has_data boolean; st text := coalesce(nullif(p->>'state', ''), 'نشطة'); tr text := nullif(btrim(coalesce(p->>'trainer', '')), ''); other text;
begin
  if not term_may_manage() then raise exception 'إدارة شعب الفصول لمسؤول المنصة ومدير التدريب' using errcode = '42501'; end if;
  select * into t from term where id = p_term for share;
  if not found then raise exception 'الفصل غير موجود'; end if;
  if t.status in ('closed', 'archived') then raise exception '«%» فصل سابق، فلا تُنشأ فيه شعب ولا تُعدَّل', t.name using errcode = '42501'; end if;
  if not term_sections_open(p_term) then
    raise exception 'يُتاح إنشاء شعب «%» بعد نهاية «%» (%هـ)، أو بإتاحة مبكرة من مسؤول المنصة', t.name,
      (select name from term where id = term_prev(p_term)), coalesce((select ends_h from term where id = term_prev(p_term)), 'لم تُحدد') using errcode = 'P0001'; end if;
  if v_crn !~ '^[0-9]{5}$' then raise exception 'رقم الشعبة 5 أرقام' using errcode = 'P0001'; end if;
  if btrim(coalesce(p->>'course', '')) = '' then raise exception 'اسم المقرر مطلوب' using errcode = 'P0001'; end if;
  if btrim(coalesce(p->>'code', '')) = '' then raise exception 'رمز المقرر مطلوب' using errcode = 'P0001'; end if;
  if md not in ('نظري', 'عملي', 'كلاهما') then raise exception 'نوع التدريب: نظري أو عملي أو كلاهما' using errcode = 'P0001'; end if;
  if st not in ('نشطة', 'مغلقة') then raise exception 'حالة الشعبة: نشطة أو مغلقة' using errcode = 'P0001'; end if;
  if tr is null or not exists (select 1 from app_user where legacy_id = tr and active and role in ('trainer', 'admin')) then raise exception 'اختر مدرباً له حساب نشط في المنصة' using errcode = 'P0001'; end if;
  kd := case when md = 'عملي' then 'عملي' else 'نظري' end;
  old := term_doc(p_term, 'sections', v_crn);
  if old is not null and not coalesce((p->>'edit')::boolean, false) then raise exception 'الشعبة % موجودة في «%»', v_crn, t.name using errcode = 'P0001'; end if;
  if old is null and coalesce((p->>'edit')::boolean, false) then raise exception 'الشعبة % غير موجودة في «%»', v_crn, t.name using errcode = 'P0001'; end if;

  for r in select x from jsonb_array_elements(coalesce(p->'rows', '[]'::jsonb)) x loop
    tid := translate(btrim(coalesce(r->>'id', '')), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789');
    nm := regexp_replace(btrim(coalesce(r->>'name', '')), '\s+', ' ', 'g');
    if tid !~ '^[0-9]{9}$' then bad := bad || jsonb_build_object('id', tid, 'name', nm, 'msg', 'الرقم التدريبي 9 أرقام'); continue; end if;
    if length(nm) < 5 or nm ~ '[0-9]' then bad := bad || jsonb_build_object('id', tid, 'name', nm, 'msg', 'اسم المتدرب ناقص أو غير صحيح'); continue; end if;
    if tid = any (seen) then bad := bad || jsonb_build_object('id', tid, 'name', nm, 'msg', 'مكرر في القائمة'); continue; end if;
    seen := seen || tid;
    select name into cur from trainee where id = tid;
    if cur is null then insert into trainee (id, name, updated_at) values (tid, nm, now()) on conflict (id) do nothing;
    elsif cur <> nm then bad := bad || jsonb_build_object('id', tid, 'name', nm, 'warn', true, 'msg', format('الاسم المحفوظ «%s»؛ بقي المحفوظ', cur)); end if;
    rows := rows || jsonb_build_array(coalesce((select x from jsonb_array_elements(coalesce(old->'rows', '[]'::jsonb)) x where x->>'id' = tid limit 1), '{}'::jsonb)
                                      || jsonb_build_object('id', tid, 'name', coalesce(cur, nm)));
  end loop;

  -- في التعديل: من له تحضير أو درجة لا يخرج من القائمة
  if old is not null then
    d := coalesce(term_doc(p_term, 'marks', v_crn)->'m', '{}'::jsonb); g := coalesce(term_doc(p_term, 'gmarks', v_crn)->'g', '{}'::jsonb);
    for r in select x from jsonb_array_elements(coalesce(old->'rows', '[]'::jsonb)) x where not (x->>'id' = any (seen)) loop
      has_data := coalesce(d->(r->>'id'), '{}'::jsonb) <> '{}'::jsonb or coalesce(g->(r->>'id'), '{}'::jsonb) <> '{}'::jsonb;
      if has_data then rows := rows || jsonb_build_array(r); bad := bad || jsonb_build_object('id', r->>'id', 'name', r->>'name', 'warn', true, 'msg', 'له تحضير أو درجات محفوظة، فبقي في الشعبة'); end if;
    end loop;
  end if;

  cal := coalesce(term_doc(p_term, 'meta', 'calendar'), '{}'::jsonb);
  org := coalesce((select data from doc where col = 'meta' and id = 'org'), '{}'::jsonb);
  if p_term = term_active_id() then select coalesce(max((data->>'order')::int), 0) + 1 into ord from doc where col = 'sections';
  else select coalesce(max((data->>'order')::int), 0) + 1 into ord from doc_term where term = p_term and col = 'sections'; end if;
  s := coalesce(old, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('crn', v_crn, 'code', btrim(p->>'code'), 'course', btrim(p->>'course'), 'kind', kd, 'mode', md,
    'trainer', tr, 'rows', rows, 'meets', coalesce(p->'meets', old->'meets', '[]'::jsonb), 'state', st, 'order', coalesce((old->>'order')::int, ord),
    'pair', coalesce(p->>'pair', old->>'pair', ''), 'term', t.name, 'termId', p_term, 'year', t.year_id::text,
    'dept', coalesce(old->>'dept', org->>'dept'), 'spec', coalesce(nullif(p->>'spec', ''), old->>'spec', org->>'defaultSpec'),
    'sheet', btrim(p->>'course') || ' ' || v_crn,
    'title', btrim(p->>'course') || ' — شعبة ' || case md when 'كلاهما' then 'نظري وعملي' else md end || ' رقم ' || v_crn));
  -- تواريخ المحاضرات من تقويم الفصل ومواعيد الشعبة (لا تُغيَّر لشعبة بدأ تحضيرها)
  if old is null or coalesce(term_doc(p_term, 'marks', v_crn)->'m', '{}'::jsonb) = '{}'::jsonb then
    s := s || jsonb_build_object('dates', term_dates_of(cal, s->'meets'));
  end if;
  perform term_doc_put(p_term, 'sections', v_crn, s);
  if old is null then
    perform term_doc_put(p_term, 'marks', v_crn, '{"m":{}}'::jsonb);
    perform term_doc_put(p_term, 'notes', v_crn, '{"n":{}}'::jsonb);
  end if;

  -- توزيع الدرجات: من شعبة سابقة (المكوّنات والبنود وحدودها)، دون أي درجة
  g := term_doc(p_term, 'gsec', v_crn);
  if g is null and coalesce(p->'dist'->>'crn', '') <> '' then
    d := term_doc(p->'dist'->>'term', 'gsec', p->'dist'->>'crn');
    if d is null then raise exception 'شعبة مصدر توزيع الدرجات غير موجودة' using errcode = 'P0001'; end if;
    g := jsonb_strip_nulls(jsonb_build_object('crn', v_crn, 'code', btrim(p->>'code'), 'name', btrim(p->>'course'), 'term', t.name, 'trainer', tr, 'comps', d->'comps', 'items', d->'items',
      'pair', s->>'pair', 'exam', jsonb_build_object('date', '', 'time', '', 'place', '', 'note', ''), 'src', jsonb_build_object('copied', p->'dist', 'at', now())));
  end if;
  if g is not null then
    g := g || jsonb_build_object('rows', coalesce((select jsonb_agg(coalesce((select y from jsonb_array_elements(coalesce(g->'rows', '[]'::jsonb)) y where y->>'id' = x->>'id' limit 1),
            jsonb_build_object('id', x->>'id', 'name', x->>'name', 'el', true, 'st', 'مسجل', 'hrs', null, 'last', ''))) from jsonb_array_elements(rows) x), '[]'::jsonb));
    perform term_doc_put(p_term, 'gsec', v_crn, g);
  end if;
  perform term_logit(p_term, case when old is null then 'section_add' else 'section_edit' end, jsonb_build_object('crn', v_crn, 'course', p->>'course', 'trainees', jsonb_array_length(rows), 'bad', jsonb_array_length(bad)));
  return jsonb_build_object('crn', v_crn, 'trainees', jsonb_array_length(rows), 'bad', bad, 'dates', jsonb_array_length(s->'dates'), 'grades', g is not null);
end $$;

create or replace function term_section_state(p_term text, p_crn text, p_state text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s jsonb;
begin
  if not term_may_manage() then raise exception 'إدارة شعب الفصول لمسؤول المنصة ومدير التدريب' using errcode = '42501'; end if;
  if p_state not in ('نشطة', 'مغلقة') then raise exception 'حالة الشعبة: نشطة أو مغلقة'; end if;
  if (select status from term where id = p_term) not in ('active', 'future') then raise exception 'الفصل السابق لا تُعدَّل شعبه' using errcode = '42501'; end if;
  s := term_doc(p_term, 'sections', p_crn);
  if s is null then raise exception 'الشعبة % غير موجودة', p_crn; end if;
  perform term_doc_put(p_term, 'sections', p_crn, s || jsonb_build_object('state', p_state));
  perform term_logit(p_term, 'section_state', jsonb_build_object('crn', p_crn, 'state', p_state));
  return term_sections(p_term);
end $$;

-- التجهيز بالنسخ (term_prepare) يخضع لقاعدة الإتاحة نفسها، وتُملأ تواريخ شعبه من تقويم الفصل
create or replace function doc_term_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.col = 'sections' and (select status from term where id = new.term) = 'future' then
    if not term_sections_open(new.term) then
      raise exception 'يُتاح إنشاء شعب هذا الفصل بعد نهاية الفصل السابق، أو بإتاحة مبكرة من مسؤول المنصة' using errcode = 'P0001'; end if;
    if coalesce(new.data->'dates', '[]'::jsonb) = '[]'::jsonb then
      new.data := new.data || jsonb_build_object('dates', term_dates_of((select data from doc_term where term = new.term and col = 'meta' and id = 'calendar'), new.data->'meets')); end if;
  end if;
  return new;
end $$;
drop trigger if exists a0_doc_term_guard on doc_term;
create trigger a0_doc_term_guard before insert on doc_term for each row execute function doc_term_guard();

-- شعب الفصل بحسب صلاحية القارئ: المدرب شعبه وحدها
create or replace function term_src(p_term text) returns table (col text, id text, data jsonb, crn text)
language plpgsql stable security definer set search_path = public as $$
begin
  if p_term = term_active_id() then
    return query select d.col, d.id, d.data, d.crn from doc d where term_scope_of(d.col, d.id) = 'term';
  else
    return query select d.col, d.id, d.data, d.crn from doc_term d where d.term = p_term;
  end if;
end $$;
create or replace function term_owner_filter() returns text      -- null: يرى الكل
language sql stable security definer set search_path = public as $$
  select case when me_role() in ('admin', 'head', 'viewer') or term_may_manage() then null else coalesce(my_legacy(), '~') end
$$;
create or replace function term_sections(p_term text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when me_role() is null then null else coalesce((select jsonb_agg(jsonb_build_object('crn', s.id, 'code', coalesce(s.data->>'code', (select g.data->>'code' from term_src(p_term) g where g.col = 'gsec' and (g.id = s.id or g.data->>'pair' = s.id) limit 1)),
      'course', s.data->>'course', 'kind', coalesce(s.data->>'mode', s.data->>'kind'), 'trainer', s.data->>'trainer',
      'trainerName', (select u.name from app_user u where u.legacy_id = s.data->>'trainer' limit 1), 'n', jsonb_array_length(coalesce(s.data->'rows', '[]'::jsonb)),
      'state', coalesce(s.data->>'state', 'نشطة'), 'pair', s.data->>'pair', 'meets', s.data->'meets', 'dates', jsonb_array_length(coalesce(s.data->'dates', '[]'::jsonb)),
      'grades', exists (select 1 from term_src(p_term) g where g.col = 'gsec' and g.id = s.id), 'rows', case when term_may_manage() then s.data->'rows' end)
      order by (s.data->>'order')::int nulls last, s.id) from term_src(p_term) s
    where s.col = 'sections' and (term_owner_filter() is null or s.data->>'trainer' = term_owner_filter())), '[]'::jsonb) end
$$;

-- ---------- لوحة الفصل ----------
-- عدد عمليات المزامنة (يُستكمل في 24_msync.sql بعمليات مسار)
create or replace function term_syncs(p_term text) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from sync_run where term = p_term and (term_owner_filter() is null or by_id = auth.uid())
$$;
create or replace function term_dash(p_term text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare own text := term_owner_filter(); t term; r jsonb; td int := (riyadh_today() - date '1899-12-30')::int;
begin
  if me_role() is null then raise exception 'سجّل الدخول أولاً' using errcode = '42501'; end if;
  select * into t from term where id = p_term;
  if not found then raise exception 'الفصل غير موجود'; end if;
  with src as materialized (select * from term_src(p_term)),
  sec as materialized (select s.id, s.data, s.data->>'trainer' tr from src s where s.col = 'sections' and (own is null or s.data->>'trainer' = own)),
  cal as materialized (select c->>1 h from src s, jsonb_array_elements(coalesce(s.data->'rows', '[]'::jsonb)) c where s.col = 'meta' and s.id = 'calendar' and (c->>0)::int <= td and c->>5 = 'نعم'),
  cells as (select count(*) exp, count(*) filter (where coalesce(m.data->'m'->(x->>'id')->>('d' || substr(dt, 7, 4) || substr(dt, 4, 2) || substr(dt, 1, 2)), '') <> '') got
            from sec s cross join lateral jsonb_array_elements(coalesce(s.data->'rows', '[]'::jsonb)) x cross join lateral jsonb_array_elements_text(coalesce(s.data->'dates', '[]'::jsonb)) dt
            left join src m on m.col = 'marks' and m.id = s.id where dt in (select h from cal)),
  gs as materialized (select g.id, g.data, (select m.data from src m where m.col = 'gmarks' and m.id = g.id) mk from src g where g.col = 'gsec' and (own is null or exists (select 1 from sec where sec.id = g.id))),
  gc as (select count(*) exp, count(*) filter (where grade_num(gs.mk->'g'->(x->>'id')->(c->>'k')) is not null) got
         from gs, jsonb_array_elements(coalesce(gs.data->'rows', '[]'::jsonb)) x, jsonb_array_elements(coalesce(gs.data->'comps', '[]'::jsonb)) c where coalesce((x->>'el')::boolean, false)),
  ex as (select distinct coalesce(gs.data->>'code', gs.data->>'name') co, k.key || ':' || (i->>'n') nm from gs, jsonb_each(coalesce(gs.data->'items', '{}'::jsonb)) k, jsonb_array_elements(case when jsonb_typeof(k.value) = 'array' then k.value else '[]'::jsonb end) i where i->>'n' ~ 'اختبار|شهري'
         union select distinct coalesce(gs.data->>'code', gs.data->>'name'), c->>'k' from gs, jsonb_array_elements(coalesce(gs.data->'comps', '[]'::jsonb)) c where c->>'desc' ~ 'نهائي')
  select jsonb_build_object('term', t.id, 'name', t.name, 'year', t.year_id, 'status', t.status, 'starts', t.starts, 'ends', t.ends, 'starts_h', t.starts_h, 'ends_h', t.ends_h,
    'own', own is not null,
    'courses', (select count(distinct data->>'course') from sec), 'sections', (select count(*) from sec),
    'trainees', (select count(distinct x->>'id') from sec, jsonb_array_elements(coalesce(sec.data->'rows', '[]'::jsonb)) x),
    'trainers', (select count(distinct tr) from sec),
    'att_exp', (select exp from cells), 'att_got', (select got from cells), 'gr_exp', (select exp from gc), 'gr_got', (select got from gc),
    'exams', (select count(*) from ex),
    'syncs', term_syncs(p_term),
    'warnings', (select count(*) from src where col = 'warnlog' and (own is null or exists (select 1 from sec where sec.id = src.crn))),
    'dreq', (select count(*) from src where col = 'dreq' and (own is null or exists (select 1 from sec where sec.id = src.crn))),
    'qr', (select count(*) from src where col = 'qrs' and (own is null or exists (select 1 from sec where sec.id = src.crn)))) into r;
  return r;
end $$;

-- المقارنة: فصول أو أعوام، كلٌّ في عموده دون دمج. المتدرب يُعد مرة واحدة داخل العام
create or replace function term_compare2(p_terms text[] default '{}', p_years int[] default '{}') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare x text; y int; out jsonb := '[]'::jsonb; d jsonb; a jsonb; tt text[];
begin
  if coalesce(me_role(), '') not in ('admin', 'head', 'viewer') then raise exception 'المقارنة لمسؤول المنصة ورئيس القسم وحساب الاطلاع' using errcode = '42501'; end if;
  foreach x in array coalesce(p_terms, '{}') loop
    if exists (select 1 from term where id = x) then d := term_dash(x); out := out || jsonb_build_array(d || jsonb_build_object('label', d->>'name')); end if;
  end loop;
  foreach y in array coalesce(p_years, '{}') loop
    select array_agg(id order by seq) into tt from term where year_id = y; if tt is null then continue; end if;
    a := jsonb_build_object('label', 'العام التدريبي ' || y, 'year', y, 'terms', to_jsonb(tt));
    select a || jsonb_build_object('sections', sum((q.d->>'sections')::int), 'att_exp', sum((q.d->>'att_exp')::int), 'att_got', sum((q.d->>'att_got')::int), 'gr_exp', sum((q.d->>'gr_exp')::int), 'gr_got', sum((q.d->>'gr_got')::int),
      'exams', sum((q.d->>'exams')::int), 'syncs', sum((q.d->>'syncs')::int), 'warnings', sum((q.d->>'warnings')::int), 'dreq', sum((q.d->>'dreq')::int), 'qr', sum((q.d->>'qr')::int)) into a
      from (select term_dash(i) d from unnest(tt) i) q;
    select a || jsonb_build_object('courses', count(distinct s.data->>'course'), 'trainers', count(distinct s.data->>'trainer'),
      'trainees', (select count(distinct r->>'id') from unnest(tt) i, term_src(i) z, jsonb_array_elements(coalesce(z.data->'rows', '[]'::jsonb)) r where z.col = 'sections')) into a
      from unnest(tt) i, term_src(i) s where s.col = 'sections';
    out := out || jsonb_build_array(a);
  end loop;
  return out;
end $$;

-- ---------- البحث في كل الفصول ----------
create or replace function ar_norm(p text) returns text language sql immutable set search_path = public as $$
  select lower(btrim(regexp_replace(translate(regexp_replace(coalesce(p, ''), '[ًٌٍَُِّْـ]', '', 'g'), 'أإآىةؤئ٠١٢٣٤٥٦٧٨٩', 'اااايهوي0123456789'), '\s+', ' ', 'g')))
$$;
create or replace function term_search(p_q text, p_term text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare own text := term_owner_filter(); qn text := ar_norm(p_q); act text := term_active_id(); r jsonb;
begin
  if me_role() is null then raise exception 'سجّل الدخول أولاً' using errcode = '42501'; end if;
  if length(qn) < 2 then raise exception 'اكتب حرفين على الأقل' using errcode = 'P0001'; end if;
  with s as materialized (
    select act as term, id, data from doc where col = 'sections' and act is not null
    union all select term, id, data from doc_term where col = 'sections'),
  f as (select s.* from s where (p_term is null or s.term = p_term) and (own is null or s.data->>'trainer' = own)),
  h as (select f.term, f.id, f.data, x->>'id' tid, x->>'name' nm from f, jsonb_array_elements(coalesce(f.data->'rows', '[]'::jsonb)) x
        where f.id like qn || '%' or ar_norm(f.data->>'course') like '%' || qn || '%' or (x->>'id') like qn || '%' or ar_norm(x->>'name') like '%' || qn || '%' limit 300)
  select coalesce(jsonb_agg(jsonb_build_object('term', h.term, 'termName', t.name, 'status', t.status, 'crn', h.id, 'course', h.data->>'course', 'kind', coalesce(h.data->>'mode', h.data->>'kind'),
      'trainer', (select u.name from app_user u where u.legacy_id = h.data->>'trainer' limit 1), 'id', h.tid, 'name', h.nm,
      'abs', (select count(*) from jsonb_each_text(coalesce(term_doc(h.term, 'marks', h.id)->'m'->h.tid, '{}'::jsonb)) c where c.value = 'غ'),
      'att', (select count(*) from jsonb_each_text(coalesce(term_doc(h.term, 'marks', h.id)->'m'->h.tid, '{}'::jsonb)) c where c.value <> ''),
      'grades', term_doc(h.term, 'gmarks', h.id)->'g'->h.tid) order by t.year_id desc, t.seq desc, h.id, h.nm), '[]'::jsonb) into r
    from h join term t on t.id = h.term;
  return r;
end $$;

-- ---------- تصحيح موثق في فصل سابق: خانة واحدة، لمسؤول المنصة، بسبب مكتوب ----------
create or replace function term_fix(p_term text, p_kind text, p_crn text, p_tid text, p_key text, p_val text, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t term; s jsonb; d jsonb; c text; root text; o jsonb; n jsonb; num numeric; err text; nmu text;
begin
  perform term_need_admin();
  select * into t from term where id = p_term;
  if not found or t.status not in ('closed', 'archived') then raise exception 'التصحيح الموثق للفصول المنتهية والمؤرشفة وحدها' using errcode = 'P0001'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'اكتب سبب التصحيح' using errcode = 'P0001'; end if;
  s := term_doc(p_term, 'sections', p_crn);
  if s is null or not (coalesce(s->'rows', '[]'::jsonb) @> jsonb_build_array(jsonb_build_object('id', p_tid))) then raise exception 'المتدرب % غير مسجل في الشعبة % في «%»', p_tid, p_crn, t.name using errcode = 'P0001'; end if;
  if p_kind = 'mark' then c := 'marks'; root := 'm';
    if p_key !~ '^d1[3-6][0-9]{6}$' or not (s->'dates' ? (substr(p_key, 8, 2) || '/' || substr(p_key, 6, 2) || '/' || substr(p_key, 2, 4))) then raise exception 'التاريخ خارج محاضرات الشعبة' using errcode = 'P0001'; end if;
    if p_val !~ '^(ح|غ|س|ث|م[0-9]{1,3}|)$' then raise exception 'رمز تحضير غير معروف' using errcode = 'P0001'; end if; n := to_jsonb(p_val);
  elsif p_kind = 'grade' then c := 'gmarks'; root := 'g';
    num := grade_num(to_jsonb(p_val)); err := grade_check(p_key, num, grade_comp_max(term_doc(p_term, 'gsec', p_crn), p_key));
    if num is null or err is not null then raise exception '%', coalesce(err, 'اكتب الدرجة') using errcode = 'P0001'; end if; n := to_jsonb(num);
  elsif p_kind = 'note' then c := 'notes'; root := 'n'; n := to_jsonb(left(p_val, 500));
  else raise exception 'نوع غير معروف'; end if;
  d := coalesce(term_doc(p_term, c, p_crn), '{}'::jsonb); o := d->root->p_tid->p_key;
  d := jsonb_deep_merge(d, jsonb_build_object(root, jsonb_build_object(p_tid, jsonb_build_object(p_key, n))));
  perform term_doc_put(p_term, c, p_crn, d);
  select name into nmu from app_user where id = auth.uid();
  insert into audit (by_id, by_name, act, crn, trainee_id, comp, old_val, new_val, det, term) values (auth.uid(), nmu, 'term-fix', p_crn, p_tid, p_key, o #>> '{}', n #>> '{}', btrim(p_reason), p_term);
  perform term_logit(p_term, 'fix', jsonb_build_object('kind', p_kind, 'crn', p_crn, 'trainee', p_tid, 'key', p_key, 'old', o, 'new', n, 'reason', btrim(p_reason)));
  return jsonb_build_object('old', o, 'new', n);
end $$;

-- ---------- النسخة الاحتياطية: تحقق بالاستعادة الفعلية ----------
alter table haader_backup.snap add column if not exists verified_at timestamptz;
alter table haader_backup.snap add column if not exists verify jsonb;
create or replace function haader_backup.verify(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public, haader_backup as $$
declare s haader_backup.snap; tb text; want int; got int; cols text; res jsonb := '{}'::jsonb; ok boolean := true; h text; tot int := 0;
begin
  select * into s from haader_backup.snap where id = p_id;
  if not found then raise exception 'النسخة غير موجودة'; end if;
  for tb, want in select key, value::int from jsonb_each_text(s.tables) loop
    if to_regclass('public.' || quote_ident(tb)) is null then res := res || jsonb_build_object(tb, 'الجدول غير موجود الآن'); ok := false; continue; end if;
    select string_agg(quote_ident(attname), ', ' order by attnum) into cols from pg_attribute
      where attrelid = ('public.' || quote_ident(tb))::regclass and attnum > 0 and not attisdropped and attgenerated = '';
    execute 'drop table if exists pg_temp.hv_t';
    execute format('create temp table hv_t as select %s from public.%I with no data', cols, tb);
    execute format('insert into pg_temp.hv_t select %s from haader_backup.row r cross join lateral jsonb_populate_record(null::public.%I, r.data) x where r.snap_id = $1 and r.tbl = $2', (select string_agg('x.' || c, ', ' order by o) from unnest(string_to_array(cols, ', ')) with ordinality u(c, o)), tb) using p_id, tb;
    get diagnostics got = row_count; tot := tot + got;
    if got <> want then ok := false; res := res || jsonb_build_object(tb, format('%s من %s', got, want)); end if;
    if tb = 'doc' then
      execute $q$ select md5(coalesce(string_agg(col || '|' || id || '|' || data::text, E'\n' order by col, id), '')) from pg_temp.hv_t $q$ into h;
      if h is distinct from s.doc_md5 then ok := false; res := res || jsonb_build_object('doc_md5', 'مختلفة'); end if;
    end if;
  end loop;
  execute 'drop table if exists pg_temp.hv_t';
  res := jsonb_build_object('ok', ok, 'tables', (select count(*) from jsonb_object_keys(s.tables)), 'rows', tot, 'doc_md5', h = s.doc_md5, 'diff', res);
  update haader_backup.snap set verified_at = now(), verify = res where id = p_id;
  return res;
end $$;

-- الاستعادة الفعلية لبيانات المنصة والفصول من نسخة (تُنفَّذ من لوحة القاعدة وحدها، لا من المنصة)
-- تأخذ نسخة قبل الاستعادة أولاً، وتتحقق من البصمة قبل أن تكتمل، وإلا أُلغيت كاملة
create or replace function haader_backup.restore(p_id bigint, p_confirm text) returns jsonb
language plpgsql security definer set search_path = public, haader_backup as $$
declare s haader_backup.snap; v jsonb; pre bigint; tb text; cols text; h text;
begin
  if p_confirm is distinct from 'استعادة ' || p_id then raise exception 'للتأكيد مرّر النص: استعادة %', p_id; end if;
  v := haader_backup.verify(p_id);
  if not (v->>'ok')::boolean then raise exception 'النسخة % لم تجتز التحقق: %', p_id, v; end if;
  select * into s from haader_backup.snap where id = p_id;
  pre := haader_backup.take('manual', 'قبل الاستعادة من النسخة ' || p_id);
  lock table term, doc, doc_term in access exclusive mode;
  alter table doc disable trigger user;
  delete from doc; delete from doc_term; delete from term_snapshot; delete from term; delete from training_year;
  foreach tb in array array['training_year', 'term', 'term_snapshot', 'doc', 'doc_term'] loop
    if not s.tables ? tb then continue; end if;
    select string_agg(quote_ident(attname), ', ' order by attnum) into cols from pg_attribute
      where attrelid = ('public.' || tb)::regclass and attnum > 0 and not attisdropped and attgenerated = '' and not (tb = 'term' and attname = 'open_early');
    execute format('insert into public.%I (%s) select %s from haader_backup.row r cross join lateral jsonb_populate_record(null::public.%I, r.data) x where r.snap_id = $1 and r.tbl = $2', tb, cols,
      (select string_agg('x.' || c, ', ' order by o) from unnest(string_to_array(cols, ', ')) with ordinality u(c, o)), tb) using p_id, tb;
  end loop;
  update doc set term = term_active_id() where term is null and term_scope_of(col, id) = 'term';
  alter table doc enable trigger user;
  select md5(coalesce(string_agg(col || '|' || id || '|' || data::text, E'\n' order by col, id), '')) into h from doc;
  if h is distinct from s.doc_md5 then raise exception 'اختلفت البصمة بعد الاستعادة، أُلغيت العملية كاملة'; end if;
  perform term_logit(term_active_id(), 'restore', jsonb_build_object('snap', p_id, 'before', pre));
  return jsonb_build_object('ok', true, 'restored', p_id, 'before', pre);
end $$;
revoke all on function haader_backup.verify(bigint), haader_backup.restore(bigint, text) from public, anon, authenticated;

create or replace function backup_verify(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public, haader_backup as $$
declare r jsonb;
begin
  perform term_need_admin();
  r := haader_backup.verify(p_id);
  perform term_logit(term_active_id(), 'backup_verify', jsonb_build_object('snap', p_id, 'ok', r->'ok', 'rows', r->'rows'));
  return r;
end $$;
create or replace function backup_list(p_limit int default 60) returns jsonb
language plpgsql stable security definer set search_path = public, haader_backup as $$
declare sched text;
begin
  perform term_need_admin();
  begin
    execute 'select schedule from cron.job where jobname = ''haader-weekly-backup''' into sched;
  exception when others then sched := null;
  end;
  return jsonb_build_object(
    'schedule', sched,
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'id', id, 'taken_at', taken_at, 'kind', kind, 'term', term, 'week', week, 'note', note,
        'total_rows', total_rows, 'bytes', bytes, 'verified_at', verified_at, 'verify', verify) order by id desc)
      from (select * from haader_backup.snap order by id desc limit greatest(1, least(p_limit, 500))) s), '[]'::jsonb),
    'count', (select count(*) from haader_backup.snap),
    'total_bytes', (select coalesce(sum(bytes), 0) from haader_backup.snap),
    'last_run', (select jsonb_build_object('at', at, 'result', result) from haader_backup.run_log order by at desc limit 1));
end $$;

-- ---------- الصلاحيات ----------
revoke all on function hijri_bits(), hijri_of(date), greg_of(text), riyadh_today(), req_term(), term_week_name(int), term_calendar_rows(date, date), term_dates_of(jsonb, jsonb), ar_norm(text),
  term_calendar_make(text), term_doc(text, text, text), term_doc_put(text, text, text, jsonb), term_src(text), term_owner_filter(), term_need_ended(text), grade_import_term_guard(),
  term_prev(text), term_sections_open(text), term_may_manage(), doc_term_guard() from public, anon, authenticated;
revoke all on function term_manager_set(text, boolean), term_managers(), term_save(text, jsonb), term_section_save(text, jsonb), term_section_state(text, text, text), term_sections(text),
  term_dash(text), term_compare2(text[], int[]), term_search(text, text), term_fix(text, text, text, text, text, text, text), backup_verify(bigint) from public, anon;
grant execute on function term_manager_set(text, boolean), term_managers(), term_save(text, jsonb), term_section_save(text, jsonb), term_section_state(text, text, text), term_sections(text),
  term_dash(text), term_compare2(text[], int[]), term_search(text, text), term_fix(text, text, text, text, text, text, text), backup_verify(bigint) to authenticated;
-- يستدعيها الحارس والقيم الافتراضية بصلاحية الكاتب
grant execute on function req_term(), hijri_bits(), hijri_of(date), riyadh_today() to authenticated;

-- ---------- البيانات: الأسماء بالعام، والعام 1451، وتاريخا الفصل الأول ----------
do $$
declare y int := 1451;
begin
  update term set name = name || ' ' || year_id where name in ('الفصل التدريبي الأول', 'الفصل التدريبي الثاني', 'الفصل الصيفي');
  if not exists (select 1 from training_year where id = y) then
    insert into training_year (id) values (y);
    insert into term (id, year_id, seq, name) values (y || '-1', y, 1, 'الفصل التدريبي الأول ' || y), (y || '-2', y, 2, 'الفصل التدريبي الثاني ' || y);
  end if;
  -- النهاية 29/07/1448 كما حددها المسؤول، والبداية أول يوم في تقويم المنصة المعتمد لهذا الفصل
  if exists (select 1 from term where id = '1448-1' and ends is null) then
    update term set ends = greg_of('29/07/1448'), ends_h = '29/07/1448',
      starts = coalesce(starts, (select min(date '1899-12-30' + (r->>0)::int) from doc, jsonb_array_elements(coalesce(data->'rows', '[]'::jsonb)) r where col = 'meta' and id = 'calendar' and r->>1 like '%/1448')),
      updated_at = now() where id = '1448-1';
    update term set starts_h = hijri_of(starts) where id = '1448-1' and starts is not null;
    insert into term_log (term, action, detail) values ('1448-1', 'update', jsonb_build_object('ends_h', '29/07/1448', 'note', 'تحديد تاريخي الفصل ومعرّف الفصل على السجلات'));
  end if;
end $$;
