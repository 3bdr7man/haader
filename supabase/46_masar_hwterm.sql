-- =====================================================================
-- مسار: إعداد الواجبات لكل فصل وثيقته config/hw_<الفصل> (والفصل الأول 1448-1 على config/hw كما هو).
-- المدرب صاحب صلاحية الدرجات يكتبها كما كان يكتب config/hw. لا صلاحية جديدة لغيره، ولا تتغير قراءة أحد.
-- الرجوع: rollback/46_masar_hwterm.sql
-- =====================================================================
create or replace function masar_may(w jsonb, p text, op text) returns boolean language plpgsql stable security definer set search_path = public as $$
declare k text := w->>'k'; c text := split_part(p, '/', 1); i text := split_part(p, '/', 2); me text := auth.uid()::text; old jsonb; staff boolean := k in ('admin', 'trainer', 'viewer'); ed boolean := k in ('admin', 'trainer');
begin
  if p !~ '^[A-Za-z0-9_]+(/[A-Za-z0-9_][A-Za-z0-9_.-]*)+$' or length(p) > 200 then return false; end if;
  if c = 'config' then
    if op = 'r' then return k <> 'trainee' or i not like 'roster\_%'; end if;
    if i in ('roster', 'secs') then return false; end if;                                -- الكشف من حاضر، والشعب لها دالتها
    if k = 'admin' then return true; end if;                                             -- ومنه حفظ كشف فصل منتهٍ: config/roster_<الفصل>
    return k = 'trainer' and (i in ('trainers', 'remedial', 'xams', 'xbank', 'exams') or (i ~ '^hw(_1[4-9][0-9]{2}-[123])?$' and coalesce((w->'perms'->>'grading')::boolean, false)));
  elsif c in ('results', 'xm', 'fails') then
    if k = 'trainee' then return i = me; end if;
    if c = 'xm' and i = me then return true; end if;
    if op = 'w' then return ed and i like 'imp\_%' and c <> 'fails'; end if;
    return staff;
  elsif c = 'xsim' then return ed and (i = me or k = 'admin');
  elsif c = 'xap' then return case when i like 'e\_%' then op = 'r' or ed else staff and (op = 'r' or k = 'admin') end;
  elsif c = 'audit' then return case when op = 'r' then k = 'admin' else true end;
  elsif c in ('gb', 'gblog') then return staff and (op = 'r' or ed);
  elsif c = 'dev' then return op = 'r' or k = 'admin';
  elsif c in ('devlog', 'devsnap') then return k = 'admin';
  end if; return false;
end $$;
