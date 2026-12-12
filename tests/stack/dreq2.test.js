// اختبار المرحلة الثانية لطلبات رفع الحرمان (supabase/20_dreq_review.sql) على خادم محلي حقيقي:
// بطاقة التقييم قبل القرار، ولون عداد الإعادة، وإشعارات رئيس القسم، وتثبيت search_path.
// يبدأ ببيانات dreq.test.js (يُشغَّل أولاً). الأسماء والأرقام والدرجات مصطنعة.
const path = require('path');
const { execFileSync } = require('child_process');
const L = require('./lib');
const { sql, login, rpc, check } = L;

const PW = { admin: 'Admin#2026x', t1: 'Trainer1-pass', t2: 'Trainer2-pass', head: 'Head-pass-99', view: 'Viewer-pass-1', s2: 'Zx7c-Q2wEr', s5: 'Lk8j-H6gFd' };
const j = (o) => "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb";
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(200, 0x20), Buffer.from('\n%%EOF')]).toString('base64');
const err = (r) => (r.body && (r.body.message || r.body.msg)) || '';
const snapDb = () => sql(`select md5(string_agg(col || id || data::text, '|' order by col, id)) from doc where col in ('dreq','marks','notes','sections','meta','dlist','gmarks')`);

(async () => {
  console.log('تهيئة: بيانات اختبار الخادم…');
  execFileSync('node', [path.join(__dirname, 'dreq.test.js')], { stdio: 'ignore' });
  /* درجات مصطنعة لشعبة 63854: مكوّنان عملي ونظري ببنودهما، للمتدرب الثاني */
  const items = [{ n: 'الواجبات', max: 6 }, { n: 'المشاركة', max: 4 }, { n: 'الشهري 1', max: 10 }, { n: 'الشهري 2', max: 10 }];
  sql(`insert into doc (col, id, data) values ('gsec', '63854', ${j({ crn: '63854', name: 'التوجيه والتحويل 1', comps: [
    { k: 'LAB1', max: 30, part: 'عملي', desc: 'الأعمال الفصلية للجزء العملي' }, { k: 'LAB2', max: 20, part: 'عملي', desc: 'الاختبار النهائي العملي' },
    { k: 'LEC1', max: 30, part: 'نظري', desc: 'الأعمال الفصلية للجزء النظري' }],
    items: { LAB1: items, LEC1: items }, rows: [{ id: '446000002', name: 'متدرب ثان', el: true }, { id: '446000001', name: 'متدرب أول', el: true }] })})
    on conflict (col, id) do update set data = excluded.data`);
  sql(`select set_config('haader.sys', '1', true); insert into doc (col, id, data) values ('gmarks', '63854', ${j({ g: { '446000002': { LAB1: 22, LEC1: 18 } }, s: { '446000002': { LAB1: { 'الواجبات': 5, 'المشاركة': 3, 'الشهري 1': 7, 'الشهري 2': 7 }, LEC1: { 'الشهري 1': 6 } } }, t: {} })})
    on conflict (col, id) do update set data = excluded.data`);

  const T = {};
  for (const [k, u] of [['admin', 'aalkhathami'], ['t1', 't.ahmed'], ['t2', 't.saad'], ['head', 'head1'], ['view', 'user_999'], ['s2', '446000002'], ['s5', '446000005']]) {
    T[k] = await login(u, PW[k]); if (!T[k].ok) { console.log('تعذر دخول', u, T[k]); process.exit(1); }
  }
  const R = async (k, fn, a) => rpc(fn, a || {}, T[k] && T[k].token);
  const rid2 = sql(`select id from doc where col='dreq' and data->>'tid'='446000002' and data->>'crn'='63854'`);
  const rid1 = sql(`select id from doc where col='dreq' and data->>'tid'='446000001' and data->>'crn'='63854'`);

  console.log('\n— بطاقة التقييم قبل القرار —');
  const before = snapDb();
  const p = await R('t1', 'dreq_profile', { p_id: rid2 });
  check('مدرب المقرر يفتح البطاقة', p.ok && p.body && p.body.id === rid2, p.body);
  const a = (p.body || {}).att || {};
  check('الحضور والغياب من الكشف بقواعد المنصة', a.pres === 1 && a.abs === 2 && a.late === 2 && a.lateAbs === 1 && a.absent === 3 && a.recorded === 5, a);
  check('نسبة الغياب من المحاضرات التدريبية ونسبة الحضور من المسجلة', typeof a.absRate === 'number' && a.absRate > 0 && a.absRate < 1 && a.attRate === 0.4, a);
  check('حد الإنذار والحرمان للشعبة', a.warn === 4 && a.dep === 5, a);
  const g = (p.body || {}).grades;
  check('الدرجات المرصودة في حاضر: المجموع والمرصود', g && g.entered === 2 && g.of === 3 && Number(g.total) === 40 && Number(g.max) === 80, g);
  check('المعامل: المرصود من مكوّنات الجزء العملي', g && g.labs.n === 1 && g.labs.of === 2, g && g.labs);
  check('الاختبارات الشهرية من بنود الدرجات', g && g.tests.length === 4 && g.tests.some((x) => x.n === 'الشهري 1' && x.v === 7) && g.tests.some((x) => x.k === 'LEC1' && x.n === 'الشهري 2' && x.v === null), g && g.tests);
  const rq = (p.body || {}).reqs || [];
  const other = rq.find((x) => x.crn === '63912');
  check('الطلبات السابقة في كل المقررات', rq.length === 1 && !!other, rq);
  check('طلب المقرر الآخر دون سبب الغياب', other && other.same === false && !('reason' in other), other);
  const ri = (p.body || {}).reinst || {};
  check('مرات الإعادة: 1 في كل المقررات و0 هنا، باللون الأخضر', ri.total === 1 && ri.here === 0 && ri.courses === 1 && ri.level === 'green', ri);
  check('عدد المرفقات', (p.body.files || {}).n >= 1, p.body.files);
  const ch = (p.body || {}).checks || [];
  check('نقاط المراجعة الست', ch.length === 6 && ch.every((x) => x.t && 'v' in x), ch);
  check('لا توصية بقبول أو رفض', !JSON.stringify(p.body).match(/"(recommend|suggest|decision)"/) && /لا يوصي/.test(p.body.note), p.body.note);
  check('فتح البطاقة لا يغيّر أي بيانات', snapDb() === before);
  const p0 = await R('t1', 'dreq_profile', { p_id: rid1 });
  check('متدرب بلا درجات مرصودة: الدرجات فارغة ولا خطأ', p0.ok && p0.body.grades && p0.body.grades.entered === 0, p0.body && p0.body.grades);
  check('متدرب بلا إعادة سابقة: بلا لون', p0.body.reinst.total === 0 && p0.body.reinst.level === 'none', p0.body.reinst);

  console.log('\n— الصلاحيات —');
  check('رئيس القسم يطلع على البطاقة', (await R('head', 'dreq_profile', { p_id: rid2 })).ok);
  check('المسؤول يطلع', (await R('admin', 'dreq_profile', { p_id: rid2 })).ok);
  check('حساب الاطلاع يطلع', (await R('view', 'dreq_profile', { p_id: rid2 })).ok);
  const x2 = await R('t2', 'dreq_profile', { p_id: rid2 });
  check('مدرب لا يدرّس الشعبة لا يطلع', !x2.ok && /ليس من شعبك/.test(err(x2)), x2.body);
  const xs = await R('s2', 'dreq_profile', { p_id: rid2 });
  check('المتدرب لا يفتح بطاقة التقييم ولو كان طلبه', !xs.ok, xs.body);
  const xa = await rpc('dreq_profile', { p_id: rid2 });
  check('الزائر دون دخول ممنوع', !xa.ok, xa.status);
  check('طلب غير موجود', !(await R('t1', 'dreq_profile', { p_id: 'R000000-0-XXXX' })).ok);

  console.log('\n— لون عداد الإعادة —');
  check('0 بلا لون، 1 أخضر، 2 أصفر، 3 فأكثر أحمر', sql(`select string_agg(dreq_level(n), ',' order by n) from generate_series(0, 4) n`) === 'none,green,yellow,red,red');
  check('الدالة المساعدة غير متاحة من الواجهة', !(await R('t1', 'dreq_level', { p_n: 1 })).ok);

  console.log('\n— إشعارات رئيس القسم —');
  const f1 = await R('head', 'dreq_feed');
  const acts = ((f1.body || {}).list || []).map((x) => x.act);
  check('رئيس القسم يرى قبول العذر وقرار الإعادة', f1.ok && acts.includes('قبول العذر') && acts.includes('قرار الإعادة من الحرمان'), acts);
  check('وإلغاء قرار الإعادة', acts.includes('إلغاء قرار الإعادة'), acts);
  check('ولا يرى فتح الطلبات أو الاطلاع على المرفقات', !acts.some((x) => /فتح الطلب|اطلاع على مرفق|تقديم الطلب/.test(x)), acts);
  check('غير المقروء قبل أول اطلاع = الكل', f1.body.unseen === f1.body.list.length && f1.body.unseen > 0, f1.body.unseen);
  check('كل إشعار يذكر المتدرب والمقرر والمدرب', f1.body.list.every((x) => x.name && x.course && x.crn && x.id && 'trainerName' in x));
  check('المدرب لا يقرأ إشعارات رئيس القسم', !(await R('t1', 'dreq_feed')).ok);
  check('حساب الاطلاع لا يقرأها', !(await R('view', 'dreq_feed')).ok);
  check('المتدرب لا يقرأها', !(await R('s2', 'dreq_feed')).ok);
  check('المدرب لا يعلّمها مقروءة', !(await R('t1', 'dreq_feed_seen')).ok);
  const fs = await R('head', 'dreq_feed_seen');
  check('رئيس القسم يعلّمها مقروءة', fs.ok);
  check('بعدها لا غير مقروء', (await R('head', 'dreq_feed')).body.unseen === 0);
  check('التعليم لكل مستخدم وحده: المسؤول ما زال لديه غير مقروء', (await R('admin', 'dreq_feed')).body.unseen > 0);

  /* طلب جديد من المتدرب الخامس ثم قبول عذره: يصل إشعار جديد لرئيس القسم */
  await new Promise((r) => setTimeout(r, 1100));
  const mine = (await R('s5', 'dreq_mine')).body;
  const s = mine.sections.find((x) => x.crn === '63854');
  const file = (await R('s5', 'dreq_file_put', { p_name: 'شاهد.pdf', p_type: 'application/pdf', p_b64: PDF })).body;
  const sub = await R('s5', 'dreq_submit', { p: { crn: '63854', reason: 'ظرف صحي طارئ', count: 1, dates: [s.abs[0]], files: [file.id] } });
  check('المتدرب الخامس يقدّم طلباً', sub.ok, sub.body);
  const f2 = await R('head', 'dreq_feed');
  check('التقديم وحده لا يصل إشعاراً لرئيس القسم', f2.body.unseen === 0, f2.body.unseen);
  const pp = await R('t1', 'dreq_profile', { p_id: sub.body.id });
  const c1 = (pp.body.checks || []).find((x) => /المهلة|منذ التقديم/.test(x.t));
  check('الطلب المفتوح: الأيام منذ التقديم ضمن المهلة', c1 && c1.ok === true, c1);
  const c2 = (pp.body.checks || []).find((x) => /غياب مسجل الآن/.test(x.t));
  check('التاريخ المطلوب غياب مسجل الآن', c2 && c2.ok === true && c2.v === '1 من 1', c2);
  const st0 = sql(`select data->>'status' from doc where col='dreq' and id='${sub.body.id}'`);
  check('فتح البطاقة لا يغيّر حالة الطلب', st0 === 'new', st0);
  const dec = await R('t1', 'dreq_decide', { p_id: sub.body.id, p_dec: 'accept', p_text: '' });
  check('مدرب المقرر يقبل العذر', dec.ok, dec.body);
  const f3 = await R('head', 'dreq_feed');
  check('يصل إشعار القبول لرئيس القسم', f3.body.unseen === 1 && f3.body.list[0].act === 'قبول العذر' && f3.body.list[0].id === sub.body.id, f3.body.list[0]);
  const st1 = sql(`select data->>'status' from doc where col='dreq' and id='${sub.body.id}'`);
  const reinst = sql(`select count(*) from doc, jsonb_array_elements(data->'rows') r where col='meta' and id='reinstated' and r->>'id'='446000005'`);
  check('قبول العذر لا يرفع الحرمان آلياً', st1 === 'accepted' && reinst === '0', [st1, reinst]);

  console.log('\n— تثبيت search_path —');
  const sp = sql(`select string_agg(proname || '=' || coalesce(array_to_string(proconfig, ';'), ''), ',' order by proname) from pg_proc where proname in ('dreq_dk','dreq_iso','dreq_today_serial','dreq_log','ctl_ip','ctl_via','taqni_services_catalog')`);
  check('الدوال السبع مثبتة search_path', sp.split(',').length === 7 && sp.split(',').every((x) => /search_path=public/.test(x)), sp);
  check('dreq_dk ما زالت تعمل', sql(`select dreq_dk('05/06/1448')`) === 'd14480605');

  L.done('رفع الحرمان — المرحلة الثانية');
})();
