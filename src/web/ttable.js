/* ====================================================================
   الجدول التدريبي: قائمة فيها خياران، في المنصة وفي بوابة المتدرب
   1) استعراض الجدول التدريبي للمتدرب: من مواعيد شعبه المسجلة في المنصة (sections.meets)
   2) جدول الاختبارات النهائية: من الوثيقة meta/exams، ولكل متدرب جدول قسمه وحده
      { term, title, depts: [{ k, name, sp: [كلمات من أسماء تخصصات القسم], rows: [{ d, h, f, t, c, s: [[الشعبة أو *, المكان]] }] }] }
   عرض فقط: لا يكتب شيئاً. ويصل جدول الاختبارات إلى المتدرب ضمن trainee_data (supabase/47_exams.sql).
   ==================================================================== */
if (document.getElementById('shell')) (() => {
  const W = window.HAADER_WEB || null;
  const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const T = { view: '', q: '', tid: '', dept: '', pq: '' };
  const svg = (p) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`;
  const IC = { tsched: 'M4 6.500h16v13H4zM4 11h16M8.500 3.500v4M15.500 3.500v4M8 14.500h3M13 14.500h3', exams: 'M6 3.500h9l4 4V20.500H6zM15 3.500v4h4M9 12h6M9 15.500h4', back: 'M9 6l6 6-6 6' };
  const OPT = [['tsched', 'استعراض الجدول التدريبي للمتدرب', 'المقررات وأيامها ومواعيدها'], ['exams', 'جدول الاختبارات النهائية', 'المقرر والتاريخ والوقت والمكان']];

  /* ---------- أدوات ---------- */
  const mins = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
  const clock = (m) => { const h = Math.floor(m / 60) % 24; return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`; };
  const span = (a, b) => `${clock(a)}${b > a ? ` إلى ${clock(b)}` : ''}`;
  const digits = (s) => String(s || '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
  const norm = (s) => digits(s).replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[^\u0621-\u064Aa-zA-Z0-9]/g, '').toLowerCase();
  const nowR = () => { const p = {}; new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; }); return { d: `${p.year}-${p.month}-${p.day}`, m: +p.hour * 60 + +p.minute }; };
  const dayOf = (d) => DAYS[new Date(d + 'T12:00:00Z').getUTCDay()];
  const gd = (d) => d.split('-').reverse().map(Number).join('/') + 'م';
  const secName = (x) => `${esc(x.kind || '')}${x.kind ? '، ' : ''}الشعبة <span class="n">${esc(x.crn)}</span>`;

  /* ---------- الجدول التدريبي الأسبوعي ---------- */
  function week(secs) {
    const L = secs.flatMap((s) => (s.meets || []).filter((m) => m.day && mins(m.start) !== null).map((m) => ({ s, day: m.day, a: mins(m.start), b: mins(m.start) + (+m.dur || 0) })));
    const none = secs.filter((s) => !L.some((x) => x.s === s));
    if (!secs.length) return '<section class="tp-card panel"><p class="sub">لا توجد شعب مسجلة لهذا المتدرب في المنصة.</p></section>';
    const today = dayOf(nowR().d);
    return `<div class="tt-wk">${DAYS.filter((d) => L.some((x) => x.day === d)).map((d) => `<section class="tp-card panel tt-day"><h3>${d}${d === today ? ' <span class="chip info">اليوم</span>' : ''}</h3><ul class="tt-l">${L.filter((x) => x.day === d).sort((x, y) => x.a - y.a).map((x) => `<li><span class="tt-t n">${span(x.a, x.b)}</span><div class="tt-c"><b>${esc(x.s.course)}</b><small>${secName(x.s)}${x.s.trainerName ? `، المدرب: ${esc(x.s.trainerName)}` : ''}</small></div></li>`).join('')}</ul></section>`).join('')}</div>
      ${none.length ? `<section class="tp-card panel"><p class="sub">لا موعد مسجلاً في المنصة لهذه الشعب: ${none.map((s) => `${esc(s.course)} (${secName(s)})`).join('، ')}.</p></section>` : ''}
      <p class="sub tt-n">يعرض مقررات المتدرب المسجلة في منصة حاضر وحدها. وجدوله الكامل في رايات.</p>`;
  }

  /* ---------- جدول الاختبارات النهائية ---------- */
  /* قسم المتدرب من تخصصه لا من شعبته، لأن الشعبة الواحدة فيها عدة تخصصات. ولا تخمين: ما لا يطابق قسماً واحداً يبقى مجهولاً */
  const deptOf = (X, spec) => { const n = norm(spec), L = n ? (X.depts || []).filter((d) => (d.sp || []).some((w) => n.includes(norm(w)))) : []; return L.length === 1 ? L[0] : null; };
  /* اختبارات شعب المتدرب نفسها: برقم الشعبة، ثم باسم المقرر في جدول قسم الشعبة إن كان الاختبار لجميع الشعب، ثم ما سجله المدرب في صفحة الشعبة */
  // done: مقررات انتهت اختباراتها ولا موعد لها في الجدول، بأسمائها في meta/exams
  function mine(depts, secs, grades, done) {
    const seen = new Set(), out = [];
    secs.slice().sort((a, b) => (a.kind === 'عملي') - (b.kind === 'عملي')).forEach((s) => {
      const key = norm(s.course); if (seen.has(key)) return; seen.add(key);
      let hit = null;
      depts.forEach((d) => d.rows.forEach((r) => r.s.forEach(([crn, pl]) => { if (!hit && (crn === String(s.crn) || (crn === '*' && d.name === s.dept && norm(r.c) === key))) hit = { r, pl }; })));
      const ex = ((grades || {})[s.crn] || {}).exam || {};
      out.push({ s, hit, done: !hit && (done || []).some((c) => norm(c) === key), ex: ex.date || ex.time || ex.place ? ex : null });
    });
    return out;
  }
  const place = (p) => esc(p).replace(/\d[\d-]*/, (m) => `<bdi dir="rtl">${m.replace(/-/g, '، ')}</bdi>`);
  const state = (r, n) => (r.d < n.d || (r.d === n.d && mins(r.t) <= n.m) ? 'past' : r.d === n.d ? (mins(r.f) <= n.m ? 'now' : 'today') : '');
  const mark = (k) => (k === 'past' ? '<span class="chip">انتهى</span>' : k === 'now' ? '<span class="chip warn">جارٍ الآن</span>' : '');
  function mineHtml(M) {
    const n = nowR();
    return `<section class="tp-card panel tt-day"><h3>اختبارات مقرراتي في المنصة</h3><ul class="tt-l">${M.map(({ s, hit, ex, done }) => `<li><span class="tt-t n">${hit ? span(mins(hit.r.f), mins(hit.r.t)) : ex && ex.time ? esc(ex.time) : ''}</span><div class="tt-c"><b>${esc(s.course)}</b><small>${secName(s)}</small><small>${hit ? `${dayOf(hit.r.d)} <span class="n">${esc(hit.r.h)}هـ</span>، ${place(hit.pl)}` : ex ? [ex.date, ex.place].filter(Boolean).map(esc).join('، ') : done ? 'انتهى اختبار هذا المقرر.' : 'لا يوجد موعد له في جدول الاختبارات. راجع مدرب المقرر.'}</small></div>${hit ? mark(state(hit.r, n)) : done ? mark('past') : ''}</li>`).join('')}</ul></section>`;
  }
  function daysHtml(dept, q) {
    const n = nowR(), dq = digits(q), num = /^\d+$/.test(dq), nq = norm(q);
    const R = (dept.rows || []).map((r) => { if (!nq) return r; if (num) { const s = r.s.filter((x) => x[0].startsWith(dq)); return s.length ? Object.assign({}, r, { s }) : null; } return norm(r.c).includes(nq) ? r : null; }).filter(Boolean);
    if (!(dept.rows || []).length) return '<section class="tp-card panel"><p class="sub">لم يُضف جدول اختبارات هذا القسم بعد.</p></section>';
    if (!R.length) return `<section class="tp-card panel"><p class="sub">${num ? 'لا توجد شعبة بهذا الرقم في مواعيد المقررات العامة. المقررات التخصصية موعدها واحد لجميع الشعب، فابحث عنها باسم المقرر.' : 'لا يوجد مقرر بهذا الاسم في جدول القسم.'}</p></section>`;
    const day = (d) => { const L = R.filter((r) => r.d === d).sort((a, b) => mins(a.f) - mins(b.f)), h = L[0].h; return `<section class="tp-card panel tt-day"><h3>${dayOf(d)} <small class="n">${esc(h)}هـ، ${gd(d)}</small>${d === n.d ? ' <span class="chip info">اليوم</span>' : ''}</h3><ul class="tt-l">${L.map((r) => { const k = state(r, n), all = r.s[0][0] === '*'; return `<li class="${k === 'past' ? 'past' : ''}"><span class="tt-t n">${span(mins(r.f), mins(r.t))}</span><div class="tt-c"><b>${esc(r.c)}</b>${all ? `<small>جميع الشعب، ${place(r.s[0][1])}</small>` : `<ul class="tt-s" aria-label="الشعب وأماكنها">${r.s.map(([c, p]) => `<li><b class="n">${esc(c)}</b><span>${place(p)}</span></li>`).join('')}</ul>`}</div>${mark(k)}</li>`; }).join('')}</ul></section>`; };
    const ds = [...new Set(R.map((r) => r.d))].sort(), old = nq ? [] : ds.filter((d) => d < n.d), cur = ds.filter((d) => !old.includes(d));
    return `${cur.map(day).join('')}${cur.length ? '' : '<section class="tp-card panel"><p class="sub">انتهت كل اختبارات هذا الجدول.</p></section>'}${old.length ? `<details class="tt-old"><summary>أيام مضت (${old.length})</summary>${old.map(day).join('')}</details>` : ''}`;
  }
  const find = (id, v) => `<section class="tp-card panel tt-f"><label for="${id}">ابحث برقم الشعبة أو اسم المقرر</label><input type="search" id="${id}" value="${esc(v)}" autocomplete="off" placeholder="مثال: 58462 أو الكتابة الفنية"></section>`;
  const deptHtml = (d, id, q) => `${(d.rows || []).length ? find(id, q) : ''}<div id="${id}L" class="tt-days" aria-live="polite">${daysHtml(d, q)}</div>`;

  /* ---------- بوابة المتدرب ---------- */
  const PT = () => window.HAADER_PORTAL.P;
  const pSecs = () => Object.values((PT().data || {}).sections || {});
  const cards = (attr) => `<div class="sv-grid tt-g">${OPT.map(([k, t, s]) => `<button class="sv-card" ${attr}="${k}"><span class="sv-ic">${svg(IC[k])}</span><b>${t}</b><small>${s}</small></button>`).join('')}</div>`;
  const home = () => `<section class="tp-card" id="ttHome"><h2>الجدول التدريبي</h2>${cards('data-tt')}</section>`;
  function page() {
    const o = OPT.find((x) => x[0] === T.view), secs = pSecs(), X = (PT().data || {}).exams;
    const head = (sub) => `<section class="tp-card sv-hd"><button class="btn s" data-tt="">${svg(IC.back)}رجوع</button><div><h2 tabindex="-1" id="ttH">${T.view === 'tsched' ? 'جدولي التدريبي' : o[1]}</h2>${sub ? `<p class="sub">${sub}</p>` : ''}</div></section>`;
    if (T.view === 'tsched') return `<div class="sv-pg">${head('مقرراتك وأيامها ومواعيدها')}${week(secs)}</div>`;
    const spec = (PT().data || {}).spec || '', own = X ? deptOf(X, spec) : null, d = own || (X && (X.depts || []).find((x) => x.k === T.dept)) || null;
    if (!X) return `<div class="sv-pg">${head('')}${secs.length ? mineHtml(mine([], secs, PT().data.grades)) : ''}<section class="tp-card"><p class="sub">لم يُضف جدول الاختبارات النهائية لهذا الفصل بعد.</p></section></div>`;
    return `<div class="sv-pg">${head([own && own.name, spec && `التخصص: ${spec}`].filter(Boolean).map(esc).join('، '))}${secs.length ? mineHtml(mine(X.depts || [], secs, PT().data.grades, X.done)) : ''}${own ? '' : `<section class="tp-card"><h3 class="tt-ask">${spec ? 'لم يُحدَّد قسمك من تخصصك' : 'تخصصك غير مسجل في المنصة'}</h3><p class="sub">اختر قسمك لعرض جدول اختباراته.</p><div class="tabs tt-tabs" role="group" aria-label="القسم">${(X.depts || []).map((x) => `<button class="tab ${x === d ? 'on' : ''}" aria-pressed="${x === d}" data-ttd="${esc(x.k)}">${esc(x.name)}</button>`).join('')}</div></section>`}${d ? deptHtml(d, 'ttP' + d.k, T.pq) : ''}</div>`;
  }
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-tt]'); if (!b) return;
    T.view = b.dataset.tt; T.pq = ''; window.HAADER_PORTAL.paint();
    if (T.view) { window.scrollTo(0, 0); const h = document.getElementById('ttH'); if (h) h.focus({ preventScroll: true }); } else { const h = document.getElementById('ttHome'); if (h) h.scrollIntoView({ block: 'center' }); }
  });
  document.addEventListener('click', (ev) => { const b = ev.target.closest('[data-ttd]'); if (!b) return; T.dept = b.dataset.ttd; T.pq = ''; window.HAADER_PORTAL.paint(); });
  window.HAADER_TT = { mine, home, page, view: () => T.view, reset() { T.view = ''; T.pq = ''; T.dept = ''; } };

  /* ---------- المنصة: صفحتان في القائمة ---------- */
  const exDoc = () => { const X = (A.raw.meta || {}).exams, c = (window.HAADER_TERMS || {}).cur, id = c && (c.id || c); return X && (!X.term || !id || X.term === id) ? X : null; };
  const secsOf = (id) => Object.values(A.raw.sections || {}).filter((s) => (s.rows || []).some((r) => r.id === id)).map((s) => Object.assign({}, s, { trainerName: ((A.raw.accounts || {})[s.trainer] || {}).name || '' }));
  function people() { const o = {}; Object.values(A.raw.sections || {}).forEach((s) => (s.rows || []).forEach((r) => { (o[r.id] = o[r.id] || { id: r.id, name: r.name, secs: [] }).secs.push(s.crn); })); return Object.values(o).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar')); }
  function pickHtml() {
    const q = norm(T.q), L = q ? people().filter((p) => p.id.includes(q) || norm(p.name).includes(q)) : [];
    if (!q) return '<p class="sub">اكتب اسم المتدرب أو رقمه التدريبي لعرض جدوله.</p>';
    if (!L.length) return '<p class="sub">لا يوجد متدرب بهذا الاسم أو الرقم في الشعب المتاحة لك.</p>';
    return `<ul class="tt-p">${L.slice(0, 12).map((p) => `<li><button data-act="tt-pick" data-id="${esc(p.id)}"><b>${esc(p.name)}</b><small class="n">${esc(p.id)}</small></button></li>`).join('')}</ul>${L.length > 12 ? `<p class="sub">يظهر 12 من ${L.length}. أكمل الاسم أو الرقم لتضييق النتائج.</p>` : ''}`;
  }
  const hero = (t, s) => `<div class="head hero"><div><h1>${t}</h1><div class="sub">${s}</div></div></div>`;
  const tabs = () => `<div class="tabs tt-tabs">${OPT.map(([k, t]) => `<button class="tab ${A.view === k ? 'on' : ''}" ${A.view === k ? 'aria-current="page"' : ''} data-act="h-go" data-v="${k}" data-crn="">${t}</button>`).join('')}</div>`;
  VIEWS.tsched = () => {
    const p = T.tid ? people().find((x) => x.id === T.tid) : null;
    return `${hero(OPT[0][1], 'مقررات المتدرب وأيامها ومواعيدها ومدربوها.')}${tabs()}
      <section class="panel tt-f"><label for="ttQ">اسم المتدرب أو رقمه التدريبي</label><input type="search" id="ttQ" value="${esc(T.q)}" autocomplete="off" placeholder="مثال: 446000000"><div id="ttQL" aria-live="polite">${p ? '' : pickHtml()}</div></section>
      ${p ? `<div id="ttR"><h2 class="tt-who">${esc(p.name)} <small class="n">${esc(p.id)}</small></h2>${week(secsOf(p.id))}</div>` : ''}`;
  };
  VIEWS.exams = () => {
    const X = exDoc(), D = X ? X.depts || [] : [], d = D.find((x) => x.k === T.dept) || D.find((x) => (x.rows || []).length) || D[0];
    return `${hero(OPT[1][1], 'المقرر والتاريخ والوقت والمكان لكل قسم. ويرى المتدرب في بوابته جدول قسمه حسب تخصصه.')}${tabs()}
      ${d ? `<div class="tabs tt-tabs" role="group" aria-label="القسم">${D.map((x) => `<button class="tab ${x === d ? 'on' : ''}" aria-pressed="${x === d}" data-act="tt-dept" data-k="${esc(x.k)}">${esc(x.name)}</button>`).join('')}</div>${deptHtml(d, 'ttE' + d.k, T.pq)}` : '<section class="panel"><p class="sub">لم يُضف جدول الاختبارات النهائية لهذا الفصل بعد.</p></section>'}`;
  };
  ACT['tt-pick'] = (e) => { T.tid = e.dataset.id; const p = people().find((x) => x.id === T.tid); T.q = p ? p.name : ''; A.dirty = false; render(true); const r = document.getElementById('ttR'); if (r) r.scrollIntoView({ block: 'nearest' }); };
  ACT['tt-dept'] = (e) => { T.dept = e.dataset.k; T.pq = ''; A.dirty = false; render(true); };
  ['tt-pick', 'tt-dept'].forEach((k) => VIEW_ACTS.add(k));
  document.addEventListener('input', (ev) => {
    const el = ev.target; if (!el || !/^tt(Q|P|E)/.test(el.id || '')) return;
    if (el.id === 'ttQ') { T.q = el.value; T.tid = ''; const r = document.getElementById('ttR'); if (r) r.remove(); document.getElementById('ttQL').innerHTML = pickHtml(); return; }
    T.pq = el.value; const X = el.id[2] === 'P' ? (PT().data || {}).exams : exDoc(), d = ((X || {}).depts || []).find((x) => x.k === el.id.slice(3)); if (d) document.getElementById(el.id + 'L').innerHTML = daysHtml(d, T.pq);
  });
  NAV.push(['الجدول التدريبي', OPT.map(([k, t]) => [k, t])]);
  Object.assign(HICON, { tsched: IC.tsched, exams: IC.exams });
})();
