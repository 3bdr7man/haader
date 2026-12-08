// اختبار خدمة «طلبات رفع الحرمان» على خادم محلي حقيقي (Postgres + GoTrue + PostgREST)
// الأرقام والأسماء مصطنعة.
const L = require('./lib');
const { sql, login, rpc, req, docGet, docList, docSet, docDel, check, pwFields } = L;

const PW = { admin: 'Admin#2026x', t1: 'Trainer1-pass', t2: 'Trainer2-pass', head: 'Head-pass-99', view: 'Viewer-pass-1', s1: 'Ab3d-K9mPq', s2: 'Zx7c-Q2wEr', s3: 'Mn4b-P8tYu', s4: 'Qw5e-R7tYu', s5: 'Lk8j-H6gFd' };
const IDS = { admin: 'uadmin00000000001', t1: 'utrain00000000001', t2: 'utrain00000000002', head: 'uhead000000000001', view: 'uview000000000001' };
const j = (o) => "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb";
const acc = (id, username, name, role, pw) => Object.assign({ id, username, name, role, active: true, perms: {}, createdAt: '2026-11-01T00:00:00Z' }, pwFields(pw));
const tacc = (id, name, pw) => Object.assign({ id, user: id, name, st: 'new', temp: false }, pwFields(pw));
const dk = (d) => 'd' + d.slice(6) + d.slice(3, 5) + d.slice(0, 2);

/* تقويم مصطنع: 60 يوماً تنتهي بعد اليوم بخمسة أيام. كل يوم سابع إجازة (ليس تدريبياً) */
const TODAY = +sql(`select ((now() at time zone 'Asia/Riyadh')::date - date '1899-12-30')::int`);
const CAL = [], H = {};
for (let i = 0; i < 60; i++) {
  const s = TODAY - 54 + i, n = i, dd = String((n % 30) + 1).padStart(2, '0'), mm = String(5 + Math.floor(n / 30)).padStart(2, '0');
  const h = `${dd}/${mm}/1448`, tr = s % 7 === 0 ? 'لا' : 'نعم';
  CAL.push([s, h, 'يوم', 'أسبوع', tr === 'لا' ? 'إجازة' : '', tr]); H[s] = h;
}
const hOf = (s) => H[s];
const trainBetween = (a, b) => CAL.filter((r) => r[0] > a && r[0] <= b && r[5] === 'نعم').length;
/* أول تاريخ تدريبي يبقى بعده بالضبط n يوم تدريب حتى اليوم */
const dayWith = (n) => { for (let s = TODAY - 1; s > TODAY - 54; s--) if (CAL.find((r) => r[0] === s)[5] === 'نعم' && trainBetween(s, TODAY) === n) return s; return null; };

/* مرفقات صالحة */
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(200, 0x20), Buffer.from('\n%%EOF')]).toString('base64');
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(120, 1)]).toString('base64');

function seed() {
  sql(`truncate doc, credential, trainee_account, trainee, audit, mark, note, enrollment, section, grade, grade_section, dreq_file cascade; delete from app_user; delete from auth.users;`);
  /* شعبة أ (نظري، حد الحرمان 5): s1 محروم منذ 16 يوم تدريب، s4 منذ 13، s5 منذ 14 بالضبط، s2 غائب 3 (منها تأخير 20 د) */
  const d16 = dayWith(16), d13 = dayWith(13), d14 = dayWith(14);
  const datesA = [...new Set([TODAY - 52, TODAY - 51, TODAY - 50, TODAY - 48, TODAY - 46, TODAY - 44, TODAY - 42, TODAY - 40, d16, d14, d13, TODAY - 2, TODAY - 1])].filter((s) => CAL.find((r) => r[0] === s)[5] === 'نعم').sort((a, b) => a - b);
  const A = datesA.map(hOf);
  const before = (s) => datesA.filter((x) => x < s).map(hOf);
  const m1 = {}; before(d16).slice(-4).concat([hOf(d16)]).forEach((h) => { m1[dk(h)] = 'غ'; });
  datesA.filter((x) => x > d16).forEach((x) => { m1[dk(hOf(x))] = 'سحب'; });
  const m4 = {}; before(d13).slice(-4).concat([hOf(d13)]).forEach((h) => { m4[dk(h)] = 'غ'; });
  const m5 = {}; before(d14).slice(-4).concat([hOf(d14)]).forEach((h) => { m5[dk(h)] = 'غ'; });
  const m2 = { [dk(A[0])]: 'غ', [dk(A[1])]: 'م20', [dk(A[2])]: 'غ', [dk(A[3])]: 'م10', [dk(A[4])]: 'ح' };
  /* شعبة ب (نظري): s2 محروم حديثاً (6 غيابات، آخرها أمس)، s3 حاضر */
  const B = [TODAY - 12, TODAY - 10, TODAY - 9, TODAY - 8, TODAY - 5, TODAY - 3, TODAY - 1].filter((s) => CAL.find((r) => r[0] === s)[5] === 'نعم').map(hOf);
  const mb2 = {}; B.slice(0, 6).forEach((h) => { mb2[dk(h)] = 'غ'; });
  const docs = [
    ['accounts', IDS.admin, acc(IDS.admin, 'aalkhathami', 'مسؤول تجريبي', 'admin', PW.admin)],
    ['accounts', IDS.t1, acc(IDS.t1, 't.ahmed', 'مدرب أول', 'trainer', PW.t1)],
    ['accounts', IDS.t2, acc(IDS.t2, 't.saad', 'مدرب ثان', 'trainer', PW.t2)],
    ['accounts', IDS.head, acc(IDS.head, 'head1', 'رئيس قسم تجريبي', 'head', PW.head)],
    ['accounts', IDS.view, acc(IDS.view, 'user_999', 'حساب اطلاع', 'viewer', PW.view)],
    ['sections', '63854', { crn: '63854', course: 'التوجيه والتحويل 1', kind: 'نظري', trainer: IDS.t1, meets: [], dates: A,
      rows: [{ id: '446000001', name: 'متدرب أول' }, { id: '446000002', name: 'متدرب ثان' }, { id: '446000004', name: 'متدرب رابع' }, { id: '446000005', name: 'متدرب خامس' }, { id: '446000009', name: 'متدرب تم سحبه' }, { id: '446000006', name: 'متدرب سادس' }] }],
    ['sections', '63912', { crn: '63912', course: 'تطبيقات الحاسب المتقدمة', kind: 'نظري', trainer: IDS.t2, meets: [], dates: B, rows: [{ id: '446000002', name: 'متدرب ثان' }, { id: '446000003', name: 'متدرب ثالث' }] }],
    ['marks', '63854', { m: { '446000001': m1, '446000002': m2, '446000004': m4, '446000005': m5, '446000009': { [dk(A[0])]: 'غ' }, '446000006': Object.fromEntries(A.map((h, i) => [dk(h), i === 0 ? 'غ' : 'سحب'])) } }],
    ['marks', '63912', { m: { '446000002': mb2, '446000003': { [dk(B[0])]: 'ح' } } }],
    ['meta', 'settings', { warnT: 4, depT: 5, warnP: 8, depP: 10, lateLimit: 15 }],
    ['meta', 'calendar', { rows: CAL }],
    ['meta', 'reinstated', { rows: [] }],
    ['tacc', '446000001', tacc('446000001', 'متدرب أول', PW.s1)],
    ['tacc', '446000002', tacc('446000002', 'متدرب ثان', PW.s2)],
    ['tacc', '446000003', tacc('446000003', 'متدرب ثالث', PW.s3)],
    ['tacc', '446000004', tacc('446000004', 'متدرب رابع', PW.s4)],
    ['tacc', '446000005', tacc('446000005', 'متدرب خامس', PW.s5)],
  ];
  docs.forEach(([c, id, d]) => sql(`insert into doc (col, id, data) values ('${c}', '${id}', ${j(d)})`));
  return { A, B, m1, d16, d13, d14, datesA };
}

(async () => {
  console.log('تهيئة بيانات اختبارية…');
  const S = seed();
  const T = {};
  for (const [k, u] of [['admin', 'aalkhathami'], ['t1', 't.ahmed'], ['t2', 't.saad'], ['head', 'head1'], ['view', 'user_999'], ['s1', '446000001'], ['s2', '446000002'], ['s3', '446000003'], ['s4', '446000004'], ['s5', '446000005']]) {
    T[k] = await login(u, PW[k]); if (!T[k].ok) { console.log('تعذر دخول', u, T[k]); process.exit(1); }
  }
  const R = async (k, fn, a) => rpc(fn, a || {}, T[k].token);
  const err = (r) => (r.body && (r.body.message || r.body.msg)) || '';
  const put = async (k, b64, type, name) => (await R(k, 'dreq_file_put', { p_name: name || 'شاهد.pdf', p_type: type || 'application/pdf', p_b64: b64 || PDF })).body;

  console.log('\n— بيانات المتدرب والربط بسجل الحضور —');
  const me1 = (await R('s1', 'dreq_mine')).body;
  const a1 = me1.sections.find((x) => x.crn === '63854');
  check('المتدرب يرى غياباته المسجلة وتواريخها من الكشف', a1 && a1.absent === 5 && a1.abs.length === 5, a1);
  check('حالته «محروم» وتاريخ بلوغ الحرمان محسوب', a1.deprived === true && a1.depDate === hOf(S.d16), [a1.deprived, a1.depDate]);
  check('أيام التدريب بعد الحرمان لا تحسب الإجازات', a1.days === 16 && a1.unresolved === true, [a1.days, a1.unresolved]);
  const me2 = (await R('s2', 'dreq_mine')).body, a2 = me2.sections.find((x) => x.crn === '63854');
  check('التأخير بأكثر من حد التأخير يُحتسب غياباً، والأقل لا', a2.absent === 3, a2.absent);
  check('المتدرب لا يرى إلا شعبه', me1.sections.length === 1 && me2.sections.length === 2);
  check('المتدرب لا يقرأ جدول الوثائق مباشرة', ((await docList('dreq', T.s1.token)).body || []).length === 0);

  console.log('\n— المرفقات —');
  const f1 = await put('s1');
  check('رفع PDF صالح', f1 && f1.id && f1.size > 0, f1);
  const f2 = await put('s1', PNG, 'image/png', 'تقرير.png');
  check('رفع صورة PNG صالحة', f2 && f2.id, f2);
  const fbad = await R('s1', 'dreq_file_put', { p_name: 'x.pdf', p_type: 'application/pdf', p_b64: PNG });
  check('ملف لا يطابق محتواه صيغته يُرفض', !fbad.ok && /الصيغ المقبولة/.test(err(fbad)), err(fbad));
  const fexe = await R('s1', 'dreq_file_put', { p_name: 'x.exe', p_type: 'application/x-msdownload', p_b64: PDF });
  check('صيغة غير مقبولة تُرفض', !fexe.ok, err(fexe));
  const big = Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(5 * 1048576 + 10, 0x20)]).toString('base64');
  const fbig = await R('s1', 'dreq_file_put', { p_name: 'big.pdf', p_type: 'application/pdf', p_b64: big });
  check('ملف أكبر من الحد يُرفض', !fbig.ok && /حجم الملف/.test(err(fbig)), err(fbig));
  const ft = await R('t1', 'dreq_file_put', { p_name: 'x.pdf', p_type: 'application/pdf', p_b64: PDF });
  check('المدرب لا يرفع مرفقات باسم متدرب', !ft.ok);

  console.log('\n— التحقق عند التقديم —');
  const base = { crn: '63854', reason: 'ظرف صحي طارئ', count: 5, dates: a1.abs, files: [f1.id, f2.id] };
  const sub = (k, p) => R(k, 'dreq_submit', { p });
  let r = await sub('s1', Object.assign({}, base, { count: 6, dates: a1.abs.concat([S.A[S.A.length - 1]]) }));
  check('العدد المدخل أكثر من المسجل يُرفض برسالة العدد المسجل', !r.ok && /يُظهر 5 غيابات فقط/.test(err(r)), err(r));
  const notAbs = S.A.find((h) => !a1.abs.includes(h) && !S.m1[dk(h)]) || S.A.find((h) => !a1.abs.includes(h));
  r = await sub('s1', Object.assign({}, base, { count: 1, dates: [notAbs] }));
  check('تاريخ ليس غياباً مسجلاً يُرفض ويُحدَّد', !r.ok && err(r).includes(notAbs), err(r));
  r = await sub('s1', Object.assign({}, base, { count: 3, dates: a1.abs.slice(0, 2) }));
  check('عدد التواريخ يجب أن يساوي العدد المختار', !r.ok && /حدد 3/.test(err(r)), err(r));
  r = await sub('s1', Object.assign({}, base, { count: 8, dates: a1.abs }));
  check('عدد خارج النطاق 1–7 يُرفض', !r.ok && /بين 1 و7/.test(err(r)), err(r));
  r = await sub('s1', Object.assign({}, base, { files: [] }));
  check('طلب بلا شواهد يُرفض', !r.ok && /شاهداً/.test(err(r)), err(r));
  r = await sub('s1', Object.assign({}, base, { reason: 'أسباب أخرى', other: '' }));
  check('«أسباب أخرى» بلا توضيح يُرفض', !r.ok && /وضّح/.test(err(r)), err(r));
  r = await sub('s1', Object.assign({}, base, { reason: 'سبب مخترع' }));
  check('سبب خارج القائمة يُرفض', !r.ok, err(r));
  r = await sub('s1', Object.assign({}, base, { crn: '63912' }));
  check('شعبة غير مسجل بها المتدرب تُرفض', !r.ok && /لست مسجلاً/.test(err(r)), err(r));
  r = await sub('s3', Object.assign({}, base, { crn: '63912', count: 1, dates: [S.B[0]], files: [] }));
  check('شعبة بلا غياب مسجل: لا طلب', !r.ok && /لا غياب/.test(err(r)), err(r));
  const fOther = await put('s2');
  r = await sub('s1', Object.assign({}, base, { files: [fOther.id] }));
  check('مرفق يخص متدرباً آخر يُرفض', !r.ok && /المرفقات/.test(err(r)), err(r));

  r = await sub('s1', base);
  check('طلب صحيح يُقبل وينشأ رقمه', r.ok && /^R\d{6}-63854-[0-9A-F]{4}$/.test(r.body.id), r.body);
  const ID1 = r.body.id;
  const d1 = (await docGet('dreq', ID1, T.admin.token)).body[0].data;
  check('مطابق: العدد = المسجل، ولقطة السجل محفوظة', d1.match === 'ok' && d1.snap.absent === 5 && d1.snap.abs.length === 5 && d1.status === 'new', d1);
  check('الطلب مسند لمدرب الشعبة تلقائياً', d1.trainer === IDS.t1 && d1.trainerName === 'مدرب أول');
  r = await sub('s1', Object.assign({}, base, { files: [(await put('s1')).id], count: 1, dates: [a1.abs[0]] }));
  check('طلب ثانٍ يشمل تواريخ طلب مفتوح يُرفض', !r.ok && /طلب مفتوح/.test(err(r)), err(r));
  const fp = await put('s2');
  r = await sub('s2', { crn: '63854', reason: 'أسباب أخرى', other: 'ظرف عائلي طارئ', count: 2, dates: a2.abs.slice(0, 2), files: [fp.id] });
  check('عذر جزئي: العدد أقل من المسجل يُقبل', r.ok, r.body);
  const ID2 = r.body.id;
  check('الطلب الجزئي يظهر «جزئي»', (await docGet('dreq', ID2, T.admin.token)).body[0].data.match === 'partial');

  console.log('\n— القراءة والكتابة المباشرة —');
  const ids = async (k) => ((await docList('dreq', T[k].token)).body || []).map((x) => x.id).sort().join(',');
  check('مدرب الشعبة يرى طلبات شعبه', (await ids('t1')) === [ID1, ID2].sort().join(','));
  check('مدرب آخر لا يرى طلبات شعبة غيره', (await ids('t2')) === '');
  check('رئيس القسم يرى كل الطلبات', (await ids('head')).split(',').length === 2);
  const w1 = await docSet('dreq', ID1, Object.assign({}, d1, { status: 'reinstated' }), T.admin.token);
  check('لا كتابة مباشرة في الطلبات حتى للمسؤول', !w1.ok, w1);
  const w2 = await docDel('dreq', ID1, T.admin.token);
  check('ولا حذف', !w2.ok || !(w2.body || []).length, w2);
  const w3 = await docSet('dreq', 'Rfake', { id: 'Rfake', crn: '63854', status: 'reinstated' }, T.t1.token);
  check('المدرب لا ينشئ طلباً مباشرة', !w3.ok, w3);

  console.log('\n— المرفقات حسب الصلاحية —');
  const get = (k) => R(k, 'dreq_file_get', { p_id: f1.id });
  check('مدرب الشعبة يفتح المرفق', (await get('t1')).ok);
  check('مدرب آخر لا يفتحه', !(await get('t2')).ok);
  check('رئيس القسم يفتحه', (await get('head')).ok);
  check('حساب الاطلاع لا يفتح المرفقات', !(await get('view')).ok);
  check('المتدرب صاحبه يفتحه', (await get('s1')).ok);
  check('متدرب آخر لا يفتحه', !(await get('s2')).ok);
  const lg = (await docGet('dreq', ID1, T.admin.token)).body[0].data.log;
  check('كل اطلاع على مرفق من الموظفين يُسجَّل', lg.filter((x) => x[1] === 'اطلاع على مرفق').length === 2, lg);

  console.log('\n— قرار المدرب —');
  r = await R('t2', 'dreq_decide', { p_id: ID1, p_dec: 'accept', p_text: '' });
  check('مدرب آخر لا يقرر', !r.ok && /لمدرب المقرر/.test(err(r)), err(r));
  r = await R('head', 'dreq_decide', { p_id: ID1, p_dec: 'accept', p_text: '' });
  check('رئيس القسم لا يقرر', !r.ok);
  r = await R('admin', 'dreq_decide', { p_id: ID1, p_dec: 'accept', p_text: '' });
  check('المسؤول لا يقرر في شعبة ليست له', !r.ok);
  r = await R('t1', 'dreq_open', { p_id: ID1 });
  check('فتح المدرب للطلب يجعله «قيد المراجعة»', r.ok && r.body.status === 'review', r.body && r.body.status);
  r = await R('t1', 'dreq_decide', { p_id: ID1, p_dec: 'reject', p_text: '' });
  check('الرفض بلا سبب يُرفض', !r.ok && /سبب الرفض إلزامي/.test(err(r)), err(r));
  r = await R('t1', 'dreq_decide', { p_id: ID1, p_dec: 'docs', p_text: 'أرفق تقرير المستشفى مختوماً' });
  check('طلب استكمال المستندات دون رفض', r.ok && r.body.status === 'docs', r.body);
  const fx = await put('s1');
  r = await R('s1', 'dreq_complete', { p_id: ID1, p_files: [fx.id], p_note: 'أرفقت التقرير' });
  check('المتدرب يستكمل فيعود الطلب للمراجعة', r.ok && (await docGet('dreq', ID1, T.admin.token)).body[0].data.status === 'review', r.body);
  const marksBefore = JSON.stringify((await docGet('marks', '63854', T.admin.token)).body[0].data);
  r = await R('t1', 'dreq_decide', { p_id: ID1, p_dec: 'accept', p_text: 'العذر مقبول' });
  check('قبول العذر', r.ok && r.body.status === 'accepted' && r.body.decision.byName === 'مدرب أول', r.body);
  check('قبول العذر لا يغيّر الكشف', JSON.stringify((await docGet('marks', '63854', T.admin.token)).body[0].data) === marksBefore);
  check('ولا قائمة المعادين', ((await docGet('meta', 'reinstated', T.admin.token)).body[0].data.rows || []).length === 0);
  r = await R('t1', 'dreq_decide', { p_id: ID1, p_dec: 'reject', p_text: 'تغيير' });
  check('لا قرار ثانٍ بعد صدور القرار', !r.ok);

  console.log('\n— قائمة المحرومين دون معالجة —');
  let U = (await R('t1', 'dreq_unresolved')).body;
  const inU = (id) => U.list.some((x) => x.tid === id);
  check('محروم منذ 16 يوم تدريب: في القائمة', inU('446000001'), U.list);
  check('محروم منذ 14 يوم تدريب بالضبط: في القائمة', inU('446000005'));
  check('محروم منذ 13 يوم تدريب: ليس في القائمة بعد', !inU('446000004'));
  check('عمود الحالة: «عذر مقبول» لمن قُبل عذره، و«لم يقدم» لغيره', U.list.find((x) => x.tid === '446000001').req === 'accepted' && U.list.find((x) => x.tid === '446000005').req === 'none');
  check('المتدرب المسحوب فعلاً لا يظهر', !inU('446000009'));
  check('من عليه «سحب» دون بلوغ حد الغياب لا يظهر (منسحب)', !inU('446000006'));
  const dl = (await docGet('dlist', '63854', T.head.token)).body[0].data;
  check('دخول القائمة يُسجَّل بتاريخه', dl.e['446000001'] && dl.e['446000001'].in && !dl.e['446000001'].out, dl);
  const Ut2 = (await R('t2', 'dreq_unresolved')).body;
  check('المدرب يرى قائمة شعبه فقط', Ut2.list.every((x) => x.crn === '63912'));
  check('رئيس القسم يرى القائمة كاملة', (await R('head', 'dreq_unresolved')).body.list.length >= 2);

  console.log('\n— قرار الإعادة من الحرمان —');
  const pickDates = a1.abs.slice(0, 2);
  r = await R('head', 'dreq_reinstate', { p_id: ID1, p_ref: 'قرار 15', p_ref_date: '', p_rayat: '', p_dates: pickDates, p_note: '' });
  check('رئيس القسم لا يصدر قرار الإعادة', !r.ok && /لمدرب المقرر وحده/.test(err(r)), err(r));
  r = await R('admin', 'dreq_reinstate', { p_id: ID1, p_ref: 'قرار 15', p_ref_date: '', p_rayat: '', p_dates: pickDates, p_note: '' });
  check('المسؤول لا يصدره', !r.ok);
  r = await R('t1', 'dreq_reinstate', { p_id: ID1, p_ref: '', p_ref_date: '', p_rayat: '', p_dates: pickDates, p_note: '' });
  check('بلا مرجع نظامي يُرفض', !r.ok && /مرجع الإجراء النظامي إلزامي/.test(err(r)), err(r));
  r = await R('t1', 'dreq_reinstate', { p_id: ID2, p_ref: 'قرار 16', p_ref_date: '', p_rayat: '', p_dates: [], p_note: '' });
  check('لطلب لم يُقبل عذره يُرفض', !r.ok && /قُبل عذره/.test(err(r)), err(r));
  await R('t1', 'dreq_decide', { p_id: ID2, p_dec: 'accept', p_text: '' });
  r = await R('t1', 'dreq_reinstate', { p_id: ID2, p_ref: 'قرار 16', p_ref_date: '', p_rayat: '', p_dates: [], p_note: '' });
  check('لمتدرب غير محروم يُرفض', !r.ok && /غير محروم/.test(err(r)), err(r));
  r = await R('t1', 'dreq_reinstate', { p_id: ID1, p_ref: 'قرار رقم 15/1448', p_ref_date: '20/06/1448', p_rayat: 'نُفذ في رايات', p_dates: pickDates, p_note: '' });
  check('قرار إعادة صحيح من مدرب الشعبة', r.ok && r.body.status === 'reinstated', err(r) || r.body);
  const mk = (await docGet('marks', '63854', T.admin.token)).body[0].data.m['446000001'];
  check('التواريخ المختارة صارت «ح»', pickDates.every((d) => mk[dk(d)] === 'ح'), pickDates.map((d) => mk[dk(d)]));
  check('باقي «سحب» صار «أعيد من الحرمان»', Object.values(mk).filter((c) => c === 'سحب').length === 0 && Object.values(mk).includes('أعيد من الحرمان'), mk);
  const nt = (await docGet('notes', '63854', T.admin.token)).body[0].data.n['446000001'];
  check('ملاحظة على كل خانة عُدّلت تذكر الطلب', pickDates.every((d) => (nt[dk(d)] || '').includes(ID1)), nt);
  const rin = (await docGet('meta', 'reinstated', T.admin.token)).body[0].data.rows;
  check('المتدرب في قائمة المعادين مربوطاً بالطلب', rin.length === 1 && rin[0].id === '446000001' && rin[0].req === ID1, rin);
  U = (await R('t1', 'dreq_unresolved')).body;
  check('بعد الإعادة يخرج من قائمة المحرومين دون معالجة', !inU('446000001'));
  const dl2 = (await docGet('dlist', '63854', T.admin.token)).body[0].data.e['446000001'];
  check('ويُسجَّل خروجه وسببه', dl2.out && dl2.why === 'أُعيد من الحرمان', dl2);

  console.log('\n— سجل مرات الإعادة —');
  /* الإعادة الثانية للمتدرب الثاني في مقرر آخر */
  const fb = await put('s2'); const bAbs = me2.sections.find((x) => x.crn === '63912').abs;
  r = await sub('s2', { crn: '63912', reason: 'التنويم في المستشفى', count: bAbs.length, dates: bAbs, files: [fb.id] });
  const ID3 = r.body && r.body.id; check('طلب المتدرب الثاني في المقرر الثاني', !!ID3, r.body);
  await R('t2', 'dreq_open', { p_id: ID3 }); await R('t2', 'dreq_decide', { p_id: ID3, p_dec: 'accept', p_text: '' });
  r = await R('t2', 'dreq_reinstate', { p_id: ID3, p_ref: 'قرار 22', p_ref_date: '', p_rayat: '', p_dates: bAbs, p_note: '' });
  check('الإعادة في المقرر الثاني لمدربه', r.ok, err(r));
  let C = (await R('t2', 'dreq_counts', { p_tid: '446000002' })).body;
  check('عداد المقرر والإجمالي وعدد المقررات', C.total === 1 && C.courses === 1 && C.byCourse['تطبيقات الحاسب المتقدمة'] === 1, C);
  C = (await R('t1', 'dreq_counts', { p_tid: '446000001' })).body;
  check('مرة واحدة للمتدرب الأول', C.total === 1 && C.list[0].ref === 'قرار رقم 15/1448', C);
  check('رئيس القسم يرى مرات الإعادة', (await R('head', 'dreq_counts', { p_tid: '446000002' })).ok);
  check('مدرب لا يدرّس المتدرب لا يرى مراته', !(await R('t2', 'dreq_counts', { p_tid: '446000001' })).ok);
  check('المتدرب يرى مراته هو فقط', (await R('s1', 'dreq_counts', { p_tid: '446000001' })).ok && !(await R('s1', 'dreq_counts', { p_tid: '446000002' })).ok);

  console.log('\n— إلغاء قرار الإعادة —');
  r = await R('t1', 'dreq_reinst_cancel', { p_id: ID1, p_why: '' });
  check('الإلغاء بلا سبب يُرفض', !r.ok, err(r));
  r = await R('t1', 'dreq_reinst_cancel', { p_id: ID1, p_why: 'صدر القرار على طلب خاطئ' });
  check('إلغاء القرار بسبب', r.ok && r.body.status === 'accepted' && r.body.reinstHist.length === 1, err(r) || r.body);
  const mk2 = (await docGet('marks', '63854', T.admin.token)).body[0].data.m['446000001'];
  check('الكشف يعود كما كان قبل القرار', JSON.stringify(mk2) === JSON.stringify(S.m1), [mk2, S.m1]);
  check('ويخرج من قائمة المعادين، ويبقى غيره', ((await docGet('meta', 'reinstated', T.admin.token)).body[0].data.rows || []).map((x) => x.req).join() === ID3);
  check('ولا يُحتسب في العداد', (await R('t1', 'dreq_counts', { p_tid: '446000001' })).body.total === 0);

  console.log('\n— ما يراه المتدرب —');
  const me1b = (await R('s1', 'dreq_mine')).body, q1 = me1b.requests.find((x) => x.id === ID1);
  check('المتدرب يرى حالة طلبه وقراره', q1 && q1.status === 'accepted' && q1.decision && q1.decision.text === 'العذر مقبول', q1);
  check('ولا يرى سجل اطلاع الموظفين', q1.log.every((x) => x[1] !== 'فتح الطلب' && x[1] !== 'اطلاع على مرفق'));
  check('ويرى مرفقاته', q1.files.length === 3);
  check('رابط التواصل عبر تليجرام في الإعدادات', me1b.cfg.tg === 'https://t.me/gbgab');

  L.done('طلبات رفع الحرمان');
})().catch((e) => { console.error(e); process.exit(1); });
