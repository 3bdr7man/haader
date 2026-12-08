// اختبار «استثناء قبل الاختبار النهائي» (الرمز «ث») على خادم محلي حقيقي. الأسماء والأرقام مصطنعة.
const L = require('./lib');
const { sql, login, rpc, docGet, docSet, check, pwFields } = L;
const PW = { t1: 'Trainer1-pass', t2: 'Trainer2-pass', head: 'Head-pass-99', view: 'Viewer-pass-1' };
const IDS = { t1: 'utrain00000000001', t2: 'utrain00000000002', head: 'uhead000000000001', view: 'uview000000000001' };
const j = (o) => "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb";
const acc = (id, username, name, role, pw) => Object.assign({ id, username, name, role, active: true, perms: {}, createdAt: '2026-11-01T00:00:00Z' }, pwFields(pw));
const dk = (d) => 'd' + d.slice(6) + d.slice(3, 5) + d.slice(0, 2);
const TODAY = +sql(`select ((now() at time zone 'Asia/Riyadh')::date - date '1899-12-30')::int`);
/* تقويم: 40 يوماً كلها تدريبية عدا الإجازة كل 7 أيام */
const CAL = []; for (let i = 0; i < 40; i++) { const s = TODAY - 30 + i, h = `${String((i % 30) + 1).padStart(2, '0')}/${String(5 + Math.floor(i / 30)).padStart(2, '0')}/1448`; CAL.push([s, h, 'يوم', 'أسبوع', '', s % 7 === 0 ? 'لا' : 'نعم']); }
const TR = CAL.filter((r) => r[5] === 'نعم').map((r) => r[1]);
/* شعبة نظرية بعشرين محاضرة تدريبية، حد الحرمان 5 */
const A = TR.slice(0, 20), B = TR.slice(0, 20);
const mk = (n, extra) => { const o = {}; A.forEach((d, i) => { o[dk(d)] = i < n ? 'غ' : 'ح'; }); return Object.assign(o, extra || {}); };

function seed() {
  sql(`truncate doc, credential, trainee_account, trainee, audit, mark, note, enrollment, section, grade, grade_section, dreq_file cascade; delete from app_user; delete from auth.users;`);
  const wd = {}; A.forEach((d, i) => { wd[dk(d)] = i < 5 ? 'غ' : i < 8 ? 'سحب' : ''; });
  const docs = [
    ['accounts', IDS.t1, acc(IDS.t1, 't.ahmed', 'مدرب أول', 'trainer', PW.t1)],
    ['accounts', IDS.t2, acc(IDS.t2, 't.saad', 'مدرب ثان', 'trainer', PW.t2)],
    ['accounts', IDS.head, acc(IDS.head, 'head1', 'رئيس قسم تجريبي', 'head', PW.head)],
    ['accounts', IDS.view, acc(IDS.view, 'user_999', 'حساب اطلاع', 'viewer', PW.view)],
    ['sections', '63854', { crn: '63854', course: 'التوجيه والتحويل 1', kind: 'نظري', trainer: IDS.t1, meets: [], dates: A, rows: [
      { id: '1', name: 'غياب 5 (25%)' }, { id: '2', name: 'غياب 7 (35%)' }, { id: '3', name: 'غياب 8 (40%)' }, { id: '4', name: 'غياب 2 منتظم' },
      { id: '5', name: 'منسحب بسحب وغياب 1' }, { id: '6', name: 'محروم وعليه سحب (5 غ)' }, { id: '7', name: 'مسحوب تم سحبه' }, { id: '8', name: 'معاد سابقاً' }] }],
    ['sections', '63912', { crn: '63912', course: 'تطبيقات الحاسب المتقدمة', kind: 'نظري', trainer: IDS.t2, meets: [], dates: B, rows: [{ id: '9', name: 'غياب 6 عند مدرب ثان' }] }],
    ['marks', '63854', { m: { 1: mk(5), 2: mk(7), 3: mk(8), 4: mk(2), 5: Object.fromEntries(A.map((d, i) => [dk(d), i === 0 ? 'غ' : 'سحب'])), 6: wd, 7: mk(9), 8: mk(6) } }],
    ['marks', '63912', { m: { 9: mk(6) } }],
    ['notes', '63854', { n: { 1: { [dk(A[0])]: 'ملاحظة سابقة' } } }],
    ['meta', 'settings', { warnT: 4, depT: 5, warnP: 8, depP: 10, lateLimit: 15, codes: [['ح', 'حاضر', 'حضور']] }],
    ['meta', 'calendar', { rows: CAL }],
    ['meta', 'reinstated', { rows: [{ crn: '63854', id: '8', name: 'معاد سابقاً', date: '01/05/1448', dates: '', note: 'سابق' }] }],
  ];
  docs.forEach(([c, id, d]) => sql(`insert into doc (col, id, data) values ('${c}', '${id}', ${j(d)})`));
  sql(`select set_config('haader.sys','1',false)`);
}

(async () => {
  console.log('تهيئة…');
  seed();
  // الرمز «ث» في قائمة الرموز (جزء الترحيل الذي يعدّل الإعدادات)
  sql(`do $$ begin perform set_config('haader.sys','1',true); update doc set data = jsonb_set(data,'{codes}', data->'codes' || '[["ث","استثناء قبل الاختبار النهائي","حضور"]]'::jsonb) where col='meta' and id='settings'; end $$;`);
  const T = {}; for (const [k, u] of [['t1', 't.ahmed'], ['t2', 't.saad'], ['head', 'head1'], ['view', 'user_999']]) { T[k] = await login(u, PW[k]); if (!T[k].ok) { console.log('تعذر الدخول', u); process.exit(1); } }
  const R = (k, fn, a) => rpc(fn, a || {}, T[k].token);
  const err = (r) => (r.body && (r.body.message || r.body.msg)) || '';
  const marks = () => (JSON.parse(sql(`select data->'m' from doc where col='marks' and id='63854'`)));

  console.log('\n— المعاينة —');
  const before = marks();
  let r = await R('t1', 'exc_apply', { p_dry: true });
  const ids = (r.body.items || []).map((x) => x.tid).sort().join(',');
  check('المستحقون: المحروم بالغياب ونسبته 35% فأقل', ids === '1,2,6', [ids, r.body]);
  check('النسبة على محاضرات الفصل التدريبية (5 من 20 = 25%)', r.body.items.find((x) => x.tid === '1').rate === 0.25 && r.body.items.find((x) => x.tid === '1').denom === 20, r.body.items[0]);
  check('35% بالضبط داخل الاستثناء، و40% خارجه', ids.includes('2') && !ids.includes('3'));
  check('من عليه «سحب» دون بلوغ حد الغياب لا يُشمل ويُذكر سببه', r.body.skipped.some((x) => x.tid === '5' && /منسحب/.test(x.why)));
  check('المسحوب فعلاً والمعاد سابقاً لا يُشملان', !ids.includes('7') && !ids.includes('8'));
  check('المعاينة لا تغيّر الكشف', JSON.stringify(marks()) === JSON.stringify(before));
  check('شعبة مدرب آخر خارج نطاق المدرب', !ids.includes('9'));
  r = await R('view', 'exc_apply', { p_dry: true });
  check('حساب الاطلاع لا يطبّق', !r.ok, err(r));
  r = await R('head', 'exc_apply', { p_dry: true });
  check('رئيس القسم بلا شعب: لا مستحقين في نطاقه', r.ok && r.body.items.length === 0, r.body);

  console.log('\n— التطبيق —');
  r = await R('t1', 'exc_apply', { p_dry: false });
  check('التطبيق ينشئ تشغيلاً برقم', r.ok && /^X\d{6}-\d{4}-[0-9A-F]{4}$/.test(r.body.id), r.body);
  const RUN = r.body.id, m = marks();
  check('كل «غ» للمستحق صارت «ث»', A.slice(0, 5).every((d) => m['1'][dk(d)] === 'ث') && A.slice(0, 7).every((d) => m['2'][dk(d)] === 'ث'));
  check('الحضور لا يتغير', A.slice(5).every((d) => m['1'][dk(d)] === 'ح'));
  check('«سحب» صارت «أعيد من الحرمان»', A.slice(5, 8).every((d) => m['6'][dk(d)] === 'أعيد من الحرمان') && A.slice(0, 5).every((d) => m['6'][dk(d)] === 'ث'));
  check('غير المستحقين لم يتغيروا', JSON.stringify(m['3']) === JSON.stringify(before['3']) && JSON.stringify(m['5']) === JSON.stringify(before['5']) && JSON.stringify(m['7']) === JSON.stringify(before['7']));
  const nt = JSON.parse(sql(`select data->'n' from doc where col='notes' and id='63854'`));
  check('الأصل محفوظ في ملاحظة كل خانة', /كانت «غ» وصارت «ث»/.test(nt['1'][dk(A[1])]) && nt['1'][dk(A[1])].includes(RUN));
  check('والملاحظة السابقة باقية', nt['1'][dk(A[0])].startsWith('ملاحظة سابقة'));
  const rin = JSON.parse(sql(`select data->'rows' from doc where col='meta' and id='reinstated'`));
  check('المستحقون في المعادين بنوع «exc» مربوطين بالتشغيل', rin.filter((x) => x.kind === 'exc' && x.run === RUN).map((x) => x.id).sort().join() === '1,2,6' && rin.some((x) => x.id === '8'), rin);
  const run = (await docGet('exc', RUN, T.head.token)).body[0].data;
  check('سجل التشغيل: كل تغيير برمزه الأصلي', run.items.length === 3 && run.cells === 5 + 7 + 8 && run.items.every((x) => x.changes.every((c) => c.prev === 'غ' || c.prev === 'سحب')), run.cells);
  check('رئيس القسم يرى سجل التشغيل', !!run);
  const aud = JSON.parse(sql(`select coalesce(data->'rows','[]') from doc where col='meta' and id='audit'`));
  check('كل خانة في سجل التدقيق', aud.filter((x) => String(x[7]).includes(RUN)).length === 20, aud.length);
  check('dreq_sec_stat: «ث» لا تُحتسب غياباً', JSON.parse(sql(`select dreq_sec_stat('63854','1')`)).absent === 0);
  r = await R('t1', 'exc_apply', { p_dry: true });
  check('تشغيل ثانٍ: لا مستحق جديد (لا تكرار)', r.body.items.length === 0, r.body.items);
  const w = await docSet('exc', RUN, Object.assign({}, run, { status: 'undone' }), T.t1.token);
  check('لا تعديل مباشر لسجل التشغيل', !w.ok);

  console.log('\n— التراجع —');
  r = await R('t2', 'exc_undo', { p_run: RUN, p_why: 'تجربة' });
  check('غير من طبّق لا يتراجع', !r.ok, err(r));
  r = await R('t1', 'exc_undo', { p_run: RUN, p_why: '' });
  check('التراجع بلا سبب يُرفض', !r.ok);
  // تعديل يدوي بعد التطبيق: يجب ألا يُمس
  sql(`do $$ begin perform set_config('haader.sys','1',true); update doc set data = jsonb_set(data, '{m,1,${dk(A[0])}}', '"ح"') where col='marks' and id='63854'; end $$;`);
  r = await R('t1', 'exc_undo', { p_run: RUN, p_why: 'تراجع اختباري' });
  check('التراجع بسبب', r.ok && r.body.cells === 19, r.body);
  const m2 = marks();
  check('الكشف عاد كما كان، عدا ما عُدّل يدوياً بعد التطبيق', A.slice(1, 5).every((d) => m2['1'][dk(d)] === 'غ') && m2['1'][dk(A[0])] === 'ح' && JSON.stringify(m2['6']) === JSON.stringify(before['6']));
  const rin2 = JSON.parse(sql(`select data->'rows' from doc where col='meta' and id='reinstated'`));
  check('خرجوا من المعادين، وبقي المعاد سابقاً', rin2.length === 1 && rin2[0].id === '8');
  check('التشغيل «متراجع عنه» في السجل', (await docGet('exc', RUN, T.head.token)).body[0].data.status === 'undone');
  r = await R('t1', 'exc_undo', { p_run: RUN, p_why: 'مرة ثانية' });
  check('لا تراجع مرتين', !r.ok);
  check('الرمز «ث» في قائمة رموز المنصة', /ث/.test(sql(`select data->'codes' from doc where col='meta' and id='settings'`)));
  L.done('الاستثناء قبل الاختبار النهائي');
})().catch((e) => { console.error(e); process.exit(1); });
