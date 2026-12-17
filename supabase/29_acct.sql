-- =====================================================================
-- منصة حاضر: مركز حسابات المتدربين واستعادة الدخول
-- يبني على 11_pw_reset و12 (طلب من صفحة الدخول، ورابط لمرة واحدة) ويضيف:
-- 1) البحث عن الحساب بالرقم أو الاسم أو البريد أو الجوال، ببيانات غير حساسة (البريد والجوال مخفيان جزئياً).
-- 2) طلب موثق: مصدره وسببه وطريقة التحقق من صاحبه وحالته وتاريخ معالجته. لا إجراء قبل التحقق.
-- 3) كلمة مرور مؤقتة فريدة محددة المدة: تصل بصمتها من المتصفح، وتتعطل بعد مدتها إن لم تُغيَّر.
-- 4) رمز استعادة ينشئه المتدرب من بوابته ويستعيد به حسابه وحده. تُحفظ بصمته SHA-256 فقط.
-- 5) رقم متابعة لكل طلب. الرد واحد لمن له حساب ومن ليس له، فلا يُكشف وجود الحساب.
-- المدرب لمتدربي شعبه وحدهم، والمسؤول للكل، ورئيس القسم يطّلع. لا كلمة مرور ولا رمز في أي سجل أو قائمة.
-- =====================================================================
alter table pw_reset add column if not exists src text not null default 'self';
alter table pw_reset add column if not exists issue text;
alter table pw_reset add column if not exists note text;
alter table pw_reset add column if not exists codes text[] not null default '{}';   -- بصمات أرقام المتابعة
alter table pw_reset add column if not exists verify_how text;
alter table pw_reset add column if not exists verified_at timestamptz;
alter table pw_reset add column if not exists verified_by_name text;
alter table pw_reset add column if not exists method text;                          -- link | temp | recovery
alter table pw_reset add column if not exists done_at timestamptz;
create index if not exists pw_reset_codes_idx on pw_reset using gin (codes);
alter table trainee_account add column if not exists temp_exp timestamptz;          -- نهاية صلاحية الكلمة المؤقتة (من هذا المركز)
alter table trainee_account add column if not exists temp_off timestamptz;          -- وقت تعطيلها

create table if not exists trainee_recovery (
  trainee_id text primary key,
  code_hash text not null,
  at timestamptz not null default now()
);
alter table trainee_recovery enable row level security;
revoke all on trainee_recovery from public, anon, authenticated;

-- ---------- أدوات ----------
create or replace function acct_digits(t text) returns text language sql immutable as $$
  select translate(coalesce(t, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789') $$;
create or replace function acct_norm(t text) returns text language sql immutable as $$
  select btrim(regexp_replace(translate(regexp_replace(lower(acct_digits(t)), '[ً-ْـ]', '', 'g'), 'أإآٱةىؤئ', 'ااااهيوي'), '\s+', ' ', 'g')) $$;
create or replace function acct_mask_mail(t text) returns text language sql immutable as $$
  select case when coalesce(t, '') !~ '@' then null else
    left(split_part(t, '@', 1), 3) || repeat('*', greatest(length(split_part(t, '@', 1)) - 5, 2)) ||
    case when length(split_part(t, '@', 1)) > 5 then right(split_part(t, '@', 1), 2) else '' end || '@' || split_part(t, '@', 2) end $$;
create or replace function acct_mask_tel(t text) returns text language sql immutable as $$
  select case when length(btrim(coalesce(t, ''))) < 7 then null else left(btrim(t), 2) || repeat('*', length(btrim(t)) - 4) || right(btrim(t), 2) end $$;
create or replace function acct_sha(t text) returns text language sql immutable set search_path = public, extensions as $$
  select encode(digest(t, 'sha256'), 'hex') $$;
-- رموز من أبجدية بلا محارف متشابهة (31 محرفاً)، بلا انحياز
create or replace function acct_rand(n int) returns text language plpgsql volatile set search_path = public, extensions as $$
declare ab text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; o text := ''; b int;
begin
  while length(o) < n loop b := get_byte(gen_random_bytes(1), 0); if b < 248 then o := o || substr(ab, b % 31 + 1, 1); end if; end loop;
  return o;
end $$;
create or replace function acct_check(t text) returns text language sql immutable as $$
  select substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', (sum((strpos('ABCDEFGHJKMNPQRSTUVWXYZ23456789', substr(t, i, 1)) - 1) * (i * 2 + 1)) % 31)::int + 1, 1)
  from generate_series(1, length(t)) i $$;

create or replace function acct_can(p_id text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(me_role() in ('admin', 'trainer') and may_manage_trainee(p_id), false) $$;
create or replace function acct_see(p_id text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(me_role() = 'head', false) or acct_can(p_id) $$;
create or replace function acct_secs(p_id text) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('crn', crn, 'course', course, 'mine', mine) order by crn), '[]'::jsonb) from (
    select d.id crn, max(coalesce(d.data->>'course', d.data->>'name')) course,
      bool_or(coalesce(d.data->>'trainer', (select s.data->>'trainer' from doc s where s.col = 'sections' and s.id = d.id)) = my_legacy()) mine
    from doc d where d.col in ('sections', 'gsec') and d.data->'rows' @> jsonb_build_array(jsonb_build_object('id', p_id)) group by d.id) q $$;
create or replace function acct_name(p_id text) returns text language sql stable security definer set search_path = public as $$
  select coalesce((select data->>'name' from doc where col = 'tacc' and id = p_id),
    (select max(r->>'name') from doc d, lateral jsonb_array_elements(d.data->'rows') r where d.col in ('sections', 'gsec') and d.data->'rows' @> jsonb_build_array(jsonb_build_object('id', p_id)) and r->>'id' = p_id),
    (select name from trainee where id = p_id)) $$;
create or replace function acct_known(p_id text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from doc where col = 'tacc' and id = p_id)
      or exists (select 1 from doc where col in ('sections', 'gsec') and data->'rows' @> jsonb_build_array(jsonb_build_object('id', p_id))) $$;
create or replace function acct_state(r pw_reset) returns text language sql stable as $$
  select case when r.status in ('done', 'closed') then r.status
    when r.status = 'link' and r.token_exp < now() then 'stuck'
    when r.status = 'link' or r.verified_at is not null then 'work' else 'new' end $$;

-- ---------- بطاقة الحساب والبحث ----------
create or replace function acct_card(p_id text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p_id, 'name', acct_name(p_id), 'user', case when a.trainee_id is null then null else a.username end,
    'email', acct_mask_mail(coalesce(nullif(t.email, ''), p_id || '@tvtc.edu.sa')), 'tel', acct_mask_tel(t.mobile),
    'st', case when a.trainee_id is null then 'none' when a.st = 'disabled' then 'disabled' when a.last_login is null then 'never' else 'active' end,
    'temp', coalesce(a.temp, false), 'temp_exp', a.temp_exp, 'temp_dead', coalesce(a.temp and a.temp_exp < now(), false),
    'made', d.data->'made'->>'at', 'first', a.first_login, 'last', a.last_login, 'pw_at', d.data->>'pwAt',
    'recovery', exists (select 1 from trainee_recovery x where x.trainee_id = p_id), 'secs', acct_secs(p_id), 'can', acct_can(p_id),
    'open', (select r.id from pw_reset r where r.kind = 'trainee' and r.ref = p_id and r.status in ('new', 'link') order by r.at desc limit 1))
  from (select 1) one left join trainee_account a on a.trainee_id = p_id left join trainee t on t.id = p_id
    left join doc d on d.col = 'tacc' and d.id = p_id $$;
create or replace function acct_mine(p_id text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from jsonb_array_elements(acct_secs(p_id)) x where (x->>'mine')::boolean) $$;
create or replace function acct_scope(p_mine boolean default false) returns setof text language sql stable security definer set search_path = public as $$
  select id from (select d.id from doc d where d.col = 'tacc'
    union select r->>'id' from doc d, lateral jsonb_array_elements(d.data->'rows') r where d.col in ('sections', 'gsec')) q
  where id ~ '^[0-9]{6,12}$' and acct_see(id) and (not coalesce(p_mine, false) or acct_mine(id)) $$;
create or replace function acct_find(p_q text default '', p_f text default '', p_mine boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare q text := acct_norm(p_q); dg text := regexp_replace(q, '[\s+-]', '', 'g'); out jsonb;
begin
  if me_role() is null or me_role() = 'viewer' then raise exception 'لا تملك صلاحية البحث في الحسابات.' using errcode = '42501'; end if;
  if length(q) < 2 and coalesce(p_f, '') = '' then return jsonb_build_object('n', 0, 'rows', '[]'::jsonb); end if;
  with c as materialized (select acct_card(i) c, i from acct_scope(p_mine) i), h as (
    select c, i from c left join trainee t on t.id = i
    where (q = '' or (dg ~ '^[0-9]+$' and (i like '%' || dg || '%' or (length(dg) >= 7 and regexp_replace(coalesce(t.mobile, ''), '\D', '', 'g') like '%' || regexp_replace(dg, '^(00966|966|0)', ''))))
        or (strpos(q, '@') > 0 and (q = i || '@tvtc.edu.sa' or q = lower(btrim(coalesce(t.email, '')))))
        or (strpos(q, '@') = 0 and dg !~ '^[0-9]+$' and not exists (select 1 from regexp_split_to_table(q, ' ') w where strpos(acct_norm(c->>'name'), w) = 0)))
      and case coalesce(p_f, '') when '' then true when 'all' then c->>'st' <> 'none' when 'active' then c->>'st' = 'active' when 'inactive' then c->>'st' in ('never', 'disabled')
        when 'none' then c->>'st' = 'none' when 'temp' then (c->>'temp')::boolean else false end)
  select jsonb_build_object('n', (select count(*) from h), 'rows', coalesce((select jsonb_agg(c order by acct_norm(c->>'name')) from (select c from h order by acct_norm(c->>'name') limit 200) z), '[]'::jsonb)) into out;
  return out;
end $$;
-- قائمة أرقام (للمعالجة الجماعية): بطاقة لكل رقم، أو سبب استبعاده
create or replace function acct_cards(p_ids text[]) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(me_role(), '') not in ('admin', 'trainer') then raise exception 'المعالجة لمدرب الشعبة ومسؤول المنصة.' using errcode = '42501'; end if;
  if coalesce(array_length(p_ids, 1), 0) > 40 then raise exception 'الحد 40 متدرباً في المرة الواحدة.' using errcode = '22023'; end if;
  return coalesce((select jsonb_agg(case when i !~ '^[0-9]{9}$' then jsonb_build_object('id', i, 'bad', 'رقم غير صالح')
      when not acct_known(i) then jsonb_build_object('id', i, 'bad', 'غير موجود في الشعب')
      when not acct_can(i) then jsonb_build_object('id', i, 'bad', 'ليس في شعبك') else acct_card(i) end order by o)
    from (select btrim(acct_digits(x)) i, min(n) o from unnest(p_ids) with ordinality u(x, n) where btrim(coalesce(x, '')) <> '' group by 1) z), '[]'::jsonb);
end $$;

-- ---------- لوحة المتابعة ----------
create or replace function acct_req_see(r pw_reset) returns boolean language sql stable security definer set search_path = public as $$
  select case when r.kind = 'trainee' then acct_see(r.ref) else coalesce(me_role() = 'admin', false) end $$;
create or replace function acct_board(p_mine boolean default false) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare k jsonb; l jsonb;
begin
  if me_role() is null or me_role() = 'viewer' then raise exception 'لا تملك صلاحية عرض طلبات الاستعادة.' using errcode = '42501'; end if;
  select jsonb_build_object('total', count(*) filter (where a.trainee_id is not null), 'active', count(*) filter (where a.st <> 'disabled' and a.last_login is not null),
      'inactive', count(*) filter (where a.trainee_id is not null and (a.st = 'disabled' or a.last_login is null)), 'disabled', count(*) filter (where a.st = 'disabled'),
      'none', count(*) filter (where a.trainee_id is null), 'temp', count(*) filter (where a.temp),
      'recovery', count(*) filter (where exists (select 1 from trainee_recovery x where x.trainee_id = i)))
    into k from acct_scope(p_mine) i left join trainee_account a on a.trainee_id = i;
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'at', r.at, 'kind', r.kind, 'ref', r.ref, 'via', r.via, 'asked', r.asked, 'src', r.src, 'issue', r.issue, 'note', r.note,
      'status', r.status, 'state', acct_state(r), 'method', r.method, 'verify_how', r.verify_how, 'verified_at', r.verified_at, 'verified_by', r.verified_by_name,
      'action', r.action, 'action_at', r.action_at, 'action_by_name', r.action_by_name, 'token_exp', case when r.status = 'link' then r.token_exp end, 'done_at', coalesce(r.done_at, case when r.status in ('done', 'closed') then r.action_at end),
      'who', jsonb_build_object('name', coalesce(w.w->>'name', acct_name(r.ref)), 'login', coalesce(w.w->>'login', r.ref), 'role', coalesce(w.w->>'role', 'trainee'), 'active', coalesce((w.w->>'active')::boolean, true), 'none', w.w is null,
        'email', acct_mask_mail(coalesce(w.w->>'email', case when r.kind = 'trainee' then r.ref || '@tvtc.edu.sa' end))),
      'secs', case when r.kind = 'trainee' then acct_secs(r.ref) else '[]'::jsonb end, 'can', case when r.kind = 'trainee' then acct_can(r.ref) else me_role() = 'admin' end,
      'in_after', coalesce(r.status in ('new', 'link') and (select a.last_login > r.at from trainee_account a where r.kind = 'trainee' and a.trainee_id = r.ref), false)) order by r.at desc), '[]'::jsonb)
    into l from (select * from pw_reset order by at desc limit 500) r cross join lateral (select pw_reset_who(r.kind, r.ref) w) w where acct_req_see(r) and (not coalesce(p_mine, false) or (r.kind = 'trainee' and acct_mine(r.ref)));
  return jsonb_build_object('kpi', k, 'reqs', l, 'at', now());
end $$;

-- ---------- الإجراءات ----------
create or replace function acct_req(p_req bigint) returns pw_reset language plpgsql security definer set search_path = public as $$
declare r pw_reset;
begin
  select * into r from pw_reset where id = p_req for update;
  if not found or not acct_req_see(r) then raise exception 'الطلب غير موجود.' using errcode = 'P0002'; end if;
  if not (case when r.kind = 'trainee' then acct_can(r.ref) else me_role() = 'admin' end) then raise exception 'هذا الإجراء لمدرب المتدرب أو مسؤول المنصة.' using errcode = '42501'; end if;
  if r.status in ('done', 'closed') then raise exception 'الطلب مغلق. افتح طلباً جديداً.' using errcode = 'P0001'; end if;
  return r;
end $$;
create or replace function acct_how(p_how text) returns text language sql immutable as $$
  select case p_how when 'mail' then 'الرابط يُرسل إلى بريده المسجل وحده' when 'id' then 'حضورياً بإثبات الهوية أو بطاقة المتدرب' when 'known' then 'حضورياً ويعرفه المدرب' when 'phone' then 'اتصال ومطابقة بيانات' end $$;
create or replace function acct_open(p_id text, p_issue text default 'forgot', p_note text default '') returns bigint
language plpgsql security definer set search_path = public as $$
declare i bigint; t text := btrim(acct_digits(p_id)); nm text := (select name from app_user where id = auth.uid());
begin
  if not acct_can(t) then raise exception 'هذا المتدرب ليس في شعبك.' using errcode = '42501'; end if;
  if not acct_known(t) then raise exception 'المتدرب غير موجود.' using errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtext('acct:' || t));
  select id into i from pw_reset where kind = 'trainee' and ref = t and status in ('new', 'link') order by at desc limit 1;
  if i is not null then return i; end if;
  insert into pw_reset (kind, ref, via, asked, src, issue, note) values ('trainee', t, 'trainee_id', 'trainee', 'staff', coalesce(nullif(left(btrim(p_issue), 20), ''), 'forgot'), nullif(left(btrim(coalesce(p_note, '')), 300), '')) returning id into i;
  insert into audit (by_id, by_name, act, trainee_id, det) values (auth.uid(), nm, 'pw-open', t, 'سجّل طلب استعادة الدخول رقم ' || i || ' نيابة عن المتدرب');
  return i;
end $$;
create or replace function acct_verify(p_req bigint, p_how text, p_note text default '') returns void
language plpgsql security definer set search_path = public as $$
declare r pw_reset := acct_req(p_req); nm text := (select name from app_user where id = auth.uid());
begin
  if acct_how(p_how) is null then raise exception 'حدد طريقة التحقق من صاحب الحساب.' using errcode = '22023'; end if;
  update pw_reset set verify_how = p_how, verified_at = now(), verified_by_name = nm, note = coalesce(nullif(left(btrim(coalesce(p_note, '')), 300), ''), note) where id = r.id;
  insert into audit (by_id, by_name, act, trainee_id, det) values (auth.uid(), nm, 'pw-verify', case when r.kind = 'trainee' then r.ref end, 'تحقق من صاحب الطلب رقم ' || r.id || ': ' || acct_how(p_how));
end $$;
create or replace function acct_link(p_req bigint, p_how text, p_hours int default 24) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r pw_reset := acct_req(p_req); w jsonb; tok text; h int := least(greatest(coalesce(p_hours, 24), 1), 72); nm text := (select name from app_user where id = auth.uid());
begin
  w := pw_reset_who(r.kind, r.ref);
  if w is null then raise exception 'لا حساب لهذا المتدرب بعد. أصدر له كلمة مرور مؤقتة فيُنشأ حسابه.' using errcode = 'P0001'; end if;
  if not (w->>'active')::boolean then raise exception 'الحساب معطّل. فعّله أولاً من «حسابات المتدربين».' using errcode = 'P0001'; end if;
  if p_how = 'mail' and coalesce(w->>'email', '') = '' then raise exception 'لا بريد مسجل لهذا الحساب.' using errcode = 'P0001'; end if;
  perform acct_verify(p_req, p_how);
  tok := encode(gen_random_bytes(32), 'hex');
  update pw_reset set token_hash = null where kind = r.kind and ref = r.ref and id <> r.id and used_at is null and token_hash is not null;
  update pw_reset set status = 'link', method = 'link', token_hash = acct_sha(tok), token_exp = now() + make_interval(hours => h),
    action = 'أُنشئ رابط إعادة تعيين لمرة واحدة صالح ' || h || ' ساعة', action_at = now(), action_by = auth.uid(), action_by_name = nm where id = r.id;
  insert into audit (by_id, by_name, act, trainee_id, det) values (auth.uid(), nm, 'pw-reset-link', case when r.kind = 'trainee' then r.ref end, 'رابط إعادة تعيين كلمة المرور للحساب ' || coalesce(w->>'login', r.ref));
  return jsonb_build_object('token', tok, 'exp', now() + make_interval(hours => h), 'who', w);
end $$;
create or replace function acct_temp(p_req bigint, p_how text, p_salt text, p_iter int, p_hash text, p_hours int default 72) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r pw_reset := acct_req(p_req); h int := least(greatest(coalesce(p_hours, 72), 1), 168); nm text := (select name from app_user where id = auth.uid());
  iso text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'); d jsonb; x timestamptz := now() + make_interval(hours => h);
begin
  if r.kind <> 'trainee' then raise exception 'الكلمة المؤقتة للمتدربين. استخدم الرابط لحسابات المنصة.' using errcode = '22023'; end if;
  if p_how = 'mail' or acct_how(p_how) is null then raise exception 'الكلمة المؤقتة تُسلَّم لصاحبها مباشرة: حدد كيف تحققت منه.' using errcode = '22023'; end if;
  if coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' or coalesce(p_salt, '') !~ '^[0-9a-f]{32}$' or coalesce(p_iter, 0) < 100000 then raise exception 'بيانات غير صالحة.' using errcode = '22023'; end if;
  select data into d from doc where col = 'tacc' and id = r.ref for update;
  if d->>'st' = 'disabled' then raise exception 'الحساب معطّل. فعّله أولاً من «حسابات المتدربين».' using errcode = 'P0001'; end if;
  perform acct_verify(p_req, p_how);
  perform set_config('haader.sys', '1', true);
  insert into doc (col, id, data) values ('tacc', r.ref, coalesce(d, jsonb_build_object('id', r.ref, 'user', r.ref, 'name', acct_name(r.ref), 'st', 'new', 'alg', 'PBKDF2-SHA256', 'made', jsonb_build_object('at', iso, 'by', my_legacy(), 'byName', nm)))
      || jsonb_build_object('salt', p_salt, 'iter', p_iter, 'hash', p_hash, 'temp', true, 'pwAt', iso, 'pwBy', my_legacy(), 'pwByName', nm,
        'reissued', coalesce((d->>'reissued')::int, 0) + case when d is null then 0 else 1 end, 'deliv', jsonb_build_object('at', iso, 'by', my_legacy(), 'byName', nm, 'how', acct_how(p_how))))
    on conflict (col, id) do update set data = excluded.data;
  perform set_config('haader.sys', '', true);
  update trainee_account set temp = true, temp_exp = x, temp_off = null where trainee_id = r.ref;
  update pw_reset set token_hash = null where kind = 'trainee' and ref = r.ref and used_at is null and token_hash is not null;
  update pw_reset set status = 'link', method = 'temp', token_exp = x, action = case when d is null then 'أُنشئ الحساب بكلمة مرور مؤقتة صالحة ' else 'صدرت كلمة مرور مؤقتة صالحة ' end || h || ' ساعة',
    action_at = now(), action_by = auth.uid(), action_by_name = nm where id = r.id;
  insert into audit (by_id, by_name, act, trainee_id, det) values (auth.uid(), nm, 'pw-temp', r.ref, 'كلمة مرور مؤقتة صالحة ' || h || ' ساعة، يُلزم بتغييرها عند أول دخول (الكلمة نفسها غير مسجلة)');
  return jsonb_build_object('exp', x, 'login', r.ref, 'name', acct_name(r.ref), 'created', d is null);
end $$;
create or replace function acct_close(p_req bigint, p_action text) returns void
language plpgsql security definer set search_path = public as $$
declare r pw_reset := acct_req(p_req); a text := left(btrim(coalesce(p_action, '')), 300); nm text := (select name from app_user where id = auth.uid());
begin
  if a = '' then raise exception 'اكتب الإجراء المتخذ.' using errcode = '22023'; end if;
  update pw_reset set status = 'closed', action = a, action_at = now(), done_at = now(), action_by = auth.uid(), action_by_name = nm, token_hash = null, token_exp = null where id = r.id;
  insert into audit (by_id, by_name, act, trainee_id, det) values (auth.uid(), nm, 'pw-reset-close', case when r.kind = 'trainee' then r.ref end, 'إغلاق طلب استعادة كلمة المرور رقم ' || r.id || ': ' || a);
end $$;
create or replace function acct_log(p_limit int default 300) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if me_role() is null or me_role() = 'viewer' then raise exception 'لا تملك صلاحية عرض السجل.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('at', a.at, 'by', a.by_name, 'act', a.act, 'tid', a.trainee_id, 'name', case when a.trainee_id is not null then acct_name(a.trainee_id) end, 'det', a.det) order by a.at desc, a.id desc)
    from (select * from audit where act in ('pw-open', 'pw-verify', 'pw-temp', 'pw-temp-exp', 'pw-recovery', 'pw-reset-link', 'pw-reset-close', 'pw-reset-done', 'trainee-pw', 'pw-change', 'pw-set')
      and (me_role() = 'admin' or (trainee_id is not null and acct_see(trainee_id))) order by at desc, id desc limit least(greatest(coalesce(p_limit, 300), 1), 500)) a), '[]'::jsonb);
end $$;

-- ---------- صفحة الدخول (دون تسجيل دخول) ----------
create or replace function help_request(p_login text, p_as text default 'trainee', p_issue text default 'forgot', p_note text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare m record; a text := case when p_as in ('trainee', 'trainer', 'head') then p_as else 'trainee' end; c text := acct_rand(7); lg text := lower(btrim(acct_digits(p_login))); i bigint; k text; f text; v text;
  iss text := case when p_issue in ('forgot', 'temp', 'noacct', 'link', 'wrong', 'disabled', 'other') then p_issue else 'other' end;
begin
  c := c || acct_check(c);
  select * into m from pw_reset_match(p_login); k := m.kind; f := m.ref; v := m.via;
  -- متدرب في الشعب بلا حساب، أو حسابه معطّل: يُسجَّل طلبه أيضاً
  if k is null and a = 'trainee' then
    if lg ~ '^[0-9]{9}@tvtc\.edu\.sa$' then v := 'email'; lg := split_part(lg, '@', 1); else v := 'trainee_id'; end if;
    if lg ~ '^[0-9]{9}$' and acct_known(lg) then k := 'trainee'; f := lg; end if;
  end if;
  if k is not null and (k = 'trainee') <> (a = 'trainee') then k := null; end if;
  if k is not null and (select count(*) from pw_reset where at > now() - interval '1 hour') < 60 then
    perform pg_advisory_xact_lock(hashtext('acct:' || f));
    select id into i from pw_reset where kind = k and ref = f and status = 'new' order by at desc limit 1;
    if i is not null then
      update pw_reset set codes = (codes || acct_sha(c))[greatest(coalesce(array_length(codes, 1), 0) - 8, 1):] where id = i;
    elsif (select count(*) from pw_reset where kind = k and ref = f and at > now() - interval '1 day') < 3 then
      insert into pw_reset (kind, ref, via, asked, issue, note, codes) values (k, f, v, a, iss, nullif(left(btrim(coalesce(p_note, '')), 200), ''), array[acct_sha(c)]);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'code', left(c, 4) || '-' || right(c, 4));   -- الرد نفسه دائماً
end $$;
create or replace function help_status(p_code text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c text := regexp_replace(upper(acct_digits(p_code)), '[^A-Z0-9]', '', 'g'); r pw_reset; s text;
begin
  if c !~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$' or acct_check(left(c, 7)) <> right(c, 1) then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  select * into r from pw_reset where codes @> array[acct_sha(c)];
  if not found then return jsonb_build_object('ok', true, 'st', 'new'); end if;
  s := acct_state(r);
  return jsonb_strip_nulls(jsonb_build_object('ok', true, 'st', s, 'method', case when s in ('work', 'stuck') then r.method end, 'exp', case when s = 'work' and r.status = 'link' then r.token_exp end));
end $$;

-- ---------- رمز الاستعادة: ينشئه المتدرب من بوابته ----------
create or replace function recovery_state() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t text := my_trainee();
begin
  if t is null then raise exception 'ليس حساب متدرب نشطاً' using errcode = '42501'; end if;
  return jsonb_build_object('at', (select at from trainee_recovery where trainee_id = t));
end $$;
create or replace function recovery_make() returns jsonb language plpgsql security definer set search_path = public as $$
declare t text := my_trainee(); c text := acct_rand(20);
begin
  if t is null then raise exception 'ليس حساب متدرب نشطاً' using errcode = '42501'; end if;
  if (select temp from trainee_account where trainee_id = t) then raise exception 'غيّر كلمة المرور المؤقتة أولاً.' using errcode = 'P0001'; end if;
  insert into trainee_recovery (trainee_id, code_hash) values (t, acct_sha(t || ':' || c)) on conflict (trainee_id) do update set code_hash = excluded.code_hash, at = now();
  insert into audit (by_name, act, trainee_id, det) values (acct_name(t), 'pw-recovery', t, 'أنشأ المتدرب رمز استعادة لحسابه (الرمز نفسه غير مسجل)');
  return jsonb_build_object('code', substr(c, 1, 4) || '-' || substr(c, 5, 4) || '-' || substr(c, 9, 4) || '-' || substr(c, 13, 4) || '-' || substr(c, 17, 4));
end $$;
create or replace function recovery_use(p_id text, p_code text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare t text := btrim(split_part(acct_digits(p_id), '@', 1)); c text := regexp_replace(upper(acct_digits(p_code)), '[^A-Z0-9]', '', 'g'); tok text;
begin
  if t !~ '^[0-9]{9}$' or length(c) <> 20 or not exists (select 1 from trainee_recovery where trainee_id = t and code_hash = acct_sha(t || ':' || c))
     or coalesce((select st from trainee_account where trainee_id = t), 'disabled') = 'disabled' then return jsonb_build_object('ok', false); end if;
  tok := encode(gen_random_bytes(32), 'hex');
  update pw_reset set token_hash = null where kind = 'trainee' and ref = t and used_at is null and token_hash is not null;
  update pw_reset set status = 'closed', done_at = now(), action_at = now(), action = 'بدأ المتدرب الاستعادة من جديد برمزه' where kind = 'trainee' and ref = t and status = 'link' and method = 'recovery';
  insert into pw_reset (kind, ref, via, asked, issue, status, method, verify_how, verified_at, verified_by_name, token_hash, token_exp, action, action_at)
    values ('trainee', t, 'trainee_id', 'trainee', 'forgot', 'link', 'recovery', 'recovery', now(), 'رمز الاستعادة', acct_sha(tok), now() + interval '15 minutes', 'استعاد المتدرب حسابه بنفسه برمز الاستعادة', now());
  return jsonb_build_object('ok', true, 'token', tok);
end $$;

-- ---------- أثر تغيّر كلمة المرور ----------
-- بعد كل تغيير: يُوحَّد وصف «مؤقتة» بين الوثيقة والحساب، وتنتهي الجلسات الأخرى إن كان التغيير من غير جلسة صاحبه،
-- وتُكمَل طلباته المفتوحة إن عيّن كلمته بنفسه
create or replace function acct_pw_changed() returns trigger language plpgsql security definer set search_path = public, auth as $$
declare a trainee_account; own boolean; byself boolean := coalesce(new.data->>'pwBy', '') = new.id;
begin
  if tg_op = 'UPDATE' and (new.data->>'pwAt') is not distinct from (old.data->>'pwAt') and (new.data->>'temp') is not distinct from (old.data->>'temp') then return null; end if;
  select * into a from trainee_account where trainee_id = new.id; if not found then return null; end if;
  own := a.user_id is not null and auth.uid() = a.user_id;
  update trainee_account set temp = coalesce((new.data->>'temp')::boolean, false), temp_exp = null, temp_off = null where trainee_id = new.id;
  if tg_op = 'UPDATE' and not coalesce(own, false) then
    delete from auth.refresh_tokens where user_id::text = a.user_id::text; delete from auth.sessions where user_id = a.user_id;
    delete from trainee_recovery where trainee_id = new.id;
  end if;
  if byself then
    update pw_reset set status = 'done', done_at = now(), action_at = now(), action = concat_ws(' • ', action, 'عيّن المتدرب كلمة مروره بنفسه'), token_hash = null
      where kind = 'trainee' and ref = new.id and status in ('new', 'link') and (coalesce(own, false) or token_hash is null);
  end if;
  return null;
end $$;
create or replace trigger z9_acct_pw after insert or update on doc for each row when (new.col = 'tacc') execute function acct_pw_changed();
create or replace function acct_req_done() returns trigger language plpgsql as $$
begin if new.status = 'done' and new.done_at is null then new.done_at := now(); end if; return new; end $$;
create or replace trigger a1_acct_done before update on pw_reset for each row execute function acct_req_done();

-- ---------- انتهاء الكلمة المؤقتة ----------
-- عند الدخول: كلمة انتهت مدتها تُعامل كأنها خاطئة. ثم تُعطَّل نهائياً كل ربع ساعة.
create or replace function login_salt(p_user text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare lg text := lower(trim(coalesce(p_user, ''))); c credential%rowtype;
begin
  select * into c from credential where login = lg order by (kind = 'staff') desc limit 1;
  if found then
    if c.kind = 'trainee' and exists (select 1 from trainee_account where trainee_id = c.ref and temp and temp_exp < now()) then
      c.salt := encode(substring(digest('haader-salt:' || lg, 'sha256') from 1 for 16), 'hex');
    end if;
    return jsonb_build_object('email', haader_email(c.kind, c.login), 'salt', c.salt, 'iter', c.iter);
  end if;
  -- اسم غير موجود: ملح ثابت مشتق منه، فلا يُعرف من الرد هل الحساب موجود
  return jsonb_build_object('email', haader_email('staff', lg),
    'salt', encode(substring(digest('haader-salt:' || lg, 'sha256') from 1 for 16), 'hex'), 'iter', 150000);
end $$;
create or replace function acct_expire() returns int language plpgsql security definer set search_path = public, extensions, auth as $$
declare a record; n int := 0;
begin
  for a in select * from trainee_account where temp and temp_exp < now() and temp_off is null and user_id is not null for update loop
    update auth.users set encrypted_password = crypt(encode(gen_random_bytes(32), 'hex'), gen_salt('bf', 10)), updated_at = now() where id = a.user_id;
    update trainee_account set temp_off = now() where trainee_id = a.trainee_id;
    insert into audit (by_name, act, trainee_id, det) values ('النظام', 'pw-temp-exp', a.trainee_id, 'انتهت مدة الكلمة المؤقتة دون تغييرها فعُطّلت');
    n := n + 1;
  end loop;
  return n;
end $$;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('haader-temp-expire', '*/15 * * * *', 'select public.acct_expire()');
  end if;
end $$;

-- ---------- الصلاحيات ----------
do $$ declare f record; begin
  for f in select p.oid::regprocedure::text s, proname n from pg_proc p where pronamespace = 'public'::regnamespace
      and (proname like 'acct\_%' or proname in ('help_request', 'help_status', 'recovery_state', 'recovery_make', 'recovery_use')) loop
    execute 'revoke all on function ' || f.s || ' from public, anon, authenticated';
    if f.n in ('acct_find', 'acct_cards', 'acct_board', 'acct_open', 'acct_verify', 'acct_link', 'acct_temp', 'acct_close', 'acct_log', 'recovery_state', 'recovery_make') then
      execute 'grant execute on function ' || f.s || ' to authenticated';
    elsif f.n in ('help_request', 'help_status', 'recovery_use') then
      execute 'grant execute on function ' || f.s || ' to anon, authenticated';
    end if;
  end loop;
end $$;
