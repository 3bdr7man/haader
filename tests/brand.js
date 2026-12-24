/* شعار حاضر في الواجهات، وبقاء شعار المؤسسة في النماذج الرسمية. HAADER_FILE يحدد النسخة. */
const L = require('./lib.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
(async () => {
  const b = await L.launch(), p = await L.open(b, 'admin', L.seed(), { uid: 'cu_uadmin' });
  const r = await p.evaluate(async () => {
    const i = document.querySelector('#side .lgplate img'); await i.decode();
    return { side: i.src === BRAND_LOGO && i.naturalWidth > 0, alt: i.alt, mark: getComputedStyle(document.querySelector('.brand b')).backgroundImage.startsWith('url("data:image/svg'),
      doc: docHead('x').includes(LOGO) && !docHead('x').includes(BRAND_LOGO), fx: fxHead().includes(LOGO_MARK), png: LOGO.startsWith('data:image/png') };
  });
  ok(r.side && r.alt === 'شعار منصة حاضر', 'القائمة الجانبية بشعار حاضر');
  ok(r.mark, 'أيقونة المنصة بالعلامة الجديدة');
  ok(r.doc && r.fx && r.png, 'التقارير والنماذج الرسمية وWord بشعار المؤسسة');
  await p.screenshot({ path: __dirname + '/out/brand-side.png' });
  await p.setViewportSize({ width: 390, height: 760 }); await p.waitForTimeout(200);
  await p.screenshot({ path: __dirname + '/out/brand-mobile.png' });
  ok(!p.errs.filter((e) => !/ResizeObserver/.test(e)).length, 'لا أخطاء');
  await b.close(); console.log(`\n══ ${pass} ناجح، ${fail} فاشل ══`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
