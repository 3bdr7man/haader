-- ====================================================================
-- منصة حاضر — الأعوام والفصول التدريبية
--
-- الفكرة: جدول doc يبقى كما هو ويحمل بيانات الفصل النشط والبيانات العامة.
-- بيانات الفصول الأخرى (المستقبلية المجهزة، والمغلقة، والمؤرشفة) تُحفظ في
-- doc_term مفتاحها (الفصل، المجموعة، المعرف). تفعيل فصل ينقل بيانات الفصل
-- النشط إلى doc_term ويعيد بيانات الفصل الجديد إلى doc في معاملة واحدة،
-- ويتحقق من الأعداد قبل أن يكتمل. لا يتغير شيء في مسارات الكتابة الحالية
-- ولا في السياسات ولا الزنادات، فتبقى كل وظائف المنصة تعمل كما هي.
--
-- الصلاحيات: إنشاء الأعوام والفصول وتفعيلها وإغلاقها وأرشفتها لمسؤول المنصة
-- وحده، وتُفرض هنا في القاعدة لا في الواجهة. الجداول لا تُكتب مباشرة من
-- الواجهة أبداً، بل عبر الدوال وحدها، وكل عملية تُسجَّل في term_log.
--
-- قبل التطبيق على الخادم: نسخة احتياطية كاملة لجدول doc.
-- ====================================================================

-- ---------- 1) الجداول ----------
create table if not exists training_year (
  id smallint primary key check (id between 1400 and 1600),          -- سنة البداية الهجرية: 1448 تعني 1448-1449
  label text generated always as (id::text || '-' || (id + 1)::text) stored,
  created_at timestamptz not null default now(),
  created_by uuid
);

create table if not exists term (
  id text primary key,                                                -- مثل 1448-1
  year_id smallint not null references training_year (id),
  seq smallint not null check (seq in (1, 2, 3)),                     -- 3 = الفصل الصيفي
  name text not null,
  starts date,
  ends date,
  status text not null default 'future' check (status in ('future', 'active', 'closed', 'archived')),
  note text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (year_id, seq),
  check (id = year_id::text || '-' || seq::text),
  check (starts is null or ends is null or ends >= starts)
);
-- فصل نشط واحد فقط في أي وقت
create unique index if not exists term_one_active on term ((true)) where status = 'active';

create table if not exists term_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  by uuid,
  term text,
  action text not null,
  detail jsonb not null default '{}'::jsonb
);

create table if not exists term_snapshot (
  term text primary key references term (id),
  at timestamptz not null default now(),
  stats jsonb not null
);

create table if not exists doc_term (
  term text not null references term (id),
  col text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  crn text,
  updated_at timestamptz not null,
  updated_by uuid,
  moved_at timestamptz not null default now(),
  primary key (term, col, id)
);
create index if not exists doc_term_crn on doc_term (term, crn);

-- ---------- 2) تصنيف البيانات: خاصة بالفصل أم عامة ----------
-- ما لا يعرفه التصنيف يوقف التفعيل حتى يُصنَّف، فلا يُنقل شيء دون قصد.
create or replace function term_scope_of(p_col text, p_id text) returns text
language sql immutable as $$
  select case
    when p_col = 'meta' then case
      when p_id in ('calendar', 'excuses', 'reinstated', 'lectures', 'timeline', 'audit', 'rayat') then 'term'
      when p_id in ('org', 'settings', 'qrkey', 'versions', 'mail', 'claudelog') then 'global'
    end
    when p_col like 'glog/%' or p_col like 'glogs/%' then 'term'
    when p_col in ('sections', 'marks', 'notes', 'qrs', 'gsec', 'gmarks', 'gsnap', 'gops', 'gvis',
                   'dlist', 'dreq', 'exc', 'warnlog', 'glog', 'glogs') then 'term'
    when p_col in ('accounts', 'tacc', 'logins', 'bosla', 'bviol', 'bcase', 'bforms', 'gcfg') then 'global'
  end
$$;

-- ---------- 3) أدوات داخلية ----------
create or replace function term_active_id() returns text
language sql stable security definer set search_path = public as $$
  select id from term where status = 'active'
$$;

create or replace function term_need_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(me_role(), '') <> 'admin' then
    raise exception 'إدارة الأعوام والفصول التدريبية لمسؤول المنصة وحده' using errcode = '42501';
  end if;
end $$;

create or replace function term_logit(p_term text, p_action text, p_detail jsonb default '{}'::jsonb) returns void
language sql security definer set search_path = public as $$
  insert into term_log (by, term, action, detail) values (auth.uid(), p_term, p_action, coalesce(p_detail, '{}'::jsonb))
$$;

-- إحصاءات فصل من مكانه الحالي (doc للنشط، doc_term لغيره)
create or replace function term_stats(p_term text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  act boolean := p_term = term_active_id();
  r jsonb;
begin
  with src as (
    select col, id, data from doc where act and term_scope_of(col, id) = 'term'
    union all
    select col, id, data from doc_term where not act and term = p_term
  )
  select jsonb_build_object(
    'sections', count(*) filter (where col = 'sections'),
    'trainees', (select count(distinct x->>'id') from src s, jsonb_array_elements(coalesce(s.data->'rows', '[]'::jsonb)) x where s.col = 'sections'),
    'trainers', count(distinct data->>'trainer') filter (where col = 'sections'),
    'courses', count(distinct data->>'course') filter (where col = 'sections'),
    'attendance', coalesce((select sum((select count(*) from jsonb_object_keys(case when jsonb_typeof(s.data->'m') = 'object' then s.data->'m' else '{}'::jsonb end))) from src s where s.col = 'marks'), 0),
    'qr', count(*) filter (where col = 'qrs'),
    'dreq', count(*) filter (where col = 'dreq'),
    'dlist', count(*) filter (where col = 'dlist'),
    'exc', count(*) filter (where col = 'exc'),
    'warnings', count(*) filter (where col = 'warnlog'),
    'grade_sections', count(*) filter (where col = 'gsec'),
    'docs', count(*)
  ) into r from src;
  return r;
end $$;

-- نقل بيانات الفصل النشط إلى doc_term (عند الإغلاق أو التبديل). الزنادات معطلة
-- داخل المعاملة نفسها حتى تبقى البيانات وتواريخها كما هي تماماً.
create or replace function term_move_out(p_term text) returns int
language plpgsql security definer set search_path = public as $$
declare n_in int; n_del int;
begin
  if exists (select 1 from doc_term where term = p_term) then
    raise exception 'يوجد للفصل % بيانات محفوظة مسبقاً، فلا يُنقل فوقها', p_term;
  end if;
  insert into doc_term (term, col, id, data, crn, updated_at, updated_by)
    select p_term, col, id, data, crn, updated_at, updated_by from doc where term_scope_of(col, id) = 'term';
  get diagnostics n_in = row_count;
  delete from doc where term_scope_of(col, id) = 'term';
  get diagnostics n_del = row_count;
  if n_in <> n_del then raise exception 'اختلف عدد السجلات المنقولة (% مقابل %)، أُلغيت العملية كاملة', n_in, n_del; end if;
  return n_in;
end $$;

create or replace function term_move_in(p_term text) returns int
language plpgsql security definer set search_path = public as $$
declare n_in int; n_del int;
begin
  if exists (select 1 from doc where term_scope_of(col, id) = 'term') then
    raise exception 'ما زالت في المنصة بيانات فصل نشط، فلا تُدمج معها بيانات فصل آخر';
  end if;
  insert into doc (col, id, data, crn, updated_at, updated_by)
    select col, id, data, crn, updated_at, updated_by from doc_term where term = p_term;
  get diagnostics n_in = row_count;
  delete from doc_term where term = p_term;
  get diagnostics n_del = row_count;
  if n_in <> n_del then raise exception 'اختلف عدد السجلات المنقولة (% مقابل %)، أُلغيت العملية كاملة', n_in, n_del; end if;
  return n_in;
end $$;

create or replace function term_check_known() returns void
language plpgsql stable security definer set search_path = public as $$
declare u text;
begin
  select string_agg(distinct case when col = 'meta' then 'meta/' || id else col end, '، ') into u
    from doc where term_scope_of(col, id) is null;
  if u is not null then
    raise exception 'في المنصة بيانات غير مصنفة (%). صنّفها قبل تغيير الفصل حتى لا تختلط بين الفصول', u;
  end if;
end $$;

-- ---------- 4) القراءة ----------
-- حالة الأعوام والفصول: لكل من دخل المنصة من الكادر
create or replace function term_state() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when me_role() is null then null else jsonb_build_object(
    'active', term_active_id(),
    'admin', me_role() = 'admin',
    'years', coalesce((select jsonb_agg(jsonb_build_object('id', y.id, 'label', y.label,
        'terms', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'seq', t.seq, 'name', t.name, 'starts', t.starts, 'ends', t.ends,
                   'status', t.status, 'note', t.note, 'staged', (select count(*) from doc_term d where d.term = t.id),
                   'snapshot', (select s.stats from term_snapshot s where s.term = t.id)) order by t.seq) from term t where t.year_id = y.id), '[]'::jsonb))
      order by y.id) from training_year y), '[]'::jsonb)
  ) end
$$;

create or replace function term_compare(p_terms text[]) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t text; out jsonb := '[]'::jsonb;
begin
  if coalesce(me_role(), '') not in ('admin', 'head', 'viewer') then
    raise exception 'المقارنة بين الفصول لمسؤول المنصة ورئيس القسم وحساب الاطلاع' using errcode = '42501';
  end if;
  foreach t in array p_terms loop
    if exists (select 1 from term where id = t) then
      out := out || jsonb_build_array(jsonb_build_object('term', t, 'name', (select name from term where id = t),
        'year', (select y.label from term x join training_year y on y.id = x.year_id where x.id = t),
        'status', (select status from term where id = t),
        'stats', coalesce((select stats from term_snapshot where term = t), term_stats(t))));
    end if;
  end loop;
  return out;
end $$;

create or replace function term_log_list(p_limit int default 200) returns setof term_log
language sql stable security definer set search_path = public as $$
  select * from term_log where me_role() in ('admin', 'head', 'viewer') order by id desc limit least(greatest(coalesce(p_limit, 200), 1), 1000)
$$;

-- ---------- 5) الإدارة (مسؤول المنصة وحده) ----------
create or replace function term_year_add(p_year int) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform term_need_admin();
  if p_year is null or p_year < 1400 or p_year > 1600 then raise exception 'سنة غير صالحة'; end if;
  if exists (select 1 from training_year where id = p_year) then raise exception 'العام التدريبي %-% موجود مسبقاً', p_year, p_year + 1; end if;
  insert into training_year (id, created_by) values (p_year, auth.uid());
  insert into term (id, year_id, seq, name, created_by, updated_by) values
    (p_year || '-1', p_year, 1, 'الفصل التدريبي الأول', auth.uid(), auth.uid()),
    (p_year || '-2', p_year, 2, 'الفصل التدريبي الثاني', auth.uid(), auth.uid());
  perform term_logit(null, 'year_add', jsonb_build_object('year', p_year));
  return term_state();
end $$;

create or replace function term_summer_add(p_year int) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform term_need_admin();
  if not exists (select 1 from training_year where id = p_year) then raise exception 'العام التدريبي غير موجود'; end if;
  if exists (select 1 from term where year_id = p_year and seq = 3) then raise exception 'الفصل الصيفي موجود مسبقاً'; end if;
  insert into term (id, year_id, seq, name, created_by, updated_by) values (p_year || '-3', p_year, 3, 'الفصل الصيفي', auth.uid(), auth.uid());
  perform term_logit(p_year || '-3', 'summer_add');
  return term_state();
end $$;

create or replace function term_update(p_term text, p_name text, p_starts date, p_ends date, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t term;
begin
  perform term_need_admin();
  select * into t from term where id = p_term for update;
  if not found then raise exception 'الفصل غير موجود'; end if;
  if t.status = 'archived' then raise exception 'الفصل المؤرشف لا يُعدَّل'; end if;
  if nullif(trim(p_name), '') is null then raise exception 'اكتب اسم الفصل'; end if;
  update term set name = trim(p_name), starts = p_starts, ends = p_ends, note = nullif(trim(coalesce(p_note, '')), ''),
                  updated_at = now(), updated_by = auth.uid() where id = p_term;
  perform term_logit(p_term, 'update', jsonb_build_object('name', p_name, 'starts', p_starts, 'ends', p_ends,
    'before', jsonb_build_object('name', t.name, 'starts', t.starts, 'ends', t.ends)));
  return term_state();
end $$;

-- تفعيل فصل: المستقبلي مباشرة، والمغلق بسبب مكتوب، والمؤرشف لا يُعاد فتحه أبداً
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
    raise exception 'إعادة فتح فصل مغلق تحتاج سبباً مكتوباً';
  end if;
  lock table doc in exclusive mode;                                   -- لا كتابة أثناء النقل
  perform term_check_known();
  if to_regprocedure('haader_backup.take(text,text)') is not null then   -- نسخة احتياطية قبل النقل
    perform haader_backup.take('before_term_change', 'قبل تفعيل ' || p_term);
  end if;
  cur := term_active_id();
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

-- إغلاق الفصل النشط: تُحفظ بياناته كما هي، وتتوقف الكتابة في بيانات الفصول حتى يُفعَّل فصل
create or replace function term_close(p_term text, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform term_need_admin();
  lock table term in exclusive mode;
  if term_active_id() is distinct from p_term then raise exception 'يُغلق الفصل النشط وحده'; end if;
  lock table doc in exclusive mode;
  perform term_check_known();
  if to_regprocedure('haader_backup.take(text,text)') is not null then
    perform haader_backup.take('before_term_change', 'قبل إغلاق ' || p_term);
  end if;
  alter table doc disable trigger user;
  n := term_move_out(p_term);
  alter table doc enable trigger user;
  update term set status = 'closed', updated_at = now(), updated_by = auth.uid() where id = p_term;
  perform term_logit(p_term, 'close', jsonb_build_object('moved_out', n, 'reason', nullif(trim(coalesce(p_reason, '')), '')));
  return term_state();
end $$;

create or replace function term_archive(p_term text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t term; s jsonb;
begin
  perform term_need_admin();
  select * into t from term where id = p_term for update;
  if not found then raise exception 'الفصل غير موجود'; end if;
  if t.status <> 'closed' then raise exception 'يؤرشف الفصل بعد إغلاقه'; end if;
  s := term_stats(p_term);
  insert into term_snapshot (term, stats) values (p_term, s) on conflict (term) do update set stats = excluded.stats, at = now();
  update term set status = 'archived', updated_at = now(), updated_by = auth.uid() where id = p_term;
  perform term_logit(p_term, 'archive', jsonb_build_object('stats', s));
  return term_state();
end $$;

-- تجهيز فصل مستقبلي بنسخ إعداد الشعب من فصل آخر، دون متدربين ولا تحضير ولا طلبات.
-- p_map: {"الرقم المرجعي القديم": "الرقم المرجعي الجديد"}، وما لم يُذكر لا يُنسخ.
create or replace function term_prepare(p_from text, p_to text, p_map jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  tt term; act boolean; k text; v text; s jsonb; n int := 0; olds text[] := '{}'; news text[] := '{}';
begin
  perform term_need_admin();
  select * into tt from term where id = p_to for update;
  if not found or tt.status <> 'future' then raise exception 'يُجهَّز الفصل المستقبلي وحده'; end if;
  if not exists (select 1 from term where id = p_from) then raise exception 'فصل المصدر غير موجود'; end if;
  if p_map is null or jsonb_typeof(p_map) <> 'object' or p_map = '{}'::jsonb then raise exception 'حدد الشعب المنسوخة وأرقامها الجديدة'; end if;
  act := p_from = term_active_id();
  for k, v in select key, trim(value) from jsonb_each_text(p_map) loop
    if v !~ '^[0-9A-Za-z_-]{2,20}$' then raise exception 'رقم الشعبة الجديد غير صالح: %', v; end if;
    if v = any (news) then raise exception 'الرقم % مكرر', v; end if;
    if exists (select 1 from doc_term where term = p_to and col = 'sections' and id = v) then raise exception 'الشعبة % مجهزة مسبقاً في الفصل الجديد', v; end if;
    olds := olds || k; news := news || v;
  end loop;
  for i in 1 .. coalesce(array_length(olds, 1), 0) loop
    if act then select data into s from doc where col = 'sections' and id = olds[i];
    else select data into s from doc_term where term = p_from and col = 'sections' and id = olds[i]; end if;
    if s is null then raise exception 'الشعبة % غير موجودة في فصل المصدر', olds[i]; end if;
    s := (s - 'rows' - 'dates' - 'pair') || jsonb_build_object('crn', news[i], 'rows', '[]'::jsonb, 'dates', '[]'::jsonb, 'copied_from', jsonb_build_object('term', p_from, 'crn', olds[i]));
    if s ? 'sheet' then s := jsonb_set(s, '{sheet}', to_jsonb(replace(s->>'sheet', olds[i], news[i]))); end if;
    if s ? 'title' then s := jsonb_set(s, '{title}', to_jsonb(replace(s->>'title', olds[i], news[i]))); end if;
    insert into doc_term (term, col, id, data, crn, updated_at, updated_by) values
      (p_to, 'sections', news[i], s, news[i], now(), auth.uid()),
      (p_to, 'marks', news[i], '{"m":{}}'::jsonb, news[i], now(), auth.uid()),
      (p_to, 'notes', news[i], '{"n":{}}'::jsonb, news[i], now(), auth.uid());
    n := n + 1;
  end loop;
  -- الشعب المزدوجة (نظري وعملي) تبقى مزدوجة إن نُسختا معاً
  update doc_term d set data = d.data || jsonb_build_object('pair', news[array_position(olds, src.pair)])
    from (select news[i] nid, case when act then (select data->>'pair' from doc where col = 'sections' and id = olds[i])
                                    else (select data->>'pair' from doc_term where term = p_from and col = 'sections' and id = olds[i]) end pair
            from generate_series(1, coalesce(array_length(olds, 1), 0)) i) src
   where d.term = p_to and d.col = 'sections' and d.id = src.nid and src.pair = any (olds);
  perform term_logit(p_to, 'prepare', jsonb_build_object('from', p_from, 'sections', n, 'map', p_map));
  return term_state();
end $$;

-- إلغاء تجهيز فصل مستقبلي (لم يُفعَّل بعد) لإعادة التجهيز
create or replace function term_unprepare(p_term text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform term_need_admin();
  if not exists (select 1 from term where id = p_term and status = 'future') then raise exception 'يُلغى تجهيز الفصل المستقبلي وحده'; end if;
  delete from doc_term where term = p_term; get diagnostics n = row_count;
  perform term_logit(p_term, 'unprepare', jsonb_build_object('removed', n));
  return term_state();
end $$;

-- ---------- 6) حارس: لا كتابة في بيانات الفصول حين لا يوجد فصل نشط ----------
create or replace function term_write_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if term_scope_of(new.col, new.id) = 'term' and exists (select 1 from term) and term_active_id() is null then
    raise exception 'لا يوجد فصل تدريبي نشط، فالبيانات للاطلاع فقط حتى يفعّل مسؤول المنصة فصلاً' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists a00_term_guard on doc;
create trigger a00_term_guard before insert or update on doc for each row execute function term_write_guard();

-- ---------- 7) صلاحيات القراءة والكتابة ----------
alter table training_year enable row level security;
alter table term enable row level security;
alter table term_log enable row level security;
alter table term_snapshot enable row level security;
alter table doc_term enable row level security;
revoke all on training_year, term, term_log, term_snapshot, doc_term from anon, authenticated;
revoke all on sequence term_log_id_seq from anon, authenticated;

drop policy if exists ty_read on training_year;
create policy ty_read on training_year for select to authenticated using (me_role() is not null);
drop policy if exists term_read on term;
create policy term_read on term for select to authenticated using (me_role() is not null);
drop policy if exists tsnap_read on term_snapshot;
create policy tsnap_read on term_snapshot for select to authenticated using (me_role() in ('admin', 'head', 'viewer'));

-- بيانات الفصول السابقة: بالقواعد نفسها التي تحكم بيانات الفصل النشط،
-- وصاحب الشعبة هو مدربها في ذلك الفصل لا في الفصل الحالي.
create or replace function doc_term_may_see(p_term text, p_col text, p_id text, p_crn text, p_data jsonb) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when me_role() is null then false
    when me_role() in ('admin', 'head', 'viewer') then p_col <> 'logins' or me_role() = 'admin'
    when p_col = 'logins' then false
    when p_col in ('glog', 'glogs') then p_id = auth.uid()::text or p_id = 'acc-' || my_legacy()
    when p_col like 'glog/%' or p_col like 'glogs/%' then split_part(p_col, '/', 2) in (auth.uid()::text, 'acc-' || my_legacy())
    when p_crn is null then true
    else (select d.data->>'trainer' from doc_term d where d.term = p_term and d.col = 'sections' and d.id = p_crn) = my_legacy()
  end
$$;
drop policy if exists dt_read on doc_term;
create policy dt_read on doc_term for select to authenticated using (doc_term_may_see(term, col, id, crn, data));
grant select on training_year, term, term_snapshot, doc_term to authenticated;

-- الدوال الداخلية لا تُستدعى من الواجهة
revoke all on function term_move_out(text), term_move_in(text), term_check_known(), term_logit(text, text, jsonb),
  term_need_admin(), term_stats(text), term_write_guard() from public, anon, authenticated;
revoke all on function term_active_id(), term_state(), term_compare(text[]), term_log_list(int), term_year_add(int), term_summer_add(int),
  term_update(text, text, date, date, text), term_activate(text, text), term_close(text, text), term_archive(text),
  term_prepare(text, text, jsonb), term_unprepare(text), doc_term_may_see(text, text, text, text, jsonb) from public, anon;
grant execute on function term_active_id(), term_state(), term_compare(text[]), term_log_list(int), term_year_add(int), term_summer_add(int),
  term_update(text, text, date, date, text), term_activate(text, text), term_close(text, text), term_archive(text),
  term_prepare(text, text, jsonb), term_unprepare(text), doc_term_may_see(text, text, text, text, jsonb) to authenticated;

-- ---------- 8) البداية: الأعوام الثلاثة الأولى، والبيانات الحالية هي الفصل الأول 1448 ----------
-- لا تُنقل أي بيانات هنا: ما في المنصة اليوم يبقى في مكانه ويُعدّ بيانات الفصل 1448-1.
do $$
begin
  if not exists (select 1 from term) then
    insert into training_year (id) values (1448), (1449), (1450);
    insert into term (id, year_id, seq, name, status) values
      ('1448-1', 1448, 1, 'الفصل التدريبي الأول', 'active'),
      ('1448-2', 1448, 2, 'الفصل التدريبي الثاني', 'future'),
      ('1449-1', 1449, 1, 'الفصل التدريبي الأول', 'future'),
      ('1449-2', 1449, 2, 'الفصل التدريبي الثاني', 'future'),
      ('1450-1', 1450, 1, 'الفصل التدريبي الأول', 'future'),
      ('1450-2', 1450, 2, 'الفصل التدريبي الثاني', 'future');
    insert into term_log (term, action, detail) values ('1448-1', 'init', jsonb_build_object('note', 'البيانات الموجودة عند التطبيق هي بيانات هذا الفصل، ولم يُنقل منها شيء'));
  end if;
end $$;
