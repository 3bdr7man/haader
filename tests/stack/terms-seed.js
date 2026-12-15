// بيانات مصطنعة لاختبارات الفصول ومزامنة مسار
const { sql, pwFields } = require('./lib');
const IDS = { admin: 'uadmin00000000001', t1: 'utrain00000000001', t2: 'utrain00000000002', head: 'uhead000000000001', view: 'uview000000000001' };
const PW = { admin: 'Admin#2026x', t1: 'Trainer1-pass', t2: 'Trainer2-pass', head: 'Head-pass-99', view: 'Viewer-pass-1' };
const j = (o) => "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb";
const N = ['خالد محمد التجريبي', 'سعد علي التجريبي', 'فهد ناصر التجريبي', 'ماجد سالم التجريبي', 'نايف حسن التجريبي', 'بدر عمر التجريبي', 'تركي زيد التجريبي', 'وليد فارس التجريبي'];
const id = (n) => String(446000000 + n);
const COMPS = [{ k: 'LAB1', max: 30, desc: 'الأعمال الفصلية العملي', part: 'عملي' }, { k: 'LAB2', max: 20, desc: 'درجة الاختبار النهائي للجزء العملي', part: 'عملي' }];
const ITEMS = { LAB1: [{ n: 'الواجبات', max: 6 }, { n: 'المشاركة', max: 4 }, { n: 'الشهري 1', max: 10 }, { n: 'الشهري 2', max: 10 }] };
const gsec = (crn, ids, noel) => ({ crn, code: 'شبكا 121', name: 'التوجيه والتحويل 1', term: 'الفصل التدريبي الأول 1448هـ', comps: COMPS, items: ITEMS, rows: ids.map((n) => ({ id: id(n), name: N[n - 1], el: n !== noel, st: n === noel ? 'محروم' : 'مسجل' })) });

function seed() {
  sql(`truncate doc, doc_term, term_snapshot, msync_run, msync_src, grade_import, credential, trainee_account, trainee, audit, term_manager cascade; delete from app_user; delete from auth.users;`);
  sql(`update term set status = 'future', starts = null, ends = null, starts_h = null, ends_h = null, open_early = false; update term set status = 'active', starts = '2026-08-23', ends = '2027-01-07', starts_h = '10/03/1448', ends_h = '29/07/1448' where id = '1448-1';`);
  const acc = (i, username, name, role, pw) => Object.assign({ id: i, username, name, role, active: true, perms: {}, createdAt: '2026-11-01T00:00:00Z' }, pwFields(pw));
  const sec = (crn, tr, ids, pair) => ({ crn, code: 'شبكا 121', course: 'التوجيه والتحويل 1', kind: 'نظري', trainer: tr, order: 1, pair: pair || '', meets: [{ day: 'الأحد', start: '08:00', dur: 100 }], dates: ['10/03/1448', '17/03/1448'], rows: ids.map((n) => ({ id: id(n), name: N[n - 1] })) });
  [['accounts', IDS.admin, acc(IDS.admin, 'aalkhathami', 'مسؤول تجريبي', 'admin', PW.admin)], ['accounts', IDS.t1, acc(IDS.t1, 't.ahmed', 'مدرب أول', 'trainer', PW.t1)],
    ['accounts', IDS.t2, acc(IDS.t2, 't.saad', 'مدرب ثان', 'trainer', PW.t2)], ['accounts', IDS.head, acc(IDS.head, 'head1', 'رئيس قسم تجريبي', 'head', PW.head)], ['accounts', IDS.view, acc(IDS.view, 'user_999', 'حساب اطلاع', 'viewer', PW.view)],
    ['meta', 'calendar', { rows: [[46257, '10/03/1448', 'الأحد', 'الأسبوع الأول', '', 'نعم'], [46264, '17/03/1448', 'الأحد', 'الأسبوع الثاني', '', 'نعم']] }],
    ['meta', 'settings', { warnT: 4, depT: 5, warnP: 8, depP: 10 }], ['meta', 'org', { dept: 'الحاسب', defaultSpec: 'شبكات' }],
    ['sections', '63854', sec('63854', IDS.t1, [1, 2, 3, 4])], ['sections', '63857', sec('63857', IDS.t1, [5, 6])], ['sections', '74306', sec('74306', IDS.t2, [7, 8])],
    ['marks', '63854', { m: { [id(1)]: { d14480310: 'ح', d14480317: 'غ' }, [id(2)]: { d14480310: 'ح' } } }], ['marks', '63857', { m: { [id(5)]: { d14480310: 'ح' } } }], ['marks', '74306', { m: {} }],
    ['notes', '63854', { n: { [id(1)]: { d14480317: 'ملاحظة الفصل الأول' } } }], ['notes', '63857', { n: {} }], ['notes', '74306', { n: {} }],
    ['gsec', '63854', gsec('63854', [1, 2, 3, 4], 4)], ['gsec', '63857', gsec('63857', [5, 6])], ['gsec', '74306', gsec('74306', [7, 8])],
    ['gmarks', '63854', { g: { [id(3)]: { LAB2: 15 } }, s: { [id(1)]: { LAB1: { 'الواجبات': 5, 'المشاركة': 4, 'الشهري 1': 8 } }, [id(2)]: { LAB1: { 'الشهري 1': 7 } } }, t: {} }], ['gmarks', '63857', { g: {}, s: {}, t: {} }],
  ].forEach(([c, i, d]) => sql(`insert into doc (col, id, data) values ('${c}', '${i}', ${j(d)})`));
}
module.exports = { IDS, PW, N, id, seed };
