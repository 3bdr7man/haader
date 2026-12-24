/* ====================================================================
   منصة حاضر — حالة رصد الدرجات في رايات
   الحالة لكل شعبة نظرية أو عملية وحدها، ويحسبها الخادم من آخر قراءة محفوظة من رايات.
   «تم الرصد» لا تُعرض لأن بعض الدرجات موجودة: شرطها ألا تبقى خانة فارغة، أو تأكيد المدرب مع إظهار ما بقي للمراجعة.
   ==================================================================== */
if (document.getElementById('shell')) (() => {
  const W = window.HAADER_WEB || null, R = { d: null, err: '', busy: false, t: 0, who: '' };
  const live = () => !!W || !!window.HAADER_MIRROR, SRV = (f, a) => (W ? W.rpc(f, a) : window.HAADER_MIRROR.rpc(f, a));
  const GV = ['gdash', 'gsecs', 'home']; // لا تُعاد صفحات الإدخال من هنا حتى لا يضيع ما يُكتب فيها
  async function load(force) {
    const who = A.me ? A.me.id : ''; if (!who || !live() || R.busy) return;
    if (R.who !== who) { R.d = null; R.err = ''; R.who = who; R.t = 0; }
    if (!force && Date.now() - R.t < 60000) return;
    R.busy = true; R.t = Date.now(); const b = JSON.stringify([(R.d || {}).rows, R.err]);
    try { R.d = await SRV('grade_board', {}); R.err = ''; } catch (e) { R.err = (e && e.message) || 'تعذر تحميل حالة رايات.'; }
    R.busy = false; if (R.who !== (A.me || {}).id) { R.d = null; return; }
    if (JSON.stringify([(R.d || {}).rows, R.err]) !== b && GV.includes(A.view) && !document.getElementById('modal')) render(true);
  }
  const rows = () => (R.d ? R.d.rows.filter((r) => gList(r.g)) : []);
  const lab = (r) => (r.done ? ['تم الرصد', 'ok'] : r.at ? ['قيد استكمال الرصد', 'warn'] : ['لم تُقرأ من رايات', '']);
  const rev = (r) => r.dif.length + r.out.length + (r.done ? r.blank.length : 0);
  /* شارة الشعبة في بقية الصفحات */
  window.HAADER_RB = (crn) => {
    load(); const l = rows().filter((r) => r.g === crn); if (!l.length || !l.some((r) => r.at)) return null;
    if (l.every((r) => r.done)) return { done: true, label: 'تم رصد الدرجات في رايات', tone: 'ok', why: '' };
    const d = l.filter((r) => r.done), o = l.filter((r) => !r.done);
    return { done: false, label: d.length ? `${d.map((r) => r.part).join(' و')}: تم الرصد، ${o.map((r) => r.part).join(' و')}: قيد الاستكمال` : 'قيد استكمال الرصد', tone: 'warn', why: o.map((r) => `${r.part}: المتبقي ${r.comps.filter((c) => c.have < c.n).map((c) => c.k).join('، ')}`).join('. ') };
  };
  const nm = (x) => `${esc(x.name)} <small class="n">${esc(x.tid)}</small>`, val = (v) => (v === null || v === undefined ? 'فارغة' : v);
  const detail = (r) => {
    const li = (t, l) => (l.length ? `<h4>${t} (${l.length})</h4><ul>${l.join('')}</ul>` : '');
    return li('درجات تختلف بين رايات وحاضر', r.dif.map((x) => `<li>${nm(x)}<span>${x.k}: رايات <b>${val(x.r)}</b>، وحاضر <b>${val(x.h)}</b></span></li>`))
      + (r.done ? li('خانات فارغة في رايات', r.blank.map((x) => `<li>${nm(x)}<span>${x.k}: حاضر <b>${val(x.h)}</b></span></li>`)) : '')
      + li('قابلون للرصد في حاضر وليسوا في قائمة رصد رايات', r.out.map((x) => `<li>${nm(x)}<span>${esc(x.st || '')}</span></li>`));
  };
  const board = () => {
    load(); if (!R.d) return `<section class="panel gr"><h2>حالة الرصد في رايات</h2>${R.err ? `<p class="gred">${esc(R.err)} <button class="btn s" data-act="gr-re">إعادة المحاولة</button></p>` : '<p class="sub">جارٍ التحميل…</p>'}</section>`;
    const L = rows(); if (!L.length) return ''; const n = (f) => L.filter(f).length, sum = (f) => L.reduce((a, r) => a + f(r), 0), u = (f) => new Set(L.flatMap(f)).size;
    const open = L.filter((r) => !r.done), codes = [...new Set(L.map((r) => r.code))], need = sum((r) => r.comps.reduce((a, c) => a + c.n, 0)), have = sum((r) => r.comps.reduce((a, c) => a + c.have, 0));
    const pct = need ? Math.floor(have / need * 1000) / 10 : 0, all = sum((r) => r.n), zc = sum((r) => r.zero.cells), last = L.map((r) => r.at).filter(Boolean).sort().pop();
    const T = (v, l, tone, sm) => `<div class="tile ${tone || ''}"><b>${v}</b><span>${l}</span>${sm ? `<small>${sm}</small>` : ''}</div>`;
    const left = [...new Set(open.map((r) => `${r.name}|${r.part}`))].map((k) => { const [name, part] = k.split('|'), l = open.filter((r) => r.name === name && r.part === part); return `<li><b>${esc(name)} – الشعب ${part === 'نظري' ? 'النظرية' : 'العملية'}</b><span>${l.map((r) => `<span class="n">${esc(r.crn)}</span>`).join('، ')}. المتبقي: ${[...new Set(l.flatMap((r) => r.comps.filter((c) => c.have < c.n || !c.n).map((c) => `${esc(c.desc || c.k)} (${c.k})`)))].join('، ')}</span></li>`; });
    return `<section class="panel gr"><div class="row between"><div><h2 style="margin:0">حالة الرصد في رايات</h2><div class="sub">${last ? `آخر قراءة من رايات: ${gDT(last)}` : 'لم تُقرأ رايات بعد'}</div></div><button class="btn s" data-act="gr-re">تحديث</button></div>
    ${left.length ? `<div class="gnote warn gr-left"><b>المتبقي للرصد</b><ul>${left.join('')}</ul></div>` : '<div class="gnote ok">اكتمل رصد كل الشعب في رايات.</div>'}
    <div class="tiles kpi gk5">${T(codes.length, 'إجمالي المقررات', '', `${codes.filter((c) => L.filter((r) => r.code === c).every((r) => r.done)).length} مكتمل الرصد`)}${T(n((r) => r.part === 'نظري'), 'الشعب النظرية')}${T(n((r) => r.part === 'عملي'), 'الشعب العملية')}${T(n((r) => r.done), 'شعب تم رصدها', 'ok')}${T(open.length, 'قيد استكمال الرصد', open.length ? 'warn' : 'ok')}${T(`${sum((r) => r.full)}`, 'اكتملت درجاتهم', '', `من ${all} تسجيلاً في الشعب`)}${T(u((r) => r.zero.tids), 'متدربون سُجل لهم صفر بالقاعدة', '', `${u((r) => r.zt)} لديهم صفر في مكوّن`)}${T(zc, 'خانات أُكملت بالصفر')}${T(pct + '%', 'نسبة اكتمال الرصد', '', `${have} من ${need} درجة في رايات`)}${T(n((r) => rev(r) > 0), 'شعب تحتاج مراجعة', n((r) => rev(r) > 0) ? 'warn' : 'ok')}</div>
    <div class="gr-l">${L.map((r) => { const [t, c] = lab(r), v = rev(r); return `<details class="gr-r"${v ? '' : ' data-x'}><summary><span class="gr-n"><b>${esc(r.name)}</b><small>شعبة ${r.part === 'نظري' ? 'نظرية' : 'عملية'} <span class="n">${esc(r.crn)}</span>${r.crn !== r.g ? `، رقمها في رايات <span class="n">${esc(r.g)}</span>` : ''}</small></span><span class="gr-c">${r.comps.map((x) => `<span>${x.k} <b class="n">${x.have}/${x.n}</b></span>`).join('')}</span><span class="gr-s"><span class="chip ${c}">${t}</span>${v ? `<span class="chip warn">للمراجعة: ${v}</span>` : r.done ? '<span class="chip ok">مطابقة لحاضر</span>' : ''}</span></summary><div class="gr-d">${r.conf ? `<p class="sub">أكد ${esc(r.conf.by)} اكتمال الرصد (${gDT(r.conf.at)}). ${esc(r.conf.note)}</p>` : ''}${detail(r) || '<p class="sub">لا ملاحظات.</p>'}</div></details>`; }).join('')}</div></section>`;
  };
  { const o = VIEWS.gdash; VIEWS.gdash = () => { const h = o(); if (!gHas()) return h; const b = board(), i = h.indexOf('<div class="tiles kpi'); return !b || i < 0 ? h : `${h.slice(0, i)}${b}<h2 class="gr-h">الرصد داخل حاضر</h2>${h.slice(i)}`; }; }
  ACT['gr-re'] = () => load(true);
})();
