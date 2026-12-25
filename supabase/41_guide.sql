-- منصة حاضر — الملاحظة الإرشادية (وحدة التوجيه والإرشاد)
-- مخطط guide منفصل لا تصل إليه الواجهة مباشرة، ولا تشمله النسخ الاحتياطية العامة (public وحده) ولا التصدير.
-- دور «guide» لا يعدّ من العاملين في بقية المنصة: me_role() وmy_legacy() يعيدان له null، فكل سياسة قائمة ترفضه.
-- تفاصيل الحالة (التصنيف والوصف) لمشرفي الوحدة وحدهم، ومغلقة حتى يُسجَّل اعتماد الجهة المختصة.
-- المرشد ومدربو المتدرب يرون التوجيه العملي وحده، دون ما يدل على وجود تفاصيل.
create schema if not exists guide;
revoke all on schema guide from public, anon, authenticated;

alter table app_user drop constraint if exists app_user_role_check;
alter table app_user add constraint app_user_role_check check (role in ('admin', 'trainer', 'head', 'viewer', 'guide'));

create or replace function me_role() returns text
language sql stable security definer set search_path = public as $$
  select role from app_user where id = auth.uid() and active and role <> 'guide' and (role = 'admin' or coalesce(ctl_gate_open(), true))
$$;
create or replace function my_legacy() returns text
language sql stable security definer set search_path = public as $$
  select legacy_id from app_user where id = auth.uid() and active and role <> 'guide' and (role = 'admin' or coalesce(ctl_gate_open(), true))
$$;

create table if not exists guide.cfg (
  id int primary key default 1 check (id = 1), on_ boolean not null default true,
  detail boolean not null default false, ref text, ref_date date, ref_org text, by_name text, at timestamptz
);
insert into guide.cfg (id) values (1) on conflict do nothing;
create table if not exists guide.member (legacy_id text primary key, at timestamptz not null default now(), by_name text);
create table if not exists guide.note (
  id bigint generated always as identity primary key, key text unique not null, term text, tid text not null, name text not null,
  tips text[] not null default '{}', extra text not null default '', starts date not null, ends date not null, review date,
  basis text not null check (basis in ('consent', 'legal')), basis_ref text not null default '',
  cat text check (cat in ('social', 'family', 'money', 'health', 'psych', 'other')), detail text,
  st text not null default 'active' check (st in ('active', 'closed')), ver int not null default 1, gver int not null default 1,
  by_name text, at timestamptz not null default now(), upd_name text, upd_at timestamptz not null default now(),
  close_why text, closed_by text, closed_at timestamptz, purged_at timestamptz, check (ends >= starts)
);
create index if not exists guide_note_tid on guide.note (tid) where st = 'active';
create table if not exists guide.hist (note_id bigint not null references guide.note (id), ver int not null, at timestamptz not null default now(), by_name text, row jsonb not null, primary key (note_id, ver));
create table if not exists guide.seen (note_id bigint not null references guide.note (id), gver int not null, who text not null, at timestamptz not null default now(), primary key (note_id, gver, who));
create table if not exists guide.notif (id bigint generated always as identity primary key, to_id text not null, kind text not null, note_id bigint, at timestamptz not null default now(), read_at timestamptz);
create index if not exists guide_notif_to on guide.notif (to_id, at desc);
create table if not exists guide.log (id bigint generated always as identity primary key, at timestamptz not null default now(), uid uuid, who text, by_name text, act text not null, note_id bigint, tid text, det text);
create table if not exists guide.bak (day date primary key, data jsonb not null);
revoke all on all tables in schema guide from public, anon, authenticated;

-- السجل يُضاف إليه فقط
create or replace function guide.log_lock() returns trigger language plpgsql as $$ begin raise exception 'سجل التدقيق لا يُعدَّل ولا يُحذف' using errcode = '42501'; end $$;
drop trigger if exists log_lock on guide.log;
create trigger log_lock before update or delete or truncate on guide.log for each statement execute function guide.log_lock();

-- ---------- الهوية والارتباط ----------
create or replace function guide.me() returns text language sql stable security definer set search_path = public as $$
  select legacy_id from app_user where id = auth.uid() and active and (role = 'admin' or coalesce(ctl_gate_open(), true))
$$;
create or replace function guide.is_on() returns boolean language sql stable security definer set search_path = public as $$ select on_ from guide.cfg where id = 1 $$;
create or replace function guide.sup_id(p_id text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from app_user u where u.legacy_id = p_id and u.active
    and (u.role = 'guide' or (u.role = 'trainer' and exists (select 1 from guide.member m where m.legacy_id = u.legacy_id))))
$$;
create or replace function guide.need_sup() returns void language plpgsql stable security definer set search_path = public as $$
begin
  if guide.me() is null or not guide.sup_id(guide.me()) then raise exception 'هذه الصفحة لمشرفي وحدة التوجيه والإرشاد وحدهم' using errcode = '42501'; end if;
  if not guide.is_on() then raise exception 'الملاحظات الإرشادية متوقفة من مسؤول المنصة' using errcode = '42501'; end if;
end $$;
-- المرتبطون بالمتدرب: مرشده، ومدربو شعبه في الفصل النشط
create or replace function guide.linked(p_tid text) returns table (who text, name text, adv boolean, tr boolean)
language sql stable security definer set search_path = public as $$
  select u.legacy_id, u.name, bool_or(x.k = 'a'), bool_or(x.k = 't')
  from (select advisor_of(p_tid) who, 'a' k
        union all select s.data->>'trainer', 't' from doc s where s.col = 'sections' and s.data->'rows' @> jsonb_build_array(jsonb_build_object('id', p_tid))) x
  join app_user u on u.legacy_id = x.who and u.active and u.role <> 'guide'
  group by u.legacy_id, u.name
$$;
create or replace function guide.is_linked(p_tid text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from guide.linked(p_tid) l where l.who = guide.me())
$$;
create or replace function guide.live(n guide.note) returns boolean language sql stable as $$
  select n.st = 'active' and (now() at time zone 'Asia/Riyadh')::date between n.starts and n.ends
$$;
create or replace function guide.logit(p_act text, p_note bigint, p_tid text, p_det text default null) returns void
language sql security definer set search_path = public as $$
  insert into guide.log (uid, who, by_name, act, note_id, tid, det)
  values (auth.uid(), guide.me(), coalesce((select name from app_user where id = auth.uid()), 'النظام'), p_act, p_note, p_tid, p_det)
$$;
create or replace function guide.tell(p_note bigint, p_tid text, p_kind text) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update guide.notif set read_at = now() where note_id = p_note and read_at is null and kind in ('new', 'upd');
  insert into guide.notif (to_id, kind, note_id) select l.who, p_kind, p_note from guide.linked(p_tid) l where l.who is distinct from guide.me();
  get diagnostics n = row_count; return n;
end $$;

-- ---------- المرشد والمدربون: العلامة والتوجيه ----------
create or replace function guide_me() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare m text := guide.me(); s boolean;
begin
  if m is null then raise exception 'غير مصرح' using errcode = '42501'; end if;
  s := guide.sup_id(m);
  if not guide.is_on() then return jsonb_build_object('on', false, 'sup', s, 'marks', '[]'::jsonb, 'notifs', '[]'::jsonb); end if;
  return jsonb_build_object('on', true, 'sup', s,
    'marks', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'tid', n.tid, 'seen', exists (select 1 from guide.seen z where z.note_id = n.id and z.gver = n.gver and z.who = m)) order by n.id)
                       from guide.note n where guide.live(n) and guide.is_linked(n.tid)), '[]'::jsonb),
    'notifs', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'kind', q.kind, 'note', q.note_id, 'at', q.at) order by q.at desc)
      from (select f.* from guide.notif f left join guide.note n on n.id = f.note_id
            where f.to_id = m and f.read_at is null and (f.kind not in ('new', 'upd') or (guide.live(n) and guide.is_linked(n.tid))) order by f.at desc limit 30) q), '[]'::jsonb),
    'due', case when s then (select count(*) from guide.note n where n.st = 'active' and (n.review <= (now() at time zone 'Asia/Riyadh')::date or n.ends < (now() at time zone 'Asia/Riyadh')::date)) end);
end $$;
create or replace function guide_open(p_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare n guide.note; m text := guide.me();
begin
  select * into n from guide.note where id = p_id;
  if m is null or not guide.is_on() or n.id is null or not guide.live(n) or not guide.is_linked(n.tid) then raise exception 'لا يوجد توجيه متاح لك' using errcode = '42501'; end if;
  update guide.notif set read_at = now() where to_id = m and note_id = n.id and read_at is null;
  perform guide.logit('read', n.id, n.tid);
  return jsonb_build_object('id', n.id, 'tid', n.tid, 'name', n.name, 'tips', n.tips, 'extra', n.extra, 'ends', n.ends,
    'seen', exists (select 1 from guide.seen z where z.note_id = n.id and z.gver = n.gver and z.who = m));
end $$;
create or replace function guide_ack(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare n guide.note;
begin
  select * into n from guide.note where id = p_id;
  if guide.me() is null or not guide.is_on() or n.id is null or not guide.live(n) or not guide.is_linked(n.tid) then raise exception 'لا يوجد توجيه متاح لك' using errcode = '42501'; end if;
  insert into guide.seen (note_id, gver, who) values (n.id, n.gver, guide.me()) on conflict do nothing;
  if found then perform guide.logit('ack', n.id, n.tid); end if;
end $$;
create or replace function guide_notif_read(p_id bigint) returns void language sql security definer set search_path = public as $$
  update guide.notif set read_at = now() where id = p_id and to_id = guide.me() and read_at is null
$$;

-- ---------- مشرف الوحدة ----------
create or replace function guide_board() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c guide.cfg;
begin
  perform guide.need_sup(); select * into c from guide.cfg where id = 1;
  return jsonb_build_object('detail', c.detail, 'max', (select ends from term where status = 'active'), 'today', (now() at time zone 'Asia/Riyadh')::date,
    'notifs', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'at', f.at) order by f.at desc) from guide.notif f where f.to_id = guide.me() and f.read_at is null and f.kind not in ('new', 'upd', 'end')), '[]'::jsonb),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'tid', n.tid, 'name', n.name, 'tips', n.tips, 'extra', n.extra, 'starts', n.starts, 'ends', n.ends, 'review', n.review, 'st', n.st, 'by', n.by_name,
        'upd', n.upd_at, 'why', n.close_why, 'closed', n.closed_at,
        'to', case when n.st = 'active' then (select coalesce(jsonb_agg(jsonb_build_object('name', l.name, 'adv', l.adv, 'seen', exists (select 1 from guide.seen z where z.note_id = n.id and z.gver = n.gver and z.who = l.who)) order by l.name), '[]'::jsonb) from guide.linked(n.tid) l) else '[]'::jsonb end,
        'noadv', n.st = 'active' and not exists (select 1 from guide.linked(n.tid) l where l.adv)) order by n.st, n.upd_at desc)
      from (select * from guide.note order by st, upd_at desc limit 300) n), '[]'::jsonb));
end $$;
create or replace function guide_find(p_q text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare q text := btrim(translate(coalesce(p_q, ''), '٠١٢٣٤٥٦٧٨٩%_\', '0123456789'));
begin
  perform guide.need_sup();
  if length(q) < 3 then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'secs', x.secs, 'adv', (select l.name from guide.linked(x.id) l where l.adv limit 1),
      'n', (select count(*) from guide.linked(x.id)), 'note', (select max(o.id) from guide.note o where o.tid = x.id and o.st = 'active')) order by x.name) from (
    select r->>'id' id, max(r->>'name') name, array_agg(distinct s.id) secs
    from doc s, jsonb_array_elements(s.data->'rows') r
    where s.col = 'sections' and (r->>'id' like q || '%' or translate(r->>'name', 'أإآىة', 'ااايه') like '%' || translate(q, 'أإآىة', 'ااايه') || '%')
    group by 1 order by 2 limit 20) x), '[]'::jsonb);
end $$;
create or replace function guide_note(p_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare n guide.note; d boolean;
begin
  perform guide.need_sup(); select * into n from guide.note where id = p_id;
  if n.id is null then raise exception 'الملاحظة غير موجودة'; end if;
  select detail into d from guide.cfg where id = 1;
  perform guide.logit('view', n.id, n.tid);
  return to_jsonb(n) - 'key' || case when d then '{}'::jsonb else jsonb_build_object('cat', null, 'detail', null) end;
end $$;
create or replace function guide_save(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare n guide.note; o guide.note; c guide.cfg; t term; nm text; me text; k int := 0; ch boolean; td date := (now() at time zone 'Asia/Riyadh')::date;
begin
  perform guide.need_sup(); select * into c from guide.cfg where id = 1; select * into t from term where status = 'active';
  select name into me from app_user where id = auth.uid();
  if nullif(p->>'id', '') is not null then
    select * into o from guide.note where id = (p->>'id')::bigint for update;
    if o.id is null then raise exception 'الملاحظة غير موجودة'; end if;
    if o.st <> 'active' then raise exception 'الملاحظة مغلقة ولا تُعدَّل'; end if;
    if o.ver <> coalesce((p->>'ver')::int, 0) then raise exception 'عدّل مشرف آخر هذه الملاحظة. افتحها من جديد ثم عدّل.'; end if;
    n := o;
  else
    select * into o from guide.note where key = p->>'key';
    if o.id is not null then perform 1; return jsonb_build_object('id', o.id, 'sent', 0, 'dup', true); end if;
    if length(coalesce(p->>'key', '')) < 8 then raise exception 'طلب غير مكتمل'; end if;
    n.tid := p->>'tid';
    select max(r->>'name') into nm from doc s, jsonb_array_elements(s.data->'rows') r where s.col = 'sections' and r->>'id' = n.tid;
    if nm is null then raise exception 'المتدرب غير موجود في شعب الفصل الحالي'; end if;
    if exists (select 1 from guide.note x where x.tid = n.tid and x.st = 'active') then raise exception 'لهذا المتدرب ملاحظة نشطة. حدّثها أو أغلقها أولاً.'; end if;
    n.name := nm;
  end if;
  n.tips := coalesce((select array_agg(distinct left(btrim(v), 120)) from jsonb_array_elements_text(coalesce(p->'tips', '[]'::jsonb)) v where btrim(v) <> ''), '{}');
  n.extra := btrim(coalesce(p->>'extra', ''));
  n.starts := (p->>'starts')::date; n.ends := (p->>'ends')::date; n.review := nullif(p->>'review', '')::date;
  n.basis := p->>'basis'; n.basis_ref := btrim(coalesce(p->>'basisRef', ''));
  if cardinality(n.tips) = 0 and n.extra = '' then raise exception 'اختر توجيهاً عملياً واحداً على الأقل أو اكتبه'; end if;
  if cardinality(n.tips) > 8 then raise exception 'اختر 8 توجيهات على الأكثر'; end if;
  if length(n.extra) > 200 then raise exception 'الإضافة 200 حرف على الأكثر'; end if;
  if coalesce((p->>'clean')::boolean, false) is not true then raise exception 'أكّد أن التوجيه لا يذكر سبباً ولا تشخيصاً ولا ظرفاً خاصاً'; end if;
  if n.starts is null or n.ends is null then raise exception 'حدد تاريخي البدء والانتهاء'; end if;
  if n.ends < n.starts or n.ends < td then raise exception 'تاريخ الانتهاء يسبق تاريخ البدء أو اليوم'; end if;
  if n.ends > coalesce(t.ends, td + 180) and n.ends is distinct from o.ends then raise exception 'تاريخ الانتهاء بعد نهاية الفصل التدريبي'; end if;
  if n.review is not null and (n.review < n.starts or n.review > n.ends) then raise exception 'موعد المراجعة خارج مدة الملاحظة'; end if;
  if n.basis is null or n.basis not in ('consent', 'legal') then raise exception 'حدد أساس التسجيل'; end if;
  if n.basis = 'legal' and length(n.basis_ref) < 5 then raise exception 'اكتب مرجع الأساس النظامي'; end if;
  if length(n.basis_ref) > 200 then raise exception 'مرجع الأساس 200 حرف على الأكثر'; end if;
  if c.detail then
    n.cat := nullif(p->>'cat', ''); n.detail := nullif(btrim(coalesce(p->>'detail', '')), '');
    if n.cat is not null and n.cat not in ('social', 'family', 'money', 'health', 'psych', 'other') then raise exception 'تصنيف غير معروف'; end if;
    if length(n.detail) > 500 then raise exception 'الوصف 500 حرف على الأكثر'; end if;
  elsif nullif(p->>'cat', '') is not null or nullif(btrim(coalesce(p->>'detail', '')), '') is not null then
    raise exception 'تسجيل التصنيف والتفاصيل مغلق حتى يُسجَّل اعتماد الجهة المختصة' using errcode = '42501';
  end if;
  if o.id is null then
    insert into guide.note (key, term, tid, name, tips, extra, starts, ends, review, basis, basis_ref, cat, detail, by_name, upd_name)
    values (p->>'key', t.id, n.tid, n.name, n.tips, n.extra, n.starts, n.ends, n.review, n.basis, n.basis_ref, n.cat, n.detail, me, me) returning * into n;
    perform guide.logit('add', n.id, n.tid);
    if coalesce((p->>'tell')::boolean, true) then k := guide.tell(n.id, n.tid, 'new'); end if;
  else
    ch := (n.tips, n.extra, n.starts, n.ends) is distinct from (o.tips, o.extra, o.starts, o.ends);
    insert into guide.hist (note_id, ver, by_name, row) values (o.id, o.ver, o.upd_name, to_jsonb(o) - 'key');
    update guide.note set tips = n.tips, extra = n.extra, starts = n.starts, ends = n.ends, review = n.review, basis = n.basis, basis_ref = n.basis_ref, cat = n.cat, detail = n.detail,
      ver = o.ver + 1, gver = o.gver + (case when ch then 1 else 0 end), upd_name = me, upd_at = now() where id = o.id;
    perform guide.logit('edit', o.id, o.tid, case when ch then 'التوجيه' else 'بيانات المتابعة' end);
    if ch and coalesce((p->>'tell')::boolean, true) then k := guide.tell(o.id, o.tid, 'upd'); end if;
  end if;
  return jsonb_build_object('id', n.id, 'sent', k);
exception when invalid_datetime_format or datetime_field_overflow or invalid_text_representation then raise exception 'تاريخ أو قيمة غير صحيحة';
end $$;
create or replace function guide_close(p_id bigint, p_why text) returns void language plpgsql security definer set search_path = public as $$
declare n guide.note; w text := left(btrim(coalesce(p_why, '')), 200);
begin
  perform guide.need_sup(); select * into n from guide.note where id = p_id for update;
  if n.id is null then raise exception 'الملاحظة غير موجودة'; end if;
  if n.st = 'closed' then return; end if;
  if length(w) < 3 then raise exception 'اكتب سبب الإغلاق باختصار'; end if;
  update guide.note set st = 'closed', close_why = w, closed_at = now(), closed_by = (select name from app_user where id = auth.uid()), upd_at = now() where id = p_id;
  if guide.live(n) then perform guide.tell(n.id, n.tid, 'end'); else update guide.notif set read_at = now() where note_id = n.id and read_at is null; end if;
  perform guide.logit('close', n.id, n.tid);
end $$;

-- ---------- السجل: كامل للمشرف، وبلا متدرب ولا رقم ملاحظة لمسؤول المنصة ----------
create or replace function guide_logs(p_limit int default 200) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s boolean := guide.me() is not null and guide.sup_id(guide.me()); a boolean := coalesce(me_role(), '') = 'admin';
begin
  if not s and not a then raise exception 'السجل لمشرفي الوحدة ومسؤول المنصة' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('at', l.at, 'by', l.by_name, 'act', l.act) || case when s then jsonb_build_object('note', l.note_id, 'tid', l.tid, 'det', l.det)
      when l.act in ('grant', 'revoke', 'cfg') then jsonb_build_object('det', l.det) else '{}'::jsonb end order by l.id desc)
    from (select * from guide.log order by id desc limit least(greatest(coalesce(p_limit, 200), 1), 500)) l), '[]'::jsonb);
end $$;

-- ---------- مسؤول المنصة: الصفة والاعتماد والإيقاف (دون الملاحظات) ----------
create or replace function guide.need_admin() returns void language plpgsql stable security definer set search_path = public as $$
begin if coalesce(me_role(), '') <> 'admin' then raise exception 'لمسؤول المنصة وحده' using errcode = '42501'; end if; end $$;
create or replace function guide.tell_sup(p_kind text) returns void language sql security definer set search_path = public as $$
  insert into guide.notif (to_id, kind) select legacy_id, p_kind from app_user where active and guide.sup_id(legacy_id) and legacy_id is distinct from guide.me()
$$;
create or replace function guide_admin() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform guide.need_admin();
  return (select jsonb_build_object('on', c.on_, 'detail', c.detail, 'ref', c.ref, 'refDate', c.ref_date, 'org', c.ref_org, 'by', c.by_name, 'at', c.at) from guide.cfg c where id = 1)
    || jsonb_build_object('people', coalesce((select jsonb_agg(jsonb_build_object('id', legacy_id, 'name', name, 'role', role, 'on', guide.sup_id(legacy_id)) order by role, name) from app_user where active and role in ('guide', 'trainer')), '[]'::jsonb));
end $$;
create or replace function guide_member_set(p_id text, p_on boolean) returns void language plpgsql security definer set search_path = public as $$
declare u app_user%rowtype;
begin
  perform guide.need_admin(); select * into u from app_user where legacy_id = p_id;
  if u.id = auth.uid() then raise exception 'لا يمنح مسؤول المنصة هذه الصفة لنفسه' using errcode = '42501'; end if;
  if u.id is null or not u.active or u.role <> 'trainer' then raise exception 'تُمنح الصفة لحساب مدرب نشط، أو بحساب مستقل لمشرف الإرشاد'; end if;
  if p_on then insert into guide.member (legacy_id, by_name) values (p_id, (select name from app_user where id = auth.uid())) on conflict do nothing; else delete from guide.member where legacy_id = p_id; end if;
  if found then perform guide.logit(case when p_on then 'grant' else 'revoke' end, null, null, u.name); perform guide.tell_sup('member'); end if;
end $$;
create or replace function guide_cfg_set(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare c guide.cfg; d boolean; r text := btrim(coalesce(p->>'ref', '')); g text := btrim(coalesce(p->>'org', '')); nm text := (select name from app_user where id = auth.uid());
begin
  perform guide.need_admin(); select * into c from guide.cfg where id = 1 for update;
  if p ? 'on' and (p->>'on')::boolean is distinct from c.on_ then
    update guide.cfg set on_ = (p->>'on')::boolean, by_name = nm, at = now() where id = 1;
    perform guide.logit('cfg', null, null, case when (p->>'on')::boolean then 'تشغيل الملاحظات الإرشادية' else 'إيقاف الملاحظات الإرشادية' end); perform guide.tell_sup('cfg');
  end if;
  if p ? 'detail' and (p->>'detail')::boolean is distinct from c.detail then
    d := (p->>'detail')::boolean;
    if d and (length(r) < 3 or length(g) < 3 or nullif(p->>'refDate', '') is null) then raise exception 'سجّل رقم الاعتماد وتاريخه والجهة التي اعتمدته'; end if;
    if d then update guide.cfg set detail = true, ref = left(r, 120), ref_org = left(g, 160), ref_date = (p->>'refDate')::date, by_name = nm, at = now() where id = 1;
    else update guide.cfg set detail = false, by_name = nm, at = now() where id = 1; end if;
    perform guide.logit('cfg', null, null, case when d then 'فتح تسجيل التفاصيل: ' || left(r, 120) || ' — ' || left(g, 160) else 'إغلاق تسجيل التفاصيل' end); perform guide.tell_sup('cfg');
  end if;
end $$;
-- إنشاء حساب المشرف المستقل أو تعطيله أو تغيير دوره يُسجَّل ويُبلَّغ به المشرفون
create or replace function guide.on_role() returns trigger language plpgsql security definer set search_path = public as $$
declare a boolean := tg_op = 'UPDATE' and old.role = 'guide' and old.active; b boolean := new.role = 'guide' and new.active;
begin
  if a is distinct from b then perform guide.logit(case when b then 'grant' else 'revoke' end, null, null, new.name); perform guide.tell_sup('member'); end if;
  if tg_op = 'UPDATE' and old.role = 'trainer' and new.role <> 'trainer' then delete from guide.member where legacy_id = new.legacy_id; end if;
  return null;
end $$;
drop trigger if exists z_guide_role on app_user;
create trigger z_guide_role after insert or update of role, active on app_user for each row execute function guide.on_role();

-- ---------- حساب المشرف المستقل: الدخول وكلمة المرور (لا يصل إلى مخزن الوثائق) ----------
create or replace function guide_enter(p_fresh boolean default false) returns jsonb language plpgsql security definer set search_path = public as $$
declare u app_user%rowtype; d jsonb;
begin
  select * into u from app_user where id = auth.uid() and active and role = 'guide';
  if u.id is null or guide.me() is null then raise exception 'غير مصرح' using errcode = '42501'; end if;
  select data into d from doc where col = 'accounts' and id = u.legacy_id;
  if p_fresh then insert into doc (col, id, data) values ('logins', 'g' || replace(gen_random_uuid()::text, '-', ''), jsonb_build_object('at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'username', u.username, 'ok', true, 'note', 'دخول')); end if;
  return jsonb_build_object('name', u.name, 'username', u.username, 'must', coalesce((d->>'mustChange')::boolean, false));
end $$;
create or replace function guide_pw(p_salt text, p_iter int, p_hash text) returns void language plpgsql security definer set search_path = public as $$
declare u app_user%rowtype;
begin
  select * into u from app_user where id = auth.uid() and active and role = 'guide';
  if u.id is null or guide.me() is null then raise exception 'غير مصرح' using errcode = '42501'; end if;
  if p_salt !~ '^[0-9a-f]{32}$' or p_hash !~ '^[0-9a-f]{64}$' or p_iter < 100000 then raise exception 'طلب غير صحيح'; end if;
  update doc set data = data || jsonb_build_object('salt', p_salt, 'iter', p_iter, 'hash', p_hash, 'mustChange', false) where col = 'accounts' and id = u.legacy_id;
end $$;

-- ---------- الحفظ والحذف: تُحذف التفاصيل بنهاية الفصل التالي للإغلاق، أو بعد سنة ----------
create or replace function guide.daily() returns void language plpgsql security definer set search_path = public as $$
declare r record; k int := 0; td date := (now() at time zone 'Asia/Riyadh')::date;
begin
  for r in select n.id, n.tid from guide.note n where n.purged_at is null and (n.st = 'closed' or n.ends < td)
      and (coalesce((n.closed_at at time zone 'Asia/Riyadh')::date, n.ends) < td - 365
        or exists (select 1 from term t where t.starts > coalesce((n.closed_at at time zone 'Asia/Riyadh')::date, n.ends) and t.ends < td)) loop
    update guide.note set cat = null, detail = null, tips = '{}', extra = '', basis_ref = '', close_why = null, name = '', st = 'closed', purged_at = now() where id = r.id;
    delete from guide.hist where note_id = r.id;
    perform guide.logit('purge', r.id, r.tid); k := k + 1;
  end loop;
  delete from guide.notif where at < now() - interval '180 days';
  if k > 0 then delete from guide.bak; else delete from guide.bak where day < td - 14; end if;
  insert into guide.bak (day, data) select td, jsonb_build_object('note', (select coalesce(jsonb_agg(to_jsonb(n)), '[]') from guide.note n), 'hist', (select coalesce(jsonb_agg(to_jsonb(h)), '[]') from guide.hist h),
    'member', (select coalesce(jsonb_agg(to_jsonb(m)), '[]') from guide.member m)) on conflict (day) do update set data = excluded.data;
end $$;
do $$ begin if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.schedule('haader-guide-daily', '25 0 * * *', 'select guide.daily()'); end if; end $$;

revoke all on all functions in schema guide from public, anon, authenticated;
revoke all on function guide_me(), guide_open(bigint), guide_ack(bigint), guide_notif_read(bigint), guide_board(), guide_find(text), guide_note(bigint), guide_save(jsonb), guide_close(bigint, text),
  guide_logs(int), guide_admin(), guide_member_set(text, boolean), guide_cfg_set(jsonb), guide_enter(boolean), guide_pw(text, int, text) from public, anon;
grant execute on function guide_me(), guide_open(bigint), guide_ack(bigint), guide_notif_read(bigint), guide_board(), guide_find(text), guide_note(bigint), guide_save(jsonb), guide_close(bigint, text),
  guide_logs(int), guide_admin(), guide_member_set(text, boolean), guide_cfg_set(jsonb), guide_enter(boolean), guide_pw(text, int, text) to authenticated;
