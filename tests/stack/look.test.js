// اختبار الهوية الجديدة (v3) والمظهرين السابقين: كل الواجهات تعمل بلا أخطاء ولا تمرير أفقي على الحاسب والآيباد والهاتف،
// والشريط العلوي ونافذة الملف الشخصي تعمل، والرجوع إلى المظهر الكلاسيكي يعيد المظهر السابق ويُحفظ.
const { chromium, devices } = require('playwright');
const L = require('./lib');
const { check } = L;
const URL0 = 'http://127.0.0.1:8080/haader/?sb=' + encodeURIComponent(L.BASE);

(async () => {
  const b = await chromium.launch(), errs = [];
  const open = async (o) => {
    const c = await b.newContext(Object.assign({ timezoneId: 'Asia/Riyadh', locale: 'ar-SA' }, o)); const p = await c.newPage();
    p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
    await p.goto(URL0); await p.waitForSelector('#liU'); await p.fill('#liU', 'aalkhathami'); await p.fill('#liP', 'Admin#2026x'); await p.click('#liB');
    await p.waitForFunction(() => typeof A !== 'undefined' && A.me && A.fresh, null, { timeout: 30000 });
    return [c, p];
  };
  for (const [name, o] of [['الحاسب', { viewport: { width: 1440, height: 900 } }], ['الآيباد', devices['iPad Pro 11']], ['الهاتف', devices['iPhone 13']]]) {
    const [c, p] = await open(o);
    check(`${name}: الهوية الجديدة مفعّلة افتراضياً`, await p.evaluate(() => document.documentElement.dataset.look) === 'v3');
    const views = await p.evaluate(() => [...document.querySelectorAll('#nav a[data-v]')].map((a) => a.dataset.v));
    const bad = [], wide = [];
    for (const v of views) {
      const before = errs.length;
      await p.evaluate((x) => go(x), v); await p.waitForTimeout(250);
      if (errs.length > before) bad.push(v);
      const ov = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (ov > 1) wide.push(`${v} (${ov}px)`);
    }
    check(`${name}: ${views.length} واجهة بلا أخطاء`, !bad.length, bad);
    check(`${name}: لا تمرير أفقي للصفحة`, !wide.length, wide);
    if (name === 'الحاسب') {
      await p.evaluate(() => go('home')); await p.waitForTimeout(300);
      const tb = await p.evaluate(() => { const t = document.getElementById('topbar'); return { vis: getComputedStyle(t).display !== 'none', txt: t.textContent }; });
      check('الشريط العلوي ظاهر بعنوان الصفحة والتاريخ', tb.vis && /الرئيسية/.test(tb.txt) && /1448/.test(tb.txt), tb);
      check('أيقونات البطاقات الإحصائية', await p.evaluate(() => document.querySelectorAll('#main .tile .v2-ic').length) > 5);
      await p.click('#topbar [data-v2prof]');
      const pf = await p.evaluate(() => { const e = document.getElementById('v2prof'); return { shown: !e.hidden, txt: e.textContent }; });
      check('نافذة الملف الشخصي: الاسم والدور واسم المستخدم والقسم', pf.shown && /مسؤول المنصة/.test(pf.txt) && /aalkhathami/.test(pf.txt) && /قسم الحاسب/.test(pf.txt), pf.txt.slice(0, 120));
      await p.keyboard.press('Escape');
      check('Esc يغلق نافذة الملف الشخصي', await p.evaluate(() => document.getElementById('v2prof').hidden));
      await p.click('#topbar [data-v2prof]'); await p.click('#v2prof [data-act="change-pw"]'); await p.waitForTimeout(300);
      check('أزرار الملف الشخصي تنفّذ وظائفها الأصلية (كلمة المرور)', await p.evaluate(() => !document.getElementById('modal').hidden && document.getElementById('v2prof').hidden));
      await p.evaluate(() => closeModal());
      // الرجوع إلى المظهر الكلاسيكي
      await p.click('#topbar [data-v2prof]'); await p.click('#v2prof [data-v3look="classic"]');
      const cl = await p.evaluate(() => ({ look: document.documentElement.dataset.look, top: getComputedStyle(document.getElementById('topbar')).display, ic: document.querySelector('.v2-ic') ? getComputedStyle(document.querySelector('.v2-ic')).display : 'none', rad: getComputedStyle(document.querySelector('.panel')).borderRadius }));
      check('المظهر الكلاسيكي: يختفي الشريط العلوي والأيقونات وتعود اللوحات كما كانت', cl.look === 'classic' && cl.top === 'none' && cl.ic === 'none' && cl.rad === '18px', cl);
      await p.reload(); await p.waitForFunction(() => typeof A !== 'undefined' && A.me && A.fresh, null, { timeout: 30000 });
      check('اختيار المظهر يُحفظ بعد إعادة التحميل', await p.evaluate(() => document.documentElement.dataset.look) === 'classic');
      check('زر الملف الشخصي متاح في المظهر الكلاسيكي لإعادة التفعيل', await p.evaluate(() => getComputedStyle(document.querySelector('#who .v2-av')).display !== 'none'));
      await p.click('#who [data-v2prof]'); await p.click('#v2prof [data-v3look="v2"]');
      check('إعادة تفعيل المظهر المطوّر', await p.evaluate(() => document.documentElement.dataset.look) === 'v2');
      check('المظهر السابق: الشريط العلوي ظاهر', await p.evaluate(() => getComputedStyle(document.getElementById('topbar')).display !== 'none' && getComputedStyle(document.querySelector('#topbar .v3-ib')).display === 'none'));
      await p.keyboard.press('Escape'); await p.click('#topbar [data-v2prof]'); await p.click('#v2prof [data-v3look="v3"]'); check('العودة إلى الهوية الجديدة', await p.evaluate(() => document.documentElement.dataset.look) === 'v3');
      await p.click('#v2prof [data-v3light="dark"]'); const dk = await p.evaluate(() => [document.documentElement.dataset.theme, getComputedStyle(document.body).backgroundColor]);
      check('الوضع الليلي من الملف الشخصي', dk[0] === 'dark' && dk[1] === 'rgb(10, 21, 20)', dk);
      await p.keyboard.press('Escape'); await p.click('#topbar [data-v3mode]'); check('زر الوضع في الشريط العلوي يعيد النهاري', await p.evaluate(() => document.documentElement.dataset.theme) === 'light');
      check('قائمة اختيار الفصل تبقى بعد تبديل الوضع والمظهر', await p.evaluate(() => { const has = () => document.querySelectorAll('#topbar .tpk').length; const r = [has()]; HAADER_V2.setLook('v2'); document.querySelector('#topbar [data-v3mode]').click(); r.push(has()); document.querySelector('#topbar [data-v3mode]').click(); HAADER_V2.setLook('v3'); r.push(has()); return r.join(); }) === '1,1,1');
      await p.evaluate(() => HAADER_V2.setMode('')); check('حسب الجهاز: تُزال السمة', await p.evaluate(() => !document.documentElement.hasAttribute('data-theme')));
      await p.click('#topbar [data-v3go="find"]'); await p.waitForTimeout(200); check('زر البحث يفتح نافذة الأوامر والبحث', await p.isVisible('#cmdK')); await p.keyboard.press('Escape'); await p.waitForTimeout(150); await p.evaluate(() => go('find'));
      await p.click('#v3mini'); await p.waitForTimeout(350); check('طي القائمة الجانبية', await p.evaluate(() => Math.round(document.getElementById('side').getBoundingClientRect().width)) === 68); await p.evaluate(() => go('roll')); await p.waitForTimeout(200);
      check('القائمة المطوية: أسماء الصفحات في التلميح', await p.evaluate(() => /التحضير/.test(document.querySelector('#nav a[data-v="roll"]').title))); await p.click('#v3mini'); await p.waitForTimeout(350); check('فتح القائمة', await p.evaluate(() => Math.round(document.getElementById('side').getBoundingClientRect().width)) === 248);
    }
    if (name !== 'الحاسب') {
      const tb = await p.evaluate(() => [...document.querySelectorAll('#v3tabs button')].map((x) => x.textContent.trim())); check(`${name}: الشريط السفلي`, tb.length === 5 && /القائمة/.test(tb[4]), tb);
      await p.click('#v3tabs [data-v3menu]'); await p.waitForTimeout(150); check(`${name}: القائمة الكاملة تفتح`, await p.evaluate(() => { const n = document.getElementById('nav'); return getComputedStyle(n).display === 'grid' && n.querySelectorAll('a').length > 20; }));
      await p.evaluate(() => document.querySelector('#nav a[data-v="reports"]').click()); await p.waitForTimeout(250); check(`${name}: اختيار صفحة يغلق القائمة`, await p.evaluate(() => A.view === 'reports' && getComputedStyle(document.getElementById('nav')).display === 'none'));
      await p.click('#v3tabs [data-v3go="roll"]'); await p.waitForTimeout(250); check(`${name}: الشريط السفلي ينقل`, await p.evaluate(() => A.view === 'roll' && document.querySelector('#v3tabs [aria-current]').dataset.v3go === 'roll'));
    }
    if (name === 'الهاتف') {
      await p.click('#who [data-v2prof]');
      check('الهاتف: نافذة الملف الشخصي داخل الشاشة', await p.evaluate(() => { const r = document.getElementById('v2prof').getBoundingClientRect(); return !document.getElementById('v2prof').hidden && r.left >= 0 && r.right <= innerWidth; }));
    }
    await c.close();
  }
  // تقليل الحركة: لا حركات
  const [c, p] = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  await p.evaluate(() => go('roll')); await p.waitForTimeout(100);
  await p.evaluate(() => { const O = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس']; A.raw.meta.calendar = { rows: A.raw.meta.calendar.rows.map((r) => { const x = r.slice(); x[3] = 'الأسبوع ' + (O[r[3] - 1] || r[3]); return x; }) }; rebuild(); });
  const hv = await p.evaluate(() => { go('home'); const m = document.getElementById('main'), t = () => [...m.querySelectorAll('h2')].map((x) => x.textContent.replace(/\s*—.*/, '')), o = { v3: t(), wk: m.querySelectorAll('.hv-wk i').length, now: m.querySelectorAll('.hv-wk i.n').length, want: new Set(A.m.cal.map((x) => x.week).filter((w) => /^الأسبوع/.test(w || ''))).size, n: m.querySelectorAll('.hv').length }; render(true); o.again = m.querySelectorAll('.hv').length; HAADER_V2.setLook('v2'); o.v2 = t(); o.gone = m.querySelectorAll('.hv').length; HAADER_V2.setLook('v3'); go('roll'); return o; });
  check('الرئيسية: محاضرات اليوم وما يحتاج متابعة قبل لوحة القيادة', hv.n === 1 && hv.again === 1 && hv.v3.indexOf('محاضرات اليوم') >= 0 && hv.v3.indexOf('محاضرات اليوم') < hv.v3.indexOf('لوحة القيادة') && hv.v3.indexOf('يحتاج متابعتك') < hv.v3.indexOf('لوحة القيادة'), hv);
  check('الرئيسية: أسابيع الفصل بعدد أسابيع التقويم', hv.wk === hv.want && hv.wk === 5 && hv.now === 1, hv);
  check('الرئيسية: لا قسم محذوف، والمظهر السابق بترتيبه', hv.gone === 0 && hv.v2.every((x) => hv.v3.includes(x)), hv);
  const cnt = await p.evaluate(() => { const me0 = A.me, own = A.raw.sections; A.raw.sections = Object.fromEntries(Object.entries(own).map(([k, v]) => [k, Object.assign({}, v, { trainer: me0.id })])); try { return A.m.sections.map((s) => { const x = secStatusToday(s); if (!x || x.i === undefined || !mayEdit(s.crn)) return null; const noted = H.dateState(A.m, s, x.i, today()).noted, has = hInbox().some((r) => r.kind === 'تحضير' && r.crn === s.crn); return has === (x.emp > 0 && !noted); }); } finally { A.raw.sections = own; } });
  check('الإشعارات تطابق «محاضرات اليوم» في اكتمال الكشف', cnt.some((x) => x === true) && cnt.every((x) => x !== false), cnt);
  check('تقليل الحركة يُحترم', await p.evaluate(() => getComputedStyle(document.querySelector('#main > *')).animationName) === 'none');
  await c.close();
  check('لا أخطاء JavaScript', !errs.length, errs.slice(0, 5));
  await b.close();
  L.done('المظهر المطوّر');
})().catch((e) => { console.error(e); process.exit(1); });
