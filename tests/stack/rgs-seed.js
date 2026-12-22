// بيانات مصطنعة لمركز رصد ومزامنة الدرجات
const { sql } = require('./lib'); const { IDS, seed } = require('./terms-seed');
const j = (o) => "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb", T1 = '144710';
const id = (n) => String(446000200 + n), F = ['خالد', 'سعد', 'فهد', 'ماجد', 'نايف', 'بدر', 'تركي', 'وليد', 'أحمد', 'ياسر', 'عمر', 'زياد', 'هادي', 'سلمان'], nm = (n) => `${F[n]} بن علي التجريبي`;
const C2 = [{ k: 'LAB1', max: 60, part: 'عملي', desc: 'أعمال فصلية' }, { k: 'LAB2', max: 40, part: 'عملي', desc: 'اختبار نهائي' }];
const C4 = [['LAB1', 30, 'عملي', 'درجة الأعمال الفصلية للجزء العملي'], ['LAB2', 20, 'عملي', 'درجة الاختبار النهائي للجزء العملي'], ['LEC1', 30, 'نظري', 'درجة الأعمال الفصلية للجزء النظري'], ['LEC2', 20, 'نظري', 'درجة الاختبار النهائي للجزء النظري']].map(([k, max, part, desc]) => ({ k, max, part, desc }));
const put = (c, i, d) => sql(`select set_config('haader.sys', '1', false); insert into doc (col, id, data) values ('${c}', '${i}', ${j(d)}) on conflict (col, id) do update set data = excluded.data`);
const mk = (crn, n, k) => sql(`select data->'g'->'${id(n)}'->>'${k}' from doc where col = 'gmarks' and id = '${crn}'`);
const hash = (...c) => sql(`select md5(coalesce(string_agg(d.id || t.key || e.key || e.value::text, '|' order by d.id, t.key, e.key), '')) from doc d, jsonb_each(d.data->'g') t, jsonb_each(t.value) e where col = 'gmarks' and e.value <> 'null' and d.id in (${c.map((x) => `'${x}'`).join(',')})`);
function data() {
  seed(); sql('truncate rgs_run, rgs_src cascade; delete from rgs_term; insert into rgs_term (term, code) values (\'1448-1\', \'144710\')');
  const s = (crn, code, course, kind, pair, tr) => put('sections', crn, { crn, code, course, kind, pair, trainer: tr || IDS.t1, order: 5, meets: [], dates: [], rows: [] });
  const g = (crn, code, name, comps, items, ns, na) => put('gsec', crn, { crn, code, name, term: 'الفصل التدريبي الأول 1448هـ', comps, items, rows: ns.map((n) => ({ id: id(n), name: nm(n), el: !na.includes(n), st: na.includes(n) ? 'حرمان بسبب غياب (ح)' : 'مسجل' })) });
  s('63905', 'حاسب 102', 'تطبيقات الحاسب المتقدمة', 'نظري', ''); s('63912', 'حاسب 102', 'تطبيقات الحاسب المتقدمة', 'عملي', ''); s('63854', 'شبكا 121', 'التوجيه والتحويل -1', 'نظري', '63856'); s('63856', 'شبكا 121', 'التوجيه والتحويل -1', 'عملي', '63854');
  g('63905', 'حاسب 102', 'تطبيقات الحاسب المتقدمة', C2, { LAB1: [{ n: 'الواجب', max: 30 }, { n: 'الاختبار', max: 30 }] }, [0, 1, 2, 3, 4, 5, 6], [6]); g('63912', 'حاسب 102', 'تطبيقات الحاسب المتقدمة', C2, {}, [7, 8, 9], []);
  g('63854', 'شبكا 121', 'التوجيه والتحويل -1', C4, {}, [10, 11, 12], []);
  put('gmarks', '63905', { g: { [id(0)]: { LAB1: 50, LAB2: 35 }, [id(1)]: { LAB1: 40 }, [id(2)]: { LAB1: 33, LAB2: 20 }, [id(4)]: { LAB1: 25, LAB2: 10 } }, s: { [id(1)]: { LAB1: { 'الواجب': 20, 'الاختبار': 20 } } }, t: {} });
  put('gmarks', '63912', { g: { [id(7)]: { LAB1: 11 } }, s: {}, t: {} }); put('gmarks', '63854', { g: { [id(10)]: { LEC1: 20, LAB1: 9 } }, s: {}, t: {} });
  sql(`select set_config('haader.sys', '1', false); update doc set data = jsonb_set(data, '{perms}', '{"export": true}') where col = 'accounts' and data->>'role' = 'trainer'`);
}
// صفوف رايات: [رقم، أعمال، نهائي]
const R905 = [[0, 50, 35], [1, 45, 30], [2, 33, 22.5], [3, 55, 38], [4, null, 12], [5, 20, null]];
module.exports = { T1, id, nm, C2, C4, put, mk, hash, data, R905 };
