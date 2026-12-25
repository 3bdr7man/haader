// نافذة الأوامر، والتنقل بين المنصتين، والتثبيت، والفتح السريع دون شبكة. بيانات مصطنعة. يتطلب الخادم المحلي ونسخة الويب على URL0.
const { chromium, devices } = require('playwright'), S = require('./terms-seed'), L = require('./lib'), { check, done } = L;
const URL0 = process.env.URL0 || 'http://127.0.0.1:8080/haader/', OUT = process.env.OUT || '';
(async () => {
  S.seed(); const b = await chromium.launch(), errs = [];
  const staff = async (u, pw, o) => {
    const c = await b.newContext(Object.assign({ locale: 'ar-SA', timezoneId: 'Asia/Riyadh', viewport: { width: 1366, height: 860 } }, o)), p = await c.newPage(); p.on('pageerror', (e) => errs.push(u + ': ' + e.message));
    await p.goto(URL0); await p.waitForSelector('#liU'); await p.keyboard.press('Control+k'); if (await p.isVisible('#cmdK')) errs.push('فُتحت قبل الدخول');
    await p.fill('#liU', u); await p.fill('#liP', pw); await p.click('#liB'); await p.waitForFunction(() => typeof A !== 'undefined' && A.me && A.fresh, null, { timeout: 20000 }); await p.waitForTimeout(700); return p;
  };
  const opts = (p) => p.locator('#cmdL [role=option] b').allInnerTexts(), view = (p) => p.evaluate(() => A.view);
  const a = await staff('aalkhathami', S.PW.admin);
  await a.keyboard.press('Control+k'); check('Ctrl K يفتح نافذة الأوامر', await a.isVisible('#cmdK') && (await opts(a)).length > 5);
  await a.fill('#cmdK input', 'تصدير'); const ex = await opts(a); check('يجد المهمة «تصدير»', ex.includes('تصدير كشوف التحضير') && ex.includes('تصدير تقارير الدرجات'), ex); if (OUT) await a.screenshot({ path: OUT + '/cmd.png' });
  await a.fill('#cmdK input', 'اعداد'); check('الهمزات لا تمنع النتيجة', (await opts(a)).some((x) => /الإعدادات/.test(x)), await opts(a));
  await a.fill('#cmdK input', 'الإنذار المبكر'); await a.keyboard.press('Enter'); await a.waitForTimeout(300); check('Enter يفتح الصفحة ويغلق النافذة', await view(a) === 'alerts' && !(await a.isVisible('#cmdK')), await view(a));
  check('الشريط العلوي: اسم المجموعة بلا عداد ملتصق', !/\d/.test(await a.innerText('#topbar .tb-t small')), await a.innerText('#topbar .tb-t small'));
  await a.click('#topbar [data-v3go="find"]'); await a.fill('#cmdK input', '<img src=x>'); check('زر البحث يفتحها، والنص لا يُنفَّذ', await a.isVisible('#cmdK') && await a.locator('#cmdL img').count() === 0);
  await a.fill('#cmdK input', '63854'); await a.keyboard.press('End'); await a.keyboard.press('ArrowUp'); await a.keyboard.press('Enter'); await a.waitForTimeout(300); check('البحث في المتدربين ينقل إلى البحث الموحد', await view(a) === 'find' && await a.inputValue('#hQ') === '63854', await view(a));
  await a.keyboard.press('Control+k'); await a.keyboard.press('Escape'); check('Esc يغلق', !(await a.isVisible('#cmdK')));
  await a.evaluate(() => go('prefs')); await a.waitForTimeout(500);
  const nl = await a.evaluate(() => [...document.querySelectorAll('#main :is(input,select,textarea)')].filter((i) => i.offsetParent && !(i.labels && i.labels.length) && !i.getAttribute('aria-label') && !i.title).length); check('حقول الإعدادات لها أسماء', nl === 0, nl);
  check('زر مسار في الشريط', new URL(await a.getAttribute('#topbar .tb-app', 'href'), a.url()).pathname === '/haader/masar/'); if (OUT) await a.screenshot({ path: OUT + '/top.png' });
  const sync = await a.evaluate(() => typeof window.HAADER_CTL); check('وحدة التكامل محمّلة', sync === 'object');
  // المدرب: لا تظهر واجهات المسؤول
  const t = await staff('t.ahmed', S.PW.t1); await t.keyboard.press('Control+k'); await t.fill('#cmdK input', 'صلاحيات'); const to = await opts(t); const nav = await t.evaluate(() => [...document.querySelectorAll('#nav a')].map((x) => x.dataset.v)); check('المدرب لا يرى مهام المسؤول', !to.includes('إضافة مدرب') && !nav.includes('users'), to); await t.keyboard.press('Escape');
  // الفتح السريع: لا بيانات ولا ما بعد ? في المحفوظ
  await a.goto(URL0 + '?t=secret123'); await a.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 }); await a.reload(); await a.waitForTimeout(1500);
  const keys = await a.evaluate(async () => { const o = []; for (const n of await caches.keys()) for (const q of await (await caches.open(n)).keys()) o.push(q.url); return o; });
  check('المحفوظ صفحات ومكتبات فقط', keys.length > 0 && keys.every((u) => !u.includes('?') && u.startsWith(URL0) && !/rest\/v1|auth\/v1|version\.json/.test(u)), keys);
  const c = a.context(); await c.setOffline(true); const off = await a.goto(URL0).then((r) => r && r.status(), (e) => e.message.slice(0, 80)); check('الصفحة تُفتح دون شبكة', off === 200 && await a.locator('#shell').count() === 1, off); await a.waitForTimeout(1500); check('ورسالة الانقطاع تقول إن الدخول محفوظ', /دخولك محفوظ/.test(await a.innerText('body'))); if (OUT) await a.screenshot({ path: OUT + '/offline.png' });
  await c.setOffline(false); await a.waitForFunction(() => typeof A !== 'undefined' && A.me && A.fresh, null, { timeout: 20000 }).then(() => check('وتعود بعودة الشبكة والدخول باقٍ', true), () => check('وتعود بعودة الشبكة والدخول باقٍ', false));
  // ملف التطبيق
  for (const m of ['', 'masar/']) { const r = await a.evaluate(async (u) => { const j = await (await fetch(u + 'app.webmanifest')).json(), base = new URL(u + 'app.webmanifest', location.href); const st = []; for (const i of j.icons) { const x = await createImageBitmap(await (await fetch(new URL(i.src, base))).blob()); st.push(x.width + 'x' + x.height === i.sizes); } return [j.display, new URL(j.start_url, base).pathname, st.every(Boolean)]; }, m); check('ملف التطبيق صحيح ' + (m || 'haader/'), r[0] === 'standalone' && r[1] === '/haader/' + m && r[2], r); }
  // بطاقة التثبيت على الجوال
  const p = await staff('t.ahmed', S.PW.t1, devices['Pixel 7']); await p.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { window.__asked = 1; }; window.dispatchEvent(e); }); await p.waitForSelector('#hmInstall', { timeout: 9000 }); if (OUT) await p.screenshot({ path: OUT + '/install.png' });
  check('بطاقة التثبيت لا توسّع الصفحة', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); await p.click('#hmInstall [data-i="1"]'); check('زر التثبيت يطلبه من المتصفح', await p.evaluate(() => window.__asked === 1 && !document.getElementById('hmInstall')));
  check('لا أخطاء في الصفحة', !errs.length, errs.slice(0, 4)); await b.close(); done('الأوامر والتثبيت');
})().catch((e) => { console.error(e); process.exit(1); });
