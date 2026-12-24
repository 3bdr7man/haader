-- خادم منصة مسار: الهوية والكشف من حاضر، والبيانات في جدول واحد لا يُقرأ ولا يُكتب إلا عبر دوال تفرض الصلاحيات.
-- التراجع: rollback/40_masar.sql
create table if not exists masar_doc (path text primary key, col text not null, id text not null, data jsonb not null, owner uuid, upd timestamptz not null default clock_timestamp());
create index if not exists masar_doc_col on masar_doc (col, upd);
create table if not exists masar_state (uid uuid, term text not null default '', who text not null, data jsonb not null, upd timestamptz not null default clock_timestamp(), primary key (uid, term));
create table if not exists masar_lock (path text primary key, holder text not null, exp timestamptz not null);
create table if not exists masar_key (build text primary key, k text not null, at timestamptz not null default now());
create table if not exists masar_peer (room text, uid uuid, name text not null, jt timestamptz not null default clock_timestamp(), seen timestamptz not null default clock_timestamp(), body jsonb, primary key (room, uid));
create table if not exists masar_msg (id bigint generated always as identity primary key, room text not null, uid uuid not null, topic text not null, body jsonb not null, at timestamptz not null default clock_timestamp());
create index if not exists masar_msg_room on masar_msg (room, id);
do $$ declare t text; begin foreach t in array array['masar_doc','masar_state','masar_lock','masar_key','masar_peer','masar_msg'] loop
  execute format('alter table %I enable row level security', t); execute format('revoke all on %I from public, anon, authenticated', t); end loop; end $$;

-- بصمة الرقم التدريبي كما تحسبها صفحة مسار (FNV-1a مرتين)
create or replace function masar_fnv(s text) returns text language plpgsql immutable strict set search_path = public as $$
declare h bigint := 2166136261; begin for i in 1..length(s) loop h := ((h # ascii(substr(s, i, 1))) * 16777619) % 4294967296; end loop; return lpad(to_hex(h), 8, '0'); end $$;
create or replace function masar_hid(p text) returns text language sql immutable strict set search_path = public as $$ select masar_fnv('SRWE-R|' || p) || masar_fnv(p || '|R-1448') $$;

-- الشعب التي تعمل عليها مسار، ومتدربوها من كشوف حاضر الحالية
create or replace function masar_secs() returns setof text language sql stable security definer set search_path = public as $$
  select jsonb_array_elements_text(data->'items') from masar_doc where path = 'config/secs' $$;
create or replace function masar_rows() returns table (sec text, ord bigint, tid text, nm text) language sql stable security definer set search_path = public as $$
  select distinct on (x.r->>'id') d.id, x.o, x.r->>'id', coalesce(nullif(btrim(x.r->>'name'), ''), x.r->>'id')
  from doc d, lateral jsonb_array_elements(d.data->'rows') with ordinality x(r, o)
  where d.col = 'sections' and d.id in (select masar_secs()) and x.r->>'id' ~ '^[0-9]{6,12}$' order by x.r->>'id', d.id $$;

-- صاحب الطلب: دوره وشعبه. حساب مغلق أو معطل أو خارج شعب مسار = لا شيء
create or replace function masar_who() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare u app_user%rowtype; o jsonb; t text; r record; rl text := me_role(); sc jsonb;
begin
  if rl is not null then
    select * into u from app_user where id = auth.uid();
    if rl = 'admin' then return jsonb_build_object('k', 'admin', 'u', u.username, 'name', u.name, 'all', true, 'secs', '[]'::jsonb); end if;
    select x into o from masar_doc, jsonb_array_elements(data->'items') x where path = 'config/trainers' and x->>'u' = u.username limit 1;
    if coalesce((o->>'susp')::boolean, false) then return null; end if;
    if rl <> 'trainer' then return jsonb_build_object('k', 'viewer', 'u', u.username, 'name', u.name, 'title', coalesce(o->>'title', ''), 'all', coalesce((o->>'all')::boolean, true), 'secs', coalesce(o->'secs', '[]')); end if;
    if o is null then select coalesce(jsonb_agg(id), '[]') into sc from doc where col = 'sections' and data->>'trainer' = u.legacy_id and id in (select masar_secs()); end if;
    return jsonb_build_object('k', 'trainer', 'u', u.username, 'name', u.name, 'all', coalesce((o->>'all')::boolean, false), 'secs', coalesce(o->'secs', sc, '[]'),
      'perms', coalesce(o->'perms', '{"labMode":true}'));
  end if;
  t := my_trainee(); if t is null then return null; end if;
  select * into r from masar_rows() where tid = t; if not found then return null; end if;
  return jsonb_build_object('k', 'trainee', 'u', t, 'name', r.nm, 'sec', r.sec, 'h', masar_hid(t));
end $$;
create or replace function masar_need() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare w jsonb := masar_who(); begin if w is null then raise exception 'حسابك غير مدرج في شعب مسار أو موقوف. راجع مدرب المقرر.' using errcode = '42501'; end if; return w; end $$;
create or replace function masar_in(w jsonb, p_sec text) returns boolean language sql immutable set search_path = public as $$
  select coalesce((w->>'all')::boolean, false) or coalesce(w->'secs' ? p_sec, false) $$;

-- وثيقتان لا تُخزنان كما هما: الكشف من حاضر، والمدربون من حسابات حاضر مع إعداداتهم في مسار. لا تحمل أي منهما كلمة مرور ولا بصمتها
create or replace function masar_roster(w jsonb) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('strict', true, 'at', to_char(now() at time zone 'Asia/Riyadh', 'YYYY-MM-DD"T"HH24:MI'), 'items',
    coalesce((select jsonb_agg(jsonb_build_array(masar_hid(tid), nm, sec) order by sec, ord) from masar_rows() where w->>'k' <> 'trainee' or sec = w->>'sec'), '[]')) $$;
create or replace function masar_trainers(w jsonb) returns jsonb language sql stable security definer set search_path = public as $$
  with d as (select data from masar_doc where path = 'config/trainers'), o as (select x from d, jsonb_array_elements(d.data->'items') x)
  select jsonb_build_object('admin', null, 'adminPal', coalesce((select data->>'adminPal' from d), ''), 'items', coalesce((select jsonb_agg(
    coalesce(o.x, '{}') - 's' - 'h' || jsonb_build_object('n', a.name, 'u', case when w->>'k' = 'trainee' then 't' || left(md5(a.id::text), 8) else a.username end, 's', '-', 'h', repeat('0', 64),
      'role', case when a.role = 'trainer' then 'trainer' else 'viewer' end, 'mc', false,
      'all', coalesce((o.x->>'all')::boolean, a.role <> 'trainer'), 'perms', coalesce(o.x->'perms', '{"labMode":true}'),
      'secs', coalesce(o.x->'secs', (select jsonb_agg(s.id) from doc s where s.col = 'sections' and s.data->>'trainer' = a.legacy_id and s.id in (select masar_secs())), '[]')) order by a.name)
    from app_user a left join o on o.x->>'u' = a.username where a.active and a.role <> 'admin'), '[]')) $$;

-- الصلاحيات: قراءة (r) وكتابة (w)
create or replace function masar_may(w jsonb, p text, op text) returns boolean language plpgsql stable security definer set search_path = public as $$
declare k text := w->>'k'; c text := split_part(p, '/', 1); i text := split_part(p, '/', 2); me text := auth.uid()::text; old jsonb; staff boolean := k in ('admin', 'trainer', 'viewer'); ed boolean := k in ('admin', 'trainer');
begin
  if p !~ '^[A-Za-z0-9_]+(/[A-Za-z0-9_][A-Za-z0-9_.-]*)+$' or length(p) > 200 then return false; end if;
  if c = 'config' then
    if op = 'r' then return k <> 'trainee' or i not like 'roster\_%'; end if;
    if i in ('roster', 'secs') then return false; end if;                                -- الكشف من حاضر، والشعب لها دالتها
    if k = 'admin' then return true; end if;                                             -- ومنه حفظ كشف فصل منتهٍ: config/roster_<الفصل>
    return k = 'trainer' and (i in ('trainers', 'remedial', 'xams', 'xbank', 'exams') or (i = 'hw' and coalesce((w->'perms'->>'grading')::boolean, false)));
  elsif c in ('results', 'xm', 'fails') then
    if k = 'trainee' then return i = me; end if;
    if c = 'xm' and i = me then return true; end if;
    if op = 'w' then return ed and i like 'imp\_%' and c <> 'fails'; end if;
    return staff;
  elsif c = 'xsim' then return ed and (i = me or k = 'admin');
  elsif c = 'xap' then return case when i like 'e\_%' then op = 'r' or ed else staff and (op = 'r' or k = 'admin') end;
  elsif c = 'audit' then return case when op = 'r' then k = 'admin' else true end;
  elsif c in ('gb', 'gblog') then return staff and (op = 'r' or ed);
  elsif c = 'dev' then return op = 'r' or k = 'admin';
  elsif c in ('devlog', 'devsnap') then return k = 'admin';
  end if; return false;
end $$;
-- قصر ما يراه المدرب والمتدرب من وثيقة مسموحة
create or replace function masar_view(w jsonb, p text, c text, d jsonb) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare k text := w->>'k'; b text;
begin
  if k = 'admin' then return d; end if;
  if c in ('results', 'xm') and k <> 'trainee' then return case when masar_in(w, d->>'sec') then d end; end if;
  if c = 'fails' and k <> 'trainee' then return jsonb_set(d, '{items}', coalesce((select jsonb_agg(x) from jsonb_array_elements(d->'items') x where masar_in(w, x->>'sec')), '[]')); end if;
  if c = 'xap' and k = 'trainee' then   -- قرار نتيجته وحدها، لا قرارات زملائه
    return jsonb_set(d, '{items}', case when d->'items' ? (w->>'h') then jsonb_build_object(w->>'h', d->'items'->(w->>'h')) else '{}' end); end if;
  if c = 'gb' then b := substring(p from '_s_(.+)$'); if b is not null and not masar_in(w, b) then return null; end if; end if;
  if c = 'gblog' and coalesce(d->>'sec', '') <> '' and not masar_in(w, d->>'sec') then return null; end if;
  if c = 'config' and p = 'config/remedial' and k = 'trainee' then return jsonb_build_object('items', case when d->'items' ? (w->>'h') then jsonb_build_array(w->>'h') else '[]' end); end if;
  return d;
end $$;

create or replace function masar_get(p_path text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare w jsonb := masar_need(); d jsonb;
begin
  if not masar_may(w, p_path, 'r') then raise exception 'لا تملك صلاحية قراءة هذه البيانات.' using errcode = '42501'; end if;
  if p_path = 'config/roster' then return masar_roster(w); elsif p_path = 'config/trainers' then return masar_trainers(w); end if;
  select masar_view(w, path, col, data) into d from masar_doc where path = p_path;
  if d is null and p_path ~ '^config/roster_1[4-9][0-9]{2}-[123]$' then                   -- كشف فصل آخر من أرشيف حاضر إن لم يُحفظ في مسار
    select jsonb_build_object('strict', true, 'at', '', 'items', jsonb_agg(jsonb_build_array(masar_hid(x.r->>'id'), x.r->>'name', t.id) order by t.id, x.o)) into d
    from doc_term t, lateral jsonb_array_elements(t.data->'rows') with ordinality x(r, o)
    where t.term = substr(p_path, 15) and t.col = 'sections' and t.id in (select masar_secs()) and x.r->>'id' ~ '^[0-9]{6,12}$' having count(*) > 0;
  end if; return d;
end $$;
create or replace function masar_list(p_col text, p_desc text default null, p_limit int default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare w jsonb := masar_need(); r jsonb;
begin
  if p_desc is not null and p_desc !~ '^[a-z]{1,12}$' then raise exception 'bad order'; end if;
  if w->>'k' = 'trainee' and p_col not in ('dev', 'results', 'xm', 'fails') then raise exception 'لا تملك صلاحية قراءة هذه البيانات.' using errcode = '42501'; end if;
  if w->>'k' <> 'trainee' and not masar_may(w, p_col || '/x', 'r') then raise exception 'لا تملك صلاحية قراءة هذه البيانات.' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_array(id, v) order by n), '[]') into r from (
    select id, v, row_number() over (order by case when p_desc is not null then (v->>p_desc)::numeric end desc nulls last, id) n
    from (select id, masar_view(w, path, col, data) v from masar_doc where col = p_col and (w->>'k' <> 'trainee' or col = 'dev' or id = auth.uid()::text)) a where v is not null) b
  where n <= coalesce(p_limit, 100000); return r;
end $$;
-- بصمة التغير: يسأل عنها المتصفح دورياً بدل إعادة تنزيل المجموعات
create or replace function masar_sig(p_keys text[]) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin perform masar_need(); return coalesce((select jsonb_object_agg(k, case when strpos(k, '/') > 0 then (select upd::text from masar_doc where path = k) else (select count(*) || ':' || max(upd) from masar_doc where col = k) end) from unnest(p_keys[1:30]) k), '{}'); end $$;

create or replace function masar_strip(d jsonb) returns jsonb language sql immutable set search_path = public as $$   -- لا تُخزن بصمة كلمة مرور ولا ملحها
  select jsonb_build_object('adminPal', coalesce(d->'adminPal', '""'), 'at', d->'at', 'items', coalesce((select jsonb_agg(x - 's' - 'h' - 'mc') from jsonb_array_elements(case when jsonb_typeof(d->'items') = 'array' then d->'items' else '[]' end) x where x->>'u' is not null), '[]')) $$;
create or replace function masar_set(p_path text, p_data jsonb) returns void language plpgsql security definer set search_path = public as $$
declare w jsonb := masar_need(); k text := w->>'k'; c text := split_part(p_path, '/', 1); d jsonb := p_data; old jsonb; mine jsonb; x jsonb; im jsonb; l jsonb; q text;
begin
  if not masar_may(w, p_path, 'w') then raise exception 'لا تملك صلاحية هذا التعديل.' using errcode = '42501'; end if;
  if jsonb_typeof(d) <> 'object' or pg_column_size(d) > 900000 then raise exception 'بيانات غير مقبولة أو كبيرة جداً.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext(p_path)); select data into old from masar_doc where path = p_path;
  if c in ('audit', 'gblog') then                                                        -- سجلان للإضافة فقط، وباسم الفاعل الحقيقي
    if old is not null then if c = 'gblog' and old = d then return; end if; raise exception 'السجل لا يُعدّل.' using errcode = '42501'; end if;
    if c = 'audit' then
      if k = 'trainee' and (select count(*) from masar_doc where col = 'audit' and owner = auth.uid() and upd > now() - interval '1 hour') >= 30 then return; end if;
      d := d || jsonb_build_object('by', w->>'u', 'name', w->>'name', 'role', k, 't', (extract(epoch from clock_timestamp()) * 1000)::bigint);
    elsif k <> 'admin' and not masar_in(w, d->>'sec') and coalesce(d->>'sec', '') <> '' then raise exception 'هذه الشعبة ليست ضمن شعبك.' using errcode = '42501'; end if;
  end if;
  if c in ('results', 'xm') and k = 'trainee' then
    d := d || jsonb_build_object('sid', w->>'u', 'name', w->>'name', 'sec', w->>'sec') || case when c = 'xm' then jsonb_build_object('h', w->>'h') else jsonb_build_object('listed', true) end;
    if c = 'results' then d := d - 'imp' - 'sync';                                       -- لا تنقص نتيجته عما استورده مدربه سابقاً
      select data into im from masar_doc where path = 'results/imp_' || (w->>'h');
      if im is not null and jsonb_typeof(im->'labs') = 'object' then l := case when jsonb_typeof(d->'labs') = 'object' then d->'labs' else '{}' end;
        for q in select jsonb_object_keys(im->'labs') loop if coalesce((im->'labs'->q->>'p')::numeric, 0) > coalesce((l->q->>'p')::numeric, 0) then l := l || jsonb_build_object(q, coalesce(l->q, '{}') || (im->'labs'->q)); end if; end loop;
        d := d || jsonb_build_object('labs', l, 'xp', greatest(coalesce((d->>'xp')::numeric, 0), coalesce((im->>'xp')::numeric, 0))); end if; end if;
  elsif c in ('results', 'xm') and k = 'trainer' and split_part(p_path, '/', 2) like 'imp\_%' then
    if not masar_in(w, coalesce(d->>'sec', '')) or not exists (select 1 from masar_rows() r where 'imp_' || masar_hid(r.tid) = split_part(p_path, '/', 2) and r.sec = d->>'sec') then raise exception 'المتدرب ليس ضمن شعبك.' using errcode = '42501'; end if;
  elsif c = 'fails' and k = 'trainee' then d := jsonb_build_object('upd', d->'upd', 'items', coalesce((select jsonb_agg(e || jsonb_build_object('u', w->>'u', 'name', w->>'name', 'sec', w->>'sec')) from (select e from jsonb_array_elements(d->'items') e limit 100) z), '[]'));
  elsif p_path = 'config/trainers' then
    d := masar_strip(d); if exists (select 1 from jsonb_array_elements(d->'items') e where not exists (select 1 from app_user a where a.username = e->>'u' and a.role <> 'admin')) then raise exception 'حسابات المدربين تُضاف وتُحذف من منصة حاضر.' using errcode = '22023'; end if;
    if k = 'trainer' then                                                                -- المدرب يغيّر ألوانه وتوزيع درجاته ونمط تجاربه وحدها
      select e into mine from jsonb_array_elements(d->'items') e where e->>'u' = w->>'u';
      select e into x from jsonb_array_elements(coalesce(masar_strip(old)->'items', '[]')) e where e->>'u' = w->>'u';
      x := coalesce(x, jsonb_build_object('u', w->>'u', 'all', w->'all', 'secs', w->'secs', 'perms', w->'perms'));
      foreach q in array array['pal', 'grade', 'lm'] loop
        if (q = 'grade' and not coalesce((w->'perms'->>'grading')::boolean, false)) or (q = 'lm' and not coalesce((w->'perms'->>'labMode')::boolean, false)) then continue; end if;
        x := x - q; if coalesce(mine->q, 'null') <> 'null' then x := x || jsonb_build_object(q, mine->q); end if; end loop;
      d := jsonb_build_object('adminPal', coalesce(old->'adminPal', '""'), 'at', d->'at', 'items', coalesce((select jsonb_agg(e) from jsonb_array_elements(coalesce(old->'items', '[]')) e where e->>'u' <> w->>'u'), '[]') || jsonb_build_array(x));
    end if;
  elsif p_path = 'config/remedial' and k = 'trainer' then                                 -- يضيف ويزيل ضمن شعبه فقط
    select jsonb_build_object('at', d->'at', 'items', coalesce(jsonb_agg(h), '[]')) into d from (
      select h from jsonb_array_elements_text(d->'items') h where exists (select 1 from masar_rows() r where masar_hid(r.tid) = h and masar_in(w, r.sec))
      union select h from jsonb_array_elements_text(coalesce(old->'items', '[]')) h where not exists (select 1 from masar_rows() r where masar_hid(r.tid) = h and masar_in(w, r.sec))) z;
  elsif c = 'gb' and k = 'trainer' and substring(p_path from '_s_(.+)$') is not null and not masar_in(w, substring(p_path from '_s_(.+)$')) then raise exception 'هذه الشعبة ليست ضمن شعبك.' using errcode = '42501';
  end if;
  insert into masar_doc (path, col, id, data, owner) values (p_path, regexp_replace(p_path, '/[^/]+$', ''), regexp_replace(p_path, '^.*/', ''), d, auth.uid())
    on conflict (path) do update set data = excluded.data, owner = excluded.owner, upd = clock_timestamp();
end $$;
create or replace function masar_del(p_path text) returns void language plpgsql security definer set search_path = public as $$
begin if masar_need()->>'k' <> 'admin' or p_path ~ '^(audit|gblog|gb|results|xm|xap|config/roster|config/secs)' or not masar_may(masar_need(), p_path, 'w') then raise exception 'لا تملك صلاحية الحذف.' using errcode = '42501'; end if; delete from masar_doc where path = p_path; end $$;

create or replace function masar_acquire(p_path text, p_holder text, p_ttl int) returns jsonb language plpgsql security definer set search_path = public as $$
declare w jsonb := masar_need(); e timestamptz := clock_timestamp() + make_interval(secs => least(greatest(p_ttl, 100), 600000) / 1000.0); ok boolean;
begin
  if not (p_path = 'data/users/' || auth.uid() || '/xclk' or (p_path like 'devsnap/%' and w->>'k' = 'admin')) then raise exception 'غير مسموح.' using errcode = '42501'; end if;
  insert into masar_lock values (p_path, left(p_holder, 60), e) on conflict (path) do update set holder = excluded.holder, exp = excluded.exp where masar_lock.exp < clock_timestamp() or masar_lock.holder = excluded.holder or p_path like 'data/%' returning true into ok;
  return jsonb_build_object('acquired', coalesce(ok, false), 'expiresAt', to_char(e at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
end $$;

-- تقدم المستخدم كاملاً: يتبعه بين الأجهزة بدل بقائه في متصفح واحد
create or replace function masar_state_get(p_term text default '') returns jsonb language plpgsql stable security definer set search_path = public as $$
begin perform masar_need(); return (select jsonb_build_object('s', data, 'v', upd::text) from masar_state where uid = auth.uid() and term = p_term); end $$;
create or replace function masar_state_put(p_data jsonb, p_base text default null, p_term text default '') returns jsonb language plpgsql security definer set search_path = public as $$
declare w jsonb := masar_need(); cur masar_state%rowtype;
begin
  if p_term !~ '^(1[4-9][0-9]{2}-[123])?$' then raise exception 'فصل غير صحيح.' using errcode = '22023'; end if;
  if jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 700000 then raise exception 'حجم التقدم أكبر من المسموح.' using errcode = '22023'; end if;
  select * into cur from masar_state where uid = auth.uid() and term = p_term for update;
  if found and cur.upd::text is distinct from p_base then return jsonb_build_object('conflict', true, 's', cur.data, 'v', cur.upd::text); end if;
  insert into masar_state values (auth.uid(), p_term, w->>'u', p_data) on conflict (uid, term) do update set data = excluded.data, upd = clock_timestamp() returning * into cur;
  return jsonb_build_object('v', cur.upd::text);
end $$;

-- الإقلاع: الهوية، ومفتاح محتوى الصفحة لمن دخل وحده
create or replace function masar_boot(p_build text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare w jsonb := masar_need(); begin return w || jsonb_build_object('uid', auth.uid(), 'now', clock_timestamp(),
  'temp', case when w->>'k' = 'trainee' then coalesce((select temp from trainee_account where trainee_id = w->>'u'), false)
    else coalesce((select (d.data->>'mustChange')::boolean from app_user a join doc d on d.col = 'accounts' and d.id = a.legacy_id where a.id = auth.uid()), false) end, 'key', (select k from masar_key where build = p_build)); end $$;

-- غرف العمل الجماعي: حضور ورسائل قصيرة العمر
create or replace function masar_room(p_room text, p_since bigint default null, p_presence jsonb default null, p_msgs jsonb default '[]', p_leave boolean default false) returns jsonb language plpgsql security definer set search_path = public as $$
declare w jsonb := masar_need(); m jsonb; last bigint;
begin
  if p_room !~ '^(lobby|masar-(g|team)-[a-z0-9-]{3,20})$' or pg_column_size(coalesce(p_presence, '{}')) > 8000 or jsonb_array_length(p_msgs) > 60 or pg_column_size(p_msgs) > 200000 then raise exception 'طلب غير مقبول.' using errcode = '22023'; end if;
  if p_room = 'lobby' then p_room := 'lobby:' || coalesce(w->>'sec', 'staff'); end if;   -- الدعوات بين متدربي الشعبة الواحدة
  if p_leave then delete from masar_peer where room = p_room and uid = auth.uid(); return '{}'; end if;
  if w->>'k' = 'trainee' and p_presence ? 'h' then p_presence := p_presence || jsonb_build_object('h', w->>'h'); end if;   -- لا ينتحل أحد زميله
  insert into masar_peer (room, uid, name, body) values (p_room, auth.uid(), w->>'name', p_presence) on conflict (room, uid) do update set seen = clock_timestamp(), body = coalesce(excluded.body, masar_peer.body);
  if jsonb_array_length(p_msgs) > 0 then perform pg_advisory_xact_lock(hashtextextended('masar_room:' || p_room, 0)); end if;   -- رسائل متزامنة: ترتيب الأرقام هو ترتيب الحفظ، فلا تفوت القارئ رسالة
  for m in select * from jsonb_array_elements(p_msgs) loop insert into masar_msg (room, uid, topic, body) values (p_room, auth.uid(), left(m->>0, 30), m->1); end loop;
  if random() < 0.02 then delete from masar_msg where at < clock_timestamp() - interval '10 minutes'; delete from masar_peer where seen < clock_timestamp() - interval '10 minutes'; end if;
  select coalesce(max(id), 0) into last from masar_msg where room = p_room;
  return jsonb_build_object('last', last, 'peers', (select jsonb_agg(jsonb_build_array(uid, body) order by jt) from masar_peer where room = p_room and seen > clock_timestamp() - case when p_room like 'lobby%' then interval '75 seconds' else interval '15 seconds' end),
    'msgs', case when p_since is null then '[]' else coalesce((select jsonb_agg(jsonb_build_array(uid, topic, body) order by id) from (select * from masar_msg where room = p_room and id > p_since and uid <> auth.uid() order by id limit 200) z), '[]') end);
end $$;

-- إدارة: الشعب، ونقل بيانات مسار السابقة من ملف
create or replace function masar_secs_state() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin if masar_need()->>'k' <> 'admin' then raise exception 'لمسؤول المنصة فقط.' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'course', data->>'course', 'n', jsonb_array_length(data->'rows'), 'on', id in (select masar_secs())) order by id), '[]') from doc where col = 'sections' and jsonb_typeof(data->'rows') = 'array'); end $$;
create or replace function masar_secs_save(p_secs text[]) returns jsonb language plpgsql security definer set search_path = public as $$
begin perform masar_secs_state(); if exists (select 1 from unnest(p_secs) s where not exists (select 1 from doc where col = 'sections' and id = s)) then raise exception 'شعبة غير موجودة في حاضر.' using errcode = '22023'; end if;
  insert into masar_doc (path, col, id, data, owner) values ('config/secs', 'config', 'secs', jsonb_build_object('items', to_jsonb(p_secs)), auth.uid()) on conflict (path) do update set data = excluded.data, owner = excluded.owner, upd = clock_timestamp();
  perform masar_set('audit/' || (extract(epoch from clock_timestamp()) * 1000)::bigint || '-' || substr(md5(random()::text), 1, 8), jsonb_build_object('at', to_char(now() at time zone 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI'), 'act', 'شعب مسار', 'det', 'الشعب المفعلة: ' || array_to_string(p_secs, '، ')));
  return masar_secs_state(); end $$;
create or replace function masar_import(p_docs jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0; s int := 0; p text; d jsonb; bad jsonb := '[]';
begin
  if masar_need()->>'k' <> 'admin' then raise exception 'لمسؤول المنصة فقط.' using errcode = '42501'; end if;
  for r in select * from jsonb_array_elements(p_docs) loop p := r->>0; d := r->1;
    if p !~ '^(config|results|xm|fails|xsim|xap|audit|gb|gblog|dev|devlog|devsnap)(/[A-Za-z0-9_.-]+)+$' or jsonb_typeof(d) <> 'object' then bad := bad || to_jsonb(p); continue; end if;
    if p = 'config/secs' then s := s + 1; continue; end if;
    if p ~ '^config/roster' then d := jsonb_build_object('at', d->'at', 'items', (select coalesce(jsonb_agg(jsonb_build_array(x->0, x->1, x->2)), '[]') from jsonb_array_elements(d->'items') x)); if p = 'config/roster' then p := 'config/roster_before'; end if; end if;
    if p = 'config/trainers' then d := masar_strip(d); end if;
    insert into masar_doc (path, col, id, data, owner) values (p, regexp_replace(p, '/[^/]+$', ''), regexp_replace(p, '^.*/', ''), d, null)
      on conflict (path) do update set data = excluded.data, upd = clock_timestamp()       -- لا يُستبدل ما كُتب في المنصة الجديدة، إلا سجل تعديل أنشأه بيان الإصدار ولم يمسه أحد
      where masar_doc.col = 'dev' and masar_doc.data->>'src' = 'build' and masar_doc.data->'hist' = '[]' and masar_doc.data is distinct from excluded.data;
    if found then n := n + 1; else s := s + 1; end if;
  end loop; return jsonb_build_object('added', n, 'kept', s, 'bad', bad);
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure::text sg, p.proname nm from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'masar\_%' loop
    execute 'revoke execute on function ' || f.sg || ' from public, anon, authenticated';
    if f.nm in ('masar_get', 'masar_list', 'masar_sig', 'masar_set', 'masar_del', 'masar_acquire', 'masar_state_get', 'masar_state_put', 'masar_boot', 'masar_room', 'masar_secs_state', 'masar_secs_save', 'masar_import') then execute 'grant execute on function ' || f.sg || ' to authenticated'; end if;
  end loop; end $$;
