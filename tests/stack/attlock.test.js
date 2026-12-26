// إغلاق التحضير بنهاية الفصل: كل مسارات الكتابة، والجدولة، وإعادة الفتح، والصلاحيات. بيانات مصطنعة.
const L = require('./lib'); const { sql, check, login, rpc, docMerge, docSet, docGet } = L; const { PW, id, seed } = require('./terms-seed');
const marks = () => sql(`select md5(string_agg(id || data::text, '' order by id)) from doc where col = 'marks'`);
const bad = (r) => !r.ok && /أُغلق تحضير الفصل/.test(JSON.stringify(r.body));
(async () => {
  seed(); sql('truncate att_lock_log; delete from att_lock');
  const T = {}; for (const [k, u, p] of [['a', 'aalkhathami', PW.admin], ['t1', 't.ahmed', PW.t1], ['h', 'head1', PW.head], ['v', 'user_999', PW.view]]) T[k] = (await login(u, p)).token;
  const put = (t, c, n, v) => docMerge('marks', c, { m: { [id(n)]: { d14480317: v } } }, T[t]), set = (t, p) => rpc('att_lock_set', { p }, T[t]);
  check('قبل الإغلاق: المدرب يسجّل', (await put('t1', '63854', 2, 'ح')).ok);
  check('الإغلاق للمسؤول وحده', (await Promise.all(['t1', 'h', 'v'].map((k) => set(k, { act: 'close', why: 'نهاية الفصل' })))).every((r) => !r.ok) && !(await rpc('att_lock_set', { p: { act: 'close', why: 'نهاية' } })).ok);
  check('السبب إلزامي', !(await set('a', { act: 'close' })).ok);
  let r = await set('a', { act: 'close', at: new Date(Date.now() + 3600e3).toISOString(), why: 'نهاية الفصل' });
  check('إغلاق مجدول: لا يمنع قبل موعده', r.ok && r.body.on === false && (await put('t1', '63854', 2, 'غ')).ok, r.body);
  r = await set('a', { act: 'close', why: 'نهاية الفصل' }); const m0 = marks();
  check('الإغلاق الفوري يبدأ في الحال', r.ok && r.body.on === true, r.body);
  check('المدرب والمسؤول: لا تعديل ولا إدخال', bad(await put('t1', '63854', 2, 'ح')) && bad(await put('a', '74306', 7, 'ح')));
  check('الاستبدال الكامل والحذف ممنوعان', bad(await docSet('marks', '63854', { m: {} }, T.a)) && (await L.docDel('marks', '63854', T.a), marks() === m0));
  check('التحضير الجماعي وجلسة QR ممنوعان', !(await rpc('att_save', { p_id: 'TESTOP-1-abcdefgh', p_crn: '63857', p_date: '17/03/1448', p_set: { [id(6)]: 'ح' } }, T.t1)).ok && bad(await L.docAdd('qrs', 'q' + Date.now(), { crn: '63854', d: '17/03/1448', by: 'x' }, T.a)));
  let e = ''; try { sql(`select dreq_set_marks('63854', '${id(1)}', '{"d14480317":"ح"}', '{}')`); } catch (x) { e = String(x.stderr || x); }
  check('مسارات النظام (الأعذار والإعادة والاستثناء) ممنوعة', /أُغلق تحضير الفصل/.test(e));
  check('السجلات كما هي ومتاحة للاطلاع', marks() === m0 && (await docGet('marks', '63854', T.t1)).body.length === 1 && (await docGet('marks', '63854', T.h)).body.length === 1);
  check('الدرجات والملاحظات تبقى متاحة', (await docMerge('notes', '63854', { n: { [id(2)]: { d14480317: 'ملاحظة' } } }, T.t1)).ok && (await docMerge('gmarks', '63854', { g: { [id(3)]: { LAB2: 16 } } }, T.t1)).ok);
  r = await set('a', { act: 'open_sec', crns: ['63857'], why: 'تصحيح غياب' });
  check('إعادة فتح شعبة واحدة', r.ok && (await put('t1', '63857', 6, 'ح')).ok && bad(await put('t1', '63854', 2, 'ح')));
  r = await set('a', { act: 'close_sec', crns: ['63857'], why: 'انتهى التصحيح' }); check('إغلاقها من جديد', r.ok && bad(await put('t1', '63857', 6, 'غ')));
  const s = (await rpc('att_lock_state', {}, T.t1)).body, sa = (await rpc('att_lock_state', {}, T.a)).body;
  check('الحالة للجميع والسجل للمسؤول', s.on && s.log === null && sa.log.length === 4 && sa.log.every((x) => x.why && x.by_name), [s, sa.log && sa.log.length]);
  check('لا وصول مباشر للجداول', !(await L.req('/rest/v1/att_lock?select=*', { token: T.a })).ok && !(await rpc('att_lock_state')).ok);
  sql(`update term set status = 'closed' where id = '1448-1'; update term set status = 'active' where id = '1448-2'`);
  check('الفصل التالي يبدأ مفتوحاً', sql(`select att_locked('63854')`) === 'f'); sql(`update term set status = 'future' where id = '1448-2'; update term set status = 'active' where id = '1448-1'`);
  r = await set('a', { act: 'open', why: 'تمديد' }); check('إعادة الفتح للجميع', r.ok && !r.body.on && (await put('t1', '63854', 2, 'ح')).ok);
  sql('truncate att_lock_log; delete from att_lock'); L.done('إغلاق التحضير: الخادم');
})().catch((x) => { console.error(x); process.exit(1); });
