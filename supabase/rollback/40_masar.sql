-- يلغي خادم مسار. خذ نسخة احتياطية أولاً: تُحذف جداول مسار ببياناتها، ولا يُمس شيء من حاضر.
do $$ declare f record; begin for f in select p.oid::regprocedure::text sg from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'masar\_%' loop execute 'drop function ' || f.sg || ' cascade'; end loop; end $$;
drop table if exists masar_doc, masar_state, masar_lock, masar_key, masar_peer, masar_msg;
