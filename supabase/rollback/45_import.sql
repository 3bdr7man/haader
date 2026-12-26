-- تراجع عن 45_import.sql: يتوقف الاستيراد من الملفات. ما استُورد يبقى، وجدول import_file يبقى بملفاته وقيمه السابقة (chg).
drop function if exists import_preview(jsonb), import_ctx(text, text), import_apply(jsonb), import_ref(jsonb), import_log(text, text), import_get(uuid), import_events(),
  import_calendar(text, jsonb), import_mentors(text, jsonb, text), import_roster(text, jsonb, text), import_store(jsonb, text), import_term(text, text), import_type(text, bytea), import_need(text, text), import_norm(text);
notify pgrst, 'reload schema';
