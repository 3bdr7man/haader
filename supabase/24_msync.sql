-- ====================================================================
-- منصة حاضر — مزامنة الدرجات من منصة مسار
--
-- المصدر: حزمة درجات ينشئها المدرب في مسار (النتائج المعتمدة هناك)، تُحمَّل هنا مرة واحدة
-- وتبقى في القاعدة، ثم تُزامَن لكل المقررات أو لمقرر أو لشعبة أو لاختبار، أو تُعاد للناقص وحده.
--
-- الوحدة المنفذة: اختبار واحد في شعبة واحدة، في معاملة واحدة. لا تمس شعبة أخرى أبداً.
-- الكتابة تمر بدالة grades_import نفسها (الصلاحية، والتجميد، والحدود، والسجل، والتراجع).
-- الحالة النهائية لا تُحدد عند الكتابة، بل في طلب مستقل (msync_verify) يعيد قراءة المحفوظ ويقارنه.
-- كل شيء مربوط بالفصل: حزمة فصل آخر تُرفض، ولا يُنفَّذ إلا على الفصل النشط.
-- ====================================================================

create table if not exists msync_src (
  id bigserial primary key,
  term text not null,
  exam text not null, title text not null, course text, code text,
  max numeric not null check (max > 0),
  target jsonb not null default '{}'::jsonb,        -- {comp, item, map:{شعبة مسار: شعبة حاضر}, step}
  rows jsonb not null,                              -- [{id, name, sec, crn, score, max, st, why, n}]
  made_at timestamptz, sha text not null,
  at timestamptz not null default now(), by_uid uuid, by_legacy text, by_name text
);
create index if not exists msync_src_idx on msync_src (term, exam, id desc);

create table if not exists msync_run (
  id text primary key, batch text, term text not null,
  at timestamptz not null default now(), done_at timestamptz,
  by_uid uuid, by_name text, mode text not null default 'sync' check (mode in ('sync', 'retry')), parent text,
  src bigint references msync_src (id), exam text not null, title text not null, crn text not null, course text, code text, target text,
  status text not null default 'running' check (status in ('running', 'ok', 'partial', 'fail')),
  n_all int not null default 0, n_target int not null default 0, n_ok int not null default 0, n_fail int not null default 0,
  n_exist int not null default 0, n_kept int not null default 0, n_mismatch int not null default 0, n_none int not null default 0,
  lines jsonb not null default '[]'::jsonb, error text, gi text
);
create index if not exists msync_run_idx on msync_run (term, at desc);
alter table msync_src enable row level security; alter table msync_run enable row level security;
revoke all on msync_src, msync_run from anon, authenticated;
revoke all on sequence msync_src_id_seq from anon, authenticated;

insert into integ_system (id, name, sort, endpoint, auth_method, conn_note) values
  ('masar', 'منصة مسار (المعمل الافتراضي)', 3, 'https://claude.ai/artifact/Qua5efcWNjLNRmDg5BvaWj', 'حزمة درجات ينسخها المدرب من مسار', 'لا تحفظ حاضر أي كلمة مرور لمسار.')
on conflict (id) do nothing;
insert into integ_service (id, system, name, descr, impl, visible, enabled, sort) values
  ('masar.grades', 'masar', 'مزامنة الدرجات من مسار', 'رصد نتائج اختبارات مسار المعتمدة في درجات حاضر، لكل شعبة على حدة، مع التحقق بعد الحفظ.', true, true, true, 1)
on conflict (id) do nothing;

create or replace function msync_need() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if me_role() is null then raise exception 'انتهت الجلسة. سجّل الدخول من جديد.' using errcode = '42501'; end if;
  if not svc_allowed('masar.grades') then raise exception 'مزامنة الدرجات من مسار معطلة أو غير مصرح بها لحسابك' using errcode = '42501'; end if;
  if term_active_id() is null then raise exception 'لا يوجد فصل تدريبي نشط' using errcode = '42501'; end if;
  if coalesce(req_term(), term_active_id()) <> term_active_id() then
    raise exception 'تغيّر الفصل النشط بعد فتح هذه الصفحة. حدّث الصفحة ثم أعد المحاولة' using errcode = '42501'; end if;
end $$;

-- تحميل حزمة مسار
create or replace function msync_load(p_pkg jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e jsonb; a text; r jsonb; rows jsonb; n int := 0; nr int := 0; sh text; nm text; skip int := 0; tn text;
begin
  perform msync_need();
  if me_role() not in ('admin', 'trainer') then raise exception 'تحميل درجات مسار للمدرب ومسؤول المنصة' using errcode = '42501'; end if;
  if coalesce(p_pkg->>'app', '') <> 'masar-grades' or coalesce((p_pkg->>'v')::int, 0) <> 1 or jsonb_typeof(p_pkg->'exams') is distinct from 'array' then
    raise exception 'هذه ليست حزمة درجات من منصة مسار' using errcode = 'P0001'; end if;
  a := term_active_id();
  if coalesce(p_pkg->>'term', '') <> a then
    select name into tn from term where id = p_pkg->>'term';
    raise exception 'هذه الحزمة للفصل «%» والفصل المحدد في حاضر «%». لا تُزامن درجات فصل داخل فصل آخر', coalesce(tn, p_pkg->>'term', 'غير محدد'), (select name from term where id = a) using errcode = 'P0001'; end if;
  select name into nm from app_user where id = auth.uid();
  for e in select x from jsonb_array_elements(p_pkg->'exams') x loop
    if coalesce(e->>'term', p_pkg->>'term') <> a then raise exception 'الاختبار «%» من فصل آخر، فلم تُحمَّل الحزمة', e->>'title' using errcode = 'P0001'; end if;
    if e->>'kind' = 'trial' then skip := skip + 1; continue; end if;
    if coalesce(e->>'id', '') !~ '^[A-Za-z0-9_-]{1,40}$' or coalesce(btrim(e->>'title'), '') = '' or grade_num(e->'max') is null or grade_num(e->'max') <= 0 or jsonb_typeof(e->'rows') is distinct from 'array' then
      raise exception 'بيانات اختبار ناقصة في الحزمة' using errcode = 'P0001'; end if;
    rows := '[]'::jsonb;
    for r in select x from jsonb_array_elements(e->'rows') x loop
      rows := rows || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('id', left(btrim(coalesce(r->>'id', '')), 12), 'name', left(coalesce(r->>'name', ''), 120), 'sec', left(coalesce(r->>'sec', ''), 12), 'crn', left(coalesce(r->>'crn', ''), 12),
        'score', case when grade_num(r->'score') <> 'NaN'::numeric then grade_num(r->'score') end, 'max', case when grade_num(r->'max') <> 'NaN'::numeric then grade_num(r->'max') end,
        'st', case when r->>'st' in ('ok', 'none', 'run', 'wait', 'review', 'void', 'noid') then r->>'st' else 'review' end, 'why', left(r->>'why', 200), 'n', (r->>'n')::int)));
    end loop;
    sh := md5((e->>'id') || rows::text || (e->'target')::text);
    if (select s.sha from msync_src s where s.term = a and s.exam = e->>'id' order by s.id desc limit 1) is distinct from sh then
      insert into msync_src (term, exam, title, course, code, max, target, rows, made_at, sha, by_uid, by_legacy, by_name)
      values (a, e->>'id', left(btrim(e->>'title'), 200), left(p_pkg->'course'->>'name', 120), left(p_pkg->'course'->>'code', 40), grade_num(e->'max'), coalesce(e->'target', '{}'::jsonb), rows,
              nullif(p_pkg->>'at', '')::timestamptz, sh, auth.uid(), my_legacy(), nm);
      n := n + 1;
    end if;
    nr := nr + jsonb_array_length(rows);
  end loop;
  insert into audit (by_id, by_name, act, det) values (auth.uid(), nm, 'msync-load', format('حزمة مسار: %s اختبار جديد أو محدَّث، %s صف', n, nr));
  return jsonb_build_object('exams', jsonb_array_length(p_pkg->'exams') - skip, 'new', n, 'rows', nr, 'skipped_trial', skip);
end $$;

create or replace function msync_latest(p_exam text) returns msync_src
language sql stable security definer set search_path = public as $$
  select * from msync_src where term = term_active_id() and exam = p_exam order by id desc limit 1
$$;

-- الهدف: {comp, item, step}. تعديل الهدف ينشئ نسخة جديدة من المصدر فيبقى القديم في السجل
create or replace function msync_target(p_exam text, p_comp text, p_item text, p_step numeric default 0.01) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s msync_src; bad text; c text; nm text;
begin
  perform msync_need();
  s := msync_latest(p_exam);
  if s.id is null then raise exception 'لا توجد درجات محمّلة لهذا الاختبار' using errcode = 'P0001'; end if;
  if me_role() <> 'admin' and not exists (select 1 from jsonb_array_elements(s.rows) r where grade_may(r->>'crn')) then raise exception 'لا شعبة لك في هذا الاختبار' using errcode = '42501'; end if;
  if p_step not in (0.01, 0.25, 0.5, 1) then raise exception 'تقريب غير معروف' using errcode = 'P0001'; end if;
  -- اختباران لا يُرصدان في الخانة نفسها
  select x.title into bad from (select distinct on (exam) * from msync_src where term = s.term order by exam, id desc) x
    where x.exam <> p_exam and x.target->>'comp' = p_comp and coalesce(x.target->>'item', '') = coalesce(p_item, '')
      and exists (select 1 from jsonb_array_elements(x.rows) a, jsonb_array_elements(s.rows) b where a->>'crn' = b->>'crn') limit 1;
  if bad is not null then raise exception 'هذه الخانة مخصصة للاختبار «%»، فلا يُرصد فيها اختبار آخر', bad using errcode = 'P0001'; end if;
  select name into nm from app_user where id = auth.uid();
  insert into msync_src (term, exam, title, course, code, max, target, rows, made_at, sha, by_uid, by_legacy, by_name)
    values (s.term, s.exam, s.title, s.course, s.code, s.max, s.target || jsonb_build_object('comp', p_comp, 'item', coalesce(p_item, ''), 'step', p_step, 'set', true), s.rows, s.made_at, s.sha, auth.uid(), my_legacy(), nm);
  insert into audit (by_id, by_name, act, det) values (auth.uid(), nm, 'msync-target', format('%s ← %s %s', s.title, p_comp, coalesce(p_item, '')));
  return msync_overview();
end $$;

-- خطة اختبار في شعبة: حالة كل متدرب مقابل المحفوظ الآن في حاضر. قراءة فقط
create or replace function msync_plan(p_exam text, p_crn text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  s msync_src; sec jsonb; mk jsonb; comp text; item text; step numeric; mx numeric; err text; r jsonb; row jsonb; ln jsonb := '[]'::jsonb;
  v numeric; o numeric; st text; msg text; its jsonb; seen text[] := '{}'; oth text; has_items boolean;
begin
  if me_role() is null then raise exception 'انتهت الجلسة. سجّل الدخول من جديد.' using errcode = '42501'; end if;
  if not (grade_may(p_crn) or me_role() in ('admin', 'head')) then raise exception 'الشعبة % غير مسندة إليك', p_crn using errcode = '42501'; end if;
  s := msync_latest(p_exam);
  if s.id is null then raise exception 'لا توجد درجات محمّلة لهذا الاختبار في الفصل الحالي' using errcode = 'P0001'; end if;
  select data into sec from doc where col = 'gsec' and id = p_crn;
  select data into mk from doc where col = 'gmarks' and id = p_crn;
  comp := nullif(s.target->>'comp', ''); item := nullif(s.target->>'item', ''); step := coalesce((s.target->>'step')::numeric, 0.01);
  if sec is null then err := format('الشعبة %s بلا توزيع درجات في حاضر', p_crn);
  elsif coalesce(s.code, '') <> '' and coalesce(sec->>'code', '') <> '' and ar_norm(s.code) <> ar_norm(sec->>'code') then err := format('رمز المقرر مختلف: في مسار «%s» وفي حاضر «%s»', s.code, sec->>'code');
  elsif comp is null then err := 'حدد خانة الرصد في حاضر لهذا الاختبار أولاً';
  else
    its := sec->'items'->comp; has_items := coalesce(jsonb_typeof(its) = 'array', false);
    if grade_comp_max(sec, comp) is null then err := format('المكوّن %s غير معتمد في توزيع الشعبة %s', comp, p_crn);
    elsif has_items and item is null then err := format('المكوّن %s يُرصد ببنوده، فحدد البند المخصص للاختبار', comp);
    elsif not has_items and item is not null then err := format('المكوّن %s بلا بنود في حاضر', comp);
    elsif has_items then
      select (x->>'max')::numeric into mx from jsonb_array_elements(its) x where x->>'n' = item;
      if mx is null then err := format('البند «%s» غير موجود في %s للشعبة %s', item, comp, p_crn); end if;
    else mx := grade_comp_max(sec, comp); end if;
  end if;
  for r in select x from jsonb_array_elements(s.rows) x where x->>'crn' = p_crn order by x->>'name' loop
    v := null; o := null; st := null; msg := null;
    row := (select x from jsonb_array_elements(coalesce(sec->'rows', '[]'::jsonb)) x where x->>'id' = r->>'id' limit 1);
    if coalesce(r->>'id', '') <> '' then seen := seen || (r->>'id'); end if;
    if row is not null and mx is not null then
      o := case when item is null then grade_num(mk->'g'->(r->>'id')->comp) else grade_num(mk->'s'->(r->>'id')->comp->item) end; end if;
    if r->>'st' = 'ok' and (r->>'score') is not null and coalesce((r->>'max')::numeric, s.max) > 0 and mx is not null then
      v := trim_scale(round(round((r->>'score')::numeric / coalesce((r->>'max')::numeric, s.max) * mx / step) * step, 2)); end if;
    if r->>'st' in ('none', 'run') then st := 'none'; msg := case when r->>'st' = 'run' then 'لم يسلّم الاختبار بعد' else 'لم يؤدِّ الاختبار' end;
    elsif r->>'st' in ('wait', 'review', 'void') or (r->>'score') is null then st := 'wait'; msg := coalesce(r->>'why', 'الدرجة غير معتمدة في مسار بعد');
    elsif coalesce(r->>'id', '') !~ '^[0-9]{9}$' then st := 'mis'; msg := 'الرقم التدريبي غير متاح في مسار';
    elsif row is null then
      select g.id into oth from doc g where g.col = 'gsec' and g.id <> p_crn and g.data->'rows' @> jsonb_build_array(jsonb_build_object('id', r->>'id')) limit 1;
      st := 'mis'; msg := case when oth is not null then format('مسجل في حاضر في الشعبة %s لا %s', oth, p_crn) else 'غير موجود في هذه الشعبة في حاضر' end;
    elsif not (ar_norm(split_part(r->>'name', ' ', 1)) = ar_norm(split_part(row->>'name', ' ', 1))) then st := 'mis'; msg := format('الاسم مختلف: في حاضر «%s»', row->>'name');
    elsif not coalesce((row->>'el')::boolean, false) then st := 'notel'; msg := format('غير قابل للرصد في حاضر (%s)', coalesce(nullif(row->>'st', ''), 'حالة القيد'));
    elsif err is not null then st := 'err'; msg := err;
    elsif (r->>'score')::numeric < 0 or (r->>'score')::numeric > coalesce((r->>'max')::numeric, s.max) then st := 'err'; msg := 'درجة مسار خارج حدها';
    elsif o is null then st := 'new';
    elsif o = v then st := 'same';
    elsif v > o then st := 'up'; msg := format('المحفوظ في حاضر %s وهو أقل', o);
    else st := 'down'; msg := format('المحفوظ في حاضر %s وهو أعلى', o); end if;
    ln := ln || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('id', coalesce(r->>'id', ''), 'name', coalesce(row->>'name', r->>'name'), 'sec', r->>'sec', 'src', (r->>'score')::numeric, 'srcMax', coalesce((r->>'max')::numeric, s.max), 'v', v, 'old', o, 'st', st, 'msg', msg)));
  end loop;
  -- في حاضر وليس في مسار
  for row in select x from jsonb_array_elements(coalesce(sec->'rows', '[]'::jsonb)) x where coalesce((x->>'el')::boolean, false) and not (x->>'id' = any (seen)) loop
    ln := ln || jsonb_build_array(jsonb_build_object('id', row->>'id', 'name', row->>'name', 'st', 'nosrc', 'msg', 'موجود في حاضر وغير موجود في مسار'));
  end loop;
  return jsonb_build_object('exam', s.exam, 'title', s.title, 'crn', p_crn, 'course', coalesce(sec->>'name', s.course), 'code', coalesce(sec->>'code', s.code), 'src', s.id, 'term', s.term,
    'comp', comp, 'item', item, 'max', mx, 'srcMax', s.max, 'error', err, 'gate', grade_gate(sec), 'may', grade_may(p_crn), 'made_at', s.made_at, 'lines', ln);
end $$;

-- كل الاختبارات المحمّلة وشعبها وأعدادها
create or replace function msync_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s msync_src; c text; pl jsonb; out jsonb := '[]'::jsonb; secs jsonb; a text := term_active_id();
begin
  if me_role() is null then raise exception 'انتهت الجلسة. سجّل الدخول من جديد.' using errcode = '42501'; end if;
  for s in select distinct on (exam) * from msync_src where term = a order by exam, id desc loop
    secs := '[]'::jsonb;
    for c in select distinct r->>'crn' from jsonb_array_elements(s.rows) r where coalesce(r->>'crn', '') <> '' order by 1 loop
      if not (grade_may(c) or me_role() in ('admin', 'head')) then continue; end if;
      pl := msync_plan(s.exam, c);
      secs := secs || jsonb_build_array((pl - 'lines') || jsonb_build_object(
        'sec', (select string_agg(distinct r->>'sec', '، ') from jsonb_array_elements(s.rows) r where r->>'crn' = c),
        'n', (select count(*) from jsonb_array_elements(pl->'lines') l where l->>'st' <> 'nosrc'),
        'masar', (select count(*) from jsonb_array_elements(pl->'lines') l where l ? 'src'),
        'haader', (select count(*) from jsonb_array_elements(pl->'lines') l where l ? 'old'),
        'need', (select count(*) from jsonb_array_elements(pl->'lines') l where l->>'st' = 'new'),
        'diff', (select count(*) from jsonb_array_elements(pl->'lines') l where l->>'st' in ('up', 'down')),
        'prob', (select count(*) from jsonb_array_elements(pl->'lines') l where l->>'st' in ('mis', 'err')),
        'last', (select jsonb_build_object('id', x.id, 'status', x.status, 'at', x.at) from msync_run x where x.term = a and x.exam = s.exam and x.crn = c order by x.at desc limit 1)));
    end loop;
    if secs <> '[]'::jsonb then
      out := out || jsonb_build_array(jsonb_build_object('exam', s.exam, 'title', s.title, 'course', s.course, 'code', s.code, 'max', s.max, 'target', s.target, 'made_at', s.made_at, 'at', s.at, 'by', s.by_name, 'secs', secs));
    end if;
  end loop;
  return jsonb_build_object('term', a, 'name', (select name from term where id = a), 'year', (select year_id from term where id = a), 'exams', out, 'allowed', svc_allowed('masar.grades'),
    'comps', coalesce((select jsonb_object_agg(g.id, jsonb_build_object('comps', g.data->'comps', 'items', g.data->'items')) from doc g where g.col = 'gsec' and (grade_may(g.id) or me_role() in ('admin', 'head'))), '{}'::jsonb));
end $$;

-- تنفيذ وحدة: اختبار في شعبة. p_id يولّده المتصفح، فلا تتكرر العملية إن انقطع الاتصال وأُعيد الطلب
-- p_over: none (الجديد فقط) | higher (ويُستبدل الأقل بالأعلى) | all (ويُستبدل كل مختلف). p_only: أرقام محددة
create or replace function msync_exec(p_id text, p_exam text, p_crn text, p_over text default 'none', p_only text[] default null, p_batch text default null, p_parent text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  pl jsonb; l jsonb; out jsonb := '[]'::jsonb; rows jsonb := '[]'::jsonb; items jsonb := '{}'::jsonb; cur jsonb; res jsonb; nm text; e text; do_it boolean; st text; vgi text;
begin
  perform msync_need();
  if coalesce(p_id, '') !~ '^MS[A-Za-z0-9-]{8,40}$' then raise exception 'معرّف عملية غير صالح'; end if;
  if exists (select 1 from msync_run where id = p_id) then return jsonb_build_object('id', p_id, 'again', true); end if;
  if p_over not in ('none', 'higher', 'all') then raise exception 'خيار استبدال غير معروف'; end if;
  if not grade_may(p_crn) then raise exception 'الشعبة % غير مسندة إليك، فلا تُرصد درجاتها من حسابك', p_crn using errcode = '42501'; end if;
  perform 1 from doc where col = 'gsec' and id = p_crn for update;          -- عملية واحدة على الشعبة في الوقت نفسه
  pl := msync_plan(p_exam, p_crn);
  select name into nm from app_user where id = auth.uid();
  if pl->>'comp' is not null and pl->>'item' is not null then select data->'s' into cur from doc where col = 'gmarks' and id = p_crn; end if;
  for l in select x from jsonb_array_elements(pl->'lines') x loop
    st := l->>'st';
    if p_only is not null and not (l->>'id' = any (p_only)) then continue; end if;
    do_it := (pl->>'error') is null and (st = 'new' or (st = 'up' and p_over in ('higher', 'all')) or (st = 'down' and p_over = 'all'));
    if do_it then
      if pl->>'item' is null then rows := rows || jsonb_build_array(jsonb_build_object('id', l->>'id', 'k', pl->>'comp', 'v', l->'v'));
      -- البنود المحفوظة تُرسل مع البند الجديد، فيُحسب مجموع المكوّن عند اكتمالها ولا يتغير غيره
      else items := items || jsonb_build_object(l->>'id', jsonb_build_object(pl->>'comp', coalesce(cur->(l->>'id')->(pl->>'comp'), '{}'::jsonb) || jsonb_build_object(pl->>'item', l->'v'))); end if;
    end if;
    out := out || jsonb_build_array(l || jsonb_build_object('do', do_it));
  end loop;
  insert into msync_run (id, batch, term, by_uid, by_name, mode, parent, src, exam, title, crn, course, code, target, n_all, lines)
    values (p_id, p_batch, term_active_id(), auth.uid(), nm, case when p_parent is null then 'sync' else 'retry' end, p_parent, (pl->>'src')::bigint, p_exam, pl->>'title', p_crn, pl->>'course', pl->>'code',
            (pl->>'comp') || coalesce(' ← ' || (pl->>'item'), ''), jsonb_array_length(out), out);
  if rows <> '[]'::jsonb or items <> '{}'::jsonb then
    begin
      res := grades_import(p_crn, rows, items, true, left('مزامنة مسار: ' || (pl->>'title') || ' — ' || p_id, 200), '{}'::jsonb);
      vgi := res->>'id';
    exception when others then e := sqlerrm; end;
  elsif (pl->>'error') is not null then e := pl->>'error'; end if;
  update msync_run set error = e, gi = vgi where id = p_id;
  return jsonb_build_object('id', p_id, 'error', e, 'gi', vgi);
end $$;

-- التحقق بعد الحفظ: طلب مستقل يقرأ المحفوظ فعلاً ويحدد الحالة
create or replace function msync_verify(p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r msync_run; l jsonb; out jsonb := '[]'::jsonb; mk jsonb; comp text; item text; cur numeric; st text; w boolean;
  a int := 0; ok int := 0; f int := 0; ex int := 0; kp int := 0; mm int := 0; nn int := 0; fs text;
begin
  select * into r from msync_run where id = p_id for update;
  if not found then raise exception 'العملية غير موجودة' using errcode = 'P0001'; end if;
  if not (r.by_uid = auth.uid() or me_role() = 'admin') then raise exception 'ليست عمليتك' using errcode = '42501'; end if;
  if r.status <> 'running' then return to_jsonb(r) - 'by_uid'; end if;
  if r.term is distinct from term_active_id() then raise exception 'العملية من فصل آخر' using errcode = '42501'; end if;
  comp := split_part(r.target, ' ← ', 1); item := nullif(split_part(coalesce(r.target, ''), ' ← ', 2), '');
  select data into mk from doc where col = 'gmarks' and id = r.crn;
  for l in select x from jsonb_array_elements(r.lines) x loop
    w := coalesce((l->>'do')::boolean, false); st := l->>'st';
    cur := case when item is null then grade_num(mk->'g'->(l->>'id')->comp) else grade_num(mk->'s'->(l->>'id')->comp->item) end;
    if w then
      a := a + 1;
      if cur is not distinct from (l->>'v')::numeric then ok := ok + 1; l := l || jsonb_build_object('res', 'ok', 'now', cur);
      else f := f + 1; l := l || jsonb_build_object('res', 'fail', 'now', cur, 'msg', coalesce(r.error, 'لم تظهر الدرجة في حاضر بعد الحفظ')); end if;
    elsif st = 'same' then ex := ex + 1; l := l || jsonb_build_object('res', 'same', 'now', cur);
    elsif st in ('up', 'down') then kp := kp + 1; l := l || jsonb_build_object('res', 'kept', 'now', cur);
    elsif st = 'mis' then mm := mm + 1; l := l || jsonb_build_object('res', 'mis');
    elsif st = 'err' or st = 'new' then a := a + 1; f := f + 1; l := l || jsonb_build_object('res', 'fail', 'msg', coalesce(l->>'msg', r.error, 'تعذر الرصد'));
    else nn := nn + 1; l := l || jsonb_build_object('res', case when st = 'wait' then 'wait' when st = 'notel' then 'notel' when st = 'nosrc' then 'nosrc' else 'none' end); end if;
    out := out || jsonb_build_array(l);
  end loop;
  -- ناجحة: لا متبقٍ. جزئية: رُصد بعضها أو كان مرصوداً وبقي غيره. فاشلة: لم تُحدَّث أي درجة وبقي ما لم يُرصد
  fs := case when f + mm + kp = 0 and r.error is null then 'ok' when ok + ex > 0 then 'partial' else 'fail' end;
  update msync_run set status = fs, done_at = now(), lines = out, n_target = a + mm + kp, n_ok = ok, n_fail = f, n_exist = ex, n_kept = kp, n_mismatch = mm, n_none = nn where id = p_id returning * into r;
  update integ_service set last_run = now(), last_status = fs, last_count = ok where id = 'masar.grades';
  if fs <> 'fail' then update integ_system set last_ok = now(), last_sync = now() where id = 'masar'; else update integ_system set last_error = left(coalesce(r.error, 'لم تُرصد أي درجة'), 300), last_error_at = now() where id = 'masar'; end if;
  return to_jsonb(r) - 'by_uid';
end $$;

-- السجل الدائم، بالتصفية. المدرب: شعبه وعملياته؛ والمسؤول ورئيس القسم: الكل
create or replace function msync_log(p jsonb default '{}'::jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(x) - 'by_uid' - 'lines' order by x.at desc), '[]'::jsonb) from (
    select * from msync_run r
    where (me_role() in ('admin', 'head') or (me_role() = 'trainer' and r.by_uid = auth.uid()))
      and (coalesce(p->>'term', '') = '' or r.term = p->>'term') and (coalesce(p->>'crn', '') = '' or r.crn = p->>'crn')
      and (coalesce(p->>'code', '') = '' or r.code = p->>'code') and (coalesce(p->>'exam', '') = '' or r.exam = p->>'exam')
      and (coalesce(p->>'status', '') = '' or r.status = p->>'status')
      and (coalesce(p->>'from', '') = '' or (r.at at time zone 'Asia/Riyadh')::date >= (p->>'from')::date)
      and (coalesce(p->>'to', '') = '' or (r.at at time zone 'Asia/Riyadh')::date <= (p->>'to')::date)
      and (coalesce(p->>'q', '') = '' or ar_norm(concat_ws(' ', r.title, r.course, r.code, r.crn, r.by_name, r.id)) like '%' || ar_norm(p->>'q') || '%')
    order by r.at desc limit 500) x
$$;
create or replace function msync_run_get(p_id text) returns jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(r) - 'by_uid' from msync_run r where r.id = p_id and (me_role() in ('admin', 'head') or (me_role() = 'trainer' and r.by_uid = auth.uid()))
$$;

-- لوحة الفصل تعد عمليات مزامنة مسار مع عمليات رايات
create or replace function term_syncs(p_term text) returns int
language sql stable security definer set search_path = public as $$
  select (select count(*) from sync_run where term = p_term and (term_owner_filter() is null or by_id = auth.uid()))::int
       + (select count(*) from msync_run where term = p_term and (term_owner_filter() is null or by_uid = auth.uid()))::int
$$;

revoke all on function msync_need(), msync_latest(text), term_syncs(text) from public, anon, authenticated;
revoke all on function msync_load(jsonb), msync_target(text, text, text, numeric), msync_plan(text, text), msync_overview(), msync_exec(text, text, text, text, text[], text, text), msync_verify(text), msync_log(jsonb), msync_run_get(text) from public, anon;
grant execute on function msync_load(jsonb), msync_target(text, text, text, numeric), msync_plan(text, text), msync_overview(), msync_exec(text, text, text, text, text[], text, text), msync_verify(text), msync_log(jsonb), msync_run_get(text) to authenticated;
