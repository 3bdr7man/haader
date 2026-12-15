// اختبار واجهة الفصول ومزامنة مسار في متصفح حقيقي على docs/index.html وخادم محلي. بيانات مصطنعة.
const { chromium } = require('playwright');
const L = require('./lib'); const { sql, check } = L; const { PW, IDS, id, N, seed } = require('./terms-seed');
const OUT = process.env.OUT || '/tmp/terms-ui'; require('fs').mkdirSync(OUT, { recursive: true });
const URL0 = 'http://127.0.0.1:8080/haader/?sb=' + encodeURIComponent(L.BASE);
const enc = (o) => 'MASAR-GRADES-1:' + Buffer.from(JSON.stringify(o)).toString('base64');
const R = (n, crn, score, st) => ({ id: id(n), name: N[n - 1], sec: '63856', crn, score, max: 20, st: st || 'ok', n: 1 });
const pkg = (term) => ({ app: 'masar-grades', v: 1, term, at: '2026-12-15T10:00:00Z', course: { name: 'توجيه وتحويل 1', code: 'شبكا 121' }, exams: [
  { id: 'hw4m', title: 'الاختبار الثاني', kind: 'main', max: 20, target: { comp: 'LAB1', item: 'الشهري 2', step: 0.01 }, rows: [R(1, '63854', 18), R(2, '63854', 10), R(3, '63854', null, 'none'), R(5, '63857', 16), R(6, '63857', 12)] },
  { id: 'fin1', title: 'الاختبار النهائي', kind: 'main', max: 20, target: { comp: 'LAB2', item: '', step: 0.01 }, rows: [R(1, '63854', 19), R(3, '63854', 12)] }] });
(async () => {
  seed(); const b = await chromium.launch(); const errs = [];
  const open = async (u, pw, vp) => { const c = await b.newContext({ locale: 'ar-SA', viewport: vp || { width: 1360, height: 900 }, acceptDownloads: true });
    await c.route('https://cdn.jsdelivr.net/**', (r) => r.fulfill({ path: process.env.SBJS, contentType: 'text/javascript' })); const p = await c.newPage(); p.on('pageerror', (e) => errs.push(String(e)));
    await p.goto(URL0); await p.waitForSelector('#liU'); await p.fill('#liU', u); await p.fill('#liP', pw); await p.click('#liB'); await up(p); return p; };
  const up = async (p) => { await p.waitForFunction(() => typeof A !== 'undefined' && A.me && !document.querySelector('#shell').hidden && window.HAADER_TERMS && window.HAADER_TERMS.st, null, { timeout: 20000 }); };
  const go = async (p, v) => { await p.evaluate((x) => window.go ? go(x) : 0, v); await p.waitForTimeout(700); };
  const main = (p) => p.$eval('#main', (e) => e.innerText);
  const T = (p) => p.$eval('#toast', (e) => e.textContent);

  const t = await open('t.ahmed', PW.t1);
  check('محدد «اختر الفصل التدريبي» في الأعلى على الفصل النشط', await t.$eval('.tpk', (e) => /اختر الفصل التدريبي/.test(e.innerText) && e.querySelector('select').value === '1448-1'));
  await t.screenshot({ path: OUT + '/home.png' });

  console.log('\n— مزامنة الدرجات —');
  await go(t, 'msync'); check('الصفحة تفتح وترشد إلى الحزمة', /لم تُحمَّل درجات بعد/.test(await main(t)));
  const load = async (p, o) => { await p.evaluate(() => { if (!HAADER_MSYNC.S.pasting) { HAADER_MSYNC.S.pasting = true; render(true); } }); await p.fill('#msTxt', enc(o)); await p.click('[data-act="ms-load"]'); await p.waitForTimeout(900); };
  await load(t, pkg('1448-2')); check('حزمة فصل آخر: تحذير ولا تُحمَّل', /من فصل تدريبي آخر/.test(await t.$eval('#modal', (e) => e.innerText)) && sql('select count(*) from msync_src') === '0'); await t.click('#modal [data-act="modal-close"]');
  await load(t, pkg('1448-1')); await t.waitForSelector('.ms-card');
  const card = await t.$eval('.ms-card', (e) => e.innerText);
  check('بطاقة الشعبة بكل البيانات المطلوبة', ['رمز المقرر', 'الفصل التدريبي', 'عدد المتدربين', 'الدرجات في مسار', 'المرصودة في حاضر', 'تحتاج إلى مزامنة', 'بدء مزامنة الشعبة'].every((x) => card.includes(x)), card);
  await t.screenshot({ path: OUT + '/msync-cards.png', fullPage: true });
  await t.click('.ms-card [data-act="ms-check"][data-crn="63854"]:not([data-exam])'); await t.waitForFunction(() => /فحص فقط/.test((document.getElementById('msOut') || {}).innerText || ''));
  check('الفحص لا يكتب', sql('select count(*) from msync_run') === '0' && sql(`select count(*) from grade_import`) === '0');
  await t.click('.ms-card [data-act="ms-go"][data-crn="63854"]'); await t.waitForSelector('[data-act="ms-run"]'); check('نافذة التأكيد تذكر الفصل والخانة', /الفصل التدريبي الأول 1448[\s\S]*LAB2/.test(await t.$eval('#modal', (e) => e.innerText)));
  await t.click('[data-act="ms-run"]'); await t.waitForSelector('.ms-b', { timeout: 15000 });
  check('إشعار «تمت المزامنة جزئياً» بنصه (درجة محفوظة أعلى لم تُستبدل)', /تمت المزامنة جزئياً، تم رصد بعض الدرجات وتعذر رصد الدرجات المتبقية/.test(await t.$eval('.ms-b', (e) => e.innerText)), await t.$eval('.ms-b', (e) => e.innerText));
  await t.screenshot({ path: OUT + '/msync-partial.png', fullPage: true });
  check('الشعبة الأخرى لم تُمس', sql(`select data->'s' from doc where col='gmarks' and id='63857'`) === '{}');
  await t.selectOption('[data-change="ms-f"][data-k="crn"]', '63857'); await t.waitForTimeout(400);
  await t.click('.ms-card [data-act="ms-go"][data-crn="63857"]'); await t.click('[data-act="ms-run"]'); await t.waitForFunction(() => /بنجاح/.test((document.querySelector('.ms-b') || {}).innerText || ''), null, { timeout: 15000 });
  check('إشعار «تمت المزامنة بنجاح» بنصه', /تمت المزامنة بنجاح، وتم رصد جميع الدرجات المستهدفة في منصة حاضر/.test(await t.$eval('.ms-b', (e) => e.innerText)));
  check('والدرجتان في القاعدة', sql(`select (data->'s'->'${id(5)}'->'LAB1'->>'الشهري 2') || '|' || (data->'s'->'${id(6)}'->'LAB1'->>'الشهري 2') from doc where col='gmarks' and id='63857'`) === '8|6');
  await t.screenshot({ path: OUT + '/msync-ok.png', fullPage: true });
  // انقطاع الاتصال أثناء التنفيذ
  await t.click('[data-act="ms-tab"][data-k="exam"]'); await t.waitForTimeout(300);
  await t.route('**/rpc/msync_exec', (r) => r.abort()); await t.click('[data-act="ms-go"]'); await t.click('[data-act="ms-run"]'); await t.waitForSelector('.ms-b.bad', { timeout: 20000 });
  check('انقطاع الاتصال: إشعار «لم تتم المزامنة» بنصه وسببه', /لم تتم المزامنة، لم يتم تحديث أي درجة/.test(await t.$eval('#msOut', (e) => e.innerText)) && /الاتصال/.test(await t.$eval('#msOut', (e) => e.innerText)));
  await t.screenshot({ path: OUT + '/msync-fail.png', fullPage: true }); await t.unroute('**/rpc/msync_exec');
  await t.click('[data-act="ms-go"][data-retry]'); await t.click('[data-act="ms-run"]'); await t.waitForSelector('.ms-b.ok', { timeout: 15000 }); check('إعادة الحالات غير المكتملة بعد عودة الاتصال', true);
  const gi = sql('select count(*) from grade_import'); await t.click('[data-act="ms-tab"][data-k="all"]'); await t.waitForTimeout(300); check('خيار جميع المقررات', /جميع المقررات/.test(await main(t)));
  await t.click('[data-act="ms-go"]'); await t.click('[data-act="ms-run"]'); await t.waitForSelector('.ms-b', { timeout: 15000 }); check('إعادة الكل لا تكرر رصد شيء', sql('select count(*) from grade_import') === gi, [gi, sql('select count(*) from grade_import')]);
  await t.click('[data-act="ms-tab"][data-k="course"]'); await t.waitForTimeout(300); check('خيار مقرر محدد', /مزامنة المقرر/.test(await main(t)));
  await t.click('[data-act="ms-tab"][data-k="log"]'); await t.waitForSelector('[data-act="ms-det"]'); const n1 = (await t.$$('[data-act="ms-det"]')).length;
  await t.screenshot({ path: OUT + '/msync-log.png', fullPage: true });
  await t.reload(); await up(t); await go(t, 'msync'); await t.waitForSelector('[data-act="ms-tab"]'); await t.click('[data-act="ms-tab"][data-k="log"]'); await t.waitForSelector('[data-act="ms-det"]'); check('السجل باقٍ بعد تحديث الصفحة', (await t.$$('[data-act="ms-det"]')).length === n1 && n1 >= 4, n1);
  await t.selectOption('[data-change="ms-lf"][data-k="crn"]', '63857'); await t.waitForTimeout(700); check('تصفية السجل بالشعبة', (await t.$$eval('#main tbody tr', (r) => r.every((x) => x.innerText.includes('63857')))));
  await t.click('[data-act="ms-det"]'); await t.waitForSelector('#modal .ms-t', { state: 'attached' }); check('تفاصيل العملية بالمتدربين', /تمت مزامنتها/.test(await t.$eval('#modal', (e) => e.innerText))); await t.click('#modal [data-act="modal-close"]');

  console.log('\n— إدارة الفصول —');
  const a = await open('aalkhathami', PW.admin); await go(a, 'termdash'); await a.waitForSelector('.tkpis');
  const dash = await main(a); check('لوحة الفصل بكل المؤشرات', ['المقررات', 'الشعب', 'المتدربون', 'المدربون', 'الاختبارات', 'عمليات المزامنة', 'اكتمال رصد الدرجات', 'اكتمال الحضور', '29/07/1448'].every((x) => dash.includes(x)), dash.slice(0, 600));
  await a.screenshot({ path: OUT + '/dash.png', fullPage: true });
  await go(a, 'termadmin'); await a.waitForSelector('[data-act="term-edit"][data-t="1448-2"]'); await a.screenshot({ path: OUT + '/admin.png', fullPage: true });
  await a.click('[data-act="term-edit"][data-t="1448-2"]'); await a.fill('#teSH', '09/08/1448'); await a.fill('#teEH', '29/12/1448'); await a.screenshot({ path: OUT + '/edit.png' }); await a.click('[data-act="term-edit-ok"]'); await a.waitForTimeout(900);
  check('حفظ تاريخي الفصل الثاني بالهجري', sql(`select starts || '|' || ends_h from term where id='1448-2'`) === '2027-01-17|29/12/1448');
  await a.click('[data-act="term-secs"][data-t="1448-2"]'); await a.waitForTimeout(900); check('قبل النهاية: الإنشاء غير متاح مع السبب', /بعد نهاية الفصل التدريبي الأول 1448 في 29\/07\/1448/.test(await main(a)) && !(await a.$('[data-act="ts-new"]')), await main(a));
  sql(`update term set ends = riyadh_today() - 1 where id='1448-1'`); await a.reload(); await up(a); await go(a, 'termsecs'); await a.selectOption('[data-change="term-sel"]', '1448-2'); await a.waitForSelector('[data-act="ts-new"]');
  await a.click('[data-act="ts-new"]'); await a.waitForSelector('#tsC'); await a.fill('#tsC', '81001'); await a.fill('#tsK', 'شبكا 121'); await a.fill('#tsN', 'التوجيه والتحويل 1'); await a.selectOption('#tsR', IDS.t1); await a.selectOption('#tsY', 'كلاهما');
  await a.selectOption('.tsD >> nth=0', 'الاثنين'); await a.fill('.tsT >> nth=0', '08:00'); await a.fill('#tsL', `446000031\tمتدرب الفصل الثاني الأول\n2- ٤٤٦٠٠٠٠٣٢ متدرب الفصل الثاني الثاني`); await a.selectOption('#tsG', '1448-1|63854');
  await a.screenshot({ path: OUT + '/secform.png' }); await a.click('[data-act="ts-save"]'); await a.waitForTimeout(1500);
  check('إنشاء شعبة للفصل الثاني من الواجهة', sql(`select (data->>'mode') || jsonb_array_length(data->'rows') || (data->>'termId') from doc_term where col='sections' and id='81001'`) === 'كلاهما21448-2', await T(a)); await a.screenshot({ path: OUT + '/secs.png', fullPage: true });
  await go(a, 'termadmin'); await a.waitForSelector('[data-act="term-act"][data-t="1448-2"]'); await a.click('[data-act="term-act"][data-t="1448-2"]'); await a.waitForTimeout(600); await a.fill('#tcC', '1448-2'); await a.click('[data-act="term-act-ok"]'); await a.waitForTimeout(3500); await up(a);
  check('تفعيل الثاني: الصفحة تعمل عليه وحده', await a.$eval('.tpk select', (e) => e.value) === '1448-2' && await a.evaluate(() => Object.keys(A.raw.sections).join()) === '81001'); await go(a, 'home'); await a.waitForTimeout(500); await a.screenshot({ path: OUT + '/home2.png', fullPage: true });
  const all = await a.evaluate(() => { const bad = []; NAV.forEach(([, L]) => L.forEach(([v]) => { try { A.view = v; render(true); const x = document.getElementById('main').innerText; if (/undefined|NaN/.test(x)) bad.push(v); } catch (e) { bad.push(v + ': ' + e.message); } })); return bad; }); check('كل صفحات المنصة تعمل في فصل جديد فارغ', all.length === 0, all);
  // تبويب المدرب ما زال على الفصل الأول
  const st = await t.evaluate(async () => { try { await HAADER_WEB.rpc('doc_merge', { p_col: 'marks', p_id: '81001', p_patch: { m: { x: { d14480310: 'ح' } } }, p_crn: null }); return 'كُتب'; } catch (e) { return e.message; } }); check('تبويب المدرب القديم لا يكتب في الفصل الجديد', /لا تختلط/.test(st), st);
  await go(a, 'home'); await a.selectOption('.tpk select', '1448-1'); await a.waitForTimeout(2500); await up(a);
  check('اختيار الفصل الأول يحمّل بياناته وحدها', await a.evaluate(() => Object.keys(A.raw.sections).sort().join()) === '63854,63857,74306' && /للقراءة فقط/.test(await main(a)));
  await go(a, 'msync'); await a.waitForTimeout(900); check('سجل مزامنة الفصل السابق متاح للعرض', /سجل العمليات السابقة/.test(await main(a)) && (await a.$$('[data-act="ms-det"]')).length >= 4); await a.screenshot({ path: OUT + '/past.png', fullPage: true });
  await go(a, 'termfind'); await a.fill('#tfQ', 'خالد'); await a.click('[data-act="tf-go"]'); await a.waitForTimeout(800); check('البحث في الأرشيف', /الفصل التدريبي الأول 1448/.test(await main(a)) && /446000001/.test(await main(a))); await a.screenshot({ path: OUT + '/find.png', fullPage: true });
  await a.click('.tbar [data-act="term-back"]'); await a.waitForTimeout(2000); await up(a); check('العودة إلى الفصل الحالي', await a.$eval('.tpk select', (e) => e.value) === '1448-2');
  await go(a, 'termadmin'); await a.click('[data-act="term-bk"]'); await a.waitForSelector('[data-act="term-bk-v"]'); await a.click('[data-act="term-bk-v"]'); await a.waitForFunction(() => /سليمة/.test(document.getElementById('main').innerText), null, { timeout: 15000 }); check('التحقق من النسخة الاحتياطية من الواجهة', true);
  // خروج ودخول
  const a2 = await open('aalkhathami', PW.admin); check('بعد الخروج والدخول: البيانات باقية والفصل النشط محدد', await a2.$eval('.tpk select', (e) => e.value) === '1448-2' && await a2.evaluate(() => !!A.raw.sections['81001']));
  const m = await open('t.ahmed', PW.t1, { width: 390, height: 800 }); check('الجوال: المحدد ظاهر ولا تمرير أفقي', await m.evaluate(() => { const r = document.querySelector('.tpk').getBoundingClientRect(); return r.width > 100 && document.documentElement.scrollWidth <= 392; })); await go(m, 'msync'); await m.waitForTimeout(800); await m.screenshot({ path: OUT + '/mobile.png' });
  check('المدرب لا يرى إدارة الفصول', await m.evaluate(() => { go('termadmin'); return /لمسؤول المنصة وحده/.test(document.getElementById('main').innerText); }));
  check('لا أخطاء برمجية', errs.length === 0, errs);
  await b.close(); L.done('واجهة الفصول ومزامنة مسار');
})().catch((e) => { console.error(e); process.exit(1); });
