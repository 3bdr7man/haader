// اختبار واجهة «طلبات رفع الحرمان» في متصفح حقيقي على نسخة الويب المبنية (docs/index.html) وخادم محلي.
// يبدأ ببيانات dreq.test.js (يُشغَّل أولاً)، ثم: شاشة الدخول، وتقديم متدرب لطلب، ومراجعة المدرب وقراراته،
// واطلاع رئيس القسم دون قرار. الأسماء والأرقام مصطنعة.
const { chromium } = require('playwright');
const path = require('path');
const { execFileSync } = require('child_process');
const L = require('./lib');
const { check } = L;
const URL0 = 'http://127.0.0.1:8080/haader/?sb=' + encodeURIComponent(L.BASE);
const OUT = process.env.OUT || '/tmp/dreq-ui';
const SBJS = process.env.SBJS || '/home/claude/stack/node_modules/@supabase/supabase-js/dist/umd/supabase.js';
require('fs').mkdirSync(OUT, { recursive: true });
const PW = { t1: 'Trainer1-pass', head: 'Head-pass-99', s5: 'Lk8j-H6gFd' };
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(300, 0x20), Buffer.from('\n%%EOF')]);

async function page(browser) {
  const ctx = await browser.newContext({ locale: 'ar-SA', viewport: { width: 1280, height: 900 } });
  await ctx.route('https://cdn.jsdelivr.net/**', (r) => r.fulfill({ path: SBJS, contentType: 'text/javascript' }));
  const p = await ctx.newPage(); p.errs = [];
  p.on('pageerror', (e) => p.errs.push(String(e)));
  return p;
}
async function login(p, user, pw) {
  await p.goto(URL0, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#liU', { timeout: 20000 });
  await p.fill('#liU', user); await p.fill('#liP', pw); await p.click('#liB');
}
const shellUp = (p) => p.waitForFunction(() => typeof A !== 'undefined' && A.me && !document.querySelector('#shell').hidden, null, { timeout: 25000 });

(async () => {
  console.log('تهيئة: بيانات اختبار الخادم…');
  execFileSync('node', [path.join(__dirname, 'dreq.test.js')], { stdio: 'ignore' });
  const browser = await chromium.launch();

  console.log('\n— شاشة الدخول —');
  const g = await page(browser);
  await g.goto(URL0, { waitUntil: 'domcontentloaded' }); await g.waitForSelector('#liU');
  const tg = await g.$eval('.dq-tg', (e) => ({ t: e.textContent, href: e.querySelector('a').href }));
  check('رابط التواصل عبر تليجرام لمن لا يملك حساب دخول', /ليس لديك حساب دخول/.test(tg.t) && tg.href === 'https://t.me/gbgab', tg);
  check('زر نسخ قالب الرسالة ظاهر', !!(await g.$('[data-act="dq-tg-copy"]')));
  await g.screenshot({ path: OUT + '/1-login.png' });

  console.log('\n— المتدرب يقدّم طلباً —');
  const s = await page(browser);
  await login(s, '446000005', PW.s5);
  await s.waitForSelector('.sv-card[data-k="dreq"]', { timeout: 25000 }); await s.waitForTimeout(600);
  { await s.evaluate(() => document.querySelectorAll('.tp-modal').forEach((m) => m.remove())); } // تنبيه كلمة المرور المؤقتة
  await s.click('.sv-card[data-k="dreq"]'); await s.waitForSelector('.dq-p', { timeout: 25000 });
  await s.waitForTimeout(800); await s.evaluate(() => document.querySelectorAll('.tp-modal').forEach((m) => m.remove()));
  const card = await s.textContent('.dq-p');
  check('بطاقة طلبات رفع الحرمان في بوابة المتدرب', /طلبات رفع الحرمان/.test(card));
  check('تنبيه «دون معالجة» لمن مضى 14 يوم تدريب على حرمانه', /مضى 14 يوم تدريب على حرمانك/.test(card), card.slice(0, 300));
  await s.click('[data-tq="new"]'); await s.waitForSelector('#dqForm #dqC');
  await s.selectOption('#dqC', '63854'); await s.waitForSelector('#dqN');
  const info = await s.textContent('#dqForm .tp-gnote');
  check('النموذج يعرض الغياب المسجل من الكشف', /سجل الحضور: 5 غيابات/.test(info), info);
  const maxOpt = await s.$$eval('#dqN option', (o) => o.map((x) => x.textContent).filter((x) => /^\d+$/.test(x)).length);
  check('عدد اللقاءات لا يتجاوز المسجل', maxOpt === 5, maxOpt);
  await s.selectOption('#dqN', '2'); await s.waitForSelector('input[name="dqPD"]');
  const boxes = await s.$$('input[name="dqPD"]');
  check('التواريخ للاختيار هي غياباته المسجلة فقط', boxes.length === 5, boxes.length);
  for (const n of [0, 1, 2]) { await s.click(`input[name="dqPD"] >> nth=${n}`, { noWaitAfter: true }); await s.waitForTimeout(200); }
  check('لا يُحدَّد أكثر من العدد المختار', (await s.$$eval('input[name="dqPD"]:checked', (x) => x.length)) === 2);
  await s.selectOption('#dqR', 'ظرف صحي طارئ');
  check('زر الإرسال معطل قبل إرفاق شاهد', await s.$eval('#dqForm button[type=submit]', (b) => b.disabled));
  await s.setInputFiles('#dqF', { name: 'تقرير طبي.pdf', mimeType: 'application/pdf', buffer: PDF });
  await s.waitForFunction(() => document.querySelectorAll('#dqForm .dq-files li').length === 1, null, { timeout: 15000 });
  await s.fill('#dqDt', 'راجعت الطوارئ في اليومين المذكورين'); await s.waitForTimeout(300);
  const sum = await s.textContent('#dqForm');
  check('ملخص الطلب قبل الإرسال (جزئي: 2 من 5)', /ملخص الطلب/.test(sum) && /2 من 5/.test(sum) && /جزئي/.test(sum));
  await s.screenshot({ path: OUT + '/2-trainee-form.png', fullPage: true });
  await s.click('#dqForm button[type=submit]');
  await s.waitForFunction(() => /تم استلام طلبك بنجاح/.test((document.querySelector('.dq-p') || {}).textContent || ''), null, { timeout: 20000 });
  const done = await s.textContent('.dq-p');
  const id = (/R\d{6}-63854-[0-9A-F]{4}/.exec(done) || [])[0];
  check('رسالة الاستلام ورقم الطلب', !!id, done.slice(0, 200));
  await s.waitForFunction(() => /جديد/.test((document.querySelector('.dq-pr') || {}).textContent || ''), null, { timeout: 15000 });
  check('الطلب يظهر في «طلباتي» بحالة «جديد»', /جديد/.test(await s.textContent('.dq-pr')));
  await s.screenshot({ path: OUT + '/3-trainee-card.png', fullPage: true });

  console.log('\n— المدرب يراجع ويقرر —');
  const t = await page(browser);
  await login(t, 't.ahmed', PW.t1); await shellUp(t);
  await t.waitForSelector('#nav a[data-v="dreq"]', { state: 'attached' });
  const badge = await t.$eval('#nav a[data-v="dreq"] i', (i) => (i.hidden ? 0 : +i.textContent));
  check('شارة الطلبات الجديدة في القائمة', badge >= 1, badge);
  await t.evaluate(() => document.querySelector('#nav a[data-v="dreq"]').click());
  await t.waitForFunction((x) => document.body.textContent.includes(x), id, { timeout: 15000 });
  const pg = await t.textContent('#main, main, body');
  check('بطاقات الإحصاءات وقائمة الطلبات', /إجمالي الطلبات/.test(pg) && /المحرومون دون معالجة/.test(pg));
  await t.screenshot({ path: OUT + '/4-trainer-list.png', fullPage: true });
  await t.click(`[data-act="dq-open"][data-id="${id}"]`);
  await t.waitForSelector('#modal .dq-m');
  const m1 = await t.textContent('#modal');
  check('نافذة الطلب: التقييم المبدئي والمقارنة بالسجل', /التقييم المبدئي/.test(m1) && /جزئي: يغطي 2 من 5/.test(m1), m1.slice(0, 300));
  check('عدّاد المهلة ظاهر للمدرب', /يبقى 7 أيام/.test(m1));
  await t.waitForFunction(() => /تقرير طبي\.pdf/.test((document.querySelector('#dqFiles') || {}).textContent || ''), null, { timeout: 15000 });
  check('قائمة الشواهد في الطلب', true);
  await t.screenshot({ path: OUT + '/5-trainer-modal.png', fullPage: true });
  await t.click('[data-act="dq-dec"][data-d="reject"]'); await t.waitForSelector('#dqT');
  await t.click('[data-act="dq-dec-ok"][data-d="reject"]');
  check('الرفض بلا سبب لا يُرسل', (await t.$('#dqT')) !== null);
  await t.click('[data-act="dq-sub-x"]');
  await t.click('[data-act="dq-dec"][data-d="accept"]'); await t.waitForSelector('[data-act="dq-dec-ok"][data-d="accept"]');
  await t.click('[data-act="dq-dec-ok"][data-d="accept"]');
  await t.waitForFunction(() => /قُبل العذر/.test((document.querySelector('#modal') || {}).textContent || ''), null, { timeout: 15000 });
  check('قبول العذر من النافذة', true);
  await t.click('[data-act="dq-rein"]'); await t.waitForSelector('#dqRef');
  await t.click('[data-act="dq-rein-ok"]');
  check('قرار الإعادة بلا مرجع لا يُرسل', (await t.$('#dqRef')) !== null);
  await t.fill('#dqRef', 'قرار 31/1448');
  await t.click('[data-act="dq-rein-ok"]');
  await t.waitForFunction(() => /قرار الإعادة من الحرمان/.test((document.querySelector('#modal .gnote.ok') && document.querySelector('#modal').textContent) || ''), null, { timeout: 15000 });
  const mk = JSON.parse(L.sql(`select data->'m'->'446000005' from doc where col='marks' and id='63854'`));
  check('الكشف تحدّث بعد قرار الإعادة', Object.values(mk).filter((c) => c === 'ح').length >= 2, mk);
  await t.screenshot({ path: OUT + '/6-trainer-reinstated.png', fullPage: true });
  check('لا أخطاء في صفحة المدرب', !t.errs.length, t.errs);

  console.log('\n— رئيس القسم —');
  const h = await page(browser);
  await login(h, 'head1', PW.head); await shellUp(h);
  await h.evaluate(() => document.querySelector('#nav a[data-v="dreq"]').click());
  await h.waitForFunction((x) => document.body.textContent.includes(x), id, { timeout: 15000 });
  await h.click(`[data-act="dq-open"][data-id="${id}"]`); await h.waitForSelector('#modal .dq-m');
  check('رئيس القسم يطلع دون أزرار قرار', !(await h.$('[data-act="dq-dec"]')) && !(await h.$('[data-act="dq-rein"]')) && !(await h.$('[data-act="dq-rein-x"]')));
  await h.click('[data-act="modal-close"]');
  await h.click('[data-act="dq-tab"][data-k="unres"]');
  await h.waitForFunction(() => /بلوغ الحرمان/.test(document.body.textContent), null, { timeout: 15000 });
  check('قائمة المحرومين دون معالجة لرئيس القسم', /تتوقف عند/.test(await h.textContent('body')));
  await h.screenshot({ path: OUT + '/7-head-unresolved.png', fullPage: true });
  check('لا أخطاء في صفحة رئيس القسم', !h.errs.length, h.errs);
  check('لا أخطاء في بوابة المتدرب', !s.errs.length, s.errs);

  await browser.close();
  L.done('واجهة طلبات رفع الحرمان');
})().catch((e) => { console.error(e); process.exit(1); });
