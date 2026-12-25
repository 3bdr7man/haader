// القائمة المطوية والجداول الطويلة، والتحويل من الرابط السابق إلى الجديد. بيانات مصطنعة. يتطلب الخادم المحلي ونسخة الويب على URL0.
const { chromium, devices } = require('playwright'), fs = require('fs'), path = require('path');
const S = require('./terms-seed'), L = require('./lib'), { check, done } = L;
const URL0 = process.env.URL0 || 'http://127.0.0.1:8080/haader/', OUT = process.env.OUT || '';
(async () => {
  S.seed();
  const b = await chromium.launch(), errs = [];
  const staff = async (u, pw, o) => {
    const c = await b.newContext(Object.assign({ locale: 'ar-SA', timezoneId: 'Asia/Riyadh', viewport: { width: 1366, height: 860 } }, o)), p = await c.newPage(); p.on('pageerror', (e) => errs.push(u + ': ' + e.message));
    await p.goto(URL0); await p.waitForSelector('#liU'); await p.fill('#liU', u); await p.fill('#liP', pw); await p.click('#liB');
    await p.waitForFunction(() => typeof A !== 'undefined' && A.me && A.fresh, null, { timeout: 20000 }); await p.waitForTimeout(700); return p;
  };
  const vis = (p) => p.evaluate(() => [...document.querySelectorAll('#nav a')].filter((a) => a.offsetParent).length);
  const a = await staff('aalkhathami', S.PW.admin);
  const n0 = await vis(a), all = await a.locator('#nav a').count();
  check('القائمة مختصرة والروابط كلها باقية', n0 <= 14 && all > 55, [n0, all]);
  if (OUT) await a.screenshot({ path: OUT + '/nav.png' });
  await a.click('#nav button[data-navg="التقارير والإحصائيات"]'); check('العنوان يفتح مجموعته', await a.isVisible('#nav a[data-v="reports"]'));
  await a.click('#nav a[data-v="reports"]'); await a.waitForTimeout(300); check('الرابط يعمل', await a.evaluate(() => A.view) === 'reports');
  await a.evaluate(() => go('users')); await a.waitForTimeout(300); check('مجموعة الصفحة المعروضة تُفتح وحدها', await a.isVisible('#nav a[data-v="users"]') && await a.evaluate(() => document.querySelector('#nav a[data-v="users"]').classList.contains('on')));
  await a.reload(); await a.waitForFunction(() => typeof A !== 'undefined' && A.me && A.fresh, null, { timeout: 20000 }); await a.waitForTimeout(500); await a.evaluate(() => go('home')); await a.waitForTimeout(200);
  check('يُحفظ ما فتحته', await a.isVisible('#nav a[data-v="reports"]') && !(await a.isVisible('#nav a[data-v="users"]')));
  check('شارة المجموعة المطوية مجموع شارات روابطها', await a.evaluate(() => [...document.querySelectorAll('#nav button.grp[aria-expanded="false"]')].every((g) => { const s = [...document.querySelectorAll('#nav a[data-g]')].filter((x) => x.dataset.g === g.dataset.navg).reduce((t, x) => t + (x.querySelector('i').hidden ? 0 : +x.querySelector('i').textContent), 0), i = g.querySelector('i'); return s ? !i.hidden && +i.textContent === s : i.hidden; })));
  await a.click('#v3mini'); await a.waitForTimeout(350); check('القائمة المصغرة تعرض كل الأيقونات', await vis(a) === all); await a.click('#v3mini');
  // الجداول
  await a.evaluate(() => { const r = []; for (let i = 0; i < 120; i++) r.push([new Date().toISOString(), '63854', String(i), 'اسم ' + i, '01/01/1448', '', 'ح', 'يدوي', 'مدرب']); A.raw.meta.audit = { rows: r }; go('log'); }); await a.waitForTimeout(300);
  const rows = () => a.evaluate(() => { const t = [...document.querySelectorAll('#main table')].sort((x, y) => y.rows.length - x.rows.length)[0]; return [[...t.tBodies[0].rows].filter((r) => r.offsetParent).length, t.tBodies[0].rows.length]; });
  const r1 = await rows(); check('الجدول الطويل: أول 25 صفاً', r1[0] === 25 && r1[1] > 100, r1); if (OUT) await a.screenshot({ path: OUT + '/table.png', fullPage: true });
  await a.emulateMedia({ media: 'print' }); const pr = await rows(); check('الطباعة كاملة', pr[0] === pr[1], pr); await a.emulateMedia({ media: 'screen' });
  await a.click('.cutbar button'); const r2 = await rows(); check('عرض الكل', r2[0] === r2[1], r2); await a.evaluate(() => render(true)); const r3 = await rows(); check('ويبقى معروضاً بعد إعادة الرسم', r3[0] === r3[1], r3);
  const t = await staff('t.ahmed', S.PW.t1, devices['iPhone 13']); await t.click('#v3tabs [data-v3menu]'); await t.waitForTimeout(200);
  check('الجوال: القائمة المختصرة تفتح مجموعاتها', await vis(t) <= 14 && await t.locator('#nav button.grp').count() >= 6, await vis(t)); await t.click('#nav button[data-navg="الاختبارات والدرجات"]'); check('الجوال: يفتح المجموعة دون إغلاق القائمة', await t.isVisible('#nav a[data-v="gresults"]')); if (OUT) await t.screenshot({ path: OUT + '/nav-phone.png' });

  // التحويل: ملفات docs/ نفسها على العنوانين الحقيقيين، بلا اتصال بهما ولا بخادم الإنتاج
  const D = path.join(__dirname, '../../docs'), OLD = 'https://3bdr7man.github.io', NEW = 'https://haader-masar.pages.dev';
  const old = async (url, up) => {
    const c = await b.newContext(), p = await c.newPage(), hits = [];
    await c.route('**/*', (r) => {
      const u = new URL(r.request().url());
      if (u.origin === NEW && up !== true) return up === 'html' ? r.fulfill({ status: 200, contentType: 'text/html', headers: { 'access-control-allow-origin': '*' }, body: '<h1>blocked</h1>' }) : r.abort();
      if (u.origin !== OLD && u.origin !== NEW) return r.abort();
      let f = u.pathname.replace(/^\/haader\//, ''); if (!f || f.endsWith('/')) f += 'index.html'; hits.push(u.origin + '/' + f);
      return fs.existsSync(path.join(D, f)) ? r.fulfill({ path: path.join(D, f), headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: 404, body: '' });
    });
    await p.goto(OLD + url, { waitUntil: 'commit' }); await p.waitForTimeout(2500); const o = { url: p.url(), login: await p.evaluate(() => { const e = document.querySelector('#liU') || document.querySelector('#u'); return !!e && !!e.offsetParent; }) }; await c.close(); return o;
  };
  let r = await old('/haader/#qr=ABC123', true); check('حاضر: ينتقل إلى الرابط الجديد', r.url.startsWith(NEW + '/haader/') && r.login, r);
  const src = fs.readFileSync(path.join(D, 'index.html'), 'utf8'); check('التحويل يسبق نزع رمز QR من الرابط', src.indexOf('/*move*/') < src.indexOf('qrIn') && src.indexOf('/*move*/') > 0);
  r = await old('/haader/?a=1#x-y=2', true); check('تبقى معلومات الرابط', r.url === NEW + '/haader/?a=1#x-y=2', r);
  r = await old('/haader/masar/', true); check('مسار: ينتقل رغم سياسة المحتوى', r.url === NEW + '/haader/masar/' && r.login, r);
  for (const [u, n] of [['/haader/', 'حاضر'], ['/haader/masar/', 'مسار']]) for (const up of [false, 'html']) { r = await old(u, up); check(`${n}: يبقى القديم يعمل إذا ${up ? 'حُجب' : 'تعذر'} الجديد`, r.url.startsWith(OLD + u) && r.login, r); }
  r = await old('/haader/?stay=1', true); check('stay=1 يبقى في القديم', r.url.startsWith(OLD) && r.login, r);
  check('لا أخطاء في الصفحات', !errs.length, errs); await b.close(); done('الاختصار والتحويل');
})().catch((e) => { console.error(e); process.exit(1); });
