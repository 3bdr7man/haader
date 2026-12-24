// إغلاق حسابات المتدربين بنهاية الفصل وإعادة تفعيلها، على فصل محاكى بتواريخ تجريبية. بيانات مصطنعة.
const L = require('./lib'); const { sql, check, login, rpc, docGet, docMerge, docSet } = L; const { IDS, PW, N, id, seed } = require('./terms-seed');
const j = (o) => "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb";
const put = (c, i, d) => sql(`set haader.sys = '1'; insert into doc (col, id, data) values ('${c}', '${i}', ${j(d)}) on conflict (col, id) do update set data = excluded.data`);
const day = (d) => sql(`create or replace function riyadh_today() returns date language sql stable set search_path = public as $$ select date '${d}' $$`);
const tick = () => JSON.parse(sql('select term_close_tick()')), st = (n) => sql(`select st || '|' || coalesce(closed_term, '') from trainee_account where trainee_id = '${id(n)}'`);
const real = sql(`select pg_get_functiondef('riyadh_today()'::regprocedure)`), P = 'Old-Pass-77';
const nt = (n, k) => +sql(`select count(*) from svc_notif where to_kind = 't' and to_id = '${id(n)}' and key like '${k}%'`);
const sess = (n) => +sql(`select count(*) from auth.sessions s join trainee_account a on a.user_id = s.user_id where a.trainee_id = '${id(n)}'`);
const snap = () => sql(`select md5(string_agg(col || id || data::text, '|' order by col, id)) from doc where col not in ('tacc', 'logins')`);
(async () => {
  try {
    seed(); const pf = L.pwFields(P); for (let n = 1; n <= 8; n++) put('tacc', id(n), { id: id(n), name: N[n - 1], st: n === 7 ? 'disabled' : 'active', temp: false, note: 'سجل قديم ' + n, ...pf });
    sql(`update trainee_account set st = 'active', last_login = now() where trainee_id <> '${id(7)}'; delete from term_close; delete from term_close_run; delete from svc_notif`);
    sql(`update term set starts = '2027-01-17', ends = '2027-06-23', starts_h = hijri_of('2027-01-17'), ends_h = hijri_of('2027-06-23') where id = '1448-2'`);
    day('2026-12-24'); const A = (await login('aalkhathami', PW.admin)).token, T1 = (await login('t.ahmed', PW.t1)).token, S1 = await login(id(1), P); check('المتدرب والمدرب والمسؤول يدخلون قبل النهاية', !!A && !!T1 && S1.ok);

    console.log('\n— الإعدادات —');
    let r = await rpc('term_close_state', {}, A); const t = (b, i) => b.terms.find((x) => x.id === i); check('الموعد يُحسب من التقويم: اليوم التالي للنهاية', t(r.body, '1448-1').eff === '2027-01-08' && t(r.body, '1448-1').next.starts === '2027-01-17', t(r.body, '1448-1'));
    check('والمعاينة تعدّ دون تغيير', t(r.body, '1448-1').plan.todo === 7 && t(r.body, '1448-1').plan.manual === 1 && st(1) === 'active|', t(r.body, '1448-1').plan);
    for (const [k, tk] of [['المدرب', T1], ['المتدرب', S1.token], ['الزائر', undefined]]) { const a = await rpc('term_close_state', {}, tk), b = await rpc('term_close_save', { p_term: '1448-1', p: {} }, tk), c = await rpc('term_close_tick', {}, tk), d = await rpc('term_close_now', { p_term: '1448-1', p_reason: 'تجربة' }, tk); check(`${k} لا يصل إلى الإدارة ولا إلى المهمة`, !a.ok && !b.ok && !c.ok && !d.ok); }
    r = await rpc('term_close_save', { p_term: '1448-1', p: { close_on: '2027-01-07' } }, A); check('لا يُقبل موعد قبل انتهاء الفصل', !r.ok); r = await rpc('term_close_save', { p_term: '1448-1', p: { work_end_h: '02/08/1448', close_on: '2027-01-12', days: [7, 3, 1], auto: true } }, A);
    check('يُحفظ موعد بالهجري والميلادي', r.ok && t(r.body, '1448-1').work_end === '2027-01-10' && t(r.body, '1448-1').eff === '2027-01-12', r.body && t(r.body, '1448-1'));
    r = await rpc('term_close_now', { p_term: '1448-1', p_reason: 'محاولة مبكرة' }, A); check('ولا إغلاق يدوي قبل النهاية', !r.ok);

    console.log('\n— الإشعارات —');
    tick(); check('قبل 19 يوماً: لا إشعار ولا إغلاق', nt(1, 'tcn') === 0 && st(1) === 'active|');
    day('2027-01-05'); tick(); tick(); check('قبل 7 أيام: إشعار واحد وإن تكررت المهمة', nt(1, 'tcn') === 1); check('المعطل يدوياً لا يُشعر', nt(7, 'tcn') === 0); check('والمسؤول يُشعر مرة', +sql(`select count(*) from svc_notif where to_kind = 's' and key like 'tcn%'`) === 1);
    day('2027-01-09'); tick(); day('2027-01-11'); tick(); check('ثم قبل 3 أيام واليوم الأخير', nt(1, 'tcn') === 3); check('ونص اليوم الأخير «غداً» مع التاريخ', /غداً/.test(sql(`select body from svc_notif where to_id = '${id(1)}' and key like 'tcn%' order by id desc limit 1`)));

    console.log('\n— التسجيل المبكر والإغلاق —');
    sql(`insert into doc_term (term, col, id, updated_at, data) values ('1448-2', 'sections', '91001', now(), ${j({ crn: '91001', course: 'مقرر الفصل الثاني', trainer: IDS.t1, rows: [{ id: id(2), name: N[1] }, { id: id(3), name: N[2] + ' (تم سحبه)' }] })}) on conflict do nothing`);
    const before = snap(), n0 = +sql('select count(*) from doc'), c0 = +sql('select count(*) from trainee_account'), staff = sql(`select string_agg(id || role || active, ',' order by id) from app_user`);
    day('2027-01-12'); const c = tick().closed[0]; check('أُغلق المتوقع: 6، والتحقق الفعلي مطابق', c.closed === 6 && c.verified === 6 && c.failed.length === 0 && c.next === 1 && c.sessions_left === 0, c);
    check('المسجل في الفصل القادم بقي مفتوحاً', st(2) === 'active|'); check('والمنسحب من شعبة الفصل القادم أُغلق', st(3) === 'disabled|1448-1'); check('والمعطل يدوياً كما هو', st(7) === 'disabled|');
    check('جلسة المتدرب انتهت', sess(1) === 0 && !(await rpc('trainee_me', {}, S1.token)).ok); const lx = await login(id(1), P); check('ودخوله يُرفض من الخادم', !lx.ok && /banned/.test(JSON.stringify(lx.body)));
    check('حسابات المنصة لم تتغير وتدخل', sql(`select string_agg(id || role || active, ',' order by id) from app_user`) === staff && (await login('t.ahmed', PW.t1)).ok);
    check('لا بيان محذوف ولا متغير', snap() === before && +sql('select count(*) from doc') === n0 && +sql('select count(*) from trainee_account') === c0 && sql(`select data->>'note' from doc where col = 'tacc' and id = '${id(1)}'`) === 'سجل قديم 1');
    check('والمدرب يقرأ سجل المتدرب', (await docGet('marks', '63854', T1)).body[0].data.m[id(1)].d14480310 === 'ح'); check('المهمة لا تعيد الإغلاق', tick().closed.length === 0);
    r = await rpc('login_closed', { p_user: id(1) }); check('صفحة الدخول تعرف السبب وموعد الفصل القادم', /الأول/.test(r.body.term) && /2027\/01\/17/.test(r.body.next), r.body); check('ولا تعرض شيئاً لغير المغلق', !(await rpc('login_closed', { p_user: id(7) })).body && !(await rpc('login_closed', { p_user: '449999999' })).body);
    check('المسؤول تلقى التقرير', /أُغلق 6 حساب/.test(sql(`select body from svc_notif where to_kind = 's' and key like 'tcr%'`))); const rq = await rpc('otp_begin', { p_user: id(1) }); check('واستعادة كلمة المرور لا تفتح المغلق', !rq.ok && st(1) === 'disabled|1448-1');

    console.log('\n— إعادة التفعيل —');
    r = await docMerge('sections', '63854', { note: 'تعديل' }, T1); check('تعديل شعبة الفصل المنتهي لا يعيد التفعيل', st(1) === 'disabled|1448-1');
    sql(`update doc_term set data = jsonb_set(data, '{rows}', (data->'rows') || '[{"id":"${id(1)}","name":"x"},{"id":"${id(7)}","name":"y"}]') where term = '1448-2' and id = '91001'`);
    check('التسجيل في الفصل الجديد يفعّل فوراً بالحالة السابقة', st(1) === 'active|', st(1)); check('والمعطل يدوياً لا يفعّله التسجيل', st(7) === 'disabled|'); check('وغير المسجل يبقى مغلقاً', st(4) === 'disabled|1448-1');
    const back = await login(id(1), P); check('يدخل بكلمة مروره السابقة ويجد بياناته', back.ok && JSON.stringify((await rpc('trainee_me', {}, back.token)).body).includes('63854')); check('بلا حساب مكرر', +sql(`select count(*) from trainee_account where trainee_id = '${id(1)}'`) === 1 && +sql(`select count(*) from credential where ref = '${id(1)}'`) === 1);
    check('وعلامة الإغلاق زالت من الوثيقة', sql(`select (data ? 'closed')::text || (data->>'st') from doc where col = 'tacc' and id = '${id(1)}'`) === 'falseactive'); check('وتلقى إشعار العودة', nt(1, 'tco') === 1);

    console.log('\n— التراجع الموثق —');
    r = await rpc('term_close_reopen', { p_tid: id(4), p_reason: '' }, A); check('السبب إلزامي', !r.ok); r = await rpc('term_close_reopen', { p_tid: id(4), p_reason: 'استكمال متطلبات' }, A); check('إعادة متدرب واحد', r.ok && st(4) === 'active|', r.body && r.body.message);
    const run = +sql(`select id from term_close_run where kind = 'close'`); r = await rpc('term_close_list', { p_run: run }, A); check('التقرير يعرض كل حساب وحالته الآن', r.body.length === 6 && r.body.find((x) => x.id === id(5)).now === 'closed' && r.body.find((x) => x.id === id(4)).now === 'active', r.body);
    r = await rpc('term_close_undo', { p_run: run, p_reason: 'أُغلقت قبل اعتماد النتائج' }, A); check('التراجع يعيد الباقين (4)', r.ok && r.body.reopened === 4 && [3, 5, 6, 8].every((n) => st(n) === 'active|'), r.body.reopened || r.body);
    tick(); check('ولا يعيد النظام إغلاقهم في اليوم التالي', st(5) === 'active|'); check('ولا يتكرر التراجع', !(await rpc('term_close_undo', { p_run: run, p_reason: 'مرة ثانية' }, A)).ok);
    check('والسجل يحفظ الفاعل والسبب', sql(`select by_name || '|' || reason from term_close_run where kind = 'undo'`) === 'مسؤول تجريبي|أُغلقت قبل اعتماد النتائج' && +sql(`select count(*) from term_log where action like 'accounts-%'`) >= 4);
    r = await rpc('term_close_save', { p_term: '1448-1', p: { close_on: '2027-01-14', auto: true, days: [2] } }, A); day('2027-01-14'); const c2 = tick().closed[0]; check('وبموعد جديد يُغلق الباقون ويُستثنى المُعاد بسبب', c2.closed === 4 && st(4) === 'active|' && c2.keep === 1, c2);
    r = await docMerge('tacc', id(5), { st: 'new' }, A); check('والتفعيل من شاشة الحسابات يزيل العلامة', r.ok && st(5) === 'new|' && (await login(id(5), P)).ok, st(5));

    console.log('\n— تمديد الفصل والفصل الجديد —');
    sql(`update term set ends = '2027-01-20' where id = '1448-1'; update term_close set done_at = null, close_on = '2027-01-14' where term = '1448-1'`); check('تمديد الفصل يؤخر الإغلاق ولو كان الموعد المحفوظ أقدم', sql(`select term_close_date('1448-1')`) === '2027-01-21'); const x = tick(); check('فلا يُغلق أحد قبل ذلك', x.closed.length === 0 && st(4) === 'active|');
    sql(`update term set ends = '2027-01-07' where id = '1448-1'; update term_close set done_at = now() where term = '1448-1'`); sql(`set session_replication_role = replica; update doc_term set data = jsonb_set(data, '{rows}', (data->'rows') || '[{"id":"${id(6)}","name":"z"}]') where id = '91001'`); day('2027-01-17'); check('قبل التفعيل ما زال مغلقاً', st(6) === 'disabled|1448-1');
    r = await rpc('term_activate', { p_term: '1448-2', p_reason: null }, A); check('تفعيل الفصل الجديد يعيد المسجلين فيه', r.ok && st(6) === 'active|', [r.body && r.body.message, st(6)]);
    const bk = sql(`select haader_backup.take('manual', 'اختبار')`); check('والاستعادة من نسخة احتياطية تعمل مع إعدادات الإغلاق', /"ok": true/.test(sql(`select haader_backup.restore(${bk}, 'استعادة ${bk}')`)));
  } finally { sql(real); }
  L.done('إغلاق الحسابات بنهاية الفصل وإعادة تفعيلها');
})();
