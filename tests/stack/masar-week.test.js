// مسار 3.1.0: أنشطة الأسبوع داخل درسه: الموضع، والروابط القديمة، وبقاء الإجابات والمحاولات. بيانات مصطنعة. MASAR_KEYS مثل masar-fix.
const fs = require('fs'), { chromium } = require('playwright'); const L = require('./lib'), { sql, check } = L; const { PW, N, id, seed } = require('./terms-seed');
const OUT = process.env.OUT || '/tmp', P = 'Old-Pass-77', U = 'http://127.0.0.1:8080/haader/masar/?sb=' + encodeURIComponent(L.BASE), PG = '.modal.pg:not([hidden])';
const j = (o) => "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb", wk = (w) => `${PG} .lsw[data-lw="${w}"]`;
(async () => {
  seed(); sql('truncate masar_doc, masar_state, masar_lock, masar_key, masar_peer, masar_msg'); sql(fs.readFileSync(process.env.MASAR_KEYS, 'utf8'));
  sql(`insert into masar_doc (path, col, id, data) values ('config/secs', 'config', 'secs', ${j({ items: ['63854', '74306'] })})`);
  sql(`set haader.sys = '1'; insert into doc (col, id, data) values ('tacc', '${id(2)}', ${j({ id: id(2), name: N[1], st: 'active', temp: false, ...L.pwFields(P) })}) on conflict (col, id) do update set data = excluded.data`);
  sql(`update trainee_account set st = 'active'`);
  const b = await chromium.launch(), errs = [], hello = (g) => g.waitForFunction(() => /صباح الخير|مساء الخير/.test(document.body.innerText), null, { timeout: 20000 });
  const enter = async (u, p, vp) => {
    const c = await b.newContext({ timezoneId: 'Asia/Riyadh', locale: 'ar-SA', viewport: vp || { width: 1366, height: 850 } }), g = await c.newPage(); g.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 300)));
    await g.goto(U); await g.waitForSelector('#u', { state: 'visible' }); await g.fill('#u', u); await g.fill('#p', p); await g.click('#go'); await hello(g); await g.waitForTimeout(700); return g;
  };
  const go = async (g, h) => { await g.evaluate((x) => { location.hash = x; }, h); await g.waitForTimeout(800); }, hash = (g) => g.evaluate(() => decodeURIComponent(location.hash));
  const page = (g) => g.evaluate(() => { const m = [...document.querySelectorAll('.modal.pg')].find((x) => !x.hidden); return m ? [m.dataset.page, m.innerText.replace(/\s+/g, ' ')] : ['', '']; }), back = async (g) => { await g.click(`${PG} .pgback`); await g.waitForTimeout(600); };
  const s = await enter(id(2), P), T = async (w) => (await s.innerText(wk(w))).replace(/\s+/g, ' ');

  check('المتدرب والواجب 3 مخفي عنه: لا تبويب مكرر', await s.evaluate(() => document.getElementById('wqBtn').hidden && document.getElementById('lqBtn').hidden));
  await go(s, 'lessons');
  check('درسا الأسبوعين 14 و15 فيهما اختباراهما، والأسبوع 11 فيه أسئلة الواجب 2', /Routing addressing.*اختبار الأسبوع/.test(await T('الرابع عشر')) && /EIGRP.*اختبار الأسبوع/.test(await T('الخامس عشر')) && /next hop.*أسئلة واجب 2/.test(await T('الحادي عشر')) && await s.locator(`${PG} .wka`).count() === 3, await T('الحادي عشر'));
  await s.screenshot({ path: OUT + '/lessons.png' });

  await s.click(`${wk('الرابع عشر')} [data-wq]`); await s.click('#wqGo'); const n = await s.locator('#wqBody .lqq').count();
  for (let i = 0; i < n; i++) await s.locator(`#wqBody .lqq[data-i="${i}"] .lqop`).first().click();
  await s.click('#wqSub'); await s.waitForSelector('#wqBody .lqx'); const best = (await s.innerText('#wqBody .lqstat')).match(/(\d+)\/\d+/)[1]; await back(s);
  check('الرجوع يعيد إلى الدرس والنتيجة فيه', (await page(s))[0] === 'lessons' && (await T('الرابع عشر')).includes(`أفضل نتيجة ${best} من ${n}، والمحاولات 1 من 2`), await T('الرابع عشر'));
  await s.click(`${wk('الحادي عشر')} [data-wlq]`); const q1 = await s.innerText(`${PG} .lqhead`);
  for (let i = 0; i < 3; i++) await s.locator('#lqList .lqq').nth(i).locator('.lqop').first().click();
  await back(s); check('أسئلة الواجب 2 من الدرس، وحالتها فيه', /واجب/.test(q1) && /أجبت 3،/.test(await T('الحادي عشر')), [q1, await T('الحادي عشر')]);

  await go(s, 'home'); await go(s, 'weekly'); let p = await page(s); check('الرابط القديم للاختبار الأسبوعي يفتح الدرس', p[0] === 'lessons' && await hash(s) === '#lessons', [p[0], await hash(s)]);
  await back(s); check('والرجوع بعده لا يدور في حلقة', (await page(s))[0] === 'home', (await page(s))[0]);
  await go(s, 'questions'); p = await page(s); check('رابط «أسئلة على اللاب» القديم يفتح درس الأسبوع 11', p[0] === 'lessons' && await s.evaluate(() => document.activeElement.dataset.lw) === 'الحادي عشر', p[1].slice(0, 200));
  await go(s, 'home');

  await s.waitForTimeout(2500); await s.reload(); await hello(s); await s.waitForTimeout(900); await go(s, 'lessons');
  check('الإجابات والمحاولات باقية بعد إعادة الفتح', /المحاولات 1 من 2/.test(await T('الرابع عشر')) && /أجبت 3،/.test(await T('الحادي عشر')));

  const a = await enter('aalkhathami', PW.admin); await go(a, 'lessons'); await a.click(`${wk('الخامس عشر')} [data-wq]`); await a.waitForTimeout(900); p = await page(a);
  check('المدرب: الأسئلة والنتائج من الدرس', p[0] === 'weekly' && /عرض المدرب/.test(p[1]), p[1].slice(0, 160));
  await go(a, 'questions'); p = await page(a); check('المدرب: «أسئلة على اللاب» باقٍ لأسئلة الواجب 3', p[0] === 'questions' && await a.evaluate(() => !document.getElementById('lqBtn').hidden) && /الواجب الثالث/.test(p[1]), p[1].slice(0, 200));
  await go(a, 'releases'); p = await page(a); check('الإصداران 3.1.0 و3.0.1 في السجل', /3\.1\.0/.test(p[1]) && /3\.0\.1/.test(p[1]));
  const m = await enter(id(2), P, { width: 390, height: 844 }); await go(m, 'lessons'); check('الجوال بلا تمرير أفقي', await m.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1);
  await m.locator(wk('الرابع عشر')).scrollIntoViewIfNeeded(); await m.screenshot({ path: OUT + '/m.png' });
  check('لا أخطاء برمجية', !errs.length, [...new Set(errs)].slice(0, 5)); await b.close(); L.done('أنشطة الأسبوع في مسار');
})().catch((e) => { console.error(e); process.exit(1); });
