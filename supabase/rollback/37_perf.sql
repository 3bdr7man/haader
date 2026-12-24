-- تراجع عن 37_perf.sql: يعيد التعريفات السابقة كما كانت، ولا يمس البيانات
drop function if exists doc_state(text[]);
drop policy if exists doc_read on doc; create policy doc_read on doc for select to authenticated using (doc_may_see2(col, id, crn, data));
CREATE OR REPLACE FUNCTION public.acct_scope(p_mine boolean DEFAULT false)
 RETURNS SETOF text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select id from (select d.id from doc d where d.col = 'tacc'
    union select r->>'id' from doc d, lateral jsonb_array_elements(d.data->'rows') r where d.col in ('sections', 'gsec')) q
  where id ~ '^[0-9]{6,12}$' and acct_see(id) and (not coalesce(p_mine, false) or acct_mine(id)) $function$

;
CREATE OR REPLACE FUNCTION public.acct_find(p_q text DEFAULT ''::text, p_f text DEFAULT ''::text, p_mine boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$

;
CREATE OR REPLACE FUNCTION public.att_sync(p_crn text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare a text := term_active_id(); n int;
begin
  if a is null then return 0; end if;
  perform pg_advisory_xact_lock(hashtext('haader.att_sync'));
  create temp table if not exists att_tmp (crn text, course text, date_h text, serial int, day text, week text, event text, n_all int, n_miss int, n_pres int, n_abs int, n_oth int, state text) on commit drop;
  truncate att_tmp; insert into att_tmp select * from att_days(p_crn);
  insert into att_alert as x (term, crn, date_h, serial, week, day, course, state, n_all, n_miss, n_pres, n_abs, n_oth)
    select a, crn, date_h, serial, week, day, course, state, n_all, n_miss, n_pres, n_abs, n_oth from att_tmp where state in ('none', 'part')
  on conflict (term, crn, date_h) do update set state = excluded.state, n_all = excluded.n_all, n_miss = excluded.n_miss, n_pres = excluded.n_pres, n_abs = excluded.n_abs, n_oth = excluded.n_oth,
      week = excluded.week, serial = excluded.serial, day = excluded.day, course = excluded.course,
      last_at = now(), status = 'open', reopened = x.reopened + (x.status <> 'open')::int, seen_at = case when x.status = 'open' then x.seen_at end, closed_at = null, closed_by = null, closed_why = null
    where (x.status, x.state, x.n_all, x.n_miss, x.n_pres, x.n_abs, x.n_oth, x.week) is distinct from ('open', excluded.state, excluded.n_all, excluded.n_miss, excluded.n_pres, excluded.n_abs, excluded.n_oth, excluded.week);
  update att_alert x set status = case when t.state = 'done' then 'done' else 'void' end, closed_at = now(), last_at = now(),
      n_all = coalesce(t.n_all, x.n_all), n_miss = case when t.state = 'done' then 0 else x.n_miss end, n_pres = coalesce(t.n_pres, x.n_pres), n_abs = coalesce(t.n_abs, x.n_abs), n_oth = coalesce(t.n_oth, x.n_oth),
      closed_why = case when t.state = 'done' then 'اكتمل التحضير' when t.state = 'off' then 'أصبح اليوم بلا تدريب في التقويم' when t.state = 'wait' then 'لم ينته موعد المحاضرة' else 'لم يعد التاريخ في جدول الشعبة' end,
      closed_by = case when t.state = 'done' then coalesce((select l.by_name from att_log l where l.term = a and l.crn = x.crn and l.date_h = x.date_h and l.n_saved > 0 order by l.at desc limit 1),
        (select u.name from doc m join app_user u on u.id = m.updated_by where m.col = 'marks' and m.id = x.crn)) end
    from (select y.term, y.crn, y.date_h, z.state, z.n_all, z.n_pres, z.n_abs, z.n_oth from att_alert y left join att_tmp z on z.crn = y.crn and z.date_h = y.date_h
          where y.term = a and y.status = 'open' and (p_crn is null or y.crn = p_crn)) t
    where x.term = t.term and x.crn = t.crn and x.date_h = t.date_h and coalesce(t.state, 'x') not in ('none', 'part');
  select count(*) into n from att_alert where term = a and status = 'open';
  return n;
end $function$

;
drop function if exists att_sync_sig(text); drop table if exists att_sync_state;
drop index if exists doc_rows_gin, trainee_account_user_idx;
