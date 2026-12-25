/* ====================================================================
   منصة حاضر على الويب — اختصار القائمة الجانبية والصفحات الطويلة
   1) مجموعات القائمة تُطوى وتُفتح بعنوانها. تبقى كل الروابط، ومجموعة الصفحة
      المعروضة مفتوحة دائماً، وشارات المجموعة المطوية تُجمع على عنوانها.
   2) الجداول الطويلة تعرض أول 25 صفاً، ثم زر «عرض الكل». الطباعة والتصدير كاملان.
   ==================================================================== */
if (document.getElementById('shell')) (() => {
  const KEY = 'haader.nav.open', FIRST = 'الحضور والغياب';
  let st = {}; try { st = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { st = {}; }
  const nav = $('#nav');

  /* بعد بناء القائمة: كل عنوان زر، وكل رابط يعرف مجموعته */
  function dress() {
    let g = '', n = 0;
    [...nav.children].forEach((x) => {
      if (x.classList.contains('grp')) {
        g = x.textContent.trim(); n++;
        const b = document.createElement('button'); b.type = 'button'; b.className = 'grp'; b.dataset.navg = g;
        b.innerHTML = `<span>${esc(g)}</span><i hidden></i><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5l3-3"/></svg>`; x.replaceWith(b);
      } else if (x.matches('a')) { if (g) x.dataset.g = g; }
    });
    /* عنوان بلا روابط (حُذفت لصلاحية الحساب) لا يُعرض */
    nav.querySelectorAll('.grp').forEach((b) => { if (!links(b.dataset.navg).length) b.remove(); });
  }
  const links = (g) => [...nav.querySelectorAll('a[data-g]')].filter((a) => a.dataset.g === g);
  function fold() {
    nav.querySelectorAll('button.grp').forEach((b) => {
      const g = b.dataset.navg, L = links(g), here = L.some((a) => a.classList.contains('on'));
      const open = here || (g in st ? !!st[g] : g === FIRST);
      b.setAttribute('aria-expanded', String(open));
      L.forEach((a) => a.classList.toggle('navoff', !open));
      const sum = L.reduce((t, a) => { const i = a.querySelector('i'); return t + (i && !i.hidden ? parseInt(i.textContent, 10) || 0 : 0); }, 0), i = b.querySelector('i');
      i.hidden = open || !sum; i.textContent = sum;
    });
  }
  nav.addEventListener('click', (e) => {
    const b = e.target.closest('button.grp'); if (!b) return;
    e.stopPropagation();
    if (links(b.dataset.navg).some((a) => a.classList.contains('on'))) return;   // مجموعة الصفحة المعروضة
    st[b.dataset.navg] = b.getAttribute('aria-expanded') === 'true' ? 0 : 1;
    try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (x) { /* يبقى لهذه الجلسة */ }
    fold();
  });
  const baseNav = buildNav; buildNav = function () { const r = baseNav.apply(this, arguments); dress(); fold(); return r; };

  /* ---------- الجداول الطويلة ---------- */
  const N = 25, SKIP = new Set(['roll', 'gentry', 'calendar']); let shown = new Set(), at = '';
  function trim() {
    if (at !== A.view) { at = A.view; shown = new Set(); }
    if (SKIP.has(A.view)) return;
    [...document.querySelectorAll('#main table')].forEach((t, i) => {
      const b = t.tBodies[0]; if (!b || t.tBodies.length > 1 || b.rows.length < N + 10 || t.classList.contains('cut') || shown.has(i)) return;
      if (b.querySelector('input:not([type=checkbox]),select,textarea,[rowspan]')) return;    // إدخال أو خلايا مدموجة
      const box = t.closest('.tw') || t; if (box.offsetHeight < 1400) return;                   // له تمرير داخلي
      t.classList.add('cut');
      const w = document.createElement('div'); w.className = 'cutbar';
      w.innerHTML = `<span class="sub">أول ${N} من ${b.rows.length}</span><button type="button" class="btn s">عرض الكل</button>`;
      w.querySelector('button').onclick = () => { shown.add(i); t.classList.remove('cut'); w.remove(); };
      box.insertAdjacentElement('afterend', w);
    });
  }
  /* التصفية داخل الجدول تبحث في كل الصفوف لا في المعروض منها */
  document.addEventListener('input', (e) => { if (e.target.closest && e.target.closest('#main')) document.querySelectorAll('#main table.cut').forEach((t) => { t.classList.remove('cut'); const w = (t.closest('.tw') || t).nextElementSibling; if (w && w.classList.contains('cutbar')) w.remove(); }); });
  const baseRender = render;
  render = function () { const r = baseRender.apply(this, arguments); if (A.me) { fold(); trim(); } return r; };
})();
