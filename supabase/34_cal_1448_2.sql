-- حاضر: التقويم التدريبي الرسمي للفصل التدريبي الثاني 1448/1449هـ (2027م)
-- المصدر: التقويم التدريبي للمنشآت التدريبية بالمؤسسة، وتوزيع أسابيع الفصل الثاني (نسخة 1).
-- إضافة فقط: لا يمس الفصل النشط ولا أي سجل قائم. لا يعمل إن كان للفصل تواريخ أو تقويم محفوظ، فلا يمحو تعديلاً لاحقاً.
-- النهاية 2027-06-23: آخر يوم قبل «بداية إجازة نهاية العام» (2027-06-24)، ويعدّلها المسؤول من «الفصول التدريبية».
-- التراجع:
--   delete from doc_term where term='1448-2' and col='meta' and id='calendar';
--   update term set starts=null, ends=null, starts_h=null, ends_h=null where id='1448-2' and status='future';
do $$
declare s date := '2027-01-17'; e date := '2027-06-23'; cal jsonb; n int;
begin
  perform 1 from term where id = '1448-2' and status = 'future' and starts is null and ends is null for update;
  if not found or exists (select 1 from doc_term where term = '1448-2' and col = 'meta' and id = 'calendar') then
    raise notice 'الفصل 1448-2 محدد التواريخ أو له تقويم، فلم يتغير شيء'; return;
  end if;

  -- أسابيع التدريب: 1-6 قبل عيد الفطر، 7-14 بعده، 15-19 بعد عيد الأضحى
  with d as (
    select g::date d, extract(dow from g)::int w from generate_series(s, '2027-06-26'::date, interval '1 day') g
  ), k as (
    select d, w, case
        when d between '2027-02-28' and '2027-03-13' then 'إجازة عيد الفطر'
        when d between '2027-05-09' and '2027-05-22' then 'إجازة عيد الأضحى'
        else term_week_name((d - s) / 7 + 1 - case when d >= '2027-05-23' then 4 when d >= '2027-03-14' then 2 else 0 end) end wk
    from d
  ), v as (
    select d, w, wk, case
        when d >= '2027-06-24' then 'إجازة نهاية العام'
        when d between '2027-02-19' and '2027-02-22' then 'إجازة يوم التأسيس'
        when d between '2027-02-26' and '2027-03-13' then 'إجازة عيد الفطر'
        when d between '2027-05-07' and '2027-05-22' then 'إجازة عيد الأضحى'
        when w in (5, 6) then 'عطلة نهاية الأسبوع'
        when d >= '2027-06-13' then 'الاختبارات النهائية'
        else '' end ev
    from k
  )
  select jsonb_build_object('rows', jsonb_agg(jsonb_build_array(d - date '1899-12-30', hijri_of(d),
      (array['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'])[w + 1], wk, ev, case when ev = '' then 'نعم' else 'لا' end) order by d))
    into cal from v;

  update term set starts = s, ends = e, starts_h = hijri_of(s), ends_h = hijri_of(e), updated_at = now() where id = '1448-2';
  insert into doc_term (term, col, id, data, crn, updated_at, updated_by) values ('1448-2', 'meta', 'calendar', cal, null, now(), null);
  update doc_term set data = jsonb_set(data, '{dates}', term_dates_of(cal, data->'meets')), updated_at = now() where term = '1448-2' and col = 'sections';
  get diagnostics n = row_count;
  perform term_logit('1448-2', 'update', jsonb_build_object('starts', s, 'ends', e, 'starts_h', hijri_of(s), 'ends_h', hijri_of(e),
    'calendar_days', jsonb_array_length(cal->'rows'), 'sections', n, 'source', 'التقويم التدريبي الرسمي 1448/1449'));
end $$;
