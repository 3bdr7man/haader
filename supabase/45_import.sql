-- =====================================================================
-- منصتا حاضر ومسار — استيراد الملفات: التقويم التدريبي، ومرشدو الفصل النشط، ومتدربو الشعبة
--   - المتصفح يقرأ الملف ويعرض المعاينة. الخادم يعيد التحقق من كل صف ثم يحفظ، ولا يثق بتحقق الواجهة.
--   - لا حذف: ما لا يرد في الملف يبقى كما هو. الاسم المحفوظ لا يُستبدل باسم من ملف.
--   - الملف الأصلي في import_file داخل قاعدة البيانات، بلا رابط عام، ويُفتح بدالة تتحقق من الصلاحية وتسجّل الاطلاع.
--   - التقويم والمرشدون لمسؤول المنصة. متدربو الشعبة لمسؤول المنصة ومدرب الشعبة.
--   - رسائل الأخطاء برقم الصف وحده، بلا أسماء ولا أرقام تدريبية.
-- الرجوع: rollback/45_import.sql
-- =====================================================================
create table if not exists import_file (
  id       uuid primary key default gen_random_uuid(),
  at       timestamptz not null default now(),
  by_id    uuid, by_name text,
  platform text not null check (platform in ('haader', 'masar')),
  kind     text not null check (kind in ('calendar', 'mentors', 'roster')),
  term     text not null,
  crn      text,
  name     text not null, type text not null, size int not null, sha text not null, data bytea not null,
  st       text not null check (st in ('applied', 'ref')),
  n_new    int not null default 0, n_upd int not null default 0, n_same int not null default 0, n_bad int not null default 0,
  errors   jsonb not null default '[]'::jsonb,   -- [{n: رقم الصف، msg}]
  chg      jsonb not null default '[]'::jsonb    -- ما تغيّر وقيمته السابقة، للرجوع
);
create index if not exists import_file_kind_idx on import_file (kind, term, crn, at desc);
alter table import_file enable row level security;
revoke all on import_file from anon, authenticated;

-- ---------- الصلاحية ----------
create or replace function import_need(p_kind text, p_crn text) returns void
language plpgsql stable security definer set search_path = public as $$
declare r text := me_role(); s jsonb;
begin
  if p_kind in ('calendar', 'mentors') then
    if coalesce(r, '') <> 'admin' then raise exception 'استيراد هذا الملف لمسؤول المنصة وحده.' using errcode = '42501'; end if;
  elsif p_kind = 'roster' then
    if coalesce(r, '') not in ('admin', 'trainer') then raise exception 'استيراد المتدربين لمدرب الشعبة ومسؤول المنصة.' using errcode = '42501'; end if;
    select data into s from doc where col = 'sections' and id = coalesce(p_crn, '');
    if s is null then raise exception 'الشعبة المختارة ليست في الفصل النشط.' using errcode = 'P0001'; end if;
    if r <> 'admin' and s->>'trainer' is distinct from my_legacy() then raise exception 'الشعبة المختارة ليست مسندة إليك.' using errcode = '42501'; end if;
  else raise exception 'نوع الاستيراد غير معروف.' using errcode = 'P0001'; end if;
end $$;

-- ---------- الملف: الامتداد يطابق المحتوى ----------
create or replace function import_type(p_name text, b bytea) returns text
language plpgsql immutable set search_path = public as $$
declare x text := lower(coalesce(substring(p_name from '\.([A-Za-z]+)$'), '')); ole boolean; zip boolean;
begin
  if x not in ('pdf', 'doc', 'docx', 'xls', 'xlsx', 'jpg', 'jpeg', 'png') then
    raise exception 'نوع الملف غير مدعوم. المقبول: PDF وWord وExcel وJPG وPNG.' using errcode = 'P0001'; end if;
  if b is null or length(b) < 64 then raise exception 'الملف فارغ أو تالف.' using errcode = 'P0001'; end if;
  if length(b) > 6291456 then raise exception 'حجم الملف أكبر من 6 ميجابايت.' using errcode = 'P0001'; end if;
  ole := substr(b, 1, 8) = '\xd0cf11e0a1b11ae1'::bytea; zip := substr(b, 1, 4) = '\x504b0304'::bytea;
  if x = 'pdf' and substr(b, 1, 5) = '\x255044462d'::bytea then return 'application/pdf'; end if;
  if x in ('jpg', 'jpeg') and substr(b, 1, 3) = '\xffd8ff'::bytea then return 'image/jpeg'; end if;
  if x = 'png' and substr(b, 1, 8) = '\x89504e470d0a1a0a'::bytea then return 'image/png'; end if;
  if x = 'docx' and zip and position('word/'::bytea in b) > 0 then return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'; end if;
  if x = 'xlsx' and zip and position('xl/'::bytea in b) > 0 then return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'; end if;
  if x = 'doc' and ole and position('\x57006f007200640044006f00630075006d0065006e007400'::bytea in b) > 0 then return 'application/msword'; end if;
  if x = 'xls' and ole and (position('\x57006f0072006b0062006f006f006b00'::bytea in b) > 0 or position('\x42006f006f006b00'::bytea in b) > 0) then return 'application/vnd.ms-excel'; end if;
  raise exception 'محتوى الملف لا يطابق امتداده، أو الملف تالف.' using errcode = 'P0001';
end $$;

create or replace function import_store(p jsonb, p_st text) returns import_file
language plpgsql security definer set search_path = public, extensions as $$
declare f import_file%rowtype; b bytea; nm text;
begin
  begin b := decode(regexp_replace(coalesce(p->>'b64', ''), '\s', '', 'g'), 'base64');
  exception when others then raise exception 'الملف تالف أو غير مقروء.' using errcode = 'P0001'; end;
  nm := left(regexp_replace(coalesce(nullif(btrim(p->>'name'), ''), 'ملف'), '[\\/<>:"|?*[:cntrl:]]', '_', 'g'), 160);
  f.type := import_type(nm, b);
  if (select count(*) from import_file where by_id = auth.uid() and at > now() - interval '1 hour') >= 40 then
    raise exception 'عمليات استيراد كثيرة في ساعة واحدة. انتظر قليلاً ثم أعد المحاولة.' using errcode = '53400'; end if;
  if (select coalesce(sum(size), 0) from import_file) + length(b) > 41943040 then
    raise exception 'امتلأت المساحة المخصصة للملفات المستوردة (40 ميجابايت). راجع مسؤول المنصة.' using errcode = '53100'; end if;
  insert into import_file (by_id, by_name, platform, kind, term, crn, name, type, size, sha, data, st)
    values (auth.uid(), (select name from app_user where id = auth.uid()), case when p->>'platform' = 'masar' then 'masar' else 'haader' end,
      p->>'kind', p->>'term', nullif(p->>'crn', ''), nm, f.type, length(b), encode(digest(b, 'sha256'), 'hex'), b, p_st) returning * into f;
  return f;
end $$;

-- الفصل: يُقرأ من الخادم. التقويم للفصل النشط أو القادم، وغيره للنشط وحده
create or replace function import_term(p_kind text, p_term text) returns text
language plpgsql stable security definer set search_path = public as $$
declare s text;
begin
  if p_kind = 'calendar' then
    select status into s from term where id = coalesce(p_term, '');
    if s is null or s not in ('active', 'future') then raise exception 'اختر الفصل النشط أو فصلاً قادماً.' using errcode = 'P0001'; end if;
    if s = 'future' and not exists (select 1 from doc_term where term = p_term and col = 'meta' and id = 'calendar') then
      raise exception 'لا تقويم لهذا الفصل بعد. حدد بدايته ونهايته من «إدارة الفصول التدريبية» أولاً.' using errcode = 'P0001'; end if;
  elsif p_term is distinct from term_active_id() then
    raise exception 'تغيّر الفصل النشط. حدّث الصفحة وأعد المعاينة.' using errcode = 'P0001';
  end if;
  return p_term;
end $$;

-- ---------- التقويم ----------
create or replace function import_calendar(p_term text, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare act boolean := p_term = term_active_id(); cal jsonb; m jsonb; i jsonb; r jsonb; k text; e text; t text; seen jsonb := '{}'; bad jsonb := '[]'; chg jsonb := '[]'; a int := 0; u int := 0; s int := 0;
begin
  if act then select data into cal from doc where col = 'meta' and id = 'calendar' for update;
  else select data into cal from doc_term where term = p_term and col = 'meta' and id = 'calendar' for update; end if;
  if cal is null then raise exception 'لا تقويم محفوظاً لهذا الفصل.' using errcode = 'P0001'; end if;
  select jsonb_object_agg(x->>0, x) into m from jsonb_array_elements(cal->'rows') x;
  for i in select x from jsonb_array_elements(p_items) x loop
    k := i->>'s'; e := left(regexp_replace(btrim(coalesce(i->>'e', '')), '\s+', ' ', 'g'), 160); t := nullif(i->>'t', '');
    if i->>'x' = 'mix' then bad := bad || jsonb_build_object('n', i->'n', 'msg', 'التاريخ الهجري لا يوافق الميلادي في الصف.'); continue; end if;
    if k is null or k !~ '^\d{5}$' then bad := bad || jsonb_build_object('n', i->'n', 'msg', 'التاريخ غير صحيح.'); continue; end if;
    r := m->k;
    if r is null then bad := bad || jsonb_build_object('n', i->'n', 'msg', 'التاريخ خارج تقويم الفصل.'); continue; end if;
    if e = '' or e ~ '[<>]' then bad := bad || jsonb_build_object('n', i->'n', 'msg', 'اسم المناسبة فارغ أو فيه رموز غير مقبولة.'); continue; end if;
    if t is not null and t not in ('نعم', 'لا') then bad := bad || jsonb_build_object('n', i->'n', 'msg', 'خانة «يوم تدريبي» تقبل نعم أو لا.'); continue; end if;
    if seen ? k then if seen->>k <> e then bad := bad || jsonb_build_object('n', i->'n', 'msg', 'اليوم نفسه مكرر بمناسبة مختلفة، فاعتُمد الأول.'); else s := s + 1; end if; continue; end if;
    seen := seen || jsonb_build_object(k, e);
    if coalesce(r->>4, '') = e and (t is null or r->>5 = t) then s := s + 1; continue; end if;
    if coalesce(r->>4, '') = '' then a := a + 1; else u := u + 1; end if;
    chg := chg || jsonb_build_object('s', k::int, 'e', e, 't', coalesce(t, r->>5), 'e0', coalesce(r->>4, ''), 't0', r->>5);
    m := jsonb_set(m, array[k], jsonb_set(jsonb_set(r, '{4}', to_jsonb(e)), '{5}', to_jsonb(coalesce(t, r->>5))));
  end loop;
  if a + u > 0 then
    cal := jsonb_set(cal, '{rows}', (select jsonb_agg(m->(x->>0) order by n) from jsonb_array_elements(cal->'rows') with ordinality z(x, n)));
    perform set_config('haader.sys', '1', true);
    if act then update doc set data = cal where col = 'meta' and id = 'calendar';
    else update doc_term set data = cal, updated_at = now(), updated_by = auth.uid() where term = p_term and col = 'meta' and id = 'calendar'; end if;
    perform set_config('haader.sys', '', true);
  end if;
  return jsonb_build_object('new', a, 'upd', u, 'same', s, 'bad', bad, 'chg', chg);
end $$;

-- ---------- المرشدون ----------
create or replace function import_mentors(p_term text, p_items jsonb, p_file text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cfg jsonb; adv jsonb; t jsonb := '{}'; i jsonb; o jsonb; tid text; an text; nm text; mn text; seen jsonb := '{}'; bad jsonb := '[]'; chg jsonb := '[]'; a int := 0; u int := 0; s int := 0; na int := 0; k int; day text := to_char(now() at time zone 'Asia/Riyadh', 'YYYY-MM-DD');
begin
  perform 1 from doc where col = 'bosla' for update;
  select data into cfg from doc where col = 'bosla' and id = 'cfg';
  if cfg is null then raise exception 'قاعدة الإرشاد لم تُجهَّز بعد. ارفع ملف «بوصلة» أولاً من الصفحة نفسها.' using errcode = 'P0001'; end if;
  adv := coalesce((select data->'rows' from doc where col = 'bosla' and id = 'adv'), '{}'::jsonb);
  for k in 0..9 loop t := t || jsonb_build_object('t' || k, coalesce((select data->'rows' from doc where col = 'bosla' and id = 't' || k), '{}'::jsonb)); end loop;
  for i in select x from jsonb_array_elements(p_items) x loop
    tid := coalesce(i->>'id', ''); an := regexp_replace(coalesce(i->>'adv', ''), '\D', '', 'g');
    nm := regexp_replace(btrim(coalesce(i->>'name', '')), '\s+', ' ', 'g'); mn := regexp_replace(btrim(coalesce(i->>'advName', '')), '\s+', ' ', 'g');
    if tid !~ '^\d{9}$' then bad := bad || jsonb_build_object('n', i->'n', 'msg', 'الرقم التدريبي 9 أرقام.'); continue; end if;
    if an = '' or length(an) > 7 then bad := bad || jsonb_build_object('n', i->'n', 'msg', 'رقم المرشد مفقود أو غير صحيح.'); continue; end if;
    an := lpad(an, 7, '0'); o := t->('t' || right(tid, 1))->tid;
    if seen ? tid then if seen->>tid <> an then bad := bad || jsonb_build_object('n', i->'n', 'msg', 'المتدرب مكرر في الملف بمرشد مختلف، فاعتُمد الصف الأول.'); else s := s + 1; end if; continue; end if;
    if o is null and (length(nm) < 5 or nm ~ '[0-9<>]') then bad := bad || jsonb_build_object('n', i->'n', 'msg', 'اسم المتدرب ناقص أو غير صحيح.'); continue; end if;
    if not (adv ? an) then
      if length(mn) < 5 or mn ~ '[0-9<>]' then bad := bad || jsonb_build_object('n', i->'n', 'msg', 'المرشد غير مسجل، واسمه ناقص في الملف.'); continue; end if;
      adv := adv || jsonb_build_object(an, jsonb_build_object('n', mn, 't', '', 'sp', '', 'dp', '', 'srcN', '', 'pg', '', 'acct', '')); na := na + 1;
      chg := chg || jsonb_build_object('adv', an);
    end if;
    seen := seen || jsonb_build_object(tid, an);
    if o is not null and o->>'adv' = an then s := s + 1; continue; end if;
    if o is null then a := a + 1; else u := u + 1; end if;
    chg := chg || jsonb_build_object('id', tid, 'a', an, 'a0', o->'adv');
    t := jsonb_set(t, array['t' || right(tid, 1), tid], coalesce(o, jsonb_build_object('n', nm, 'sp', left(coalesce(i->>'sp', ''), 80), 'tt', '', 'lv', '', 'sc', '', 'sem', '', 'ad', '', 'st', '', 'nt', ''))
      || jsonb_build_object('adv', an, 'up', day, 'src', left(p_file, 160), 'term', p_term));
  end loop;
  if a + u + na > 0 then
    perform set_config('haader.sys', '1', true);
    for k in 0..9 loop
      update doc set data = jsonb_set(data, '{rows}', t->('t' || k)) where col = 'bosla' and id = 't' || k and data->'rows' is distinct from t->('t' || k);
      if not found and t->('t' || k) <> '{}'::jsonb then insert into doc (col, id, data) values ('bosla', 't' || k, jsonb_build_object('rows', t->('t' || k))) on conflict (col, id) do nothing; end if;
    end loop;
    insert into doc (col, id, data) values ('bosla', 'adv', jsonb_build_object('rows', adv)) on conflict (col, id) do update set data = jsonb_set(doc.data, '{rows}', adv);
    update doc set data = data || jsonb_build_object('imported', day, 'from', left(p_file, 160), 'term', p_term) where col = 'bosla' and id = 'cfg';
    perform set_config('haader.sys', '', true);
  end if;
  return jsonb_build_object('new', a, 'upd', u, 'same', s, 'adv', na, 'bad', bad, 'chg', chg);
end $$;

create or replace function import_norm(t text) returns text language sql immutable set search_path = public as $$
  select translate(regexp_replace(t, '[\sـ]', '', 'g'), 'أإآةى', 'اااهي') $$;

-- ---------- متدربو الشعبة: بدالة الإدراج القائمة نفسها ----------
create or replace function import_roster(p_crn text, p_items jsonb, p_file text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare i jsonb; ok jsonb := '[]'; bad jsonb := '[]'; at jsonb := '{}'; r jsonb; b jsonb; tid text; nm text; cur text; s int := 0; had jsonb;
begin
  if (select data->>'state' from doc where col = 'sections' and id = p_crn) = 'مغلقة' then raise exception 'الشعبة مغلقة، فلا يُضاف إليها أحد.' using errcode = '42501'; end if;
  had := coalesce((select jsonb_agg(x->>'id') from doc, jsonb_array_elements(data->'rows') x where col = 'sections' and id = p_crn), '[]'::jsonb);
  for i in select x from jsonb_array_elements(p_items) x loop
    tid := coalesce(i->>'id', ''); nm := regexp_replace(btrim(coalesce(i->>'name', '')), '\s+', ' ', 'g');
    if coalesce(i->>'crn', '') not in ('', p_crn) then bad := bad || jsonb_build_object('n', i->'n', 'msg', 'الصف لشعبة أخرى.'); continue; end if;
    if tid !~ '^\d{9}$' then bad := bad || jsonb_build_object('n', i->'n', 'msg', 'الرقم التدريبي 9 أرقام.'); continue; end if;
    if length(nm) < 5 or nm ~ '[0-9<>]' then bad := bad || jsonb_build_object('n', i->'n', 'msg', 'اسم المتدرب ناقص أو غير صحيح.'); continue; end if;
    if at ? tid then s := s + 1; continue; end if;
    at := at || jsonb_build_object(tid, i->'n');
    cur := coalesce((select name from trainee where id = tid), (select x->>'name' from doc, jsonb_array_elements(data->'rows') x where col = 'sections' and x->>'id' = tid limit 1));
    if cur is not null and import_norm(cur) <> import_norm(nm) then bad := bad || jsonb_build_object('n', i->'n', 'warn', true, 'msg', 'الاسم في الملف يختلف عن المحفوظ، وبقي المحفوظ.'); nm := cur; end if;
    ok := ok || jsonb_build_object('crn', p_crn, 'id', tid, 'name', nm, 'email', coalesce(i->>'email', ''), 'mobile', coalesce(i->>'mobile', ''));
  end loop;
  if jsonb_array_length(ok) = 0 then return jsonb_build_object('new', 0, 'upd', 0, 'same', s, 'bad', bad, 'chg', '[]'::jsonb); end if;
  r := roster_apply(jsonb_build_object('kind', 'file', 'file', p_file, 'secs', '[]'::jsonb, 'rows', ok));
  for b in select x from jsonb_array_elements(r->'bad') x where x->>'msg' not like 'الاسم المحفوظ%' loop
    bad := bad || jsonb_build_object('n', at->(b->>'id'), 'warn', coalesce((b->>'warn')::boolean, false), 'msg', b->>'msg');
  end loop;
  return jsonb_build_object('new', r->'added', 'upd', 0, 'same', s + (r->>'existing')::int, 'bad', bad, 'op', r->'id',
    'chg', coalesce((select jsonb_agg(k) from jsonb_object_keys(at) k where not had ? k), '[]'::jsonb));
end $$;

-- ---------- المداخل ----------
-- p: {platform, kind, term, crn, name, b64, items: [{n, …}], again}
create or replace function import_apply(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k text := p->>'kind'; t text; c text := nullif(p->>'crn', ''); f import_file%rowtype; o record; r jsonb;
begin
  perform import_need(k, c); t := import_term(k, p->>'term');
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') not between 1 and 3000 then raise exception 'لا صفوف صالحة في الملف.' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('haader.import.' || k));
  f := import_store(p, 'applied');
  select at, by_name into o from import_file x where x.id <> f.id and x.st = 'applied' and x.kind = k and x.term = t and x.crn is not distinct from c and x.sha = f.sha order by at desc limit 1;
  if found and not coalesce((p->>'again')::boolean, false) then
    raise exception 'استُورد هذا الملف نفسه من قبل في %. أكّد إعادة الاستيراد إن أردت.', to_char(o.at at time zone 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI') using errcode = 'P0001', hint = 'dup';
  end if;
  r := case k when 'calendar' then import_calendar(t, p->'items') when 'mentors' then import_mentors(t, p->'items', f.name) else import_roster(c, p->'items', f.name) end;
  update import_file set n_new = (r->>'new')::int, n_upd = (r->>'upd')::int, n_same = (r->>'same')::int, errors = r->'bad', chg = r->'chg',
    n_bad = (select count(*) from jsonb_array_elements(r->'bad') b where not coalesce((b->>'warn')::boolean, false)) where id = f.id returning * into f;
  insert into audit (by_id, by_name, act, det) values (auth.uid(), f.by_name, 'import', format('%s %s %s%s: جديد %s، محدَّث %s، بلا تغيير %s، مرفوض %s', f.platform, k, t, coalesce(' ' || c, ''), f.n_new, f.n_upd, f.n_same, f.n_bad));
  return (r - 'chg') || jsonb_build_object('id', f.id, 'nbad', f.n_bad);
end $$;

-- المعاينة: ينفذ الاستيراد نفسه بقواعده ثم يتراجع عنه، فلا يُحفظ شيء ولا يُرفع الملف. p: كما سبق، وفيه sha بدل b64
create or replace function import_preview(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k text := p->>'kind'; t text; c text := nullif(p->>'crn', ''); r jsonb; d text;
begin
  perform import_need(k, c); t := import_term(k, p->>'term');
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') not between 1 and 3000 then raise exception 'لا صفوف صالحة في الملف، أو عددها أكبر من 3000.' using errcode = 'P0001'; end if;
  begin
    r := case k when 'calendar' then import_calendar(t, p->'items') when 'mentors' then import_mentors(t, p->'items', 'معاينة') else import_roster(c, p->'items', 'معاينة') end;
    raise exception using errcode = 'HM045', message = r::text;
  exception when sqlstate 'HM045' then d := sqlerrm; end;
  return d::jsonb || jsonb_build_object('dup', (select jsonb_build_object('at', at, 'by', by_name) from import_file where st = 'applied' and kind = k and term = t and crn is not distinct from c and sha = p->>'sha' order by at desc limit 1));
end $$;

-- ما تحتاجه الشاشة: الفصل النشط كما هو الآن في الإعدادات، والتقويم، وأسماء المرشدين، والشعب المتاحة لصاحب الحساب
create or replace function import_ctx(p_kind text, p_crn text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a text := term_active_id(); r text := me_role(); o jsonb;
begin
  if p_kind = 'roster' and nullif(p_crn, '') is null then
    if coalesce(r, '') not in ('admin', 'trainer') then raise exception 'استيراد المتدربين لمدرب الشعبة ومسؤول المنصة.' using errcode = '42501'; end if;
  else perform import_need(p_kind, p_crn); end if;
  o := jsonb_build_object('term', a, 'name', (select name from term where id = a));
  if p_kind = 'calendar' then
    return o || jsonb_build_object('terms', (select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'st', t.status, 'rows',
        coalesce(case when t.status = 'active' then (select data->'rows' from doc where col = 'meta' and id = 'calendar') else (select data->'rows' from doc_term d where d.term = t.id and d.col = 'meta' and d.id = 'calendar') end, '[]'::jsonb)) order by t.id)
      from term t where t.status = 'active' or (t.status = 'future' and exists (select 1 from doc_term d where d.term = t.id and d.col = 'meta' and d.id = 'calendar'))));
  elsif p_kind = 'mentors' then
    return o || jsonb_build_object('ready', exists (select 1 from doc where col = 'bosla' and id = 'cfg'), 'advs', coalesce((select jsonb_object_agg(k, v->>'n') from doc, jsonb_each(data->'rows') e(k, v) where col = 'bosla' and id = 'adv'), '{}'::jsonb));
  end if;
  return o || jsonb_build_object('secs', coalesce((select jsonb_agg(jsonb_build_object('crn', id, 'course', data->>'course', 'kind', data->>'kind', 'n', jsonb_array_length(coalesce(data->'rows', '[]'::jsonb))) order by id)
    from doc where col = 'sections' and (r = 'admin' or data->>'trainer' = my_legacy()) and data->>'state' is distinct from 'مغلقة'), '[]'::jsonb));
end $$;

-- حفظ الملف مرجعاً دون استيراد محتواه
create or replace function import_ref(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f import_file%rowtype;
begin
  perform import_need(p->>'kind', nullif(p->>'crn', '')); perform import_term(p->>'kind', p->>'term');
  f := import_store(p, 'ref');
  if exists (select 1 from import_file x where x.id <> f.id and x.st = 'ref' and x.kind = f.kind and x.term = f.term and x.crn is not distinct from f.crn and x.sha = f.sha) then
    raise exception 'هذا الملف محفوظ مرجعاً من قبل.' using errcode = 'P0001'; end if;
  insert into audit (by_id, by_name, act, det) values (auth.uid(), f.by_name, 'import', format('%s %s %s%s: مرفق مرجعي', f.platform, f.kind, f.term, coalesce(' ' || f.crn, '')));
  return jsonb_build_object('id', f.id);
end $$;

create or replace function import_log(p_kind text, p_crn text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform import_need(p_kind, p_crn);
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.at desc) from (select id, at, by_name, platform, term, crn, name, type, size, st, n_new, n_upd, n_same, n_bad, errors from import_file
    where kind = p_kind and crn is not distinct from nullif(p_crn, '') order by at desc limit 30) x), '[]'::jsonb);
end $$;

create or replace function import_get(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f import_file%rowtype;
begin
  select * into f from import_file where id = p_id;
  if not found then raise exception 'الملف غير موجود.' using errcode = 'P0001'; end if;
  perform import_need(f.kind, f.crn);
  insert into audit (by_id, by_name, act, det) values (auth.uid(), (select name from app_user where id = auth.uid()), 'import', format('تنزيل ملف مستورد: %s %s%s', f.kind, f.term, coalesce(' ' || f.crn, '')));
  return jsonb_build_object('name', f.name, 'type', f.type, 'b64', encode(f.data, 'base64'));
end $$;

-- مناسبات التقويم المستوردة، ليعرضها تقويم مسار. لا بيانات شخصية فيها
-- d = أثر الاستيراد في عدد أيام التدريب: 1 صار يوماً تدريبياً، و-1 لم يعد كذلك
create or replace function import_events() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('term', term, 's', s, 'e', e, 'd', (t = 'نعم')::int - (t0 = 'نعم')::int)) from (
    select term, s, (array_agg(c->>'e' order by at desc))[1] e, (array_agg(c->>'t' order by at desc))[1] t, (array_agg(c->>'t0' order by at))[1] t0
    from (select f.term, (c->>'s')::int s, c, f.at from import_file f, jsonb_array_elements(f.chg) c where f.kind = 'calendar' and f.st = 'applied') q group by term, s) x), '[]'::jsonb) end
$$;

revoke all on function import_need(text, text), import_type(text, bytea), import_store(jsonb, text), import_term(text, text), import_calendar(text, jsonb), import_mentors(text, jsonb, text), import_roster(text, jsonb, text),
  import_norm(text), import_preview(jsonb), import_ctx(text, text),
  import_apply(jsonb), import_ref(jsonb), import_log(text, text), import_get(uuid), import_events() from public, anon, authenticated;
grant execute on function import_preview(jsonb), import_ctx(text, text), import_apply(jsonb), import_ref(jsonb), import_log(text, text), import_get(uuid), import_events() to authenticated;
notify pgrst, 'reload schema';
