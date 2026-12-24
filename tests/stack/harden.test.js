// معالجة ثغرات الصلاحيات (36_harden): كل محاولة إساءة كانت تنجح قبلها يجب أن تفشل، وكل عمل مشروع يبقى. بيانات مصطنعة.
const L = require('./lib'); const { sql, check, login, rpc, req, docGet, docSet, docAdd, docMerge } = L;
const { IDS, PW, N, id, seed } = require('./terms-seed');
const j = (o) => "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb", sys = `set haader.sys = '1';`;
const put = (c, i, d) => sql(`${sys} insert into doc (col, id, data) values ('${c}', '${i}', ${j(d)}) on conflict (col, id) do update set data = excluded.data`);
const val = (c, i, e) => sql(`select ${e} from doc where col = '${c}' and id = '${i}'`);
(async () => {
  seed(); const T = {}, S = id(1), OT = id(7), P = 'Old-Pass-77';
  put('tacc', S, { id: S, name: N[0], st: 'active', temp: false, ...L.pwFields(P) });
  put('bosla', 't' + S.slice(-1), { rows: { [S]: { n: N[0], adv: '1' }, } }); put('bosla', 't' + OT.slice(-1), { rows: { [OT]: { n: N[6], adv: '2' } } });
  put('bosla', 'adv', { rows: { 1: { n: 'مرشد', acct: IDS.t1 }, 2: { n: 'مرشد ثان', acct: IDS.t2 } } });
  put('bviol', 'v1', { rec: 1, id: OT, by: IDS.t2, byName: 'مدرب ثان', desc: 'أ' }); put('bcase', 'c1', { id: OT, by: IDS.t2, byName: 'مدرب ثان', details: 'سري' });
  put('bviol', 'v3', { rec: 3, id: S, by: IDS.t2, byName: 'مدرب ثان', desc: 'متدرب مرشده الأول' });
  const E = (crn, i, d) => ({ crn, id: i, date: d, name: 'x', reason: 'ظرف' }), e1 = E('63854', S, '10/03/1448'), e2 = E('74306', OT, '10/03/1448'), e3 = E('74306', id(8), '17/03/1448');
  put('meta', 'excuses', { rows: [e1, e2, e3] });
  const A = (n, who) => ['2026-12-01T08:0' + n + ':00Z', '63854', S, N[0], '10/03/1448', 'ح', 'غ', 'يدوي', who]; put('meta', 'audit', { rows: [A(1, 'مدرب ثان'), A(2, 'مدرب ثان')] });
  for (const [k, u] of [['admin', 'aalkhathami'], ['t1', 't.ahmed'], ['t2', 't.saad'], ['head', 'head1'], ['view', 'user_999']]) { T[k] = (await login(u, PW[k])).token; }
  T.s = (await login(S, P)).token; check('كل الأدوار تدخل كالمعتاد', Object.values(T).filter(Boolean).length === 6);

  console.log('\n— 1) توزيع المرشدين —'); const t7 = 't' + OT.slice(-1);
  let r = await docMerge('bosla', t7, { rows: { [OT]: { adv: '1' } } }, T.t1); const g = await docGet('bcase', 'c1', T.t1);
  check('المدرب لا يجعل نفسه مرشداً لمتدرب', !r.ok && val('bosla', t7, `data->'rows'->'${OT}'->>'adv'`) === '2', r); check('ولا يقرأ الحالة السرية لغير متدربه', (g.body || []).length === 0);
  r = await docSet('bosla', t7, { rows: {} }, T.head); check('ورئيس القسم لا يعدّل التوزيع', !r.ok); r = await docMerge('bosla', t7, { rows: { [OT]: { sp: 'شبكات' } } }, T.admin); check('والمسؤول يعدله', r.ok, r);

  console.log('\n— 2) المخالفات والحالات —');
  r = await docAdd('bviol', 'f1', { rec: 9, id: S, by: IDS.t2, byName: 'مدرب ثان', desc: 'مزور' }, T.t1); check('لا تُسجل مخالفة باسم مدرب آخر', !r.ok);
  r = await docSet('bviol', 'n1', { rec: 9, id: S, by: IDS.t1, byName: 'اسم مزور', desc: 'ب' }, T.t1); check('والمدرب يسجل باسمه، والاسم من الحساب', r.ok && val('bviol', 'n1', `data->>'byName'`) === 'مدرب أول', r);
  r = await docMerge('bviol', 'v1', { desc: 'محرف' }, T.t1); check('لا يعدّل مخالفة غيره', !r.ok && val('bviol', 'v1', `data->>'desc'`) === 'أ'); r = await docSet('bcase', 'c1', { id: OT, by: IDS.t1 }, T.t1); check('ولا يستولي على حالة غيره', !r.ok && val('bcase', 'c1', `data->>'by'`) === IDS.t2);
  r = await docMerge('bviol', 'n1', { desc: 'ج' }, T.t1); check('ويعدّل ما سجله', r.ok, r); r = await docMerge('bviol', 'n1', { dir: { decision: 'approve' } }, T.t1); check('ولا يعتمد لنفسه بدل رئيس القسم', !r.ok);
  r = await docMerge('bviol', 'v3', { advr: { recs: 'توصية' } }, T.t1); check('والمرشد يدرس حالة متدربه', r.ok, r); r = await docMerge('bviol', 'v3', { by: IDS.t1 }, T.t1); check('ولا يغيّر صاحب السجل', !r.ok);
  r = await docMerge('bviol', 'v1', { dir: { decision: 'approve' } }, T.head); check('ورئيس القسم يعتمد', r.ok, r); r = await docMerge('bviol', 'v1', { cancelled: true }, T.admin); check('والمسؤول يلغي', r.ok, r);
  r = await docMerge('bviol', 'n1', { desc: 'x' }, T.view); check('وحساب الاطلاع لا يكتب', !r.ok);

  console.log('\n— 3) سجل الاستئذان —'); const rows = () => JSON.parse(val('meta', 'excuses', `data->'rows'`));
  r = await docMerge('meta', 'excuses', { rows: [] }, T.t1); check('المدرب لا يمسح استئذان شعب غيره', r.ok && rows().length === 2 && rows().every((x) => x.crn === '74306'), rows());
  r = await docMerge('meta', 'excuses', { rows: [e2, e3, e1] }, T.t1); check('ويضيف لشعبته', r.ok && rows().length === 3);
  r = await docMerge('meta', 'excuses', { rows: [E('74306', OT, '24/03/1448'), { ...e2, reason: 'محرف' }] }, T.t1); check('ولا يضيف لشعبة غيره ولا يحرّف', rows().filter((x) => x.crn === '74306').length === 2 && !JSON.stringify(rows()).includes('محرف'));
  await docMerge('meta', 'excuses', { rows: [e1] }, T.t1); await Promise.all([docMerge('meta', 'excuses', { rows: [e1, E('63854', id(2), '17/03/1448')] }, T.t1), docMerge('meta', 'excuses', { rows: [e2, e3, E('74306', OT, '17/03/1448')] }, T.t2)]);
  check('وحفظ مدربَين في اللحظة نفسها لا يُضيع عمل أحدهما', rows().length === 5, rows().length);

  console.log('\n— 4) سجل العمليات —'); const au = () => JSON.parse(val('meta', 'audit', `data->'rows'`));
  r = await docSet('meta', 'audit', { rows: [] }, T.t1); check('المدرب لا يمسح السجل', au().length === 2, au().length);
  r = await docSet('meta', 'audit', { rows: [A(3, 'مدرب ثان')] }, T.t1); check('والقيد الجديد يحمل اسمه الحقيقي', au().length === 3 && au()[2][8] === 'مدرب أول' && au()[0][8] === 'مدرب ثان', au()[2]);
  await docSet('meta', 'audit', { rows: au().concat([A(4, 'مدرب أول')]) }, T.t1); check('والقائمة الكاملة لا تُكرر القيود', au().length === 4);
  put('meta', 'audit', { rows: Array.from({ length: 800 }, (_, i) => A(1, 'ق' + i)) }); const t0 = Date.now(); await docSet('meta', 'audit', { rows: au().slice(1).concat([A(5, 'x')]) }, T.t1); check('يبقى الحد 800 قيد والحفظ سريع', au().length === 800 && au()[799][0].includes(':05:') && Date.now() - t0 < 1500, Date.now() - t0);
  const N0 = sql('select count(*) from audit'); for (const k of ['s', 't1']) { r = await req('/rest/v1/audit', { method: 'POST', token: T[k], body: { act: 'x', by_name: 'مزور' } }); check(`السجل المحمي لا يُكتب من المتصفح (${k})`, !r.ok && sql('select count(*) from audit') === N0, r.status); }

  console.log('\n— 6 إلى 9) الوظائف الداخلية والملح —');
  for (const k of ['s', 't1']) for (const [f, a] of [['ctl_bump', { p_by: 'x' }], ['ctl_log', { p_sys: 'x', p_svc: 'x', p_field: 'x', p_old: '', p_new: '', p_reason: '' }], ['advisor_of', { p_tid: OT }]]) { r = await rpc(f, a, T[k]); check(`${f} مغلقة (${k})`, !r.ok, r.status); }
  check('الزائر بلا صلاحية على جدول الاستيراد', sql(`select has_table_privilege('anon', 'roster_import', 'select,insert,update,delete')`) === 'f'); r = await req('/rest/v1/sec_key?select=*', { token: T.admin }); check('مفتاح الملح لا يقرؤه أحد', !r.ok);
  const s = async (u) => (await rpc('login_salt', { p_user: u })).body, no = await s('449999999'), yes = await s(S), crypto = require('crypto');
  check('رقم غير مسجل: رد مطابق في الشكل لرقم مسجل', no.email === '449999999@trainee.haader.local' && yes.email === S + '@trainee.haader.local' && no.salt.length === yes.salt.length && no.iter === yes.iter, [no, yes]);
  check('والملح لا يُحسب من خارج الخادم، وثابت لكل اسم', no.salt !== crypto.createHash('sha256').update('haader-salt:449999999').digest('hex').slice(0, 32) && (await s('449999999')).salt === no.salt && (await s('449999998')).salt !== no.salt);

  console.log('\n— 10) الجلسات المهجورة —');
  const live = () => +sql('select count(*) from auth.sessions'), n0 = live(); sql('select sess_clean()'); check('الجلسات المستخدمة تبقى', live() === n0);
  sql(`update auth.sessions set refreshed_at = now() - interval '8 days', created_at = now() - interval '20 days'`); sql('select sess_clean()'); check('بعد 8 أيام بلا استخدام: تنتهي جلسات الحسابات وتبقى جلسة المتدرب', live() === 1, live());
  sql(`update auth.sessions set refreshed_at = now() - interval '31 days'`); sql('select sess_clean()'); check('وبعد 31 يوماً تنتهي جلسة المتدرب', live() === 0); check('والدخول من جديد يعمل', (await login(S, P)).ok && (await login('t.ahmed', PW.t1)).ok);
  L.done('معالجة ثغرات الصلاحيات');
})();
