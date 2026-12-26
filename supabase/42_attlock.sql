-- إغلاق التحضير بنهاية الفصل: قفل على الخادم للتحضير وحده، بوقت بدء محدد، يسري على كل الحسابات ومنها المسؤول، وعلى كل المسارات
-- (الكشف، والتحضير الجماعي، وQR، والاستثناء، والأعذار، والإعادة). لا يحذف سجلاً ولا يغيّره، ولا يمس الدرجات ولا القراءة ولا الرفع إلى رايات.
-- القفل مرتبط بمعرّف الفصل: الفصل القادم يبدأ مفتوحاً. التراجع: rollback/42_attlock.sql، أو إعادة الفتح من الواجهة بسبب مكتوب.
create table if not exists att_lock (
  term text primary key references term (id), at timestamptz not null, open_crns text[] not null default '{}',
  by_name text, why text, updated_at timestamptz not null default now());
create table if not exists att_lock_log (
  id bigint generated always as identity primary key, at timestamptz not null default now(), term text not null, act text not null check (act in ('close', 'open', 'open_sec', 'close_sec')),
  crns text[], lock_at timestamptz, why text, by_uid uuid, by_name text);
alter table att_lock enable row level security; alter table att_lock_log enable row level security;
revoke all on att_lock, att_lock_log from public, anon, authenticated;

create or replace function att_locked(p_crn text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from att_lock l where l.term = term_active_id() and l.at <= now() and not (p_crn = any (l.open_crns)))
$$;
create or replace function att_lock_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare c text := case when tg_op = 'DELETE' then old.id when new.col = 'qrs' then coalesce(new.data->>'crn', new.crn) else new.id end;
begin
  if tg_op = 'DELETE' then if coalesce(old.data->'m', '{}') = '{}' then return old; end if;
  elsif new.col = 'marks' and coalesce(new.data->'m', '{}') = coalesce(case when tg_op = 'UPDATE' then old.data->'m' end, '{}') then return new; end if;
  if att_locked(c) then raise exception 'أُغلق تحضير الفصل، فلم يُحفظ التعديل في الشعبة %. السجلات محفوظة للاطلاع، ويعيد مسؤول المنصة الفتح بسبب مكتوب.', c using errcode = 'P0001'; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists a01_att_lock on doc; drop trigger if exists a01_att_lock_qr on doc; drop trigger if exists a01_att_lock_del on doc;
create trigger a01_att_lock before insert or update on doc for each row when (new.col = 'marks') execute function att_lock_guard();
create trigger a01_att_lock_qr before insert on doc for each row when (new.col = 'qrs') execute function att_lock_guard();
create trigger a01_att_lock_del before delete on doc for each row when (old.col = 'marks') execute function att_lock_guard();

create or replace function att_lock_state() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare a text := term_active_id(); l att_lock;
begin
  if me_role() is null then raise exception 'انتهت الجلسة. سجّل الدخول من جديد.' using errcode = '42501'; end if;
  select * into l from att_lock where term = a;
  return jsonb_build_object('term', a, 'name', (select name from term where id = a), 'at', l.at, 'on', coalesce(l.at <= now(), false), 'open', coalesce(l.open_crns, '{}'), 'by', l.by_name, 'now', now(), 'admin', me_role() = 'admin',
    'due', (select count(*) from att_days() d where d.state in ('none', 'part')),
    'log', case when me_role() = 'admin' then coalesce((select jsonb_agg(to_jsonb(x) - 'by_uid' order by x.id desc) from (select * from att_lock_log where term = a order by id desc limit 30) x), '[]'::jsonb) end);
end $$;

-- p: {act: close|open|open_sec|close_sec, at: وقت البدء (close فقط، وغيابه يعني الآن), crns: […], why}
create or replace function att_lock_set(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare a text; k text := p->>'act'; w text := left(btrim(coalesce(p->>'why', '')), 300); nm text := (select name from app_user where id = auth.uid()); t timestamptz; cs text[]; l att_lock;
begin
  if coalesce(me_role(), '') <> 'admin' then raise exception 'إغلاق التحضير وإعادة فتحه لمسؤول المنصة وحده.' using errcode = '42501'; end if;
  a := term_active_id(); if a is null then raise exception 'لا يوجد فصل تدريبي نشط.' using errcode = 'P0001'; end if;
  if char_length(w) < 3 then raise exception 'اكتب السبب باختصار، ويُحفظ في السجل.' using errcode = 'P0001'; end if;
  select * into l from att_lock where term = a for update;
  select coalesce(array_agg(distinct x), '{}') into cs from jsonb_array_elements_text(case when jsonb_typeof(p->'crns') = 'array' then p->'crns' else '[]' end) x where exists (select 1 from doc where col = 'sections' and id = x);
  if k = 'close' then
    begin t := coalesce(nullif(p->>'at', '')::timestamptz, now()); exception when others then raise exception 'وقت الإغلاق غير صحيح.' using errcode = 'P0001'; end;
    if t > (select ends + 1 from term where id = a) then raise exception 'وقت الإغلاق بعد نهاية الفصل.' using errcode = 'P0001'; end if;
    insert into att_lock (term, at, by_name, why) values (a, t, nm, w) on conflict (term) do update set at = excluded.at, open_crns = '{}', by_name = nm, why = w, updated_at = now(); cs := null;
  elsif l.term is null then raise exception 'التحضير مفتوح أصلاً.' using errcode = 'P0001';
  elsif k = 'open' then t := l.at; cs := null; delete from att_lock where term = a;
  elsif k in ('open_sec', 'close_sec') then
    if cardinality(cs) = 0 then raise exception 'حدد الشعبة.' using errcode = 'P0001'; end if; t := l.at;
    update att_lock set open_crns = case when k = 'open_sec' then (select array_agg(distinct x) from unnest(open_crns || cs) x) else coalesce((select array_agg(x) from unnest(open_crns) x where x <> all (cs)), '{}') end, updated_at = now() where term = a;
  else raise exception 'إجراء غير معروف.' using errcode = 'P0001'; end if;
  insert into att_lock_log (term, act, crns, lock_at, why, by_uid, by_name) values (a, k, cs, t, w, auth.uid(), nm);
  return att_lock_state();
end $$;
revoke all on function att_locked(text), att_lock_guard(), att_lock_state(), att_lock_set(jsonb) from public, anon, authenticated;
grant execute on function att_lock_state(), att_lock_set(jsonb) to authenticated;
notify pgrst, 'reload schema';
