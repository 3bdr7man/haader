const L = require('./lib.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
(async () => {
  const b = await L.launch(), docs = L.seed();
  const p = await L.open(b, 'admin', docs, { uid: 'cu_uadmin' });
  ok(await p.evaluate(() => { const S = A.raw.meta.settings, k = S.skin3; delete S.skin3; applySkin(); const r = document.documentElement.getAttribute('data-skin'); if (k) S.skin3 = k; return r === 'leaf'; }), 'دون اختيار محفوظ تُعرض ألوان الشعار الجديد');
  await L.view(p, 'theme');
  const sk = await p.evaluate(() => [...document.querySelectorAll('#main .skin')].map((s) => ({ v: s.dataset.v, t: s.innerText.replace(/\n/g, ' ') })));
  ok(sk.length === 10 && sk.slice(0, 4).map((x) => x.v).join() === 'leaf,calm,contrast,haader', 'السمات الثلاث الجديدة أولاً، والسمات السابقة باقية: ' + sk.length);
  ok(/ألوان الشعار الجديد/.test(sk[0].t) && /أزرق الهوية وأخضر الإنجاز/.test(sk[3].t), 'أسماء السمات واضحة');
  ok(/هوية المؤسسة العامة للتدريب/.test(await L.text(p)), 'شرح سبب اختيار الأزرق للهوية والأخضر للإنجاز');
  ok(await p.evaluate(() => [...document.querySelectorAll('#main .skin')].every((x) => x.querySelector('.skp') && x.querySelector('.skd').textContent.length > 8)), 'لكل سمة معاينة مصغرة ووصف');
  for (const [k, pri] of [['leaf', '#0B7E79'], ['calm', '#3B6B82'], ['contrast', '#00524E']]) {
    await p.evaluate((v) => ACT.skin({ dataset: { v } }), k); await L.flush(p);
    const g = await p.evaluate(() => { const c = getComputedStyle(document.documentElement); return { a: document.documentElement.getAttribute('data-skin'), s: A.raw.meta.settings.skin3, l: localStorage.getItem('haader.skin'), p: c.getPropertyValue('--pri').trim().toUpperCase() }; });
    ok(g.a === k && g.s === k && g.l === k && g.p === pri, 'التبديل إلى ' + k + ' يُطبَّق ويُحفظ: ' + g.p);
  }
  await p.evaluate(() => ACT.skin({ dataset: { v: 'haader' } }));
  await L.flush(p);
  const v = await p.evaluate(() => ({ attr: document.documentElement.getAttribute('data-skin'), saved: A.raw.meta.settings.skin3, old: A.raw.meta.settings.skin || '', pri: getComputedStyle(document.documentElement).getPropertyValue('--pri').trim(), teal: getComputedStyle(document.documentElement).getPropertyValue('--teal').trim(), nav: getComputedStyle(document.documentElement).getPropertyValue('--nav').trim() }));
  ok(v.attr === 'haader' && v.saved === 'haader', 'التبديل يُطبَّق ويُحفظ');
  ok(v.pri.toUpperCase() === '#0066CC', 'اللون الرئيسي أزرق الهوية: ' + v.pri);
  ok(v.teal.toUpperCase() === '#1B9E63', 'اللون المميّز أخضر الإنجاز: ' + v.teal);
  ok(/#00(2B57|3366)/i.test(v.nav), 'القائمة بأزرق الهوية الداكن: ' + v.nav);
  await L.view(p, 'home');
  ok((await p.evaluate(() => document.querySelectorAll('#main .hcmd .tile.act').length)) === 10, 'لوحة القيادة تعمل بعد التبديل');
  await p.evaluate(() => ACT.skin({ dataset: { v: 'navy' } }));
  await L.flush(p);
  ok((await p.evaluate(() => A.raw.meta.settings.skin3)) === 'navy', 'الرجوع إلى أي سمة أخرى يعمل');
  const k = await p.evaluate(() => { const S = A.raw.meta.settings, at = () => document.documentElement.getAttribute('data-skin'), r = []; S.skin = 'tvtc'; applySkin(); r.push(at()); HAADER_V2.setLook('v2'); r.push(at()); HAADER_V2.setLook('v3'); r.push(at()); r.push(S.skin); return r.join(); });
  ok(k === 'navy,tvtc,navy,tvtc', 'السمة المختارة قبل الهوية الجديدة تبقى محفوظة للمظهر السابق ولا تغيّر ألوان الجديدة: ' + k);
  const errs = p.errs.filter((e) => !/ResizeObserver/.test(e));
  ok(!errs.length, 'لا أخطاء: ' + (errs[0] || '—'));
  await b.close();
  console.log(`\n══ ${pass} ناجح، ${fail} فاشل ══`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
