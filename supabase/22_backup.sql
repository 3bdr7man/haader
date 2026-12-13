-- 22_backup.sql — النسخ الاحتياطي الدائم لمنصة حاضر
-- • نسخة تلقائية نهاية كل أسبوع تدريبي (الخميس 11 مساءً بتوقيت الرياض) ما دام هناك فصل نشط
--   وتقع ضمن أسابيعه (إن حُدد تاريخا بدايته ونهايته، وإلا تؤخذ كل أسبوع)
-- • نسخة قبل كل تفعيل أو إغلاق لفصل (يستدعيها 21_terms.sql)
-- • نسخة يدوية من مركز إدارة الفصول لمسؤول المنصة وحده
-- كل نسخة تحفظ جميع جداول المخطط public صفاً صفاً، مع عدد الصفوف لكل جدول وبصمة md5 لجدول doc.
-- النسخ في مخطط haader_backup المغلق: لا يصل إليه المتصفح ولا الواجهة البرمجية.
-- الاحتفاظ: كل نسخ الفصل النشط والفصل الذي قبله، وأي نسخة يدوية أو قبل تغيير فصل أو أولى تبقى دائماً،
-- وللفصول الأقدم تبقى آخر نسخة أسبوعية لكل فصل.

create schema if not exists haader_backup;
revoke all on schema haader_backup from public, anon, authenticated;

create table if not exists haader_backup.snap (
  id          bigserial primary key,
  taken_at    timestamptz not null default now(),
  kind        text not null check (kind in ('weekly', 'manual', 'before_term_change', 'initial', 'publish')),
  term        text,
  week        int,
  note        text,
  by_uid      uuid,
  tables      jsonb not null default '{}'::jsonb,
  total_rows  int not null default 0,
  bytes       bigint not null default 0,
  doc_md5     text
);
create table if not exists haader_backup.row (
  snap_id  bigint not null references haader_backup.snap(id) on delete cascade,
  tbl      text not null,
  data     jsonb not null
);
create index if not exists row_snap_tbl on haader_backup.row (snap_id, tbl);
create table if not exists haader_backup.run_log (
  at      timestamptz not null default now(),
  result  text not null
);
revoke all on all tables in schema haader_backup from public, anon, authenticated;

-- أخذ نسخة كاملة من كل جداول public
create or replace function haader_backup.take(p_kind text, p_note text default null) returns bigint
language plpgsql security definer set search_path = public, haader_backup as $$
declare sid bigint; r record; k int; tot int := 0; tabs jsonb := '{}'::jsonb; t term; wk int;
begin
  select * into t from term where status = 'active';
  if found and t.starts is not null then wk := greatest(1, (current_date - t.starts) / 7 + 1); end if;
  insert into haader_backup.snap (kind, term, week, note, by_uid)
  values (p_kind, t.id, wk, p_note, auth.uid()) returning id into sid;
  for r in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') order by c.relname
  loop
    execute format('insert into haader_backup.row (snap_id, tbl, data) select %s, %L, to_jsonb(x) from public.%I x',
                   sid, r.relname, r.relname);
    get diagnostics k = row_count;
    tabs := tabs || jsonb_build_object(r.relname, k);
    tot := tot + k;
  end loop;
  update haader_backup.snap s set
    tables = tabs, total_rows = tot,
    bytes = (select coalesce(sum(pg_column_size(data)), 0) from haader_backup.row where snap_id = sid),
    doc_md5 = (select md5(coalesce(string_agg(col || '|' || id || '|' || data::text, E'\n' order by col, id), ''))
               from public.doc)
  where s.id = sid;
  return sid;
end $$;

-- تقليم النسخ القديمة حسب سياسة الاحتفاظ (لا يمس النسخ اليدوية والأولى وما قبل تغيير الفصل)
create or replace function haader_backup.prune() returns int
language plpgsql security definer set search_path = public, haader_backup as $$
declare keep_terms text[]; n int;
begin
  select array_agg(id) into keep_terms from (
    select id from term where status = 'active'
    union all
    (select id from term where status in ('closed', 'archived') order by year_id desc, seq desc limit 1)
  ) x;
  delete from haader_backup.snap s
  where s.kind = 'weekly'
    and s.term is not null
    and not (s.term = any (coalesce(keep_terms, '{}')))
    and s.id <> (select max(id) from haader_backup.snap z where z.kind = 'weekly' and z.term = s.term);
  get diagnostics n = row_count;
  return n;
end $$;

-- المهمة الأسبوعية
create or replace function haader_backup.weekly() returns text
language plpgsql security definer set search_path = public, haader_backup as $$
declare t term; last timestamptz; res text; sid bigint;
begin
  select * into t from term where status = 'active';
  if not found then
    res := 'skip: لا يوجد فصل نشط';
  elsif t.starts is not null and t.ends is not null and not (current_date between t.starts and t.ends + 7) then
    res := 'skip: خارج أسابيع الفصل ' || t.id;
  else
    select max(taken_at) into last from haader_backup.snap where kind = 'weekly';
    if last is not null and last > now() - interval '5 days' then
      res := 'skip: توجد نسخة أسبوعية حديثة';
    else
      sid := haader_backup.take('weekly', 'نسخة نهاية الأسبوع');
      res := 'ok: snap ' || sid || ', pruned ' || haader_backup.prune();
    end if;
  end if;
  insert into haader_backup.run_log (result) values (res);
  return res;
end $$;

revoke all on all functions in schema haader_backup from public, anon, authenticated;

-- ===== واجهة مسؤول المنصة =====
create or replace function backup_list(p_limit int default 60) returns jsonb
language plpgsql stable security definer set search_path = public, haader_backup as $$
declare sched text; nxt text;
begin
  perform term_need_admin();
  begin
    execute 'select schedule from cron.job where jobname = ''haader-weekly-backup''' into sched;
  exception when others then sched := null;
  end;
  return jsonb_build_object(
    'schedule', sched,
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'id', id, 'taken_at', taken_at, 'kind', kind, 'term', term, 'week', week, 'note', note,
        'total_rows', total_rows, 'bytes', bytes, 'tables', tables) order by id desc)
      from (select * from haader_backup.snap order by id desc limit greatest(1, least(p_limit, 500))) s), '[]'::jsonb),
    'count', (select count(*) from haader_backup.snap),
    'total_bytes', (select coalesce(sum(bytes), 0) from haader_backup.snap),
    'last_run', (select jsonb_build_object('at', at, 'result', result) from haader_backup.run_log order by at desc limit 1));
end $$;

create or replace function backup_now(p_note text default null) returns jsonb
language plpgsql security definer set search_path = public, haader_backup as $$
declare sid bigint;
begin
  perform term_need_admin();
  sid := haader_backup.take('manual', coalesce(nullif(trim(coalesce(p_note, '')), ''), 'نسخة يدوية'));
  perform term_logit(term_active_id(), 'backup', jsonb_build_object('snap', sid));
  return backup_list(60);
end $$;

revoke all on function backup_list(int), backup_now(text) from public, anon;
grant execute on function backup_list(int), backup_now(text) to authenticated;

-- ===== الجدولة (pg_cron) =====
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('haader-weekly-backup', '0 20 * * 4', 'select haader_backup.weekly()');  -- الخميس 20:00 UTC = 23:00 الرياض
  else
    raise notice 'pg_cron غير متاح هنا: لم تُجدول النسخة الأسبوعية';
  end if;
end $$;

-- أول نسخة
select haader_backup.take('initial', 'أول نسخة عند تفعيل النسخ الاحتياطي الدائم')
where not exists (select 1 from haader_backup.snap);
