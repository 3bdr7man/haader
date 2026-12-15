-- منصة حاضر — سجل مزامنة اختبار خارجي (منصة تقني) إلى مكوّن في كشف الشعبة
-- وثيقة gsrc/<الشعبة>: { crn, src, exam, cm, k, max, f, at, byName, g:{id:{o الأصل, v المحوّل, at}}, rev:{id:{o, why}}, miss:[ids], imp:[معرّفات الاستيراد] }
-- المطابقة بالرقم التدريبي، والاسم للتحقق فقط. الحالة المختلفة تُوقف وحدها ولا تُخمَّن، والمفقود لا يصير صفراً،
-- والدرجة المحفوظة لا تُستبدل، والاختبار نفسه لا يُستورد مرتين. الكتابة عبر الدالة وحدها.

create or replace function term_scope_of(p_col text, p_id text) returns text
language sql immutable as $$
  select case
    when p_col = 'meta' then case
      when p_id in ('calendar', 'excuses', 'reinstated', 'lectures', 'timeline', 'audit', 'rayat') then 'term'
      when p_id in ('org', 'settings', 'qrkey', 'versions', 'mail', 'claudelog') then 'global'
    end
    when p_col like 'glog/%' or p_col like 'glogs/%' then 'term'
    when p_col in ('sections', 'marks', 'notes', 'qrs', 'gsec', 'gmarks', 'gsnap', 'gops', 'gvis', 'gsrc',
                   'dlist', 'dreq', 'exc', 'warnlog', 'glog', 'glogs') then 'term'
    when p_col in ('accounts', 'tacc', 'logins', 'bosla', 'bviol', 'bcase', 'bforms', 'gcfg') then 'global'
  end
$$;

create or replace function gsrc_norm(p text) returns text
language sql immutable set search_path = public as $$
  select btrim(regexp_replace(translate(coalesce(p, ''), 'أإآٱىةـ' || U&'\064B\064C\064D\064E\064F\0650\0651\0652', 'اااايه'), '\s+', ' ', 'g'))
$$;

-- p_src: {src, exam, cm, k, max, f}  • p_rows: [{id, name, o الأصل أو null, why سبب إيقافها إن وُجد}]  • p_dry: معاينة دون حفظ
create or replace function gsrc_import(p_crn text, p_src jsonb, p_rows jsonb, p_dry boolean default true) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  sec jsonb; mk jsonb; cur jsonb; r jsonb; row jsonb; tid text; o numeric; v numeric; old numeric; why text; nm text; gate text;
  mx numeric := grade_num(p_src->'max'); f numeric := grade_num(p_src->'f'); k text := p_src->>'k'; cm text := p_src->>'cm'; cmax numeric;
  seen jsonb := '{}'::jsonb; g jsonb; rev jsonb := '{}'::jsonb; miss jsonb := '[]'::jsonb; add jsonb := '[]'::jsonb; out jsonb := '[]'::jsonb; imp jsonb := null;
  n_add int := 0; n_same int := 0; iso text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
begin
  if not grade_may(p_crn) then raise exception 'الشعبة % غير مسندة إليك، فلا تُزامن درجاتها.', p_crn using errcode = '42501'; end if;
  select data into sec from doc where col = 'gsec' and id = p_crn for update;
  gate := grade_gate(sec); if gate is not null then raise exception '%', gate using errcode = 'P0001'; end if;
  if coalesce(cm, '') = '' or coalesce(p_src->>'exam', '') = '' or not coalesce(mx > 0 and f > 0, false) then raise exception 'بيانات الاختبار المصدر ناقصة: الاسم والمعرّف والدرجة العظمى ومعامل التحويل.' using errcode = 'P0001'; end if;
  cmax := grade_comp_max(sec, k);
  if cmax is null then raise exception 'المكوّن % غير معتمد في توزيع الشعبة %.', k, p_crn using errcode = 'P0001'; end if;
  if jsonb_typeof(sec->'items'->k) = 'array' then raise exception 'درجة % تُحسب من بنودها، فلا تُزامن من اختبار.', k using errcode = 'P0001'; end if;
  if round(mx * f, 2) <> cmax then raise exception 'معامل التحويل لا يوافق الحد المعتمد: % × % لا يساوي %.', mx, f, cmax using errcode = 'P0001'; end if;
  select data into cur from doc where col = 'gsrc' and id = p_crn for update;
  if cur is not null and cur->>'cm' is distinct from cm then raise exception 'الشعبة % مرتبطة بالاختبار «%»، فلا تُستورد إليها درجات اختبار آخر.', p_crn, cur->>'exam' using errcode = 'P0001'; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) x group by x->>'id' having count(*) > 1) then raise exception 'رقم تدريبي مكرر في بيانات المصدر، فلم يُحفظ شيء.' using errcode = 'P0001'; end if;
  select data into mk from doc where col = 'gmarks' and id = p_crn for update;
  g := coalesce(cur->'g', '{}'::jsonb);

  for r in select x from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) x loop
    tid := r->>'id'; o := grade_num(r->'o'); v := null; why := nullif(btrim(coalesce(r->>'why', '')), ''); old := grade_num(mk->'g'->tid->k);
    seen := seen || jsonb_build_object(tid, true);
    row := (select x from jsonb_array_elements(sec->'rows') x where x->>'id' = tid limit 1);
    if row is null then why := 'غير موجود في كشف الشعبة في حاضر';
    elsif strpos(gsrc_norm(r->>'name'), gsrc_norm(row->>'name')) <> 1 then why := 'الاسم مختلف بين المنصتين';
    elsif why is not null then null;
    elsif o is null then miss := miss || to_jsonb(tid); out := out || jsonb_build_object('id', tid, 'st', 'miss'); continue;
    elsif o = 'NaN'::numeric or o < 0 or o > mx then why := format('الدرجة خارج النطاق من 0 إلى %s', mx);
    elsif not coalesce((row->>'el')::boolean, false) then why := format('غير قابل للرصد في حاضر: %s', coalesce(row->>'st', ''));
    else
      v := trim_scale(round(o * f, 2));
      if old is not null and old <> v then why := format('في حاضر درجة محفوظة مختلفة: %s', old); end if;
    end if;
    if why is not null then
      rev := rev || jsonb_build_object(tid, jsonb_build_object('o', o, 'why', why)); g := g - tid;
      out := out || jsonb_build_object('id', tid, 'st', 'rev', 'o', o, 'v', v, 'old', old, 'why', why); continue;
    end if;
    if old is null then n_add := n_add + 1; add := add || jsonb_build_object('id', tid, 'k', k, 'v', v); else n_same := n_same + 1; end if;
    g := g || jsonb_build_object(tid, jsonb_build_object('o', o, 'v', v, 'at', coalesce(g->tid->>'at', iso)));
    out := out || jsonb_build_object('id', tid, 'st', case when old is null then 'add' else 'same' end, 'o', o, 'v', v, 'old', old);
  end loop;
  -- في حاضر وليس في المصدر
  for row in select x from jsonb_array_elements(sec->'rows') x where coalesce((x->>'el')::boolean, false) and not seen ? (x->>'id') loop
    miss := miss || (row->'id'); out := out || jsonb_build_object('id', row->>'id', 'st', 'absent');
  end loop;

  if not p_dry then
    if n_add > 0 then
      imp := grades_import(p_crn, add, '{}'::jsonb, false, format('%s: %s (÷%s×%s)', p_src->>'src', p_src->>'exam', mx, cmax),
        jsonb_build_object('src', p_src, 'orig', (select jsonb_object_agg(a->>'id', g->(a->>'id')->'o') from jsonb_array_elements(add) a)));
      if coalesce((imp->>'add')::int, 0) <> n_add or imp->'bad' <> '[]'::jsonb then raise exception 'لم تُقبل كل الدرجات، فأُلغيت العملية كاملة: %', imp->'bad' using errcode = 'P0001'; end if;
    end if;
    select name into nm from app_user where id = auth.uid();
    perform set_config('haader.sys', '1', true);
    insert into doc (col, id, data) values ('gsrc', p_crn, jsonb_build_object('crn', p_crn, 'src', p_src->>'src', 'exam', p_src->>'exam', 'cm', cm, 'k', k, 'max', mx, 'f', f,
      'at', iso, 'byName', nm, 'g', g, 'rev', rev, 'miss', miss, 'imp', coalesce(cur->'imp', '[]'::jsonb) || case when imp is null then '[]'::jsonb else jsonb_build_array(imp->>'id') end))
    on conflict (col, id) do update set data = excluded.data;
    perform set_config('haader.sys', '', true);
  end if;
  return jsonb_build_object('crn', p_crn, 'dry', p_dry, 'n', jsonb_array_length(sec->'rows'), 'add', n_add, 'same', n_same, 'rev', (select count(*) from jsonb_object_keys(rev)), 'miss', jsonb_array_length(miss), 'rows', out, 'import', imp->>'id');
end $$;

revoke all on function gsrc_norm(text) from public, anon, authenticated;
revoke all on function gsrc_import(text, jsonb, jsonb, boolean) from public, anon, authenticated;
grant execute on function gsrc_import(text, jsonb, jsonb, boolean) to authenticated;
