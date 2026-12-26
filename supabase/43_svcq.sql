-- ====================================================================
-- منصة حاضر — صف «تحتاج قراراً» وتصحيح القرار في طلبات المتدربين
-- 1) svc_queue: الطلبات المعلقة في شعب صاحب الحساب مصنفة: جاهز أو ناقص أو يحتاج مراجعة، مع أسباب التصنيف.
--    التصنيف وقائع للمراجعة، ولا يصدر عنه قرار: القرار من مدرب المقرر وحده.
-- 2) svc_seq_guard: لا يُكتب قرار فوق قرار، ولو ضُغط الزر في جهازين معاً.
-- 3) svc_correct: تصحيح قرار صدر بالخطأ بسبب مكتوب، والقرار الأول يبقى في الطلب وسجله.
-- ====================================================================

create or replace function svc_check(p_d jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  k text := case when p_d->>'id' like 'R%' then 'dreq' else p_d->>'kind' end; c text := p_d->>'crn'; t text := p_d->>'tid'; s jsonb; mk jsonb; v numeric; n int;
  nf int := (select count(*) from dreq_file f where f.req = p_d->>'id'); miss text[] := '{}'; rev text[] := '{}'; nt text[] := '{}'; x jsonb; lk boolean := att_locked(c);
begin
  if p_d->>'status' = 'docs' then miss := miss || 'ينتظر استكمال المتدرب'::text; end if;
  if coalesce(p_d->>'reason', '') = '' then miss := miss || 'السبب غير مكتوب'::text; end if;
  if k in ('abs', 'grade') and char_length(coalesce(p_d->>'detail', '')) < 10 then miss := miss || 'شرح الاعتراض ناقص'::text; end if;
  if k = 'dreq' and nf = 0 then miss := miss || 'لا شاهد مرفق'::text; elsif nf = 0 then nt := nt || 'بلا مرفقات'::text; end if;

  if svc_row(c, t) is null then rev := rev || 'المتدرب لم يعد في الشعبة'::text; end if;
  if svc_sec(c)->>'state' = 'مغلقة' then rev := rev || 'الشعبة مغلقة'::text; end if;
  if k in ('leave', 'abs', 'dreq') and lk then rev := rev || 'تحضير الفصل مغلق، فلا يتغير الكشف بالقرار'::text; end if;
  mk := coalesce((select data->'m'->t from doc where col = 'marks' and id = c), '{}'::jsonb);
  if k = 'abs' and coalesce(mk->>dreq_dk(p_d->>'date'), '') is distinct from p_d->>'code' then rev := rev || 'تغيّر الكشف بعد تقديم الاعتراض'::text; end if;
  if k = 'leave' then
    n := (select count(*) from jsonb_array_elements(p_d->'items') i where coalesce(mk->>dreq_dk(i->>'d'), '') not in ('', 'غ'));
    if n > 0 then rev := rev || 'سُجلت حالة في بعض لقاءات الطلب'::text; end if;
  end if;
  if k = 'grade' then
    select data into x from doc where col = 'gmarks' and id = c;
    v := case when coalesce(p_d->>'item', '') = '' then grade_num(x->'g'->t->(p_d->>'k')) else grade_num(x->'s'->t->(p_d->>'k')->(p_d->>'item')) end;
    if v is distinct from grade_num(p_d->'cur') then rev := rev || 'تغيّرت الدرجة بعد تقديم الاعتراض'::text; end if;
  end if;
  if k = 'dreq' then
    s := dreq_sec_stat(c, t);
    if exists (select 1 from jsonb_array_elements_text(p_d->'dates') d where not coalesce(s->'abs', '[]'::jsonb) ? d) then rev := rev || 'تغيّر غياب بعض التواريخ بعد تقديم الطلب'::text; end if;
    if (s->>'real')::boolean then rev := rev || 'سُحب المتدرب من الشعبة'::text; end if;
  end if;
  if p_d ? 'prev' then rev := rev || ('إعادة نظر بعد قرار سابق في ' || (p_d->>'prev')); end if;
  if exists (select 1 from doc o where o.col in ('sreq', 'dreq') and o.id <> p_d->>'id' and o.data->>'tid' = t and o.data->>'crn' = c and o.data->>'status' in ('new', 'review', 'docs', 'accepted')
      and case k when 'abs' then o.data->>'date' = p_d->>'date' or o.data->'dates' ? (p_d->>'date')
        when 'grade' then o.data->>'k' = p_d->>'k' and o.data->>'item' is not distinct from p_d->>'item'
        when 'leave' then exists (select 1 from jsonb_array_elements(o.data->'items') a, jsonb_array_elements(p_d->'items') b where a->>'d' = b->>'d' and a->>'dec' is distinct from 'no')
        else exists (select 1 from jsonb_array_elements_text(p_d->'dates') d where o.data->'dates' ? d or o.data->>'date' = d) end) then
    rev := rev || 'للمتدرب طلب آخر عن الواقعة نفسها'::text; end if;

  return jsonb_build_object('id', p_d->>'id', 'state', case when cardinality(miss) > 0 then 'miss' when cardinality(rev) > 0 then 'review' else 'ready' end,
    'why', to_jsonb(miss || rev), 'info', to_jsonb(nt), 'files', nf, 'lock', lk);
end $$;

create or replace function svc_queue() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r text := me_role();
begin
  if r is null or r = 'viewer' then raise exception 'للمدربين ورئيس القسم ومسؤول المنصة.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(svc_check(d.data) order by d.data->>'at') from doc d
    where d.col in ('sreq', 'dreq') and d.data->>'status' in ('new', 'review', 'docs') and dreq_owner(d.data->>'crn')), '[]'::jsonb);
end $$;

-- ---------- لا قرار فوق قرار ----------
create or replace function svc_seq_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (old.data ? 'decision' and new.data->'decision' is distinct from old.data->'decision')
     or (old.data ? 'apply' and new.data->'apply' is distinct from old.data->'apply')
     or (old.data->>'status' in ('cancelled', 'closed') and new.data->>'status' is distinct from old.data->>'status') then
    raise exception 'تغيّر هذا الطلب قبل لحظات، وصدر فيه قرار أو أُلغي. حدّث الصفحة وراجعه قبل المتابعة.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists a4_svc_seq on doc;
create trigger a4_svc_seq before update on doc for each row
  when (new.col in ('sreq', 'dreq') and coalesce(current_setting('haader.fix', true), '') <> '1') execute function svc_seq_guard();
-- إشعار التصحيح يصدر من دالته مرة واحدة
drop trigger if exists z_svc_notify on doc;
create trigger z_svc_notify after insert or update on doc for each row
  when (new.col in ('dreq', 'sreq') and coalesce(current_setting('haader.fix', true), '') <> '1') execute function svc_doc_notify();

-- ---------- تصحيح القرار ----------
-- p: {dec: accept|reject, why: سبب التصحيح (إلزامي)، text: ما يظهر للمتدرب، items: للإذن، apply:{…}: تنفيذ الأثر الجديد}
create or replace function svc_correct(p_id text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  d jsonb; col0 text := case when p_id like 'R%' then 'dreq' else 'sreq' end; nm text := dreq_name(auth.uid()); iso text := dreq_iso(); k text; dec text := p->>'dec'; was jsonb;
  why text := left(btrim(coalesce(p->>'why', '')), 500); tx text := left(btrim(coalesce(p->>'text', '')), 1000); its jsonb; n_ok int; n_all int; mk jsonb; i jsonb; setm jsonb := '{}'; keep int := 0; note text := ''; aud jsonb := '[]'; o numeric; r jsonb; lb text; old_n text; notes jsonb := '{}'; back jsonb := '[]';
begin
  select data into d from doc where col = col0 and id = p_id for update;
  if d is null then raise exception 'الطلب غير موجود.' using errcode = 'P0001'; end if;
  if not dreq_owner(d->>'crn') then raise exception 'تصحيح القرار لمدرب المقرر وحده.' using errcode = '42501'; end if;
  k := case when col0 = 'dreq' then 'dreq' else d->>'kind' end; was := d->'decision';
  if was is null or d->>'status' not in ('accepted', 'rejected', 'closed') then
    raise exception '%', case when d->>'status' = 'reinstated' then 'صدر قرار إعادة من الحرمان بهذا الطلب. ألغِ قرار الإعادة أولاً ثم صحح.' else 'لا قرار في هذا الطلب ليُصحَّح.' end using errcode = 'P0001'; end if;
  if dec is null or dec not in ('accept', 'reject') then raise exception 'قرار غير معروف.' using errcode = 'P0001'; end if;
  if char_length(why) < 3 then raise exception 'سبب التصحيح إلزامي، ويُحفظ في السجل.' using errcode = 'P0001'; end if;
  if dec = 'reject' and char_length(tx) < 3 then raise exception 'سبب الرفض إلزامي، ويظهر للمتدرب.' using errcode = 'P0001'; end if;
  if svc_sec(d->>'crn')->>'state' = 'مغلقة' then raise exception 'الشعبة مغلقة، فلا يُعدَّل فيها شيء.' using errcode = '42501'; end if;
  if k = 'leave' then
    n_all := jsonb_array_length(d->'items');
    its := (select jsonb_agg(x || jsonb_build_object('dec', case when dec = 'reject' then 'no' else p->'items'->>(x->>'d') end)) from jsonb_array_elements(d->'items') x);
    if exists (select 1 from jsonb_array_elements(its) x where coalesce(x->>'dec', '') not in ('ok', 'no')) then raise exception 'حدد القرار في كل لقاء: موافقة أو رفض.' using errcode = 'P0001'; end if;
    n_ok := (select count(*) from jsonb_array_elements(its) x where x->>'dec' = 'ok');
    if dec = 'accept' and n_ok = 0 then raise exception 'لم توافق على أي لقاء. اختر «رفض الطلب» مع ذكر السبب.' using errcode = 'P0001'; end if;
    if dec = 'accept' and n_ok < n_all and char_length(tx) < 3 then raise exception 'اكتب سبب رفض بعض اللقاءات، ويظهر للمتدرب.' using errcode = 'P0001'; end if;
  end if;
  if was->>'dec' = dec and (k <> 'leave' or its = d->'items') then raise exception 'القرار المختار هو القائم الآن.' using errcode = 'P0001'; end if;

  -- أثر القرار الأول: يُعاد ما غيّره إن بقي كما كتبه، وما عُدّل بعده لا يُمس
  if d ? 'apply' and k in ('leave', 'abs') then
    perform 1 from doc where col = 'marks' and id = d->>'crn' for update;
    mk := coalesce((select data->'m'->(d->>'tid') from doc where col = 'marks' and id = d->>'crn'), '{}'::jsonb);
    for i in select x from jsonb_array_elements(d->'apply'->'changes') x loop
      if coalesce(mk->>dreq_dk(i->>'d'), '') is distinct from i->>'new' then keep := keep + 1; continue; end if;
      setm := setm || jsonb_build_object(dreq_dk(i->>'d'), i->>'old'); back := back || to_jsonb(i->>'d');
      old_n := coalesce((select data->'n'->(d->>'tid')->>dreq_dk(i->>'d') from doc where col = 'notes' and id = d->>'crn'), '');
      notes := notes || jsonb_build_object(dreq_dk(i->>'d'), concat_ws(' ', nullif(old_n, ''), format('أُعيدت الحالة إلى «%s» بتصحيح القرار في %s.', coalesce(nullif(i->>'old', ''), 'فارغ'), p_id)));
      aud := aud || jsonb_build_array(jsonb_build_array(iso, d->>'crn', d->>'tid', d->>'name', i->>'d', i->>'new', i->>'old', 'تصحيح قرار ' || p_id, nm));
    end loop;
    if setm <> '{}'::jsonb then
      perform dreq_set_marks(d->>'crn', d->>'tid', setm, notes); perform dreq_meta_audit(aud);
      perform set_config('haader.sys', '1', true);
      update doc set data = jsonb_set(data, '{rows}', coalesce((select jsonb_agg(x order by n) from jsonb_array_elements(data->'rows') with ordinality z(x, n)
        where not (x->>'crn' = d->>'crn' and x->>'id' = d->>'tid' and back ? (x->>'date') and x->>'detail' = 'طلب إذن ' || p_id)), '[]'::jsonb)) where col = 'meta' and id = 'excuses' and jsonb_typeof(data->'rows') = 'array';
      perform set_config('haader.sys', '', true);
    end if;
    note := case when setm <> '{}'::jsonb then 'أُعيد الكشف إلى ما قبل القرار' else '' end || case when keep > 0 then format('%s لقاء عُدّل بعد القرار فلم يُمس', keep) else '' end;
  elsif d ? 'apply' and k = 'grade' then
    perform 1 from doc where col = 'gmarks' and id = d->>'crn' for update;
    mk := coalesce((select data from doc where col = 'gmarks' and id = d->>'crn'), '{}'::jsonb);
    o := case when d->>'item' = '' then grade_num(mk->'g'->(d->>'tid')->(d->>'k')) else grade_num(mk->'s'->(d->>'tid')->(d->>'k')->(d->>'item')) end;
    if o is distinct from grade_num(d->'apply'->'new') then note := 'عُدّلت الدرجة بعد القرار فلم تُمس';
    elsif grade_num(d->'apply'->'old') is null then note := 'لم تكن للمتدرب درجة قبل القرار، فبقيت الدرجة الحالية وتُراجع من صفحة الرصد';
    else
      if d->>'item' = '' then r := grades_import(d->>'crn', jsonb_build_array(jsonb_build_object('id', d->>'tid', 'k', d->>'k', 'v', d->'apply'->'old')), '{}'::jsonb, true, 'تصحيح قرار ' || p_id);
      else r := grades_import(d->>'crn', '[]'::jsonb, jsonb_build_object(d->>'tid', jsonb_build_object(d->>'k', coalesce(mk->'s'->(d->>'tid')->(d->>'k'), '{}'::jsonb) || jsonb_build_object(d->>'item', d->'apply'->'old'))), true, 'تصحيح قرار ' || p_id); end if;
      mk := (select data from doc where col = 'gmarks' and id = d->>'crn');
      if (case when d->>'item' = '' then grade_num(mk->'g'->(d->>'tid')->(d->>'k')) else grade_num(mk->'s'->(d->>'tid')->(d->>'k')->(d->>'item')) end) is distinct from grade_num(d->'apply'->'old') then
        raise exception 'لم تُعَد الدرجة السابقة: %', coalesce(r->'bad'->0->>'msg', 'سبب غير معروف') using errcode = 'P0001'; end if;
      note := format('أُعيدت الدرجة من %s إلى %s', trim_scale(o), trim_scale(grade_num(d->'apply'->'old')));
    end if;
  end if;

  d := d || jsonb_build_object('corrections', coalesce(d->'corrections', '[]'::jsonb) || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('at', iso, 'by', my_legacy(), 'byName', nm, 'why', why, 'note', nullif(note, ''), 'from', was, 'apply', d->'apply', 'items', d->'items'))));
  if its is not null then d := d || jsonb_build_object('items', its); end if;
  d := (d - 'apply' - 'final' - 'closedAt') || jsonb_build_object('status', case dec when 'accept' then 'accepted' else 'rejected' end,
    'decision', jsonb_build_object('dec', dec, 'text', tx, 'at', iso, 'by', my_legacy(), 'byName', nm, 'part', coalesce(dec = 'accept' and n_ok < n_all, false), 'fixed', true));
  d := dreq_log(d, 'تصحيح القرار', nm, concat_ws(' — ', format('من «%s» إلى «%s»', case was->>'dec' when 'accept' then 'موافقة' else 'رفض' end, case dec when 'accept' then 'موافقة' else 'رفض' end), 'السبب: ' || left(why, 200), nullif(note, '')));
  perform set_config('haader.fix', '1', true);
  perform svc_put(p_id, d);
  if dec = 'accept' and k <> 'dreq' and jsonb_typeof(p->'apply') = 'object' then d := svc_apply(p_id, p->'apply'); end if;
  perform set_config('haader.fix', '', true);
  perform svc_audit('correct', d->>'crn', d->>'tid', was->>'dec', dec, p_id || ' — ' || why || case when note <> '' then ' — ' || note else '' end);
  lb := case k when 'dreq' then 'طلب رفع الحرمان' when 'leave' then 'طلب الإذن' when 'abs' then 'الاعتراض على الغياب' else 'الاعتراض على الدرجة' end;
  perform svc_notify('t', d->>'tid', d->>'status', p_id, d->>'crn', format('صُحّح القرار في %s في «%s»، وهو الآن: %s. التفاصيل في الطلب.', lb, d->>'course', case dec when 'accept' then 'موافقة' else 'رفض' end), p_id || ':fix:' || jsonb_array_length(d->'corrections'));
  return d;
end $$;

revoke all on function svc_check(jsonb), svc_queue(), svc_seq_guard(), svc_correct(text, jsonb) from public, anon, authenticated;
grant execute on function svc_queue(), svc_correct(text, jsonb) to authenticated;
notify pgrst, 'reload schema';
