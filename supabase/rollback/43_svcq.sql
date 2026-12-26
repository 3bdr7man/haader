-- تراجع عن 43_svcq.sql: تعود الإشعارات كما كانت، ويتوقف الصف والتصحيح. الطلبات وما صُحّح منها تبقى كما هي.
drop trigger if exists a4_svc_seq on doc;
drop trigger if exists z_svc_notify on doc;
create trigger z_svc_notify after insert or update on doc for each row when (new.col in ('dreq', 'sreq')) execute function svc_doc_notify();
drop function if exists svc_correct(text, jsonb), svc_queue(), svc_check(jsonb), svc_seq_guard();
notify pgrst, 'reload schema';
