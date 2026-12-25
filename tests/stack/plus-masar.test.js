// زر حاضر في مسار، وملف التطبيق والفتح السريع بعد الدخول، وبطاقة التثبيت. بيانات مصطنعة. يتطلب MASAR_KEYS مثل masar-ui.
const fs = require('fs'), { chromium, devices } = require('playwright'), L = require('./lib'), S = require('./terms-seed'), { check, sql } = L;
const M = (process.env.URL0 || 'http://127.0.0.1:8080/haader/') + 'masar/', OUT = process.env.OUT || '';
(async () => {
  S.seed(); sql('truncate masar_doc, masar_state, masar_lock, masar_key, masar_peer, masar_msg'); sql(fs.readFileSync(process.env.MASAR_KEYS, 'utf8')); sql(`insert into masar_doc (path, col, id, data) values ('config/secs','config','secs','{"items":["63854"]}')`);
  const b = await chromium.launch(), errs = [];
  const open = async (o) => { const c = await b.newContext({ locale: 'ar-SA', viewport: { width: 1366, height: 860 }, ...o }), p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (/Content Security|Refused/.test(m.text())) errs.push(m.text().slice(0, 200)); });
    await p.goto(M); await p.waitForSelector('#u', { state: 'visible' }); await p.fill('#u', 't.ahmed'); await p.fill('#p', S.PW.t1); await p.click('#go'); await p.waitForSelector('#tbBell', { state: 'attached', timeout: 20000 }); await p.waitForTimeout(900); return p; };
  const p = await open(); check('زر حاضر في الشريط', await p.isVisible('#tbHaader') && /\/haader\/(\?.*)?$/.test(await p.getAttribute('#tbHaader', 'href')), await p.getAttribute('#tbHaader', 'href')); check('ملف التطبيق مرتبط بعد الدخول', await p.locator('link[rel=manifest]').count() === 1);
  if (OUT) await p.screenshot({ path: OUT + '/masar.png' });
  await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {}); await p.reload(); await p.waitForSelector('#tbBell', { state: 'attached', timeout: 20000 });
  const keys = await p.evaluate(async () => { const o = []; for (const n of await caches.keys()) for (const q of await (await caches.open(n)).keys()) o.push(new URL(q.url).pathname + new URL(q.url).search); return o; });
  check('المحفوظ: المحتوى المشفر والصفحات فقط', keys.some((k) => /masar\/c\/.*\.bin$/.test(k)) && !keys.some((k) => /\?|rest\/v1|auth\/v1/.test(k)), keys);
  check('والملف المحفوظ مشفر فعلاً', await p.evaluate(async () => { for (const n of await caches.keys()) for (const q of await (await caches.open(n)).keys()) if (/\.bin$/.test(q.url)) { const t = await (await (await caches.open(n)).match(q)).text(); if (/<html|<script|function/.test(t.slice(0, 20000))) return false; } return true; }));
  const m = await open(devices['Pixel 7']); await m.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => {}; window.dispatchEvent(e); }); check('بطاقة التثبيت على الجوال بعد الدخول', await m.waitForSelector('#hmInstall', { timeout: 9000 }).then(() => true, () => false)); if (OUT) await m.screenshot({ path: OUT + '/masar-install.png' });
  await m.evaluate(() => document.querySelector('#hmInstall [data-i="0"]').click()); check('«لاحقاً» تخفيها', await m.locator('#hmInstall').count() === 0);
  check('لا أخطاء ولا منع من سياسة المحتوى', !errs.length, errs.slice(0, 4)); await b.close(); L.done('إضافات مسار');
})().catch((e) => { console.error(e); process.exit(1); });
