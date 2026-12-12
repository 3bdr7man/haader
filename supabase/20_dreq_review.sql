-- =====================================================================
-- منصة حاضر — 20: رفع الحرمان، المرحلة الثانية (المراجعة قبل القرار)
--
--   dreq_profile(p_id)   بطاقة التقييم قبل القرار: الحضور والغياب ونسبتهما، ودرجات الأعمال الفصلية
--                        المرصودة في حاضر، والطلبات السابقة، ومرات الإعادة بلونها، والمرفقات،
--                        ونقاط للمراجعة. للعرض فقط: لا توصية بقبول أو رفض، ولا تغيير في أي بيانات.
--   dreq_feed()          إشعارات رئيس القسم والمسؤول: قبول العذر، والرفض، وقرار الإعادة وإلغاؤه.
--   dreq_feed_seen()     تعليم الإشعارات مقروءة للمستخدم الحالي.
--   تثبيت search_path في سبع دوال نبّه إليها فحص الأمان في Supabase.
--
-- القواعد: لا شيء هنا يغيّر حالة الطلب أو الكشف أو الحرمان. رفع الحرمان يبقى قرار مدرب المقرر
-- عبر dreq_decide ثم dreq_reinstate بمرجع نظامي، كما في 18_dreq.sql.
-- =====================================================================

-- مستوى مرات الإعادة: 0 لا شيء، 1 أخضر، 2 أصفر، 3 فأكثر أحمر
create or replace function dreq_level(p_n int) returns text
language sql immutable set search_path = public as $$
  select case when coalesce(p_n, 0) <= 0 then 'none' when p_n = 1 then 'green' when p_n = 2 then 'yellow' else 'red' end
$$;

-- ---------- بطاقة التقييم قبل القرار ----------
create or replace function dreq_profile(p_id text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  d jsonb := dreq_get(p_id); r text := me_role(); t text; vcrn text;
  sec jsonb; m jsonb; st jsonb; cal jsonb; ll int; warn int; dep int; s jsonb;
  dt text; c text; pres int := 0; ab int := 0; late int := 0; late_abs int := 0; exc int := 0; canc int := 0; td int := 0; td_c int := 0;
  absent int; denom int; recorded int; gs jsonb; gm jsonb; comps jsonb := '[]'::jsonb; cp jsonb; it jsonb; items jsonb; v jsonb; sv jsonb;
  g_tot numeric := 0; g_max numeric := 0; g_n int := 0; lab_n int := 0; lab_of int := 0; tests jsonb := '[]'::jsonb;
  reqs jsonb; rein_total int; rein_here int; rein_courses int; nfiles int; ftypes jsonb; still int; asked int; prev_rej int; k_days int;
  checks jsonb := '[]'::jsonb; cfg jsonb := dreq_cfg();
begin
  if r is null or d is null then raise exception 'الطلب غير موجود.' using errcode = '42501'; end if;
  if not (r in ('admin', 'head', 'viewer') or dreq_owner(d->>'crn')) then raise exception 'الطلب ليس من شعبك.' using errcode = '42501'; end if;
  t := d->>'tid'; vcrn := d->>'crn';

  -- الحضور والغياب من الكشف بقواعد المنصة (H.stat)
  select data into sec from doc where col = 'sections' and id = vcrn;
  m := coalesce((select data->'m'->t from doc where col = 'marks' and id = vcrn), '{}'::jsonb);
  st := coalesce((select data from doc where col = 'meta' and id = 'settings'), '{}'::jsonb);
  cal := coalesce((select jsonb_object_agg(x->>1, x->>5) from doc, jsonb_array_elements(data->'rows') x where col = 'meta' and id = 'calendar'), '{}'::jsonb);
  ll := coalesce((st->>'lateLimit')::int, 15);
  if coalesce(sec->>'kind', '') = 'عملي' then warn := coalesce((st->>'warnP')::int, 8); dep := coalesce((st->>'depP')::int, 10);
  else warn := coalesce((st->>'warnT')::int, 4); dep := coalesce((st->>'depT')::int, 5); end if;
  for dt in select jsonb_array_elements_text(coalesce(sec->'dates', '[]'::jsonb)) loop
    c := coalesce(m->>dreq_dk(dt), '');
    if c = 'ح' then pres := pres + 1;
    elsif c = 'غ' then ab := ab + 1;
    elsif c = 'س' then exc := exc + 1;
    elsif c = 'ملغ' then canc := canc + 1;
    elsif c ~ '^م[0-9]+$' then late := late + 1; if substr(c, 2)::int > ll then late_abs := late_abs + 1; end if;
    end if;
    if cal->>dt = 'نعم' then td := td + 1; if c = 'ملغ' then td_c := td_c + 1; end if; end if;
  end loop;
  absent := ab + late_abs; denom := td - td_c; recorded := pres + ab + exc + late;
  s := dreq_sec_stat(vcrn, t);

  -- درجات الأعمال الفصلية المرصودة في حاضر لهذه الشعبة (إن وُجدت)
  select data into gs from doc where col = 'gsec' and id = vcrn;
  if gs is not null and gs->'rows' @> jsonb_build_array(jsonb_build_object('id', t)) then
    gm := coalesce((select data from doc where col = 'gmarks' and id = vcrn), '{}'::jsonb);
    for cp in select x from jsonb_array_elements(coalesce(gs->'comps', '[]'::jsonb)) x loop
      v := gm->'g'->t->(cp->>'k');
      items := '[]'::jsonb;
      for it in select x from jsonb_array_elements(coalesce(gs->'items'->(cp->>'k'), '[]'::jsonb)) x loop
        sv := gm->'s'->t->(cp->>'k')->(it->>'n');
        items := items || jsonb_build_array(jsonb_build_object('n', it->>'n', 'max', it->'max', 'v', case when jsonb_typeof(sv) = 'number' then sv end));
        if (it->>'n') ~ '(شهري|اختبار|كويز|quiz|exam|test)' then
          tests := tests || jsonb_build_array(jsonb_build_object('k', cp->>'k', 'part', cp->>'part', 'n', it->>'n', 'max', it->'max', 'v', case when jsonb_typeof(sv) = 'number' then sv end));
        end if;
      end loop;
      if coalesce(cp->>'part', '') = 'عملي' then lab_of := lab_of + 1; if jsonb_typeof(v) = 'number' then lab_n := lab_n + 1; end if; end if;
      if jsonb_typeof(cp->'max') = 'number' then g_max := g_max + (cp->>'max')::numeric; end if;
      if jsonb_typeof(v) = 'number' then g_tot := g_tot + (v::text)::numeric; g_n := g_n + 1; end if;
      comps := comps || jsonb_build_array(jsonb_build_object('k', cp->>'k', 'part', cp->>'part', 'desc', coalesce(cp->>'desc', ''), 'max', cp->'max',
        'v', case when jsonb_typeof(v) = 'number' then v end, 'items', items));
    end loop;
  end if;

  -- الطلبات السابقة للمتدرب: في هذا المقرر بالتفصيل، وفي غيره المقرر والحالة والتاريخ فقط
  select coalesce(jsonb_agg(case when x.data->>'course' = d->>'course'
      then jsonb_build_object('id', x.id, 'crn', x.data->>'crn', 'course', x.data->>'course', 'status', x.data->>'status', 'at', x.data->>'at', 'reason', x.data->>'reason', 'count', x.data->'count', 'same', true)
      else jsonb_build_object('id', x.id, 'crn', x.data->>'crn', 'course', x.data->>'course', 'status', x.data->>'status', 'at', x.data->>'at', 'same', false) end
      order by x.data->>'at' desc), '[]'::jsonb)
    into reqs from doc x where x.col = 'dreq' and x.data->>'tid' = t and x.id <> p_id;
  select count(*) filter (where x.data->>'status' = 'rejected') into prev_rej from doc x where x.col = 'dreq' and x.data->>'tid' = t and x.id <> p_id;

  -- مرات الإعادة القائمة (الملغى لا يُحتسب)
  select count(*), count(*) filter (where x.data->>'course' = d->>'course'), count(distinct x.data->>'course')
    into rein_total, rein_here, rein_courses
    from doc x where x.col = 'dreq' and x.data->>'tid' = t and x.data->>'status' = 'reinstated' and x.id <> p_id;

  -- المرفقات (العدد والنوع فقط)
  select count(*), coalesce(jsonb_object_agg(k, n), '{}'::jsonb) into nfiles, ftypes
    from (select case when type like '%pdf%' then 'pdf' else 'image' end k, count(*) n from dreq_file where req = p_id group by 1) z;
  nfiles := coalesce((select count(*) from dreq_file where req = p_id), 0);

  -- التواريخ المطلوبة: كم منها ما يزال غياباً مسجلاً الآن
  asked := jsonb_array_length(coalesce(d->'dates', '[]'::jsonb));
  select count(*) into still from jsonb_array_elements_text(coalesce(d->'dates', '[]'::jsonb)) a where coalesce(s->'abs', '[]'::jsonb) ? a;
  k_days := greatest(0, floor(extract(epoch from (now() - (d->>'at')::timestamptz)) / 86400)::int);

  -- نقاط للمراجعة: وقائع محايدة لا توصية فيها
  checks := jsonb_build_array(
    jsonb_build_object('t', 'التواريخ المطلوبة غياب مسجل الآن في الكشف', 'v', still || ' من ' || asked, 'ok', still = asked),
    jsonb_build_object('t', 'المتدرب محروم الآن في هذه الشعبة', 'v', case when coalesce((s->>'deprived')::boolean, false) then 'نعم' else 'لا' end, 'ok', null),
    jsonb_build_object('t', 'شواهد مرفقة بالطلب', 'v', nfiles::text, 'ok', nfiles > 0),
    jsonb_build_object('t', 'مرات الإعادة السابقة في كل المقررات', 'v', rein_total::text, 'ok', null, 'level', dreq_level(rein_total)),
    jsonb_build_object('t', 'طلبات سابقة مرفوضة', 'v', prev_rej::text, 'ok', null),
    jsonb_build_object('t', 'الأيام منذ التقديم', 'v', k_days || ' من ' || (cfg->>'deadline'), 'ok', case when d->>'status' in ('new', 'review', 'docs') then k_days <= (cfg->>'deadline')::int end));

  return jsonb_build_object(
    'id', p_id, 'tid', t, 'crn', vcrn, 'course', d->>'course', 'kind', coalesce(sec->>'kind', ''),
    'att', jsonb_build_object('dates', jsonb_array_length(coalesce(sec->'dates', '[]'::jsonb)), 'denom', denom, 'recorded', recorded,
      'pres', pres, 'late', late, 'lateAbs', late_abs, 'abs', ab, 'exc', exc, 'cancelled', canc, 'absent', absent,
      'absRate', case when denom > 0 then round(absent::numeric / denom, 4) end,
      'attRate', case when recorded > 0 then round((pres + late - late_abs)::numeric / recorded, 4) end,
      'warn', warn, 'dep', dep, 'deprived', coalesce(s->'deprived', 'false'::jsonb), 'depDate', s->'depDate', 'reinst', coalesce(s->'reinst', 'false'::jsonb), 'wd', coalesce(s->'wd', 'false'::jsonb)),
    'grades', case when gs is null or not (gs->'rows' @> jsonb_build_array(jsonb_build_object('id', t))) then null
      else jsonb_build_object('src', 'حاضر', 'comps', comps, 'entered', g_n, 'of', jsonb_array_length(comps), 'total', g_tot, 'max', g_max,
        'labs', jsonb_build_object('n', lab_n, 'of', lab_of), 'tests', tests) end,
    'reqs', reqs, 'prevRejected', prev_rej,
    'reinst', jsonb_build_object('total', rein_total, 'here', rein_here, 'courses', rein_courses, 'level', dreq_level(rein_total)),
    'files', jsonb_build_object('n', nfiles, 'types', ftypes),
    'checks', checks,
    'note', 'العرض لمساعدة مدرب المقرر في المراجعة، ولا يوصي بقبول أو رفض. القرار لمدرب المقرر وفق الصلاحيات واللوائح.');
end $$;

-- ---------- إشعارات رئيس القسم ----------
create table if not exists dreq_seen (
  uid uuid primary key,
  at  timestamptz not null default now()
);
alter table dreq_seen enable row level security;
revoke all on dreq_seen from anon, authenticated;

create or replace function dreq_feed() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r text := me_role(); seen timestamptz; ev jsonb;
begin
  if r is null or r not in ('admin', 'head') then raise exception 'إشعارات الطلبات لرئيس القسم ومسؤول المنصة.' using errcode = '42501'; end if;
  select at into seen from dreq_seen where uid = auth.uid();
  select coalesce(jsonb_agg(e order by e->>'at' desc), '[]'::jsonb) into ev from (
    select jsonb_build_object('at', l->>0, 'act', l->>1, 'by', l->>2, 'det', l->>3, 'id', x.id, 'tid', x.data->>'tid', 'name', x.data->>'name',
        'crn', x.data->>'crn', 'course', x.data->>'course', 'trainerName', x.data->>'trainerName', 'status', x.data->>'status',
        'new', seen is null or (l->>0)::timestamptz > seen) e
    from doc x, jsonb_array_elements(coalesce(x.data->'log', '[]'::jsonb)) l
    where x.col = 'dreq' and l->>1 in ('قبول العذر', 'رفض الطلب', 'قرار الإعادة من الحرمان', 'إلغاء قرار الإعادة')
      and (l->>0)::timestamptz > now() - interval '90 days'
    order by l->>0 desc limit 200) z;
  return jsonb_build_object('seen', seen, 'list', ev, 'unseen', (select count(*) from jsonb_array_elements(ev) e where (e->>'new')::boolean));
end $$;

create or replace function dreq_feed_seen() returns jsonb
language plpgsql security definer set search_path = public as $$
declare r text := me_role();
begin
  if r is null or r not in ('admin', 'head') then raise exception 'إشعارات الطلبات لرئيس القسم ومسؤول المنصة.' using errcode = '42501'; end if;
  insert into dreq_seen (uid, at) values (auth.uid(), now()) on conflict (uid) do update set at = excluded.at;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- تثبيت search_path (تنبيهات فحص الأمان) ----------
alter function dreq_dk(text) set search_path = public;
alter function dreq_iso() set search_path = public;
alter function dreq_today_serial() set search_path = public;
alter function dreq_log(jsonb, text, text, text) set search_path = public;
alter function ctl_ip() set search_path = public;
alter function ctl_via() set search_path = public;
alter function taqni_services_catalog() set search_path = public;

-- ---------- الصلاحيات ----------
revoke all on function dreq_level(int) from public, anon, authenticated;
revoke all on function dreq_profile(text), dreq_feed(), dreq_feed_seen() from public, anon;
grant execute on function dreq_profile(text), dreq_feed(), dreq_feed_seen() to authenticated;
