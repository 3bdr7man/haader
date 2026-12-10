-- منصة حاضر — 19b: استثناء قبل الاختبار النهائي لمتدربين محددين بأرقامهم التدريبية وبحد نسبة يحدده المدرب
-- (نفس منطق exc_run وسجل التشغيل exc/<id> والتراجع exc_undo، دون تعديل exc_run)
create or replace function exc_pick(p_me text, p_by text, p_dry boolean, p_max numeric, p_tids text[]) returns jsonb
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
      if not (x->>'id' = any(p_tids)) then continue; end if;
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
          'dates', '', 'note', nt || ' (حد ' || round(p_max * 100) || '%) — نسبة الغياب ' || round(rate * 100, 1) || '%', 'kind', 'exc', 'run', rid));
      end if;
    end loop;
  end loop;
  if not p_dry and jsonb_array_length(items) > 0 then
    perform dreq_meta_audit(aud);
    perform set_config('haader.sys', '1', true);
    insert into doc (col, id, data) values ('meta', 'reinstated', jsonb_build_object('rows', rein))
      on conflict (col, id) do update set data = jsonb_build_object('rows', coalesce(doc.data->'rows', '[]'::jsonb) || (excluded.data->'rows'));
    perform set_config('haader.sys', '', true);
    perform dreq_put('exc', rid, jsonb_build_object('id', rid, 'at', iso, 'hijri', hij, 'by', p_me, 'byName', p_by, 'max', p_max, 'pick', to_jsonb(p_tids),
      'items', items, 'skipped', skipped, 'cells', ncell, 'status', 'applied'));
    insert into audit (by_name, act, det) values (p_by, 'exc-apply', rid || ' — ' || jsonb_array_length(items) || ' متدرب، ' || ncell || ' خانة');
  end if;
  return jsonb_build_object('id', case when p_dry then null else rid end, 'dry', p_dry, 'max', p_max, 'items', items, 'skipped', skipped, 'cells', ncell);
end $$;

revoke all on function exc_pick(text, text, boolean, numeric, text[]) from public, anon, authenticated;
