-- =====================================================================
-- 44: إيقاف المزامنة مع رايات يُفرض على الخادم في كل المسارات
-- إيقاف الخدمة من «إدارة التكامل والمزامنة» كان يمنع تذاكر الجسر وحدها. هنا يشمل أيضاً
-- حفظ قراءة درجات رايات من ملف أو لصق، واعتماد درجاتها في حاضر.
-- لا يغيّر هذا الملف حالة أي خدمة. الإيقاف نفسه بـ ctl_service_set أو من اللوحة.
-- الرجوع: rollback/44_rayat_stop.sql
-- =====================================================================
create or replace function rayat_need(p_svc text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce((select enabled from integ_service where id = p_svc), false) then
    raise exception 'المزامنة مع رايات متوقفة. يعيد فتحها مسؤول المنصة من «إدارة التكامل والمزامنة».' using errcode = '42501';
  end if;
end $$;
revoke all on function rayat_need(text) from public, anon, authenticated;

do $m$
declare f text; d text; n text;
begin
  foreach f in array array['rayat_read_save', 'grade_sync_apply'] loop
    d := pg_get_functiondef(('public.' || f || '(jsonb)')::regprocedure);
    if d like '%rayat_need(%' then continue; end if;
    n := regexp_replace(d, E'\nbegin\n', E'\nbegin\n  perform rayat_need(''rayat.grades_pull'');\n');
    if n = d then raise exception '44: لم يُعثر على بداية %', f; end if;
    execute n;
  end loop;
end $m$;
