/* ====================================================================
   الصفحة الرئيسية في الهوية الجديدة: تقدم الفصل، ثم محاضرات اليوم وما يحتاج تدخلاً، ثم بقية اللوحة كما هي.
   إعادة ترتيب للعرض فقط: لا تحذف قسماً ولا تحسب رقماً جديداً، وكل الأرقام من مصادرها في المنصة.
   ==================================================================== */
if (document.getElementById('shell')) (() => {
  const on = () => document.documentElement.getAttribute('data-look') === 'v3';
  const left = (n) => (n === 1 ? ['', 'يوم واحد'] : n === 2 ? ['', 'يومان'] : [n, n <= 10 ? 'أيام' : 'يوماً']);
  /* أسابيع الفصل من تقويم المنصة نفسه (الإجازات لا تُعد أسبوعاً تدريبياً) */
  function term() {
    const cal = (A.m && A.m.cal) || [], T = window.HAADER_TERMS, cur = T && T.cur, W = [];
    cal.forEach((x) => { if (!/^الأسبوع/.test(x.week || '')) return; const l = W[W.length - 1]; if (l && l.n === x.week) l.b = x.serial; else W.push({ n: x.week, a: x.serial, b: x.serial }); });
    if (W.length < 2) return '';
    const t = today(), end = W[W.length - 1].b, c = cal.find((x) => x.serial === t), i = W.findIndex((w) => t >= w.a && t <= w.b), name = cur && T.label ? T.label(cur) : 'الفصل التدريبي', d = end - t, L = left(d);
    const now = t < W[0].a ? 'لم يبدأ الفصل بعد' : t > end ? 'انتهى الفصل' : i >= 0 ? `${W[i].n} من ${W.length}` : c && c.week ? c.week : '';
    return `<section class="hv-term" aria-label="تقدم الفصل التدريبي"><div class="hv-tt"><div><h2>${esc(name)}</h2><p>${esc(now)}</p></div>${d > 0 && t >= W[0].a ? `<div class="hv-left">${L[0] ? `<b>${L[0]}</b> ` : ''}<span>${L[0] ? L[1] + ' على نهاية الفصل' : 'بقي ' + L[1] + ' على نهاية الفصل'}</span></div>` : ''}</div>
      <div class="hv-wk" style="--n:${W.length}" role="img" aria-label="${esc(now)}">${W.map((w) => `<i class="${t > w.b ? 'p' : t >= w.a ? 'n' : ''}" title="${esc(w.n)}"></i>`).join('')}</div></section>`;
  }
  function urgent() {
    let r = []; try { r = hInbox().filter((x) => x.p <= 2).sort((a, b) => a.p - b.p); } catch (e) { return ''; }
    const L = r.slice(0, 4);
    return `<section class="panel hv-in"><div class="row between"><h2 style="margin:0">يحتاج متابعتك</h2>${r.length ? `<button class="lnk" data-act="h-go" data-v="inbox" data-crn="">مركز الإشعارات (${r.length})</button>` : ''}</div>${L.length ? `<ul>${L.map((x) => `<li><button data-act="h-go" data-v="${esc(x.view)}" data-crn="${esc(x.crn || '')}"><span class="chip ${x.p === 1 ? 'bad' : 'warn'}">${x.p === 1 ? 'عاجل' : 'مهم'}</span><span>${esc(x.text)}</span></button></li>`).join('')}</ul>` : '<p class="sub">لا يوجد ما يحتاج تدخلاً الآن.</p>'}</section>`;
  }
  function arrange() {
    const main = document.getElementById('main'); if (!on() || !A.me || A.view !== 'home' || !main || main.querySelector('.hv')) return;
    const head = main.querySelector('.head'), day = main.querySelector('.today'), dayP = day ? day.closest('.panel') : [...main.querySelectorAll(':scope>.panel')].find((p) => /^محاضرات اليوم/.test((p.querySelector('h2') || {}).textContent || ''));
    if (!head || !dayP) return;
    const box = document.createElement('div'); box.className = 'hv'; box.innerHTML = term() + '<div class="hv-2">' + urgent() + '</div>';
    head.insertAdjacentElement('afterend', box); box.querySelector('.hv-2').prepend(dayP); dayP.classList.add('hv-day');
  }
  const base = render;
  render = function () { const r = base.apply(this, arguments); try { arrange(); } catch (e) { /* العرض أولاً: يبقى الترتيب السابق */ } return r; };
})();
