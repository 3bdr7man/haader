-- =====================================================================
-- منصة حاضر — 19: «استثناء قبل الاختبار النهائي» (الرمز «ث»)
--
-- المعيار: متدرب بلغ حد الحرمان بالغياب، ونسبة غيابه 35% فأقل من محاضرات الفصل التدريبية
--   (الغياب ÷ أيام التدريب في كشف الشعبة دون الإجازات والملغاة — كما تحسبها المنصة).
--   يُستثنى: المسحوب فعلاً («تم سحبه» في الاسم)، ومن عليه «سحب» دون بلوغ حد الغياب (منسحب)،
--   ومن هو في قائمة المعادين أصلاً.
-- الأثر: كل «غ» تصبح «ث» (تُحتسب حضوراً وتُرسَل لرايات «حاضر» عبر الجسر)، وكل «سحب» تصبح
--   «أعيد من الحرمان»، ويُضاف المتدرب إلى المعادين بنوع exc (يظهر بالأخضر الغامق).
-- حفظ الأصل: ملاحظة على كل خانة بالرمز الأصلي، وسجل التشغيل exc/<رقم التشغيل> بكل تغيير،
--   وسجل التدقيق. التراجع (exc_undo) يعيد ما غيّره التشغيل فقط ما لم يُعدَّل بعده.
-- =====================================================================

-- الرمز في قائمة رموز المنصة
do $$
declare st jsonb;
begin
  select data into st from doc where col = 'meta' and id = 'settings';
  if st is not null and not exists (select 1 from jsonb_array_elements(coalesce(st->'codes', '[]'::jsonb)) x where x->>0 = 'ث') then
    perform set_config('haader.sys', '1', true);
    update doc set data = jsonb_set(data, '{codes}', coalesce(data->'codes', '[]'::jsonb)
      || jsonb_build_array(jsonb_build_array('ث', 'استثناء قبل الاختبار النهائي', 'حضور (يُرسل لرايات حاضراً، والأصل محفوظ في الملاحظة)')))
      where col = 'meta' and id = 'settings';
    perform set_config('haader.sys', '', true);
  end if;
end $$;

-- سجلات التشغيل لا تُكتب ولا تُحذف إلا من هذه الدوال (توسيع زناد المنع ليشمل exc)
drop trigger if exists a3_dreq_guard_new on doc;
drop trigger if exists a3_dreq_guard_old on doc;
create trigger a3_dreq_guard_new before insert or update on doc
  for each row when (new.col in ('dreq', 'dlist', 'exc')) execute function dreq_guard();
create trigger a3_dreq_guard_old before update or delete on doc
  for each row when (old.col in ('dreq', 'dlist', 'exc')) execute function dreq_guard();
drop policy if exists doc_del on doc;
create policy doc_del on doc for delete to authenticated using (
  me_role() = 'admin' and col not in ('bviol', 'bcase', 'warnlog', 'logins', 'glog', 'glogs', 'dreq', 'dlist', 'exc') and col not like 'glog%');

-- مقام النسبة: أيام التدريب في كشف الشعبة ناقص الملغاة لهذا المتدرب
create or replace function exc_denom(p_crn text, p_tid text) returns int
language sql stable security definer set search_path = public as $$
  with cal as (select r->>1 h, r->>5 tr from doc d, jsonb_array_elements(d.data->'rows') r where d.col = 'meta' and d.id = 'calendar'),
       s as (select data from doc where col = 'sections' and id = p_crn),
       m as (select coalesce((select data->'m'->p_tid from doc where col = 'marks' and id = p_crn), '{}'::jsonb) mm)
  select count(*)::int from s, m, jsonb_array_elements_text(s.data->'dates') dd join cal on cal.h = dd
  where cal.tr = 'نعم' and coalesce(m.mm->>dreq_dk(dd), '') <> 'ملغ'
$$;

-- النواة: تُستدعى من exc_apply (بصلاحية مدرب الشعبة) أو من صاحب قاعدة البيانات للتشغيل الآلي
create or replace function exc_run(p_me text, p_by text, p_dry boolean, p_max numeric default 0.35) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  q record; x jsonb; s jsonb; den int; rate numeric; m jsonb; dt text; c text; setm jsonb; notes jsonb; ch jsonb; old_n text;
  items jsonb := '[]'::jsonb; skipped jsonb := '[]'::jsonb; aud jsonb := '[]'::jsonb; iso text := dreq_iso(); hij text := coalesce(dreq_hijri_today(), '');
  rid text := 'X' || to_char(clock_timestamp() at time zone 'Asia/Riyadh', 'YYMMDD-HH24MI') || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 4));
  nt text := 'استثناء قبل الاختبار النهائي'; rein jsonb := '[]'::jsonb; ncell int := 0;
begin
  for q in select d.id, d.data from doc d where d.col = 'sections' and d.data->>'trainer' = p_me order by d.id loop
    m := coalesce((select data->'m' from doc where col = 'marks' and id = q.id), '{}'::jsonb);
    for x in select jsonb_array_elements(coalesce(q.data->'rows', '[]'::jsonb)) loop
      s := dreq_sec_stat(q.id, x->>'id');
      if s is null or (s->>'real')::boolean or (s->>'reinst')::boolean then continue; end if;
      if (s->>'absent')::int < (s->>'dep')::int then
        if (s->>'wd')::boolean then skipped := skipped || jsonb_build_array(jsonb_build_object('crn', q.id, 'tid', x->>'id', 'name', s->>'name', 'why', 'منسحب: عليه «سحب» دون بلوغ حد الغياب')); end if;
        continue;
      end if;
      den := exc_denom(q.id, x->>'id');
      rate := case when den > 0 then (s->>'absent')::numeric / den else 1 end;
      if rate > p_max then
        skipped := skipped || jsonb_build_array(jsonb_build_object('crn', q.id, 'tid', x->>'id', 'name', s->>'name', 'rate', round(rate, 4), 'why', 'نسبة الغياب أعلى من الحد'));
        continue;
      end if;
      setm := '{}'::jsonb; notes := '{}'::jsonb; ch := '[]'::jsonb;
      for dt in select jsonb_array_elements_text(coalesce(q.data->'dates', '[]'::jsonb)) loop
        c := coalesce(m->(x->>'id')->>dreq_dk(dt), '');
        if c = 'غ' or c = 'سحب' then
          setm := setm || jsonb_build_object(dreq_dk(dt), case when c = 'غ' then 'ث' else 'أعيد من الحرمان' end);
          ch := ch || jsonb_build_array(jsonb_build_object('d', dt, 'prev', c, 'code', case when c = 'غ' then 'ث' else 'أعيد من الحرمان' end));
          if c = 'غ' then
            old_n := coalesce((select data->'n'->(x->>'id')->>dreq_dk(dt) from doc where col = 'notes' and id = q.id), '');
            notes := notes || jsonb_build_object(dreq_dk(dt), case when old_n = '' then '' else old_n || ' ' end
              || nt || ' — كانت «غ» وصارت «ث» بتاريخ ' || hij || 'هـ (تشغيل ' || rid || ')');
          end if;
          aud := aud || jsonb_build_array(jsonb_build_array(iso, q.id, x->>'id', s->>'name', dt, c,
            case when c = 'غ' then 'ث' else 'أعيد من الحرمان' end, nt || ' ' || rid, p_by));
        end if;
      end loop;
      ncell := ncell + jsonb_array_length(ch);
      items := items || jsonb_build_array(jsonb_build_object('crn', q.id, 'course', s->>'course', 'kind', s->>'kind', 'tid', x->>'id', 'name', s->>'name',
        'absent', (s->>'absent')::int, 'dep', (s->>'dep')::int, 'denom', den, 'rate', round(rate, 4), 'changes', ch));
      if not p_dry then
        perform dreq_set_marks(q.id, x->>'id', setm, notes);
        rein := rein || jsonb_build_array(jsonb_build_object('crn', q.id, 'id', x->>'id', 'name', s->>'name', 'date', hij,
          'dates', '', 'note', nt || ' — نسبة الغياب ' || round(rate * 100, 1) || '%', 'kind', 'exc', 'run', rid));
      end if;
    end loop;
  end loop;
  if not p_dry and jsonb_array_length(items) > 0 then
    perform dreq_meta_audit(aud);
    perform set_config('haader.sys', '1', true);
    insert into doc (col, id, data) values ('meta', 'reinstated', jsonb_build_object('rows', rein))
      on conflict (col, id) do update set data = jsonb_build_object('rows', coalesce(doc.data->'rows', '[]'::jsonb) || (excluded.data->'rows'));
    perform set_config('haader.sys', '', true);
    perform dreq_put('exc', rid, jsonb_build_object('id', rid, 'at', iso, 'hijri', hij, 'by', p_me, 'byName', p_by, 'max', p_max,
      'items', items, 'skipped', skipped, 'cells', ncell, 'status', 'applied'));
    insert into audit (by_name, act, det) values (p_by, 'exc-apply', rid || ' — ' || jsonb_array_length(items) || ' متدرب، ' || ncell || ' خانة');
  end if;
  return jsonb_build_object('id', case when p_dry then null else rid end, 'dry', p_dry, 'max', p_max, 'items', items, 'skipped', skipped, 'cells', ncell);
end $$;

-- من الواجهة: مدرب الشعب (شعبه وحدها). المعاينة بلا كتابة.
create or replace function exc_apply(p_dry boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me text := my_legacy(); r text := me_role();
begin
  if r is null or r = 'viewer' or me is null then raise exception 'تطبيق الاستثناء لمدرب الشعبة.' using errcode = '42501'; end if;
  return exc_run(me, dreq_name(auth.uid()), coalesce(p_dry, true));
end $$;

-- التراجع عن تشغيل: يعيد ما غيّره فقط (ما لم يُعدَّل بعده)، ويُخرج المتدربين من المعادين، ويبقى التشغيل في السجل «متراجع عنه»
create or replace function exc_undo_run(p_run text, p_me text, p_by text, p_why text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d jsonb := (select data from doc where col = 'exc' and id = p_run); it jsonb; x jsonb; m jsonb; setm jsonb; cur text; n int := 0; aud jsonb := '[]'::jsonb; iso text := dreq_iso();
begin
  if d is null then raise exception 'التشغيل غير موجود.' using errcode = 'P0001'; end if;
  if d->>'status' <> 'applied' then raise exception 'تُرُوجع عن هذا التشغيل من قبل.' using errcode = 'P0001'; end if;
  if d->>'by' <> p_me then raise exception 'التراجع لمن طبّق التشغيل.' using errcode = '42501'; end if;
  if char_length(trim(coalesce(p_why, ''))) < 3 then raise exception 'سبب التراجع إلزامي.' using errcode = 'P0001'; end if;
  for it in select jsonb_array_elements(d->'items') loop
    m := coalesce((select data->'m'->(it->>'tid') from doc where col = 'marks' and id = it->>'crn'), '{}'::jsonb);
    setm := '{}'::jsonb;
    for x in select jsonb_array_elements(coalesce(it->'changes', '[]'::jsonb)) loop
      cur := coalesce(m->>dreq_dk(x->>'d'), '');
      if cur = x->>'code' then
        setm := setm || jsonb_build_object(dreq_dk(x->>'d'), x->>'prev'); n := n + 1;
        aud := aud || jsonb_build_array(jsonb_build_array(iso, it->>'crn', it->>'tid', it->>'name', x->>'d', cur, x->>'prev', 'تراجع عن ' || p_run, p_by));
      end if;
    end loop;
    perform dreq_set_marks(it->>'crn', it->>'tid', setm, '{}'::jsonb);
  end loop;
  perform dreq_meta_audit(aud);
  perform set_config('haader.sys', '1', true);
  update doc set data = jsonb_build_object('rows', (select coalesce(jsonb_agg(r), '[]'::jsonb) from jsonb_array_elements(coalesce(data->'rows', '[]'::jsonb)) r
      where coalesce(r->>'run', '') <> p_run)) where col = 'meta' and id = 'reinstated';
  perform set_config('haader.sys', '', true);
  perform dreq_put('exc', p_run, d || jsonb_build_object('status', 'undone', 'undo', jsonb_build_object('at', iso, 'byName', p_by, 'why', left(p_why, 500), 'cells', n)));
  insert into audit (by_name, act, det) values (p_by, 'exc-undo', p_run || ' — ' || n || ' خانة — ' || left(p_why, 200));
  return jsonb_build_object('ok', true, 'cells', n);
end $$;

create or replace function exc_undo(p_run text, p_why text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me text := my_legacy(); r text := me_role();
begin
  if r is null or r = 'viewer' or me is null then raise exception 'التراجع لمن طبّق التشغيل.' using errcode = '42501'; end if;
  return exc_undo_run(p_run, me, dreq_name(auth.uid()), p_why);
end $$;

revoke all on function exc_denom(text, text), exc_run(text, text, boolean, numeric), exc_undo_run(text, text, text, text) from public, anon, authenticated;
revoke all on function exc_apply(boolean), exc_undo(text, text) from public, anon;
grant execute on function exc_apply(boolean), exc_undo(text, text) to authenticated;
