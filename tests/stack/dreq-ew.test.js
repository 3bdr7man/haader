// اختبار متابعة المعادين من الحرمان في صفحة «الإنذار المبكر» وتصدير قرارات الإعادة لإدخالها في رايات،
// على نسخة الويب المبنية داخل jsdom (بلا متصفح). يبدأ ببيانات dreq2.test.js المصطنعة على الخادم المحلي فقط.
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
  // بيانات مصطنعة على الخادم المحلي فقط: آخر قرار إعادة بتاريخ 20/06 للمتدرب 446000002 في 63912، ثم غياب بعده
  const upd = (marks) => L.sql(`select set_config('haader.sys','1',false); update doc set data = jsonb_set(data, '{rows}', (select jsonb_agg(case when x->>'id'='446000002' and x->>'crn'='63912' then jsonb_set(x,'{date}','"20/06/1448"') else x end) from jsonb_array_elements(data->'rows') x)) where col='meta' and id='reinstated'; update doc set data = jsonb_set(data, '{m,446000002}', '${JSON.stringify(marks)}'::jsonb) where col='marks' and id='63912';`);
  upd({ d14480613: 'ح', d14480615: 'ح', d14480616: 'ح', d14480620: 'ح', d14480622: 'غ' });
  const nRein = +L.sql("select count(*) from doc where col='dreq' and data->>'status'='reinstated'");

  console.log('\n— رئيس القسم: الإنذار المبكر —');
  const h = await open('head1', 'Head-pass-99');
  await go(h, 'alerts');
  const main = () => h.document.querySelector('#main, main, #view, body').innerHTML;
  check('صفحة الإنذار المبكر القائمة ما زالت تعرض قائمة اليوم', main().includes('قائمة اليوم'));
  const p = h.document.querySelector('.dq-ew');
  check('لوحة متابعة المعادين من الحرمان ظاهرة', !!p, main().slice(0, 200));
  const row = h.document.querySelector('.dq-ew tr[data-ew="63912_446000002"]');
  check('المتدرب المعاد في القائمة', !!row);
  const cells = row ? [...row.querySelectorAll('td')].map((t) => t.textContent.trim()) : [];
  check('غياب بعد القرار = 1', cells[3] === '1', cells);
  check('الغياب الآن 1 من 5', cells[4] === '1 من 5', cells[4]);
  check('يبقى قبل الحرمان 4', cells[5] === '4', cells[5]);
  check('الحالة: غاب بعد قرار الإعادة', /غاب بعد قرار الإعادة/.test(cells[6] || ''), cells[6]);
  check('شارة مرات الإعادة ظاهرة', !!(row && row.querySelector('.dq-lv.green')));
  check('اللوحة قبل قائمة اليوم', main().indexOf('dq-ew') < main().indexOf('قائمة اليوم'));
  check('لا زر قرار في اللوحة', !/dq-(dec|reinstate|accept|reject)/.test(p ? p.innerHTML : ''));
  check('بلا أخطاء في الصفحة (رئيس القسم)', !h.errs.length, h.errs.slice(0, 3));

  console.log('\n— رئيس القسم: تصدير قرارات الإعادة لرايات —');
  await go(h, 'dreq');
  await click(h, '[data-act="dq-tab"][data-k="reinst"]');
  check('ملاحظة أن المنصة لا تتصل برايات', /لا تتصل برايات/.test(main()));
  check('عمود رايات يبيّن القرار الذي لم يُسجَّل مرجعه', /لم يُسجَّل/.test(main()));
  h.__saved = null;
  check('زر التصدير لرايات ظاهر', await click(h, '[data-act="dq-rayat"]'));
  await until(() => h.__saved, 15000);
  const sx = h.__saved; let wb = null;
  const blobBuf = (w, b) => new Promise((res, rej) => { const fr = new w.FileReader(); fr.onload = () => res(Buffer.from(fr.result)); fr.onerror = rej; fr.readAsArrayBuffer(b); });
  try { wb = XLSX.read(await blobBuf(h, sx.data), { type: 'buffer', bookViews: true }); } catch (e) { console.log('    قراءة الملف:', e && e.message); }
  check('اسم الملف', sx && /^قرارات الإعادة لإدخالها في رايات - \d{4}-\d\d-\d\d\.xlsx$/.test(sx.filename), sx && sx.filename);
  const rr = wb ? XLSX.utils.sheet_to_json(wb.Sheets['قرارات الإعادة'], { header: 1 }) : [];
  check('اسم الكلية في السطر الأول', String((rr[0] || [])[0]).startsWith('الكلية التقنية ببيشة'), rr[0]);
  check('العناوين تشمل التواريخ ومرجع رايات', (rr[3] || []).includes('التواريخ التي أصبحت «ح»') && (rr[3] || []).includes('مرجع التنفيذ في رايات'), rr[3]);
  check('صف لكل قرار قائم', rr.length - 4 === nRein, { rows: rr.length - 4, db: nRein });
  const r1 = rr[4] || [];
  check('القرار: المتدرب والشعبة والمرجع والتواريخ', r1[1] === '446000002' && String(r1[3]) === '63912' && r1[6] === 'قرار 22' && /13\/06\/1448/.test(r1[8] || ''), r1);
  check('الحالة: لم يُسجَّل مرجع التنفيذ', r1[13] === 'لم يُسجَّل مرجع التنفيذ', r1[13]);
  check('الورقة من اليمين لليسار', wb && wb.Workbook && wb.Workbook.Views && wb.Workbook.Views[0].RTL === true);
  check('بلا أخطاء (التصدير)', !h.errs.length, h.errs.slice(0, 3));

  console.log('\n— مدرب الشعبة 63912: يوم واحد قبل الحرمان —');
  upd({ d14480613: 'غ', d14480615: 'غ', d14480616: 'غ', d14480620: 'ح', d14480622: 'غ' });
  const t2 = await open('t.saad', 'Trainer2-pass');
  await go(t2, 'alerts');
  const r2 = t2.document.querySelector('.dq-ew tr[data-ew="63912_446000002"]');
  const c2 = r2 ? [...r2.querySelectorAll('td')].map((t) => t.textContent.trim()) : [];
  check('المدرب يرى المعاد في شعبته', !!r2);
  check('العنوان: في شعبك', /في شعبك/.test((t2.document.querySelector('.dq-ew h2') || {}).textContent || ''));
  check('الحالة: بقي يوم واحد قبل الحرمان', /بقي يوم واحد/.test(c2[6] || ''), c2);
  check('ترتيب الحالات: الأخطر أولاً', /بقي يوم واحد/.test(((t2.document.querySelector('.dq-ew tbody tr td:nth-child(7)')) || {}).textContent || ''));
  check('بلا أخطاء (المدرب)', !t2.errs.length, t2.errs.slice(0, 3));

  console.log('\n— مدرب آخر: لا يرى معادي غير شعبه —');
  const t1 = await open('t.ahmed', 'Trainer1-pass');
  await go(t1, 'alerts');
  check('لا يظهر متدرب شعبة 63912', !t1.document.querySelector('.dq-ew tr[data-ew="63912_446000002"]'));
  check('بلا أخطاء (المدرب الآخر)', !t1.errs.length, t1.errs.slice(0, 3));

  console.log('\n— بلوغ الحد مجدداً —');
  upd({ d14480613: 'غ', d14480615: 'غ', d14480616: 'غ', d14480620: 'غ', d14480622: 'غ' });
  const h2 = await open('head1', 'Head-pass-99');
  await go(h2, 'alerts');
  const r3 = h2.document.querySelector('.dq-ew tr[data-ew="63912_446000002"]');
  const c3 = r3 ? [...r3.querySelectorAll('td')].map((t) => t.textContent.trim()) : [];
  check('الحالة: بلغ حد الحرمان مجدداً', /بلغ حد الحرمان مجدداً/.test(c3[6] || '') && c3[5] === 'بلغ الحد', c3);

  L.done('الإنذار المبكر للمعادين وتصدير رايات (jsdom)');
  [h, t2, t1, h2].forEach((w) => w.close()); process.exit(process.exitCode || 0);
})().catch((e) => { console.error(e); process.exit(1); });
