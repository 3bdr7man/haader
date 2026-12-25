// حزمة الاستضافة البديلة (tools/build_host.py) على محاكي المضيف، ببيانات مصطنعة وخادم محلي.
// محتوى مسار الحقيقي مشفر ومفتاحه في الإنتاج وحده، فيوضع هنا محتوى مصطنع مشفر بمفتاح اختبار في نسخة من الحزمة.
// التشغيل: HOST_DIR=<نسخة مبنية بـ --backend http://127.0.0.1:54321> HOST_URL=http://127.0.0.1:8081 JWT_SECRET=... node host.test.js
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto'), { chromium } = require('playwright');
const L = require('./lib'), { sql, check, login, rpc } = L; const { PW, id, seed } = require('./terms-seed');
const DIR = process.env.HOST_DIR, URL0 = process.env.HOST_URL, H = URL0 + '/haader/', M = H + 'masar/', P = 'Old-Pass-77', OUT = process.env.SHOTS || '';
const j = (o) => "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb";
const put = (c, i, d) => sql(`set haader.sys = '1'; insert into doc (col, id, data) values ('${c}', '${i}', ${j(d)}) on conflict (col, id) do update set data = excluded.data`);
(async () => {
  const mp = path.join(DIR, 'haader/masar'), build = /MASAR_BUILD="(\w+)"/.exec(fs.readFileSync(mp + '/index.html', 'utf8'))[1], key = crypto.randomBytes(32);
  const enc = (n, b) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); fs.writeFileSync(`${mp}/c/${n}`, Buffer.concat([iv, c.update(b), c.final(), c.getAuthTag()])); };
  enc(`app-${build}.bin`, zlib.gzipSync('<!doctype html><meta charset=utf8><body><h1 id="ok">محتوى اختبار</h1><p id="who"></p><script>who.textContent = MASAR_WEB.me.k + "|" + MASAR_WEB.me.name;</script>'));
  enc(`f-hw4.pdf-${build}.bin`, Buffer.from('%PDF-synthetic'));
  seed(); sql('truncate masar_doc, masar_state, masar_lock, masar_key, masar_peer, masar_msg'); sql(`insert into masar_key (build, k) values ('${build}', '${key.toString('base64')}')`);
  sql(`insert into masar_doc (path, col, id, data) values ('config/secs', 'config', 'secs', ${j({ items: ['63854'] })})`);
  const pf = L.pwFields(P); for (const n of [1, 2, 4, 5]) put('tacc', id(n), { id: id(n), name: 'متدرب', st: 'active', temp: n === 4, ...pf }); sql("update trainee_account set st = 'active'");
  const b = await chromium.launch(), prod = [], errs = [];
  const page = async (u, ctx) => { const g = await (ctx || await b.newContext({ locale: 'ar-SA', timezoneId: 'Asia/Riyadh' })).newPage(); g.on('request', (r) => { if (/supabase\.co|github\.io/.test(r.url())) prod.push(r.url()); }); g.on('console', (m) => { if (/Content Security Policy|CORS policy/.test(m.text())) errs.push(m.text().slice(0, 200)); }); await g.goto(u); return g; };
  const sees = (g, re) => g.waitForFunction((r) => new RegExp(r).test(document.body.innerText), re, { timeout: 15000 }).then(() => true, () => false);
  const sign = async (g, u, p) => { await g.waitForSelector('#u', { state: 'visible' }); await g.fill('#u', u); await g.fill('#p', p); await g.click('#go'); };

  let g = await page(M); if (OUT) await g.screenshot({ path: OUT + '/masar-login.png' });
  await sign(g, id(1), 'wrong'); check('مسار: كلمة خاطئة تُرفض', await sees(g, 'غير صحيحة'));
  await g.fill('#p', P); await g.click('#go'); check('مسار: متدرب مدرج يدخل ويُفك المحتوى', await sees(g, 'محتوى اختبار') && /^trainee\|/.test(await g.innerText('#who')), await g.innerText('body'));
  check('مسار: ملف مشفر يُفك', await g.evaluate(() => MASAR_WEB.file('hw4.pdf').then((x) => x.text())) === '%PDF-synthetic');
  const st = await g.evaluate(async () => { await MASAR_WEB.rpc('masar_state_put', { p_data: { labs: { a: { t: { 0: true } } } }, p_base: null, p_term: '' }); return MASAR_WEB.rpc('masar_state_get', { p_term: '' }); });
  check('مسار: التقدم يُحفظ في الخادم', st.s.labs.a.t['0'] === true && sql('select count(*) from masar_state') === '1');
  const h = await page(H, g.context()); await h.waitForTimeout(2500); check('الدخول الموحد: حاضر مفتوحة بالجلسة نفسها', !(await h.isVisible('input[type=password]')) && await sees(h, 'متدرب|خالد'));
  if (OUT) await h.screenshot({ path: OUT + '/haader-trainee.png' });
  g = await page(M); await sign(g, id(5), P); check('مسار: متدرب شعبة غير مفعلة يُوقف', await sees(g, 'حسابك غير مدرج في مسار'));
  g = await page(M); await sign(g, id(4), P); check('مسار: كلمة مؤقتة توجّه إلى حاضر', await sees(g, 'غيّر كلمة المرور المؤقتة'));
  check('مسار: رابط حاضر داخل المضيف نفسه', new URL(await g.getAttribute('#hd', 'href'), g.url()).href === H);
  g = await page(M); await sign(g, 'aalkhathami', PW.admin); check('مسار: المسؤول يدخل', await sees(g, 'admin\\|'));
  const T = (await login(id(1), P)).token; check('الصلاحيات: المتدرب لا يكتب إعدادات مسار', !(await rpc('masar_set', { p_path: 'config/secs', p_data: { items: [] } }, T)).ok);
  check('الصلاحيات: بلا دخول لا مفتاح محتوى', !(await rpc('masar_boot', { p_build: build })).ok);

  // استعادة كلمة المرور من الاستضافتين معاً (OTP_ORIGIN بقيمتين)
  const F = await require('./fn-host')({ OTP_ORIGIN: 'http://127.0.0.1:8080, ' + URL0 }), ask = (o) => fetch('http://127.0.0.1:8100/functions/v1/pw-otp', { headers: { origin: o } }).then((r) => r.headers.get('access-control-allow-origin'));
  check('الاستعادة: النطاق الجديد مسموح', await ask(URL0) === URL0); check('الاستعادة: والقديم معه', await ask('http://127.0.0.1:8080') === 'http://127.0.0.1:8080');
  check('الاستعادة: وغيرهما لا', await ask('https://evil.example') === 'http://127.0.0.1:8080'); F.close();
  check('لا طلب إلى خادم الإنتاج أو الاستضافة الحالية', !prod.length, prod.slice(0, 3)); check('لا رفض CSP أو CORS', !errs.length, errs.slice(0, 3));
  await b.close(); L.done('حزمة الاستضافة');
})().catch((e) => { console.error(e); process.exit(1); });
