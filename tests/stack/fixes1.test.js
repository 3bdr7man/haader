// إصلاحات المراجعة (الدفعة الأولى): رقم الإنذار، حالة الدرجات في البوابة، نموذج الاستئذان، الرابط الخاطئ، وثبات نتائج المحرك.
// بيانات مصطنعة. يتطلب الخادم المحلي ونسخة الويب على URL0.
const { chromium } = require('playwright');
const S = require('./terms-seed'), L = require('./lib'), { check, done } = L;
const URL0 = process.env.URL0 || 'http://127.0.0.1:8080/haader/';
(async () => {
  S.seed();
  const pf = L.pwFields('Old-Pass-77'), rec = JSON.stringify({ id: S.id(1), name: S.N[0], st: 'active', temp: false, ...pf }).replace(/'/g, "''");
  L.sql(`set haader.sys='1'; insert into doc(col,id,data) values('tacc','${S.id(1)}','${rec}'::jsonb) on conflict(col,id) do update set data=excluded.data; update trainee_account set st='active'`);
  const b = await chromium.launch(), errs = [], ext = [];
  const open = async (u, pw, o) => {
    const c = await b.newContext(Object.assign({ locale: 'ar-SA', timezoneId: 'Asia/Riyadh', viewport: { width: 1366, height: 860 } }, o)), p = await c.newPage();
    p.on('pageerror', (e) => errs.push(u + ': ' + e.message)); p.on('request', (r) => { if (/jsdelivr/.test(r.url())) ext.push(r.url()); });
    await p.goto(URL0); await p.waitForSelector('#liU'); await p.fill('#liU', u); await p.fill('#liP', pw); await p.click('#liB'); return p;
  };
  const staff = async (u, pw, o) => { const p = await open(u, pw, o); await p.waitForFunction(() => typeof A !== 'undefined' && A.me && A.fresh, null, { timeout: 20000 }); await p.waitForTimeout(500); return p; };
  const toastOf = (p) => p.evaluate(() => { const t = document.querySelector('#toast'); return t.hidden ? '' : t.textContent; });

  const t = await staff('t.ahmed', S.PW.t1);
  // 1) الإنذار: من بلغ حد الإنذار ولم يبلغ الحرمان
  const w = await t.evaluate(() => {
    const keep = A.raw.meta.settings; const out = [];
    [[1, 5], [1, 1], [9, 9]].forEach(([wn, dp]) => { A.raw.meta.settings = Object.assign({}, keep, { warnT: wn, depT: dp, warnP: wn, depP: dp }); rebuild(); const d = H.dashboard(A.m, today(), nowMin()), r = alertRows(A.m).reached; out.push([d.warn, d.dep, r.filter((x) => x.cat === 1).length, r.filter((x) => x.cat === 2).length]); });
    A.raw.meta.settings = keep; rebuild(); return out;
  });
  check('الإنذار والحرمان عددان منفصلان لا يتداخلان', w.every((x) => x[0] === x[2] && x[1] === x[3]) && w[0][0] > 0 && w[0][1] === 0 && w[1][0] === 0 && w[1][1] > 0, w);
  // 2) ذاكرة الانسحاب تُبنى من جديد مع كل تعديل
  const wd = await t.evaluate(() => {
    const s = A.m.sections.find((x) => mayEdit(x.crn)), r = s.rows[0], k = H.dk(s.dates[0]), M = A.raw.marks[s.crn].m; M[r.id] = M[r.id] || {}; const old = M[r.id][k];
    const a = H.isActive(A.m, s, r); M[r.id][k] = 'سحب'; rebuild(); const c = H.isActive(A.m, A.m.secBy[s.crn], r);
    if (old === undefined) delete M[r.id][k]; else M[r.id][k] = old; rebuild(); return [a, c, H.isActive(A.m, A.m.secBy[s.crn], r)];
  });
  check('السحب ثم التراجع عنه ينعكسان فوراً', wd[0] === true && wd[1] === false && wd[2] === true, wd);
  // 3) الاستئذان
  await t.evaluate(() => go('excuses')); await t.waitForSelector('#exDate');
  const opt = await t.evaluate(() => ({ tag: document.querySelector('#exDate').tagName, vals: [...document.querySelectorAll('#exDate option')].map((x) => x.value).filter(Boolean), want: A.m.secBy[document.querySelector('#exSec').value].dates.length }));
  check('التاريخ يُختار من محاضرات الشعبة', opt.tag === 'SELECT' && opt.vals.length === opt.want && opt.want > 0, opt);
  await t.fill('#exId', S.id(1)); await t.click('[data-act="ex-add"]');
  check('لا يُحفظ استئذان بلا محاضرة، وتظهر رسالة', /اختر المحاضرة/.test(await toastOf(t)) && await t.evaluate(() => A.m.excuses.length === 0), await toastOf(t));
  await t.selectOption('#exDate', opt.vals[0]); await t.click('[data-act="ex-add"]'); await t.waitForTimeout(900);
  check('يُحفظ الاستئذان الصحيح', L.sql(`select data->'rows'->0->>'date' from doc where col='meta' and id='excuses'`) === opt.vals[0]);
  const sw = await t.evaluate(() => { const s = document.querySelector('#exSec'), l = [...s.options].map((x) => x.value); if (l.length < 2) return null; s.value = l[1]; s.dispatchEvent(new Event('change', { bubbles: true })); return [document.querySelectorAll('#exDate option[value]:not([value=""])').length, A.m.secBy[l[1]].dates.length]; });
  check('تتبدل المحاضرات بتبديل الشعبة', sw && sw[0] === sw[1], sw);
  // 4) الرابط الخاطئ والعنوان
  await t.evaluate(() => { location.hash = 'dash'; }); await t.waitForTimeout(300);
  check('عنوان التبويب والصفحة بالعربية', await t.title() === 'مؤشرات التحضير — منصة حاضر' && await t.innerText('#main h1') === 'مؤشرات التحضير', await t.title());
  await t.evaluate(() => { location.hash = 'nosuchpage'; }); await t.waitForTimeout(300);
  check('الرابط الخاطئ: رسالة، ويعود العنوان إلى الصفحة المعروضة', /غير موجودة/.test(await toastOf(t)) && new URL(t.url()).hash === '#dash', t.url());
  // 5) انقطاع الإنترنت
  await t.context().setOffline(true); await t.waitForTimeout(300); const off = await t.locator('#webnet').count(); await t.context().setOffline(false); await t.waitForTimeout(300);
  check('شريط انقطاع الإنترنت يظهر ويزول', off === 1 && await t.locator('#webnet').count() === 0);
  // 6) المسؤول بلا شعبة، وحساب الاطلاع
  const a = await staff('aalkhathami', S.PW.admin); await a.evaluate(() => go('excuses')); await a.waitForTimeout(300);
  check('من لا شعبة له يرى السبب بدل زر لا يعمل', await a.locator('[data-act="ex-add"]').count() === 0 && /لا توجد شعبة مسندة إليك/.test(await a.innerText('#main')));
  await a.evaluate(() => go('dreq')); await a.waitForTimeout(500);
  check('حقول تصفية الطلبات كلها مسماة', await a.evaluate(() => [...document.querySelectorAll('.dq-bar select, .dq-bar input')].every((x) => x.getAttribute('aria-label')) && document.querySelectorAll('.dq-bar select').length === 4));
  const v = await staff('user_999', S.PW.view);
  check('حساب الاطلاع: لا روابط لواجهات لا تُفتح له', await v.evaluate(() => !document.querySelector('#nav a[data-v="svc"], #nav a[data-v="rein"]') && document.querySelectorAll('#nav a').length > 20));
  // 7) بطاقة «درجات مرتفعة» على الجوال: كل سطر وحده
  const m = await staff('t.ahmed', S.PW.t1, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); await m.evaluate(() => go('gresults')); await m.waitForTimeout(500);
  const card = await m.evaluate(() => { const g = [...document.querySelectorAll('.gk')].find((x) => /درجات مرتفعة/.test(x.textContent)); if (!g) return null; const r = [...g.children].map((x) => x.getBoundingClientRect()); return [getComputedStyle(g).display, r.every((x, i) => !i || x.top >= r[i - 1].bottom - 1)]; });
  check('بطاقة «درجات مرتفعة» غير متداخلة', card && card[0] === 'flex' && card[1], card);
  // 8) بوابة المتدرب: رُصدت بنود دون اكتمال أي جزء
  const p = await open(S.id(1), 'Old-Pass-77', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); await p.waitForSelector('.tp-grades', { timeout: 20000 });
  const g = (await p.innerText('.tp-grades')).replace(/\s+/g, ' ');
  check('البوابة: «رُصد جزء من الدرجات» لا «لم تُرصد بعد»', /رُصد جزء من الدرجات/.test(g) && !/لم تُرصد بعد|لم يرصد المدرب درجاتك/.test(g), g.slice(0, 300));
  check('لا طلب إلى jsDelivr', ext.length === 0, ext);
  check('لا أخطاء في الصفحات', errs.length === 0, errs);
  await b.close(); done('إصلاحات المراجعة 1');
})();
