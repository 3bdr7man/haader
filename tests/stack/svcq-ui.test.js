// صف «تحتاج قراراً» وتصحيح القرار وإغلاق التحضير في متصفح حقيقي. بيانات مصطنعة.
const { chromium, devices } = require('playwright'); const L = require('./lib'); const { sql, check, rpc, login } = L; const { PW, id, dk, seed } = require('./svc-seed');
const OUT = process.env.OUT || '/tmp/svcq'; require('fs').mkdirSync(OUT, { recursive: true }); const URL0 = 'http://127.0.0.1:8080/haader/?sb=' + encodeURIComponent(L.BASE);
const mark = (n, d) => sql(`select coalesce(data->'m'->'${id(n)}'->>'${dk(d)}', '') from doc where col = 'marks' and id = '63854'`), st = (i) => sql(`select data->>'status' from doc where id = '${i}'`);
(async () => {
  const S = seed(), b = await chromium.launch(), errs = []; let N = 0; sql('truncate att_lock_log; delete from att_lock'); const s2 = (await login(id(2), PW.s)).token, s3 = (await login(id(3), PW.s)).token;
  const sub = async (t, p) => (await rpc('svc_submit', { p: Object.assign({ cid: `c-test-${Date.now()}-${++N}`, crn: '63854' }, p) }, t)).body.id;
  const l1 = await sub(s2, { kind: 'leave', reason: 'ظرف صحي', dates: [S.U[0], S.U[1]] }), l2 = await sub(s3, { kind: 'leave', reason: 'ظرف عائلي', dates: [S.U[0]] }), a1 = await sub(s2, { kind: 'abs', date: S.P[3], reason: 'كنت حاضراً في اللقاء', detail: 'كنت حاضراً من البداية' }), a2 = await sub(s2, { kind: 'abs', date: S.P[5], reason: 'كنت حاضراً في اللقاء', detail: 'كنت حاضراً من البداية' });
  sql(`select set_config('haader.sys', '1', false); update doc set data = jsonb_set(data, '{m,${id(2)},${dk(S.P[5])}}', '"ح"') where col = 'marks' and id = '63854'`);
  const open = async (u, pw, o) => { const c = await b.newContext(Object.assign({ locale: 'ar-SA', timezoneId: 'Asia/Riyadh', viewport: { width: 1280, height: 900 } }, o || {})); await c.route('https://cdn.jsdelivr.net/**', (r) => r.fulfill({ path: process.env.SBJS, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }));
    const p = await c.newPage(); p.on('pageerror', (e) => errs.push(String(e).slice(0, 300))); await p.goto(URL0); await p.waitForSelector('#liU'); await p.fill('#liU', u); await p.fill('#liP', pw); await p.click('#liB'); await p.waitForFunction(() => typeof A !== 'undefined' && A.me && A.fresh, null, { timeout: 30000 }); await p.waitForTimeout(500); return p; };
  const main = (p) => p.innerText('#main'), Q = (i) => `.sv-q[data-q="${i}"]`, noX = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth <= 1);

  const t = await open('t.ahmed', PW.t1); await t.evaluate(() => go('svc')); await t.waitForSelector(`${Q(l1)} [data-act="sv-q"]`, { timeout: 15000 });
  check('الصف يفتح أولاً، والجاهز بأزرار القرار', (await t.$$('.sv-q [data-k="accept"]')).length === 3 && /تحتاج مراجعة/.test(await main(t)));
  check('المتغيّر سجله: سببه ظاهر، وقراره من التفاصيل', /تغيّر الكشف/.test(await t.innerText(Q(a2))) && !(await t.$(`${Q(a2)} [data-act="sv-q"]`)) && !!(await t.$(`${Q(a2)} [data-act="sv-open"]`)));
  await t.screenshot({ path: OUT + '/queue.png', fullPage: true });
  await t.click(`${Q(l1)} [data-k="accept"]`); check('بلا سبب: لا يُرسل', /اكتب سبباً/.test(await t.innerText(Q(l1))) && st(l1) === 'new');
  await t.fill(`${Q(l1)} [data-qf="text"]`, 'استوفى المطلوب'); await t.dblclick(`${Q(l1)} [data-k="accept"]`); await t.waitForFunction((q) => !document.querySelector(q), Q(l1), { timeout: 15000 });
  check('موافقة بضغطة: القرار وأثره مرة واحدة', st(l1) === 'accepted' && mark(2, S.U[0]) === 'س' && mark(2, S.U[1]) === 'س' && sql(`select count(*) from audit where act = 'svc-accept'`) === '1');
  await t.fill(`${Q(l2)} [data-qf="text"]`, 'لا يوجد ما يثبت السبب'); await t.click(`${Q(l2)} [data-k="reject"]`); await t.waitForFunction((q) => !document.querySelector(q), Q(l2), { timeout: 15000 }); check('رفض بضغطة وسبب', st(l2) === 'rejected' && mark(3, S.U[0]) === '');
  await t.fill(`${Q(a1)} [data-qf="text"]`, 'ثبت حضوره'); await t.click(`${Q(a1)} [data-k="accept"]`); check('الاعتراض: لا تُخمَّن الحالة الصحيحة', /اختر الحالة/.test(await t.innerText(Q(a1))) && st(a1) === 'new');

  console.log('\n— التصحيح —');
  await t.evaluate((i) => ACT['sv-open']({ dataset: { id: i } }), l1); await t.waitForSelector('[data-act="sv-sub"][data-k="fix"]'); await t.click('[data-act="sv-sub"][data-k="fix"]'); await t.waitForSelector('#svW2');
  await t.evaluate(() => document.querySelectorAll('#svSub input[value="no"]').forEach((x) => { x.checked = true; })); await t.fill('#svX', 'لا مبرر كافٍ'); await t.click('[data-act="sv-do"]'); check('سبب التصحيح إلزامي', /اكتب سبب التصحيح/.test(await t.innerText('#svE')));
  await t.screenshot({ path: OUT + '/fix.png' }); await t.fill('#svW2', 'ضغطت بالخطأ'); await t.click('[data-act="sv-do"]'); await t.waitForFunction(() => /صُحّح القرار/.test((document.querySelector('.sv-m') || {}).innerText || ''), null, { timeout: 15000 });
  check('القرار تغيّر، والكشف عاد، والأول ظاهر بسببه', st(l1) === 'rejected' && mark(2, S.U[0]) === '' && /كان: موافقة/.test(await t.innerText('.sv-m')) && /ضغطت بالخطأ/.test(await t.innerText('.sv-m')));

  console.log('\n— إغلاق التحضير —');
  const a = await open('aalkhathami', PW.admin); await a.evaluate(() => go('attdue')); await a.waitForSelector('#alBox', { timeout: 15000 }); await a.click('#alBox summary'); await a.click('[data-act="al-close"]'); await a.click('[data-act="al-do"]'); check('الإغلاق: السبب إلزامي', /اكتب السبب/.test(await a.innerText('#alE')));
  await a.fill('#alW', 'نهاية الفصل'); await a.click('[data-act="al-do"]'); await a.waitForFunction(() => /أُغلق تحضير الفصل/.test((document.getElementById('alBar') || {}).innerText || ''), null, { timeout: 15000 }); check('أُغلق وظهرت الشعب والسجل', (await a.$$('[data-act="al-sec"]')).length === 2 && /نهاية الفصل/.test(await a.innerText('#alBox'))); await a.screenshot({ path: OUT + '/lock.png', fullPage: true });
  await t.evaluate(() => { closeModal(); return HAADER_ATTLOCK.load(); }); await t.evaluate((d) => { A.crn = '63854'; A.date = d; A.mode = 'day'; A.pastOpen = true; go('roll'); }, S.P[8]); await t.waitForSelector('#alBar');
  check('كشف المدرب: الأزرار متوقفة والسبب ظاهر', await t.evaluate(() => [...document.querySelectorAll('.day .seg button[data-act="q"]')].every((x) => x.disabled)) && !(await t.$('[data-act="past"]')) && /أُغلق تحضير الفصل/.test(await main(t))); await t.screenshot({ path: OUT + '/roll.png' });
  check('لا رفع للتحضير إلى رايات بعد الإغلاق، والمقارنة باقية', !(await t.$('[data-act="to-sync"]')) && await t.evaluate(() => { A.me.perms.sync = true; go('sync'); return !!document.getElementById('rayShut') && !document.querySelector('input[name="sm"][value="push"]') && !!document.querySelector('input[name="sm"][value="pull"]') && buildPackage().mode === 'pull'; }));
  check('لوحة الإغلاق للمسؤول وحده', await t.evaluate(() => { go('attdue'); return !document.getElementById('alBox'); }));
  await t.evaluate((i) => { go('svc'); ACT['sv-open']({ dataset: { id: i } }); }, a1); await t.waitForSelector('[data-act="sv-sub"][data-k="accept"]'); await t.click('[data-act="sv-sub"][data-k="accept"]'); check('قرار الاعتراض متاح دون تعديل الكشف المغلق', await t.$eval('#svAp', (x) => x.disabled && !x.checked)); await t.click('[data-act="sv-do"]'); await t.waitForFunction(() => /تمت الموافقة/.test((document.querySelector('.sv-m') || {}).innerText || ''), null, { timeout: 15000 }); check('سُجّل القرار وحده', st(a1) === 'accepted' && mark(2, S.P[3]) === 'غ');
  await a.click('[data-act="al-sec"][data-crn="63854"]'); await a.fill('#alW', 'تصحيح كشف'); await a.click('[data-act="al-do"]'); await a.waitForFunction(() => /مفتوحة استثناءً/.test(document.getElementById('alBar').innerText), null, { timeout: 15000 }); check('فتح شعبة واحدة', /63854/.test(await a.innerText('#alBar')) && sql(`select att_locked('63854')::text || att_locked('63912')::text`) === 'falsetrue');
  await a.click('[data-act="al-open"]'); await a.fill('#alW', 'تمديد'); await a.click('[data-act="al-do"]'); await a.waitForFunction(() => !document.getElementById('alBar'), null, { timeout: 15000 }); check('إعادة الفتح للكل', sql('select count(*) from att_lock') === '0');

  console.log('\n— إيقاف المزامنة مع رايات —');
  const RY = "('rayat.att_push','rayat.att_pull','rayat.grades_push','rayat.grades_pull')", flip = (v) => sql(`update integ_service set enabled = ${v} where id in ${RY}; update platform_ctl set ver = ver + 1`);
  flip(false);
  const t2 = await open('t.ahmed', PW.t1); await t2.evaluate(() => HAADER_CTL.load(true)); await t2.evaluate(() => { A.me.perms.sync = true; A.crn = '63854'; go('sync'); });
  check('صفحة مزامنة التحضير: إشعار وحده بلا حزمة', await t2.evaluate(() => !!document.getElementById('ryOff') && !document.querySelector('#main [data-act="sync-copy"], main [data-act="sync-copy"]')));
  check('صفحة مزامنة الدرجات: إشعار وحده', await t2.evaluate(() => { go('gsync'); return !!document.getElementById('ryOff') && !document.querySelector('[data-act="g-up"],[data-act="g-read"],[data-act="g-pkg"]'); }));
  check('تبويب المطابقة في تعديل الدرجات متوقف', await t2.evaluate(() => /متوقفة/.test(HAADER_GS.view({}))));
  const srv = (fn, a) => t2.evaluate(async ([f, x]) => { try { await HAADER_WEB.rpc(f, x); return 'ok'; } catch (e) { return String(e.message || e); } }, [fn, a]);
  const no = [];
  for (const k of ['att_push', 'att_pull', 'grades_push', 'grades_pull']) no.push(await srv('sync_begin', { p_svc: 'rayat.' + k, p_key: 'x-' + k }));
  check('الخادم يرفض تذاكر الخدمات الأربع', no.every((x) => /معطلة/.test(x)), no);
  const no2 = [await srv('rayat_read_save', { p: {} }), await srv('grade_sync_apply', { p: {} })]; check('الخادم يرفض حفظ قراءة رايات واعتماد درجاتها', no2.every((x) => /متوقفة/.test(x)), no2);
  flip(true); const back = await srv('rayat_read_save', { p: {} }); check('بعد إعادة الفتح يعود المسار كما كان', !/متوقفة/.test(back), back);
  await t2.context().close();

  console.log('\n— الجوال —');
  const m = await open('t.ahmed', PW.t1, devices['iPhone 13']); await m.evaluate(() => go('svc')); await m.waitForSelector('.sv-q', { timeout: 15000 }); check('الصف يناسب الجوال', await noX(m)); await m.screenshot({ path: OUT + '/m.png', fullPage: true });
  check('بلا أخطاء في الصفحة', !errs.length, errs); await b.close(); sql('truncate att_lock_log; delete from att_lock'); L.done('صف القرارات والإغلاق: الواجهة');
})().catch((x) => { console.error(x); process.exit(1); });
