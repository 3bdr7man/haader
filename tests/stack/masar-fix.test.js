// إصلاحات مسار 3.0.1. بيانات مصطنعة. قبلها: python3 tools/patch_masar.py <الصفحة> <مجلد عمل> --local
// التشغيل: MASAR_KEYS=<مجلد العمل>/keys.sql node masar-fix.test.js
const fs = require('fs'), { chromium } = require('playwright');
const L = require('./lib'), { sql, check } = L; const { PW, N, id, seed } = require('./terms-seed');
const j = (o) => "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb", P = 'Old-Pass-77', U = 'http://127.0.0.1:8080/haader/masar/?sb=' + encodeURIComponent(L.BASE);
const X = (i, title, from, to, o) => ({ id: i, title, kind: 'main', src: 'hw4', preset: 'short', fmt: 'v2', vis: 'show', from, to, dur: 30, att: 1, nq: 3, secs: ['63854'], fs: false, show: 'now', ...o });
(async () => {
  seed(); sql('truncate masar_doc, masar_state, masar_lock, masar_key, masar_peer, masar_msg'); sql(fs.readFileSync(process.env.MASAR_KEYS, 'utf8'));
  const mdoc = (p, d) => sql(`insert into masar_doc (path, col, id, data) values ('${p}', '${p.split('/')[0]}', '${p.split('/')[1]}', ${j(d)}) on conflict (path) do update set data = excluded.data`);
  mdoc('config/secs', { items: ['63854', '74306'] }); mdoc('config/xams', { items: [X('oldx', 'اختبار منتهٍ', '2026-11-01T08:00', '2026-12-01T10:00'), X('nowx', 'اختبار مفتوح', '2026-12-01T00:00', '2027-12-31T23:59')], at: '' });
  const pf = L.pwFields(P); for (let n = 1; n <= 2; n++) sql(`set haader.sys = '1'; insert into doc (col, id, data) values ('tacc', '${id(n)}', ${j({ id: id(n), name: N[n - 1], st: 'active', temp: false, ...pf })}) on conflict (col, id) do update set data = excluded.data`); sql(`update trainee_account set st = 'active'`);
  const uid = sql(`select user_id from trainee_account where trainee_id = '${id(1)}'`).trim(); mdoc('results/' + uid, { sid: id(1), name: N[0], sec: '63854', labs: {}, xp: 5, at: '2026-12-20 10:00' });
  const b = await chromium.launch(), errs = [];
  const enter = async (u, p, vp) => { const c = await b.newContext({ timezoneId: 'Asia/Riyadh', locale: 'ar-SA', viewport: vp || { width: 1464, height: 807 } }), g = await c.newPage(); g.sig = 0; g.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 300))); g.on('request', (r) => { if (/masar_sig/.test(r.url())) g.sig++; }); await g.goto(U); await g.waitForSelector('#u', { state: 'visible' }); await g.fill('#u', u); await g.fill('#p', p); await g.click('#go'); await g.waitForFunction(() => /صباح الخير|مساء الخير/.test(document.body.innerText), null, { timeout: 20000 }); return g; };
  const go = async (g, h) => { await g.evaluate((x) => { location.hash = x; }, h); await g.waitForTimeout(700); }, txt = (g) => g.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
  const [a, s, m] = await Promise.all([enter('aalkhathami', PW.admin), enter(id(2), P), enter('aalkhathami', PW.admin, { width: 390, height: 844 })]);

  await a.waitForFunction(() => /لم يبدؤوا/.test(document.body.innerText), null, { timeout: 10000 }).catch(() => {});
  const kp = await a.evaluate(() => [...document.querySelectorAll('.kp')].map((x) => x.innerText.replace(/\s+/g, ' '))), n = +kp[0].match(/\d+/)[0];
  check('الرئيسية: «يحتاجون دعمًا» يعد من بدأ وحده، ومن لم يبدأ منفصل', /يحتاجون دعمًا 1 /.test(kp[3]) && kp[3].includes(`${n - 1} لم يبدؤوا`), kp);
  check('الرئيسية: التاريخ بالميلادي والهجري', /ديسمبر|يناير|[ء-ي]+ · \d+ [ء-ي ]+14\d\dهـ/.test(await txt(a)) && /14\d\dهـ/.test(await a.innerText('.hmh')));
  check('الحالة: للمسؤول «متصل بالخادم»، وللمتدرب «متزامن مع المدرب»', (await a.textContent('#sync')) === 'متصل بالخادم' && (await s.textContent('#sync')) === 'متزامن مع المدرب');
  await go(a, 'board'); const bk = await a.innerText('#bKpi'); check('لوحة المؤشرات: الفصل نفسه', new RegExp(`${n - 1}\\s*لم يبدؤوا بعد`).test(bk) && /1\s*يحتاجون دعمًا/.test(bk), bk);

  await go(a, 'exams-ops'); const pick = async (t) => { const sel = a.locator('.modal.pg select', { has: a.locator('option', { hasText: t }) }).first(); await sel.selectOption(await sel.locator('option', { hasText: t }).first().getAttribute('value')); await a.waitForTimeout(700); return a.evaluate(() => [...document.querySelectorAll('[data-xg]')].map((x) => x.dataset.xg)); };
  const o1 = await pick('اختبار منتهٍ'), o2 = await pick('اختبار مفتوح'); check('المراقبة: المنتهي بلا إيقاف ولا تمديد، وتبقى إعادة الفتح', !o1.some((x) => /pause|resume|ext/.test(x)) && o1.includes('reopen') && !o1.includes('close'), o1); check('المراقبة: والمفتوح بأزراره كاملة', ['pauseAll', 'extAll', 'extSec', 'close'].every((x) => o2.includes(x)), o2);

  const rail = () => a.evaluate(() => document.body.classList.contains('rail')); await go(a, 'home'); if (await rail()) await a.click('#shTog'); await a.click('#shTog'); const R = []; for (const h of ['home', 'exams', 'config', 'lab']) { await go(a, h); R.push(await rail()); } check('القائمة: اختيار الطي يثبت في كل الصفحات', R.every(Boolean), R);
  await a.click('#shTog'); const R2 = []; for (const h of ['exams', 'home', 'lab']) { await go(a, h); R2.push(await rail()); } check('القائمة: واختيار التوسيع كذلك', !R2.some(Boolean), R2);
  const ov = await a.evaluate(() => { const x = document.querySelector('#mini'), f = document.querySelector('.appft'), v = document.querySelector('#shNav'); if (!x) return 'لا نافذة'; const q = x.getBoundingClientRect(), hit = (e) => { const r = e.getBoundingClientRect(); return r.width && r.height && q.left < r.right - 1 && q.right > r.left + 1 && q.top < r.bottom - 1 && q.bottom > r.top + 1; }; return [hit(f), hit(v)]; }); check('المعمل: نافذة الخطوة لا تغطي القائمة ولا التذييل', Array.isArray(ov) && !ov.some(Boolean), ov);

  const audit = (g) => g.evaluate(() => { const vis = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && !e.closest('details:not([open]) > :not(summary)'); };
    const small = new Set(), w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let t; while ((t = w.nextNode())) { const e = t.parentElement; if (!t.data.trim() || !e || e.closest('svg,script,style,template') || !vis(e)) continue; const f = parseFloat(getComputedStyle(e).fontSize); if (f > 0 && f < 11.99) small.add(f + e.tagName + '.' + e.className); }
    const bare = [...document.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea')].filter(vis).filter((e) => !(e.innerText || '').trim() && !e.getAttribute('aria-label') && !e.title && !e.placeholder && !(e.labels && e.labels.length)).concat([...document.querySelectorAll('select')].filter(vis).filter((e) => !e.getAttribute('aria-label') && !e.title && !(e.labels && e.labels.length))).map((e) => e.outerHTML.slice(0, 90)); return { small: [...small], bare, wide: document.documentElement.scrollWidth - innerWidth }; });
  const S1 = ['home', 'exams', 'exams-list', 'questions', 'remedial', 'gb-sum', 'grades', 'board', 'monitor', 'config-exam', 'config-hw', 'config-dead', 'config-roster', 'config-log', 'releases'], bad = { a: {}, m: {} };
  await Promise.all([[a, 'a'], [m, 'm']].map(async ([g, k]) => { for (const h of S1) { await go(g, h); const r = await audit(g); if (r.small.length || r.bare.length || r.wide > 1) bad[k][h] = r; } }));
  check('الحاسب: لا خط دون 12 بكسل ولا زر أو حقل بلا اسم', !Object.keys(bad.a).length, bad.a); check('الجوال: كذلك، وبلا تمرير أفقي', !Object.keys(bad.m).length, bad.m);

  await Promise.all([go(a, 'home'), go(s, 'exams')]); await a.waitForTimeout(1500); a.sig = s.sig = 0; await a.waitForTimeout(16000); check('الخادم: الصفحات العادية تسأل كل 15 ثانية تقريبًا، والاختبارات كل 5', a.sig <= 2 && s.sig >= 2 && s.sig <= 5, [a.sig, s.sig]);
  check('لا أخطاء برمجية', !errs.length, [...new Set(errs)].slice(0, 5)); await b.close(); L.done('إصلاحات مسار');
})();
