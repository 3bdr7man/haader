-- الرجوع عن 44: يزيل الفحص من الدالتين، ولا يغيّر حالة أي خدمة ولا أي بيانات
do $m$
declare f text;
begin
  foreach f in array array['rayat_read_save', 'grade_sync_apply'] loop
    execute replace(pg_get_functiondef(('public.' || f || '(jsonb)')::regprocedure), E'  perform rayat_need(''rayat.grades_pull'');\n', '');
  end loop;
end $m$;
drop function if exists rayat_need(text);
