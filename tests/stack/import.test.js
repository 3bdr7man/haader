// استيراد الملفات: الخادم. الصلاحيات، ونوع الملف ومحتواه، والتكرار، ونتيجة كل نوع. بيانات مصطنعة.
const L = require('./lib'), { sql, check, rpc, login } = L, S = require('./import-seed'), { id, PW, N } = S;
(async () => {
  S.seed(); const a = (await login('aalkhathami', PW.admin)).token, t1 = (await login('t.ahmed', PW.t1)).token, t2 = (await login('t.saad', PW.t2)).token, hd = (await login('head1', PW.head)).token, vw = (await login('user_999', PW.view)).token;
  let seq = 0; const book = (tag) => S.xlsx([['ملف', tag || ++seq]]).toString('base64');
  const go = (o, tk) => rpc('import_apply', { p: Object.assign({ platform: 'haader', term: '1448-1', name: 'ملف.xlsx', b64: o.b64 || book() }, o) }, tk), msg = (r) => (r.body && r.body.message) || JSON.stringify(r.body);
  const cal = (s, term) => JSON.parse(sql(term ? `select x from doc_term, jsonb_array_elements(data->'rows') x where term = '${term}' and id = 'calendar' and x->>0 = '${s}'` : `select x from doc, jsonb_array_elements(data->'rows') x where col = 'meta' and id = 'calendar' and x->>0 = '${s}'`));
  const files = () => +sql('select count(*) from import_file'), hash = () => sql(`select md5(string_agg(col || id || data::text, '' order by col, id)) from doc`);

  console.log('\n— الصلاحيات —'); const h0 = hash(), ri0 = sql('select count(*) from roster_import'); let r;
  for (const [n, tk] of [['المدرب', t1], ['رئيس القسم', hd], ['الاطلاع', vw], ['بلا دخول', undefined]]) {
    r = await go({ kind: 'calendar', items: [{ n: 2, s: 46257, e: 'مناسبة' }] }, tk); const m = await go({ kind: 'mentors', items: [{ n: 2, id: id(1), adv: '2222' }] }, tk); check(`${n}: لا تقويم ولا مرشدين`, !r.ok && !m.ok, [msg(r), msg(m)]);
  }
  r = await go({ kind: 'roster', crn: '74306', items: [{ n: 2, id: id(50), name: 'متدرب جديد تجريبي' }] }, t1); check('مدرب شعبة أخرى: مرفوض', !r.ok && /ليست مسندة إليك/.test(msg(r)), msg(r));
  r = await go({ kind: 'roster', crn: '74306', items: [{ n: 2, id: id(50), name: 'متدرب جديد تجريبي' }] }, hd); check('رئيس القسم لا يضيف متدربين', !r.ok);
  check('لم يتغير شيء ولم يُحفظ ملف', hash() === h0 && files() === 0);

  console.log('\n— الملف —');
  const bad = async (name, buf) => msg(await go({ kind: 'calendar', name, b64: buf.toString('base64'), items: [{ n: 2, s: 46257, e: 'مناسبة' }] }, a));
  check('امتداد غير مدعوم', /غير مدعوم/.test(await bad('ملف.exe', Buffer.alloc(200, 1)))); check('فارغ', /فارغ أو تالف/.test(await bad('ملف.pdf', Buffer.alloc(0)))); check('محتوى لا يطابق الامتداد', /لا يطابق/.test(await bad('ملف.pdf', S.xlsx([['x']]))) && /لا يطابق/.test(await bad('ملف.docx', S.xlsx([['x']]))) && /لا يطابق/.test(await bad('ملف.png', Buffer.alloc(200, 7))));
  check('أكبر من 6 ميجابايت', /6 ميجابايت/.test(await bad('ملف.pdf', Buffer.concat([Buffer.from('%PDF-1.4'), Buffer.alloc(6291460)])))); check('لا أثر للمرفوض', hash() === h0 && files() === 0);

  console.log('\n— المعاينة —'); const prev = (o, tk) => rpc('import_preview', { p: Object.assign({ platform: 'haader', term: '1448-1', sha: 'x' }, o) }, tk);
  r = await prev({ kind: 'calendar', items: [{ n: 2, s: 46257, e: 'مناسبة' }, { n: 3, s: 46258, x: 'mix' }] }, a); check('تعطي الأعداد والأخطاء دون أن تحفظ شيئاً', r.ok && r.body.new === 1 && r.body.bad[0].n === 3 && r.body.dup === null && hash() === h0 && files() === 0, r.body);
  r = await prev({ kind: 'roster', crn: '63854', items: [{ n: 2, id: id(50), name: 'متدرب جديد تجريبي' }] }, t1); check('ومعاينة المتدربين كذلك', r.ok && r.body.new === 1 && hash() === h0 && sql(`select count(*) from trainee where id = '${id(50)}'`) === '0' && sql('select count(*) from roster_import') === ri0, r.body);
  check('ولا معاينة بلا صلاحية', !(await prev({ kind: 'roster', crn: '74306', items: [{ n: 2, id: id(50), name: 'متدرب جديد تجريبي' }] }, t1)).ok && !(await prev({ kind: 'mentors', items: [{ n: 2 }] }, t1)).ok);
  r = await rpc('import_ctx', { p_kind: 'calendar' }, a); check('السياق: الفصل النشط والقادم الذي له تقويم', r.ok && r.body.term === '1448-1' && r.body.terms.map((x) => x.id).join() === '1448-1,1448-2' && r.body.terms[0].rows.length === 15, r.body);
  r = await rpc('import_ctx', { p_kind: 'roster' }, t1); check('السياق: شعب المدرب وحدها', r.ok && r.body.secs.map((x) => x.crn).join() === '63854,63857', r.body); check('ولا سياق لغيرهما', !(await rpc('import_ctx', { p_kind: 'roster' }, vw)).ok && !(await rpc('import_ctx', { p_kind: 'mentors' }, t1)).ok && !(await rpc('import_ctx', { p_kind: 'roster', p_crn: '74306' }, t1)).ok);

  console.log('\n— التقويم —');
  const items = [{ n: 2, s: 46257, e: 'بداية الدراسة' }, { n: 3, s: 46264, e: 'مناسبة معدلة', t: 'لا' }, { n: 4, s: 46257, e: 'بداية الدراسة' }, { n: 5, s: 46257, e: 'غيرها' }, { n: 6, s: 50000, e: 'خارج' }, { n: 7, s: 'abc', e: 'سيئ' }, { n: 8, s: 46258, e: '<b>x</b>' }], b1 = book('cal');
  r = await go({ kind: 'calendar', items, b64: b1 }, a); check('جديد 1، محدَّث 1، بلا تغيير 1، مرفوض 4 بأرقام صفوفها', r.ok && r.body.new === 1 && r.body.upd === 1 && r.body.same === 1 && r.body.nbad === 4 && r.body.bad.map((x) => x.n).join() === '5,6,7,8', r.body);
  check('الأيام تغيرت وحدها، وبقية التقويم كما هو', cal(46257)[4] === 'بداية الدراسة' && cal(46257)[5] === 'نعم' && cal(46264)[4] === 'مناسبة معدلة' && cal(46264)[5] === 'لا' && cal(46258)[4] === '' && sql(`select jsonb_array_length(data->'rows') from doc where col = 'meta' and id = 'calendar'`) === '15');
  check('القيمة السابقة محفوظة للرجوع', sql(`select (chg->1->>'e0') || (chg->1->>'t0') from import_file where kind = 'calendar'`) === 'مناسبة قائمةنعم');
  r = await go({ kind: 'calendar', items, b64: b1 }, a); check('الملف نفسه مرة ثانية: يُطلب التأكيد', !r.ok && r.body.hint === 'dup' && files() === 1, r.body);
  r = await go({ kind: 'calendar', items, b64: b1, again: true }, a); check('وبعد التأكيد لا يتكرر شيء', r.ok && r.body.new === 0 && r.body.upd === 0, r.body);
  r = await go({ kind: 'calendar', term: '1448-2', items: [{ n: 2, s: 46404, e: 'بداية الفصل الثاني' }] }, a); check('تقويم الفصل القادم وحده', r.ok && r.body.new === 1 && cal(46404, '1448-2')[4] === 'بداية الفصل الثاني' && cal(46257)[4] === 'بداية الدراسة', r.body);
  r = await go({ kind: 'calendar', term: '1449-1', items: [{ n: 2, s: 46404, e: 'مناسبة' }] }, a); check('فصل بلا تقويم: مرفوض مع التوجيه', !r.ok && /لا تقويم لهذا الفصل/.test(msg(r)), msg(r));
  r = await rpc('import_events', {}, t1); check('مسار يقرأ المناسبات بلا بيانات شخصية', r.ok && r.body.length === 3 && r.body.some((x) => x.term === '1448-2'), r.body); check('ولا تُقرأ بلا دخول', !(await rpc('import_events', {})).ok);

  console.log('\n— المرشدون —'); const adv = (n) => sql(`select coalesce(data->'rows'->'${id(n)}'->>'adv', '') from doc where col = 'bosla' and id = 't${id(n).slice(-1)}'`);
  r = await go({ kind: 'mentors', term: '1448-2', items: [{ n: 2, id: id(1), adv: '2222' }] }, a); check('غير الفصل النشط: مرفوض', !r.ok && /تغيّر الفصل النشط/.test(msg(r)), msg(r));
  r = await go({ kind: 'mentors', items: [{ n: 2, id: id(1), name: N[0], adv: '1111' }, { n: 3, id: id(2), name: N[1], adv: '2222' }, { n: 4, id: id(3), name: N[2], adv: '3333', advName: 'مرشد تجريبي ثالث' }, { n: 5, id: id(4), name: N[3], adv: '4444' }, { n: 6, id: id(2), adv: '1111' }, { n: 7, id: '12', adv: '1111' }, { n: 8, id: id(5), name: N[4], adv: '' }] }, a);
  check('جديد 1، محدَّث 1، بلا تغيير 1، ومرشد جديد 1، ومرفوض 4', r.ok && r.body.new === 1 && r.body.upd === 1 && r.body.same === 1 && r.body.adv === 1 && r.body.nbad === 4 && r.body.bad.map((x) => x.n).join() === '5,6,7,8', r.body);
  check('الربط صحيح، ومن لم يرد في الملف باقٍ بمرشده', adv(1) === '0001111' && adv(2) === '0002222' && adv(3) === '0003333' && adv(4) === '' && adv(9) === '0002222');
  check('ربط المرشد بحسابه باقٍ، والفصل مسجل', sql(`select data->'rows'->'0001111'->>'acct' from doc where col = 'bosla' and id = 'adv'`) === 'utrain00000000001' && sql(`select (data->>'term') || jsonb_typeof(data->'settings') from doc where col = 'bosla' and id = 'cfg'`) === '1448-1object');

  console.log('\n— متدربو الشعبة —'); const ro = (c) => sql(`select string_agg(x->>'id', ',' order by n) from doc, jsonb_array_elements(data->'rows') with ordinality z(x, n) where col = 'sections' and id = '${c}'`), r0 = ro('63854'), m0 = sql(`select data::text from doc where col = 'marks' and id = '63854'`);
  r = await go({ kind: 'roster', crn: '63854', platform: 'masar', items: [{ n: 2, id: id(1), name: N[0] }, { n: 3, id: id(60), name: 'متدرب مضاف تجريبي', mobile: '0550000000' }, { n: 4, id: id(60), name: 'متدرب مضاف تجريبي' }, { n: 5, id: '99', name: 'رقم ناقص تجريبي' }, { n: 6, id: id(61), name: 'خ' }, { n: 7, id: id(62), name: 'من شعبة أخرى', crn: '63857' }, { n: 8, id: id(2), name: 'اسم آخر مختلف' }] }, t1);
  check('مدرب الشعبة: أُضيف 1، وموجود 3، ومرفوض 3', r.ok && r.body.new === 1 && r.body.same === 3 && r.body.nbad === 3, r.body); check('والاختلاف في الاسم ملاحظة بلا أسماء', r.ok && r.body.bad.some((x) => x.warn && x.n === 8 && /يختلف عن المحفوظ/.test(x.msg)) && !/تجريبي|مختلف»/.test(JSON.stringify(r.body.bad)), r.body.bad);
  check('السابقون بترتيبهم، والكشف لم يتغير، والدرجات تشمله', ro('63854') === r0 + ',' + id(60) && sql(`select data::text from doc where col = 'marks' and id = '63854'`) === m0 && sql(`select count(*) from doc, jsonb_array_elements(data->'rows') x where col = 'gsec' and id = '63854' and x->>'id' = '${id(60)}'`) === '1' && ro('63857') === `${id(5)},${id(6)}`);
  r = await go({ kind: 'roster', crn: '99999', items: [{ n: 2, id: id(1), name: N[0] }] }, a); check('شعبة ليست في الفصل النشط', !r.ok && /ليست في الفصل النشط/.test(msg(r)), msg(r));

  console.log('\n— المرجع والسجل —'); const ref = (o, tk) => rpc('import_ref', { p: Object.assign({ platform: 'haader', kind: 'roster', crn: '63854', term: '1448-1', name: 'كشف.doc', b64: S.doc().toString('base64') }, o) }, tk);
  r = await ref({}, t1); const rid = r.body && r.body.id; check('ملف Word القديم يُحفظ مرجعاً', r.ok && rid, r.body); check('ولا يتكرر', !(await ref({}, t1)).ok); check('ولا يحفظه غير صاحب الشعبة', !(await ref({}, t2)).ok);
  r = await rpc('import_log', { p_kind: 'roster', p_crn: '63854' }, t1); check('السجل: من ومتى والمنصة والفصل والأعداد، بلا محتوى الملف', r.ok && r.body.length === 2 && r.body[1].platform === 'masar' && r.body[1].term === '1448-1' && r.body[1].by_name && !JSON.stringify(r.body).includes('"data"') && !('sha' in r.body[0]), r.body);
  check('سجل غيره محجوب', !(await rpc('import_log', { p_kind: 'roster', p_crn: '63854' }, t2)).ok && !(await rpc('import_log', { p_kind: 'mentors' }, t1)).ok);
  r = await rpc('import_get', { p_id: rid }, t1); check('الملف يعود كما رُفع، والاطلاع مسجل', r.ok && Buffer.from(r.body.b64, 'base64').equals(S.doc()) && sql(`select count(*) from audit where act = 'import' and det like 'تنزيل%'`) === '1'); check('ولا يفتحه غيره', !(await rpc('import_get', { p_id: rid }, t2)).ok && !(await rpc('import_get', { p_id: rid })).ok);
  check('الجدول محجوب عن القراءة المباشرة', !(await L.req('/rest/v1/import_file?select=id', { token: a })).ok && !(await L.req('/rest/v1/import_file?select=id')).ok);
  check('الدوال الداخلية محجوبة', !(await rpc('import_roster', { p_crn: '74306', p_items: [], p_file: 'x' }, t1)).ok && !(await rpc('import_store', { p: {}, p_st: 'ref' }, t1)).ok);
  L.done('استيراد الملفات: الخادم');
})().catch((e) => { console.error(e); process.exit(1); });
