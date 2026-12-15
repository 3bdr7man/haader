-- ====================================================================
-- 28: إدارة المعادين من الحرمان
--   مساران لا يختلطان: «مستوفٍ للشروط» يحسبه الخادم، و«باستثناء من المدرب» بقرار مدرب الشعبة وسببه.
--   القرار لا يمس الكشف ولا الملاحظات ولا الدرجات. ولا يغيّر شيئاً في رايات:
--   حالة المزامنة تُحدَّد من قراءة رايات اللاحقة للقرار، ولا تُعدّ ناجحة إلا بها.
--   rein/<رقم القرار>   rstat/<الشعبة> = قيد المتدربين في رايات كما قُرئ
-- ====================================================================
create or replace function term_scope_of(p_col text, p_id text) returns text
language sql immutable as $$
  select case
    when p_col = 'meta' then case
      when p_id in ('calendar', 'excuses', 'reinstated', 'lectures', 'timeline', 'audit', 'rayat') then 'term'
      when p_id in ('org', 'settings', 'qrkey', 'versions', 'mail', 'claudelog', 'svccfg', 'dreqcfg') then 'global'
    end
    when p_col like 'glog/%' or p_col like 'glogs/%' then 'term'
    when p_col in ('sections', 'marks', 'notes', 'qrs', 'gsec', 'gmarks', 'gsnap', 'gops', 'gvis', 'gsrc',
                   'dlist', 'dreq', 'sreq', 'lead', 'rein', 'rstat', 'exc', 'warnlog', 'glog', 'glogs') then 'term'
    when p_col in ('accounts', 'tacc', 'logins', 'bosla', 'bviol', 'bcase', 'bforms', 'gcfg') then 'global'
  end
$$;

create or replace function doc_may_see2(p_col text, p_id text, p_crn text, p_data jsonb) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when me_role() is null then false
    when p_col in ('sreq', 'rein', 'rstat') and me_role() = 'viewer' then false           -- الطلبات الخاصة ليست لحساب الاطلاع
    when me_role() in ('admin', 'head', 'viewer') then p_col <> 'logins' or me_role() = 'admin'
    when p_col = 'logins' then false
    when p_col in ('glog', 'glogs') then p_id = auth.uid()::text or p_id = 'acc-' || my_legacy()
    when p_col like 'glog/%' or p_col like 'glogs/%' then split_part(p_col, '/', 2) in (auth.uid()::text, 'acc-' || my_legacy())
    when p_col in ('bviol', 'bforms') then true
    when p_col = 'bcase' then p_data->>'by' = my_legacy() or advisor_of(p_data->>'id') = my_legacy()
    when p_col = 'tacc' then may_manage_trainee(p_id)
    when p_crn is null then true
    else doc_owner_of(p_crn) = my_legacy()
  end
$$;

create or replace function dreq_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('haader.dreq', true), '') <> '1' then
    raise exception '%', case when coalesce(new.col, old.col) in ('sreq', 'lead') then 'خدمات المتدرب تُدار من دوالها فقط، ولا تُعدَّل مباشرة.' when coalesce(new.col, old.col) in ('rein', 'rstat') then 'قرارات الإعادة من الحرمان تُدار من خدمتها فقط، ولا تُعدَّل مباشرة.' else 'طلبات رفع الحرمان تُدار من خدمتها فقط، ولا تُعدَّل مباشرة.' end using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists a3_dreq_guard_new on doc;
drop trigger if exists a3_dreq_guard_old on doc;
create trigger a3_dreq_guard_new before insert or update on doc
  for each row when (new.col in ('dreq', 'dlist', 'exc', 'sreq', 'lead', 'rein', 'rstat')) execute function dreq_guard();
create trigger a3_dreq_guard_old before update or delete on doc
  for each row when (old.col in ('dreq', 'dlist', 'exc', 'sreq', 'lead', 'rein', 'rstat')) execute function dreq_guard();
drop policy if exists doc_del on doc;
create policy doc_del on doc for delete to authenticated using (
  me_role() = 'admin' and col not in ('bviol', 'bcase', 'warnlog', 'logins', 'glog', 'glogs', 'dreq', 'dlist', 'exc', 'sreq', 'lead', 'rein', 'rstat') and col not like 'glog%');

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
  -- قرار إعادة موثق يُبقي الكشف كما هو: خانات «سحب» تبقى سجلاً ولا تجعله منسحباً
  if wd and exists (select 1 from doc r, jsonb_array_elements(r.data->'rows') x where r.col = 'meta' and r.id = 'reinstated' and x->>'crn' = p_crn and x->>'id' = p_tid and x ? 'rein') then wd := false; end if;
  return jsonb_build_object(
    'crn', p_crn, 'course', coalesce(sec->>'course', sec->>'title', ''), 'kind', coalesce(sec->>'kind', ''),
    'trainer', sec->>'trainer', 'trainerName', coalesce((select a.data->>'name' from doc a where a.col = 'accounts' and a.id = sec->>'trainer'), ''),
    'name', rr->>'name', 'abs', ab, 'absent', n, 'warn', warn, 'dep', dep, 'lateLimit', ll, 'recorded', rec,
    'wd', wd, 'real', rw, 'deprived', (not rw) and (n >= dep or wd),
    'depDate', coalesce(dep_d, first_w),
    'reinst', exists (select 1 from doc r, jsonb_array_elements(r.data->'rows') x where r.col = 'meta' and r.id = 'reinstated' and x->>'crn' = p_crn and x->>'id' = p_tid));
end $$;

create or replace function rein_reasons() returns jsonb
language sql immutable set search_path = public as $$
  select '["منح المتدرب فرصة إضافية لإكمال متطلبات المقرر","ظروف خاصة قدّرها المدرب","السماح للمتدرب بأداء الاختبار النهائي","معالجة حالة حرمان استثنائية","قرار تقديري من المدرب","سبب آخر"]'::jsonb
$$;

-- الحد الأعلى للغياب في الإعادة الاعتيادية، والمقررات المشمولة وحدها
create or replace function rein_limit(p_course text, p_kind text) returns int
language sql immutable set search_path = public as $$
  select case when p_course like '%تطبيقات الحاسب المتقدمة%' then 3
    when p_course ~ 'التوجيه والتحويل 1|توجيه وتحويل 1' then case when p_kind = 'عملي' then 6 else 3 end end
$$;

-- دليل أداء الاختبار النهائي: درجة نهائي مرصودة، أو محاولة مسلَّمة في سجل المزامنة. التسجيل والإتاحة ليسا دليلاً
create or replace function rein_final(p_crn text, p_tid text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare sc jsonb; g text; gs jsonb; mk jsonb; s jsonb; c jsonb; v numeric; best jsonb; kd text; rv jsonb;
begin
  select data into sc from doc where col = 'sections' and id = p_crn; kd := sc->>'kind';
  select id, data into g, gs from doc where col = 'gsec' and id in (p_crn, coalesce(nullif(sc->>'pair', ''), p_crn)) order by (id = p_crn) desc limit 1;
  if gs is null then return jsonb_build_object('st', 'unknown', 'why', 'لا توجد شعبة رصد لهذا المقرر'); end if;
  select data into mk from doc where col = 'gmarks' and id = g; select data into s from doc where col = 'gsrc' and id = g;
  for c in select x from jsonb_array_elements(gs->'comps') x where x->>'desc' like '%نهائي%' order by (x->>'part' = kd) desc loop
    v := grade_num(mk->'g'->p_tid->(c->>'k'));
    if v is not null then
      best := jsonb_build_object('st', 'done', 'k', c->>'k', 'score', trim_scale(v), 'max', c->'max', 'at', mk->'t'->p_tid->(c->>'k')->>0,
        'src', case when s->>'k' = c->>'k' and s->'g' ? p_tid then (s->>'src') || ': ' || (s->>'exam') else 'درجة «' || (c->>'desc') || '» المرصودة في حاضر' end);
      exit;
    end if;
  end loop;
  if best is not null then return best; end if;
  rv := s->'rev'->p_tid;
  if rv is not null and rv->>'o' is not null then
    if rv->>'why' like '%غير مكتملة%' then return jsonb_build_object('st', 'open', 'src', (s->>'src') || ': ' || (s->>'exam'), 'why', rv->>'why'); end if;
    return jsonb_build_object('st', 'done', 'k', s->>'k', 'score', rv->'o', 'max', s->'max', 'at', s->>'at', 'src', (s->>'src') || ': ' || (s->>'exam'), 'why', 'الدرجة لم تُرصد في حاضر: ' || (rv->>'why'));
  end if;
  return jsonb_build_object('st', 'no', 'why', 'لا درجة نهائي مرصودة ولا محاولة مسلَّمة');
end $$;

-- تصنيف القيد في رايات: ok نشط (مسجل أو معاد قيده)، dep حرمان، off مطوي أو منسحب
create or replace function rein_rclass(p text) returns text
language sql immutable set search_path = public as $$
  select case when coalesce(btrim(p), '') = '' then 'unknown' when p like '%معاد%' then 'ok' when p like '%حرمان%' then 'dep' when p like '%مطوي%' or p like '%منسحب%' or p like '%محذوف%' then 'off' when p like '%مسجل%' then 'ok' else 'unknown' end
$$;

-- فحص متدرب في شعبة: بياناته، والشروط غير المستوفاة، والتصنيف
create or replace function rein_row(p_crn text, p_tid text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s jsonb := dreq_sec_stat(p_crn, p_tid); lim int; f jsonb; rs jsonb; rt text; rc text; um jsonb := '[]'::jsonb; cls text; need boolean; d jsonb; old jsonb; a int;
begin
  if s is null then return null; end if;
  lim := rein_limit(s->>'course', s->>'kind'); if lim is null then return null; end if;
  f := rein_final(p_crn, p_tid); a := (s->>'absent')::int;
  select data into rs from doc where col = 'rstat' and id = p_crn; rt := rs->'st'->>p_tid; rc := rein_rclass(rt);
  select data into d from doc where col = 'rein' and data->>'crn' = p_crn and data->>'tid' = p_tid and data->>'status' = 'active' limit 1;
  if d is null then select x into old from doc r, jsonb_array_elements(r.data->'rows') with ordinality q(x, n) where r.col = 'meta' and r.id = 'reinstated' and x->>'crn' = p_crn and x->>'id' = p_tid order by n desc limit 1; end if;
  if f->>'st' <> 'done' then um := um || jsonb_build_array(jsonb_build_object('k', 'final', 't', case f->>'st' when 'open' then 'محاولة الاختبار النهائي غير مكتملة' else 'لم يؤدِ الاختبار النهائي' end)); end if;
  if rc <> 'ok' then um := um || jsonb_build_array(jsonb_build_object('k', 'rayat', 't', case rc when 'unknown' then 'لم تُقرأ حالته في رايات' else 'حالته في رايات: ' || rt end)); end if;
  if a > lim then um := um || jsonb_build_array(jsonb_build_object('k', 'abs', 't', format('غيابه %s، والحد %s', a, lim))); end if;
  need := (s->>'deprived')::boolean or rc in ('dep', 'off') or rt like '%معاد%';
  cls := case when d is not null or old is not null then 'done' when (s->>'real')::boolean then 'off' when not need then 'none'
    when rc = 'off' then 'manual' when f->>'st' = 'unknown' or rc = 'unknown' then 'unknown' when f->>'st' = 'open' then 'manual'
    when f->>'st' = 'no' then 'nofinal' when rc <> 'ok' then 'rayat' when a > lim then 'over' else 'ok' end;
  return jsonb_build_object('crn', p_crn, 'tid', p_tid, 'name', s->>'name', 'course', s->>'course', 'kind', s->>'kind', 'trainer', s->>'trainer', 'trainerName', s->>'trainerName',
    'absent', a, 'limit', lim, 'dep', s->'dep', 'wd', s->'wd', 'deprived', s->'deprived', 'final', f, 'rayat', jsonb_build_object('t', rt, 'c', rc, 'at', rs->>'at'), 'unmet', um, 'cls', cls,
    'dec', case when d is null then null else d - 'log' end, 'old', case when old is null then null else jsonb_build_object('date', old->>'date', 'note', old->>'note', 'kind', old->>'kind') end);
end $$;

create or replace function rein_list() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r text := me_role();
begin
  if r is null or r = 'viewer' then raise exception 'للمدربين ورئيس القسم ومسؤول المنصة.' using errcode = '42501'; end if;
  return jsonb_build_object('at', dreq_iso(), 'reasons', rein_reasons(),
    'rows', coalesce((select jsonb_agg(z.v) from (select rein_row(d.id, x->>'id') v from doc d, jsonb_array_elements(d.data->'rows') x where d.col = 'sections' and coalesce(x->>'name', '') <> '' and (r in ('admin', 'head') or dreq_owner(d.id)) order by d.id) z where z.v is not null), '[]'::jsonb),
    'decs', coalesce((select jsonb_agg(d.data order by d.data->>'at' desc) from doc d where d.col = 'rein' and (r in ('admin', 'head') or dreq_owner(d.data->>'crn'))), '[]'::jsonb));
end $$;

-- حالة المزامنة من قراءة رايات: لا تُعدّ ناجحة إلا بقراءة لاحقة للقرار تُظهر القيد نشطاً
create or replace function rein_sync_of(p_d jsonb, p_rt text, p_at text) returns jsonb
language sql stable set search_path = public as $$
  select case when p_at is null or p_at::timestamptz <= (p_d->>'at')::timestamptz then jsonb_build_object('st', 'wait', 'why', 'بانتظار قراءة رايات بعد القرار')
    when rein_rclass(p_rt) = 'ok' then jsonb_build_object('st', 'done', 'at', p_at, 'rayat', p_rt, 'why', 'قيده في رايات نشط: ' || p_rt)
    when rein_rclass(p_rt) = 'unknown' then jsonb_build_object('st', 'fail', 'at', p_at, 'rayat', p_rt, 'why', 'لم يظهر قيده في قراءة رايات')
    else jsonb_build_object('st', 'fail', 'at', p_at, 'rayat', p_rt, 'why', 'ما زال قيده في رايات: ' || p_rt || '. يلزم إجراء معتمد من صاحب الصلاحية في رايات') end
$$;

create or replace function rein_make(p_crn text, p_tid text, p_kind text, p_rsn text, p_det text, p_note text) returns text
language plpgsql security definer set search_path = public as $$
declare r jsonb; rid text; iso text := dreq_iso(); nm text := dreq_name(auth.uid()); hij text := coalesce(dreq_hijri_today(), ''); d jsonb; h0 text; h1 text;
begin
  if not coalesce(dreq_owner(p_crn), false) then raise exception 'قرار الإعادة من الحرمان لمدرب المقرر المسؤول عن الشعبة % وحده.', p_crn using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('haader.rein.' || p_crn || '.' || p_tid));
  r := rein_row(p_crn, p_tid);
  if r is null then raise exception 'المتدرب % ليس في الشعبة %، أو أن المقرر خارج نطاق الإعادة.', p_tid, p_crn using errcode = 'P0001'; end if;
  if r->>'cls' = 'done' then raise exception 'سبق أن أُعيد % من الحرمان في الشعبة %، فلا يُكرَّر القرار.', r->>'name', p_crn using errcode = 'P0001'; end if;
  if r->>'cls' = 'off' or r->'rayat'->>'c' = 'off' then raise exception 'قيد % في رايات مطوي أو مسحوب. هذا قيد نظامي لا يملك المدرب استثناءه.', r->>'name' using errcode = 'P0001'; end if;
  if r->>'cls' = 'none' then raise exception '% غير محروم في الشعبة %.', r->>'name', p_crn using errcode = 'P0001'; end if;
  if p_kind = 'rule' and r->>'cls' <> 'ok' then raise exception '% غير مستوفٍ لشروط الإعادة: %.', r->>'name', (select string_agg(x->>'t', '، ') from jsonb_array_elements(r->'unmet') x) using errcode = 'P0001'; end if;
  if p_kind = 'trainer' and r->>'cls' = 'ok' then raise exception '% مستوفٍ للشروط. أعده من «إعادة المستوفين»، فلا حاجة إلى استثناء.', r->>'name' using errcode = 'P0001'; end if;
  select md5(string_agg(col || id || data::text, '' order by col, id)) into h0 from doc where col in ('marks', 'notes', 'gmarks', 'gsec') ;
  rid := 'N' || to_char(clock_timestamp() at time zone 'Asia/Riyadh', 'YYMMDD') || '-' || p_crn || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 4));
  d := jsonb_build_object('id', rid, 'kind', p_kind, 'crn', p_crn, 'tid', p_tid, 'name', r->>'name', 'course', r->>'course', 'secKind', r->>'kind', 'trainer', my_legacy(), 'trainerName', nm, 'at', iso, 'hijri', hij,
    'prev', case when (r->>'deprived')::boolean then 'محروم' else 'محروم في رايات' end, 'state', 'معاد من الحرمان', 'note', 'معاد من الحرمان', 'absent', r->'absent', 'limit', r->'limit', 'final', r->'final', 'rayat', r->'rayat',
    'unmet', r->'unmet', 'reason', p_rsn, 'detail', p_det, 'extra', p_note, 'status', 'active', 'sync', jsonb_build_object('st', 'wait', 'why', 'بانتظار قراءة رايات بعد القرار'), 'log', '[]'::jsonb);
  d := dreq_log(d, case p_kind when 'rule' then 'إعادة من الحرمان: مستوفٍ للشروط' else 'إعادة من الحرمان باستثناء من المدرب' end, nm, concat_ws(' — ', nullif(p_rsn, ''), nullif(p_det, '')));
  perform dreq_put('rein', rid, d);
  perform set_config('haader.sys', '1', true);
  insert into doc (col, id, data) values ('meta', 'reinstated', jsonb_build_object('rows', jsonb_build_array(jsonb_build_object('crn', p_crn, 'id', p_tid, 'name', r->>'name', 'date', hij, 'dates', '', 'note', 'معاد من الحرمان', 'kind', p_kind, 'rein', rid))))
    on conflict (col, id) do update set data = jsonb_build_object('rows', coalesce(doc.data->'rows', '[]'::jsonb) || (excluded.data->'rows'));
  perform set_config('haader.sys', '', true);
  insert into audit (by_id, by_name, act, crn, trainee_id, old_val, new_val, det) values (auth.uid(), nm, 'rein-' || p_kind, p_crn, p_tid, d->>'prev', 'معاد من الحرمان', left(rid || case when p_rsn <> '' then ' — ' || p_rsn else '' end || case when p_det <> '' then ' — ' || p_det else '' end, 400));
  perform svc_notify('t', p_tid, 'rein', null, p_crn, format('صدر قرار إعادتك من الحرمان في «%s»، الشعبة %s.', r->>'course', p_crn), 'rein:' || rid);
  -- تحقق من الحفظ ومن سلامة الكشف والدرجات قبل إتمام العملية
  select md5(string_agg(col || id || data::text, '' order by col, id)) into h1 from doc where col in ('marks', 'notes', 'gmarks', 'gsec');
  if h0 is distinct from h1 then raise exception 'تغيّر الكشف أو الدرجات أثناء العملية، فأُلغيت.'; end if;
  if rein_row(p_crn, p_tid)->'dec'->>'id' is distinct from rid then raise exception 'لم يُحفظ القرار، فأُلغيت العملية.'; end if;
  return rid;
end $$;

-- إعادة المستوفين: قائمة محددة بالاسم، ويعيد الخادم فحص كل متدرب
create or replace function rein_rule(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare x jsonb; ids jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'حدد متدرباً واحداً على الأقل.' using errcode = 'P0001'; end if;
  for x in select y from jsonb_array_elements(p_rows) y loop ids := ids || to_jsonb(rein_make(x->>'crn', x->>'tid', 'rule', '', '', '')); end loop;
  return jsonb_build_object('ok', true, 'ids', ids);
end $$;

-- استثناء المدرب: متدرب واحد في كل قرار، بسبب وتأكيد
create or replace function rein_except(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rs text := btrim(coalesce(p->>'reason', '')); dt text := left(btrim(coalesce(p->>'detail', '')), 1000); rid text;
begin
  if jsonb_typeof(p->'tid') <> 'string' then raise exception 'الاستثناء لمتدرب واحد في كل قرار.' using errcode = 'P0001'; end if;
  if not rein_reasons() ? rs then raise exception 'اختر سبب الاستثناء. لا يُقبل القرار دون سبب.' using errcode = 'P0001'; end if;
  if rs = 'سبب آخر' and char_length(dt) < 5 then raise exception 'اكتب تفاصيل السبب.' using errcode = 'P0001'; end if;
  if (p->>'ok')::boolean is distinct from true then raise exception 'أكّد قرارك قبل الاعتماد.' using errcode = 'P0001'; end if;
  rid := rein_make(p->>'crn', p->>'tid', 'trainer', rs, dt, left(btrim(coalesce(p->>'note', '')), 500));
  return jsonb_build_object('ok', true, 'id', rid);
end $$;

-- التراجع عن قرار صدر خطأً: يبقى في السجل «ملغى»
create or replace function rein_undo(p_id text, p_why text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d jsonb; w text := btrim(coalesce(p_why, '')); nm text := dreq_name(auth.uid());
begin
  select data into d from doc where col = 'rein' and id = p_id for update;
  if d is null or not coalesce(dreq_owner(d->>'crn'), false) then raise exception 'إلغاء القرار لمدرب الشعبة.' using errcode = '42501'; end if;
  if d->>'status' <> 'active' then raise exception 'القرار ملغى من قبل.' using errcode = 'P0001'; end if;
  if char_length(w) < 5 then raise exception 'سبب الإلغاء إلزامي.' using errcode = 'P0001'; end if;
  d := d || jsonb_build_object('status', 'undone', 'undo', jsonb_build_object('at', dreq_iso(), 'by', nm, 'why', left(w, 500))); d := dreq_log(d, 'إلغاء القرار', nm, left(w, 300));
  perform dreq_put('rein', p_id, d);
  perform set_config('haader.sys', '1', true);
  update doc set data = jsonb_build_object('rows', (select coalesce(jsonb_agg(x order by n), '[]'::jsonb) from jsonb_array_elements(data->'rows') with ordinality q(x, n) where x->>'rein' is distinct from p_id)) where col = 'meta' and id = 'reinstated';
  perform set_config('haader.sys', '', true);
  insert into audit (by_id, by_name, act, crn, trainee_id, old_val, new_val, det) values (auth.uid(), nm, 'rein-undo', d->>'crn', d->>'tid', 'معاد من الحرمان', d->>'prev', left(p_id || ' — ' || w, 400));
  return jsonb_build_object('ok', true);
end $$;

-- حفظ قراءة القيد من رايات (قراءة فقط، من نتيجة الجسر)، وتحديث حالة مزامنة القرارات السابقة لها
create or replace function rein_rstat_set(p_crn text, p_rows jsonb, p_at text, p_src text default 'جسر رايات') returns jsonb
language plpgsql security definer set search_path = public as $$
declare sc jsonb; c text; m jsonb; q record; s jsonb; nm text := dreq_name(auth.uid()); n int := 0; nd int := 0; nf int := 0; cur jsonb;
begin
  select data into sc from doc where col = 'sections' and id = p_crn;
  if sc is null or not coalesce(dreq_owner(p_crn), false) then raise exception 'قراءة رايات يحفظها مدرب الشعبة.' using errcode = '42501'; end if;
  if p_at is null or p_at::timestamptz > now() + interval '5 minutes' then raise exception 'وقت القراءة غير صالح.' using errcode = 'P0001'; end if;
  select jsonb_object_agg(x->>'id', btrim(x->>'st')) into m from jsonb_array_elements(p_rows) x where coalesce(x->>'id', '') ~ '^[0-9]{6,12}$' and coalesce(btrim(x->>'st'), '') <> '';
  if m is null then raise exception 'القراءة لا تحوي حالات القيد.' using errcode = 'P0001'; end if;
  foreach c in array array_remove(array[p_crn, nullif(sc->>'pair', '')], null) loop
    if not coalesce(dreq_owner(c), false) then continue; end if;
    if not exists (select 1 from doc d, jsonb_array_elements(d.data->'rows') x where d.col = 'sections' and d.id = c and m ? (x->>'id')) then continue; end if;
    select data into cur from doc where col = 'rstat' and id = c;
    if cur is not null and (cur->>'at')::timestamptz > p_at::timestamptz then continue; end if;
    perform dreq_put('rstat', c, jsonb_build_object('crn', c, 'at', p_at, 'src', left(p_src, 60), 'byName', nm, 'st', m)); n := n + 1;
    for q in select id, data from doc where col = 'rein' and data->>'crn' = c and data->>'status' = 'active' loop
      s := rein_sync_of(q.data, m->>(q.data->>'tid'), p_at);
      if s->>'st' = 'done' then nd := nd + 1; elsif s->>'st' = 'fail' then nf := nf + 1; end if;
      if s->>'st' is distinct from q.data->'sync'->>'st' then
        perform dreq_put('rein', q.id, dreq_log(q.data || jsonb_build_object('sync', s), case s->>'st' when 'done' then 'تمت المزامنة مع رايات' when 'fail' then 'تعذرت المزامنة مع رايات' else 'بانتظار المزامنة' end, nm, s->>'why'));
      elsif s is distinct from q.data->'sync' then perform dreq_put('rein', q.id, q.data || jsonb_build_object('sync', s)); end if;
    end loop;
  end loop;
  return jsonb_build_object('ok', true, 'sections', n, 'done', nd, 'fail', nf);
end $$;

do $$ declare f record; pub text[] := array['rein_list', 'rein_rule', 'rein_except', 'rein_undo', 'rein_rstat_set']; begin
  for f in select p.oid::regprocedure sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'rein\_%' loop
    execute 'revoke all on function ' || f.sig || ' from public, anon, authenticated';
    if f.proname = any (pub) then execute 'grant execute on function ' || f.sig || ' to authenticated'; end if;
  end loop;
end $$;
