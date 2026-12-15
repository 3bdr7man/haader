-- =====================================================================
-- منصة حاضر — 27: خدمات المتدرب الإلكترونية
--
-- مساران منفصلان:
--   أ) الطلبات والاعتراضات الرسمية: إلى مدرب الشعبة مباشرة، ولا يمسها إيقاف التواصل مع قائد الشعبة.
--      dreq/<رقم>  طلب رفع الحرمان (الخدمة القائمة في 18، ويُضاف إليها الشرح والإلغاء والملاحظات).
--      sreq/<رقم>  L… طلب إذن عن لقاءات، A… اعتراض على غياب، G… اعتراض على درجة.
--   ب) التواصل مع قائد الشعبة: رسائل قصيرة للتنسيق، في جداول لا تُقرأ إلا عبر الدوال.
--
-- القواعد:
--   - القرار لمدرب الشعبة وحده (dreq_owner). لا رئيس القسم ولا المسؤول في شعبة ليست له، ولا القائد.
--   - التقديم لا يغيّر حضوراً ولا درجة. التغيير قرار صريح من المدرب بعد الموافقة، ويُحفظ القديم والجديد ومن ومتى ولماذا.
--   - لا كتابة ولا حذف مباشر في sreq و lead (الزناد نفسه الذي يحمي dreq)، ولا حذف للرسائل أو الإيقافات أو السجل.
--   - رسائل المتدرب والقائد لا يطلع عليها المدرب إلا عند مراجعة حالة إيقاف، ويُسجَّل اطلاعه.
--   - الإشعارات بلا أسباب ولا درجات ولا نص رسالة.
--   - سجل العمليات في جدول audit القائم (act: svc-… و dreq-…).
-- =====================================================================

-- ---------- 1) الجداول ----------
create table if not exists svc_conv (
  id uuid primary key default gen_random_uuid(), term text, crn text not null,
  kind text not null check (kind in ('tl', 'lt')),            -- tl متدرب وقائد، lt قائد ومدرب
  tid text not null, leader text not null,                    -- في lt: tid = leader
  name text, leader_name text, course text,
  status text not null default 'open' check (status in ('open', 'closed')), tag text,
  at timestamptz not null default now(), last_at timestamptz not null default now(), closed_at timestamptz, closed_by text,
  unique (term, crn, kind, tid, leader)
);
create table if not exists svc_msg (
  id uuid primary key default gen_random_uuid(), conv uuid not null references svc_conv (id),
  at timestamptz not null default now(), side text not null check (side in ('t', 'l', 'r')),   -- متدرب، قائد، مدرب
  by_id text not null, by_name text, body text not null check (char_length(body) between 1 and 300), cid text not null, file uuid,
  read_at timestamptz, unique (conv, cid)
);
create index if not exists svc_msg_conv on svc_msg (conv, at);
create table if not exists svc_block (
  id uuid primary key default gen_random_uuid(), term text, crn text not null, tid text not null, name text, leader text not null, leader_name text,
  reason text not null, at timestamptz not null default now(), until timestamptz,
  ended_at timestamptz, ended_by text, ended_role text, ended_why text
);
create index if not exists svc_block_idx on svc_block (term, crn, tid);
create table if not exists svc_notif (
  id bigserial primary key, term text, to_kind text not null check (to_kind in ('t', 's')), to_id text not null,
  type text not null, ref text, crn text, body text not null, key text not null, at timestamptz not null default now(), read_at timestamptz,
  unique (to_kind, to_id, key)
);
create index if not exists svc_notif_to on svc_notif (to_kind, to_id, at desc);
alter table svc_conv enable row level security; alter table svc_msg enable row level security; alter table svc_block enable row level security; alter table svc_notif enable row level security;
revoke all on svc_conv, svc_msg, svc_block, svc_notif from anon, authenticated;

-- السجلات الرسمية لا تُحذف ولا يُعدَّل نصها، حتى من دالة
create or replace function svc_keep() returns trigger language plpgsql set search_path = public as $$
declare o jsonb := to_jsonb(old); n jsonb; may text[] := case tg_table_name when 'svc_msg' then array['read_at'] when 'svc_block' then array['ended_at', 'ended_by', 'ended_role', 'ended_why'] else array['status', 'tag', 'last_at', 'closed_at', 'closed_by', 'name'] end;
begin
  if tg_op = 'DELETE' then raise exception 'السجلات الرسمية لا تُحذف.' using errcode = '42501'; end if;
  n := to_jsonb(new);
  if (n - may) is distinct from (o - may) or (tg_table_name = 'svc_block' and o->>'ended_at' is not null) then raise exception 'السجلات الرسمية لا تُعدَّل بعد حفظها.' using errcode = '42501'; end if;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['svc_conv', 'svc_msg', 'svc_block'] loop
    execute format('drop trigger if exists svc_keep on %I', t);
    execute format('create trigger svc_keep before update or delete on %I for each row execute function svc_keep()', t);
  end loop;
end $$;

-- ---------- 2) الوثائق الجديدة في الفصول والحماية والقراءة ----------
create or replace function term_scope_of(p_col text, p_id text) returns text
language sql immutable as $$
  select case
    when p_col = 'meta' then case
      when p_id in ('calendar', 'excuses', 'reinstated', 'lectures', 'timeline', 'audit', 'rayat') then 'term'
      when p_id in ('org', 'settings', 'qrkey', 'versions', 'mail', 'claudelog', 'svccfg', 'dreqcfg') then 'global'
    end
    when p_col like 'glog/%' or p_col like 'glogs/%' then 'term'
    when p_col in ('sections', 'marks', 'notes', 'qrs', 'gsec', 'gmarks', 'gsnap', 'gops', 'gvis', 'gsrc',
                   'dlist', 'dreq', 'sreq', 'lead', 'exc', 'warnlog', 'glog', 'glogs') then 'term'
    when p_col in ('accounts', 'tacc', 'logins', 'bosla', 'bviol', 'bcase', 'bforms', 'gcfg') then 'global'
  end
$$;

create or replace function dreq_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('haader.dreq', true), '') <> '1' then
    raise exception '%', case when coalesce(new.col, old.col) in ('sreq', 'lead') then 'خدمات المتدرب تُدار من دوالها فقط، ولا تُعدَّل مباشرة.' else 'طلبات رفع الحرمان تُدار من خدمتها فقط، ولا تُعدَّل مباشرة.' end using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists a3_dreq_guard_new on doc;
drop trigger if exists a3_dreq_guard_old on doc;
create trigger a3_dreq_guard_new before insert or update on doc
  for each row when (new.col in ('dreq', 'dlist', 'exc', 'sreq', 'lead')) execute function dreq_guard();
create trigger a3_dreq_guard_old before update or delete on doc
  for each row when (old.col in ('dreq', 'dlist', 'exc', 'sreq', 'lead')) execute function dreq_guard();
drop policy if exists doc_del on doc;
create policy doc_del on doc for delete to authenticated using (
  me_role() = 'admin' and col not in ('bviol', 'bcase', 'warnlog', 'logins', 'glog', 'glogs', 'dreq', 'dlist', 'exc', 'sreq', 'lead') and col not like 'glog%');

create or replace function doc_may_see2(p_col text, p_id text, p_crn text, p_data jsonb) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when me_role() is null then false
    when p_col = 'sreq' and me_role() = 'viewer' then false           -- الطلبات الخاصة ليست لحساب الاطلاع
    when me_role() in ('admin', 'head', 'viewer') then p_col <> 'logins' or me_role() = 'admin'
    when p_col = 'logins' then false
    when p_col in ('glog', 'glogs') then p_id = auth.uid()::text or p_id = 'acc-' || my_legacy()
    when p_col like 'glog/%' or p_col like 'glogs/%' then split_part(p_col, '/', 2) in (auth.uid()::text, 'acc-' || my_legacy())
    when p_col in ('bviol', 'bforms') then true
    when p_col = 'bcase' then p_data->>'by' = my_legacy() or advisor_of(p_data->>'id') = my_legacy()
    when p_col = 'tacc' then may_manage_trainee(p_id)
    when p_crn is null then true
    else doc_owner_of(p_crn) = my_legacy()
  end
$$;

-- ---------- 3) أدوات ----------
create or replace function svc_cfg() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('leave', true, 'abs', true, 'grade', true, 'lead', true, 'leaveMax', 10, 'leavePast', 0, 'msgMax', 300, 'msgDay', 20, 'msgFiles', false,
    'maxFiles', 5, 'maxMB', coalesce((dreq_cfg()->>'maxMB')::int, 5),
    'reasons', coalesce((select data->'reasons' from doc where col = 'meta' and id = 'settings'), '["ظرف صحي","ظرف عائلي","أخرى"]'::jsonb),
    'absReasons', '["كنت حاضراً في اللقاء","حضرت متأخراً وسُجلت غائباً","لم يعمل التحضير بالرمز","كنت مستأذناً بإذن معتمد","كنت في مهمة رسمية للكلية","سبب آخر"]'::jsonb,
    'gradeTypes', '["الدرجة غير صحيحة","لم تحتسب إجابتي","لم ترصد درجتي","نقص في الدرجة","خطأ في ربط الدرجة بالمتدرب","مشكلة تقنية أثرت على النتيجة","اعتراض آخر"]'::jsonb,
    'tags', '["استفسار","تنسيق","ملاحظة","عاجل"]'::jsonb)
  || coalesce((select data from doc where col = 'meta' and id = 'svccfg'), '{}'::jsonb)
$$;

create or replace function svc_notify(p_kind text, p_to text, p_type text, p_ref text, p_crn text, p_body text, p_key text) returns void
language sql security definer set search_path = public as $$
  insert into svc_notif (term, to_kind, to_id, type, ref, crn, body, key)
    select term_active_id(), p_kind, p_to, p_type, p_ref, p_crn, p_body, p_key where coalesce(p_to, '') <> ''
  on conflict (to_kind, to_id, key) do nothing
$$;

create or replace function svc_audit(p_act text, p_crn text, p_tid text, p_old text, p_new text, p_det text) returns void
language plpgsql security definer set search_path = public as $$
declare nm text := dreq_name(auth.uid()); t text := my_trainee();
begin
  if nm = '' and t is not null then nm := coalesce((select name from trainee where id = t), t); end if;
  insert into audit (by_id, by_name, act, crn, trainee_id, old_val, new_val, det)
    values ((select id from app_user where id = auth.uid()), nm, 'svc-' || p_act, p_crn, p_tid, p_old, p_new, left(coalesce(p_det, ''), 400));
end $$;

-- صف المتدرب في الشعبة ما دام غير مسحوب منها
create or replace function svc_row(p_crn text, p_tid text) returns jsonb
language sql stable security definer set search_path = public as $$
  select x from doc d, jsonb_array_elements(d.data->'rows') x where d.col = 'sections' and d.id = p_crn and x->>'id' = p_tid and coalesce(x->>'name', '') not like '%تم سحبه%' limit 1
$$;
-- قائد الشعبة الحالي: التعيين قائم وصاحبه ما زال في الشعبة
create or replace function svc_leader(p_crn text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('tid', d.data->>'tid', 'name', coalesce(svc_row(p_crn, d.data->>'tid')->>'name', d.data->>'name'), 'since', d.data->>'at',
      'acc', exists (select 1 from trainee_account a where a.trainee_id = d.data->>'tid' and a.st <> 'disabled'))
  from doc d where d.col = 'lead' and d.id = p_crn and coalesce(d.data->>'tid', '') <> '' and svc_row(p_crn, d.data->>'tid') is not null
$$;
create or replace function svc_leads(p_crn text, p_tid text) returns boolean
language sql stable security definer set search_path = public as $$ select coalesce(svc_leader(p_crn)->>'tid' = p_tid, false) $$;
create or replace function svc_blocked(p_crn text, p_tid text, p_leader text) returns jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(b) from svc_block b where b.term is not distinct from term_active_id() and b.crn = p_crn and b.tid = p_tid and b.leader = p_leader
    and b.ended_at is null and (b.until is null or b.until > now()) order by b.at desc limit 1
$$;
create or replace function svc_sec(p_crn text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('crn', d.id, 'course', coalesce(d.data->>'course', d.data->>'title', ''), 'kind', coalesce(d.data->>'kind', ''), 'pair', coalesce(d.data->>'pair', ''), 'state', coalesce(d.data->>'state', ''),
    'trainer', d.data->>'trainer', 'trainerName', coalesce((select a.data->>'name' from doc a where a.col = 'accounts' and a.id = d.data->>'trainer'), ''))
  from doc d where d.col = 'sections' and d.id = p_crn
$$;

-- الطلب أياً كان نوعه، وما يراه المتدرب منه
create or replace function svc_get(p_id text) returns jsonb
language sql stable security definer set search_path = public as $$ select data from doc where col = case when p_id like 'R%' then 'dreq' else 'sreq' end and id = p_id $$;
create or replace function svc_put(p_id text, p_d jsonb) returns void
language sql security definer set search_path = public as $$ select dreq_put(case when p_id like 'R%' then 'dreq' else 'sreq' end, p_id, p_d) $$;
create or replace function dreq_public(p_d jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select (p_d - 'log' - 'snap' - 'seen' - 'inotes' - 'cid') || jsonb_build_object(
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'type', f.type, 'size', f.size) order by f.at) from dreq_file f where f.req = p_d->>'id'), '[]'::jsonb),
    'log', coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(p_d->'log', '[]'::jsonb)) x where x->>1 not in ('فتح الطلب', 'اطلاع على مرفق', 'ملاحظة داخلية')), '[]'::jsonb),
    'snap', jsonb_build_object('absent', p_d->'snap'->'absent', 'dep', p_d->'snap'->'dep'))
$$;

-- لقاءات الشعبة المتاحة للإذن: تواريخ جدولها الفعلي التي فيها تدريب، ولم يبدأ لقاؤها
create or replace function svc_meets(p_crn text, p_tid text) returns jsonb
language sql stable security definer set search_path = public as $$
  with cal as (select (r->>0)::int s, r->>1 h, r->>2 dy, r->>3 wk, r->>5 tr from doc d, jsonb_array_elements(d.data->'rows') r where d.col = 'meta' and d.id = 'calendar'),
  sec as (select data from doc where col = 'sections' and id = p_crn),
  x as (select cal.*, (select min(m->>'start') from sec, jsonb_array_elements(coalesce(sec.data->'meets', '[]'::jsonb)) m where m->>'day' = cal.dy) st,
      coalesce((select k.data->'m'->p_tid->>dreq_dk(cal.h) from doc k where k.col = 'marks' and k.id = p_crn), '') code
    from cal, sec where sec.data->'dates' ? cal.h and cal.tr = 'نعم' and cal.s >= dreq_today_serial() - coalesce((svc_cfg()->>'leavePast')::int, 0))
  select coalesce(jsonb_agg(jsonb_build_object('d', x.h, 'day', x.dy, 'week', x.wk, 'start', x.st, 's', x.s, 'code', x.code,
      'req', (select jsonb_build_object('id', r.id, 'st', r.data->>'status', 'dec', i->>'dec') from doc r, jsonb_array_elements(r.data->'items') i
        where r.col = 'sreq' and r.data->>'kind' = 'leave' and r.data->>'crn' = p_crn and r.data->>'tid' = p_tid and i->>'d' = x.h
          and (r.data->>'status' in ('new', 'review', 'docs') or i->>'dec' = 'ok') order by r.data->>'at' desc limit 1)) order by x.s), '[]'::jsonb)
  from x where x.code in ('', 'غ') and (x.s <> dreq_today_serial() or x.st is null
    or (now() at time zone 'Asia/Riyadh')::time < x.st::time)
$$;

-- الغيابات المحتسبة التي يمكن الاعتراض عليها، مع آخر اعتراض عليها
create or replace function svc_absences(p_crn text, p_tid text) returns jsonb
language sql stable security definer set search_path = public as $$
  with st as (select dreq_sec_stat(p_crn, p_tid) s),
  cal as (select (r->>0)::int s, r->>1 h, r->>2 dy, r->>3 wk from doc d, jsonb_array_elements(d.data->'rows') r where d.col = 'meta' and d.id = 'calendar')
  select coalesce(jsonb_agg(jsonb_build_object('d', a.v, 'day', cal.dy, 'week', cal.wk, 'code', coalesce((select k.data->'m'->p_tid->>dreq_dk(a.v) from doc k where k.col = 'marks' and k.id = p_crn), ''),
      'req', (select jsonb_build_object('id', r.id, 'st', r.data->>'status', 'dec', r.data->'decision'->>'dec') from doc r where r.col = 'sreq' and r.data->>'kind' = 'abs' and r.data->>'crn' = p_crn and r.data->>'tid' = p_tid and r.data->>'date' = a.v
        and r.data->>'status' <> 'cancelled' order by r.data->>'at' desc limit 1)) order by cal.s desc), '[]'::jsonb)
  from st, jsonb_array_elements_text(st.s->'abs') a(v) left join cal on cal.h = a.v
$$;

-- الدرجات التي يمكن الاعتراض عليها: البنود، والمكوّنات بلا بنود. المخفي عن المتدرب لا يظهر
create or replace function svc_targets(p_tid text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e record; c jsonb; it jsonb; out jsonb := '[]'::jsonb; k text; hid jsonb; at text; rq jsonb;
begin
  for e in select key crn, value g from jsonb_each(trainee_grades(p_tid)) loop
    hid := coalesce(e.g->'hid', '[]'::jsonb);
    for c in select x from jsonb_array_elements(e.g->'comps') x loop
      k := c->>'k'; at := (select m.data->'t'->p_tid->k->>0 from doc m where m.col = 'gmarks' and m.id = e.crn);
      if jsonb_typeof(e.g->'items'->k) = 'array' then
        for it in select y from jsonb_array_elements(e.g->'items'->k) y loop
          if hid ? ('i:' || k || ':' || (it->>'n')) then continue; end if;
          out := out || jsonb_build_object('crn', e.crn, 'k', k, 'n', it->>'n', 'part', c->>'part', 'max', it->'max', 'cur', e.g->'s'->k->(it->>'n'), 'at', at);
        end loop;
      elsif not hid ? ('c:' || k) then
        out := out || jsonb_build_object('crn', e.crn, 'k', k, 'n', '', 'desc', c->>'desc', 'part', c->>'part', 'max', c->'max', 'cur', e.g->'g'->k, 'at', at);
      end if;
    end loop;
  end loop;
  return (select coalesce(jsonb_agg(o || jsonb_build_object('course', (svc_sec(o->>'crn'))->>'course', 'req', (select jsonb_build_object('id', r.id, 'st', r.data->>'status') from doc r where r.col = 'sreq' and r.data->>'kind' = 'grade'
      and r.data->>'crn' = o->>'crn' and r.data->>'tid' = p_tid and r.data->>'k' = o->>'k' and r.data->>'item' = o->>'n' and r.data->>'status' <> 'cancelled' order by r.data->>'at' desc limit 1))), '[]'::jsonb) from jsonb_array_elements(out) o);
end $$;

create or replace function svc_conv_row(c svc_conv, p_side text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', c.id, 'crn', c.crn, 'kind', c.kind, 'tid', c.tid, 'name', c.name, 'leader', c.leader, 'leaderName', c.leader_name, 'course', c.course, 'status', c.status, 'tag', c.tag, 'last', c.last_at,
    'unread', (select count(*) from svc_msg m where m.conv = c.id and m.side <> p_side and m.read_at is null),
    'n', (select count(*) from svc_msg m where m.conv = c.id),
    'lastBody', (select left(m.body, 80) from svc_msg m where m.conv = c.id order by m.at desc limit 1), 'lastSide', (select m.side from svc_msg m where m.conv = c.id order by m.at desc limit 1),
    'blocked', case when c.kind = 'tl' then svc_blocked(c.crn, c.tid, c.leader) is not null end)
$$;

-- ---------- 4) بيانات المتدرب (وللمسؤول عند المعاينة، دون رسائل) ----------
create or replace function svc_data(t text, p_pv boolean) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare secs jsonb := '[]'::jsonb; q record; s jsonb; l jsonb; b jsonb; cfg jsonb := svc_cfg(); a text := term_active_id();
begin
  for q in select d.id from doc d where d.col = 'sections' and svc_row(d.id, t) is not null order by coalesce((d.data->>'order')::int, 0), d.id loop
    s := svc_sec(q.id); l := svc_leader(q.id); b := case when l is not null then svc_blocked(q.id, t, l->>'tid') end;
    secs := secs || jsonb_build_array((s - 'trainer') || jsonb_build_object('leader', case when l is null then null else (l - 'acc') || jsonb_build_object('self', l->>'tid' = t, 'on', (l->>'acc')::boolean and b is null and (cfg->>'lead')::boolean, 'blocked', b is not null, 'until', b->>'until') end,
      'meets', svc_meets(q.id, t), 'abs', svc_absences(q.id, t), 'wd', coalesce((dreq_sec_stat(q.id, t)->>'wd')::boolean, false)));
  end loop;
  return jsonb_build_object('id', t, 'cfg', cfg, 'sections', secs, 'targets', svc_targets(t),
    'requests', coalesce((select jsonb_agg(dreq_public(d.data) order by d.data->>'at' desc) from doc d where d.col = 'sreq' and d.data->>'tid' = t), '[]'::jsonb),
    'drafts', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'type', f.type, 'size', f.size) order by f.at) from dreq_file f where f.tid = t and f.req is null), '[]'::jsonb),
    'notifs', coalesce((select jsonb_agg(to_jsonb(n) - 'key' - 'to_id' - 'to_kind' order by n.at desc) from (select * from svc_notif where to_kind = 't' and to_id = t and term is not distinct from a order by at desc limit 60) n), '[]'::jsonb),
    'convs', case when p_pv then '[]'::jsonb else coalesce((select jsonb_agg(svc_conv_row(c, 't') order by c.last_at desc) from svc_conv c where c.term is not distinct from a and c.kind = 'tl' and c.tid = t), '[]'::jsonb) end,
    'inbox', case when p_pv then '[]'::jsonb else coalesce((select jsonb_agg(svc_conv_row(c, 'l') order by c.last_at desc) from svc_conv c where c.term is not distinct from a and c.leader = t and svc_leads(c.crn, t)), '[]'::jsonb) end,
    'blocks', case when p_pv then '[]'::jsonb else coalesce((select jsonb_agg(to_jsonb(x) order by x.at desc) from svc_block x where x.term is not distinct from a and x.leader = t and svc_leads(x.crn, t)), '[]'::jsonb) end,
    'lead', coalesce((select jsonb_agg(d.id) from doc d where d.col = 'lead' and svc_leads(d.id, t)), '[]'::jsonb));
end $$;

create or replace function svc_me(p_id text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t text := my_trainee();
begin
  if t is not null then return svc_data(t, false); end if;
  if me_role() = 'admin' and coalesce(p_id, '') <> '' then return svc_data(p_id, true); end if;
  raise exception 'ليس حساب متدرب نشطاً' using errcode = '42501';
end $$;

-- ---------- 5) المتدرب: التقديم والاستكمال والإلغاء ----------
create or replace function svc_files_ok(p_files jsonb, t text, p_max int) returns int
language plpgsql stable security definer set search_path = public as $$
declare n int;
begin
  if jsonb_typeof(coalesce(p_files, '[]'::jsonb)) <> 'array' then raise exception 'المرفقات غير صالحة.' using errcode = 'P0001'; end if;
  n := jsonb_array_length(coalesce(p_files, '[]'::jsonb));
  if n > p_max then raise exception 'الحد الأعلى للمرفقات %.', p_max using errcode = 'P0001'; end if;
  if (select count(*) from dreq_file f where f.id::text in (select jsonb_array_elements_text(coalesce(p_files, '[]'::jsonb))) and f.tid = t and f.req is null) <> n then
    raise exception 'أحد المرفقات غير صالح أو أُرسل مع طلب سابق. أعد رفعه.' using errcode = 'P0001'; end if;
  return n;
end $$;

create or replace function svc_submit(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t text := my_trainee(); cfg jsonb := svc_cfg(); kd text := p->>'kind'; vcrn text := btrim(coalesce(p->>'crn', '')); s jsonb; st jsonb; nm text; iso text := dreq_iso();
  rsn text := btrim(coalesce(p->>'reason', '')); det text := btrim(coalesce(p->>'detail', '')); again text := btrim(coalesce(p->>'again', '')); cid text := btrim(coalesce(p->>'cid', ''));
  files jsonb := coalesce(p->'files', '[]'::jsonb); nf int; d jsonb; rid text; dates jsonb; av jsonb; x text; m jsonb; items jsonb := '[]'::jsonb; a jsonb; prev record; n int; head text;
begin
  if t is null then raise exception 'تقديم الطلب للمتدرب بحسابه في المنصة.' using errcode = '42501'; end if;
  if kd not in ('leave', 'abs', 'grade') then raise exception 'خدمة غير معروفة.' using errcode = 'P0001'; end if;
  if not coalesce((cfg->>kd)::boolean, true) then raise exception 'هذه الخدمة متوقفة حالياً بقرار مسؤول المنصة.' using errcode = 'P0001'; end if;
  if cid !~ '^[A-Za-z0-9-]{8,60}$' then raise exception 'رقم العملية غير صحيح. حدّث الصفحة.' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('haader.svc.' || t));          -- ضغطتان متتاليتان لا تنتجان طلبين
  select id into rid from doc where col = 'sreq' and data->>'tid' = t and data->>'cid' = cid;
  if rid is not null then return jsonb_build_object('ok', true, 'id', rid, 'again', true); end if;
  if svc_row(vcrn, t) is null then raise exception 'لست مسجلاً في هذه الشعبة، فلا يمكن تقديم طلب لها.' using errcode = 'P0001'; end if;
  s := svc_sec(vcrn); nm := svc_row(vcrn, t)->>'name'; nf := svc_files_ok(files, t, (cfg->>'maxFiles')::int);
  if s->>'state' = 'مغلقة' then raise exception 'الشعبة مغلقة، فلا تُقدَّم لها طلبات.' using errcode = 'P0001'; end if;
  if char_length(det) > 2000 then raise exception 'الشرح أطول من 2000 حرف.' using errcode = 'P0001'; end if;
  if (select count(*) from doc where col = 'sreq' and data->>'tid' = t and (data->>'at')::timestamptz > now() - interval '1 day') >= 15 then raise exception 'بلغت الحد اليومي لتقديم الطلبات. تابع طلباتك السابقة.' using errcode = 'P0001'; end if;
  d := jsonb_build_object('kind', kd, 'crn', vcrn, 'tid', t, 'name', nm, 'course', s->>'course', 'secKind', s->>'kind', 'trainer', s->>'trainer', 'trainerName', s->>'trainerName', 'reason', rsn, 'detail', det, 'status', 'new', 'at', iso, 'cid', cid, 'log', '[]'::jsonb);

  if kd = 'leave' then
    if not (cfg->'reasons') ? rsn then raise exception 'اختر سبب طلب الإذن من القائمة.' using errcode = 'P0001'; end if;
    if rsn = 'أخرى' and char_length(det) < 5 then raise exception 'وضّح السبب عند اختيار «أخرى».' using errcode = 'P0001'; end if;
    dates := coalesce(p->'dates', '[]'::jsonb);
    if jsonb_typeof(dates) <> 'array' or jsonb_array_length(dates) < 1 then raise exception 'حدد لقاءً واحداً على الأقل من جدولك.' using errcode = 'P0001'; end if;
    if (select count(distinct v) from jsonb_array_elements_text(dates) v) <> jsonb_array_length(dates) then raise exception 'تواريخ اللقاءات مكررة.' using errcode = 'P0001'; end if;
    if jsonb_array_length(dates) > (cfg->>'leaveMax')::int then raise exception 'الحد الأعلى في الطلب الواحد % لقاءات.', cfg->>'leaveMax' using errcode = 'P0001'; end if;
    if (dreq_sec_stat(vcrn, t)->>'wd')::boolean then raise exception 'قيدك في هذه الشعبة «سحب» أو حرمان، فلا يُقدَّم إذن عن لقاءاتها.' using errcode = 'P0001'; end if;
    av := svc_meets(vcrn, t);
    for x in select v from jsonb_array_elements_text(dates) v loop
      select y into m from jsonb_array_elements(av) y where y->>'d' = x limit 1;
      if not found or m is null then raise exception 'اللقاء % ليس من لقاءات هذه الشعبة المتاحة للإذن.', x using errcode = 'P0001'; end if;
      if jsonb_typeof(m->'req') = 'object' then raise exception 'سبق أن طلبت الإذن عن لقاء % في الطلب %. تابعه من «طلباتي».', x, m->'req'->>'id' using errcode = 'P0001'; end if;
      items := items || jsonb_build_object('d', x, 'day', m->>'day', 'start', m->>'start', 's', m->'s', 'dec', null); m := null;
    end loop;
    select jsonb_agg(y order by (y->>'s')::int) into items from jsonb_array_elements(items) y;
    n := jsonb_array_length(items); d := d || jsonb_build_object('items', items, 'count', n, 'from', items->0->>'d', 'to', items->(n - 1)->>'d'); head := 'L';
  elsif kd = 'abs' then
    if not (cfg->'absReasons') ? rsn then raise exception 'اختر سبب الاعتراض من القائمة.' using errcode = 'P0001'; end if;
    if char_length(det) < 10 then raise exception 'اكتب شرحاً للاعتراض (10 أحرف على الأقل).' using errcode = 'P0001'; end if;
    select y into a from jsonb_array_elements(svc_absences(vcrn, t)) y where y->>'d' = p->>'date' limit 1;
    if a is null then raise exception 'التاريخ % ليس غياباً مسجلاً لك في هذه الشعبة.', coalesce(p->>'date', '—') using errcode = 'P0001'; end if;
    d := d || jsonb_build_object('date', a->>'d', 'day', a->>'day', 'week', a->>'week', 'code', a->>'code'); head := 'A';
  else
    if not (cfg->'gradeTypes') ? rsn then raise exception 'اختر نوع الاعتراض من القائمة.' using errcode = 'P0001'; end if;
    if char_length(det) < 10 then raise exception 'اكتب شرحاً للاعتراض (10 أحرف على الأقل).' using errcode = 'P0001'; end if;
    select y into a from jsonb_array_elements(svc_targets(t)) y where y->>'crn' = vcrn and y->>'k' = p->>'k' and y->>'n' = coalesce(p->>'item', '') limit 1;
    if a is null then raise exception 'حدد الاختبار أو الواجب من درجاتك الظاهرة.' using errcode = 'P0001'; end if;
    d := d || jsonb_build_object('k', a->>'k', 'item', a->>'n', 'part', a->>'part', 'title', coalesce(nullif(a->>'n', ''), a->>'desc', a->>'k'), 'max', a->'max', 'cur', a->'cur', 'gradeAt', a->>'at'); head := 'G';
  end if;

  -- اعتراض سابق على الواقعة نفسها: المفتوح يُتابَع، والمنتهي يُعاد بمبرر واحد
  if kd in ('abs', 'grade') then
    select id, data->>'status' st, count(*) over () c into prev from doc where col = 'sreq' and data->>'kind' = kd and data->>'crn' = vcrn and data->>'tid' = t and data->>'status' <> 'cancelled'
      and case when kd = 'abs' then data->>'date' = d->>'date' else data->>'k' = d->>'k' and data->>'item' = d->>'item' end order by data->>'at' desc limit 1;
    if prev.id is not null then
      if prev.st in ('new', 'review', 'docs') then raise exception 'لديك اعتراض قائم على الواقعة نفسها رقمه %. تابعه من «طلباتي».', prev.id using errcode = 'P0001'; end if;
      if prev.c >= 2 then raise exception 'سبق النظر في اعتراضك على هذه الواقعة مرتين، آخرهما %.', prev.id using errcode = 'P0001'; end if;
      if char_length(again) < 10 then raise exception 'سبق أن صدر قرار في اعتراضك % على الواقعة نفسها. اكتب مبرر إعادة النظر.', prev.id using errcode = 'P0001'; end if;
      d := d || jsonb_build_object('prev', prev.id, 'again', left(again, 500));
    end if;
  end if;

  rid := head || to_char(clock_timestamp() at time zone 'Asia/Riyadh', 'YYMMDD') || '-' || vcrn || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 4));
  d := d || jsonb_build_object('id', rid, 'snap', (select jsonb_build_object('absent', z->'absent', 'dep', z->'dep', 'warn', z->'warn') from (select dreq_sec_stat(vcrn, t) z) q));
  d := dreq_log(d, 'تقديم الطلب', nm, rsn);
  perform svc_put(rid, d);
  update dreq_file set req = rid where id::text in (select jsonb_array_elements_text(files)) and tid = t and req is null;
  perform svc_audit('submit', vcrn, t, null, null, rid || ' — ' || rsn);
  if svc_get(rid) is null then raise exception 'لم يُحفظ الطلب. أعد المحاولة.'; end if;
  return jsonb_build_object('ok', true, 'id', rid);
end $$;

-- طلب رفع الحرمان بالخدمة القائمة نفسها، مع الشرح التفصيلي
create or replace function svc_dreq(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; d jsonb; det text := btrim(coalesce(p->>'detail', ''));
begin
  if char_length(det) < 10 then raise exception 'اكتب شرحاً للطلب (10 أحرف على الأقل).' using errcode = 'P0001'; end if;
  r := dreq_submit(p); d := dreq_get(r->>'id') || jsonb_build_object('detail', left(det, 2000)); perform dreq_put('dreq', r->>'id', d);
  return r;
end $$;

create or replace function svc_complete(p_id text, p_files jsonb, p_note text, p_detail text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t text := my_trainee(); d jsonb := svc_get(p_id); nf int; have int; nt text := btrim(coalesce(p_note, '')); dt text := btrim(coalesce(p_detail, '')); ed boolean;
begin
  if t is null or d is null or d->>'tid' <> t then raise exception 'الطلب غير موجود.' using errcode = '42501'; end if;
  if d->>'status' <> 'docs' then raise exception 'الطلب لا ينتظر استكمالاً.' using errcode = 'P0001'; end if;
  nf := svc_files_ok(p_files, t, 8); ed := dt <> '' and dt is distinct from coalesce(d->>'detail', '');
  if nf = 0 and char_length(nt) < 5 and not ed then raise exception 'أرفق المطلوب، أو عدّل الشرح، أو اكتب ردك على طلب الاستكمال.' using errcode = 'P0001'; end if;
  select count(*) into have from dreq_file where req = p_id;
  if have + nf > 8 then raise exception 'تجاوزت الحد الأعلى للمرفقات.' using errcode = 'P0001'; end if;
  update dreq_file set req = p_id where id::text in (select jsonb_array_elements_text(coalesce(p_files, '[]'::jsonb))) and tid = t and req is null;
  if ed then d := d || jsonb_build_object('detail', left(dt, 2000), 'detailHist', coalesce(d->'detailHist', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('at', dreq_iso(), 'text', coalesce(d->>'detail', '')))); end if;
  d := jsonb_set(d, '{status}', '"review"') || jsonb_build_object('docsReq', coalesce(d->'docsReq', '{}'::jsonb) || jsonb_build_object('doneAt', dreq_iso(), 'note', left(nt, 500)));
  d := dreq_log(d, 'استكمال المستندات', d->>'name', concat_ws('، ', case when nf > 0 then nf || ' مرفق' end, case when ed then 'تعديل الشرح' end, nullif(left(nt, 200), '')));
  perform svc_put(p_id, d); perform svc_audit('complete', d->>'crn', t, null, null, p_id);
  return jsonb_build_object('ok', true);
end $$;

create or replace function svc_cancel(p_id text, p_why text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare t text := my_trainee(); d jsonb := svc_get(p_id);
begin
  if t is null or d is null or d->>'tid' <> t then raise exception 'الطلب غير موجود.' using errcode = '42501'; end if;
  if d->>'status' not in ('new', 'review', 'docs') then raise exception 'لا يُلغى الطلب بعد صدور القرار.' using errcode = 'P0001'; end if;
  d := jsonb_set(d, '{status}', '"cancelled"') || jsonb_build_object('cancelledAt', dreq_iso());
  d := dreq_log(d, 'إلغاء المتدرب للطلب', d->>'name', left(btrim(coalesce(p_why, '')), 200));
  perform svc_put(p_id, d); perform svc_audit('cancel', d->>'crn', t, null, null, p_id);
  return jsonb_build_object('ok', true);
end $$;

-- ---------- 6) المدرب: المراجعة والقرار والأثر ----------
create or replace function svc_open(p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d jsonb := svc_get(p_id); nm text := dreq_name(auth.uid()); lst timestamptz;
begin
  if p_id like 'R%' then return dreq_open(p_id); end if;
  if d is null or not (coalesce(me_role() in ('admin', 'head'), false) or dreq_owner(d->>'crn')) then raise exception 'الطلب غير موجود، أو ليس من شعبك.' using errcode = '42501'; end if;
  if dreq_owner(d->>'crn') and d->>'status' = 'new' then
    d := jsonb_set(d, '{status}', '"review"') || jsonb_build_object('seenAt', dreq_iso());
    d := dreq_log(d, 'بدء المراجعة', nm, 'اطلع مدرب المقرر على الطلب'); perform svc_put(p_id, d);
  else
    select max((x->>0)::timestamptz) into lst from jsonb_array_elements(d->'log') x where x->>1 = 'فتح الطلب' and x->>2 = nm;
    if lst is null or lst < now() - interval '30 minutes' then d := dreq_log(d, 'فتح الطلب', nm, ''); perform svc_put(p_id, d); end if;
  end if;
  return d;
end $$;

create or replace function svc_excuse(p_d jsonb, p_dates jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if jsonb_array_length(p_dates) = 0 then return; end if;
  perform set_config('haader.sys', '1', true);
  insert into doc (col, id, data) values ('meta', 'excuses', jsonb_build_object('rows', (select jsonb_agg(jsonb_build_object('date', v, 'crn', p_d->>'crn', 'id', p_d->>'tid', 'name', p_d->>'name', 'reason', p_d->>'reason', 'detail', 'طلب إذن ' || (p_d->>'id'), 'note', 'من خدمات المتدرب')) from jsonb_array_elements_text(p_dates) v)))
    on conflict (col, id) do update set data = jsonb_build_object('rows', coalesce((select jsonb_agg(r) from jsonb_array_elements(coalesce(doc.data->'rows', '[]'::jsonb)) r
      where not (r->>'crn' = p_d->>'crn' and r->>'id' = p_d->>'tid' and p_dates ? (r->>'date'))), '[]'::jsonb) || (excluded.data->'rows'));
  perform set_config('haader.sys', '', true);
end $$;

-- أثر القرار على الكشف أو الدرجة: قرار صريح من المدرب بعد الموافقة، مرة واحدة، مع القيمة السابقة والجديدة
create or replace function svc_apply(p_id text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  d jsonb := svc_get(p_id); nm text := dreq_name(auth.uid()); iso text := dreq_iso(); vcrn text; vtid text; i jsonb; c text; nw text; old_n text; setm jsonb := '{}'::jsonb; notes jsonb := '{}'::jsonb;
  ch jsonb := '[]'::jsonb; aud jsonb := '[]'::jsonb; ds jsonb := '[]'::jsonb; mk jsonb; v numeric; o numeric; mx numeric; its jsonb; r jsonb; why text := btrim(coalesce(p->>'why', '')); sec jsonb;
begin
  if d is null or p_id like 'R%' then raise exception 'الطلب غير موجود.' using errcode = 'P0001'; end if;
  vcrn := d->>'crn'; vtid := d->>'tid';
  if not dreq_owner(vcrn) then raise exception 'التعديل لمدرب المقرر وحده.' using errcode = '42501'; end if;
  if d->'decision'->>'dec' is distinct from 'accept' then raise exception 'لا يُعدَّل السجل قبل الموافقة على الطلب.' using errcode = 'P0001'; end if;
  if d ? 'apply' then raise exception 'نُفّذ أثر هذا القرار من قبل.' using errcode = 'P0001'; end if;
  sec := svc_sec(vcrn); if sec->>'state' = 'مغلقة' then raise exception 'الشعبة مغلقة، فلا يُعدَّل فيها شيء.' using errcode = '42501'; end if;

  if d->>'kind' in ('leave', 'abs') then
    perform 1 from doc where col = 'marks' and id = vcrn for update;
    mk := coalesce((select data->'m'->vtid from doc where col = 'marks' and id = vcrn), '{}'::jsonb);
    if d->>'kind' = 'abs' then
      nw := btrim(coalesce(p->>'code', '')); c := coalesce(mk->>dreq_dk(d->>'date'), '');
      if nw !~ '^(ح|س|م[0-9]{1,3})$' then raise exception 'اختر الحالة الصحيحة: حاضر أو مستأذن أو متأخر بدقائقه.' using errcode = 'P0001'; end if;
      if c is distinct from d->>'code' then raise exception 'تغيّرت حالة هذا اللقاء في الكشف بعد تقديم الاعتراض، وهي الآن «%». راجع الكشف.', coalesce(nullif(c, ''), 'فارغة') using errcode = 'P0001'; end if;
      if c = nw then raise exception 'الحالة المختارة هي المسجلة الآن.' using errcode = 'P0001'; end if;
      ch := jsonb_build_array(jsonb_build_object('d', d->>'date', 'old', c, 'new', nw)); if nw = 'س' then ds := jsonb_build_array(d->>'date'); end if;
    else
      for i in select x from jsonb_array_elements(d->'items') x where x->>'dec' = 'ok' loop
        c := coalesce(mk->>dreq_dk(i->>'d'), '');
        if c in ('', 'غ') then ch := ch || jsonb_build_object('d', i->>'d', 'old', c, 'new', 'س'); ds := ds || to_jsonb(i->>'d'); end if;   -- ما سُجّل فيه حضور أو تأخير لا يُمس
      end loop;
      if ch = '[]'::jsonb then raise exception 'كل اللقاءات الموافق عليها مسجلة بحالة أخرى في الكشف، فلم يُغيَّر شيء.' using errcode = 'P0001'; end if;
    end if;
    for i in select x from jsonb_array_elements(ch) x loop
      setm := setm || jsonb_build_object(dreq_dk(i->>'d'), i->>'new');
      old_n := coalesce((select data->'n'->vtid->>dreq_dk(i->>'d') from doc where col = 'notes' and id = vcrn), '');
      notes := notes || jsonb_build_object(dreq_dk(i->>'d'), concat_ws(' ', nullif(old_n, ''), format('عُدّلت الحالة من «%s» إلى «%s» بموجب %s %s.', coalesce(nullif(i->>'old', ''), 'فارغ'), i->>'new', case when d->>'kind' = 'leave' then 'طلب الإذن' else 'الاعتراض' end, p_id)));
      aud := aud || jsonb_build_array(jsonb_build_array(iso, vcrn, vtid, d->>'name', i->>'d', i->>'old', i->>'new', case when d->>'kind' = 'leave' then 'طلب إذن ' else 'اعتراض على غياب ' end || p_id, nm));
      perform svc_audit('mark', vcrn, vtid, i->>'old', i->>'new', p_id || ' — ' || (i->>'d') || case when why <> '' then ' — ' || why else '' end);
    end loop;
    perform dreq_set_marks(vcrn, vtid, setm, notes); perform svc_excuse(d || jsonb_build_object('reason', case when d->>'kind' = 'leave' then d->>'reason' else 'أخرى' end), ds); perform dreq_meta_audit(aud);
    mk := coalesce((select data->'m'->vtid from doc where col = 'marks' and id = vcrn), '{}'::jsonb);      -- التحقق من المحفوظ فعلاً
    for i in select x from jsonb_array_elements(ch) x loop if mk->>dreq_dk(i->>'d') is distinct from i->>'new' then raise exception 'لم يُحفظ التعديل في الكشف، فأُلغيت العملية.'; end if; end loop;
    d := d || jsonb_build_object('apply', jsonb_build_object('at', iso, 'by', my_legacy(), 'byName', nm, 'why', left(why, 500), 'changes', ch));
    d := dreq_log(d, case when d->>'kind' = 'leave' then 'تسجيل الاستئذان في الكشف' else 'تصحيح سجل الحضور' end, nm, (select string_agg(format('%s: «%s» ← «%s»', x->>'d', coalesce(nullif(x->>'old', ''), 'فارغ'), x->>'new'), '، ') from jsonb_array_elements(ch) x));
  else
    v := grade_num(p->'value'); mx := (d->>'max')::numeric;
    if v is null or v = 'NaN'::numeric or v < 0 or v > mx then raise exception 'الدرجة الجديدة بين 0 و%.', mx using errcode = 'P0001'; end if;
    if char_length(why) < 3 then raise exception 'سبب تعديل الدرجة إلزامي.' using errcode = 'P0001'; end if;
    perform 1 from doc where col = 'gmarks' and id = vcrn for update;
    mk := coalesce((select data from doc where col = 'gmarks' and id = vcrn), '{}'::jsonb);
    if d->>'item' = '' then
      o := grade_num(mk->'g'->vtid->(d->>'k'));
    else o := grade_num(mk->'s'->vtid->(d->>'k')->(d->>'item')); end if;
    if o is distinct from grade_num(d->'cur') then raise exception 'تغيّرت الدرجة المحفوظة بعد تقديم الاعتراض، وهي الآن %. راجعها قبل التعديل.', coalesce(o::text, 'غير مرصودة') using errcode = 'P0001'; end if;
    if o = v then raise exception 'الدرجة المدخلة هي المحفوظة الآن.' using errcode = 'P0001'; end if;
    if d->>'item' = '' then r := grades_import(vcrn, jsonb_build_array(jsonb_build_object('id', vtid, 'k', d->>'k', 'v', v)), '{}'::jsonb, true, 'اعتراض على درجة ' || p_id || ' — ' || left(why, 100));
    else its := coalesce(mk->'s'->vtid->(d->>'k'), '{}'::jsonb) || jsonb_build_object(d->>'item', v);
      r := grades_import(vcrn, '[]'::jsonb, jsonb_build_object(vtid, jsonb_build_object(d->>'k', its)), true, 'اعتراض على درجة ' || p_id || ' — ' || left(why, 100)); end if;
    mk := (select data from doc where col = 'gmarks' and id = vcrn);
    if (case when d->>'item' = '' then grade_num(mk->'g'->vtid->(d->>'k')) else grade_num(mk->'s'->vtid->(d->>'k')->(d->>'item')) end) is distinct from v then
      raise exception 'لم تُحفظ الدرجة: %', coalesce(r->'bad'->0->>'msg', 'سبب غير معروف') using errcode = 'P0001'; end if;
    perform svc_audit('grade', vcrn, vtid, coalesce(o::text, 'غير مرصودة'), v::text, p_id || ' — ' || (d->>'title') || ' — ' || why);
    d := d || jsonb_build_object('apply', jsonb_build_object('at', iso, 'by', my_legacy(), 'byName', nm, 'why', left(why, 500), 'old', o, 'new', v, 'import', r->>'id'));
    d := dreq_log(d, 'تعديل الدرجة', nm, format('%s: %s ← %s من %s. السبب: %s', d->>'title', coalesce(trim_scale(o)::text, 'غير مرصودة'), trim_scale(v), trim_scale(mx), left(why, 200)));
  end if;
  perform svc_put(p_id, d);
  return d;
end $$;

-- p: {dec: accept|reject|docs|check, text, items:{التاريخ: ok|no} للإذن، apply:{…} لتنفيذ الأثر في العملية نفسها}
create or replace function svc_decide(p_id text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d jsonb := svc_get(p_id); nm text := dreq_name(auth.uid()); tx text := btrim(coalesce(p->>'text', '')); iso text := dreq_iso(); dec text := p->>'dec'; its jsonb; n_ok int; n_all int;
begin
  if d is null or p_id like 'R%' then raise exception 'الطلب غير موجود.' using errcode = 'P0001'; end if;
  if not dreq_owner(d->>'crn') then raise exception 'قرار الطلب لمدرب المقرر وحده.' using errcode = '42501'; end if;
  if d->>'status' not in ('new', 'review', 'docs') then raise exception 'صدر قرار في هذا الطلب، أو ألغاه المتدرب.' using errcode = 'P0001'; end if;
  if dec = 'reject' and char_length(tx) < 3 then raise exception 'سبب الرفض إلزامي، ويظهر للمتدرب.' using errcode = 'P0001'; end if;
  if dec = 'docs' and char_length(tx) < 3 then raise exception 'حدد المطلوب استكماله.' using errcode = 'P0001'; end if;
  if d->>'seenAt' is null then d := d || jsonb_build_object('seenAt', iso); end if;
  if dec = 'docs' then
    d := jsonb_set(d, '{status}', '"docs"') || jsonb_build_object('docsReq', jsonb_build_object('text', left(tx, 1000), 'at', iso, 'by', nm)); d := dreq_log(d, 'طلب استكمال البيانات', nm, left(tx, 300));
  elsif dec = 'check' then
    if d->>'kind' = 'leave' then raise exception 'مراجعة السجل للاعتراضات.' using errcode = 'P0001'; end if;
    d := jsonb_set(d, '{status}', '"review"') || jsonb_build_object('check', jsonb_build_object('at', iso, 'by', nm, 'text', left(tx, 500))); d := dreq_log(d, 'مراجعة السجل', nm, coalesce(nullif(left(tx, 300), ''), 'يراجع المدرب السجل والأدلة المتاحة'));
  elsif dec in ('accept', 'reject') then
    if d->>'kind' = 'leave' then
      n_all := jsonb_array_length(d->'items');
      if dec = 'reject' then its := (select jsonb_agg(x || '{"dec":"no"}') from jsonb_array_elements(d->'items') x);
      else
        its := (select jsonb_agg(x || jsonb_build_object('dec', p->'items'->>(x->>'d'))) from jsonb_array_elements(d->'items') x);
        if exists (select 1 from jsonb_array_elements(its) x where coalesce(x->>'dec', '') not in ('ok', 'no')) then raise exception 'حدد القرار في كل لقاء: موافقة أو رفض.' using errcode = 'P0001'; end if;
        n_ok := (select count(*) from jsonb_array_elements(its) x where x->>'dec' = 'ok');
        if n_ok = 0 then raise exception 'لم توافق على أي لقاء. اختر «رفض الطلب» مع ذكر السبب.' using errcode = 'P0001'; end if;
        if n_ok < n_all and char_length(tx) < 3 then raise exception 'اكتب سبب رفض بعض اللقاءات، ويظهر للمتدرب.' using errcode = 'P0001'; end if;
      end if;
      d := d || jsonb_build_object('items', its);
    end if;
    d := jsonb_set(d, '{status}', to_jsonb(case dec when 'accept' then 'accepted' else 'rejected' end))
      || jsonb_build_object('decision', jsonb_build_object('dec', dec, 'text', left(tx, 1000), 'at', iso, 'by', my_legacy(), 'byName', nm, 'part', coalesce(n_ok < n_all, false)));
    d := dreq_log(d, case when dec = 'reject' then 'رفض الطلب' when coalesce(n_ok < n_all, false) then 'موافقة على بعض اللقاءات' else 'الموافقة على الطلب' end, nm,
      concat_ws(' — ', case when n_ok is not null then format('%s من %s لقاء', n_ok, n_all) end, nullif(left(tx, 300), '')));
  else raise exception 'قرار غير معروف.' using errcode = 'P0001'; end if;
  perform svc_put(p_id, d); perform svc_audit(dec, d->>'crn', d->>'tid', null, d->>'status', p_id || case when tx <> '' then ' — ' || left(tx, 200) else '' end);
  if dec = 'accept' and jsonb_typeof(p->'apply') = 'object' then d := svc_apply(p_id, p->'apply'); end if;
  return d;
end $$;

-- ملاحظة داخلية لا تظهر للمتدرب (in)، أو رد رسمي يظهر له (out)
create or replace function svc_note(p_id text, p_kind text, p_text text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d jsonb := svc_get(p_id); nm text := dreq_name(auth.uid()); tx text := left(btrim(coalesce(p_text, '')), 1000); o jsonb;
begin
  if d is null or not dreq_owner(d->>'crn') then raise exception 'الملاحظات والردود لمدرب المقرر.' using errcode = '42501'; end if;
  if char_length(tx) < 2 then raise exception 'اكتب النص أولاً.' using errcode = 'P0001'; end if;
  o := jsonb_build_array(jsonb_build_object('at', dreq_iso(), 'by', nm, 'text', tx));
  if p_kind = 'in' then d := d || jsonb_build_object('inotes', coalesce(d->'inotes', '[]'::jsonb) || o); d := dreq_log(d, 'ملاحظة داخلية', nm, '');
  elsif p_kind = 'out' then d := d || jsonb_build_object('replies', coalesce(d->'replies', '[]'::jsonb) || o); d := dreq_log(d, 'رد المدرب', nm, left(tx, 300));
  else raise exception 'نوع غير معروف.' using errcode = 'P0001'; end if;
  perform svc_put(p_id, d); perform svc_audit('note-' || p_kind, d->>'crn', d->>'tid', null, null, p_id);
  return d;
end $$;

create or replace function svc_close(p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d jsonb := svc_get(p_id); nm text := dreq_name(auth.uid());
begin
  if d is null or not dreq_owner(d->>'crn') then raise exception 'إغلاق الطلب لمدرب المقرر.' using errcode = '42501'; end if;
  if d->>'status' not in ('accepted', 'rejected') or (p_id like 'R%' and d->>'status' = 'accepted') then raise exception 'يُغلق الطلب بعد صدور القرار فيه.' using errcode = 'P0001'; end if;
  d := jsonb_set(d, '{status}', '"closed"') || jsonb_build_object('closedAt', dreq_iso(), 'final', d->>'status'); d := dreq_log(d, 'إغلاق الطلب', nm, '');
  perform svc_put(p_id, d); perform svc_audit('close', d->>'crn', d->>'tid', null, null, p_id);
  return d;
end $$;

-- ---------- 7) إشعارات الطلبات: من مكان واحد لكل الأنواع ----------
create or replace function svc_doc_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare n jsonb := new.data; o jsonb := case when tg_op = 'UPDATE' then old.data end; kd text := coalesce(n->>'kind', 'dreq'); s text := n->>'status'; lb text; c text := n->>'course'; ky text; tx text; obj boolean;
begin
  if new.col = 'dreq' then kd := 'dreq'; end if;
  obj := kd in ('abs', 'grade'); lb := case kd when 'dreq' then 'طلب رفع الحرمان' when 'leave' then 'طلب الإذن' when 'abs' then 'الاعتراض على الغياب' else 'الاعتراض على الدرجة' end;
  if tg_op = 'INSERT' then
    if (n->>'at')::timestamptz < now() - interval '1 day' or s <> 'new' then return null; end if;     -- إعادة فصل سابق لا تُنشئ إشعارات
    perform svc_notify('t', n->>'tid', 'recv', new.id, n->>'crn', format('تم استلام %s في «%s».', lb, c), new.id || ':new');
    perform svc_notify('s', n->>'trainer', kd, new.id, n->>'crn', format('وصل %s جديد من متدرب في الشعبة %s.', case kd when 'dreq' then 'طلب رفع حرمان' when 'leave' then 'طلب إذن' when 'abs' then 'اعتراض على غياب' else 'اعتراض على درجة' end, n->>'crn'), new.id || ':new');
    return null;
  end if;
  ky := new.id || ':' || s || ':' || jsonb_array_length(coalesce(n->'log', '[]'::jsonb));
  if s is distinct from o->>'status' then
    if s = 'review' and o->>'status' = 'docs' then
      perform svc_notify('s', n->>'trainer', 'done', new.id, n->>'crn', format('استكمل المتدرب بيانات %s في الشعبة %s.', lb, n->>'crn'), ky); return null; end if;
    if s = 'cancelled' then perform svc_notify('s', n->>'trainer', 'cancel', new.id, n->>'crn', format('ألغى المتدرب %s في الشعبة %s.', lb, n->>'crn'), ky); return null; end if;
    tx := case s when 'review' then format('%s في «%s» قيد المراجعة.', lb, c) when 'docs' then format('مطلوب استكمال بيانات %s في «%s».', lb, c)
      when 'accepted' then case when kd = 'dreq' then format('قُبل عذرك في %s في «%s»، وقرار الإعادة خطوة مستقلة.', lb, c) when (n->'decision'->>'part')::boolean then format('تمت الموافقة على بعض لقاءات %s في «%s».', lb, c) when obj then format('تم الرد على اعتراضك في «%s»: مقبول.', c) else format('تمت الموافقة على %s في «%s».', lb, c) end
      when 'rejected' then case when obj then format('تم الرد على اعتراضك في «%s»: مرفوض. السبب في تفاصيل الطلب.', c) else format('تم رفض %s في «%s». السبب في تفاصيل الطلب.', lb, c) end
      when 'reinstated' then format('صدر قرار إعادتك من الحرمان في «%s».', c) when 'closed' then format('أُغلق %s في «%s».', lb, c) end;
    if tx is not null then perform svc_notify('t', n->>'tid', s, new.id, n->>'crn', tx, ky); end if;
  elsif jsonb_array_length(coalesce(n->'replies', '[]'::jsonb)) > jsonb_array_length(coalesce(o->'replies', '[]'::jsonb)) then
    perform svc_notify('t', n->>'tid', 'reply', new.id, n->>'crn', format('رد جديد من المدرب على %s في «%s».', lb, c), ky);
  elsif (n ? 'apply' and not o ? 'apply') or (n->'check' is distinct from o->'check') then
    perform svc_notify('t', n->>'tid', 'update', new.id, n->>'crn', format('تم تحديث حالة %s في «%s».', lb, c), ky);
  end if;
  return null;
end $$;
drop trigger if exists z_svc_notify on doc;
create trigger z_svc_notify after insert or update on doc for each row when (new.col in ('dreq', 'sreq')) execute function svc_doc_notify();

-- ---------- 8) قائد الشعبة ----------
create or replace function svc_leader_set(p_crn text, p_tid text, p_why text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare cur jsonb; r jsonb; iso text := dreq_iso(); nm text := dreq_name(auth.uid()); s jsonb := svc_sec(p_crn); t text := nullif(btrim(coalesce(p_tid, '')), '');
begin
  if s is null then raise exception 'الشعبة غير موجودة.' using errcode = 'P0001'; end if;
  if not (coalesce(me_role() = 'admin', false) or dreq_owner(p_crn)) then raise exception 'تعيين قائد الشعبة لمدربها أو مسؤول المنصة.' using errcode = '42501'; end if;
  select data into cur from doc where col = 'lead' and id = p_crn;
  if t is not null then
    r := svc_row(p_crn, t); if r is null then raise exception 'الرقم التدريبي % ليس من متدربي الشعبة %.', t, p_crn using errcode = 'P0001'; end if;
    if cur->>'tid' = t then raise exception 'المتدرب هو قائد الشعبة الحالي.' using errcode = 'P0001'; end if;
  elsif coalesce(cur->>'tid', '') = '' then raise exception 'لا قائد معيّناً لهذه الشعبة.' using errcode = 'P0001'; end if;
  perform dreq_put('lead', p_crn, jsonb_build_object('crn', p_crn, 'tid', coalesce(t, ''), 'name', coalesce(r->>'name', ''), 'at', iso, 'byName', nm,
    'hist', coalesce(cur->'hist', '[]'::jsonb) || case when coalesce(cur->>'tid', '') <> '' then jsonb_build_array(jsonb_build_object('tid', cur->>'tid', 'name', cur->>'name', 'from', cur->>'at', 'to', iso, 'by', nm, 'why', left(coalesce(p_why, ''), 200))) else '[]'::jsonb end));
  perform svc_audit('leader', p_crn, t, cur->>'tid', t, coalesce(p_why, ''));
  if t is not null then perform svc_notify('t', t, 'leader', null, p_crn, format('عُيّنت قائداً للشعبة %s في «%s».', p_crn, s->>'course'), 'lead:' || p_crn || ':' || iso); end if;
  if coalesce(cur->>'tid', '') <> '' then perform svc_notify('t', cur->>'tid', 'leader', null, p_crn, format('انتهى تكليفك قائداً للشعبة %s. شكراً لجهدك.', p_crn), 'lead0:' || p_crn || ':' || iso); end if;
  return svc_leader(p_crn);
end $$;

-- ---------- 9) الرسائل ----------
create or replace function svc_msg_put(c svc_conv, p_side text, p_by text, p_name text, p_text text, p_cid text, p_file uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare tx text := btrim(coalesce(p_text, '')); mid uuid; cfg jsonb := svc_cfg();
begin
  if c.term is null then raise exception 'لا يوجد فصل تدريبي نشط.' using errcode = 'P0001'; end if;
  if tx = '' then raise exception 'اكتب نص الرسالة.' using errcode = 'P0001'; end if;
  if char_length(tx) > 300 then raise exception 'الرسالة % حرفاً، والحد الأعلى 300 حرف.', char_length(tx) using errcode = 'P0001'; end if;
  if coalesce(p_cid, '') !~ '^[A-Za-z0-9-]{8,60}$' then raise exception 'رقم العملية غير صحيح. حدّث الصفحة.' using errcode = 'P0001'; end if;
  select id into mid from svc_msg where conv = c.id and cid = p_cid; if mid is not null then return mid; end if;       -- الضغط مرتين لا يكرر الرسالة
  if exists (select 1 from svc_msg where conv = c.id and by_id = p_by and body = tx and at > now() - interval '2 minutes') then raise exception 'أرسلت هذه الرسالة نفسها قبل قليل.' using errcode = 'P0001'; end if;
  if p_side = 't' and (select count(*) from svc_msg where by_id = p_by and side = 't' and at > now() - interval '1 day') >= (cfg->>'msgDay')::int then raise exception 'بلغت حد الرسائل اليومي (%). يمكنك المتابعة غداً، والطلبات الرسمية متاحة دائماً.', cfg->>'msgDay' using errcode = 'P0001'; end if;
  if p_file is not null then
    if not (cfg->>'msgFiles')::boolean then raise exception 'المرفقات في الرسائل غير مفعلة.' using errcode = 'P0001'; end if;
    if p_side = 'r' or not exists (select 1 from dreq_file where id = p_file and tid = p_by and req is null) then raise exception 'المرفق غير صالح.' using errcode = 'P0001'; end if;
  end if;
  insert into svc_msg (conv, side, by_id, by_name, body, cid, file) values (c.id, p_side, p_by, p_name, tx, p_cid, p_file) returning id into mid;
  if p_file is not null then update dreq_file set req = 'M' || mid where id = p_file; end if;
  update svc_conv set last_at = now(), status = 'open', closed_at = null, closed_by = null where id = c.id;
  return mid;
end $$;

create or replace function svc_msg_send(p_crn text, p_text text, p_cid text, p_file uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t text := my_trainee(); l jsonb; r jsonb; c svc_conv; mid uuid; b jsonb;
begin
  if t is null then raise exception 'المراسلة للمتدرب بحسابه.' using errcode = '42501'; end if;
  if not (svc_cfg()->>'lead')::boolean then raise exception 'التواصل مع قائد الشعبة متوقف حالياً بقرار مسؤول المنصة.' using errcode = 'P0001'; end if;
  r := svc_row(p_crn, t); if r is null then raise exception 'لا تراسل إلا قائد شعبة أنت مسجل فيها.' using errcode = '42501'; end if;
  l := svc_leader(p_crn); if l is null then raise exception 'لم يتم تعيين قائد لهذه الشعبة حالياً.' using errcode = 'P0001'; end if;
  if l->>'tid' = t then raise exception 'أنت قائد هذه الشعبة.' using errcode = 'P0001'; end if;
  b := svc_blocked(p_crn, t, l->>'tid');
  if b is not null then raise exception 'التواصل المباشر مع قائد الشعبة غير متاح حالياً. الطلبات والاعتراضات الرسمية متاحة لك كالمعتاد.' using errcode = 'P0001'; end if;
  insert into svc_conv (term, crn, kind, tid, leader, name, leader_name, course) values (term_active_id(), p_crn, 'tl', t, l->>'tid', r->>'name', l->>'name', svc_sec(p_crn)->>'course')
    on conflict (term, crn, kind, tid, leader) do update set name = excluded.name returning * into c;
  mid := svc_msg_put(c, 't', t, r->>'name', p_text, p_cid, p_file);
  perform svc_notify('t', l->>'tid', 'msg', c.id::text, p_crn, format('رسالة جديدة من متدرب في الشعبة %s.', p_crn), 'msg:' || mid);
  return jsonb_build_object('ok', true, 'conv', c.id);
end $$;

-- القائد يراسل مدرب الشعبة
create or replace function svc_msg_trainer(p_crn text, p_text text, p_cid text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t text := my_trainee(); s jsonb := svc_sec(p_crn); c svc_conv; mid uuid; nm text;
begin
  if t is null or not svc_leads(p_crn, t) then raise exception 'مراسلة المدرب من هذه النافذة لقائد الشعبة.' using errcode = '42501'; end if;
  nm := svc_leader(p_crn)->>'name';
  insert into svc_conv (term, crn, kind, tid, leader, name, leader_name, course) values (term_active_id(), p_crn, 'lt', t, t, nm, nm, s->>'course')
    on conflict (term, crn, kind, tid, leader) do update set name = excluded.name returning * into c;
  mid := svc_msg_put(c, 'l', t, nm, p_text, p_cid);
  perform svc_notify('s', s->>'trainer', 'msg', c.id::text, p_crn, format('رسالة جديدة من قائد الشعبة %s.', p_crn), 'msg:' || mid);
  return jsonb_build_object('ok', true, 'conv', c.id);
end $$;

-- الطرف الذي يتحدث به المستخدم في المحادثة: t متدرب، l قائد، r مدرب، x مراجعة مدرب لحالة إيقاف، فارغ لا صلاحية
create or replace function svc_side(c svc_conv) returns text
language sql stable security definer set search_path = public as $$
  select case when c.id is null then null when my_trainee() is not null then case when c.kind = 'tl' and c.tid = my_trainee() then 't' when c.leader = my_trainee() and svc_leads(c.crn, my_trainee()) then 'l' end
    when not coalesce(dreq_owner(c.crn), false) then null when c.kind = 'lt' then 'r'
    when exists (select 1 from svc_block b where b.crn = c.crn and b.tid = c.tid and b.leader = c.leader and b.term is not distinct from c.term) then 'x' end
$$;

create or replace function svc_msg_reply(p_conv uuid, p_text text, p_cid text, p_file uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c svc_conv; sd text; mid uuid; nm text; s jsonb;
begin
  select * into c from svc_conv where id = p_conv; sd := svc_side(c);
  if c.kind = 'tl' and sd = 't' then return svc_msg_send(c.crn, p_text, p_cid, p_file); end if;
  if sd not in ('l', 'r') or sd is null then raise exception 'لا تملك صلاحية الرد في هذه المحادثة.' using errcode = '42501'; end if;
  nm := case when sd = 'r' then dreq_name(auth.uid()) else c.leader_name end;
  mid := svc_msg_put(c, sd, case when sd = 'r' then my_legacy() else c.leader end, nm, p_text, p_cid, p_file); s := svc_sec(c.crn);
  if sd = 'r' then perform svc_notify('t', c.leader, 'msg', c.id::text, c.crn, format('رد مدرب المقرر على رسالتك في الشعبة %s.', c.crn), 'msg:' || mid);
  elsif c.kind = 'tl' then perform svc_notify('t', c.tid, 'msg', c.id::text, c.crn, format('رد قائد الشعبة %s على رسالتك.', c.crn), 'msg:' || mid);
  else perform svc_notify('s', s->>'trainer', 'msg', c.id::text, c.crn, format('رسالة جديدة من قائد الشعبة %s.', c.crn), 'msg:' || mid); end if;
  return jsonb_build_object('ok', true, 'conv', c.id);
end $$;

create or replace function svc_conv_get(p_conv uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c svc_conv; sd text;
begin
  select * into c from svc_conv where id = p_conv; sd := svc_side(c);
  if sd is null then raise exception 'لا تملك صلاحية الاطلاع على هذه المحادثة.' using errcode = '42501'; end if;
  if sd = 'x' then perform svc_audit('conv-review', c.crn, c.tid, null, null, 'اطلاع المدرب على محادثة عند مراجعة الإيقاف');
  else
    update svc_msg set read_at = now() where conv = c.id and side <> sd and read_at is null;
    update svc_notif set read_at = now() where ref = c.id::text and read_at is null and case when sd = 'r' then to_kind = 's' and to_id = my_legacy() else to_kind = 't' and to_id = my_trainee() end;
  end if;
  return svc_conv_row(c, case when sd = 'x' then 'l' else sd end) || jsonb_build_object('side', sd, 'msgs', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'at', m.at, 'side', m.side, 'by', m.by_name, 'body', m.body, 'read', m.read_at,
      'file', (select jsonb_build_object('id', f.id, 'name', f.name) from dreq_file f where f.id = m.file),
      'answered', exists (select 1 from svc_msg z where z.conv = m.conv and z.side <> m.side and z.at > m.at)) order by m.at) from svc_msg m where m.conv = c.id), '[]'::jsonb));
end $$;

create or replace function svc_conv_set(p_conv uuid, p_tag text, p_status text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c svc_conv; sd text;
begin
  select * into c from svc_conv where id = p_conv; sd := svc_side(c);
  if not ((sd = 'l' and c.kind = 'tl') or (sd = 'r' and c.kind = 'lt')) or sd is null then raise exception 'التصنيف والإغلاق لمستلم الرسائل.' using errcode = '42501'; end if;
  if p_tag is not null and p_tag <> '' and not (svc_cfg()->'tags') ? p_tag then raise exception 'تصنيف غير معروف.' using errcode = 'P0001'; end if;
  if p_status is not null and p_status not in ('open', 'closed') then raise exception 'حالة غير معروفة.' using errcode = 'P0001'; end if;
  update svc_conv set tag = case when p_tag is null then tag else nullif(p_tag, '') end, status = coalesce(p_status, status),
    closed_at = case when p_status = 'closed' then now() when p_status = 'open' then null else closed_at end, closed_by = case when p_status = 'closed' then sd when p_status = 'open' then null else closed_by end where id = c.id returning * into c;
  if p_status is not null then perform svc_audit('conv-' || p_status, c.crn, c.tid, null, null, c.id::text); end if;
  return svc_conv_row(c, sd);
end $$;

-- ---------- 10) إيقاف التواصل وإعادته ----------
create or replace function svc_block_set(p_crn text, p_tid text, p_reason text, p_days int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t text := my_trainee(); l jsonb := svc_leader(p_crn); r jsonb; rs text := btrim(coalesce(p_reason, '')); b svc_block; s jsonb := svc_sec(p_crn);
begin
  if t is null or l is null or l->>'tid' <> t then raise exception 'إيقاف التواصل لقائد الشعبة.' using errcode = '42501'; end if;
  r := svc_row(p_crn, p_tid); if r is null or p_tid = t then raise exception 'المتدرب ليس من شعبتك.' using errcode = 'P0001'; end if;
  if char_length(rs) < 5 then raise exception 'سبب الإيقاف إلزامي.' using errcode = 'P0001'; end if;
  if p_days is not null and p_days not between 1 and 60 then raise exception 'مدة الإيقاف بين يوم و60 يوماً، أو حتى إشعار آخر.' using errcode = 'P0001'; end if;
  if svc_blocked(p_crn, p_tid, t) is not null then raise exception 'التواصل مع هذا المتدرب موقوف أصلاً.' using errcode = 'P0001'; end if;
  insert into svc_block (term, crn, tid, name, leader, leader_name, reason, until) values (term_active_id(), p_crn, p_tid, r->>'name', t, l->>'name', left(rs, 500), case when p_days is not null then now() + make_interval(days => p_days) end) returning * into b;
  perform svc_audit('block', p_crn, p_tid, 'متاح', 'موقوف', rs || case when p_days is not null then format(' (%s يوم)', p_days) else ' (حتى إشعار آخر)' end);
  perform svc_notify('t', p_tid, 'block', null, p_crn, format('التواصل المباشر مع قائد الشعبة %s غير متاح حالياً. الطلبات والاعتراضات الرسمية متاحة لك كالمعتاد.', p_crn), 'block:' || b.id);
  perform svc_notify('s', s->>'trainer', 'block', b.id::text, p_crn, format('أوقف قائد الشعبة %s التواصل مع متدرب. راجع السبب.', p_crn), 'block:' || b.id);
  return to_jsonb(b);
end $$;

create or replace function svc_block_end(p_id uuid, p_why text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare b svc_block; t text := my_trainee(); rl text; nm text;
begin
  select * into b from svc_block where id = p_id for update;
  if b.id is null then raise exception 'حالة الإيقاف غير موجودة.' using errcode = 'P0001'; end if;
  if t is not null and b.leader = t and svc_leads(b.crn, t) then rl := 'قائد الشعبة'; nm := b.leader_name;
  elsif coalesce(dreq_owner(b.crn), false) then rl := 'مدرب المقرر'; nm := dreq_name(auth.uid());
  elsif coalesce(me_role() = 'admin', false) then rl := 'مسؤول المنصة'; nm := dreq_name(auth.uid());
  else raise exception 'إعادة التواصل لقائد الشعبة أو مدربها.' using errcode = '42501'; end if;
  if b.ended_at is not null or b.until <= now() then raise exception 'انتهى هذا الإيقاف من قبل.' using errcode = 'P0001'; end if;
  update svc_block set ended_at = now(), ended_by = nm, ended_role = rl, ended_why = left(btrim(coalesce(p_why, '')), 300) where id = p_id returning * into b;
  perform svc_audit('unblock', b.crn, b.tid, 'موقوف', 'متاح', rl || case when coalesce(p_why, '') <> '' then ' — ' || p_why else '' end);
  perform svc_notify('t', b.tid, 'unblock', null, b.crn, format('عاد التواصل مع قائد الشعبة %s.', b.crn), 'unblock:' || b.id);
  if rl <> 'قائد الشعبة' then perform svc_notify('t', b.leader, 'unblock', null, b.crn, format('أعاد %s التواصل مع متدرب كنت قد أوقفته في الشعبة %s.', rl, b.crn), 'unblockl:' || b.id);
  else perform svc_notify('s', svc_sec(b.crn)->>'trainer', 'unblock', b.id::text, b.crn, format('أعاد قائد الشعبة %s التواصل مع متدرب.', b.crn), 'unblock:' || b.id); end if;
  return to_jsonb(b);
end $$;

-- ---------- 11) المدرب والمسؤول: الرسائل والإيقافات والإشعارات والسجل ----------
create or replace function svc_staff() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r text := me_role(); me text := my_legacy(); a text := term_active_id();
begin
  if r is null or r = 'viewer' then raise exception 'للمدربين ورئيس القسم ومسؤول المنصة.' using errcode = '42501'; end if;
  return jsonb_build_object('cfg', svc_cfg(),
    'convs', coalesce((select jsonb_agg(svc_conv_row(c, 'r') order by c.last_at desc) from svc_conv c where c.term is not distinct from a and c.kind = 'lt' and dreq_owner(c.crn)), '[]'::jsonb),
    'blocks', coalesce((select jsonb_agg(to_jsonb(b) || jsonb_build_object('on', b.ended_at is null and (b.until is null or b.until > now()), 'course', svc_sec(b.crn)->>'course', 'own', dreq_owner(b.crn),
        'conv', (select c.id from svc_conv c where c.term is not distinct from b.term and c.crn = b.crn and c.kind = 'tl' and c.tid = b.tid and c.leader = b.leader)) order by b.at desc)
      from svc_block b where b.term is not distinct from a and (dreq_owner(b.crn) or r = 'admin')), '[]'::jsonb),
    'notifs', coalesce((select jsonb_agg(to_jsonb(n) - 'key' - 'to_id' - 'to_kind' order by n.at desc) from (select * from svc_notif where to_kind = 's' and to_id = me and term is not distinct from a order by at desc limit 80) n), '[]'::jsonb));
end $$;

create or replace function svc_notif_read(p_ids bigint[] default null) returns int
language plpgsql security definer set search_path = public as $$
declare n int; t text := my_trainee(); me text := my_legacy();
begin
  update svc_notif set read_at = now() where read_at is null and (p_ids is null or id = any (p_ids)) and ((t is not null and to_kind = 't' and to_id = t) or (me is not null and to_kind = 's' and to_id = me));
  get diagnostics n = row_count; return n;
end $$;

create or replace function svc_log_list(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r text := me_role();
begin
  if r is null or r = 'viewer' then raise exception 'للمدربين ورئيس القسم ومسؤول المنصة.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) - 'by_id' order by x.at desc) from (select a.* from audit a where (a.act like 'svc-%' or a.act like 'dreq-%')
      and (r in ('admin', 'head') or dreq_owner(a.crn)) and (coalesce(p->>'crn', '') = '' or a.crn = p->>'crn') and (coalesce(p->>'tid', '') = '' or a.trainee_id = p->>'tid')
    order by a.at desc limit 300) x), '[]'::jsonb);
end $$;

create or replace function svc_cfg_set(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k text; v jsonb; out jsonb := '{}'::jsonb; o jsonb := svc_cfg();
begin
  if coalesce(me_role(), '') <> 'admin' then raise exception 'إعدادات الخدمات لمسؤول المنصة.' using errcode = '42501'; end if;
  for k, v in select key, value from jsonb_each(p) loop
    if k in ('leave', 'abs', 'grade', 'lead', 'msgFiles') and jsonb_typeof(v) = 'boolean' then out := out || jsonb_build_object(k, v);
    elsif k in ('leaveMax', 'msgDay') and jsonb_typeof(v) = 'number' and (v::text)::numeric between 1 and 100 then out := out || jsonb_build_object(k, v);
    elsif k = 'leavePast' and jsonb_typeof(v) = 'number' and (v::text)::numeric between 0 and 30 then out := out || jsonb_build_object(k, v);
    else raise exception 'إعداد غير صالح: %', k using errcode = 'P0001'; end if;
  end loop;
  perform set_config('haader.sys', '1', true);
  insert into doc (col, id, data) values ('meta', 'svccfg', out) on conflict (col, id) do update set data = doc.data || excluded.data;
  perform set_config('haader.sys', '', true);
  perform svc_audit('cfg', null, null, (o - 'reasons' - 'absReasons' - 'gradeTypes' - 'tags')::text, out::text, '');
  return svc_cfg();
end $$;

-- ---------- 12) المرفقات: القراءة لصاحبها ومدرب الشعبة ورئيس القسم والمسؤول، ومرفق الرسالة لطرفيها ----------
create or replace function dreq_file_get(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f dreq_file%rowtype; t text := my_trainee(); r text := me_role(); d jsonb; okk boolean := false; c svc_conv;
begin
  select * into f from dreq_file where id = p_id;
  if not found then raise exception 'المرفق غير موجود.' using errcode = 'P0001'; end if;
  if f.req like 'M%' then
    select v.* into c from svc_conv v join svc_msg m on m.conv = v.id where m.file = f.id; okk := svc_side(c) is not null;
  elsif t is not null then okk := f.tid = t;
  elsif r in ('admin', 'head') then okk := f.req is not null;
  elsif r is not null and r <> 'viewer' and f.req is not null then okk := dreq_owner((svc_get(f.req))->>'crn');
  end if;
  if not coalesce(okk, false) then raise exception 'لا تملك صلاحية الاطلاع على هذا المرفق.' using errcode = '42501'; end if;
  if t is null and f.req is not null and f.req not like 'M%' then
    d := svc_get(f.req);
    perform svc_put(f.req, dreq_log(d, 'اطلاع على مرفق', dreq_name(auth.uid()), f.name));
  end if;
  return jsonb_build_object('name', f.name, 'type', f.type, 'size', f.size, 'b64', encode(f.data, 'base64'));
end $$;

create or replace function svc_files(p_id text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d jsonb := svc_get(p_id);
begin
  if d is null or not (coalesce(me_role() in ('admin', 'head'), false) or dreq_owner(d->>'crn')) then raise exception 'لا تملك صلاحية الاطلاع على المرفقات.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'type', f.type, 'size', f.size, 'at', f.at) order by f.at) from dreq_file f where f.req = p_id), '[]'::jsonb);
end $$;

-- ---------- 13) الأذونات ----------
do $$ declare f record; pub text[] := array['svc_me', 'svc_submit', 'svc_dreq', 'svc_complete', 'svc_cancel', 'svc_open', 'svc_apply', 'svc_decide', 'svc_note', 'svc_close', 'svc_leader_set', 'svc_msg_send', 'svc_msg_trainer', 'svc_msg_reply',
  'svc_conv_get', 'svc_conv_set', 'svc_block_set', 'svc_block_end', 'svc_staff', 'svc_notif_read', 'svc_log_list', 'svc_cfg_set', 'svc_files']; begin
  for f in select p.oid::regprocedure sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'svc\_%' and p.proname <> 'svc_allowed' loop
    execute 'revoke all on function ' || f.sig || ' from public, anon, authenticated';
    if f.proname = any (pub) then execute 'grant execute on function ' || f.sig || ' to authenticated'; end if;
  end loop;
end $$;
