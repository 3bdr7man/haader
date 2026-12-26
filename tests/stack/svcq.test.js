// صف «تحتاج قراراً» وتصحيح القرار: التصنيف، ومنع القرار المزدوج، والتراجع عن أثر القرار الأول. بيانات مصطنعة.
const L = require('./lib'); const { sql, rpc, login, check } = L; const { PW, id, dk, seed, PDF } = require('./svc-seed');
let N = 0; const cid = () => `c-test-${Date.now()}-${++N}`, msg = (r) => (r.body && r.body.message) || '';
const mark = (n, d) => sql(`select coalesce(data->'m'->'${id(n)}'->>'${dk(d)}', '') from doc where col = 'marks' and id = '63854'`);
const gm = (p) => sql(`select data#>>'{${p}}' from doc where col = 'gmarks' and id = '63854'`), st = (i) => sql(`select data->>'status' from doc where col in ('sreq', 'dreq') and id = '${i}'`);
const sys = (q) => sql(`select set_config('haader.sys', '1', false); ${q}`);
(async () => {
  const S = seed(), T = {}; sql('truncate att_lock_log; delete from att_lock');
  for (const [k, u, p] of [['admin', 'aalkhathami', PW.admin], ['t1', 't.ahmed', PW.t1], ['t2', 't.saad', PW.t2], ['head', 'head1', PW.head], ['view', 'user_999', PW.view], ['s2', id(2), PW.s], ['s3', id(3), PW.s], ['s5', id(5), PW.s]]) T[k] = (await login(u, p)).token;
  const sub = async (k, p) => { const r = await rpc('svc_submit', { p: Object.assign({ cid: cid() }, p) }, T[k]); if (!r.ok) console.log(k, msg(r)); return r.body.id; };
  const dec = (k, i, p) => rpc('svc_decide', { p_id: i, p }, T[k]), fix = (k, i, p) => rpc('svc_correct', { p_id: i, p }, T[k]), Q = async (k = 't1') => Object.fromEntries((await rpc('svc_queue', {}, T[k])).body.map((x) => [x.id, x]));
  const nt = (n) => sql(`select coalesce(string_agg(body, ' # ' order by id), '') from svc_notif where to_kind = 't' and to_id = '${id(n)}'`), nn = (n) => +sql(`select count(*) from svc_notif where to_kind = 't' and to_id = '${id(n)}'`);
  let r, q;

  console.log('\n— التصنيف —');
  const l1 = await sub('s2', { kind: 'leave', crn: '63854', reason: 'ظرف صحي', dates: [S.U[0], S.U[1]] });
  const a1 = await sub('s2', { kind: 'abs', crn: '63854', date: S.P[3], reason: 'كنت حاضراً في اللقاء', detail: 'كنت حاضراً من البداية' });
  const a2 = await sub('s2', { kind: 'abs', crn: '63854', date: S.P[5], reason: 'كنت حاضراً في اللقاء', detail: 'كنت حاضراً من البداية' });
  const g1 = await sub('s2', { kind: 'grade', crn: '63854', k: 'LEC1', item: 'الشهري 1', reason: 'لم تحتسب إجابتي', detail: 'السؤال الرابع صحيح ولم يحتسب' });
  const f5 = (await rpc('dreq_file_put', { p_name: 'تقرير.pdf', p_type: 'application/pdf', p_b64: PDF.toString('base64') }, T.s5)).body;
  const r1 = (await rpc('svc_dreq', { p: { crn: '63854', reason: 'ظرف صحي طارئ', count: 2, dates: [S.P[4], S.P[5]], files: [f5.id], cid: cid(), detail: 'مراجعة طبية' } }, T.s5)).body.id;
  q = await Q(); check('الطلبات المكتملة: جاهزة للقرار', [l1, a1, a2, g1, r1].every((i) => q[i] && q[i].state === 'ready'), q);
  check('المرفقات معدودة، وغيابها معلومة لا مانع', q[r1].files === 1 && q[l1].info.includes('بلا مرفقات'));
  sys(`update doc set data = jsonb_set(data, '{m,${id(2)},${dk(S.P[5])}}', '"ح"') where col = 'marks' and id = '63854'`);
  await dec('t1', g1, { dec: 'docs', text: 'أرفق صورة الورقة' }); q = await Q();
  check('تغيّر الكشف بعد الاعتراض: يحتاج مراجعة بسببه', q[a2].state === 'review' && /تغيّر الكشف/.test(q[a2].why.join()));
  check('ينتظر المتدرب: ناقص', q[g1].state === 'miss' && /ينتظر/.test(q[g1].why.join()));
  sql(`select set_config('haader.dreq', '1', false); update dreq_file set req = null where req = '${r1}'`); q = await Q(); check('رفع الحرمان بلا شاهد: ناقص', q[r1].state === 'miss' && /شاهد/.test(q[r1].why.join())); sql(`update dreq_file set req = '${r1}' where id = '${f5.id}'`);
  await rpc('att_lock_set', { p: { act: 'close', why: 'نهاية الفصل' } }, T.admin); q = await Q(); check('التحضير المغلق يظهر في التصنيف', q[a1].state === 'review' && q[a1].lock && /مغلق/.test(q[a1].why.join())); 
  r = await dec('t1', a1, { dec: 'accept', text: 'ثبت حضوره', apply: { code: 'ح' } }); check('والموافقة مع تعديل الكشف تُلغى كلها برسالة واضحة', !r.ok && /أُغلق تحضير الفصل/.test(msg(r)) && st(a1) === 'new', r); await rpc('att_lock_set', { p: { act: 'open', why: 'اختبار' } }, T.admin);
  check('الصف لمدرب الشعبة وحده', Object.keys(await Q('t2')).length === 0 && Object.keys(await Q('head')).length === 0 && !(await rpc('svc_queue', {}, T.view)).ok && !(await rpc('svc_queue', {}, T.s2)).ok && !(await rpc('svc_check', { p_d: {} }, T.t1)).ok);
  check('لم يصدر أي قرار آلي', sql(`select count(*) from doc where col in ('sreq', 'dreq') and data ? 'decision'`) === '0');

  console.log('\n— القرار مرة واحدة —');
  const z = await Promise.all([dec('t1', l1, { dec: 'accept', items: { [S.U[0]]: 'ok', [S.U[1]]: 'ok' }, apply: {} }), dec('t1', l1, { dec: 'reject', text: 'مرفوض' }), dec('t1', l1, { dec: 'accept', items: { [S.U[0]]: 'ok', [S.U[1]]: 'ok' }, apply: {} })]);
  check('ثلاثة قرارات في اللحظة نفسها: واحد فقط', z.filter((x) => x.ok).length === 1, z.map(msg)); const win = z.find((x) => x.ok).body;
  check('والسجل يطابق القرار الفائز', st(l1) === win.status && (win.status === 'accepted') === (mark(2, S.U[0]) === 'س') && sql(`select count(*) from doc, jsonb_array_elements(data->'log') l where id = '${l1}' and l->>1 in ('الموافقة على الطلب', 'رفض الطلب')`) === '1');
  let e = ''; try { sql(`select dreq_put('sreq', '${l1}', (select data - 'decision' || '{"status":"cancelled"}' from doc where id = '${l1}'))`); } catch (x) { e = String(x.stderr || x); } check('كتابة قديمة لا تمحو القرار', /قبل لحظات/.test(e));

  console.log('\n— تصحيح القرار —');
  if (win.status === 'rejected') { r = await fix('t1', l1, { dec: 'accept', why: 'قرار بالخطأ', items: { [S.U[0]]: 'ok', [S.U[1]]: 'ok' }, apply: {} }); check('تهيئة: تصحيح إلى موافقة', r.ok, r); }
  const n0 = nn(2), k0 = +sql(`select jsonb_array_length(coalesce(data->'corrections', '[]')) from doc where id = '${l1}'`);
  check('السبب إلزامي، وسبب الرفض كذلك', !(await fix('t1', l1, { dec: 'reject', text: 'لا مبرر' })).ok && !(await fix('t1', l1, { dec: 'reject', why: 'ضغطت خطأ' })).ok);
  for (const k of ['s2', 't2', 'admin', 'head', 'view']) { r = await fix(k, l1, { dec: 'reject', why: 'ضغطت خطأ', text: 'لا مبرر' }); if (r.ok) break; } check('لمدرب المقرر وحده', !r.ok);
  r = await fix('t1', l1, { dec: 'reject', why: 'ضغطت خطأ', text: 'لا مبرر كافٍ' });
  check('من موافقة إلى رفض: يعود الكشف كما كان، ويُرفع الاستئذان', r.ok && r.body.status === 'rejected' && !r.body.apply && mark(2, S.U[0]) === '' && mark(2, S.U[1]) === '' && !new RegExp(l1).test(sql(`select coalesce(data::text, '') from doc where col = 'meta' and id = 'excuses'`)), r);
  check('القرار الأول محفوظ في الطلب والسجل', r.body.corrections.length === k0 + 1 && r.body.corrections[k0].from.dec === 'accept' && r.body.corrections[k0].apply.changes.length === 2 && r.body.log.some((x) => x[1] === 'تصحيح القرار' && /ضغطت خطأ/.test(x[3])) && +sql(`select count(*) from audit where act = 'svc-correct'`) >= 1);
  check('إشعار واحد للمتدرب بلا تفاصيل', nn(2) === n0 + 1 && /صُحّح القرار في طلب الإذن/.test(nt(2)) && !/ضغطت خطأ/.test(nt(2)));
  check('القرار نفسه مرة أخرى مرفوض', !(await fix('t1', l1, { dec: 'reject', why: 'تكرار', text: 'لا مبرر' })).ok);
  r = await dec('t1', a1, { dec: 'accept', text: 'ثبت حضوره', apply: { code: 'ح' } }); check('قبول اعتراض مع تصحيح الكشف', r.ok && mark(2, S.P[3]) === 'ح', r);
  sys(`update doc set data = jsonb_set(data, '{m,${id(2)},${dk(S.P[3])}}', '"م5"') where col = 'marks' and id = '63854'`);
  r = await fix('t1', a1, { dec: 'reject', why: 'ثبت العكس', text: 'السجل صحيح' }); check('ما عُدّل بعد القرار لا يُمس، ويُذكر في السجل', r.ok && mark(2, S.P[3]) === 'م5' && /فلم يُمس/.test(JSON.stringify(r.body.log)), r);
  await rpc('svc_complete', { p_id: g1, p: { note: 'هذه الورقة', cid: cid() } }, T.s2); r = await dec('t1', g1, { dec: 'accept', text: 'احتُسب', apply: { value: 8.5, why: 'السؤال الرابع' } }); check('قبول اعتراض على درجة', r.ok && +gm(`s,${id(2)},LEC1,الشهري 1`) === 8.5, r);
  await rpc('svc_close', { p_id: g1 }, T.t1); r = await fix('t1', g1, { dec: 'reject', why: 'الاحتساب خاطئ', text: 'الإجابة غير صحيحة' });
  check('طلب مغلق يُصحَّح، والدرجة تعود ومجموعها معها', r.ok && r.body.status === 'rejected' && !r.body.final && +gm(`s,${id(2)},LEC1,الشهري 1`) === 7 && +gm(`g,${id(2)},LEC1`) === 22, r);
  r = await fix('t1', g1, { dec: 'accept', why: 'راجعت النموذج', text: '', apply: { value: 9, why: 'السؤال الرابع' } }); check('ومن رفض إلى قبول مع أثره', r.ok && r.body.apply.new === 9 && +gm(`s,${id(2)},LEC1,الشهري 1`) === 9 && r.body.corrections.length === 2, r);
  await rpc('dreq_decide', { p_id: r1, p_dec: 'accept', p_text: '' }, T.t1); r = await fix('t1', r1, { dec: 'reject', why: 'ضغطت خطأ', text: 'التقرير لا يغطي التواريخ' }); check('طلب رفع الحرمان يُصحَّح', r.ok && st(r1) === 'rejected' && mark(5, S.P[4]) === 'غ', r);
  r = await fix('t1', r1, { dec: 'accept', why: 'وصل تقرير آخر' }); await rpc('dreq_reinstate', { p_id: r1, p_ref: 'قرار 12', p_ref_date: '', p_rayat: '', p_dates: [S.P[4]], p_note: '' }, T.t1); r = await fix('t1', r1, { dec: 'reject', why: 'خطأ', text: 'سبب الرفض' }); check('بعد قرار الإعادة يُلغى القرار أولاً', !r.ok && /ألغِ قرار الإعادة/.test(msg(r)), r);
  r = await fix('t1', a2, { dec: 'reject', why: 'خطأ', text: 'سبب' }); check('لا تصحيح لطلب بلا قرار', !r.ok);
  check('الدوال الداخلية مغلقة أمام الزائر', !(await rpc('svc_queue')).ok && !(await rpc('svc_correct', { p_id: a1, p: {} })).ok);
  L.done('صف القرارات وتصحيحها: الخادم');
})().catch((x) => { console.error(x); process.exit(1); });
