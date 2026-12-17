// بيانات مصطنعة لاختبارات خدمات المتدرب: شعبتان لمدربين، وقائد، ولقاءات قادمة من جدول فعلي
const { sql, pwFields } = require('./lib');
const IDS = { admin: 'uadmin00000000001', t1: 'utrain00000000001', t2: 'utrain00000000002', head: 'uhead000000000001', view: 'uview000000000001' };
const PW = { admin: 'Admin#2026x', t1: 'Trainer1-pass', t2: 'Trainer2-pass', head: 'Head-pass-99', view: 'Viewer-pass-1', s: 'Ab3d-K9mPq' };
const j = (o) => "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb";
const id = (n) => String(446000000 + n), dk = (d) => 'd' + d.slice(6) + d.slice(3, 5) + d.slice(0, 2);
const NM = ['', 'خالد محمد التجريبي', 'سعد علي التجريبي', 'فهد ناصر التجريبي', 'ماجد سالم التجريبي', 'نايف حسن التجريبي', 'بدر عمر التجريبي'];
const DAYS = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];   // الرقم التسلسلي % 7
const ITEMS = [{ n: 'الواجبات', max: 6 }, { n: 'المشاركة', max: 4 }, { n: 'الشهري 1', max: 10 }, { n: 'الشهري 2', max: 10 }];
function seed() {
  sql(`truncate pw_reset, trainee_recovery, doc, doc_term, credential, trainee_account, trainee, audit, dreq_file, svc_msg, svc_conv, svc_block, svc_notif, grade_import cascade; delete from app_user; delete from auth.users; update term set status = 'future', starts = null, ends = null, starts_h = null, ends_h = null, open_early = false; update term set status = 'active' where id = '1448-1'`);
  const T = +sql(`select dreq_today_serial()`), CAL = [], H = {};
  for (let i = 0; i < 75; i++) { const s = T - 50 + i, h = `${String((i % 30) + 1).padStart(2, '0')}/${String(5 + Math.floor(i / 30)).padStart(2, '0')}/1448`, off = s % 7 === 6 || s % 7 === 0; CAL.push([s, h, DAYS[s % 7], `الأسبوع ${Math.floor(i / 7) + 1}`, off ? 'عطلة نهاية الأسبوع' : '', off ? 'لا' : 'نعم']); H[s] = h; }
  const tr = CAL.filter((r) => r[5] === 'نعم'), past = tr.filter((r) => r[0] < T).slice(-9), fut = tr.filter((r) => r[0] > T).slice(0, 5), off = CAL.filter((r) => r[0] > T && r[5] === 'لا')[0];
  const A = past.concat(fut, [off]).sort((a, b) => a[0] - b[0]).map((r) => r[1]), P = past.map((r) => r[1]), U = fut.map((r) => r[1]), B = past.slice(0, 4).concat(fut.slice(0, 2)).map((r) => r[1]);
  const acc = (i, username, name, role, pw) => Object.assign({ id: i, username, name, role, active: true, perms: { export: true }, createdAt: '2026-11-01T00:00:00Z' }, pwFields(pw));
  const m = (o) => Object.fromEntries(P.map((h, i) => [dk(h), o[i] || 'ح'])), meets = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'].map((day) => ({ day, start: '08:00', dur: 100 }));
  const comps = [{ k: 'LEC1', max: 30, part: 'نظري', desc: 'أعمال' }, { k: 'LEC2', max: 20, part: 'نظري', desc: 'الاختبار النهائي' }], rowsA = [1, 2, 3, 4, 5], rowsB = [2, 6];
  const sec = (crn, course, trainer, dates, ns) => ({ crn, code: 'شبكا 121', course, kind: 'نظري', trainer, order: 1, pair: '', meets, dates, rows: ns.map((n) => ({ id: id(n), name: NM[n] })) }), gs = (crn, name, ns) => ({ crn, code: 'شبكا 121', name, term: 'الفصل التدريبي الأول 1448هـ', comps, items: { LEC1: ITEMS }, rows: ns.map((n) => ({ id: id(n), name: NM[n], el: true, st: 'مسجل' })) });
  const full = { 'الواجبات': 5, 'المشاركة': 4, 'الشهري 1': 7, 'الشهري 2': 6 };
  [['accounts', IDS.admin, acc(IDS.admin, 'aalkhathami', 'مسؤول تجريبي', 'admin', PW.admin)], ['accounts', IDS.t1, acc(IDS.t1, 't.ahmed', 'مدرب أول', 'trainer', PW.t1)], ['accounts', IDS.t2, acc(IDS.t2, 't.saad', 'مدرب ثان', 'trainer', PW.t2)], ['accounts', IDS.head, acc(IDS.head, 'head1', 'رئيس قسم تجريبي', 'head', PW.head)], ['accounts', IDS.view, acc(IDS.view, 'user_999', 'حساب اطلاع', 'viewer', PW.view)],
    ['meta', 'calendar', { rows: CAL }], ['meta', 'settings', { warnT: 4, depT: 5, warnP: 8, depP: 10, lateLimit: 15, reasons: ['ظرف صحي', 'ظرف عائلي', 'أخرى'] }], ['meta', 'org', { dept: 'الحاسب', defaultSpec: 'شبكات' }], ['meta', 'excuses', { rows: [{ date: P[0], crn: '63854', id: id(4), name: NM[4], reason: 'ظرف صحي', detail: '', note: 'من المنصة' }] }], ['meta', 'reinstated', { rows: [] }],
    ['sections', '63854', sec('63854', 'التوجيه والتحويل 1', IDS.t1, A, rowsA)], ['sections', '63912', sec('63912', 'تطبيقات الحاسب المتقدمة', IDS.t2, B, rowsB)],
    ['marks', '63854', { m: { [id(1)]: m({}), [id(2)]: m({ 3: 'غ', 5: 'غ', 7: 'م20', 8: 'م10' }), [id(3)]: m({ 2: 'غ' }), [id(4)]: m({ 0: 'س' }), [id(5)]: m({ 4: 'غ', 5: 'غ', 6: 'غ', 7: 'غ', 8: 'غ' }) } }], ['marks', '63912', { m: { [id(2)]: { [dk(B[0])]: 'غ' }, [id(6)]: {} } }], ['notes', '63854', { n: { [id(2)]: { [dk(P[3])]: 'ملاحظة سابقة' } } }], ['notes', '63912', { n: {} }],
    ['gsec', '63854', gs('63854', 'التوجيه والتحويل 1', rowsA)], ['gsec', '63912', gs('63912', 'تطبيقات الحاسب المتقدمة', rowsB)],
    ['gmarks', '63854', { g: { [id(2)]: { LEC1: 22, LEC2: 15 }, [id(3)]: { LEC1: 22 } }, s: { [id(2)]: { LEC1: full }, [id(3)]: { LEC1: full } }, t: { [id(2)]: { LEC1: ['2026-12-01T08:00:00Z', IDS.t1] } } }], ['gmarks', '63912', { g: { [id(2)]: { LEC2: 11 } }, s: {}, t: {} }],
    ['gvis', '63854', { crn: '63854', v: { 'i:LEC1:المشاركة': { on: false } } }],
  ].concat([1, 2, 3, 4, 5, 6].map((n) => ['tacc', id(n), Object.assign({ id: id(n), user: id(n), name: NM[n], st: 'new', temp: false }, pwFields(PW.s))])).forEach(([c, i, d]) => sql(`insert into doc (col, id, data) values ('${c}', '${i}', ${j(d)})`));
  return { A, P, U, B, off: off[1], T, CAL };
}
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(300, 0x20), Buffer.from('\n%%EOF')]);
module.exports = { IDS, PW, NM, id, dk, seed, PDF };
