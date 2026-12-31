/* الجدول التدريبي وجدول الاختبارات النهائية: المنصة وبوابة المتدرب (معاينة)، ثم نسخة الويب بخادم وهمي. الأسماء مصطنعة، وجدول الاختبارات هو الملف الفعلي. */
const L = require('./lib');
if (!process.env.HAADER_FILE) process.env.HAADER_FILE = L.ROOT + '/dist/artifact/index.html';
const EX = JSON.parse(L.fs.readFileSync(L.ROOT + '/data/exams-1448-1.json', 'utf8')), EMPTY = JSON.parse(JSON.stringify(EX)); EMPTY.depts[0].rows = [];
const OUT = process.env.OUT; let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 400) : '')); } };
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const T0 = new Date('2026-12-29T07:00:00Z');   // الثلاثاء 10:00 بتوقيت الرياض
(async () => {
  const b = await L.launch(), docs = L.seed(); docs['meta/exams'] = EX;
  const bt = docs['sections/63905'].rows[0].id, cs = docs['sections/63905'].rows[1].id, un = docs['sections/63905'].rows[2].id;
  docs['meta/tspec'] = { rows: { [bt]: 'تقنية المحاسبة' } }; for (let k = 0; k < 10; k++) docs['bosla/t' + k] = { rows: {} }; docs['bosla/t' + cs.slice(-1)].rows[cs] = { n: 'متدرب', sp: 'تقنية الدعم الفني للحاسب', adv: '' };
  const p = await L.open(b, 'admin', docs); await p.clock.setFixedTime(T0);
  ok(await p.evaluate(() => ['tsched', 'exams'].every((k) => document.querySelector(`#nav a[data-v="${k}"]`))), 'الخياران في القائمة');
  await L.view(p, 'tsched'); await p.fill('#ttQ', bt); await p.click('[data-act="tt-pick"]');
  let t = await L.text(p, '#ttR'); ok(/الثلاثاء/.test(t) && /11:00 ص إلى 12:40 م/.test(t) && /63905/.test(t), 'جدول متدرب: اليوم والوقت والشعبة', t);
  await p.evaluate((x) => { A.raw.meta.exams = x; }, EMPTY); await L.view(p, 'exams');
  t = await L.text(p); ok(['الحاسب', 'تقنية الأعمال', 'الإلكترونية', 'الميكانيكية'].every((x) => t.includes(x)), 'الأقسام الأربعة');
  ok(/الاتصالات الإدارية/.test(t) && !/نظام الفرامل/.test(t), 'يبدأ بأول قسم له جدول');
  await p.click('[data-act="tt-dept"][data-k="cs"]'); ok(/لم يُضف جدول اختبارات هذا القسم بعد/.test(await L.text(p)), 'قسم بلا جدول: رسالة واضحة');
  await p.evaluate((x) => { A.raw.meta.exams = x; }, EX); await p.click('[data-act="tt-dept"][data-k="cs"]'); t = await L.text(p); ok(/أساسيات برمجة الحاسب/.test(t) && /جميع المعامل/.test(t), 'جدول قسم الحاسب');
  await p.click('[data-act="tt-dept"][data-k="me"]'); await p.fill('#ttEme', '64180'); t = await L.text(p, '#ttEmeL');
  ok(/لغة إنجليزية \(3\)/.test(t) && !/64173/.test(t) && /9:30 ص إلى 10:30 ص/.test(t) && /جارٍ الآن/.test(t), 'البحث برقم الشعبة، وحالة الآن', t);
  await p.fill('#ttEme', 'نظام الوقود'); t = await L.text(p, '#ttEmeL'); ok(/بنزين/.test(t) && /ديزل/.test(t) && !/الفرامل/.test(t), 'البحث باسم المقرر', t);
  await p.fill('#ttEme', '99999'); ok(/لا توجد شعبة بهذا الرقم/.test(await L.text(p, '#ttEmeL')), 'رقم غير موجود');
  if (OUT) { await p.click('[data-act="tt-dept"][data-k="bt"]'); await p.screenshot({ path: OUT + '/staff.png' }); }
  const v = await L.open(b, 'viewer', docs); await v.clock.setFixedTime(T0); await L.view(v, 'exams'); await v.click('[data-act="tt-dept"][data-k="el"]'); ok(/نظم اتصالات/.test(await L.text(v)), 'حساب الاطلاع يتصفح الأقسام');
  /* بوابة المتدرب */
  const portal = async (id) => { await p.evaluate((x) => HAADER_PORTAL.preview(x), id); await p.waitForSelector('#ttHome'); };
  await portal(bt); await p.click('[data-tt="exams"]'); t = await L.text(p, '#tportal');
  ok(/قسم تقنية الأعمال/.test(t) && /مبادئ إدارة الأعمال/.test(t) && !/نظام الفرامل/.test(t) && !/التقنية الميكانيكية/.test(t), 'متدرب تقنية الأعمال: جدول قسمه وحده', t.slice(0, 300));
  ok(/انتهى اختبار هذا المقرر/.test(t) && !/لا يوجد موعد له/.test(t), 'مقرر انتهى اختباره ولا موعد له في الجدول', t.slice(0, 300));
  ok(await p.evaluate((EX) => { const s = [{ crn: '1', course: 'مقرر آخر', dept: '', kind: 'نظري' }]; return !HAADER_TT.mine(EX.depts, s, {}, EX.done)[0].done; }, EX), 'مقرر آخر غير مذكور لا يُعدّ منتهياً');
  await p.click('.sv-hd [data-tt=""]'); ok(await p.locator('#ttHome').count() === 1, 'رجوع');
  await p.evaluate(() => HAADER_PORTAL.endPreview()); await portal(cs); await p.click('[data-tt="exams"]'); t = await L.text(p, '#tportal');
  ok(/قسم الحاسب/.test(t) && !/مبادئ إدارة الأعمال/.test(t) && /نظم التشغيل \(1\)/.test(t), 'متدرب الحاسب: لا يرى جدول قسم آخر', t.slice(0, 300));
  await p.evaluate(() => HAADER_PORTAL.endPreview()); await portal(un); await p.click('[data-tt="exams"]'); t = await L.text(p, '#tportal');
  ok(/تخصصك غير مسجل/.test(t) && !/الكتابة الفنية/.test(t.replace(/مثال.*/, '')), 'بلا تخصص: لا تخمين، ويختار قسمه', t.slice(0, 300));
  await p.click('[data-ttd="me"]'); ok(/نظام الفرامل/.test(await L.text(p, '#tportal')), 'اختار قسمه فظهر جدوله');
  const rt = await p.evaluate(({ EX }) => HAADER_TT.mine(EX.depts, [{ crn: '63854', course: 'التوجيه والتحويل 1', dept: 'قسم الحاسب وتقنية المعلومات', kind: 'نظري' }], {})[0].hit, { EX });
  ok(rt && rt.r.d === '2026-12-28' && rt.r.f === '13:00', 'مقرر «التوجيه والتحويل 1» يُطابَق باسمه', rt);
  ok(!p.errs.length && !v.errs.length, 'بلا أخطاء', p.errs.concat(v.errs));
  /* نسخة الويب: صفحة docs وبيانات trainee_me وهمية */
  for (const [w, h, name] of [[390, 844, 'm'], [1280, 900, 'd']]) {
    const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, locale: 'ar-SA', timezoneId: 'Asia/Riyadh' }), q = await c.newPage(), errs = []; q.on('pageerror', (e) => errs.push(e.message));
    await q.clock.setFixedTime(T0); await q.route('**/*', (r) => (r.request().url().startsWith('file:') ? r.continue() : r.abort()));
    await q.goto('file://' + L.ROOT + '/docs/index.html'); await q.waitForFunction(() => window.HAADER_TT && window.HAADER_PORTAL && window.HAADER_WEB);
    const S = JSON.parse(JSON.stringify(docs['sections/63905'])); S.rows = [{ id: '446000001', name: 'متدرب تجريبي' }]; S.trainerName = 'م. مدرب تجريبي'; S.meets.push({ day: 'الأحد', start: '13:00', dur: 100 });
    await q.evaluate(({ S, EX, meta }) => { const me = { id: '446000001', name: 'متدرب تجريبي', sections: { 63905: S }, marks: {}, meta, warn: [], grades: {}, acc: null, exams: EX, spec: 'تقنية المحاسبة' }; HAADER_WEB.phase = 'trainee'; HAADER_WEB.rpc = async (f) => { if (f === 'trainee_me') return me; if (f === 'trainee_touch') return null; throw new Error('غير متاح'); }; return HAADER_PORTAL.start({ id: me.id, name: me.name }); }, { S, EX, meta: { calendar: docs['meta/calendar'], settings: docs['meta/settings'] } });
    ok(await q.evaluate(() => { HAADER_NAV.regroup(); const g = NAV.find((x) => x[0] === 'الجدول التدريبي'); return !!g && g[1].map((x) => x[0]).join() === 'tsched,exams' && !NAV.some((x) => x[0] === 'أخرى'); }), `ويب ${w}: المجموعة في مكانها من القائمة`);
    await q.waitForSelector('#ttHome'); ok(await q.locator('#ttHome .sv-card').count() === 2 && await wide(q) <= 0, `ويب ${w}: البطاقتان بلا تمرير أفقي`, await wide(q)); if (OUT) await q.screenshot({ path: `${OUT}/${name}-home.png` });
    await q.click('[data-tt="tsched"]'); ok(/1:00 م إلى 2:40 م/.test(await L.text(q, '#tportal')) && await wide(q) <= 0, `ويب ${w}: الجدول التدريبي`); if (OUT) await q.screenshot({ path: `${OUT}/${name}-week.png` });
    await q.click('.sv-hd [data-tt=""]'); await q.click('[data-tt="exams"]'); t = await L.text(q, '#tportal');
    ok(/أيام مضت \(2\)/.test(t) && /الكتابة الفنية/.test(t) && await wide(q) <= 0, `ويب ${w}: جدول الاختبارات`, [t.slice(0, 200), await wide(q)]); if (OUT) await q.screenshot({ path: `${OUT}/${name}-exams.png`, fullPage: true });
    ok(!errs.length, `ويب ${w}: بلا أخطاء`, errs); await c.close();
  }
  console.log(`\nالجدول التدريبي: ${pass} نجح، ${fail} فشل`); await b.close(); process.exit(fail ? 1 : 0);
})();
