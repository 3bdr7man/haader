-- =====================================================================
-- منصة حاضر: استعادة كلمة المرور ذاتياً برمز تحقق، وإشعار مسؤول المنصة آلياً
-- 1) الطالب يكتب رقمه التدريبي (أو اسم المستخدم) مع بريده أو جواله المسجل مسبقاً. الرقم وحده لا يكفي.
-- 2) otp_begin لخادم الوظيفة وحده (service_role): يطابق ويُنشئ رمزاً من 6 أرقام يُرسل فوراً ولا يُحفظ
--    منه إلا بصمة مرتبطة بمعرّف الطلب. الرد على المتصفح واحد، طابقت البيانات أم لم تطابق.
-- 3) otp_verify: يبدل الرمز الصحيح برمز تعيين كلمة المرور (15 دقيقة، مرة واحدة) فيكمل بـ pw_reset_finish.
-- الحدود: صلاحية الرمز 10 دقائق، 5 محاولات للرمز، دقيقة بين رمزين، 3 رموز في الساعة و6 في اليوم للحساب،
--         و12 طلباً في الساعة للعنوان، و200 رسالة في اليوم للمنصة.
-- لا يظهر الرمز ولا كلمة المرور في أي إشعار أو سجل.
-- التراجع: supabase/rollback/35_otp.sql
-- =====================================================================
create table if not exists pw_otp (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  kind text not null check (kind in ('staff', 'trainee')),
  ref text not null,
  channel text not null check (channel in ('email', 'sms')),
  code_hash text not null,
  exp timestamptz not null,
  tries smallint not null default 0,
  used_at timestamptz,
  sent text not null default 'wait' check (sent in ('wait', 'ok', 'fail')),
  err text
);
create index if not exists pw_otp_ref_idx on pw_otp (kind, ref, at desc);
create index if not exists pw_otp_at_idx on pw_otp (at);
create table if not exists pw_otp_ip (at timestamptz not null default now(), ip text not null);
create index if not exists pw_otp_ip_idx on pw_otp_ip (ip, at);
alter table pw_otp enable row level security;
alter table pw_otp_ip enable row level security;
revoke all on pw_otp, pw_otp_ip from public, anon, authenticated;

create or replace function otp_tel(t text) returns text language sql immutable set search_path = public as $$
  select case when x ~ '^5[0-9]{8}$' then x end from (select regexp_replace(regexp_replace(acct_digits(t), '\D', '', 'g'), '^(00966|966|0)', '') x) q $$;

create or replace function otp_begin(p_login text, p_contact text, p_ip text, p_channels text[] default array['email']) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare m record; lg text := lower(btrim(acct_digits(p_login))); ct text := lower(btrim(acct_digits(p_contact))); iph text := acct_sha('otp-ip:' || coalesce(p_ip, ''));
  ch text; dst text; code text; b bytea; i uuid := gen_random_uuid(); n bigint;
begin
  if (select count(*) from pw_otp_ip x where x.ip = iph and x.at > now() - interval '1 hour') >= 12 then return jsonb_build_object('limited', true); end if;
  insert into pw_otp_ip (ip) values (iph);
  if position('@' in lg) > 0 or length(ct) > 200 then return jsonb_build_object('id', i); end if;
  select * into m from pw_reset_match(lg);
  if m.kind is null then return jsonb_build_object('id', i); end if;
  if position('@' in ct) > 0 then
    ch := 'email';
    if m.kind = 'trainee' then
      if ct = m.ref || '@tvtc.edu.sa' or ct = (select lower(btrim(email)) from trainee where id = m.ref and email <> '') then dst := ct; end if;
    else
      select lower(btrim(data->>'email')) into dst from doc where col = 'accounts' and id = m.ref and lower(btrim(coalesce(data->>'email', ''))) = ct and ct <> '';
    end if;
  elsif otp_tel(ct) is not null then
    ch := 'sms';
    if m.kind = 'trainee' then select '+966' || otp_tel(ct) into dst from trainee where id = m.ref and otp_tel(mobile) = otp_tel(ct);
    else select '+966' || otp_tel(ct) into dst from doc where col = 'accounts' and id = m.ref and otp_tel(data->>'mobile') = otp_tel(ct); end if;
  end if;
  if dst is null or not (ch = any (p_channels)) then return jsonb_build_object('id', i); end if;
  perform pg_advisory_xact_lock(hashtext('otp:' || m.kind || m.ref));
  if exists (select 1 from pw_otp where kind = m.kind and ref = m.ref and at > now() - interval '55 seconds')
     or (select count(*) from pw_otp where kind = m.kind and ref = m.ref and at > now() - interval '1 hour') >= 3
     or (select count(*) from pw_otp where kind = m.kind and ref = m.ref and at > now() - interval '1 day') >= 6
     or (select count(*) from pw_otp where at > now() - interval '1 day') >= 200 then return jsonb_build_object('id', i); end if;
  -- ستة أرقام عشوائية بلا انحياز
  loop b := gen_random_bytes(4); n := get_byte(b, 0)::bigint * 16777216 + get_byte(b, 1) * 65536 + get_byte(b, 2) * 256 + get_byte(b, 3); exit when n < 4294000000; end loop;
  code := lpad((n % 1000000)::text, 6, '0');
  insert into pw_otp (id, kind, ref, channel, code_hash, exp) values (i, m.kind, m.ref, ch, acct_sha(i || ':' || code), now() + interval '10 minutes');
  return jsonb_build_object('id', i, 'to', dst, 'channel', ch, 'code', code, 'mins', 10);
end $$;

create or replace function otp_sent(p_id uuid, p_ok boolean, p_err text default null) returns void language sql security definer set search_path = public as $$
  update pw_otp set sent = case when p_ok then 'ok' else 'fail' end, err = case when p_ok then null else left(p_err, 120) end where id = p_id $$;

create or replace function otp_verify(p_id uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare o pw_otp; tok text; c text := regexp_replace(acct_digits(p_code), '\D', '', 'g');
begin
  select * into o from pw_otp where id = p_id for update;
  if not found or o.used_at is not null or o.exp < now() or o.tries >= 5 then return jsonb_build_object('ok', false); end if;
  update pw_otp set tries = tries + 1 where id = o.id;
  if length(c) <> 6 or o.code_hash <> acct_sha(o.id || ':' || c) then return jsonb_build_object('ok', false); end if;
  if (o.kind = 'trainee' and coalesce((select st from trainee_account where trainee_id = o.ref), 'disabled') = 'disabled')
     or (o.kind = 'staff' and not exists (select 1 from doc where col = 'accounts' and id = o.ref and coalesce((data->>'active')::boolean, true))) then return jsonb_build_object('ok', false); end if;
  update pw_otp set used_at = now() where kind = o.kind and ref = o.ref and used_at is null;
  tok := encode(gen_random_bytes(32), 'hex');
  update pw_reset set token_hash = null where kind = o.kind and ref = o.ref and used_at is null and token_hash is not null;
  update pw_reset set status = 'closed', done_at = now(), action_at = now(), action = 'بدأ صاحب الحساب الاستعادة من جديد برمز التحقق'
    where kind = o.kind and ref = o.ref and status = 'link' and method = 'otp';
  insert into pw_reset (kind, ref, via, asked, issue, status, method, verify_how, verified_at, verified_by_name, token_hash, token_exp, action, action_at)
    values (o.kind, o.ref, case when o.kind = 'trainee' then 'trainee_id' else 'username' end, case when o.kind = 'trainee' then 'trainee' end, 'forgot', 'link', 'otp', 'otp', now(),
      case o.channel when 'sms' then 'رمز تحقق إلى الجوال المسجل' else 'رمز تحقق إلى البريد المسجل' end, acct_sha(tok), now() + interval '15 minutes', 'تحقق صاحب الحساب من هويته آلياً برمز لمرة واحدة', now());
  return jsonb_build_object('ok', true, 'token', tok);
end $$;

revoke all on function otp_tel(text), otp_begin(text, text, text, text[]), otp_sent(uuid, boolean, text), otp_verify(uuid, text) from public, anon, authenticated;
grant execute on function otp_begin(text, text, text, text[]), otp_sent(uuid, boolean, text) to service_role;
grant execute on function otp_verify(uuid, text) to anon, authenticated;

-- ---------- إشعار مسؤولي المنصة بعد كل تغيير يجريه صاحب الحساب ----------
-- وإلغاء الجلسات: كل جلسات الحساب تنتهي، إلا الجلسة التي أُجري منها التغيير نفسه
create or replace function acct_pw_notify() returns trigger language plpgsql security definer set search_path = public, auth as $$
declare a record; who text; ref text := new.id; at timestamptz := now(); self boolean; u uuid; keep uuid;
begin
  if (new.data->>'pwAt') is not distinct from (old.data->>'pwAt') then return null; end if;   -- البصمة لا تبقى في الوثيقة، ووقت التغيير يبقى
  if new.col = 'tacc' then select user_id into u from trainee_account where trainee_id = new.id; else select id into u from app_user where legacy_id = new.id; end if;
  if u is not null then
    if auth.uid() = u then keep := nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'session_id', '')::uuid; end if;
    delete from auth.refresh_tokens t where t.user_id::text = u::text and (keep is null or t.session_id is distinct from keep);
    delete from auth.sessions x where x.user_id = u and (keep is null or x.id <> keep);
  end if;
  if new.col = 'tacc' then
    if coalesce(new.data->>'pwBy', '') <> new.id then return null; end if;      -- كلمة أصدرها موظف: لها سجلها، وليست تغييراً من المتدرب
    who := 'المتدرب ' || coalesce(acct_name(new.id), '') || ' (الرقم التدريبي ' || new.id || ')';
  else
    self := auth.uid() is null or my_legacy() = new.id; if not self then return null; end if;
    ref := new.data->>'username'; who := coalesce(new.data->>'name', '') || ' (اسم المستخدم ' || ref || ')';
  end if;
  for a in select id from doc where col = 'accounts' and data->>'role' = 'admin' and coalesce((data->>'active')::boolean, true) and id <> new.id loop
    perform svc_notify('s', a.id, 'pw', ref, null, 'قام ' || who || ' بتغيير كلمة المرور بنجاح. المنصة: حاضر. الوقت: ' || to_char(at at time zone 'Asia/Riyadh', 'YYYY/MM/DD HH24:MI') || '. حالة العملية: ناجحة.',
      'pw-' || new.id || '-' || extract(epoch from at)::text);
  end loop;
  return null;
end $$;
revoke all on function acct_pw_notify() from public, anon, authenticated;
create or replace trigger z9_pw_notify after update on doc for each row when (new.col in ('tacc', 'accounts')) execute function acct_pw_notify();

-- ---------- تنظيف ----------
create or replace function otp_clean() returns void language sql security definer set search_path = public as $$
  delete from pw_otp_ip where at < now() - interval '2 days'; delete from pw_otp where at < now() - interval '90 days'; $$;
revoke all on function otp_clean() from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.schedule('haader-otp-clean', '40 0 * * *', 'select public.otp_clean()'); end if;
end $$;
