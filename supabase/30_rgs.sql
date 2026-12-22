-- ====================================================================
-- منصة حاضر — مركز رصد ومزامنة الدرجات (المرحلة الأولى: رايات ← حاضر)
--
-- المصدر: ملفات «تصدير القالب» الرسمية من رايات، أو قراءة «جسر حاضر» بجلسة المدرب. لا كلمة مرور ولا اتصال من الخادم برايات.
-- الوحدة: شعبة واحدة بنوعها. الشعبة العملية التي ليس لها سجل درجات مستقل في رايات تُقرأ من سجل شعبتها النظرية
-- المقترنة، بمكوّنات الجزء العملي وحدها؛ فلا تختلط درجات الشعبتين أبداً.
-- المكوّن يُعرف من وصفه (أعمال السنة/الفصلية، الاختبار النهائي) لا من ترتيبه.
-- rgs_load يحفظ الأصل ولا يمس الدرجات. rgs_plan يقارن فقط. rgs_commit يكتب ما وافق عليه المدرب خلية خلية
-- (القديمة والجديدة معاً)، ويرفض العملية كلها إن تغيّر شيء بعد المراجعة. rgs_verify يعيد القراءة ويحدد النتيجة.
-- ====================================================================

create table if not exists rgs_term (
  term text primary key, code text not null unique check (code ~ '^[0-9]{6}$'),
  at timestamptz not null default now(), by_name text
);
insert into rgs_term (term, code, by_name) values ('1448-1', '144710', 'مقروء من رايات') on conflict do nothing;

create table if not exists rgs_src (
  id bigserial primary key, term text not null, crn text not null, host text not null, part text,
  kind text not null check (kind in ('xlsx', 'bridge')), files jsonb not null default '[]'::jsonb,
  rterm text not null, rcode text, comps jsonb not null, cells jsonb not null, eligible int,
  status text not null default 'open' check (status in ('open', 'done', 'old', 'cancel')),
  at timestamptz not null default now(), by_uid uuid, by_name text
);
create index if not exists rgs_src_idx on rgs_src (term, crn, id desc);

create table if not exists rgs_run (
  id text primary key, op text not null default 'sync' check (op in ('sync', 'cancel', 'import')),
  term text not null, crn text not null, host text, kind text, course text, code text, src bigint references rgs_src (id),
  at timestamptz not null default now(), done_at timestamptz, by_uid uuid, by_name text,
  status text not null default 'running' check (status in ('running', 'ok', 'partial', 'fail', 'cancel')),
  n_read int not null default 0, n_add int not null default 0, n_chg int not null default 0, n_ok int not null default 0,
  n_fail int not null default 0, n_left int not null default 0, n_empty int not null default 0,
  files jsonb not null default '[]'::jsonb, comps jsonb not null default '[]'::jsonb, lines jsonb not null default '[]'::jsonb, error text, gi text
);
create index if not exists rgs_run_idx on rgs_run (term, at desc);
alter table rgs_term enable row level security; alter table rgs_src enable row level security; alter table rgs_run enable row level security;
revoke all on rgs_term, rgs_src, rgs_run from anon, authenticated;
revoke all on sequence rgs_src_id_seq from anon, authenticated;

insert into integ_service (id, system, name, descr, impl, visible, enabled, sort) values
  ('rayat.grades_import', 'rayat', 'استيراد الدرجات من رايات إلى حاضر', 'مركز رصد ومزامنة الدرجات: معاينة إلزامية ثم حفظ ما يوافق عليه المدرب. لا يكتب في رايات.', true, true, true, 8)
on conflict (id) do nothing;

create or replace function rgs_norm(p text) returns text
language sql immutable set search_path = public as $$
  select lower(btrim(regexp_replace(translate(regexp_replace(coalesce(p, ''), '[ًٌٍَُِّْـ]', '', 'g'), 'أإآٱىةؤئ', 'اااايهوي'), '\s+', ' ', 'g')))
$$;
-- work: أعمال السنة/الفصلية. final: الاختبار النهائي. null: وصف غير معروف
create or replace function rgs_role(p_desc text) returns text
language sql immutable set search_path = public as $$
  select case when w and not f then 'work' when f and not w then 'final' end
  from (select rgs_norm(p_desc) ~ '(اعمال|فصلي)' w, rgs_norm(p_desc) ~ 'نهايي' f) x
$$;
create or replace function rgs_part(p_desc text) returns text
language sql immutable set search_path = public as $$
  select case when rgs_norm(p_desc) ~ 'عملي' and rgs_norm(p_desc) !~ 'نظري' then 'عملي' when rgs_norm(p_desc) ~ 'نظري' and rgs_norm(p_desc) !~ 'عملي' then 'نظري' end
$$;
-- اسمان لشخص واحد: يشتركان في كلمتين على الأقل
create or replace function rgs_name_ok(a text, b text) returns boolean
language sql immutable set search_path = public as $$
  with x as (select distinct unnest(string_to_array(regexp_replace(rgs_norm(a), '(^| )عبد ', '\1عبد', 'g'), ' ')) t),
       y as (select distinct unnest(string_to_array(regexp_replace(rgs_norm(b), '(^| )عبد ', '\1عبد', 'g'), ' ')) t)
  select rgs_norm(a) = '' or rgs_norm(b) = '' or
    (select count(*) from x join y using (t) where t not in ('بن', 'ابن', 'ال')) >= least(2, (select count(*) from x), (select count(*) from y))
$$;

create or replace function rgs_need() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if me_role() is null then raise exception 'انتهت الجلسة. سجّل الدخول من جديد.' using errcode = '42501'; end if;
  if not svc_allowed('rayat.grades_import') then raise exception 'استيراد الدرجات من رايات معطل أو غير مصرح به لحسابك' using errcode = '42501'; end if;
  if term_active_id() is null then raise exception 'لا يوجد فصل تدريبي نشط' using errcode = '42501'; end if;
  if coalesce(req_term(), term_active_id()) <> term_active_id() then
    raise exception 'تغيّر الفصل النشط بعد فتح هذه الصفحة. حدّث الصفحة ثم أعد المحاولة' using errcode = '42501'; end if;
end $$;

-- الشعبة ومصدر درجاتها: host سجل الدرجات، وpart الجزء الخاص بها منه (فارغ: كل المكوّنات)
create or replace function rgs_unit(p_crn text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s jsonb; g jsonb; h text; pr text; pt text; kd text; two boolean;
begin
  select data into s from doc where col = 'sections' and id = p_crn;
  select data into g from doc where col = 'gsec' and id = p_crn;
  if s is null and g is null then return null; end if;
  pr := coalesce(nullif(s->>'pair', ''), (select id from doc where col = 'sections' and data->>'pair' = p_crn limit 1));
  if g is not null then h := p_crn;
  elsif pr is not null then select data, id into g, h from doc where col = 'gsec' and id = pr; end if;
  two := (select count(distinct c->>'part') > 1 from jsonb_array_elements(coalesce(g->'comps', '[]'::jsonb)) c);
  kd := coalesce(nullif(s->>'kind', ''), g->'comps'->0->>'part', 'نظري');
  if h is distinct from p_crn and not two then h := null; g := null; end if;      -- لا يُنسب سجل شعبة أخرى إلا إذا فصل الجزأين
  if pr is not null and two then pt := kd; end if;
  return jsonb_build_object('crn', p_crn, 'host', h, 'part', pt, 'kind', kd, 'pair', pr,
    'course', coalesce(g->>'name', s->>'course'), 'code', coalesce(g->>'code', s->>'code'), 'termName', g->>'term');
end $$;

-- مكوّنات الشعبة في حاضر مع دور كل منها
create or replace function rgs_comps(p_unit jsonb, p_sec jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('k', c->>'k', 'max', (c->>'max')::numeric, 'desc', c->>'desc', 'part', c->>'part', 'role', rgs_role(c->>'desc'),
    'items', coalesce(jsonb_typeof(p_sec->'items'->(c->>'k')) = 'array', false)) order by case rgs_role(c->>'desc') when 'work' then 1 when 'final' then 2 else 3 end, c->>'k'), '[]'::jsonb)
  from jsonb_array_elements(coalesce(p_sec->'comps', '[]'::jsonb)) c where p_unit->>'part' is null or c->>'part' = p_unit->>'part'
$$;

-- المقارنة: قراءة فقط. بلا مصدر مستورد تُعاد درجات حاضر وحدها
create or replace function rgs_plan(p_crn text, p_src bigint default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  u jsonb; sec jsonb; mk jsonb; s rgs_src; hc jsonb; rc jsonb; cs jsonb := '[]'::jsonb; er jsonb := '[]'::jsonb; ln jsonb := '[]'::jsonb; n int; a text := term_active_id();
  t record; row jsonb; cl jsonb; c jsonb; r numeric; h numeric; mx numeric; st text; msg text; w text; ls text; lm text; rn text; dup boolean; insrc boolean; el boolean;
  rt numeric; ht numeric; rfull boolean; hfull boolean; nh int; nr int; isum numeric; lbl text;
begin
  if me_role() is null then raise exception 'انتهت الجلسة. سجّل الدخول من جديد.' using errcode = '42501'; end if;
  u := rgs_unit(p_crn);
  if u is null then raise exception 'الشعبة % غير موجودة في الفصل الحالي', p_crn using errcode = 'P0001'; end if;
  if not (grade_may(coalesce(u->>'host', p_crn)) or me_role() in ('admin', 'head')) then raise exception 'الشعبة % غير مسندة إليك', p_crn using errcode = '42501'; end if;
  if u->>'host' is null then
    return jsonb_build_object('unit', u, 'comps', cs, 'lines', ln, 'errors', jsonb_build_array(jsonb_build_object('code', 'nodist', 'lvl', 'stop', 'msg', 'لا يوجد توزيع درجات لهذه الشعبة في حاضر', 'fix', 'أضف توزيع الدرجات من «المقررات والشعب» في قسم الاختبارات والدرجات.'))); end if;
  select data into sec from doc where col = 'gsec' and id = u->>'host';
  select data into mk from doc where col = 'gmarks' and id = u->>'host';
  if p_src is not null then select * into s from rgs_src where id = p_src and crn = p_crn and term = a and status in ('open', 'done');
    if s.id is null then raise exception 'هذا الاستيراد أُلغي أو حلّ محله استيراد أحدث. أعد المراجعة' using errcode = 'P0001'; end if;
  else select * into s from rgs_src where crn = p_crn and term = a and status in ('open', 'done') order by id desc limit 1; end if;

  -- 1) ربط المكوّنات بالوصف
  for hc in select x from jsonb_array_elements(rgs_comps(u, sec)) x loop
    lbl := case hc->>'role' when 'work' then 'أعمال السنة' when 'final' then 'الاختبار النهائي' else hc->>'desc' end;
    hc := hc || jsonb_build_object('label', lbl);
    if s.id is not null then
      rc := null;
      select count(*) into n from jsonb_array_elements(s.comps) x where rgs_role(x->>'desc') = hc->>'role'
        and coalesce(rgs_part(x->>'desc'), hc->>'part', '') = coalesce(hc->>'part', '')
        and not (x->>'name' <> hc->>'k' and grade_comp_max(sec, x->>'name') is not null);
      if n = 1 then
        select x into rc from jsonb_array_elements(s.comps) x where rgs_role(x->>'desc') = hc->>'role'
          and coalesce(rgs_part(x->>'desc'), hc->>'part', '') = coalesce(hc->>'part', '') and not (x->>'name' <> hc->>'k' and grade_comp_max(sec, x->>'name') is not null);
        hc := hc || jsonb_build_object('rk', rc->>'name', 'rdesc', btrim(rc->>'desc'), 'rmax', (rc->>'max')::numeric, 'ok', true);
        if coalesce(rc->>'err', '') <> '' then
          hc := hc || '{"ok":false}'::jsonb; er := er || jsonb_build_object('code', 'partial', 'lvl', 'warn', 'msg', format('استيراد جزئي: تعذرت قراءة «%s» من رايات', lbl), 'fix', 'أعد القراءة من رايات، أو صدّر ملف هذا المكوّن واستورده.');
        elsif (rc->>'max')::numeric is distinct from (hc->>'max')::numeric then
          hc := hc || '{"ok":false}'::jsonb; er := er || jsonb_build_object('code', 'max', 'lvl', 'warn', 'msg', format('الدرجة العظمى لـ«%s» في رايات %s وفي حاضر %s', lbl, coalesce(rc->>'max', 'غير معروفة'), hc->>'max'), 'fix', 'صحح توزيع الدرجات في حاضر ليطابق التوزيع المعتمد، ثم أعد المراجعة. لم تُستورد درجات هذا المكوّن.'); end if;
      elsif n = 0 then
        hc := hc || '{"ok":false,"none":true}'::jsonb;
        er := er || jsonb_build_object('code', case hc->>'role' when 'work' then 'no_work' when 'final' then 'no_final' else 'no_comp' end, 'lvl', 'warn', 'msg', format('لم يُعثر على مكوّن «%s»%s في المستورد من رايات', lbl, coalesce(' للجزء ال' || nullif(u->>'part', ''), '')),
          'fix', format('في رايات افتح «المكونات» واختر المكوّن الذي وصفه «%s»، ثم «تصدير القالب»، واستورد الملفين معاً.', hc->>'desc'));
      else hc := hc || '{"ok":false}'::jsonb;
        er := er || jsonb_build_object('code', 'ambiguous', 'lvl', 'warn', 'msg', format('أكثر من مكوّن في رايات يطابق وصف «%s»', lbl), 'fix', 'راجع أوصاف المكونات في رايات. لم تُستورد درجات هذا المكوّن حتى لا تُرصد في غير مكانها.'); end if;
    end if;
    cs := cs || jsonb_build_array(hc);
  end loop;

  -- 2) المتدربون: كشف حاضر، ثم من في رايات وليس في حاضر
  for t in
    select x->>'id' id, x as hrow, o as ord from jsonb_array_elements(coalesce(sec->'rows', '[]'::jsonb)) with ordinality z(x, o)
    union all
    select d.id, null, 100000 + row_number() over (order by d.id) from (select distinct x->>'id' id from jsonb_array_elements(coalesce(s.cells, '[]'::jsonb)) x) d
      where not exists (select 1 from jsonb_array_elements(coalesce(sec->'rows', '[]'::jsonb)) y where y->>'id' = d.id)
    order by 3
  loop
    row := t.hrow; el := coalesce((row->>'el')::boolean, false); lm := null; ls := null; cl := '{}'::jsonb; rt := 0; ht := 0; rfull := s.id is not null; hfull := true;
    insrc := s.id is not null and exists (select 1 from jsonb_array_elements(s.cells) x where x->>'id' = t.id);
    rn := (select x->>'name' from jsonb_array_elements(coalesce(s.cells, '[]'::jsonb)) x where x->>'id' = t.id limit 1);
    dup := insrc and exists (select 1 from jsonb_array_elements(s.cells) x where x->>'id' = t.id group by x->>'k' having count(*) > 1);
    for hc in select x from jsonb_array_elements(cs) x loop
      h := case when row is not null then grade_num(mk->'g'->t.id->(hc->>'k')) end; if h = 'NaN'::numeric then h := null; end if;
      if h is null then hfull := false; else ht := ht + h; end if;
      c := jsonb_build_object('h', h); st := null; msg := null; w := null; r := null;
      if s.id is not null and insrc then
        if not coalesce((hc->>'ok')::boolean, false) then st := 'off'; rfull := false;
          if hc->>'rk' is not null and not dup then r := (select grade_num(x->'v') from jsonb_array_elements(s.cells) x where x->>'id' = t.id and x->>'k' = hc->>'rk' limit 1); if r = 'NaN'::numeric then r := null; end if; end if;
        elsif dup then st := 'off'; rfull := false;
        elsif not exists (select 1 from jsonb_array_elements(s.cells) x where x->>'id' = t.id and x->>'k' = hc->>'rk') then st := 'off'; msg := 'غير موجود في ملف هذا المكوّن'; rfull := false;
        else
          r := (select grade_num(x->'v') from jsonb_array_elements(s.cells) x where x->>'id' = t.id and x->>'k' = hc->>'rk' limit 1);
          msg := grade_check(hc->>'label', r, (hc->>'max')::numeric);
          if r is null then st := 'empty'; rfull := false;
          elsif msg is not null then st := 'err'; rfull := false; if r = 'NaN'::numeric then r := null; end if;
          else rt := rt + r; st := case when row is null then 'off' when h is null then 'new' when h = r then 'same' else 'diff' end; end if;
          if st in ('new', 'diff') and (hc->>'items')::boolean and jsonb_typeof(mk->'s'->t.id->(hc->>'k')) = 'object' and (mk->'s'->t.id->(hc->>'k')) <> '{}'::jsonb then
            isum := (select sum(grade_num(value)) from jsonb_each(mk->'s'->t.id->(hc->>'k')) where grade_num(value) <> 'NaN'::numeric);
            if isum is not null and isum <> r then w := format('مجموع بنودها المرصودة في حاضر %s', trim_scale(isum)); end if; end if;
        end if;
        c := c || jsonb_strip_nulls(jsonb_build_object('r', r, 'st', st, 'msg', msg, 'warn', w));
      end if;
      cl := cl || jsonb_build_object(hc->>'k', c);
    end loop;
    if s.id is not null then
      if row is null then ls := 'mis';
        lm := coalesce((select format('موجود في رايات، ومسجل في حاضر في الشعبة %s لا %s', g.id, p_crn) from doc g where g.col = 'gsec' and g.id <> u->>'host' and g.data->'rows' @> jsonb_build_array(jsonb_build_object('id', t.id)) limit 1), 'موجود في رايات وغير موجود في هذه الشعبة في حاضر');
      elsif dup then ls := 'dup'; lm := 'الرقم التدريبي مكرر في المستورد، فلا تُحفظ درجته';
      elsif not insrc and el then ls := 'nosrc'; lm := 'موجود في حاضر وغير موجود في كشف رايات';
      elsif not insrc then ls := 'out'; lm := coalesce(nullif(row->>'st', ''), 'غير قابل للرصد');
      elsif not el then ls := 'notel'; lm := format('قابل للرصد في رايات وغير قابل للرصد في حاضر (%s)', coalesce(nullif(row->>'st', ''), 'حالة القيد'));
      elsif not rgs_name_ok(row->>'name', rn) then ls := 'name'; lm := format('الاسم في رايات «%s»', rn);
      elsif exists (select 1 from jsonb_each(cl) where value->>'st' = 'err') then ls := 'err'; lm := (select string_agg(value->>'msg', ' ') from jsonb_each(cl) where value->>'st' = 'err');
      elsif exists (select 1 from jsonb_each(cl) where value->>'st' in ('new', 'diff')) then ls := 'diff';
      elsif exists (select 1 from jsonb_each(cl) where value->>'st' = 'empty') then ls := 'empty';
      elsif exists (select 1 from jsonb_each(cl) where value->>'st' = 'same') then ls := 'same';
      else ls := 'empty'; lm := (select string_agg(distinct value->>'msg', ' ') from jsonb_each(cl)); end if;
    end if;
    ln := ln || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('id', t.id, 'name', coalesce(row->>'name', rn), 'rname', rn, 'el', el, 'reg', row->>'st', 'st', ls, 'msg', lm, 'c', cl,
      'rt', case when rfull and insrc then trim_scale(rt) end, 'ht', case when hfull and row is not null then trim_scale(ht) end)));
  end loop;

  -- 3) ملاحظات على المستورد كله
  if s.id is not null then
    nh := (select count(*) from jsonb_array_elements(ln) x where (x->>'el')::boolean);
    nr := (select count(distinct x->>'id') from jsonb_array_elements(s.cells) x);
    if nh <> nr then er := er || jsonb_build_object('code', 'count', 'lvl', 'warn', 'msg', format('عدد المتدربين مختلف: في رايات %s وفي حاضر %s قابلاً للرصد', nr, nh), 'fix', 'راجع الأسماء ذات العلامة الحمراء أدناه. إن كانت قائمة حاضر أقدم فحدّثها من «تحديث قوائم المتدربين» ثم أعد المراجعة.'); end if;
    n := (select count(*) from jsonb_array_elements(ln) x where x->>'st' = 'dup');
    if n > 0 then er := er || jsonb_build_object('code', 'dup', 'lvl', 'warn', 'msg', format('رقم تدريبي مكرر في المستورد (%s متدرب)', n), 'fix', 'احذف الصف المكرر من ملف رايات أو صدّره من جديد. درجات المكرر مستبعدة من الحفظ.'); end if;
    n := (select count(*) from jsonb_array_elements(ln) x where x->>'st' in ('name', 'notel'));
    if n > 0 then er := er || jsonb_build_object('code', 'data', 'lvl', 'warn', 'msg', format('بيانات غير متطابقة لعدد %s من المتدربين (الاسم أو حالة القيد)', n), 'fix', 'تحقق من الرقم التدريبي والاسم قبل اعتماد أي درجة لهم.'); end if;
    n := (select count(*) from jsonb_array_elements(ln) x, jsonb_each(x->'c') e where e.value->>'st' = 'empty');
    if n > 0 then er := er || jsonb_build_object('code', 'empty', 'lvl', 'info', 'msg', case when not exists (select 1 from jsonb_array_elements(s.cells) x where grade_num(x->'v') is not null) then 'كل الدرجات فارغة في رايات، فلا يوجد ما يُستورد' else format('%s درجة غير مرصودة في رايات', n) end,
      'fix', 'الدرجة الفارغة لا تُستورد ولا تُحوَّل إلى صفر، ودرجة حاضر تبقى كما هي. ارصدها في رايات ثم أعد الاستيراد.'); end if;
    n := (select count(*) from jsonb_array_elements(s.comps) x where rgs_role(x->>'desc') is null);
    if n > 0 then er := er || jsonb_build_object('code', 'unknown', 'lvl', 'warn', 'msg', format('مكوّن بوصف غير معروف في رايات: %s', (select string_agg(btrim(x->>'desc'), '، ') from jsonb_array_elements(s.comps) x where rgs_role(x->>'desc') is null)), 'fix', 'تُستورد المكونات التي وصفها أعمال السنة (الفصلية) أو الاختبار النهائي فقط.'); end if;
  end if;
  if grade_gate(sec) is not null then er := er || jsonb_build_object('code', 'gate', 'lvl', 'stop', 'msg', grade_gate(sec), 'fix', 'افتح الشعبة في «الاختبارات والدرجات» لمراجعة حالتها.'); end if;
  return jsonb_build_object('unit', u, 'term', a, 'comps', cs, 'errors', er, 'lines', ln, 'gate', grade_gate(sec), 'may', grade_may(u->>'host'),
    'src', case when s.id is not null then jsonb_build_object('id', s.id, 'kind', s.kind, 'files', s.files, 'at', s.at, 'by', s.by_name, 'status', s.status) end);
end $$;

-- أعداد الخطة
create or replace function rgs_stats(p jsonb) returns jsonb
language sql immutable set search_path = public as $$
  with l as (select x from jsonb_array_elements(p->'lines') x), c as (select x->>'st' ls, (x->>'el')::boolean el, e.key k, e.value v from l, jsonb_each(x->'c') e),
       q as (select x->>'k' k, x->>'role' role, (x->>'max')::numeric mx from jsonb_array_elements(p->'comps') x)
  select jsonb_build_object(
    'n', (select count(*) from l where (x->>'el')::boolean),
    'same', (select count(*) from l where x->>'st' = 'same'),
    'review', (select count(*) from l where x->>'st' in ('diff', 'mis', 'dup', 'nosrc', 'notel', 'name', 'err')),
    'red', (select count(*) from l where x->>'st' in ('mis', 'dup', 'nosrc', 'notel', 'name', 'err')),
    'got', (select count(*) from c where v ? 'r'), 'blank', (select count(*) from c where v->>'st' = 'empty'),
    'cnew', (select count(*) from c where v->>'st' = 'new' and ls in ('diff', 'empty', 'same', 'err')), 'cdiff', (select count(*) from c where v->>'st' = 'diff' and ls in ('diff', 'err')), 'csame', (select count(*) from c where v->>'st' = 'same'),
    'work', (select jsonb_build_object('f', count(*) filter (where v->>'h' is not null), 't', count(*), 'avg', round(avg((v->>'h')::numeric / q.mx * 100), 1)) from c join q using (k) where el and q.role = 'work'),
    'final', (select jsonb_build_object('f', count(*) filter (where v->>'h' is not null), 't', count(*), 'avg', round(avg((v->>'h')::numeric / q.mx * 100), 1)) from c join q using (k) where el and q.role = 'final'))
$$;

create or replace function rgs_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d record; u jsonb; pl jsonb; st jsonb; out jsonb := '[]'::jsonb; a text := term_active_id(); k text;
begin
  if me_role() is null then raise exception 'انتهت الجلسة. سجّل الدخول من جديد.' using errcode = '42501'; end if;
  if me_role() = 'viewer' then raise exception 'حساب الاطلاع لا يعرض الدرجات' using errcode = '42501'; end if;
  for d in select distinct id from doc where col in ('sections', 'gsec') order by id loop
    u := rgs_unit(d.id);
    if not (grade_may(coalesce(u->>'host', d.id)) or me_role() in ('admin', 'head')) then continue; end if;
    pl := rgs_plan(d.id); st := rgs_stats(pl);
    k := case when u->>'host' is null then 'nodist' when pl->'src' = 'null'::jsonb then 'none' when (st->>'got')::int = 0 then 'empty'
         when (st->>'review')::int > 0 then 'review' when exists (select 1 from jsonb_array_elements(pl->'errors') e where e->>'lvl' in ('warn', 'stop') and e->>'code' <> 'gate') then 'review' else 'ok' end;
    out := out || jsonb_build_array(u || st || jsonb_build_object('sync', k, 'may', coalesce((pl->>'may')::boolean, false), 'gate', pl->>'gate', 'src', pl->'src',
      'comps', (select jsonb_agg(jsonb_build_object('k', x->>'k', 'label', x->>'label', 'desc', x->>'desc', 'max', x->'max', 'role', x->>'role')) from jsonb_array_elements(pl->'comps') x),
      'trainer', (select coalesce(ac.data->>'name', '') from doc ac where ac.col = 'accounts' and ac.id = grade_owner(coalesce(u->>'host', d.id))),
      'last', (select jsonb_build_object('id', r.id, 'at', r.at, 'status', r.status, 'by', r.by_name, 'ok', r.n_ok) from rgs_run r where r.term = a and r.crn = d.id and r.op = 'sync' order by r.at desc limit 1)));
  end loop;
  return jsonb_build_object('term', a, 'name', (select name from term where id = a), 'code', (select code from rgs_term where term = a), 'allowed', svc_allowed('rayat.grades_import'), 'units', out);
end $$;

create or replace function rgs_id(p text) returns text language sql volatile set search_path = public as $$
  select p || to_char(now() at time zone 'utc', 'YYMMDDHH24MISS') || '-' || substr(md5(random()::text), 1, 6)
$$;

-- استيراد: يتحقق من الفصل والشعبة ورمز المقرر، ويحفظ الأصل. لا يمس درجات حاضر. الرفض يُعاد برسالة وحل ويُسجَّل
create or replace function rgs_load(p_crn text, p_src jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare u jsonb; a text; rt text; mp text; e text; f text; k text; nm text; cs jsonb := '[]'::jsonb; ce jsonb := '[]'::jsonb; x jsonb; sid bigint;
begin
  perform rgs_need(); a := term_active_id(); u := rgs_unit(p_crn);
  if u is null or u->>'host' is null then raise exception 'الشعبة % غير موجودة في حاضر أو بلا توزيع درجات', p_crn using errcode = 'P0001'; end if;
  if not grade_may(u->>'host') then raise exception 'الشعبة % غير مسندة إليك', p_crn using errcode = '42501'; end if;
  if coalesce(p_src->>'kind', '') not in ('xlsx', 'bridge') or jsonb_typeof(p_src->'comps') is distinct from 'array' or jsonb_typeof(p_src->'cells') is distinct from 'array'
     or jsonb_array_length(p_src->'comps') > 20 or jsonb_array_length(p_src->'cells') > 3000 then raise exception 'بيانات الاستيراد غير مكتملة' using errcode = 'P0001'; end if;
  select name into nm from app_user where id = auth.uid();
  rt := btrim(coalesce(p_src->>'term', '')); select code into mp from rgs_term where term = a;
  if btrim(coalesce(p_src->>'crn', '')) <> u->>'host' then k := 'crn';
    e := format('المستورد للشعبة %s، والشعبة المختارة %s', coalesce(nullif(btrim(p_src->>'crn'), ''), 'غير محددة'), case when u->>'host' = p_crn then p_crn else format('%s ودرجاتها في رايات ضمن سجل الشعبة %s', p_crn, u->>'host') end);
    f := format('افتح في رايات الشعبة %s وصدّر مكوناتها، أو اختر في حاضر الشعبة الصحيحة.', u->>'host');
  elsif rt = '' then k := 'term'; e := 'لا يوجد رمز الفصل التدريبي في المستورد'; f := 'صدّر الملف من رايات من جديد دون تعديل أعمدته.';
  elsif mp is null then k := 'term_new'; e := format('رمز الفصل في رايات %s غير مرتبط بفصل في حاضر بعد', rt); f := format('يؤكد مسؤول المنصة أن الرمز %s هو «%s».', rt, (select name from term where id = a));
  elsif rt <> mp then k := 'term'; e := format('المستورد من فصل آخر (رمزه في رايات %s)، والفصل الحالي في حاضر «%s» رمزه %s', rt, (select name from term where id = a), mp); f := 'اختر في رايات الفصل الحالي ثم صدّر المكونات من جديد.';
  elsif coalesce(p_src->>'code', '') <> '' and replace(rgs_norm(p_src->>'code'), ' ', '') <> replace(rgs_norm(u->>'code'), ' ', '') then k := 'code';
    e := format('رمز المقرر مختلف: في رايات «%s» وفي حاضر «%s»', p_src->>'code', u->>'code'); f := 'تحقق من الشعبة المختارة قبل المتابعة.';
  elsif jsonb_array_length(p_src->'comps') = 0 then k := 'comps'; e := 'لا توجد مكونات درجات في المستورد'; f := 'في رايات افتح «المكونات» واختر المكوّن، ثم «تصدير القالب».';
  elsif jsonb_array_length(p_src->'cells') = 0 then k := 'rows'; e := 'لا يوجد متدربون في المستورد'; f := 'افتح المكوّن في رايات وتأكد من ظهور المتدربين، ثم صدّره من جديد.'; end if;
  if e is not null then
    insert into rgs_run (id, op, term, crn, host, kind, course, code, done_at, by_uid, by_name, status, files, error)
      values (rgs_id('RX'), 'import', a, p_crn, u->>'host', u->>'kind', u->>'course', u->>'code', now(), auth.uid(), nm, 'fail', case when jsonb_typeof(p_src->'files') = 'array' then p_src->'files' else '[]'::jsonb end, e);
    return jsonb_build_object('ok', false, 'code', k, 'msg', e, 'fix', f, 'rterm', rt); end if;
  for x in select y from jsonb_array_elements(p_src->'comps') y loop
    cs := cs || jsonb_build_object('name', left(btrim(coalesce(x->>'name', '')), 30), 'desc', left(btrim(coalesce(x->>'desc', '')), 200), 'max', case when grade_num(x->'max') <> 'NaN'::numeric then grade_num(x->'max') end, 'err', left(coalesce(x->>'err', ''), 200)); end loop;
  if (select count(*) <> count(distinct y->>'name') from jsonb_array_elements(cs) y) then return jsonb_build_object('ok', false, 'code', 'comps', 'msg', 'المكوّن نفسه مستورد أكثر من مرة', 'fix', 'اختر ملفاً واحداً لكل مكوّن.'); end if;
  for x in select y from jsonb_array_elements(p_src->'cells') y loop
    ce := ce || jsonb_build_object('id', left(translate(btrim(coalesce(x->>'id', '')), '٠١٢٣٤٥٦٧٨٩', '0123456789'), 20), 'name', left(btrim(coalesce(x->>'name', '')), 120), 'k', left(btrim(coalesce(x->>'k', '')), 30), 'v', case when jsonb_typeof(x->'v') in ('number', 'string') then x->'v' else 'null'::jsonb end); end loop;
  update rgs_src set status = 'old' where term = a and crn = p_crn and status = 'open';
  insert into rgs_src (term, crn, host, part, kind, files, rterm, rcode, comps, cells, by_uid, by_name)
    values (a, p_crn, u->>'host', u->>'part', p_src->>'kind', case when jsonb_typeof(p_src->'files') = 'array' then p_src->'files' else '[]'::jsonb end, rt, nullif(p_src->>'code', ''), cs, ce, auth.uid(), nm) returning id into sid;
  insert into audit (by_id, by_name, act, crn, det) values (auth.uid(), nm, 'rgs-load', p_crn, format('استيراد من رايات للمعاينة: %s مكوّن، %s درجة أو خانة، مصدر %s', jsonb_array_length(cs), jsonb_array_length(ce), sid));
  return jsonb_build_object('ok', true, 'src', sid, 'plan', rgs_plan(p_crn, sid));
end $$;

create or replace function rgs_term_set(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a text := term_active_id(); nm text; o text;
begin
  perform rgs_need();
  if me_role() <> 'admin' then raise exception 'ربط رمز الفصل لمسؤول المنصة' using errcode = '42501'; end if;
  if coalesce(p_code, '') !~ '^[0-9]{6}$' then raise exception 'رمز الفصل في رايات ستة أرقام' using errcode = 'P0001'; end if;
  select t.name into o from rgs_term r join term t on t.id = r.term where r.code = p_code and r.term <> a;
  if o is not null then raise exception 'الرمز % مرتبط بالفصل «%»', p_code, o using errcode = 'P0001'; end if;
  if exists (select 1 from rgs_src where term = a and status = 'done') then raise exception 'حُفظت درجات بالرمز الحالي، فلا يُغيَّر' using errcode = 'P0001'; end if;
  select name into nm from app_user where id = auth.uid();
  insert into rgs_term (term, code, by_name) values (a, p_code, nm) on conflict (term) do update set code = excluded.code, by_name = excluded.by_name, at = now();
  insert into audit (by_id, by_name, act, det) values (auth.uid(), nm, 'rgs-term', format('رمز الفصل %s في رايات: %s', a, p_code));
  return jsonb_build_object('term', a, 'code', p_code);
end $$;

-- الحفظ. p_accept: [[الرقم، المكوّن، القديمة كما عُرضت، الجديدة، موافقة على اختلاف الاسم]]
create or replace function rgs_commit(p_id text, p_crn text, p_src bigint, p_accept jsonb, p_over boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  u jsonb; pl jsonb; q jsonb; l jsonb; c jsonb; key text; seen jsonb := '{}'::jsonb; pg jsonb := '{}'::jsonb; pt jsonb := '{}'::jsonb; chg jsonb := '[]'::jsonb; me text := my_legacy(); nm text; gid text; ss jsonb;
  na int := 0; nc int := 0; iso text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'); fl jsonb; r0 rgs_run;
begin
  perform rgs_need();
  if coalesce(p_id, '') !~ '^RG[A-Za-z0-9-]{8,40}$' then raise exception 'معرّف عملية غير صالح'; end if;
  select * into r0 from rgs_run where id = p_id;
  if found then if r0.by_uid is distinct from auth.uid() or r0.crn <> p_crn then raise exception 'معرّف عملية مستخدم' using errcode = '42501'; end if; return jsonb_build_object('id', p_id, 'again', true); end if;
  u := rgs_unit(p_crn);
  if u->>'host' is null or not grade_may(u->>'host') then raise exception 'الشعبة % غير مسندة إليك، فلا تُحفظ درجاتها من حسابك', p_crn using errcode = '42501'; end if;
  perform 1 from doc where col = 'gsec' and id = u->>'host' for update;
  perform 1 from doc where col = 'gmarks' and id = u->>'host' for update;
  if (select max(id) from rgs_src where term = term_active_id() and crn = p_crn and status in ('open', 'done')) is distinct from p_src then raise exception 'يوجد استيراد أحدث لهذه الشعبة. أعد المراجعة قبل الحفظ' using errcode = 'P0001'; end if;
  pl := rgs_plan(p_crn, p_src);
  if pl->>'gate' is not null then raise exception '%', pl->>'gate' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_accept) is distinct from 'array' or jsonb_array_length(p_accept) = 0 then raise exception 'لم تُحدد درجات للحفظ' using errcode = 'P0001'; end if;
  for q in select x from jsonb_array_elements(p_accept) x loop
    key := (q->>0) || '|' || (q->>1);
    if seen ? key then raise exception 'الدرجة نفسها محددة مرتين (%)', q->>0 using errcode = 'P0001'; end if; seen := seen || jsonb_build_object(key, 1);
    l := (select x from jsonb_array_elements(pl->'lines') x where x->>'id' = q->>0); c := l->'c'->(q->>1);
    if l is null or c is null or coalesce(l->>'st', '') not in ('diff', 'name', 'err') or coalesce(c->>'st', '') not in ('new', 'diff') then raise exception 'درجة المتدرب % لم تعد قابلة للحفظ. أعد المراجعة، ولم يُحفظ شيء', coalesce(l->>'name', q->>0) using errcode = 'P0001'; end if;
    if l->>'st' = 'name' and not coalesce((q->>4)::boolean, false) then raise exception 'اسم المتدرب % مختلف في رايات ولم تؤكد مطابقته', l->>'name' using errcode = 'P0001'; end if;
    if (c->>'h')::numeric is distinct from (q->>2)::numeric or (c->>'r')::numeric is distinct from (q->>3)::numeric then raise exception 'تغيّرت درجة % في حاضر بعد المراجعة (الآن %). أعد المراجعة، ولم يُحفظ شيء', l->>'name', coalesce(c->>'h', 'فارغة') using errcode = 'P0001'; end if;
    if c->>'st' = 'diff' and not coalesce(p_over, false) then raise exception 'استبدال درجة موجودة يحتاج موافقة صريحة' using errcode = 'P0001'; end if;
    if c->>'st' = 'new' then na := na + 1; else nc := nc + 1; end if;
    chg := chg || jsonb_build_array(jsonb_build_array(q->>0, q->>1, c->'h', c->'r'));
    pg := jsonb_set(pg, array[q->>0], coalesce(pg->(q->>0), '{}'::jsonb) || jsonb_build_object(q->>1, c->'r'));
    pt := jsonb_set(pt, array[q->>0], coalesce(pt->(q->>0), '{}'::jsonb) || jsonb_build_object(q->>1, jsonb_build_array(iso, me)));
  end loop;
  select name into nm from app_user where id = auth.uid(); fl := pl->'src'->'files'; ss := rgs_stats(pl);
  perform set_config('haader.sys', '1', true);
  insert into doc (col, id, data) values ('gmarks', u->>'host', jsonb_build_object('g', pg, 't', pt, 's', '{}'::jsonb))
    on conflict (col, id) do update set data = jsonb_deep_merge(doc.data, excluded.data);
  perform set_config('haader.sys', '', true);
  gid := 'GI' || to_char(now() at time zone 'utc', 'YYMMDDHH24MISS') || '-' || (u->>'host') || '-' || substr(md5(random()::text), 1, 4);
  insert into grade_import (id, crn, by_uid, by_legacy, by_name, file, overwrite, n_add, n_chg, n_same, changes)
    values (gid, u->>'host', auth.uid(), me, nm, left(format('رايات ← حاضر، الشعبة %s (%s): %s', p_crn, u->>'kind', p_id), 200), nc > 0, na, nc, (ss->>'csame')::int, chg);
  insert into audit (by_id, by_name, act, crn, trainee_id, comp, old_val, new_val, det)
    select auth.uid(), nm, 'rgs-sync', u->>'host', x->>0, x->>1, x->>2, x->>3, p_id from jsonb_array_elements(chg) x;
  insert into rgs_run (id, term, crn, host, kind, course, code, src, by_uid, by_name, n_read, n_add, n_chg, n_empty, files, comps, lines, gi)
    values (p_id, term_active_id(), p_crn, u->>'host', u->>'kind', u->>'course', u->>'code', p_src, auth.uid(), nm, (ss->>'got')::int, na, nc, (ss->>'blank')::int, fl, pl->'comps',
      (select jsonb_agg(x || jsonb_build_object('do', coalesce((select jsonb_agg(y->1) from jsonb_array_elements(chg) y where y->>0 = x->>'id'), '[]'::jsonb)) order by o) from jsonb_array_elements(pl->'lines') with ordinality z(x, o)), gid);
  update rgs_src set status = 'done' where id = p_src;
  return jsonb_build_object('id', p_id, 'add', na, 'chg', nc, 'gi', gid);
end $$;

-- التحقق بطلب مستقل: يقرأ المحفوظ فعلاً. ok: حُفظ كل المختار ولم يبق اختلاف. partial: بقي ما لم يُعتمد أو يحتاج مراجعة
create or replace function rgs_verify(p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r rgs_run; mk jsonb; l jsonb; k text; out jsonb := '[]'::jsonb; now_ jsonb; ok int := 0; bad int := 0; lf int := 0; fs text; v numeric;
begin
  select * into r from rgs_run where id = p_id for update;
  if not found then raise exception 'لم تُنفَّذ العملية' using errcode = 'P0001'; end if;
  if not (r.by_uid = auth.uid() or me_role() = 'admin') then raise exception 'ليست عمليتك' using errcode = '42501'; end if;
  if r.status <> 'running' then return to_jsonb(r) - 'by_uid'; end if;
  if r.term is distinct from term_active_id() then raise exception 'العملية من فصل آخر' using errcode = '42501'; end if;
  select data into mk from doc where col = 'gmarks' and id = r.host;
  for l in select x from jsonb_array_elements(r.lines) x loop
    now_ := '{}'::jsonb;
    for k in select jsonb_object_keys(l->'c') loop
      v := grade_num(mk->'g'->(l->>'id')->k); now_ := now_ || jsonb_build_object(k, v);
      if l->'do' ? k then if v is not distinct from (l->'c'->k->>'r')::numeric then ok := ok + 1; else bad := bad + 1; end if;
      elsif l->'c'->k->>'st' in ('new', 'diff', 'err') then lf := lf + 1; end if;
    end loop;
    if l->>'st' in ('mis', 'dup', 'nosrc') then lf := lf + 1; end if;
    out := out || jsonb_build_array(l || jsonb_build_object('now', now_));
  end loop;
  fs := case when bad = 0 and lf = 0 and not exists (select 1 from jsonb_array_elements(r.comps) c where not coalesce((c->>'ok')::boolean, false)) then 'ok' when ok > 0 then 'partial' else 'fail' end;
  update rgs_run set status = fs, done_at = now(), lines = out, n_ok = ok, n_fail = bad, n_left = lf where id = p_id returning * into r;
  update integ_service set last_run = now(), last_status = fs, last_count = ok where id = 'rayat.grades_import';
  return to_jsonb(r) - 'by_uid';
end $$;

create or replace function rgs_cancel(p_crn text, p_src bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s rgs_src; u jsonb; nm text; i text := rgs_id('RC');
begin
  perform rgs_need();
  select * into s from rgs_src where id = p_src and crn = p_crn and term = term_active_id() for update;
  if s.id is null then raise exception 'لا يوجد استيراد لإلغائه' using errcode = 'P0001'; end if;
  if not grade_may(s.host) then raise exception 'الشعبة % غير مسندة إليك', p_crn using errcode = '42501'; end if;
  if s.status <> 'open' then return jsonb_build_object('ok', true, 'again', true, 'plan', rgs_plan(p_crn)); end if;
  select name into nm from app_user where id = auth.uid(); u := rgs_unit(p_crn);
  update rgs_src set status = 'cancel' where id = p_src;
  insert into rgs_run (id, op, term, crn, host, kind, course, code, src, done_at, by_uid, by_name, status, n_read, files)
    values (i, 'cancel', s.term, p_crn, s.host, u->>'kind', u->>'course', u->>'code', p_src, now(), auth.uid(), nm, 'cancel', (select count(*) from jsonb_array_elements(s.cells) x where grade_num(x->'v') is not null), s.files);
  insert into audit (by_id, by_name, act, crn, det) values (auth.uid(), nm, 'rgs-cancel', p_crn, i);
  return jsonb_build_object('ok', true, 'plan', rgs_plan(p_crn));
end $$;

create or replace function rgs_log(p jsonb default '{}'::jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(x) - 'by_uid' - 'lines' - 'comps' order by x.at desc), '[]'::jsonb) from (
    select r.*, coalesce(g.status = 'undone', false) as undone from rgs_run r left join grade_import g on g.id = r.gi
    where (me_role() in ('admin', 'head') or (me_role() = 'trainer' and r.by_uid = auth.uid()))
      and (coalesce(p->>'term', '') = '' or r.term = p->>'term') and (coalesce(p->>'crn', '') = '' or r.crn = p->>'crn')
      and (coalesce(p->>'code', '') = '' or r.code = p->>'code') and (coalesce(p->>'status', '') = '' or r.status = p->>'status')
    order by r.at desc limit 500) x
$$;
create or replace function rgs_run_get(p_id text) returns jsonb
language sql stable security definer set search_path = public as $$
  select (to_jsonb(r) - 'by_uid') || jsonb_build_object('undone', coalesce(g.status = 'undone', false)) from rgs_run r left join grade_import g on g.id = r.gi
  where r.id = p_id and (me_role() in ('admin', 'head') or (me_role() = 'trainer' and r.by_uid = auth.uid()))
$$;

create or replace function term_syncs(p_term text) returns int
language sql stable security definer set search_path = public as $$
  select (select count(*) from sync_run where term = p_term and (term_owner_filter() is null or by_id = auth.uid()))::int
       + (select count(*) from msync_run where term = p_term and (term_owner_filter() is null or by_uid = auth.uid()))::int
       + (select count(*) from rgs_run where term = p_term and op = 'sync' and (term_owner_filter() is null or by_uid = auth.uid()))::int
$$;

revoke all on function rgs_norm(text), rgs_role(text), rgs_part(text), rgs_name_ok(text, text), rgs_need(), rgs_unit(text), rgs_comps(jsonb, jsonb), rgs_stats(jsonb), rgs_id(text), term_syncs(text) from public, anon, authenticated;
revoke all on function rgs_plan(text, bigint), rgs_overview(), rgs_load(text, jsonb), rgs_term_set(text), rgs_commit(text, text, bigint, jsonb, boolean), rgs_verify(text), rgs_cancel(text, bigint), rgs_log(jsonb), rgs_run_get(text) from public, anon;
grant execute on function rgs_plan(text, bigint), rgs_overview(), rgs_load(text, jsonb), rgs_term_set(text), rgs_commit(text, text, bigint, jsonb, boolean), rgs_verify(text), rgs_cancel(text, bigint), rgs_log(jsonb), rgs_run_get(text) to authenticated;
