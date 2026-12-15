// اختبار الأعوام والفصول ومزامنة مسار على خادم محلي حقيقي. الأسماء والأرقام مصطنعة.
// يغطي: ظهور بيانات الفصل الأول، إنشاء شعب الفصل الثاني، الفصل التام بين البيانات، منع الخلط،
// المزامنة بحالاتها الثلاث وإعادة الناقص، الأرشفة والرجوع، النسخة الاحتياطية واستعادتها.
const L = require('./lib');
const { sql, check, login, rpc, req, docGet, docSet, docMerge, docList } = L;
const { IDS, PW, N, id, seed } = require('./terms-seed');
const H = (term) => ({ 'X-Client-Info': 'haader-web; haader-term=' + term });
const run = (n) => 'MS' + Date.now().toString(36) + '-' + String(n).padStart(4, '0');
const pkg = (term, exams) => ({ app: 'masar-grades', v: 1, term, at: '2026-12-15T10:00:00Z', course: { name: 'توجيه وتحويل 1', code: 'شبكا 121' }, exams });
const fp = () => sql(`select md5(string_agg(col||id||data::text||updated_at::text, '|' order by col, id)) from doc where term = '1448-1'`);
const fpT = (t) => sql(`select md5(string_agg(col||id||data::text||updated_at::text, '|' order by col, id)) from doc_term where term = '${t}'`);

(async () => {
  seed();
  const T = {}; for (const [k, u] of [['admin', 'aalkhathami'], ['t1', 't.ahmed'], ['t2', 't.saad'], ['head', 'head1'], ['view', 'user_999']]) T[k] = (await login(u, PW[k])).token;
  check('دخول الحسابات الخمسة', Object.values(T).every(Boolean));

  console.log('\n— الفصل الأول ومعرّف الفصل —');
  let s = (await rpc('term_state', {}, T.admin)).body;
  const tm = (x, i) => x.years.flatMap((y) => y.terms).find((t) => t.id === i);
  check('الفصل الأول 1448 نشط وافتراضي بتاريخيه الهجري والميلادي', s.active === '1448-1' && s.default === '1448-1' && tm(s, '1448-1').ends_h === '29/07/1448' && tm(s, '1448-1').ends === '2027-01-07', tm(s, '1448-1'));
  check('الأعوام 1448 إلى 1451', [1448, 1449, 1450, 1451].every((y) => s.years.some((x) => x.id === y)));
  check('كل سجل خاص بالفصل يحمل معرّفه، والعام بلا معرّف', sql(`select count(*) filter (where term_scope_of(col,id)='term' and term is distinct from '1448-1') || '/' || count(*) filter (where term_scope_of(col,id)='global' and term is not null) from doc`) === '0/0');
  check('الفصل الثاني قادم وبلا تاريخ مفترض', tm(s, '1448-2').status === 'future' && !tm(s, '1448-2').starts);
  let r = await rpc('term_dash', { p_term: '1448-1' }, T.admin);
  check('لوحة الفصل: المقررات والشعب والمتدربون والمدربون', r.ok && r.body.sections === 3 && r.body.trainees === 8 && r.body.trainers === 2 && r.body.courses === 1, r.body);
  check('اكتمال الحضور والدرجات', r.body.att_exp === 16 && r.body.att_got === 4 && r.body.gr_exp === 14 && r.body.gr_got === 1 && r.body.exams === 3, r.body);
  r = await rpc('term_dash', { p_term: '1448-1' }, T.t2); check('المدرب يرى أرقام شعبه وحدها', r.body.sections === 1 && r.body.trainees === 2, r.body);

  console.log('\n— شعب الفصل الثاني —');
  const S2 = { crn: '81001', code: 'شبكا 222', course: 'شبكات واسعة', kind: 'كلاهما', trainer: IDS.t2, meets: [{ day: 'الاثنين', start: '08:00', dur: 100 }], rows: [{ id: id(1), name: N[0] }, { id: '٤٤٦٠٠٠٠٢١', name: 'متدرب جديد أول' }, { id: '446000022', name: 'متدرب جديد ثان' }, { id: '12', name: 'رقم ناقص هنا' }], dist: { term: '1448-1', crn: '63854' } };
  r = await rpc('term_section_save', { p_term: '1448-2', p: S2 }, T.admin); check('قبل 29/07/1448 لا تُنشأ شعب الفصل الثاني', !r.ok && /29\/07\/1448/.test(r.body.message), r.body);
  r = await rpc('term_save', { p_term: '1448-2', p: { name: 'الفصل التدريبي الثاني 1448', starts_h: '09/08/1448', ends_h: '30/12/1448' } }, T.admin);
  check('تاريخ هجري غير موجود يُرفض أو يُقبل بصحة', r.ok || /غير صحيح/.test(r.body.message), r.body);
  r = await rpc('term_save', { p_term: '1448-2', p: { name: 'الفصل التدريبي الثاني 1448', starts_h: '01/07/1448', ends_h: '29/12/1448' } }, T.admin); check('تاريخ متداخل مع الفصل الأول يُرفض', !r.ok && /تتداخل/.test(r.body.message), r.body);
  r = await rpc('term_save', { p_term: '1448-2', p: { name: 'الفصل التدريبي الثاني 1448', starts_h: '09/08/1448', ends_h: '29/12/1448' } }, T.admin);
  check('إدخال التاريخ الهجري يحسب الميلادي', r.ok && tm(r.body, '1448-2').starts === '2027-01-17', r.ok ? tm(r.body, '1448-2') : r.body);
  r = await rpc('term_save', { p_term: '1448-2', p: { name: 'x' } }, T.t1); check('المدرب لا يعدّل الفصول', !r.ok, r.body);
  r = await rpc('term_activate', { p_term: '1448-2' }, T.admin); check('لا يُفعَّل الثاني قبل انتهاء الأول', !r.ok && /لم ينتهِ/.test(r.body.message), r.body);
  r = await rpc('term_close', { p_term: '1448-1' }, T.admin); check('ولا يُغلق الأول قبل تاريخ نهايته', !r.ok, r.body);
  // بلوغ النهاية: نحاكي مرور الوقت بتقديم تاريخ النهاية
  sql(`update term set ends = riyadh_today() - 1 where id = '1448-1'`);
  const before = fp();
  r = await rpc('term_section_save', { p_term: '1448-2', p: S2 }, T.t1); check('المدرب بلا صلاحية لا ينشئ شعبة في فصل قادم', !r.ok, r.body);
  r = await rpc('term_section_save', { p_term: '1448-2', p: S2 }, T.admin);
  check('بعد النهاية: أُنشئت الشعبة بمتدربيها، ورُفض الرقم الناقص', r.ok && r.body.trainees === 3 && r.body.bad.length === 1 && r.body.dates > 15 && r.body.grades, r.body);
  r = await rpc('term_manager_set', { p_legacy: IDS.head, p_on: true }, T.admin); check('منح صلاحية مدير التدريب', r.ok, r.body);
  r = await rpc('term_section_save', { p_term: '1448-2', p: { ...S2, crn: '63854', kind: 'نظري', rows: [{ id: id(1), name: N[0] }], dist: { term: '1448-1', crn: '63854' } } }, T.head);
  check('مدير التدريب ينشئ شعبة، ولو برقم شعبة مستخدم في الفصل الأول', r.ok, r.body);
  r = await rpc('term_section_save', { p_term: '1448-2', p: S2 }, T.admin); check('تكرار رقم الشعبة في الفصل نفسه يُرفض', !r.ok, r.body);
  r = await rpc('term_section_save', { p_term: '1448-2', p: { ...S2, edit: true, rows: S2.rows.concat([{ id: '446000023', name: 'متدرب مضاف لاحقاً' }]) } }, T.admin); check('تعديل الشعبة: إضافة متدرب', r.ok && r.body.trainees === 4, r.body);
  r = await rpc('term_sections', { p_term: '1448-2' }, T.admin); check('شعب الثاني: اثنتان، بالرمز والنوع والعدد والحالة', r.body.length === 2 && r.body[0].code === 'شبكا 222' && r.body[0].kind === 'كلاهما' && r.body[0].n === 4 && r.body[0].state === 'نشطة', r.body);
  check('إنشاء شعب الثاني لم يمس سجلاً واحداً من الأول', fp() === before);

  console.log('\n— مزامنة مسار في الفصل الأول —');
  const ex2 = (rows) => ({ id: 'hw4m', title: 'الاختبار الثاني', kind: 'main', max: 20, target: { comp: 'LAB1', item: 'الشهري 2', step: 0.01 }, rows });
  const R = (n, crn, score, st, extra) => Object.assign({ id: id(n), name: N[n - 1], sec: '63856', crn, score, max: 20, st: st || 'ok', n: 1 }, extra || {});
  r = await rpc('msync_load', { p_pkg: pkg('1448-2', [ex2([])]) }, T.t1); check('حزمة فصل آخر تُرفض برسالة واضحة', !r.ok && /داخل فصل آخر/.test(r.body.message), r.body);
  r = await rpc('msync_load', { p_pkg: pkg('1448-1', [ex2([R(1, '63854', 18), R(2, '63854', 10), R(3, '63854', null, 'none'), R(4, '63854', 12), R(5, '63857', 16), R(6, '63857', 13, 'wait', { score: 13, why: 'بانتظار اعتماد المدرب' })]),
    { id: 'fin1', title: 'الاختبار النهائي', kind: 'main', max: 20, target: { comp: 'LAB2', item: '', step: 0.01 }, rows: [R(1, '63854', 19), R(3, '63854', 12), R(9, '63854', 11, 'ok', { name: 'غريب عن الشعبة' }), R(7, '74306', 17)] }, { id: 'fin1t', title: 'تمرين', kind: 'trial', max: 20, rows: [] }]) }, T.t1);
  check('تحميل الحزمة: اختباران، والتجريبي مستبعد', r.ok && r.body.exams === 2 && r.body.skipped_trial === 1, r.body);
  let o = (await rpc('msync_overview', {}, T.t1)).body; const e2 = o.exams.find((x) => x.exam === 'hw4m'), c1 = e2.secs.find((x) => x.crn === '63854');
  check('بطاقة الشعبة: العدد ودرجات مسار وحاضر وما يحتاج مزامنة', c1.n === 4 && c1.masar === 3 && c1.haader === 0 && c1.need === 2, c1);
  check('المدرب لا يرى شعبة غيره', !o.exams.some((x) => x.secs.some((y) => y.crn === '74306')));
  r = await rpc('msync_target', { p_exam: 'fin1', p_comp: 'LAB1', p_item: 'الشهري 2' }, T.t1); check('خانة اختبار آخر لا تُستخدم للنهائي', !r.ok && /مخصصة للاختبار/.test(r.body.message), r.body);
  const other = sql(`select data::text from doc where col='gmarks' and id='63857'`);
  r = await rpc('msync_plan', { p_exam: 'hw4m', p_crn: '63854' }, T.t1);
  check('الفحص لا يكتب شيئاً', r.ok && sql(`select count(*) from msync_run`) === '0' && !sql(`select data->'s'->'${id(1)}'->'LAB1'->>'الشهري 2' from doc where col='gmarks' and id='63854'`));
  check('التحويل إلى الدرجة العظمى (18 من 20 = 9 من 10)', r.body.lines.find((x) => x.id === id(1)).v === 9, r.body.lines);
  check('من لم يختبر ليس صفراً، والمحروم غير قابل للرصد', r.body.lines.find((x) => x.id === id(3)).st === 'none' && r.body.lines.find((x) => x.id === id(4)).st === 'notel');
  const g = run(1); r = await rpc('msync_exec', { p_id: g, p_exam: 'hw4m', p_crn: '63854' }, T.t1); check('تنفيذ الشعبة', r.ok && !r.body.error, r.body);
  check('قبل التحقق الحالة «قيد التنفيذ»', sql(`select status from msync_run where id='${g}'`) === 'running');
  r = await rpc('msync_verify', { p_id: g }, T.t1); check('بعد قراءة المحفوظ: ناجحة', r.body.status === 'ok' && r.body.n_ok === 2 && r.body.n_fail === 0, r.body);
  check('الدرجة ظهرت، واكتمل مجموع المكوّن من بنوده (5+4+8+9=26)', sql(`select (data->'s'->'${id(1)}'->'LAB1'->>'الشهري 2') || '/' || (data->'g'->'${id(1)}'->>'LAB1') from doc where col='gmarks' and id='63854'`) === '9/26');
  check('البنود السابقة لم تتغير', sql(`select data->'s'->'${id(2)}'->'LAB1'->>'الشهري 1' from doc where col='gmarks' and id='63854'`) === '7');
  check('الشعبة الأخرى في المقرر نفسه لم تتأثر', sql(`select data::text from doc where col='gmarks' and id='63857'`) === other);
  r = await rpc('msync_exec', { p_id: g, p_exam: 'hw4m', p_crn: '63854' }, T.t1); check('تكرار الطلب نفسه لا ينفذ مرتين', r.body.again === true && sql(`select count(*) from msync_run`) === '1');
  const g2 = run(2); await rpc('msync_exec', { p_id: g2, p_exam: 'hw4m', p_crn: '63854' }, T.t1); r = await rpc('msync_verify', { p_id: g2 }, T.t1);
  check('إعادة المزامنة: لا رصد مكرر، والموجود يُعد موجوداً', r.body.status === 'ok' && r.body.n_ok === 0 && r.body.n_exist === 2 && sql(`select count(*) from grade_import`) === '1', r.body);
  const g3 = run(3); await rpc('msync_exec', { p_id: g3, p_exam: 'fin1', p_crn: '63854' }, T.t1); r = await rpc('msync_verify', { p_id: g3 }, T.t1);
  check('جزئية: رُصدت واحدة، ودرجة محفوظة أعلى لم تُستبدل، وآخر غير موجود في حاضر', r.body.status === 'partial' && r.body.n_ok === 1 && r.body.n_kept === 1 && r.body.n_mismatch === 1, r.body);
  check('الدرجة السابقة 15 باقية', sql(`select data->'g'->'${id(3)}'->>'LAB2' from doc where col='gmarks' and id='63854'`) === '15');
  // فشل: شعبة مجمدة
  sql(`update doc set data = jsonb_set(data, '{flow}', '{"lock":{"on":true}}') where col='gsec' and id='63857'`);
  const g4 = run(4); await rpc('msync_exec', { p_id: g4, p_exam: 'hw4m', p_crn: '63857' }, T.t1); r = await rpc('msync_verify', { p_id: g4 }, T.t1);
  check('فاشلة: الدرجات مجمدة، ولم تُحدَّث أي درجة، والسبب مسجل', r.body.status === 'fail' && r.body.n_ok === 0 && /مجمدة/.test(r.body.error), r.body);
  sql(`update doc set data = data - 'flow' where col='gsec' and id='63857'`);
  const g5 = run(5); await rpc('msync_exec', { p_id: g5, p_exam: 'hw4m', p_crn: '63857', p_only: [id(5)], p_parent: g4 }, T.t1); r = await rpc('msync_verify', { p_id: g5 }, T.t1);
  check('إعادة الحالات غير المكتملة وحدها تنجح', r.body.status === 'ok' && r.body.mode === 'retry' && r.body.n_ok === 1 && r.body.n_all === 1, r.body);
  r = await rpc('msync_exec', { p_id: run(6), p_exam: 'fin1', p_crn: '74306' }, T.t1); check('لا يزامن مدرب شعبة غيره', !r.ok, r.body);
  r = await rpc('msync_log', { p: { status: 'fail', term: '1448-1' } }, T.t1); check('السجل يُصفّى بالحالة والفصل', r.body.length === 1 && r.body[0].id === g4, r.body);
  r = await rpc('msync_log', {}, T.t2); check('مدرب آخر لا يرى عمليات غيره', r.body.length === 0);
  r = await rpc('msync_log', {}, T.head); check('رئيس القسم يطلع على السجل', r.body.length === 5);

  console.log('\n— تفعيل الفصل الثاني والفصل بين البيانات —');
  const f1 = fp(), nb = +sql(`select count(*) from haader_backup.snap`), n1 = +sql(`select count(*) from doc where term='1448-1'`);
  r = await rpc('term_activate', { p_term: '1448-2' }, T.admin); check('تفعيل الثاني بعد انتهاء الأول', r.ok && r.body.active === '1448-2', r.body);
  check('نسخة احتياطية قبل التغيير', +sql(`select count(*) from haader_backup.snap where kind='before_term_change'`) >= 1 && +sql(`select count(*) from haader_backup.snap`) === nb + 1);
  check('بيانات الأول محفوظة كاملة بالبصمة نفسها', fpT('1448-1') === f1 && +sql(`select count(*) from doc_term where term='1448-1'`) === n1);
  r = await docList('sections', T.admin); check('الثاني لا يعرض إلا شعبه', r.body.length === 2 && r.body.every((x) => ['81001', '63854'].includes(x.id)) && r.body.every((x) => x.data.termId === '1448-2'), r.body.map((x) => x.id));
  r = await docGet('marks', '63854', T.admin); check('شعبة بالرقم نفسه تبدأ بلا حضور', JSON.stringify(r.body[0].data) === '{"m":{}}', r.body);
  r = await docGet('gmarks', '63854', T.admin); check('وبلا درجات', r.body.length === 0, r.body);
  const bad = await req('/rest/v1/doc?on_conflict=col,id', { method: 'POST', token: T.t1, headers: { Prefer: 'resolution=merge-duplicates,return=minimal', ...H('1448-1') }, body: { col: 'marks', id: '63854', data: { m: { [id(1)]: { d14480310: 'ح' } } } } });
  check('تبويب بقي على الأول لا يكتب في الثاني', !bad.ok && /لا تختلط/.test(bad.body.message || ''), bad.body);
  r = await rpc('grades_import_undo', { p_id: sql(`select id from grade_import where term='1448-1' limit 1`) }, T.admin); check('لا يُتراجع عن استيراد الفصل الأول داخل الثاني', !r.ok, r.body);
  r = await rpc('msync_overview', {}, T.admin); check('درجات مسار للفصل الأول لا تظهر في الثاني', r.body.exams.length === 0, r.body);
  r = await rpc('msync_load', { p_pkg: pkg('1448-1', [ex2([R(1, '63854', 18)])]) }, T.admin); check('ولا تُحمَّل فيه', !r.ok && /داخل فصل آخر/.test(r.body.message), r.body);
  r = await docMerge('gmarks', '81001', { g: { 446000021: { LAB2: 18 } } }, T.t2); check('رصد درجة في الثاني', r.ok, r.body);
  r = await rpc('msync_load', { p_pkg: pkg('1448-2', [{ id: 'w1', title: 'اختبار الفصل الثاني', kind: 'main', max: 10, target: { comp: 'LAB2', item: '', step: 0.01 }, rows: [{ id: '446000022', name: 'متدرب جديد ثان', sec: '1', crn: '81001', score: 8, max: 10, st: 'ok' }] }]) }, T.t2);
  check('رمز مقرر مختلف يُكتشف قبل الرصد', r.ok && /رمز المقرر مختلف/.test((await rpc('msync_plan', { p_exam: 'w1', p_crn: '81001' }, T.t2)).body.error || ''));
  sql(`update msync_src set code = 'شبكا 222' where exam='w1'`);
  const g7 = run(7); await rpc('msync_exec', { p_id: g7, p_exam: 'w1', p_crn: '81001' }, T.t2); r = await rpc('msync_verify', { p_id: g7 }, T.t2);
  check('مزامنة درجة في الثاني (8 من 10 = 16 من 20)', r.body.status === 'ok' && sql(`select data->'g'->'446000022'->>'LAB2' from doc where col='gmarks' and id='81001'`) === '16' && r.body.term === '1448-2', r.body);
  check('والأول لم يتغير بعد كل ذلك', fpT('1448-1') === f1);
  r = await rpc('term_section_state', { p_term: '1448-2', p_crn: '81001', p_state: 'مغلقة' }, T.admin); const cl = await docMerge('gmarks', '81001', { g: { 446000021: { LAB2: 10 } } }, T.t2);
  check('الشعبة المغلقة لا يعدّلها مدربها', r.ok && !cl.ok && /مغلقة/.test(cl.body.message), cl.body); await rpc('term_section_state', { p_term: '1448-2', p_crn: '81001', p_state: 'نشطة' }, T.admin);

  console.log('\n— الأرشيف والرجوع —');
  const past = await req(`/rest/v1/doc_term?term=eq.1448-1&col=eq.sections&select=id`, { token: T.t1 }); check('المدرب يستعرض شعبه السابقة وحدها', past.body.length === 2, past.body);
  const wr = await req(`/rest/v1/doc_term?term=eq.1448-1&col=eq.marks&id=eq.63854`, { method: 'PATCH', token: T.admin, body: { data: {} } }); check('لا كتابة مباشرة في فصل سابق ولو للمسؤول', !wr.ok, wr.status);
  r = await rpc('term_search', { p_q: 'خالد' }, T.admin); check('البحث يجد المتدرب في الفصلين كلٌّ بسجله', r.body.length === 3 && r.body.filter((x) => x.term === '1448-1')[0].abs === 1 && r.body.filter((x) => x.term === '1448-2').every((x) => x.abs === 0), r.body);
  r = await rpc('term_fix', { p_term: '1448-1', p_kind: 'mark', p_crn: '63854', p_tid: id(1), p_key: 'd14480317', p_val: 'س', p_reason: 'عذر وصل متأخراً' }, T.t1); check('المدرب لا يصحح فصلاً سابقاً', !r.ok);
  r = await rpc('term_fix', { p_term: '1448-1', p_kind: 'mark', p_crn: '63854', p_tid: id(1), p_key: 'd14480317', p_val: 'س', p_reason: '' }, T.admin); check('ولا المسؤول دون سبب', !r.ok);
  r = await rpc('term_fix', { p_term: '1448-1', p_kind: 'mark', p_crn: '63854', p_tid: id(1), p_key: 'd14480317', p_val: 'س', p_reason: 'عذر وصل متأخراً' }, T.admin); check('تصحيح موثق بالقيمة السابقة', r.ok && r.body.old === 'غ' && sql(`select term || old_val || new_val from audit where act='term-fix'`) === '1448-1غس', r.body);
  r = await rpc('term_compare2', { p_terms: ['1448-1', '1448-2'], p_years: [1448] }, T.head); check('المقارنة: كل فصل في عموده، والمتدرب مرة واحدة في العام', r.body.length === 3 && r.body[0].sections === 3 && r.body[1].sections === 2 && r.body[2].sections === 5 && r.body[2].trainees === 11, r.body);
  r = await rpc('term_archive', { p_term: '1448-1' }, T.admin); check('أرشفة الأول', r.ok, r.body);
  r = await rpc('term_activate', { p_term: '1448-1', p_reason: 'تجربة' }, T.admin); check('المؤرشف لا يُعاد فتحه', !r.ok);
  r = await req(`/rest/v1/doc_term?term=eq.1448-1&col=eq.marks&id=eq.63854&select=data`, { token: T.admin }); check('والمؤرشف يبقى مقروءاً', r.body[0].data.m[id(1)].d14480310 === 'ح');

  console.log('\n— النسخة الاحتياطية —');
  const sid = +sql(`select haader_backup.take('manual', 'اختبار')`);
  r = await rpc('backup_verify', { p_id: sid }, T.admin); check('التحقق بالاستعادة: كل الجداول والبصمة', r.ok && r.body.ok && r.body.doc_md5, r.body);
  r = await rpc('backup_verify', { p_id: sid }, T.t1); check('لمسؤول المنصة وحده', !r.ok);
  const h0 = sql(`select md5(string_agg(col||id||data::text,'|' order by col,id)) from doc`), h1 = fpT('1448-1');
  sql(`alter table doc disable trigger user; delete from doc where col in ('marks','sections'); update doc_term set data='{}' where col='marks'; alter table doc enable trigger user;`);
  const rs = JSON.parse(sql(`select haader_backup.restore(${sid}, 'استعادة ${sid}')`));
  check('الاستعادة الفعلية تعيد الفصلين كما كانا', rs.ok && sql(`select md5(string_agg(col||id||data::text,'|' order by col,id)) from doc`) === h0 && fpT('1448-1') === h1 && sql(`select term_active_id()`) === '1448-2', rs);
  check('والكتابة تعمل بعدها', (await docMerge('gmarks', '81001', { g: { 446000021: { LAB2: 17 } } }, T.t2)).ok);
  L.done('الفصول التدريبية ومزامنة مسار');
})().catch((e) => { console.error(e); process.exit(1); });
