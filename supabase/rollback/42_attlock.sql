-- تراجع عن 42_attlock.sql. لإعادة فتح التحضير وحده يكفي: delete from att_lock;
drop trigger if exists a01_att_lock on doc; drop trigger if exists a01_att_lock_qr on doc; drop trigger if exists a01_att_lock_del on doc;
drop function if exists att_lock_set(jsonb), att_lock_state(), att_lock_guard(), att_locked(text);
-- يبقى الجدولان att_lock وatt_lock_log للسجل
