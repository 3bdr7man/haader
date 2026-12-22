-- 31_gedit.sql — تعديل درجات المتدربين
-- • grade_edit: سجل تدقيق دائم لكل تعديل (السابقة والجديدة والمنفذ والوقت والسبب). لا يُعدَّل ولا يُحذف، ولا يُقرأ إلا عبر grade_edit_log.
-- • grade_edit_set(p): تعديل درجة واحدة لمدرب الشعبة وحده. التحقق والحفظ والسجل في معاملة واحدة: إما كلها أو لا شيء.
-- • grade_edit_log(p): لمسؤول المنصة (إشراف على كل الشعب)، ولمدرب الشعبة (شعبه).
-- لا يغيّر هذا الملف أي دالة أو جدول أو قاعدة وصول قائمة. الدرجات تبقى في gmarks كما هي.

create table if not exists grade_edit (
  id           text primary key,
  key          text not null unique,              -- مفتاح المحاولة من المتصفح: يمنع تكرار العملية
  at           timestamptz not null default now(),
  term         text not null default term_active_id(),
  crn          text not null,
  course       text not null default '',
  trainee_id   text not null,
  trainee_name text not null,
  comp         text not null,
  item         text not null default '',
  label        text not null default '',
  max_val      numeric not null,
  old_val      numeric,                           -- null: لم تكن مرصودة
  new_val      numeric not null,
  comp_old     numeric,
  comp_new     numeric,
  by_uid       uuid not null,
  by_legacy    text not null,
  by_name      text not null,
  reason       text not null default ''
);
create index if not exists grade_edit_crn_idx on grade_edit (term, crn, at desc);
alter table grade_edit enable row level security;
revoke all on grade_edit from public, anon, authenticated, service_role;

create or replace function grade_edit_frozen() returns trigger
language plpgsql set search_path = public as $$
begin raise exception 'سجل تعديل الدرجات دائم، فلا يُعدَّل ولا يُحذف.' using errcode = '42501'; end $$;
drop trigger if exists a_grade_edit_row on grade_edit;
create trigger a_grade_edit_row before update or delete on grade_edit for each row execute function grade_edit_frozen();
drop trigger if exists a_grade_edit_all on grade_edit;
create trigger a_grade_edit_all before truncate on grade_edit for each statement execute function grade_edit_frozen();

-- p: {key, term, crn, tid, name, k, item, old, new, reason, ok}
-- old: الدرجة التي رآها المدرب وقت التعديل، فلا يُستبدل ما غيّره جهاز آخر بعدها
create or replace function grade_edit_set(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ky text := btrim(coalesce(p->>'key', '')); vcrn text := btrim(coalesce(p->>'crn', '')); vtid text := btrim(coalesce(p->>'tid', '')); vk text := coalesce(p->>'k', ''); vit text := coalesce(p->>'item', '');
  me text := my_legacy(); nm text; own text; sec jsonb; mk jsonb; r jsonb; its jsonb; i jsonb; e grade_edit; gate text; err text; lbl text;
  o numeric; v numeric := grade_num(p->'new'); mx numeric; co numeric; cn numeric; n_all int := 0; n_has int := 0; sm numeric := 0; x numeric; miss boolean := false;
  iso text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'); patch jsonb; eid text;
begin
  if me_role() is null or me is null then raise exception 'سجّل الدخول أولاً.' using errcode = '42501'; end if;
  own := grade_owner(vcrn);
  if own is null or own <> me or not grade_may(vcrn) then
    raise exception 'تعديل الدرجات لمدرب الشعبة وحده، والشعبة % غير مسندة إليك.', vcrn using errcode = '42501'; end if;
  if ky !~ '^[A-Za-z0-9-]{12,60}$' then raise exception 'معرّف العملية غير صالح. أغلق النافذة وافتحها من جديد.' using errcode = 'P0001'; end if;
  if coalesce(p->>'ok', '') <> 'true' then raise exception 'أكّد مطابقة الرقم التدريبي قبل اعتماد التعديل.' using errcode = 'P0001'; end if;
  if p->>'term' is distinct from term_active_id() then raise exception 'التعديل متاح في الفصل التدريبي النشط وحده. حدّث الصفحة.' using errcode = '42501'; end if;

  -- القفل أولاً، فتنتظر الضغطة المكررة نتيجة الأولى ثم تعود بها
  select data into sec from doc where col = 'gsec' and id = vcrn for update;
  select * into e from grade_edit where key = ky;
  if found then
    if e.by_uid is distinct from auth.uid() or e.crn <> vcrn or e.trainee_id <> vtid or e.comp <> vk or e.item <> vit or e.new_val is distinct from v then
      raise exception 'معرّف العملية مستخدم في تعديل آخر. أغلق النافذة وافتحها من جديد.' using errcode = 'P0001'; end if;
    return jsonb_build_object('id', e.id, 'dup', true, 'at', to_char(e.at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'by', e.by_legacy, 'crn', e.crn, 'tid', e.trainee_id, 'k', e.comp, 'item', e.item, 'new', e.new_val, 'comp', e.comp_new);
  end if;
  gate := grade_gate(sec); if gate is not null then raise exception '%', gate using errcode = 'P0001'; end if;
  if exists (select 1 from doc where col = 'sections' and id = vcrn and data->>'state' = 'مغلقة') then raise exception 'الشعبة % مغلقة، فلا تُعدَّل درجاتها.', vcrn using errcode = '42501'; end if;

  r := (select y from jsonb_array_elements(sec->'rows') y where y->>'id' = vtid limit 1);
  if r is null then raise exception 'الرقم التدريبي % غير موجود في الشعبة %.', vtid, vcrn using errcode = 'P0001'; end if;
  if ar_norm(r->>'name') is distinct from ar_norm(p->>'name') then raise exception 'الاسم لا يطابق الرقم التدريبي %. حدّث الصفحة وأعد اختيار المتدرب.', vtid using errcode = 'P0001'; end if;
  if not coalesce((r->>'el')::boolean, false) then raise exception '%: غير قابل للرصد (%)، فلا تُعدَّل درجاته.', r->>'name', coalesce(r->>'st', '') using errcode = 'P0001'; end if;

  mx := grade_comp_max(sec, vk); if mx is null then raise exception 'قسم الدرجة % غير معتمد في توزيع الشعبة %.', vk, vcrn using errcode = 'P0001'; end if;
  lbl := coalesce(nullif((select c->>'desc' from jsonb_array_elements(sec->'comps') c where c->>'k' = vk limit 1), ''), vk);
  its := case when jsonb_typeof(sec->'items'->vk) = 'array' then sec->'items'->vk end;
  select data into mk from doc where col = 'gmarks' and id = vcrn for update; mk := coalesce(mk, '{}'::jsonb);
  co := grade_num(mk->'g'->vtid->vk);
  if its is null then
    if vit <> '' then raise exception 'البند «%» غير موجود في توزيع الشعبة %.', vit, vcrn using errcode = 'P0001'; end if;
    o := co;
  else
    if vit = '' then raise exception 'مجموع «%» يُحسب من بنوده. عدّل البند نفسه.', lbl using errcode = 'P0001'; end if;
    if (select sum((y->>'max')::numeric) from jsonb_array_elements(its) y) <> mx then raise exception 'مجموع حدود بنود «%» لا يساوي حده المعتمد %. صحّح التوزيع أولاً.', lbl, mx using errcode = 'P0001'; end if;
    mx := (select (y->>'max')::numeric from jsonb_array_elements(its) y where y->>'n' = vit limit 1);
    if mx is null then raise exception 'البند «%» غير موجود في توزيع الشعبة %.', vit, vcrn using errcode = 'P0001'; end if;
    o := grade_num(mk->'s'->vtid->vk->vit); lbl := vit;
  end if;

  if o is distinct from grade_num(p->'old') then raise exception 'تغيّرت هذه الدرجة من جهاز آخر بعد فتح النافذة. أغلقها وراجع الدرجة الحالية ثم أعد المحاولة.' using errcode = 'P0001'; end if;
  if v is null then raise exception 'أدخل الدرجة الجديدة.' using errcode = 'P0001'; end if;
  err := grade_check('«' || lbl || '»', v, mx); if err is not null then raise exception '%', err using errcode = 'P0001'; end if;
  if v = o then raise exception 'الدرجة المدخلة هي المعتمدة الآن، فلا تعديل.' using errcode = 'P0001'; end if;

  -- المكوّن ذو البنود يساوي مجموعها عند اكتمالها، كما في الاستيراد
  if its is null then cn := v; patch := jsonb_build_object('g', jsonb_build_object(vtid, jsonb_build_object(vk, v)));
  else
    for i in select y from jsonb_array_elements(its) y loop
      n_all := n_all + 1; x := case when i->>'n' = vit then v else grade_num(mk->'s'->vtid->vk->(i->>'n')) end;
      if x is not null then n_has := n_has + 1; sm := sm + x; end if;
    end loop;
    miss := n_has < n_all; cn := case when miss then co else sm end;
    if miss and co is not null and o is not null then raise exception 'لهذا القسم مجموع محفوظ وبعض بنوده غير مرصود، فلا يمكن حساب المجموع الجديد. ارصد البند الناقص أولاً.' using errcode = 'P0001'; end if;
    patch := jsonb_build_object('s', jsonb_build_object(vtid, jsonb_build_object(vk, jsonb_build_object(vit, v))));
    if not miss then patch := patch || jsonb_build_object('g', jsonb_build_object(vtid, jsonb_build_object(vk, cn))); end if;
  end if;
  patch := patch || jsonb_build_object('t', jsonb_build_object(vtid, jsonb_build_object(vk, jsonb_build_array(iso, me))));

  perform set_config('haader.sys', '1', true);
  insert into doc (col, id, data) values ('gmarks', vcrn, patch) on conflict (col, id) do update set data = jsonb_deep_merge(doc.data, excluded.data);
  perform set_config('haader.sys', '', true);

  -- النتيجة من المحفوظ فعلاً، لا من المرسل
  select data into mk from doc where col = 'gmarks' and id = vcrn;
  if (case when its is null then grade_num(mk->'g'->vtid->vk) else grade_num(mk->'s'->vtid->vk->vit) end) is distinct from v or grade_num(mk->'g'->vtid->vk) is distinct from cn then
    raise exception 'لم تُحفظ الدرجة، فأُلغيت العملية كاملة.' using errcode = 'P0001'; end if;

  select name into nm from app_user where id = auth.uid();
  eid := 'GE' || to_char(clock_timestamp() at time zone 'Asia/Riyadh', 'YYMMDDHH24MISS') || '-' || vcrn || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 4));
  insert into grade_edit (id, key, crn, course, trainee_id, trainee_name, comp, item, label, max_val, old_val, new_val, comp_old, comp_new, by_uid, by_legacy, by_name, reason)
    values (eid, ky, vcrn, coalesce(sec->>'name', ''), vtid, r->>'name', vk, vit, lbl, mx, o, v, co, cn, auth.uid(), me, coalesce(nm, me), left(btrim(coalesce(p->>'reason', '')), 500));
  return jsonb_build_object('id', eid, 'dup', false, 'at', iso, 'by', me, 'crn', vcrn, 'tid', vtid, 'k', vk, 'item', vit, 'new', v, 'comp', cn, 'miss', miss);
end $$;

-- p: {term, crn, q, limit}. المسؤول: كل الشعب. المدرب: شعبه وحدها. غيرهما: مرفوض
create or replace function grade_edit_log(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare rl text := me_role(); me text := my_legacy(); vt text := coalesce(nullif(p->>'term', ''), term_active_id()); vq text := ar_norm(coalesce(p->>'q', '')); lim int := greatest(1, least(coalesce((p->>'limit')::int, 200), 2000)); res jsonb;
begin
  if rl is null or rl not in ('admin', 'trainer') then raise exception 'سجل تعديل الدرجات لمدرب الشعبة ولمسؤول المنصة.' using errcode = '42501'; end if;
  with s as (
    select g.* from grade_edit g where g.term = vt and (rl = 'admin' or grade_owner(g.crn) = me or (g.term <> term_active_id() and g.by_legacy = me))
      and (coalesce(p->>'crn', '') = '' or g.crn = p->>'crn')
      and (vq = '' or strpos(ar_norm(g.trainee_name), vq) > 0 or strpos(g.trainee_id, vq) > 0))
  select jsonb_build_object('n', (select count(*) from s), 'rows', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'at', at, 'crn', crn, 'course', course, 'tid', trainee_id, 'name', trainee_name,
      'k', comp, 'item', item, 'label', label, 'max', max_val, 'old', old_val, 'new', new_val, 'by', by_name, 'reason', reason) order by at desc)
    from (select * from s order by at desc limit lim) z), '[]'::jsonb)) into res;
  return res;
end $$;

revoke all on function grade_edit_frozen(), grade_edit_set(jsonb), grade_edit_log(jsonb) from public, anon, authenticated;
grant execute on function grade_edit_set(jsonb), grade_edit_log(jsonb) to authenticated;
