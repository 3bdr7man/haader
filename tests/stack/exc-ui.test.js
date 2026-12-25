// واجهة «استثناء قبل الاختبار النهائي» في متصفح حقيقي (نسخة الويب المبنية). تبدأ ببيانات exc.test.js.
const { chromium } = require('playwright');
const path = require('path');
const { execFileSync } = require('child_process');
const L = require('./lib');
const { check } = L;
const URL0 = 'http://127.0.0.1:8080/haader/?sb=' + encodeURIComponent(L.BASE);
const OUT = process.env.OUT || '/tmp/exc-ui';
const SBJS = process.env.SBJS || '/home/claude/stack/node_modules/@supabase/supabase-js/dist/umd/supabase.js';
require('fs').mkdirSync(OUT, { recursive: true });

(async () => {
  execFileSync('node', [path.join(__dirname, 'exc.test.js')], { stdio: 'ignore' });
  const b = await chromium.launch();
  const ctx = await b.newContext({ locale: 'ar-SA', viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await ctx.route('https://cdn.jsdelivr.net/**', (r) => r.fulfill({ path: SBJS, contentType: 'text/javascript' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(URL0); await p.waitForSelector('#liU'); await p.fill('#liU', 't.ahmed'); await p.fill('#liP', 'Trainer1-pass'); await p.click('#liB');
  await p.waitForFunction(() => typeof A !== 'undefined' && A.me && A.m, null, { timeout: 25000 });
  await p.evaluate(() => document.querySelector('#nav a[data-v="exc"]').click());
  await p.waitForSelector('.exc-t');
  let t = await p.textContent('#main, main, body');
  check('صفحة الاستثناء وتقريرها', /استثناء قبل الاختبار النهائي/.test(t) && /35% فأقل/.test(t));
  check('مستحقون لم يُطبَّق عليهم', /مستحقون لم يُطبَّق عليهم/.test(t));
  await p.click('[data-act="exc-prev"]'); await p.waitForSelector('[data-act="exc-go"]');
  const prev = await p.textContent('#modal');
  check('المعاينة: متدربان و15 خانة (الأول عُدّل يدوياً فلم يعد مستحقاً)', /على 2 متدرب/.test(prev) && /15 خانة/.test(prev), prev.slice(0, 200));
  await p.screenshot({ path: OUT + '/1-preview.png' });
  await p.click('[data-act="exc-go"]');
  await p.waitForFunction(() => /مطبَّق/.test(document.body.textContent), null, { timeout: 15000 });
  await p.waitForFunction(() => { const sec = A.m.secBy['63854']; return sec && H.code(A.m, '63854', '2', sec.dates[0]) === 'ث'; }, null, { timeout: 20000 }).catch(() => {});
  check('الكشف يتحدّث بعد التطبيق دون إعادة تحميل', await p.evaluate(() => H.code(A.m, '63854', '2', A.m.secBy['63854'].dates[0]) === 'ث'));
  await p.click('[data-act="exc-open"][data-crn="63854"]'); await p.waitForSelector('.exc-det');
  t = await p.textContent('.exc-t');
  check('التفاصيل: الحالة «استثناء ث» والنسبة الأصلية 35%', /استثناء «ث»/.test(t) && /35\.0%/.test(t));
  check('الأسماء بالأخضر الغامق', (await p.$$('.exc-det .nm-t')).length === 2);
  check('حالة المزامنة: بانتظار المزامنة', /بانتظار المزامنة/.test(t));
  await p.screenshot({ path: OUT + '/2-report.png', fullPage: true });
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), p.click('[data-act="exc-xl"]')]);
  const f = OUT + '/report.xlsx'; await dl.saveAs(f);
  check('تصدير Excel', require('fs').statSync(f).size > 4000);
  // الكشف: الرمز والتمييز
  const st = await p.evaluate(() => { const sec = A.m.secBy['63854'], r = sec.rows.find((x) => x.id === '2'), s = H.stat(A.m, sec, r); return { absent: s.absent, pres: s.pres, excR: s.excR, excN: s.excN, tgt: H.rayatTarget(A.m, 'ث', '') }; });
  check('«ث» تُحتسب حضوراً لا غياباً', st.absent === 0 && st.excN === 7 && st.excR === true, st);
  check('«ث» تُرسل لرايات «حاضر»', st.tgt === 'p');
  check('لا أخطاء في الصفحة', !errs.length, errs);
  await b.close();
  L.done('واجهة الاستثناء');
})().catch((e) => { console.error(e); process.exit(1); });
