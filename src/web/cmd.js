/* ====================================================================
   منصة حاضر على الويب — نافذة الأوامر (Ctrl K)، والتنقل إلى مسار، والتثبيت.
   تعرض ما في قائمة المستخدم وحده، فلا تكشف واجهة لا يملك صلاحيتها.
   ==================================================================== */
if (document.getElementById('shell')) (() => {
  const RK = 'haader.cmd.recent';
  /* مهام تُطلب بأسمائها الدارجة: [الاسم، الواجهة، كلمات أخرى] */
  const TASKS = [
    ['تحضير محاضرة اليوم', 'roll', 'حضور غياب كشف تسجيل'], ['عرض رمز QR للتحضير', 'qr', 'باركود رمز جوال'], ['محاضرات لم تُحضّر', 'attdue', 'ناقص متأخر'],
    ['إضافة استئذان', 'excuses', 'عذر مرضي'], ['متدربون قرب الإنذار أو الحرمان', 'alerts', 'غياب تنبيه رسالة'], ['رفع التحضير إلى رايات', 'sync', 'مزامنة بانر banner'],
    ['إدخال درجات شعبة', 'gentry', 'رصد اختبار'], ['تعديل درجة متدرب', 'gedit', 'تصحيح'], ['اعتماد الدرجات', 'greview', 'تجميد مراجعة'], ['رفع الدرجات إلى رايات', 'gsync', 'مزامنة بانر banner'],
    ['رصد درجات مسار في حاضر', 'msync', 'مزامنة معمل lap'], ['تصدير كشوف التحضير', 'reports', 'اكسل excel طباعة pdf تقرير'], ['تصدير تقارير الدرجات', 'greports', 'اكسل excel طباعة تقرير'],
    ['طباعة نموذج إنذار', 'notice', 'حرمان خطاب'], ['الرد على طلبات المتدربين', 'svc', 'اعتراض إذن'], ['طلبات رفع الحرمان', 'dreq', 'عذر إعادة'],
    ['استيراد متدربين أو شعب', 'roster', 'اكسل excel إضافة'], ['إصدار كلمة مرور لمتدرب', 'taccs', 'حساب نسيت'], ['نسخة احتياطية', 'termadmin', 'backup حفظ'], ['إضافة مدرب', 'users', 'صلاحيات حساب'],
  ];
  const norm = (s) => String(s || '').toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();
  const recent = () => { try { return JSON.parse(localStorage.getItem(RK) || '[]').filter((x) => typeof x === 'string'); } catch (e) { return []; } };
  const used = (k) => { try { localStorage.setItem(RK, JSON.stringify([k, ...recent().filter((x) => x !== k)].slice(0, 5))); } catch (e) { /* */ } };
  const views = () => [...document.querySelectorAll('#nav a[data-v]')].map((a) => ({ k: a.dataset.v, t: (a.querySelector('span') || a).textContent.trim(), g: a.dataset.g || '' }));
  const signed = () => !!A.me && !document.getElementById('shell').hidden;
  const masar = () => window.HM_PLUS && (location.href = window.HM_PLUS.root + 'masar/');

  const D = document.createElement('dialog'); D.id = 'cmdK'; D.dir = 'rtl'; D.lang = 'ar'; D.setAttribute('aria-label', 'بحث وأوامر');
  D.innerHTML = '<input type="text" role="combobox" aria-expanded="true" aria-controls="cmdL" aria-autocomplete="list" aria-label="اكتب اسم صفحة أو مهمة أو متدرب" placeholder="اكتب اسم صفحة أو مهمة أو متدرب" autocomplete="off" spellcheck="false"><div id="cmdL" role="listbox" aria-label="النتائج"></div><p>السهمان للتنقل، وEnter للفتح، وEsc للإغلاق</p>';
  document.body.appendChild(D);
  const inp = D.querySelector('input'), box = D.querySelector('#cmdL'); let L = [], at = 0;
  function rows(q) {
    const V = views(), by = new Map(V.map((x) => [x.k, x])), n = norm(q), hit = (s) => n.split(' ').every((w) => norm(s).includes(w)), o = [];
    const T = TASKS.filter((t) => by.has(t[1])).map((t) => ({ t: t[0], g: by.get(t[1]).t, go: t[1], s: t[0] + ' ' + t[2] + ' ' + by.get(t[1]).t }));
    const X = []; if (window.HM_PLUS) { if (!A.asTrainer || by.size) X.push({ t: 'فتح منصة مسار', g: 'المعمل الافتراضي', fn: masar, s: 'مسار معمل شبكات masar' }); if (window.HM_PLUS.can()) X.push({ t: 'تثبيت حاضر على هذا الجهاز', g: 'تطبيق', fn: () => window.HM_PLUS.install(), s: 'تثبيت تطبيق جوال install app' }); }
    if (!n) { const R = recent().filter((k) => by.has(k)).map((k) => ({ t: by.get(k).t, g: 'فُتحت مؤخراً', go: k })); return [...R, ...T.filter((x) => !R.some((r) => r.go === x.go)).slice(0, 8 - R.length), ...X]; }
    o.push(...V.filter((x) => hit(x.t + ' ' + x.g)).map((x) => ({ t: x.t, g: x.g, go: x.k })).sort((a, b) => norm(b.t).startsWith(n) - norm(a.t).startsWith(n)).slice(0, 8), ...T.filter((x) => hit(x.s)).slice(0, 6), ...X.filter((x) => hit(x.s)));
    if (by.has('find') && n.length > 1) o.push({ t: `ابحث عن «${q.trim()}» في المتدربين والشعب`, g: by.get('find').t, fn: () => { A.hq = q.trim(); go('find'); } });
    return o;
  }
  function paint() {
    L = rows(inp.value); at = Math.min(at, Math.max(0, L.length - 1));
    box.innerHTML = L.map((x, i) => `<div role="option" id="cmd${i}" data-i="${i}" aria-selected="${i === at}"><b>${esc(x.t)}</b><small>${esc(x.g)}</small></div>`).join('') || '<div class="no">لا نتيجة. جرّب كلمة أقصر.</div>';
    if (L.length) inp.setAttribute('aria-activedescendant', 'cmd' + at); else inp.removeAttribute('aria-activedescendant');
    const s = box.querySelector('[aria-selected="true"]'); if (s) s.scrollIntoView({ block: 'nearest' });
  }
  function open() { if (!signed() || D.open) return; inp.value = ''; at = 0; paint(); D.showModal(); inp.focus(); }
  function run(i) { const x = L[i]; if (!x) return; D.close(); if (x.go) { used(x.go); go(x.go); } else x.fn(); }
  inp.addEventListener('input', () => { at = 0; paint(); });
  D.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (L.length) { at = (at + (e.key === 'ArrowDown' ? 1 : L.length - 1)) % L.length; paint(); } }
    else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); run(at); }
    e.stopPropagation();
  });
  D.addEventListener('click', (e) => { const r = e.target.closest('[data-i]'); if (r) run(+r.dataset.i); else if (e.target === D) D.close(); });
  document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === 'KeyK' && signed()) { e.preventDefault(); if (D.open) D.close(); else if (!document.querySelector('dialog[open]')) open(); } });
  /* زر البحث في الشريط العلوي يفتح النافذة، وصفحة البحث الموحد باقية في القائمة */
  window.addEventListener('click', (e) => { const t = e.target.closest && e.target.closest('#topbar [data-v3go="find"]'); if (t && signed()) { e.preventDefault(); e.stopImmediatePropagation(); open(); } }, true);

  /* الشريط العلوي: زر مسار بجوار البحث. ويعاد بعد كل رسم للشريط */
  const top = document.getElementById('topbar'), LAB = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3.500h6v5H9zM3 15.500h6v5H3zM15 15.500h6v5h-6zM12 8.500V12M6 15.500V12h12v3.500"/></svg>';
  function dress() {
    if (!top || !window.HM_PLUS || !signed()) return;
    const f = top.querySelector('[data-v3go="find"]'); if (f && !f.dataset.k) { f.dataset.k = '1'; f.title = 'بحث وأوامر (Ctrl K)'; f.setAttribute('aria-label', 'بحث وأوامر'); }
    if (!top.querySelector('.tb-app')) { const a = document.createElement('a'); a.className = 'tb-app'; a.href = window.HM_PLUS.root + 'masar/'; a.innerHTML = LAB + '<span>مسار</span>'; a.title = 'فتح منصة مسار بالحساب نفسه'; const sp = top.querySelector('.tb-sp'); if (sp) sp.insertAdjacentElement('afterend', a); }
  }
  if (top) new MutationObserver(dress).observe(top, { childList: true });
  const base = render; render = function () { const r = base.apply(this, arguments); if (signed()) { dress(); label(); if (window.HM_PLUS) window.HM_PLUS.start(); } return r; };
  /* بوابة المتدرب: صفحة أخرى داخل الموقع نفسه */
  new MutationObserver((m, o) => { if (document.getElementById('tportal') && window.HM_PLUS) { o.disconnect(); window.HM_PLUS.start(); } }).observe(document.body, { childList: true });

  /* حقول الجداول بلا تسمية: تأخذ عنوان عمودها واسم صفها لقارئ الشاشة */
  function label() {
    document.querySelectorAll('#main td :is(input,select,textarea):not([aria-label]):not([aria-labelledby]):not([title]):not([type=hidden])').forEach((i) => {
      if (i.labels && i.labels.length) return; const td = i.closest('td'), tr = td.parentNode, tb = tr.closest('table'), h = tb.tHead && tb.tHead.rows[0] && tb.tHead.rows[0].cells[td.cellIndex];
      const f = [...tr.cells].find((c) => c !== td && !c.querySelector('input,select,textarea') && c.textContent.trim()), a = [h && h.textContent.trim(), f ? f.textContent.trim().slice(0, 60) : 'صف ' + tr.rowIndex].filter(Boolean).join('، '); if (a) i.setAttribute('aria-label', a);
    });
  }
  window.HAADER_CMD = { open, rows };
})();
