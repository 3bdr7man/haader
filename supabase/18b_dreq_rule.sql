-- منصة حاضر — 18ب: قائمة المحرومين دون معالجة تحسب الحرمان بالغياب وحده.
-- من بلغ حد الحرمان بالغياب يدخل القائمة بعد 14 يوم تدريب من المحاضرة التي بلغه فيها.
-- ومن في كشفه «سحب» دون أن يبلغ حد الغياب يُعامل منسحباً (كما يعرضه الكشف) ولا يدخل القائمة.
-- (قرار الإعادة يبقى متاحاً لمن بلغ الحد أو عليه «سحب»، كما في إعادة المتدرب من الكشف.)

create or replace function dreq_mine() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t text := my_trainee(); secs jsonb := '[]'::jsonb; q record; s jsonb; cfg jsonb := dreq_cfg(); days int;
begin
  if t is null then raise exception 'ليس حساب متدرب نشطاً' using errcode = '42501'; end if;
  for q in select d.id from doc d where d.col = 'sections' and d.data->'rows' @> jsonb_build_array(jsonb_build_object('id', t)) order by coalesce((d.data->>'order')::int, 0), d.id loop
    s := dreq_sec_stat(q.id, t);
    if s is null or (s->>'real')::boolean then continue; end if;
    days := case when (s->>'absent')::int >= (s->>'dep')::int and not (s->>'reinst')::boolean and s->>'depDate' is not null then dreq_training_days_after(s->>'depDate') end;
    secs := secs || jsonb_build_array((s - 'trainer') || jsonb_build_object('days', days,
      'unresolved', coalesce(days >= (cfg->>'unresolvedDays')::int, false)));
  end loop;
  return jsonb_build_object('id', t, 'cfg', cfg, 'sections', secs,
    'requests', coalesce((select jsonb_agg(dreq_public(d.data) order by d.data->>'at' desc) from doc d where d.col = 'dreq' and d.data->>'tid' = t), '[]'::jsonb),
    'drafts', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'type', f.type, 'size', f.size) order by f.at) from dreq_file f where f.tid = t and f.req is null), '[]'::jsonb));
end $$;

create or replace function dreq_unresolved() returns jsonb
language plpgsql security definer set search_path = public as $$
declare r text := me_role(); me text := my_legacy(); cfg jsonb := dreq_cfg(); lim int := (cfg->>'unresolvedDays')::int;
  q record; x jsonb; s jsonb; res jsonb := '[]'::jsonb; dl jsonb; e jsonb; iso text := dreq_iso(); days int; st text; ch boolean; tid text; now_in jsonb;
begin
  if r is null then raise exception 'للمدربين ورئيس القسم ومسؤول المنصة.' using errcode = '42501'; end if;
  for q in select d.id, d.data from doc d where d.col = 'sections'
      and (r in ('admin', 'head', 'viewer') or d.data->>'trainer' = me) order by coalesce((d.data->>'order')::int, 0), d.id loop
    now_in := '{}'::jsonb;
    for x in select jsonb_array_elements(coalesce(q.data->'rows', '[]'::jsonb)) loop
      s := dreq_sec_stat(q.id, x->>'id');
      if s is null or (s->>'real')::boolean or (s->>'absent')::int < (s->>'dep')::int or (s->>'reinst')::boolean or s->>'depDate' is null then continue; end if;
      days := dreq_training_days_after(s->>'depDate');
      if days < lim then continue; end if;
      select coalesce((select rq.data->>'status' from doc rq where rq.col = 'dreq' and rq.data->>'crn' = q.id and rq.data->>'tid' = x->>'id'
          order by rq.data->>'at' desc limit 1), 'none') into st;
      now_in := now_in || jsonb_build_object(x->>'id', true);
      res := res || jsonb_build_array(jsonb_build_object('crn', q.id, 'course', s->>'course', 'kind', s->>'kind', 'tid', x->>'id', 'name', s->>'name',
        'trainer', s->>'trainer', 'trainerName', s->>'trainerName', 'depDate', s->>'depDate', 'days', days, 'absent', s->'absent', 'dep', s->'dep', 'req', st));
    end loop;
    -- سجل الدخول والخروج في dlist/<الشعبة>
    dl := coalesce((select data from doc where col = 'dlist' and id = q.id), jsonb_build_object('crn', q.id, 'e', '{}'::jsonb, 'hist', '[]'::jsonb));
    ch := false;
    for tid in select jsonb_object_keys(now_in) loop
      e := dl->'e'->tid;
      if e is null or e->>'out' is not null then
        dl := jsonb_set(dl, array['e', tid], jsonb_build_object('in', iso, 'name', (select o->>'name' from jsonb_array_elements(res) o where o->>'crn' = q.id and o->>'tid' = tid limit 1),
          'depDate', (select o->>'depDate' from jsonb_array_elements(res) o where o->>'crn' = q.id and o->>'tid' = tid limit 1)));
        if e is not null then dl := jsonb_set(dl, '{hist}', coalesce(dl->'hist', '[]'::jsonb) || jsonb_build_array(e)); end if;
        ch := true;
      end if;
    end loop;
    for tid in select k from jsonb_object_keys(coalesce(dl->'e', '{}'::jsonb)) k loop
      e := dl->'e'->tid;
      if e->>'out' is null and not now_in ? tid then
        s := dreq_sec_stat(q.id, tid);
        dl := jsonb_set(dl, array['e', tid], e || jsonb_build_object('out', iso, 'why',
          case when s is null then 'خرج من الشعبة' when (s->>'reinst')::boolean then 'أُعيد من الحرمان'
               when (s->>'real')::boolean then 'انسحب من الشعبة' else 'لم يعد محروماً' end));
        ch := true;
      end if;
    end loop;
    if ch and r <> 'viewer' then perform dreq_put('dlist', q.id, dl); end if;
  end loop;
  return jsonb_build_object('at', iso, 'limit', lim, 'list', res);
end $$;

