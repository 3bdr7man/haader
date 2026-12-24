-- إغلاق حسابات المتدربين تلقائياً بنهاية الفصل، وإعادة تفعيلها عند التسجيل في فصل جديد. التراجع: rollback/38_termclose.sql
-- لا تاريخ مثبت هنا: كل المواعيد من جدول term ومن إعدادات term_close القابلة للتعديل، بتوقيت الرياض. لا يُحذف حساب ولا بيان.
-- المدربون والمسؤولون والمشرفون خارج النطاق: العمل على trainee_account وحده.
create table if not exists term_close (
  term text primary key, work_end date, close_on date, days int[] not null default '{7,3,1}', auto boolean not null default true,
  done_at timestamptz, updated_at timestamptz not null default now(), updated_by uuid);
create table if not exists term_close_run (
  id bigint generated always as identity primary key, term text not null, kind text not null check (kind in ('close', 'undo', 'reopen', 'one')), src text not null default 'auto',
  at timestamptz not null default now(), by_uid uuid, by_name text not null default 'النظام', reason text, n int not null default 0, rep jsonb not null default '{}'::jsonb, items jsonb not null default '[]'::jsonb, undone_at timestamptz);
create index if not exists term_close_run_term on term_close_run (term, at desc);
alter table term_close enable row level security; alter table term_close_run enable row level security;
revoke all on term_close, term_close_run from public, anon, authenticated;
alter table trainee_account add column if not exists closed_term text, add column if not exists closed_at timestamptz, add column if not exists closed_prev text, add column if not exists close_keep text;
create index if not exists trainee_account_closed on trainee_account (closed_term) where closed_term is not null;

-- أي تفعيل للحساب، ولو من شاشة الحسابات، يزيل علامة الإغلاق معه
create or replace function term_close_mark() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_table_name = 'doc' then
    if new.data ? 'closed' and coalesce(new.data->>'st', '') <> 'disabled' then new.data := new.data - 'closed'; end if;
  elsif new.st <> 'disabled' then new.closed_term := null; new.closed_at := null; new.closed_prev := null; end if;
  return new;
end $$;
drop trigger if exists b1_term_close_mark on doc;
create trigger b1_term_close_mark before insert or update on doc for each row when (new.col = 'tacc') execute function term_close_mark();
drop trigger if exists term_close_mark on trainee_account;
create trigger term_close_mark before update on trainee_account for each row when (old.closed_term is not null) execute function term_close_mark();

create or replace function term_after(p_a text, p_b text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select (a.year_id, a.seq) > (b.year_id, b.seq) from term a, term b where a.id = p_a and b.id = p_b), false) $$;

-- المتدربون المسجلون في شعب فصل لاحق للفصل المذكور (من خرج من الشعبة لا يُحسب)
create or replace function term_next_ids(p_term text) returns table (tid text, term text) language sql stable security definer set search_path = public as $$
  select distinct on (x.tid) x.tid, x.term from (
    select r->>'id' tid, coalesce(d.term, term_active_id()) term from doc d, lateral jsonb_array_elements(case when jsonb_typeof(d.data->'rows') = 'array' then d.data->'rows' else '[]' end) r where d.col = 'sections' and coalesce(r->>'name', '') not like '%تم سحبه%'
    union all
    select r->>'id', d.term from doc_term d, lateral jsonb_array_elements(case when jsonb_typeof(d.data->'rows') = 'array' then d.data->'rows' else '[]' end) r where d.col = 'sections' and coalesce(r->>'name', '') not like '%تم سحبه%') x
  where term_after(x.term, p_term) order by x.tid, x.term $$;

-- موعد الإغلاق الفعلي: لا يسبق أبداً اليوم التالي لنهاية الفصل، ولو مُدّد الفصل بعد حفظ الموعد
create or replace function term_close_date(p_term text) returns date language sql stable security definer set search_path = public as $$
  select greatest(t.ends + 1, c.work_end + 1, c.close_on) from term t left join term_close c on c.term = t.id where t.id = p_term and t.ends is not null $$;

create or replace function term_dt(p_d date) returns text language sql stable security definer set search_path = public as $$
  select case when p_d is null then '' else hijri_of(p_d) || 'هـ الموافق ' || to_char(p_d, 'YYYY/MM/DD') || 'م' end $$;

create or replace function term_close_admins(p_body text, p_key text) returns void language sql security definer set search_path = public as $$
  select svc_notify('s', d.id, 'term', null, null, p_body, p_key) from doc d where d.col = 'accounts' and d.data->>'role' = 'admin' and coalesce((d.data->>'active')::boolean, true) $$;

-- الإغلاق: حالة الحساب «معطّل» مع علامة الفصل، فيُمنع الدخول وتنتهي الجلسات من المسار نفسه الذي يستخدمه التعطيل اليدوي
create or replace function term_close_exec(p_term text, p_src text, p_reason text, p_dry boolean default false) returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare t term; a record; k jsonb; its jsonb := '[]'; bad jsonb := '[]'; n int := 0; rid bigint; at timestamptz := now(); old_sys text := coalesce(current_setting('haader.sys', true), ''); nm text; sess int;
begin
  select * into t from term where id = p_term; if not found then raise exception 'الفصل غير موجود'; end if;
  select jsonb_build_object('total', count(*), 'manual', count(*) filter (where x.st = 'disabled' and x.closed_term is null), 'already', count(*) filter (where x.closed_term is not null),
      'next', count(*) filter (where x.st <> 'disabled' and x.nx is not null), 'keep', count(*) filter (where x.st <> 'disabled' and x.nx is null and x.close_keep = p_term),
      'todo', count(*) filter (where x.st <> 'disabled' and x.nx is null and x.close_keep is distinct from p_term), 'sessions', (select count(*) from auth.sessions s join trainee_account z on z.user_id = s.user_id where z.st <> 'disabled'))
    into k from (select y.*, q.term nx from trainee_account y left join term_next_ids(p_term) q on q.tid = y.trainee_id) x;
  if p_dry then return k; end if;
  if to_regprocedure('haader_backup.take(text,text)') is not null then perform haader_backup.take('before_term_change', 'قبل إغلاق حسابات ' || p_term); end if;
  perform set_config('haader.sys', '1', true);
  for a in select y.* from trainee_account y left join term_next_ids(p_term) q on q.tid = y.trainee_id
      where y.st <> 'disabled' and q.tid is null and y.close_keep is distinct from p_term order by y.trainee_id for update of y loop
    begin
      update doc set data = data || jsonb_build_object('st', 'disabled', 'closed', jsonb_build_object('term', p_term, 'name', t.name, 'at', to_char(at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))) where col = 'tacc' and id = a.trainee_id;
      if not found then raise exception 'لا وثيقة للحساب'; end if;
      update trainee_account set closed_term = p_term, closed_at = at, closed_prev = a.st where trainee_id = a.trainee_id and st = 'disabled';
      if not found then raise exception 'لم تتغير حالة الحساب'; end if;
      n := n + 1; its := its || jsonb_build_array(jsonb_build_object('id', a.trainee_id, 'prev', a.st));
    exception when others then bad := bad || jsonb_build_array(jsonb_build_object('id', a.trainee_id, 'err', left(sqlerrm, 160))); end;
  end loop;
  perform set_config('haader.sys', old_sys, true);
  select name into nm from app_user where id = auth.uid();
  -- التحقق من الحالة الفعلية، لا من عدد المحاولات
  select count(*) into sess from auth.sessions s join trainee_account z on z.user_id = s.user_id where z.closed_term = p_term;
  k := k || jsonb_build_object('closed', n, 'failed', bad, 'verified', (select count(*) from trainee_account z join auth.users u on u.id = z.user_id where z.closed_term = p_term and z.closed_at = at and z.st = 'disabled' and u.banned_until > now()), 'sessions_left', sess);
  insert into term_close_run (term, kind, src, at, by_uid, by_name, reason, n, rep, items) values (p_term, 'close', p_src, at, auth.uid(), coalesce(nm, 'النظام'), p_reason, n, k, its) returning id into rid;
  insert into term_close (term, done_at) values (p_term, at) on conflict (term) do update set done_at = excluded.done_at;
  perform term_logit(p_term, 'accounts-close', k || jsonb_build_object('run', rid, 'src', p_src));
  perform term_close_admins('أُغلق ' || n || ' حساب متدرب بنهاية ' || t.name || '. بقي مفتوحاً: ' || (k->>'next') || ' مسجلون في فصل لاحق، و' || (k->>'keep') || ' مستثنون.' || case when jsonb_array_length(bad) > 0 then ' تعذر إغلاق ' || jsonb_array_length(bad) || '، راجع التقرير.' else '' end || ' البيانات محفوظة كلها.', 'tcr-' || rid);
  return k || jsonb_build_object('run', rid);
end $$;

-- إعادة التفعيل: للحسابات المغلقة بنهاية الفصل وحدها، وتعود إلى حالتها السابقة. المعطل يدوياً لا يُمس.
create or replace function term_reopen_ids(p_ids text[], p_kind text, p_src text, p_reason text, p_keep text default null) returns int language plpgsql security definer set search_path = public, auth as $$
declare a record; n int := 0; its jsonb := '[]'; at timestamptz := now(); old_sys text := coalesce(current_setting('haader.sys', true), ''); nm text; tm text;
begin
  perform set_config('haader.sys', '1', true);
  for a in select * from trainee_account where trainee_id = any(p_ids) and closed_term is not null and st = 'disabled' order by trainee_id for update loop
    update doc set data = (data - 'closed') || jsonb_build_object('st', coalesce(a.closed_prev, 'active')) where col = 'tacc' and id = a.trainee_id;
    update trainee_account set st = coalesce(a.closed_prev, 'active'), closed_term = null, closed_at = null, closed_prev = null, close_keep = coalesce(p_keep, close_keep) where trainee_id = a.trainee_id;
    n := n + 1; tm := a.closed_term; its := its || jsonb_build_array(jsonb_build_object('id', a.trainee_id, 'from', a.closed_term));
    perform svc_notify('t', a.trainee_id, 'term', null, null, 'أُعيد تفعيل حسابك. بياناتك وسجلاتك السابقة محفوظة كما كانت.', 'tco-' || a.trainee_id || '-' || extract(epoch from a.closed_at)::bigint);
  end loop;
  perform set_config('haader.sys', old_sys, true);
  if n > 0 then
    select name into nm from app_user where id = auth.uid();
    insert into term_close_run (term, kind, src, at, by_uid, by_name, reason, n, items) values (tm, p_kind, p_src, at, auth.uid(), coalesce(nm, 'النظام'), p_reason, n, its);
    perform term_logit(tm, 'accounts-' || p_kind, jsonb_build_object('n', n, 'reason', p_reason, 'src', p_src));
  end if;
  return n;
end $$;

create or replace function term_reopen_sweep(p_src text default 'auto') returns int language sql security definer set search_path = public as $$
  select coalesce(sum(term_reopen_ids(z.ids, 'reopen', p_src, 'مسجل في ' || z.term)), 0)::int from (
    select q.term, array_agg(a.trainee_id) ids from (select distinct closed_term c from trainee_account where closed_term is not null) s cross join lateral term_next_ids(s.c) q join trainee_account a on a.trainee_id = q.tid and a.closed_term = s.c group by q.term) z $$;

create or replace function term_reopen_trg() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from trainee_account where closed_term is not null) then perform term_reopen_sweep('register'); end if;
  return null;
end $$;
drop trigger if exists z8_term_reopen on doc; create trigger z8_term_reopen after insert or update on doc for each row when (new.col = 'sections') execute function term_reopen_trg();
drop trigger if exists z8_term_reopen on doc_term; create trigger z8_term_reopen after insert or update on doc_term for each row when (new.col = 'sections') execute function term_reopen_trg();
drop trigger if exists z8_term_reopen on term; create trigger z8_term_reopen after update of status on term for each row when (new.status = 'active') execute function term_reopen_trg();

-- المهمة الدورية: إشعارات قبل الموعد، ثم الإغلاق مرة واحدة، ثم إعادة تفعيل من سُجّل. تكرارها لا يكرر أثراً.
create or replace function term_close_tick() returns jsonb language plpgsql security definer set search_path = public as $$
declare t record; d date := riyadh_today(); left_ int; b int; n int := 0; r jsonb := '[]'; c date; m int; ids text[];
begin
  perform pg_advisory_xact_lock(hashtext('haader.term_close'));
  for t in select x.*, coalesce(z.days, '{7,3,1}') days, z.done_at from term x left join term_close z on z.term = x.id
      where x.status in ('active', 'closed') and x.ends is not null and coalesce(z.auto, true) and z.done_at is null and x.ends >= d - 120 order by x.year_id, x.seq loop
    c := term_close_date(t.id); left_ := c - d;
    if left_ <= 0 then r := r || jsonb_build_array(term_close_exec(t.id, 'auto', 'نهاية الفصل بحسب التقويم')); continue; end if;
    select min(x) into b from unnest(t.days) x where x >= left_;
    if b is null then continue; end if;
    select coalesce(array_agg(a.trainee_id), '{}') into ids from trainee_account a left join term_next_ids(t.id) q on q.tid = a.trainee_id
      where a.st <> 'disabled' and q.tid is null and a.close_keep is distinct from t.id and not exists (select 1 from svc_notif s where s.to_kind = 't' and s.to_id = a.trainee_id and s.key = 'tcn-' || t.id || '-' || c || '-' || b);
    m := cardinality(ids);
    perform svc_notify('t', x, 'term', null, null, 'ينتهي ' || t.name || ' يوم ' || term_dt(t.ends) || '، ويُغلق حسابك ' || case when left_ = 1 then 'غداً' else 'يوم ' || term_dt(c) end || '. تبقى بياناتك محفوظة، ويعود الحساب تلقائياً عند تسجيلك في الفصل القادم.', 'tcn-' || t.id || '-' || c || '-' || b) from unnest(ids) x;
    if m > 0 then perform term_close_admins('تُغلق حسابات المتدربين تلقائياً يوم ' || term_dt(c) || ' (' || t.name || '). أُشعر ' || m || ' متدرباً. يمكن تعديل الموعد أو إيقافه من مركز الأمان والحسابات.', 'tcn-' || t.id || '-' || c || '-' || b); end if;
    n := n + m;
  end loop;
  return jsonb_build_object('notified', n, 'closed', r, 'reopened', term_reopen_sweep('auto'));
end $$;

-- ===== واجهة المسؤول =====
create or replace function term_close_state() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform term_need_admin();
  return jsonb_build_object('today', riyadh_today(), 'today_h', hijri_of(riyadh_today()), 'closed', (select count(*) from trainee_account where closed_term is not null),
    'cron', case when to_regclass('cron.job') is null then null else true end,
    'terms', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'year', t.year_id, 'status', t.status, 'starts', t.starts, 'ends', t.ends, 'starts_h', t.starts_h, 'ends_h', t.ends_h,
        'work_end', c.work_end, 'work_end_h', hijri_of(c.work_end), 'close_on', c.close_on, 'eff', term_close_date(t.id), 'eff_h', hijri_of(term_close_date(t.id)), 'days', coalesce(c.days, '{7,3,1}'), 'auto', coalesce(c.auto, true), 'done_at', c.done_at,
        'next', (select jsonb_build_object('id', x.id, 'name', x.name, 'starts', x.starts, 'starts_h', x.starts_h) from term x where (x.year_id, x.seq) > (t.year_id, t.seq) and x.starts is not null order by x.year_id, x.seq limit 1),
        'plan', case when t.status = 'active' then term_close_exec(t.id, 'dry', null, true) end) order by t.year_id, t.seq), '[]'::jsonb) from term t left join term_close c on c.term = t.id where t.status <> 'archived'),
    'runs', (select coalesce(jsonb_agg(to_jsonb(r) - 'items' - 'by_uid' order by r.id desc), '[]'::jsonb) from (select * from term_close_run order by id desc limit 60) r));
end $$;

create or replace function term_close_save(p_term text, p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare t term; w date; c date; ds int[]; o jsonb;
begin
  perform term_need_admin(); select * into t from term where id = p_term; if not found then raise exception 'الفصل غير موجود'; end if;
  if t.ends is null then raise exception 'حدد تاريخ نهاية الفصل أولاً' using errcode = 'P0001'; end if;
  w := coalesce(greg_of(nullif(p->>'work_end_h', '')), nullif(p->>'work_end', '')::date); c := coalesce(greg_of(nullif(p->>'close_on_h', '')), nullif(p->>'close_on', '')::date);
  if w is not null and w < t.ends then raise exception 'نهاية الدوام لا تسبق نهاية الفصل' using errcode = 'P0001'; end if;
  if c is not null and c <= greatest(t.ends, w) then raise exception 'موعد الإغلاق يكون بعد نهاية الفصل ونهاية الدوام' using errcode = 'P0001'; end if;
  select array_agg(distinct x order by x desc) into ds from (select v::int x from jsonb_array_elements_text(coalesce(p->'days', '[7,3,1]')) v) z where x between 1 and 60;
  select to_jsonb(x) into o from term_close x where x.term = p_term;
  insert into term_close as k (term, work_end, close_on, days, auto, updated_at, updated_by) values (p_term, w, c, coalesce(ds, '{}'), coalesce((p->>'auto')::boolean, true), now(), auth.uid())
    on conflict (term) do update set work_end = excluded.work_end, close_on = excluded.close_on, days = excluded.days, auto = excluded.auto, updated_at = now(), updated_by = auth.uid(),
      done_at = case when excluded.auto and not k.auto then null else k.done_at end;
  perform term_logit(p_term, 'close-config', jsonb_build_object('before', o, 'after', p)); return term_close_state();
end $$;

create or replace function term_close_now(p_term text, p_reason text) returns jsonb language plpgsql security definer set search_path = public as $$
declare t term;
begin
  perform term_need_admin(); perform pg_advisory_xact_lock(hashtext('haader.term_close'));
  if length(btrim(coalesce(p_reason, ''))) < 4 then raise exception 'اكتب سبب الإغلاق اليدوي' using errcode = 'P0001'; end if;
  select * into t from term where id = p_term; if not found then raise exception 'الفصل غير موجود'; end if;
  if t.status not in ('active', 'closed') or t.ends is null or riyadh_today() <= t.ends then raise exception 'لا تُغلق الحسابات قبل انتهاء الفصل' using errcode = 'P0001'; end if;
  perform term_close_exec(p_term, 'manual', btrim(p_reason)); return term_close_state();
end $$;

-- التراجع الموثق: يعيد كل من أغلقته العملية ولم يُعَد بعد، ويوقف الإغلاق الآلي لهذا الفصل حتى يعيد المسؤول تشغيله
create or replace function term_close_undo(p_run bigint, p_reason text) returns jsonb language plpgsql security definer set search_path = public as $$
declare r term_close_run; n int;
begin
  perform term_need_admin(); perform pg_advisory_xact_lock(hashtext('haader.term_close'));
  if length(btrim(coalesce(p_reason, ''))) < 4 then raise exception 'اكتب سبب التراجع' using errcode = 'P0001'; end if;
  select * into r from term_close_run where id = p_run and kind = 'close' for update; if not found then raise exception 'عملية الإغلاق غير موجودة'; end if;
  if r.undone_at is not null then raise exception 'جرى التراجع عن هذه العملية من قبل' using errcode = 'P0001'; end if;
  n := term_reopen_ids((select array_agg(a.trainee_id) from jsonb_array_elements(r.items) x join trainee_account a on a.trainee_id = x->>'id' and a.closed_term = r.term and a.closed_at = r.at), 'undo', 'manual', btrim(p_reason));
  update term_close_run set undone_at = now() where id = p_run;
  update term_close set auto = false, done_at = null, updated_at = now(), updated_by = auth.uid() where term = r.term;
  return term_close_state() || jsonb_build_object('reopened', n);
end $$;

create or replace function term_close_reopen(p_tid text, p_reason text) returns jsonb language plpgsql security definer set search_path = public as $$
declare a trainee_account;
begin
  perform term_need_admin();
  if length(btrim(coalesce(p_reason, ''))) < 4 then raise exception 'اكتب سبب إعادة التفعيل' using errcode = 'P0001'; end if;
  select * into a from trainee_account where trainee_id = p_tid; if a.closed_term is null then raise exception 'هذا الحساب ليس مغلقاً بنهاية فصل' using errcode = 'P0001'; end if;
  perform term_reopen_ids(array[p_tid], 'one', 'manual', btrim(p_reason), a.closed_term); return term_close_state();
end $$;

create or replace function term_close_list(p_run bigint default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform term_need_admin();
  if p_run is null then return (select coalesce(jsonb_agg(jsonb_build_object('id', a.trainee_id, 'name', acct_name(a.trainee_id), 'term', a.closed_term, 'at', a.closed_at) order by a.trainee_id), '[]'::jsonb) from trainee_account a where a.closed_term is not null); end if;
  return (select coalesce(jsonb_agg(x || jsonb_build_object('name', acct_name(x->>'id'), 'now', (select case when a.closed_term is not null then 'closed' else a.st end from trainee_account a where a.trainee_id = x->>'id')) order by x->>'id'), '[]'::jsonb) from term_close_run r, jsonb_array_elements(r.items) x where r.id = p_run);
end $$;

-- بطاقة الحساب تفرّق بين المغلق بنهاية الفصل والمعطل يدوياً
CREATE OR REPLACE FUNCTION public.acct_card(p_id text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object('id', p_id, 'name', acct_name(p_id), 'user', case when a.trainee_id is null then null else a.username end,
    'email', acct_mask_mail(coalesce(nullif(t.email, ''), p_id || '@tvtc.edu.sa')), 'tel', acct_mask_tel(t.mobile),
    'st', case when a.trainee_id is null then 'none' when a.st = 'disabled' then 'disabled' when a.last_login is null then 'never' else 'active' end,
    'closed', a.closed_term, 'closed_at', a.closed_at, 'temp', coalesce(a.temp, false), 'temp_exp', a.temp_exp, 'temp_dead', coalesce(a.temp and a.temp_exp < now(), false),
    'made', d.data->'made'->>'at', 'first', a.first_login, 'last', a.last_login, 'pw_at', d.data->>'pwAt',
    'recovery', exists (select 1 from trainee_recovery x where x.trainee_id = p_id), 'secs', acct_secs(p_id), 'can', acct_can(p_id),
    'open', (select r.id from pw_reset r where r.kind = 'trainee' and r.ref = p_id and r.status in ('new', 'link') order by r.at desc limit 1))
  from (select 1) one left join trainee_account a on a.trainee_id = p_id left join trainee t on t.id = p_id
    left join doc d on d.col = 'tacc' and d.id = p_id $function$;

-- الإشعار النهائي في صفحة الدخول: لمن أُغلق حسابه بنهاية الفصل فقط
create or replace function login_closed(p_user text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('term', t.name, 'next', (select term_dt(x.starts) from term x where (x.year_id, x.seq) > (t.year_id, t.seq) and x.starts >= riyadh_today() order by x.starts limit 1))
  from trainee_account a join term t on t.id = a.closed_term where a.username = lower(btrim(coalesce(p_user, ''))) and a.st = 'disabled' $$;

do $$ declare f text; begin
  foreach f in array array['term_close_mark()', 'term_after(text,text)', 'term_next_ids(text)', 'term_close_date(text)', 'term_dt(date)', 'term_close_admins(text,text)', 'term_close_exec(text,text,text,boolean)', 'term_reopen_ids(text[],text,text,text,text)', 'term_reopen_sweep(text)', 'term_reopen_trg()', 'term_close_tick()'] loop
    execute 'revoke execute on function ' || f || ' from public, anon, authenticated'; end loop;
  foreach f in array array['term_close_state()', 'term_close_save(text,jsonb)', 'term_close_now(text,text)', 'term_close_undo(bigint,text)', 'term_close_reopen(text,text)', 'term_close_list(bigint)'] loop
    execute 'revoke execute on function ' || f || ' from public, anon'; execute 'grant execute on function ' || f || ' to authenticated'; end loop;
end $$;
revoke execute on function login_closed(text) from public; grant execute on function login_closed(text) to anon, authenticated;
-- كل ساعة عند الدقيقة 5: أول تشغيل بعد منتصف الليل بتوقيت الرياض 00:05، والبقية احتياط إن فات أحدها
do $$ begin if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.schedule('haader-term-close', '5 * * * *', 'select public.term_close_tick()'); end if; end $$;
