-- 33_rayat_board.sql — حالة رصد الدرجات في رايات، وقاعدة الصفر، ومؤشرات اللوحة
-- • الحالة تُحسب من آخر قراءة محفوظة من رايات (rayat_read)، لا من درجات حاضر، ولكل من النظري والعملي وحده.
-- • «رُصدت» شرطها ألا تبقى خانة فارغة في رايات، أو أن يؤكد المدرب اكتمالها (rayat_done) فتظهر الخانة الباقية للمراجعة.
-- • grade_zero_fill: صفر لمن لا درجة له، في مكوّن اكتمل رصده في رايات وحده، ولمن هو في قائمة رصد رايات وحده. لا يمس درجة محفوظة، وكل خانة تُسجَّل.
-- • لا يكتب شيء هنا في رايات.

alter table rayat_read drop constraint if exists rayat_read_src_check;
alter table rayat_read add constraint rayat_read_src_check check (src in ('file', 'bridge', 'page'));

create table if not exists rayat_done (
  id bigint generated always as identity primary key, at timestamptz not null default now(), term text not null default term_active_id(),
  crn text not null, part text not null, note text not null default '', by_uid uuid not null, by_name text not null
);
alter table rayat_done enable row level security;
revoke all on rayat_done from public, anon, authenticated, service_role;
drop trigger if exists a_rayat_done_row on rayat_done;
create trigger a_rayat_done_row before update or delete on rayat_done for each row execute function grade_edit_frozen();

-- مصدر القراءة 'page': من صفحة «الدرجات المركبة» في رايات
do $$ declare s text := pg_get_functiondef('rayat_read_save(jsonb)'::regprocedure); begin
  s := replace(s, $q$case when p->>'src' = 'bridge' then 'bridge' else 'file' end$q$, $q$case when p->>'src' in ('bridge', 'page') then p->>'src' else 'file' end$q$);
  if strpos(s, $q$'bridge', 'page'$q$) = 0 then raise exception 'rayat_read_save تغيّرت'; end if; execute s;
end $$;

-- آخر قراءة لكل مكوّن في الفصل النشط: سطر لكل متدرب في قائمة رايات
create or replace function rayat_last(p_crn text) returns table (k text, at timestamptz, src text, tid text, name text, v numeric)
language sql stable security definer set search_path = public as $$
  with l as (select distinct on (c.k) c.k, r.at, r.src, r.rows, r.names from rayat_read r, jsonb_object_keys(r.comps) c(k) where r.crn = p_crn and r.term = term_active_id() order by c.k, r.at desc)
  select l.k, l.at, l.src, t.key, coalesce(l.names->>t.key, ''), grade_num(t.value->l.k) from l, jsonb_each(l.rows) t where t.value ? l.k
$$;

create or replace function rayat_part_done(p_crn text, p_part text) returns boolean language sql stable security definer set search_path = public as $$
  with c as (select y->>'k' k from doc d, jsonb_array_elements(d.data->'comps') y where d.col = 'gsec' and d.id = p_crn and y->>'part' = p_part),
  s as (select c.k, count(l.tid) n, count(l.v) h from c left join rayat_last(p_crn) l on l.k = c.k group by c.k)
  select coalesce(bool_and(n > 0 and (h = n or (h > 0 and exists (select 1 from rayat_done x where x.term = term_active_id() and x.crn = p_crn and x.part = p_part)))), false) from s
$$;

create or replace function grade_zero_fill(p_crn text, p_dry boolean default true) returns jsonb language plpgsql security definer set search_path = public as $$
declare me text := my_legacy(); sec jsonb; mk jsonb; c jsonb; r jsonb; i jsonb; its jsonb; vk text; vid text; nm text; g text; sm numeric; n0 int; x numeric; s0 jsonb; patch jsonb := '{}'::jsonb; out jsonb := '[]'::jsonb;
  iso text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'); one jsonb;
begin
  if me_role() is null or me is null or grade_owner(p_crn) is distinct from me or not grade_may(p_crn) then raise exception 'قاعدة الصفر لمدرب الشعبة وحده.' using errcode = '42501'; end if;
  select data into sec from doc where col = 'gsec' and id = p_crn for update;
  g := grade_gate(sec); if g is not null and not p_dry then raise exception '%', g using errcode = 'P0001'; end if;
  select data into mk from doc where col = 'gmarks' and id = p_crn for update; mk := coalesce(mk, '{}'::jsonb);
  select name into nm from app_user where id = auth.uid();
  for c in select y from jsonb_array_elements(sec->'comps') y loop
    vk := c->>'k';
    -- المكوّن مكتمل في رايات: كل خاناته مرصودة، أو أكد المدرب اكتمال جزئه أو اكتماله هو
    if not exists (select 1 from rayat_last(p_crn) l where l.k = vk having count(*) > 0 and (count(l.v) = count(*) or (count(l.v) > 0 and (rayat_part_done(p_crn, c->>'part') or exists (select 1 from rayat_done x where x.term = term_active_id() and x.crn = p_crn and x.part = vk))))) then continue; end if;
    its := case when jsonb_typeof(sec->'items'->vk) = 'array' then sec->'items'->vk end;
    for r in select y from jsonb_array_elements(sec->'rows') y where coalesce((y->>'el')::boolean, false) and exists (select 1 from rayat_last(p_crn) l where l.k = vk and l.tid = y->>'id') loop
      vid := r->>'id'; if grade_num(mk->'g'->vid->vk) is not null then continue; end if;
      sm := 0; n0 := 0; s0 := '{}'::jsonb;
      if its is not null then
        for i in select y from jsonb_array_elements(its) y loop
          x := grade_num(mk->'s'->vid->vk->(i->>'n')); if x is null then n0 := n0 + 1; s0 := s0 || jsonb_build_object(i->>'n', 0); else sm := sm + x; end if;
        end loop;
      end if;
      sm := trim_scale(round(sm, 2)); g := grade_check(vk, sm, (c->>'max')::numeric); if g is not null then raise exception '%: %', r->>'name', g using errcode = 'P0001'; end if;
      one := jsonb_build_object('g', jsonb_build_object(vid, jsonb_build_object(vk, sm)), 't', jsonb_build_object(vid, jsonb_build_object(vk, jsonb_build_array(iso, me))));
      if its is not null then one := one || jsonb_build_object('s', jsonb_build_object(vid, jsonb_build_object(vk, s0))); end if;
      patch := jsonb_deep_merge(patch, one);
      out := out || jsonb_build_object('tid', vid, 'name', r->>'name', 'k', vk, 'items', s0, 'total', sm, 'n', greatest(n0, case when its is null then 1 else 0 end));
      if not p_dry then
        insert into grade_edit (id, key, crn, course, trainee_id, trainee_name, comp, item, label, max_val, old_val, new_val, comp_old, comp_new, by_uid, by_legacy, by_name, reason, src)
        select z.i, z.i, p_crn, coalesce(sec->>'name', ''), vid, r->>'name', vk, z.it, coalesce(nullif(z.it, ''), nullif(c->>'desc', ''), vk), z.mx, null, 0, null, sm, auth.uid(), me, coalesce(nm, me), 'قاعدة الصفر: لا درجة مسجلة في مكوّن اكتمل رصده في رايات', 'zero'
        from (select 'GE' || to_char(clock_timestamp() at time zone 'Asia/Riyadh', 'YYMMDDHH24MISS') || '-' || p_crn || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)) i, q.it, q.mx
          from (select y->>'n' it, (y->>'max')::numeric mx from jsonb_array_elements(coalesce(its, '[]')) y where s0 ? (y->>'n') union all select '', (c->>'max')::numeric where its is null) q) z;
      end if;
    end loop;
  end loop;
  if not p_dry and patch <> '{}'::jsonb then
    perform set_config('haader.sys', '1', true);
    insert into doc (col, id, data) values ('gmarks', p_crn, patch) on conflict (col, id) do update set data = jsonb_deep_merge(doc.data, excluded.data);
    perform set_config('haader.sys', '', true);
    -- التحقق من المحفوظ فعلاً
    select data into mk from doc where col = 'gmarks' and id = p_crn;
    if exists (select 1 from jsonb_array_elements(out) o where grade_num(mk->'g'->(o->>'tid')->(o->>'k')) is distinct from (o->>'total')::numeric) then raise exception 'لم تُحفظ الدرجات، فأُلغيت العملية كاملة.' using errcode = 'P0001'; end if;
  end if;
  return jsonb_build_object('dry', p_dry, 'crn', p_crn, 'cells', (select coalesce(sum((o->>'n')::int), 0) from jsonb_array_elements(out) o), 'trainees', (select count(distinct o->>'tid') from jsonb_array_elements(out) o), 'rows', out);
end $$;

-- لوحة الرصد: سطر لكل جزء (نظري أو عملي) من كل شعبة رصد يراها المستخدم
create or replace function grade_board() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare rl text := me_role(); me text := my_legacy(); res jsonb := '[]'::jsonb; d record; p text; ks text[]; cs jsonb; dif jsonb; bl jsonb; outr jsonb; cnf jsonb; z jsonb; n int; ok int; full_n int; rd timestamptz;
begin
  if rl is null or me is null then raise exception 'سجّل الدخول أولاً.' using errcode = '42501'; end if;
  for d in select g.id, g.data sec, coalesce(m.data, '{}'::jsonb) mk from doc g left join doc m on m.col = 'gmarks' and m.id = g.id
    where g.col = 'gsec' and (rl in ('admin', 'head', 'viewer') or grade_owner(g.id) = me) order by g.data->>'code', g.id loop
    for p in select y->>'part' from jsonb_array_elements(d.sec->'comps') y group by 1 order by 1 desc loop
      select array_agg(y->>'k' order by y->>'k') into ks from jsonb_array_elements(d.sec->'comps') y where y->>'part' = p;
      with l as (select * from rayat_last(d.id) where k = any(ks)),
      h as (select l.*, grade_num(d.mk->'g'->l.tid->l.k) hv, (select y from jsonb_array_elements(d.sec->'rows') y where y->>'id' = l.tid limit 1) r from l)
      select max(h.at),
        coalesce(jsonb_agg(jsonb_build_object('tid', tid, 'name', coalesce(r->>'name', h.name), 'k', k, 'r', v, 'h', hv) order by k, tid) filter (where v is not null and v is distinct from hv), '[]'),
        coalesce(jsonb_agg(jsonb_build_object('tid', tid, 'name', coalesce(r->>'name', h.name), 'k', k, 'h', hv) order by k, tid) filter (where v is null), '[]'),
        count(distinct tid)::int, count(*) filter (where v is not null and v is not distinct from hv)::int
        into rd, dif, bl, n, ok from h;
      select jsonb_agg(jsonb_build_object('k', y->>'k', 'desc', y->>'desc', 'max', y->'max', 'n', q.n, 'have', q.h, 'hd', q.hd) order by y->>'k') into cs from jsonb_array_elements(d.sec->'comps') y,
        lateral (select count(l.tid)::int n, count(l.v)::int h, count(grade_num(d.mk->'g'->l.tid->l.k))::int hd from rayat_last(d.id) l where l.k = y->>'k') q where y->>'part' = p;
      select count(*)::int into full_n from (select l.tid from rayat_last(d.id) l where l.k = any(ks) group by l.tid having count(distinct l.k) = array_length(ks, 1) and count(grade_num(d.mk->'g'->l.tid->l.k)) = array_length(ks, 1)) q;
      select coalesce(jsonb_agg(jsonb_build_object('tid', y->>'id', 'name', y->>'name', 'st', y->>'st') order by y->>'id'), '[]') into outr from jsonb_array_elements(d.sec->'rows') y
        where coalesce((y->>'el')::boolean, false) and n > 0 and not exists (select 1 from rayat_last(d.id) l where l.k = any(ks) and l.tid = y->>'id');
      select jsonb_build_object('at', x.at, 'by', x.by_name, 'note', x.note) into cnf from rayat_done x where x.term = term_active_id() and x.crn = d.id and x.part = p order by x.at desc limit 1;
      select jsonb_build_object('cells', count(*), 'tids', coalesce(jsonb_agg(distinct e.trainee_id), '[]')) into z from grade_edit e where e.term = term_active_id() and e.crn = d.id and e.src = 'zero' and e.comp = any(ks);
      res := res || jsonb_build_object('g', d.id, 'crn', case when p = 'عملي' and coalesce(d.sec->>'pair', '') <> '' then d.sec->>'pair' else d.id end, 'part', p, 'code', d.sec->>'code', 'name', d.sec->>'name', 'term', d.sec->>'term',
        'done', rayat_part_done(d.id, p), 'at', rd, 'comps', cs, 'n', n, 'ok', ok, 'full', full_n, 'dif', dif, 'blank', bl, 'out', outr, 'conf', cnf, 'zero', z,
        'zt', (select coalesce(jsonb_agg(distinct t.key), '[]') from jsonb_each(case when jsonb_typeof(d.mk->'g') = 'object' then d.mk->'g' else '{}' end) t where exists (select 1 from unnest(ks) u where grade_num(t.value->u) = 0)));
    end loop;
  end loop;
  return jsonb_build_object('at', now(), 'rows', res);
end $$;

revoke all on function rayat_last(text), rayat_part_done(text, text), grade_zero_fill(text, boolean), grade_board() from public, anon, authenticated;
grant execute on function grade_zero_fill(text, boolean), grade_board() to authenticated;
notify pgrst, 'reload schema';
