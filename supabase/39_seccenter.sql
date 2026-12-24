-- مركز إدارة الأمان والحسابات: مؤشرات من بيانات فعلية، للمسؤول وحده. التراجع: rollback/39_seccenter.sql
-- محاولات الدخول الفاشلة: تبلّغ بها صفحة الدخول (سجل خدمة الدخول لا يُتاح في هذه الخطة). لا تُحفظ كلمة مرور، والعنوان يُحفظ مجزأً.
create table if not exists sec_event (id bigint generated always as identity primary key, at timestamptz not null default now(), kind text not null, login text, ip text);
create index if not exists sec_event_at on sec_event (at desc);
create table if not exists perf_snap (at timestamptz primary key default now(), calls bigint not null, ms double precision not null, db bigint not null, conns int not null);
alter table sec_event enable row level security; alter table perf_snap enable row level security; revoke all on sec_event, perf_snap from public, anon, authenticated;

create or replace function login_fail(p_user text) returns void language plpgsql security definer set search_path = public, extensions as $$
declare lg text := lower(btrim(coalesce(p_user, ''))); h text;
begin
  h := encode(substring(hmac(convert_to(coalesce(split_part(nullif(current_setting('request.headers', true), '')::jsonb->>'x-forwarded-for', ',', 1), '-'), 'UTF8'), (select v from sec_key where k = 'salt'), 'sha256') from 1 for 8), 'hex');
  if (select count(*) from sec_event where ip = h and at > now() - interval '1 hour') >= 30 or (select count(*) from sec_event where at > now() - interval '1 day') >= 2000 then return; end if;
  insert into sec_event (kind, login, ip) values ('login_fail', (select c.login from credential c where c.login = lg limit 1), h);   -- الاسم غير المسجل لا يُحفظ: قد يكون كلمة مرور كُتبت في غير موضعها
end $$;
revoke execute on function login_fail(text) from public; grant execute on function login_fail(text) to anon, authenticated;

create or replace function perf_take() returns void language plpgsql security definer set search_path = public, extensions as $$
declare c bigint := 0; m double precision := 0;
begin
  if to_regclass('extensions.pg_stat_statements') is not null then
    execute $q$ select coalesce(sum(s.calls), 0), coalesce(sum(s.total_exec_time), 0) from extensions.pg_stat_statements s join pg_roles r on r.oid = s.userid where r.rolname in ('authenticated', 'anon') and s.query like 'WITH pgrst_source%' $q$ into c, m;
  end if;
  insert into perf_snap values (now(), c, m, pg_database_size(current_database()), (select count(*) from pg_stat_activity where datname = current_database())) on conflict do nothing;
  delete from perf_snap where at < now() - interval '90 days'; delete from sec_event where at < now() - interval '90 days';
end $$;
revoke execute on function perf_take() from public, anon, authenticated;

create or replace function sec_center() returns jsonb language plpgsql stable security definer set search_path = public, extensions, auth as $$
declare pw jsonb; ac jsonb; se jsonb; pf jsonb; al jsonb := '[]'; bk jsonb; jobs jsonb; slow jsonb := '[]'; w timestamptz := now() - interval '7 days'; mo timestamptz := now() - interval '30 days';
begin
  perform term_need_admin();
  select jsonb_build_object('asked7', count(*) filter (where at > w), 'ok7', count(*) filter (where at > w and used_at is not null), 'wrong7', coalesce(sum(tries) filter (where at > w), 0), 'unsent7', count(*) filter (where at > w and sent not in ('ok', 'wait')), 'today', count(*) filter (where at > now() - interval '1 day')) into pw from pw_otp;
  pw := pw || jsonb_build_object('changes30', (select count(*) from audit where act in ('trainee-pw', 'pw-change', 'pw-set', 'pw-reset-done') and at > mo), 'open', (select count(*) from pw_reset where status in ('new', 'link')),
    'last', (select coalesce(jsonb_agg(jsonb_build_object('at', x.at, 'by', x.by_name, 'tid', x.trainee_id, 'act', x.act) order by x.at desc), '[]') from (select * from audit where act in ('trainee-pw', 'pw-change', 'pw-set', 'pw-reset-done', 'pw-temp', 'pw-reset-link') order by at desc limit 12) x));
  select jsonb_build_object('total', count(*), 'active', count(*) filter (where st <> 'disabled' and last_login is not null), 'never', count(*) filter (where st <> 'disabled' and last_login is null), 'closed', count(*) filter (where closed_term is not null),
    'manual', count(*) filter (where st = 'disabled' and closed_term is null), 'temp', count(*) filter (where temp and st <> 'disabled')) into ac from trainee_account;
  ac := ac || jsonb_build_object('staff', (select count(*) from app_user where active), 'admins', (select count(*) from app_user where active and role = 'admin'),
    'nomail', (select count(*) from doc d where d.col = 'accounts' and coalesce((d.data->>'active')::boolean, true) and d.id is distinct from owner_legacy() and coalesce(d.data->>'email', '') = ''));
  se := jsonb_build_object('fail24', (select count(*) from sec_event where kind = 'login_fail' and at > now() - interval '1 day'), 'fail7', (select count(*) from sec_event where kind = 'login_fail' and at > w),
    'top', (select coalesce(jsonb_agg(jsonb_build_object('login', login, 'n', n, 'at', at) order by n desc), '[]') from (select login, count(*) n, max(at) at from sec_event where kind = 'login_fail' and login is not null and at > now() - interval '1 day' group by 1 having count(*) >= 5 order by 2 desc limit 10) z),
    'ips', (select count(*) from (select ip from sec_event where kind = 'login_fail' and at > now() - interval '1 hour' group by ip having count(*) >= 15) z),
    'sess_staff', (select count(*) from auth.sessions s join app_user u on u.id = s.user_id), 'sess_tr', (select count(*) from auth.sessions s join trainee_account u on u.user_id = s.user_id));
  if to_regclass('haader_backup.snap') is not null then execute 'select jsonb_build_object(''id'', id, ''at'', taken_at, ''kind'', kind) from haader_backup.snap order by id desc limit 1' into bk; end if;
  if to_regclass('cron.job') is not null then
    execute $q$ select coalesce(jsonb_agg(jsonb_build_object('name', j.jobname, 'on', j.active, 'at', r.start_time, 'st', r.status) order by j.jobname), '[]') from cron.job j left join lateral (select start_time, status from cron.job_run_details d where d.jobid = j.jobid order by d.runid desc limit 1) r on true where j.jobname like 'haader%' $q$ into jobs; end if;
  select jsonb_build_object('db', pg_database_size(current_database()), 'conns', (select count(*) from pg_stat_activity where datname = current_database()), 'maxc', current_setting('max_connections')::int,
    'days', (select coalesce(jsonb_agg(jsonb_build_object('d', d, 'n', n, 'ms', round((ms / nullif(n, 0))::numeric, 1)) order by d), '[]') from (select (at at time zone 'Asia/Riyadh')::date d, sum(dc) n, sum(dm) ms from (select at, calls - lag(calls) over (order by at) dc, ms - lag(ms) over (order by at) dm from perf_snap where at > now() - interval '15 days') q where dc >= 0 and dm >= 0 group by 1) z)) into pf;
  if to_regclass('extensions.pg_stat_statements') is not null then
    execute $q$ select coalesce(jsonb_agg(jsonb_build_object('fn', fn, 'n', n, 'ms', ms, 'max', mx) order by ms desc), '[]') from (select coalesce(substring(s.query from '"public"\."(\w+)"\('), 'doc') fn, sum(s.calls) n, round((sum(s.total_exec_time) / sum(s.calls))::numeric, 1) ms, round(max(s.max_exec_time)::numeric) mx
      from extensions.pg_stat_statements s join pg_roles r on r.oid = s.userid where r.rolname in ('authenticated', 'anon') and s.query like 'WITH pgrst_source%' group by 1 having sum(s.calls) >= 20 order by 3 desc limit 10) z $q$ into slow; end if;
  -- التنبيهات: كل تنبيه من رقم أعلاه
  if (ac->>'admins')::int < 2 then al := al || jsonb_build_array(jsonb_build_object('l', 'warn', 't', 'مسؤول واحد فقط نشط. أضف مسؤولاً ثانياً لاسترداد الدخول عند الحاجة.')); end if;
  if (ac->>'nomail')::int > 0 then al := al || jsonb_build_array(jsonb_build_object('l', 'warn', 't', 'حسابات منصة بلا بريد مسجل: ' || (ac->>'nomail') || '. لا يستطيع أصحابها استعادة كلمة المرور ذاتياً.')); end if;
  if jsonb_array_length(se->'top') > 0 then al := al || jsonb_build_array(jsonb_build_object('l', 'bad', 't', 'محاولات دخول فاشلة متكررة على ' || jsonb_array_length(se->'top') || ' حساب خلال 24 ساعة.')); end if;
  if (se->>'ips')::int > 0 then al := al || jsonb_build_array(jsonb_build_object('l', 'bad', 't', 'محاولات فاشلة كثيرة من عنوان واحد خلال الساعة الأخيرة.')); end if;
  if (pw->>'unsent7')::int > 0 then al := al || jsonb_build_array(jsonb_build_object('l', 'bad', 't', 'رموز تحقق تعذر إرسالها خلال 7 أيام: ' || (pw->>'unsent7') || '. راجع بريد الإرسال.')); end if;
  if bk is null or (bk->>'at')::timestamptz < now() - interval '8 days' then al := al || jsonb_build_array(jsonb_build_object('l', 'bad', 't', 'لا نسخة احتياطية خلال آخر 8 أيام.')); end if;
  if exists (select 1 from jsonb_array_elements(coalesce(jobs, '[]')) x where x->>'st' = 'failed' or not (x->>'on')::boolean) then al := al || jsonb_build_array(jsonb_build_object('l', 'bad', 't', 'مهمة مجدولة متوقفة أو فشل آخر تشغيل لها.')); end if;
  if (pf->>'db')::bigint > 400 * 1048576::bigint then al := al || jsonb_build_array(jsonb_build_object('l', 'warn', 't', 'حجم قاعدة البيانات يقترب من حد الخطة المجانية (500 م.ب).')); end if;
  return jsonb_build_object('at', now(), 'pw', pw, 'acc', ac, 'sec', se, 'perf', pf || jsonb_build_object('slow', slow), 'backup', bk, 'jobs', jobs, 'alerts', al);
end $$;
revoke execute on function sec_center() from public, anon; grant execute on function sec_center() to authenticated;
do $$ begin if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.schedule('haader-perf-snap', '35 * * * *', 'select public.perf_take()'); end if; end $$;
select perf_take();
