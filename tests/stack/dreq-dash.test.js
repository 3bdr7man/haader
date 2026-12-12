// اختبار لوحة المتابعة والتقارير وبطاقة التقييم ومراحل الطلب على نسخة الويب المبنية، داخل jsdom
// (بلا متصفح). يبدأ ببيانات dreq2.test.js المصطنعة، ثم يدخل كرئيس قسم ومدرب ومتدرب عبر شاشة الدخول.
// يحتاج: npm i jsdom (خارج المستودع)، ونسخة محلية من supabase-js وxlsx (SBJS وXLSXJS).
const path = require('path'), fs = require('fs');
const { execFileSync } = require('child_process');
const { JSDOM, ResourceLoader, VirtualConsole } = require(process.env.JSDOM || '/home/claude/stack/node_modules/jsdom');
const L = require('./lib'); const { check } = L;
const URL0 = 'http://127.0.0.1:8080/haader/?sb=' + encodeURIComponent(L.BASE);
const SBJS = process.env.SBJS || '/home/claude/stack/supabase.umd.js';
const XLSXJS = process.env.XLSXJS || '/home/claude/stack/xlsx.full.min.js';
const XLSX = require(XLSXJS);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 20000) { const t = Date.now(); while (Date.now() - t < ms) { try { const v = fn(); if (v) return v; } catch (e) { /* */ } await wait(100); } return null; }

class Loader extends ResourceLoader {
  fetch(url, o) {
    if (url.startsWith('https://cdn.jsdelivr.net/')) return Promise.resolve(fs.readFileSync(SBJS));
    if (url.startsWith('https://cdnjs.cloudflare.com/ajax/libs/xlsx/')) return Promise.resolve(fs.readFileSync(XLSXJS));
    if (!url.startsWith('http://127.0.0.1')) return Promise.resolve(Buffer.from(''));
    return super.fetch(url, o);
  }
}
async function open(user, pw) {
  const errs = [], vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { const m = String(e && (e.message || e)); if (!/Could not parse CSS|Not implemented/.test(m)) errs.push(m); });
  const dom = await JSDOM.fromURL(URL0, { runScripts: 'dangerously', resources: new Loader(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      Object.defineProperty(w, 'crypto', { value: require('crypto').webcrypto });
      w.fetch = fetch; w.Headers = Headers; w.Request = Request; w.Response = Response; w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder;
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = function () {};
      w.addEventListener('error', (e) => errs.push(String(e.message)));
    } });
  const w = dom.window; w.errs = errs;
  await until(() => w.document.querySelector('#liU'));
  w.document.querySelector('#liU').value = user; w.document.querySelector('#liP').value = pw;
  w.document.querySelector('#liB').click();
  await until(() => w.eval('typeof A !== "undefined" && A.me && !document.querySelector("#shell").hidden'), 30000);
  await wait(1500);
  w.eval('dl = { save: async (o) => { window.__saved = o; } }');
  return w;
}
const go = async (w, view) => { w.eval(`A.view = ${JSON.stringify(view)}; render(true);`); await wait(400); };
const click = async (w, sel) => { const e = w.document.querySelector(sel); if (!e) return false; e.click(); await wait(600); return true; };

(async () => {
  console.log('تهيئة: بيانات اختبار الخادم…');
  execFileSync('node', [path.join(__dirname, 'dreq2.test.js')], { stdio: 'ignore' });
  const N = (q) => +L.sql(q);
  const total = N("select count(*) from doc where col='dreq'"), rej = N("select count(*) from doc where col='dreq' and data->>'status'='rejected'");
  const okn = N("select count(*) from doc where col='dreq' and data->>'status' in ('accepted','reinstated')");

  console.log('\n— رئيس القسم: لوحة المتابعة —');
  const h = await open('head1', 'Head-pass-99');
  check('دخول رئيس القسم', h.eval('A.me && A.me.role') === 'head');
  await go(h, 'dreq');
  check('تبويب لوحة المتابعة ظاهر لرئيس القسم', !!h.document.querySelector('[data-act="dq-tab"][data-k="dash"]'));
  await click(h, '[data-act="dq-tab"][data-k="dash"]');
  const sel = h.document.querySelector('select[data-change="dq-month"]');
  check('اختيار الشهر الهجري ظاهر', !!sel && /هـ/.test(sel.textContent), sel && sel.textContent);
  sel.value = 'all'; sel.dispatchEvent(new h.Event('change', { bubbles: true })); await wait(600);
  const html = h.document.querySelector('#main, main, #view, body').innerHTML;
  const tileVal = (label) => { const t = [...h.document.querySelectorAll('.tile')].find((x) => (x.querySelector('span') || {}).textContent === label); return t ? t.querySelector('b').textContent : null; };
  check('عدد الطلبات في اللوحة يطابق قاعدة البيانات', tileVal('طلبات الشهر') === String(total), { ui: tileVal('طلبات الشهر'), db: total });
  check('عدد المرفوضة يطابق', tileVal('مرفوضة') === String(rej), { ui: tileVal('مرفوضة'), db: rej });
  check('نسبة قبول العذر محسوبة من القرارات', /%|—/.test(tileVal('نسبة قبول العذر') || ''), tileVal('نسبة قبول العذر'));
  check('جداول حسب الشعبة والمدرب والسبب والمتكررين', ['حسب الشعبة', 'حسب المدرب', 'حسب سبب الغياب', 'المتكررون'].every((t) => html.includes(t)));
  check('الشعبة 63854 في جدول الشعب', html.includes('63854'));
  check('لا زر قرار في اللوحة', !/data-act="dq-(dec|reinstate|accept|reject)/.test(h.document.querySelector('.dq-dbar').parentElement.innerHTML));

  await click(h, '[data-act="dq-xl"]'); await until(() => h.__saved, 15000);
  const sx = h.__saved; let wb = null;
  const blobBuf = (w, b) => new Promise((res, rej) => { const fr = new w.FileReader(); fr.onload = () => res(Buffer.from(fr.result)); fr.onerror = rej; fr.readAsArrayBuffer(b); });
  try { wb = XLSX.read(await blobBuf(h, sx.data), { type: 'buffer', bookViews: true }); } catch (e) { console.log('    قراءة الملف:', e.message); }
  check('تصدير Excel: اسم الملف', sx && /تقرير طلبات رفع الحرمان - كل الفترة\.xlsx$/.test(sx.filename), sx && sx.filename);
  check('تصدير Excel: الأوراق الست', wb && ['الملخص', 'حسب الشعبة', 'حسب المدرب', 'حسب السبب', 'المتكررون', 'الطلبات'].every((n) => wb.SheetNames.includes(n)), wb && wb.SheetNames);
  const rows = wb ? XLSX.utils.sheet_to_json(wb.Sheets['الطلبات'], { header: 1 }) : [];
  check('تصدير Excel: كل الطلبات في ورقة الطلبات', rows.length - 1 === total, rows.length - 1);
  const sum = wb ? XLSX.utils.sheet_to_json(wb.Sheets['الملخص'], { header: 1 }) : [];
  check('تصدير Excel: اسم الكلية في الملخص', String((sum[0] || [])[0]).startsWith('الكلية التقنية ببيشة'), sum[0]);
  check('تصدير Excel: الورقة من اليمين لليسار', wb && wb.Workbook && wb.Workbook.Views && wb.Workbook.Views[0].RTL === true);
  h.__saved = null;
  await click(h, '[data-act="dq-pdf"]'); await until(() => h.__saved, 5000);
  const pd = h.__saved;
  check('تقرير PDF: صفحة طباعة باسم الكلية', pd && /\.html$/.test(pd.filename) && pd.data.includes('الكلية التقنية ببيشة') && pd.data.includes('window.print'), pd && pd.filename);
  check('تقرير PDF: الجداول وخانة توقيع رئيس القسم', pd && pd.data.includes('حسب الشعبة') && pd.data.includes('رئيس القسم'));
  check('بلا أخطاء في الصفحة (رئيس القسم)', !h.errs.length, h.errs.slice(0, 3));

  console.log('\n— مدرب الشعبة: بطاقة التقييم —');
  const t = await open('t.ahmed', 'Trainer1-pass');
  await go(t, 'dreq');
  check('لا لوحة متابعة للمدرب', !t.document.querySelector('[data-act="dq-tab"][data-k="dash"]'));
  const rid = L.sql("select id from doc where col='dreq' and data->>'crn'='63854' order by data->>'at' desc limit 1");
  t.eval(`ACT['dq-open']({ dataset: { id: ${JSON.stringify(rid)} } })`);
  const card = await until(() => { const e = t.document.querySelector('#dqProf'); return e && /الحضور|نسبة/.test(e.textContent) ? e : null; }, 10000);
  check('بطاقة التقييم تظهر عند فتح الطلب', !!card, t.document.querySelector('#dqProf') && t.document.querySelector('#dqProf').textContent.slice(0, 200));
  check('البطاقة لا توصي بقرار', !!card && /لا يوصي/.test(card.textContent));
  check('نقاط المراجعة ظاهرة', !!(card && card.querySelector('.dq-checks li')));
  check('بلا أخطاء في الصفحة (المدرب)', !t.errs.length, t.errs.slice(0, 3));

  console.log('\n— المتدرب: مراحل الطلب —');
  const s = await open('446000005', 'Lk8j-H6gFd');
  await wait(1500);
  const st = await until(() => s.document.querySelector('.dq-steps'), 10000);
  check('المتدرب يرى مراحل طلبه', !!st && st.querySelectorAll('li').length === 4, st && st.textContent);
  check('مرحلة واحدة على الأقل مكتملة', !!st && !!st.querySelector('li.done'));
  check('لا لوحة متابعة للمتدرب', !s.document.querySelector('[data-k="dash"]'));
  check('بلا أخطاء في الصفحة (المتدرب)', !s.errs.length, s.errs.slice(0, 3));

  L.done('لوحة المتابعة والتقارير (jsdom)');
  [h, t, s].forEach((w) => w.close()); process.exit(process.exitCode || 0);
})().catch((e) => { console.error(e); process.exit(1); });
