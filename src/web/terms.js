/* ====================================================================
   منصة حاضر — إدارة الفصول التدريبية
   - محدد «اختر الفصل التدريبي» أعلى كل صفحة: الفصل النشط افتراضي عند الدخول، وأي فصل آخر
     يُعرض ببياناته وحدها للقراءة (من doc_term)، ولا تختلط بيانات فصلين في عرض واحد أبداً.
   - لوحة الفصل، وشعب الفصل (إنشاء شعب الفصل القادم بمتدربيها)، والمقارنة، والبحث في الأرشيف.
   - مركز الإدارة لمسؤول المنصة: الأعوام والفصول بتواريخها الهجرية والميلادية، والتفعيل والإغلاق
     والأرشفة، وصلاحية مدير التدريب، والنسخ الاحتياطية والتحقق من استعادتها، والتصحيح الموثق.
   الخادم: supabase/21_terms.sql و23_terms2.sql، وهو الذي يفرض الصلاحيات وقواعد الحالات.
   ==================================================================== */
if (document.getElementById('shell')) (() => {
  const W = window.HAADER_WEB || null;
  const MIR = () => !!(!W && window.HAADER_MIRROR && window.HAADER_MIRROR.rpc && A.rpcOn && A.rpcOn());
  const SRV = (fn, a) => (W ? W.rpc(fn, a || {}) : MIR() ? window.HAADER_MIRROR.rpc(fn, a || {}) : Promise.reject(new Error('هذه الصفحة من الرابط الرسمي للمنصة، أو من نسخة Claude بحساب صاحبها.')));
  const live = () => !!W || MIR();
  const errMsg = (e, d) => (e && e.message && /[؀-ۿ]/.test(e.message) ? e.message : d);
  const VIEW = (W && W.termView) || null;
  const T = { st: null, busy: false, err: '', tried: false, cmp: null, cmpSel: [], cmpY: [], log: null, dash: {}, secs: {}, secT: null, find: null, mgr: null, form: null, at: 0 };
  window.HAADER_TERMS = { st: null, cur: null, view: VIEW };
  if (VIEW) A.readOnly = true;                                          // استعراض فصل سابق: لا تعديل من الواجهة، والخادم يمنع أيضاً

  NAV.forEach(([g, items]) => {
    if (g === 'الأدوات' && !items.some((x) => x[0] === 'terms')) {
      const i = items.findIndex((x) => x[0] === 'calendar');
      items.splice(i >= 0 ? i : items.length, 0, ['terms', 'الأعوام والفصول التدريبية'], ['termdash', 'لوحة الفصل التدريبي'], ['termsecs', 'شعب الفصل'], ['termfind', 'أرشيف الفصول السابقة']);
    }
    if (g === 'الإدارة' && !items.some((x) => x[0] === 'termadmin')) items.unshift(['termadmin', 'إدارة الفصول التدريبية', 'admin']);
  });

  const ST = { active: ['نشط', 'ok'], future: ['قادم', 'fut'], closed: ['منتهٍ', 'end'], archived: ['مؤرشف', 'arc'] };
  const today = () => new Date().toISOString().slice(0, 10);
  const allTerms = () => ((T.st && T.st.years) || []).flatMap((y) => y.terms.map((t) => Object.assign({ year: y.label, yid: y.id }, t)));
  const termBy = (id) => allTerms().find((t) => t.id === id) || null;
  const label = (t) => (t ? (/\d{4}/.test(t.name) ? t.name : `${t.name} ${t.yid || ''}`) : '');
  const when = (t) => (t.starts_h || t.ends_h ? `${t.starts_h || '…'} إلى ${t.ends_h || '…'}هـ` : 'التواريخ لم تُحدد');
  const whenG = (t) => (t.starts || t.ends ? `${t.starts || '…'} إلى ${t.ends || '…'}م` : '');
  const hasPast = () => allTerms().some((t) => ['closed', 'archived'].includes(t.status));
  /* الحالة التي تحتاج إجراء: فصل مغلق لم يؤرشف، أو نشط انتهى تاريخه، أو مستقبلي حلّ تاريخه */
  const needs = (t) => (t.status === 'active' && t.ends && t.ends < today()) || (t.status === 'future' && t.starts && t.starts <= today());
  const badge = (t) => { const [txt, c] = ST[t.status] || [t.status, '']; return `<span class="tbadge ${needs(t) ? 'warn' : c}">${txt}${needs(t) ? (t.status === 'active' ? '، بلغ نهايته وينتظر اعتماد الإغلاق' : '، حلّ موعده') : ''}</span>`; };
  const yearState = (y) => {
    const s = y.terms.map((t) => t.status);
    if (s.includes('active')) return ['نشط', 'ok'];
    if (y.terms.some(needs)) return ['يحتاج إجراء', 'warn'];
    if (s.length && s.every((x) => x === 'archived')) return ['مؤرشف', 'arc'];
    if (s.length && s.every((x) => x === 'future')) return ['قادم', 'fut'];
    return ['منتهٍ', 'end'];
  };

  async function load(force) {
    if (!live() || T.busy || (T.st && !force)) return;
    T.busy = true; T.tried = true;
    try {
      T.st = await SRV('term_state'); T.err = ''; T.at = Date.now();
      const act = T.st && T.st.active ? termBy(T.st.active) : null;
      let cur = act;
      if (VIEW) {
        const v = termBy(VIEW);
        if (!v || v.status === 'active') { W.setTermView(null); return; }   // صار هو النشط أو لم يعد موجوداً: عودة إلى الحالي
        cur = v;
      }
      window.HAADER_TERMS = { st: T.st, cur, view: VIEW, active: act, label, all: allTerms, calDrop: () => { CAL.d = {}; if (A.view === 'calendar') render(true); } };
      if (W && W.setTerm) W.setTerm(T.st.active);                       // يُرسل مع كل كتابة، فيرفض الخادم كتابة صفحة فصل آخر
    } catch (e) { T.err = errMsg(e, 'تعذر تحميل الأعوام والفصول التدريبية.'); }
    T.busy = false;
    try { render(true); } catch (e) { /* */ }
  }

  /* ---------- محدد الفصل في أعلى الواجهة ---------- */
  function pickHtml() {
    const H = window.HAADER_TERMS, L = allTerms().filter((t) => t.status !== 'future' || t.staged || (T.st.manage && t.starts));
    const cur = H.cur ? H.cur.id : '';
    return `<label class="tpk${VIEW ? ' view' : ''}"><span>اختر الفصل التدريبي</span><select data-change="term-pick" aria-label="اختر الفصل التدريبي">${cur ? '' : '<option value="" selected>لا يوجد فصل نشط</option>'}${L.map((t) => `<option value="${esc(t.id)}" ${t.id === cur ? 'selected' : ''}>${esc(label(t))} (${(ST[t.status] || [''])[0]})</option>`).join('')}</select></label>`;
  }
  function paintBar() {
    const main = $('#main'); if (!main || !A.me) return;
    let bar = main.querySelector('.tbar'); if (bar) bar.remove();
    const H = window.HAADER_TERMS; if (!H.st) return;
    /* في الشريط العلوي على الحاسب، وأعلى المحتوى حين يُخفى الشريط (الجوال والمظهر القديم) */
    document.querySelectorAll('.tpk').forEach((x) => x.remove());
    const sp = document.querySelector('.tb-sp'), vis = sp && sp.parentNode.offsetParent !== null && sp.parentNode.offsetHeight > 0;
    if (W) { if (vis) sp.insertAdjacentHTML('afterend', pickHtml()); else main.insertAdjacentHTML('afterbegin', pickHtml()); }
    let html = '';
    if (VIEW && H.cur) html = `<div class="tbar view" role="status"><span>تعرض الآن بيانات <b>${esc(label(H.cur))}</b> وحدها، للقراءة فقط.${H.cur.status === 'future' ? ' الفصل قادم، وتُدار شعبه من «شعب الفصل».' : ''}</span><button class="btn s" data-act="term-back">العودة إلى الفصل الحالي</button></div>`;
    else if (!H.st.active && (H.st.years || []).length) html = `<div class="tbar none" role="status"><span>لا يوجد فصل تدريبي نشط الآن، فبيانات الفصول للاطلاع فقط حتى يفعّل مسؤول المنصة فصلاً.</span>${isAdmin() ? '<button class="btn s" data-act="term-go-admin">إدارة الفصول التدريبية</button>' : ''}</div>`;
    else if (isAdmin() && H.active && H.active.ended && A.view !== 'termadmin') html = `<div class="tbar none" role="status"><span>بلغ <b>${esc(label(H.active))}</b> تاريخ نهايته. إغلاقه ينتظر اعتمادك، وإنشاء شعب الفصل التالي متاح.</span><button class="btn s" data-act="term-go-admin">إدارة الفصول التدريبية</button></div>`;
    if (html) main.insertAdjacentHTML('afterbegin', html);
    const side = $('#nav'); if (side) {
      let chip = document.getElementById('termChip');
      if (!chip) { chip = document.createElement('div'); chip.id = 'termChip'; side.parentNode.insertBefore(chip, side); }
      chip.className = 'tchip' + (VIEW ? ' view' : H.cur ? '' : ' none');
      chip.innerHTML = H.cur ? `<small>${VIEW ? 'تستعرض' : 'الفصل الحالي'}</small><b>${esc(label(H.cur))}</b><small>${esc(when(H.cur))}</small>` : '<small>لا يوجد فصل نشط</small>';
      chip.title = 'الأعوام والفصول التدريبية'; chip.dataset.act = 'term-go'; chip.setAttribute('role', 'button'); chip.tabIndex = 0;
    }
  }
  CHG['term-pick'] = (el) => { const v = el.value; if (!W || !v) return; W.setTermView(T.st && v === T.st.active ? null : v); };

  /* ---------- صفحة الأعوام والفصول ---------- */
  const seeCmp = () => !!(A.me && (isAdmin() || A.me.role === 'head' || isViewer()));
  function cell(t) {
    if (!t) return '<td class="tcell empty">—</td>';
    const dates = `<small class="sub">${esc(when(t))}</small>${whenG(t) ? `<small class="sub">${esc(whenG(t))}</small>` : ''}`;
    const H = window.HAADER_TERMS;
    const btn = W && ['closed', 'archived'].includes(t.status) && VIEW !== t.id ? `<button class="btn s" data-act="term-view" data-t="${esc(t.id)}">استعراض للقراءة</button>`
      : VIEW === t.id ? '<small class="sub">تستعرضه الآن</small>' : t.status === 'active' && VIEW ? '<button class="btn s" data-act="term-back">العودة إليه</button>' : '';
    const cur = H.cur && H.cur.id === t.id ? ' cur' : '';
    return `<td class="tcell ${(ST[t.status] || [])[1] || ''}${cur}"><div><b>${esc(t.name)}</b> ${badge(t)}</div>${dates}${t.status === 'future' && t.staged ? `<small class="sub">شعبه المجهزة: ${t.staged}</small>` : ''}<div>${btn}</div></td>`;
  }
  VIEWS.terms = () => {
    if (!T.st && !T.err) { load(); return live() ? '<div class="head"><div><h1>الأعوام والفصول التدريبية</h1><div class="sub">جارٍ التحميل…</div></div></div>' : gate0('الأعوام والفصول التدريبية', '')[0]; }
    const head = `<div class="head"><div><h1>الأعوام والفصول التدريبية</h1><div class="sub">كل عام تدريبي وفصوله وحالة كل فصل. الفصل النشط هو الذي تعمل عليه المنصة، والفصول السابقة تُستعرض للقراءة فقط.</div></div>${isAdmin() ? '<div class="row"><button class="btn p s" data-act="term-go-admin">إدارة الفصول التدريبية</button></div>' : ''}</div>`;
    if (T.err) return head + `<div class="gnote bad">${esc(T.err)} <button class="btn s" data-act="term-reload">إعادة المحاولة</button></div>`;
    const years = T.st.years || [];
    const summer = years.some((y) => y.terms.some((t) => t.seq === 3));
    const legend = `<div class="tlegend"><span class="tbadge ok">نشط</span><span class="tbadge fut">قادم</span><span class="tbadge end">منتهٍ</span><span class="tbadge arc">مؤرشف</span></div>`;
    const tbl = years.length ? `<div class="tw"><table class="tterms"><thead><tr><th>العام التدريبي</th><th>الفصل الأول</th><th>الفصل الثاني</th>${summer ? '<th>الفصل الصيفي</th>' : ''}<th>الحالة</th></tr></thead><tbody>
      ${years.map((y) => { const by = (s) => y.terms.find((t) => t.seq === s); const [ys, yc] = yearState(y); return `<tr><th scope="row">${esc(y.id)}هـ</th>${cell(by(1))}${cell(by(2))}${summer ? cell(by(3)) : ''}<td><span class="tbadge ${yc}">${ys}</span></td></tr>`; }).join('')}
      </tbody></table></div>` : '<div class="gnote info">لم تُنشأ أعوام تدريبية بعد.</div>';
    return `${head}${legend}${tbl}${cmpPanel()}`;
  };
  /* ---------- تقويم الفصل القادم: يظهر في «التقويم التدريبي» قبل بدء الفصل، للاطلاع ---------- */
  const CAL = { t: null, d: {}, err: '' };
  const calTerms = () => (W && !VIEW ? allTerms().filter((t) => t.status === 'future' && t.starts) : []);
  const calNow = VIEWS.calendar;
  VIEWS.calendar = () => {
    const L = calTerms(); if (!L.length) { if (live() && !T.st) load(); return calNow(); }
    if (CAL.t && !L.some((t) => t.id === CAL.t)) CAL.t = null;
    const tab = (id, l) => `<button class="btn s ${(CAL.t || '') === id ? 'p' : ''}" data-act="cal-term" data-t="${esc(id)}" aria-pressed="${(CAL.t || '') === id}">${esc(l)}</button>`;
    const tabs = `<div class="row" role="group" aria-label="تقويم أي فصل" style="margin-bottom:10px">${tab('', window.HAADER_TERMS.active ? label(window.HAADER_TERMS.active) : 'الفصل الحالي')}${L.map((t) => tab(t.id, `${label(t)} (قادم)`)).join('')}</div>`;
    if (!CAL.t) return tabs + calNow();
    const t = termBy(CAL.t), rows = CAL.d[CAL.t], hd = (x) => `<div class="head"><div><h1>التقويم التدريبي</h1><div class="sub">${esc(label(t))}: ${esc(when(t))} (${esc(whenG(t))}). يُعتمد تلقائياً في المنصة عند بدء الفصل.</div></div>${x || ''}</div>`;
    if (!rows) return tabs + hd() + (CAL.err ? `<div class="gnote bad">${esc(CAL.err)} <button class="btn s" data-act="cal-term" data-t="${esc(CAL.t)}">إعادة المحاولة</button></div>` : '<div class="gnote info">جارٍ التحميل…</div>');
    if (!rows.length) return tabs + hd() + '<div class="gnote info">لم يُحفظ تقويم هذا الفصل بعد.</div>';
    const weeks = [...new Set(rows.map((r) => r[3]))], w = weeks.includes(A.calWeek) ? A.calWeek : '';
    // ملخص المناسبات: كل مناسبة ومدتها، دون عطل نهاية الأسبوع
    const ev = []; rows.forEach((r) => { if (!r[4] || r[4] === 'عطلة نهاية الأسبوع') return; const l = ev.find((x) => x.n === r[4]); if (l) l.b = r; else ev.push({ n: r[4], a: r, b: r }); });
    return `${tabs}${hd(`<div class="row"><label class="row">الأسبوع <select id="calW" data-change="cal-week"><option value="">كل الأسابيع</option>${weeks.map((x) => `<option ${x === w ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label></div>`)}
      <section class="panel"><h2>مناسبات الفصل</h2><div class="tw"><table><thead><tr><th>المناسبة</th><th class="n">من</th><th class="n">إلى</th></tr></thead><tbody>${ev.map((x) => `<tr><td>${esc(x.n)}</td><td class="n">${esc(x.a[1])} (${gregText(x.a[0])})</td><td class="n">${esc(x.b[1])} (${gregText(x.b[0])})</td></tr>`).join('')}</tbody></table></div></section>
      <section class="panel"><div class="tw"><table><thead><tr><th class="n">الميلادي</th><th class="n">الهجري</th><th>اليوم</th><th>الأسبوع التدريبي</th><th>المناسبة</th><th class="n">يوم تدريبي</th></tr></thead><tbody>${rows.filter((r) => !w || r[3] === w).map((r) => `<tr><td class="n">${gregText(r[0])}</td><td class="n">${esc(r[1])}</td><td>${esc(r[2])}</td><td>${esc(r[3])}</td><td>${esc(r[4])}</td><td class="n">${r[5] === 'نعم' ? '<span class="chip ok">نعم</span>' : '<span class="chip">لا</span>'}</td></tr>`).join('')}</tbody></table></div></section>`;
  };
  ACT['cal-term'] = async (e) => {
    const t = e.dataset.t; CAL.t = t || null; CAL.err = ''; A.calWeek = ''; render(true);
    if (!t || CAL.d[t]) return;
    try { const r = await W.api('doc_term?term=eq.' + encodeURIComponent(t) + '&col=eq.meta&id=eq.calendar&select=data'); CAL.d[t] = (r && r[0] && r[0].data && r[0].data.rows) || []; } catch (x) { CAL.err = errMsg(x, 'تعذر تحميل التقويم.'); }
    if (A.view === 'calendar') render(true);
  };

  const pc = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
  const pcT = (a, b) => (b ? `${pc(a, b)}%` : '—');
  const CMP = [['courses', 'المقررات'], ['sections', 'الشعب'], ['trainees', 'المتدربون'], ['trainers', 'المدربون'], ['att', 'اكتمال الحضور'], ['gr', 'اكتمال رصد الدرجات'], ['exams', 'الاختبارات'], ['syncs', 'عمليات المزامنة'], ['qr', 'جلسات QR'], ['warnings', 'الإنذارات'], ['dreq', 'طلبات رفع الحرمان']];
  const cmpVal = (r, k) => (k === 'att' ? pcT(r.att_got, r.att_exp) : k === 'gr' ? pcT(r.gr_got, r.gr_exp) : (r[k] ?? '—'));
  const cmpTable = (rows) => `<div class="tw"><table><thead><tr><th>المؤشر</th>${rows.map((r) => `<th class="n">${esc(r.label)}</th>`).join('')}</tr></thead><tbody>
    ${CMP.map(([k, l]) => `<tr><td>${l}</td>${rows.map((r) => `<td class="n">${esc(String(cmpVal(r, k)))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  function cmpPanel() {
    if (!seeCmp()) return '';
    const opts = allTerms().filter((t) => t.status !== 'future' || t.staged), ys = (T.st.years || []).filter((y) => y.terms.some((t) => t.status !== 'future' || t.staged));
    return `<section class="panel"><h2>مقارنة فصلين أو عامين</h2><div class="sub">كل فصل أو عام في عمود مستقل دون دمج. المتدرب المسجل في أكثر من شعبة يُعد مرة واحدة.</div>
      <div class="tpick">${opts.map((t) => `<label class="tck"><input type="checkbox" data-change="term-cmp" value="${esc(t.id)}" ${T.cmpSel.includes(t.id) ? 'checked' : ''}><span>${esc(label(t))}</span></label>`).join('')}${ys.map((y) => `<label class="tck"><input type="checkbox" data-change="term-cmp-y" value="${y.id}" ${T.cmpY.includes(y.id) ? 'checked' : ''}><span>العام التدريبي ${y.id}</span></label>`).join('')}</div>
      <div class="row"><button class="btn s" data-act="term-cmp-go" ${T.cmpSel.length + T.cmpY.length < 2 ? 'disabled' : ''}>قارن</button>${T.cmp ? '<button class="btn s" data-act="term-cmp-x">تصدير Excel</button>' : ''}</div>
      ${T.cmp ? cmpTable(T.cmp) : ''}</section>`;
  }

  /* ---------- لوحة الفصل ---------- */
  const selTerm = () => { const H = window.HAADER_TERMS; return (T.secT && termBy(T.secT)) || H.cur || allTerms()[0] || null; };
  const termSel = (chg) => { const cur = selTerm(); return `<label>الفصل التدريبي <select data-change="${chg}">${allTerms().filter((t) => t.status !== 'future' || t.staged || T.st.manage).map((t) => `<option value="${esc(t.id)}" ${cur && cur.id === t.id ? 'selected' : ''}>${esc(label(t))} (${ST[t.status][0]})</option>`).join('')}</select></label>`; };
  const gate0 = (title, sub) => { const head = `<div class="head"><div><h1>${title}</h1><div class="sub">${sub}</div></div></div>`;
    if (!live()) return [head + '<div class="gnote info">هذه الصفحة من الرابط الرسمي للمنصة، أو من نسخة Claude بحساب صاحبها.</div>'];
    if (T.err) return [head + `<div class="gnote bad">${esc(T.err)} <button class="btn s" data-act="term-reload">إعادة المحاولة</button></div>`];
    if (!T.st) { load(); return [head + '<div class="sub">جارٍ التحميل…</div>']; } return [null, head]; };
  async function need(box, key, fn, args) {
    const b = T[box][key]; if (b && (b.d || b.e || b.busy)) return; T[box][key] = { busy: true };
    try { T[box][key] = { d: await SRV(fn, args) }; } catch (e) { T[box][key] = { e: errMsg(e, 'تعذر التحميل.') }; } render(true);
  }
  const kpi = (v, l, s) => `<div class="tkpi"><b>${v}</b><span>${l}</span>${s ? `<small>${s}</small>` : ''}</div>`;
  const bar = (l, got, exp) => { const p = pc(got, exp); return `<div class="tprog"><div><span>${l}</span><b>${p == null ? '—' : p + '%'}</b></div><div class="tpb" role="progressbar" aria-valuenow="${p || 0}" aria-valuemin="0" aria-valuemax="100" aria-label="${l}"><i style="width:${p || 0}%"></i></div><small>${exp ? `${got} من ${exp}` : 'لا يوجد ما يُرصد بعد'}</small></div>`; };
  VIEWS.termdash = () => {
    const [stop, head] = gate0('لوحة الفصل التدريبي', 'أرقام الفصل المحدد وحده، محسوبة الآن من بياناته.'); if (stop) return stop;
    const t = selTerm(), x = T.dash[t.id]; if (!x) { need('dash', t.id, 'term_dash', { p_term: t.id }); }
    const d = x && x.d;
    const body = x && x.e ? `<div class="gnote bad">${esc(x.e)}</div>` : !d ? '<div class="sub">جارٍ الحساب…</div>' : `
      <section class="panel"><div class="tsum"><div><small>العام التدريبي</small><b>${esc(d.year)}</b></div><div><small>الفصل</small><b>${esc(d.name)}</b></div><div><small>الحالة</small>${badge(t)}</div><div><small>البداية</small><b>${esc(d.starts_h || 'لم تُحدد')}</b><small>${esc(d.starts || '')}</small></div><div><small>النهاية</small><b>${esc(d.ends_h || 'لم تُحدد')}</b><small>${esc(d.ends || '')}</small></div></div></section>
      <div class="tkpis">${kpi(d.courses, 'المقررات')}${kpi(d.sections, 'الشعب')}${kpi(d.trainees, 'المتدربون')}${kpi(d.trainers, 'المدربون')}${kpi(d.exams, 'الاختبارات', 'في توزيع الدرجات')}${kpi(d.syncs, 'عمليات المزامنة')}</div>
      <section class="panel"><div class="tprogs">${bar('اكتمال رصد الدرجات', d.gr_got, d.gr_exp)}${bar('اكتمال الحضور حتى اليوم', d.att_got, d.att_exp)}</div>${d.own ? '<div class="sub">الأرقام لشعبك وحدها.</div>' : ''}</section>`;
    return `${head}<section class="panel"><div class="row">${termSel('term-sel')}<button class="btn s" data-act="term-dash-r">تحديث</button>${d ? '<button class="btn s" data-act="term-rep-x">تقرير الفصل Excel</button>' : ''}</div></section>${body}${cmpPanel()}`;
  };
  CHG['term-sel'] = (el) => { T.secT = el.value; render(true); };
  ACT['term-dash-r'] = () => { T.dash = {}; T.secs = {}; render(true); };
  async function xl(sheets, fname) {
    let X; try { X = await loadXLSX(); } catch (e) { toast('تعذر تحميل مكتبة Excel.'); return; }
    const wb = X.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
    sheets.forEach(([n, aoa, w]) => { const ws = X.utils.aoa_to_sheet(aoa); ws['!cols'] = (w || aoa[0].map(() => 18)).map((c) => ({ wch: c })); X.utils.book_append_sheet(wb, ws, n.slice(0, 31)); });
    save(fname, new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  }
  window.HAADER_XL = xl;
  ACT['term-cmp-x'] = () => xl([['المقارنة', [['المؤشر'].concat(T.cmp.map((r) => r.label))].concat(CMP.map(([k, l]) => [l].concat(T.cmp.map((r) => cmpVal(r, k))))), [26].concat(T.cmp.map(() => 26))]], 'مقارنة الفصول التدريبية.xlsx');
  ACT['term-rep-x'] = async () => {
    const t = selTerm(), d = (T.dash[t.id] || {}).d; if (!d) return;
    try {
      const L = await SRV('term_sections', { p_term: t.id });
      const sum = [['البيان', 'القيمة'], ['العام التدريبي', d.year], ['الفصل التدريبي', d.name], ['معرّف الفصل', d.term], ['الحالة', ST[d.status][0]], ['تاريخ البداية', `${d.starts_h || ''} (${d.starts || ''})`], ['تاريخ النهاية', `${d.ends_h || ''} (${d.ends || ''})`]].concat(CMP.map(([k, l]) => [l, cmpVal(d, k)]));
      xl([['ملخص الفصل', sum, [26, 34]], ['الشعب', [['رقم الشعبة', 'رمز المقرر', 'المقرر', 'النوع', 'المدرب', 'المتدربون', 'المحاضرات', 'الحالة']].concat(L.map((s) => [s.crn, s.code || '', s.course, s.kind, s.trainerName || '', s.n, s.dates, s.state])), [12, 14, 30, 12, 30, 11, 11, 10]]], `تقرير ${label(t)}.xlsx`);
    } catch (e) { toast(errMsg(e, 'تعذر إعداد التقرير.')); }
  };

  /* ---------- شعب الفصل ---------- */
  VIEWS.termsecs = () => {
    const [stop, head] = gate0('شعب الفصل', 'شعب كل فصل مستقلة بمقرراتها ومتدربيها ومدربيها. لا ينتقل من فصل إلى آخر شيء تلقائياً.'); if (stop) return stop;
    const t = selTerm(), x = T.secs[t.id]; if (!x) need('secs', t.id, 'term_sections', { p_term: t.id });
    const can = T.st.manage && ['active', 'future'].includes(t.status), L = (x && x.d) || [], prev = t.prev ? termBy(t.prev) : null;
    const why = t.status === 'future' && !t.open ? `<div class="gnote warn">يُتاح إنشاء شعب ${esc(label(t))} بعد نهاية ${esc(prev ? label(prev) : 'الفصل السابق')}${prev && prev.ends_h ? ` في ${esc(prev.ends_h)}هـ (${esc(prev.ends)})` : ''}.${T.st.admin ? ' يمكنك إتاحته مبكراً من «إدارة الفصول التدريبية» ← «تعديل».' : ''}</div>` : '';
    return `${head}<section class="panel"><div class="row">${termSel('term-sel')}${badge(t)}${can && t.open ? '<button class="btn p s" data-act="ts-new">إضافة شعبة</button>' : ''}<button class="btn s" data-act="term-dash-r">تحديث</button></div></section>${why}
      ${x && x.e ? `<div class="gnote bad">${esc(x.e)}</div>` : !x || x.busy ? '<div class="sub">جارٍ التحميل…</div>' : `<section class="panel"><h2>${L.length} شعبة</h2>${L.length ? `<div class="tw"><table><thead><tr><th class="n">الشعبة</th><th>المقرر</th><th>النوع</th><th>المدرب</th><th class="n">المتدربون</th><th class="n">المحاضرات</th><th>توزيع الدرجات</th><th>الحالة</th>${can ? '<th>الإجراءات</th>' : ''}</tr></thead><tbody>
      ${L.map((s) => `<tr><td class="n"><b>${esc(s.crn)}</b></td><td>${esc(s.course || '')}<br><small class="sub">${esc(s.code || 'بلا رمز')}</small></td><td>${esc(s.kind || '')}</td><td>${esc(s.trainerName || '—')}</td><td class="n">${s.n}</td><td class="n">${s.dates}</td><td>${s.grades ? 'موجود' : '<small class="sub">لا يوجد</small>'}</td><td><span class="tbadge ${s.state === 'مغلقة' ? 'arc' : 'ok'}">${esc(s.state)}</span></td>${can ? `<td class="tacts"><button class="btn s" data-act="ts-edit" data-c="${esc(s.crn)}">تعديل</button> <button class="btn s" data-act="ts-state" data-c="${esc(s.crn)}" data-s="${s.state === 'مغلقة' ? 'نشطة' : 'مغلقة'}">${s.state === 'مغلقة' ? 'إعادة فتح' : 'إغلاق'}</button></td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<div class="sub">لا توجد شعب في هذا الفصل بعد.</div>'}</section>`}`;
  };
  const TRN = () => Object.values((A.raw && A.raw.accounts) || {}).filter((a) => a && a.active !== false && ['trainer', 'admin'].includes(a.role)).sort((a, b) => String(a.name).localeCompare(b.name, 'ar'));
  const DAYN = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'];
  const parseRows = (txt) => String(txt || '').split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => { const w = l.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)), m = w.match(/\d{6,12}/); return { id: m ? m[0] : '', name: w.replace(m ? m[0] : '', '').replace(/^[\s\d.\-،,;|\t]+|[\s،,;|\t]+$/g, '').replace(/\s+/g, ' ') }; });
  async function secForm(s) {
    const t = selTerm(); T.form = { t: t.id, edit: !!s };
    let src = []; for (const x of allTerms().filter((y) => y.status !== 'future')) { try { (await SRV('term_sections', { p_term: x.id })).filter((z) => z.grades).forEach((z) => src.push([x.id, z.crn, `${z.course} ${z.crn}، ${label(x)}`])); } catch (e) { /* */ } }
    const m = (s && s.meets) || [], ml = (i) => { const q = m[i] || {}; return `<div class="row rw"><label>يوم المحاضرة ${i + 1}<select class="tsD"><option value="">${i ? 'لا يوجد' : 'غير محدد'}</option>${DAYN.map((d) => `<option ${q.day === d ? 'selected' : ''}>${d}</option>`).join('')}</select></label><label>وقت البداية<input type="time" class="tsT" value="${esc(q.start || '')}"></label><label>المدة بالدقائق<input type="number" class="tsM" min="30" max="300" value="${esc(q.dur || 100)}"></label></div>`; };
    modal(`<h2>${s ? `تعديل الشعبة ${esc(s.crn)}` : 'إضافة شعبة'} في ${esc(label(t))}</h2>
      <div class="row rw"><label>العام التدريبي<input type="text" value="${t.yid}" disabled></label><label>الفصل التدريبي<input type="text" value="${esc(t.name)}" disabled></label><label>رقم الشعبة<input type="text" id="tsC" inputmode="numeric" maxlength="5" dir="ltr" value="${esc(s ? s.crn : '')}" ${s ? 'disabled' : ''}></label></div>
      <div class="row rw"><label>رمز المقرر<input type="text" id="tsK" value="${esc((s && s.code) || '')}" placeholder="شبكا 121"></label><label>اسم المقرر<input type="text" id="tsN" value="${esc((s && s.course) || '')}"></label></div>
      <div class="row rw"><label>المدرب<select id="tsR"><option value="">اختر المدرب</option>${TRN().map((a) => `<option value="${esc(a.id)}" ${s && s.trainer === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label><label>نوع التدريب<select id="tsY">${['نظري', 'عملي', 'كلاهما'].map((k) => `<option ${s && s.kind === k ? 'selected' : ''}>${k}</option>`).join('')}</select></label><label>حالة الشعبة<select id="tsS">${['نشطة', 'مغلقة'].map((k) => `<option ${s && s.state === k ? 'selected' : ''}>${k}</option>`).join('')}</select></label></div>
      ${ml(0)}${ml(1)}
      <label>قائمة المتدربين: كل متدرب في سطر، رقمه التدريبي ثم اسمه. يمكن لصقها من Excel.<textarea id="tsL" rows="8" data-input="ts-count" placeholder="446000001  اسم المتدرب">${esc(((s && s.rows) || []).map((r) => `${r.id}\t${r.name}`).join('\n'))}</textarea></label>
      <div class="sub">عدد المتدربين: <b id="tsQ">${((s && s.rows) || []).length}</b></div>
      ${s && s.grades ? '' : `<label>توزيع الدرجات<select id="tsG"><option value="">يُضاف لاحقاً من «إعدادات توزيع الدرجات»</option>${src.map((x) => `<option value="${esc(x[0] + '|' + x[1])}">نسخ المكوّنات والحدود من: ${esc(x[2])}</option>`).join('')}</select></label>`}
      <div class="row"><button class="btn p" data-act="ts-save">${s ? 'حفظ التعديل' : 'إنشاء الشعبة'}</button><button class="btn" data-act="modal-close">إلغاء</button></div>`, 'wide');
    const ta = $('#tsL'); if (ta) ta.addEventListener('input', () => { $('#tsQ').textContent = parseRows(ta.value).filter((r) => r.id).length; });
  }
  ACT['ts-new'] = () => secForm(null);
  ACT['ts-edit'] = (e) => { const t = selTerm(); secForm((T.secs[t.id].d || []).find((x) => x.crn === e.dataset.c)); };
  ACT['ts-state'] = async (e) => { const t = selTerm(); try { T.secs[t.id] = { d: await SRV('term_section_state', { p_term: t.id, p_crn: e.dataset.c, p_state: e.dataset.s }) }; render(true); toast(`الشعبة ${e.dataset.c} الآن ${e.dataset.s}.`); if (t.status === 'active' && W) W.bump('sections'); } catch (x) { toast(errMsg(x, 'تعذر تغيير الحالة.')); } };
  ACT['ts-save'] = async () => {
    const v = (id) => (($('#' + id) || {}).value || '').trim(), g = v('tsG').split('|');
    const D = [...document.querySelectorAll('.tsD')], TT = [...document.querySelectorAll('.tsT')], M = [...document.querySelectorAll('.tsM')];
    const meets = D.map((d, i) => ({ day: d.value, start: TT[i].value || '08:00', dur: +M[i].value || 100 })).filter((x) => x.day);
    const p = { crn: v('tsC'), code: v('tsK'), course: v('tsN'), trainer: v('tsR'), kind: v('tsY'), state: v('tsS'), meets, rows: parseRows(v('tsL')), edit: T.form.edit, dist: g[1] ? { term: g[0], crn: g[1] } : null };
    if (!/^\d{5}$/.test(p.crn)) { toast('رقم الشعبة 5 أرقام.'); return; } if (!p.code || !p.course) { toast('اكتب رمز المقرر واسمه.'); return; } if (!p.trainer) { toast('اختر المدرب.'); return; }
    modalBusy(true, 'جارٍ الحفظ…');
    try {
      const r = await SRV('term_section_save', { p_term: T.form.t, p }); T.secs = {}; T.dash = {}; closeModal(); await load(true); if (W) ['sections', 'gsec', 'marks', 'notes'].forEach((c) => W.bump(c));
      if ((r.bad || []).length) modal(`<h2>حُفظت الشعبة ${esc(r.crn)} بعدد ${r.trainees} متدرباً</h2><div class="sub">راجع هذه الأسطر:</div><div class="tw"><table><thead><tr><th>الرقم</th><th>الاسم</th><th>الملاحظة</th></tr></thead><tbody>${r.bad.map((b) => `<tr><td class="n">${esc(b.id)}</td><td>${esc(b.name)}</td><td>${b.warn ? '' : '<b>لم يُضف: </b>'}${esc(b.msg)}</td></tr>`).join('')}</tbody></table></div><div class="row"><button class="btn p" data-act="modal-close">تم</button></div>`);
      else toast(`حُفظت الشعبة ${r.crn}: ${r.trainees} متدرباً و${r.dates} محاضرة.`);
    } catch (e) { modalBusy(false); toast(errMsg(e, 'تعذر حفظ الشعبة.')); }
  };

  /* ---------- البحث في الأرشيف ---------- */
  VIEWS.termfind = () => {
    const [stop, head] = gate0('أرشيف الفصول السابقة', 'ابحث في كل الفصول بالاسم أو الرقم التدريبي أو رقم الشعبة أو المقرر. كل نتيجة تحمل فصلها.'); if (stop) return stop;
    const f = T.find || {}, R = f.rows;
    const past = allTerms().filter((t) => t.status !== 'future');
    return `${head}<section class="panel"><div class="row"><label>البحث<input type="search" id="tfQ" value="${esc(f.q || '')}" placeholder="اسم أو رقم تدريبي أو شعبة"></label><label>الفصل<select id="tfT"><option value="">كل الفصول</option>${past.map((t) => `<option value="${esc(t.id)}" ${f.t === t.id ? 'selected' : ''}>${esc(label(t))}</option>`).join('')}</select></label><button class="btn p s" data-act="tf-go">بحث</button>${R && R.length ? '<button class="btn s" data-act="tf-x">تصدير Excel</button>' : ''}</div></section>
      ${f.e ? `<div class="gnote bad">${esc(f.e)}</div>` : R ? `<section class="panel"><h2>${R.length}${R.length === 300 ? ' (أول 300)' : ''} نتيجة</h2>${R.length ? `<div class="tw"><table><thead><tr><th>الفصل</th><th class="n">الشعبة</th><th>المقرر</th><th>المدرب</th><th class="n">الرقم التدريبي</th><th>المتدرب</th><th class="n">الغياب</th><th class="n">المرصود</th><th>الدرجات</th><th></th></tr></thead><tbody>${R.map((r) => `<tr><td>${esc(r.termName)}<br><small class="sub">${ST[r.status][0]}</small></td><td class="n">${esc(r.crn)}</td><td>${esc(r.course)}<br><small class="sub">${esc(r.kind || '')}</small></td><td>${esc(r.trainer || '')}</td><td class="n">${esc(r.id)}</td><td>${esc(r.name)}</td><td class="n">${r.abs}</td><td class="n">${r.att}</td><td><small dir="ltr">${Object.entries(r.grades || {}).filter(([, v]) => v != null).map(([k, v]) => `${esc(k)}: ${esc(v)}`).join(' • ') || '—'}</small></td><td>${isAdmin() && ['closed', 'archived'].includes(r.status) ? `<button class="btn s" data-act="tx-open" data-t="${esc(r.term)}" data-c="${esc(r.crn)}" data-i="${esc(r.id)}" data-n="${esc(r.name)}">تصحيح موثق</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="sub">لا نتائج. جرّب جزءاً من الاسم أو الرقم.</div>'}</section>` : ''}`;
  };
  ACT['tf-go'] = async () => { const q = (($('#tfQ') || {}).value || '').trim(), t = ($('#tfT') || {}).value || ''; if (q.length < 2) { toast('اكتب حرفين على الأقل.'); return; } try { T.find = { q, t, rows: await SRV('term_search', { p_q: q, p_term: t || null }) }; } catch (e) { T.find = { q, t, e: errMsg(e, 'تعذر البحث.') }; } render(true); };
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target && ev.target.id === 'tfQ') { ev.preventDefault(); ACT['tf-go'](); } });
  ACT['tf-x'] = () => xl([['نتائج الأرشيف', [['الفصل', 'الحالة', 'الشعبة', 'المقرر', 'المدرب', 'الرقم التدريبي', 'المتدرب', 'الغياب', 'المرصود', 'الدرجات']].concat(T.find.rows.map((r) => [r.termName, ST[r.status][0], r.crn, r.course, r.trainer || '', r.id, r.name, r.abs, r.att, Object.entries(r.grades || {}).filter(([, v]) => v != null).map(([k, v]) => `${k}: ${v}`).join('، ')])), [28, 10, 10, 28, 28, 14, 32, 9, 9, 30]]], 'بحث أرشيف الفصول.xlsx');
  /* التصحيح الموثق: خانة واحدة في فصل سابق، لمسؤول المنصة وبسبب مكتوب، وتُحفظ القيمة السابقة في السجل */
  ACT['tx-open'] = (e) => { T.fix = { p_term: e.dataset.t, p_crn: e.dataset.c, p_tid: e.dataset.i }; modal(`<h2>تصحيح في ${esc(label(termBy(e.dataset.t)))}</h2><div class="sub">${esc(e.dataset.n)}، الشعبة ${esc(e.dataset.c)}. يُسجَّل اسمك والقيمة السابقة والسبب.</div>
    <div class="row rw"><label>نوع التصحيح<select id="txK"><option value="mark">حضور أو غياب</option><option value="grade">درجة مكوّن</option><option value="note">ملاحظة تاريخ</option></select></label><label>التاريخ الهجري أو رمز المكوّن<input type="text" id="txY" dir="ltr" placeholder="17/03/1448 أو LAB2"></label><label>القيمة الجديدة<input type="text" id="txV" placeholder="ح، غ، س، م5 أو درجة"></label></div>
    <label>سبب التصحيح<input type="text" id="txR"></label><div class="row"><button class="btn p" data-act="tx-ok">حفظ التصحيح</button><button class="btn" data-act="modal-close">إلغاء</button></div>`); };
  ACT['tx-ok'] = async () => {
    const v = (id) => (($('#' + id) || {}).value || '').trim(), k = v('txK'); let key = v('txY').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)); const m = key.match(/^(\d{1,2})\/(\d{1,2})\/(1\d{3})$/);
    if (k !== 'grade') { if (!m) { toast('اكتب التاريخ الهجري هكذا: 17/03/1448.'); return; } key = 'd' + m[3] + m[2].padStart(2, '0') + m[1].padStart(2, '0'); } else key = key.toUpperCase();
    modalBusy(true, 'جارٍ الحفظ…');
    try { const r = await SRV('term_fix', Object.assign({ p_kind: k, p_key: key, p_val: v('txV'), p_reason: v('txR') }, T.fix)); closeModal(); toast(`حُفظ التصحيح. القيمة السابقة: ${r.old ?? 'فارغة'}.`); if (T.find && T.find.q) ACT['tf-go'](); } catch (e) { modalBusy(false); toast(errMsg(e, 'تعذر حفظ التصحيح.')); }
  };

  /* ---------- مركز إدارة الفصول التدريبية ---------- */
  VIEWS.termadmin = () => {
    const head = `<div class="head"><div><h1>إدارة الفصول التدريبية</h1><div class="sub">لمسؤول المنصة وحده. كل عملية تُسجَّل، وتغيير الفصل النشط ينقل بياناته كاملة ويتحقق من أعدادها قبل أن يكتمل.</div></div></div>`;
    if (!isAdmin()) return head + '<div class="gnote bad">هذه الصفحة لمسؤول المنصة وحده.</div>';
    if (VIEW) return head + '<div class="gnote warn">أنت تستعرض فصلاً غير الفصل الحالي. عد إلى الفصل الحالي لإدارة الفصول.</div>';
    if (!T.st && !T.err) { load(); return head + '<div class="sub">جارٍ التحميل…</div>'; }
    if (T.err) return head + `<div class="gnote bad">${esc(T.err)}</div>`;
    const add = `<section class="panel"><h2>إضافة عام تدريبي</h2><div class="sub">يُنشأ العام بفصليه الأول والثاني بحالة «قادم». لا حد لعدد الأعوام.</div>
      <div class="row"><label>العام الهجري <input type="number" id="tyY" min="1400" max="1600" value="${Math.max(1447, ...(T.st.years || []).map((y) => y.id)) + 1}"></label><button class="btn p s" data-act="term-year-add">إضافة العام</button></div></section>`;
    const rows = (T.st.years || []).map((y) => `<tr class="tyear"><th colspan="5">العام التدريبي ${esc(y.id)} ${y.terms.some((t) => t.seq === 3) ? '' : `<button class="btn s" data-act="term-summer" data-y="${y.id}">إضافة فصل صيفي</button>`}</th></tr>
      ${y.terms.map((t) => { const x = Object.assign({ year: y.label }, t); return `<tr><td><b>${esc(t.name)}</b><br><small class="sub">المعرّف ${esc(t.id)}، رقم الفصل ${t.seq}${t.status === 'active' ? '، الافتراضي عند الدخول' : ''}</small></td><td>${badge(x)}</td><td>${esc(when(t))}<br><small class="sub">${esc(whenG(t))}</small></td><td class="n">${t.status === 'future' ? (t.staged || 0) : '—'}</td><td class="tacts">${acts(x)}</td></tr>`; }).join('')}`).join('');
    const tbl = `<section class="panel"><h2>الأعوام والفصول</h2><div class="tw"><table><thead><tr><th>الفصل</th><th>الحالة</th><th>البداية والنهاية</th><th class="n">شعب مجهزة</th><th>الإجراءات</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
    const log = `<section class="panel"><h2>سجل العمليات</h2>${T.log ? (T.log.length ? `<div class="tw"><table><thead><tr><th>الوقت</th><th>الفصل</th><th>العملية</th><th>التفاصيل</th></tr></thead><tbody>${T.log.map((l) => `<tr><td class="n">${esc(fmt(l.at))}</td><td>${esc(l.term || '—')}</td><td>${esc(ACTN[l.action] || l.action)}</td><td><small>${esc(logDetail(l))}</small></td></tr>`).join('')}</tbody></table></div>` : '<div class="sub">لا عمليات بعد.</div>') : '<button class="btn s" data-act="term-log">عرض السجل</button>'}</section>`;
    const bk = T.bk;
    const KIND = { weekly: 'أسبوعية تلقائية', manual: 'يدوية', before_term_change: 'قبل تغيير الفصل', initial: 'أولى', publish: 'قبل النشر' };
    const kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' م.ب' : Math.max(1, Math.round(n / 1024)) + ' ك.ب');
    const backup = `<section class="panel"><h2>النسخ الاحتياطية</h2><div class="sub">تؤخذ نسخة كاملة من القاعدة تلقائياً نهاية كل أسبوع تدريبي (الخميس 11 مساءً) ما دام هناك فصل نشط، وقبل كل تفعيل أو إغلاق لفصل. تبقى كل نسخ الفصل الحالي والسابق، ولكل فصل أقدم آخر نسخة منه، والنسخ اليدوية لا تُحذف.</div>
      ${bk ? `<div class="row">${bk.schedule ? '<span class="tbadge ok">الجدولة الأسبوعية تعمل</span>' : '<span class="tbadge warn">الجدولة الأسبوعية غير مفعلة</span>'}<span class="sub">${bk.count} نسخة، ${kb(bk.total_bytes || 0)}${bk.last_run ? '، آخر تشغيل أسبوعي ' + esc(fmt(bk.last_run.at)) : ''}</span><button class="btn s p" data-act="term-bk-now">نسخة احتياطية الآن</button></div>
        ${(bk.items || []).length ? `<div class="tw"><table><thead><tr><th>الوقت</th><th>النوع</th><th>الفصل</th><th class="n">الأسبوع</th><th class="n">السجلات</th><th class="n">الحجم</th><th>التحقق من الاستعادة</th></tr></thead><tbody>${bk.items.map((b) => `<tr><td class="n">${esc(fmt(b.taken_at))}</td><td>${esc(KIND[b.kind] || b.kind)}${b.note ? '<br><small class="sub">' + esc(b.note) + '</small>' : ''}</td><td>${esc(b.term || '—')}</td><td class="n">${b.week || '—'}</td><td class="n">${b.total_rows}</td><td class="n">${kb(b.bytes || 0)}</td><td>${b.verify ? `<span class="tbadge ${b.verify.ok ? 'ok' : 'warn'}">${b.verify.ok ? 'سليمة' : 'تحتاج مراجعة'}</span><br><small class="sub">${esc(fmt(b.verified_at))}</small>` : `<button class="btn s" data-act="term-bk-v" data-i="${b.id}">تحقق الآن</button>`}</td></tr>`).join('')}</tbody></table></div>` : '<div class="sub">لا نسخ بعد.</div>'}`
        : '<button class="btn s" data-act="term-bk">عرض النسخ الاحتياطية</button>'}</section>`;
    const mg = T.mgr, mgr = `<section class="panel"><h2>مدير التدريب</h2><div class="sub">صلاحية إنشاء شعب الفصل الحالي والقادم وتعديلها وإسناد المتدربين إليها. لا تشمل الأعوام والفصول ولا الفصول السابقة.</div>${mg ? `<div class="tpick">${mg.map((u) => `<label class="tck"><input type="checkbox" data-change="term-mgr" value="${esc(u.id)}" ${u.on ? 'checked' : ''}><span>${esc(u.name)}، ${u.role === 'head' ? 'رئيس القسم' : 'مدرب'}</span></label>`).join('') || '<span class="sub">لا توجد حسابات مدربين أو رئيس قسم غير حسابك.</span>'}</div>` : '<button class="btn s" data-act="term-mgr-l">عرض الحسابات</button>'}</section>`;
    return head + tbl + add + mgr + backup + log;
  };
  ACT['term-bk'] = async () => { try { T.bk = await SRV('backup_list', { p_limit: 60 }); render(true); } catch (e) { toast(errMsg(e, 'تعذر تحميل النسخ الاحتياطية.')); } };
  ACT['term-bk-now'] = async () => { toast('جارٍ أخذ نسخة احتياطية…'); try { T.bk = await SRV('backup_now', { p_note: null }); render(true); toast('أُخذت نسخة احتياطية كاملة.'); } catch (e) { toast(errMsg(e, 'تعذر أخذ النسخة الاحتياطية.')); } };
  ACT['term-bk-v'] = async (e) => { toast('جارٍ التحقق باستعادة النسخة في جداول مؤقتة…'); try { const r = await SRV('backup_verify', { p_id: +e.dataset.i }); T.bk = await SRV('backup_list', { p_limit: 60 }); render(true); toast(r.ok ? `النسخة سليمة: استُعيد ${r.rows} سجلاً من ${r.tables} جدولاً وطابقت البصمة.` : 'لم تطابق النسخة سجلها. راجع التفاصيل في السجل.'); } catch (x) { toast(errMsg(x, 'تعذر التحقق من النسخة.')); } };
  ACT['term-mgr-l'] = async () => { try { T.mgr = await SRV('term_managers'); render(true); } catch (e) { toast(errMsg(e, 'تعذر تحميل الحسابات.')); } };
  CHG['term-mgr'] = async (el) => { try { T.mgr = await SRV('term_manager_set', { p_legacy: el.value, p_on: el.checked }); toast('حُفظت الصلاحية.'); } catch (e) { toast(errMsg(e, 'تعذر الحفظ.')); } render(true); };
  const ACTN = { section_add: 'إضافة شعبة', section_edit: 'تعديل شعبة', section_state: 'حالة شعبة', manager_on: 'منح صلاحية مدير التدريب', manager_off: 'سحب صلاحية مدير التدريب', fix: 'تصحيح موثق', backup_verify: 'تحقق من نسخة', restore: 'استعادة من نسخة', init: 'بدء النظام', year_add: 'إضافة عام', summer_add: 'إضافة فصل صيفي', update: 'تعديل', activate: 'تفعيل', reopen: 'إعادة فتح', close: 'إغلاق', archive: 'أرشفة', prepare: 'تجهيز بالنسخ', unprepare: 'إلغاء التجهيز', backup: 'نسخة احتياطية يدوية' };
  const fmt = (iso) => { try { return new Date(iso).toLocaleString('ar-SA-u-nu-latn', { timeZone: 'Asia/Riyadh', dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return iso; } };
  const logDetail = (l) => { const d = l.detail || {}; const p = []; if (d.from) p.push('من ' + d.from); if (d.moved_out != null) p.push('حُفظ ' + d.moved_out + ' سجل'); if (d.moved_in != null) p.push('نُقل ' + d.moved_in + ' سجل'); if (d.sections != null) p.push(d.sections + ' شعبة'); if (d.crn) p.push('الشعبة ' + d.crn); if (d.trainees != null) p.push(d.trainees + ' متدرباً'); if (d.state) p.push(d.state); if (d.name) p.push(d.name); if (d.ends_h) p.push('النهاية ' + d.ends_h); if (d.snap) p.push('النسخة ' + d.snap); if (d.key) p.push(`${d.trainee} ${d.key}: ${d.old ?? 'فارغ'} ← ${d.new}`); if (d.reason) p.push('السبب: ' + d.reason); if (d.year) p.push(String(d.year)); if (d.note) p.push(d.note); return p.join('، '); };
  function acts(t) {
    const b = (a, txt, cls) => `<button class="btn s ${cls || ''}" data-act="${a}" data-t="${esc(t.id)}">${txt}</button>`;
    const o = [];
    if (t.status !== 'archived') o.push(b('term-edit', 'تعديل'));
    if (t.status === 'future') { o.push(b('term-prep', 'تجهيز بنسخ الشعب')); if (t.staged) o.push(b('term-unprep', 'إلغاء التجهيز')); const pv = t.prev && termBy(t.prev); if (!pv || pv.status !== 'future') o.push(b('term-act', 'تفعيل', 'p')); }
    if (t.status === 'active') o.push(b('term-close', 'اعتماد الإغلاق'));
    if (['active', 'future'].includes(t.status)) o.push(b('term-secs', 'الشعب'));
    if (t.status === 'closed') { o.push(b('term-act', 'إعادة فتح')); o.push(b('term-archive', 'أرشفة')); }
    if (!W) return o.filter((x) => !/term-(act|close|archive|prep|unprep)"/.test(x)).join(' ') + '<br><small class="sub">التفعيل والإغلاق من الرابط</small>';   // نقل بيانات الفصول من الرابط الرسمي وحده
    return o.join(' ');
  }
  async function run(fn, args, ok, reload) {
    modalBusy(true, 'جارٍ التنفيذ…');
    try { T.st = await SRV(fn, args); T.log = null; T.secs = {}; T.dash = {}; closeModal(); toast(ok); if (reload && W) { setTimeout(() => location.reload(), 900); return; } await load(true); }
    catch (e) { modalBusy(false); toast(errMsg(e, 'تعذر تنفيذ العملية.')); }
  }

  ACT['term-go'] = () => go('terms');
  ACT['term-go-admin'] = () => go('termadmin');
  ACT['term-reload'] = () => { T.st = null; T.err = ''; load(true); };
  ACT['term-view'] = (e) => { if (W) W.setTermView(e.dataset.t); };
  ACT['term-back'] = () => { if (W) W.setTermView(null); };
  ACT['term-log'] = async () => { try { T.log = await SRV('term_log_list', { p_limit: 200 }); render(true); } catch (e) { toast(errMsg(e, 'تعذر تحميل السجل.')); } };
  CHG['term-cmp-y'] = () => { T.cmpY = [...document.querySelectorAll('[data-change="term-cmp-y"]:checked')].map((x) => +x.value); T.cmp = null; render(true); };
  CHG['term-cmp'] = (el) => { T.cmpSel = [...document.querySelectorAll('[data-change="term-cmp"]:checked')].map((x) => x.value); T.cmp = null; render(true); };
  ACT['term-cmp-go'] = async () => { try { T.cmp = await SRV('term_compare2', { p_terms: T.cmpSel, p_years: T.cmpY }); render(true); } catch (e) { toast(errMsg(e, 'تعذرت المقارنة.')); } };
  ['term-go', 'term-go-admin', 'term-reload', 'term-view', 'term-back', 'term-cmp-go', 'term-cmp-x', 'term-dash-r', 'term-rep-x', 'tf-go', 'tf-x', 'modal-close'].forEach((a) => VIEW_ACTS.add(a));
  ['term-cmp', 'term-cmp-y', 'term-sel', 'term-pick'].forEach((a) => VIEW_CHG.add(a));

  ACT['term-year-add'] = () => { const y = +($('#tyY') || {}).value; if (!(y >= 1400 && y <= 1600)) { toast('اكتب سنة هجرية صحيحة، مثل 1451.'); return; } run('term_year_add', { p_year: y }, `أُضيف العام التدريبي ${y}.`); };
  ACT['term-summer'] = (e) => { const y = +e.dataset.y; modal(`<h2>إضافة فصل صيفي للعام ${y}</h2><div class="row"><button class="btn p" data-act="term-summer-ok" data-y="${y}">إضافة</button><button class="btn" data-act="modal-close">إلغاء</button></div>`); };
  ACT['term-summer-ok'] = (e) => run('term_summer_add', { p_year: +e.dataset.y }, 'أُضيف الفصل الصيفي.');
  ACT['term-edit'] = (e) => {
    const t = termBy(e.dataset.t); if (!t) return;
    modal(`<h2>تعديل ${esc(label(t))}</h2>
      <div class="row rw"><label>العام التدريبي<input type="text" value="${t.yid}" disabled></label><label>رقم الفصل<input type="text" value="${t.seq}" disabled></label><label>الحالة<input type="text" value="${ST[t.status][0]}" disabled></label></div>
      <div class="row rw"><label>اسم الفصل<input type="text" id="teN" value="${esc(t.name)}"></label></div>
      <div class="row rw"><label>تاريخ البداية بالهجري<input type="text" id="teSH" dir="ltr" inputmode="numeric" placeholder="09/08/1448" value="${esc(t.starts_h || '')}"></label><label>تاريخ النهاية بالهجري<input type="text" id="teEH" dir="ltr" inputmode="numeric" placeholder="29/07/1448" value="${esc(t.ends_h || '')}"></label></div>
      <div class="row rw"><label>تاريخ البداية بالميلادي<input type="date" id="teS" value="${esc(t.starts || '')}"></label><label>تاريخ النهاية بالميلادي<input type="date" id="teE" value="${esc(t.ends || '')}"></label></div>
      <div class="sub">يكفي أحد التاريخين: المكتوب بالهجري هو المعتمد، ويُحسب الميلادي منه بتقويم المنصة.${t.status === 'future' ? ' عند تحديد التاريخين يُبنى تقويم الفصل، وتُحدَّد الإجازات بعد تفعيله.' : ''}</div>
      ${t.status === 'future' ? `<label class="tck"><input type="checkbox" id="teO2" ${t.open_early ? 'checked' : ''}><span>إتاحة إنشاء شعب هذا الفصل قبل نهاية الفصل السابق</span></label>` : ''}
      <div class="row rw"><label>ملاحظة<input type="text" id="teO" value="${esc(t.note || '')}"></label></div>
      <div class="sub">الفصل الافتراضي عند الدخول هو الفصل النشط دائماً${t.status === 'active' ? '، وهو هذا الفصل' : ''}.</div>
      <div class="row"><button class="btn p" data-act="term-edit-ok" data-t="${esc(t.id)}">حفظ</button><button class="btn" data-act="modal-close">إلغاء</button></div>`);
    /* تغيير الميلادي يلغي الهجري القديم فيُحسب من جديد */
    [['teS', 'teSH'], ['teE', 'teEH']].forEach(([g, h]) => { const x = $('#' + g); if (x) x.addEventListener('input', () => { $('#' + h).value = ''; }); });
  };
  ACT['term-edit-ok'] = (e) => { const v = (id) => ($('#' + id) || {}).value || null, o = $('#teO2'); run('term_save', { p_term: e.dataset.t, p: Object.assign({ name: v('teN'), starts_h: v('teSH'), ends_h: v('teEH'), starts: v('teS'), ends: v('teE'), note: v('teO') }, o ? { open_early: o.checked } : {}) }, 'حُفظ الفصل.'); };

  /* التفعيل والإغلاق: تأكيد بكتابة رمز الفصل، لأن العملية تغيّر ما يعمل عليه الجميع */
  function confirmBox(t, title, body, act, needReason) {
    modal(`<h2>${title}</h2>${body}
      ${needReason ? '<div class="row rw"><label>السبب (مطلوب) <input type="text" id="tcR"></label></div>' : '<div class="row rw"><label>ملاحظة (اختيارية) <input type="text" id="tcR"></label></div>'}
      <div class="row rw"><label>للتأكيد اكتب رمز الفصل <b class="n">${esc(t.id)}</b> <input type="text" id="tcC" dir="ltr" autocomplete="off"></label></div>
      <div class="row"><button class="btn p" data-act="${act}" data-t="${esc(t.id)}">تأكيد</button><button class="btn" data-act="modal-close">إلغاء</button></div>`);
  }
  const confirmed = (id, needReason) => {
    if ((($('#tcC') || {}).value || '').trim() !== id) { toast('اكتب رمز الفصل كما هو للتأكيد.'); return null; }
    const r = (($('#tcR') || {}).value || '').trim(); if (needReason && !r) { toast('اكتب السبب.'); return null; }
    return { r };
  };
  ACT['term-secs'] = (e) => { T.secT = e.dataset.t; go('termsecs'); };
  ACT['term-act'] = (e) => {
    const t = termBy(e.dataset.t), a = T.st.active ? termBy(T.st.active) : null; if (!t) return;
    const reopen = t.status === 'closed';
    confirmBox(t, reopen ? `إعادة فتح ${esc(label(t))}` : `تفعيل ${esc(label(t))}`,
      `<div class="gnote warn">${a ? `سيُغلق الفصل الحالي <b>${esc(label(a))}</b> وتُحفظ بياناته كاملة كما هي، وتُستعرض لاحقاً للقراءة. ` : ''}${reopen ? 'ستعود بيانات هذا الفصل المحفوظة إلى المنصة.' : t.staged ? `سيبدأ الفصل بشعبه المجهزة (${t.staged}) وحدها.` : 'سيبدأ الفصل فارغاً من الشعب والتحضير، وتبقى الحسابات والإعدادات كما هي.'} لا تُحذف أي بيانات، وتُلغى العملية كاملة إن اختلف أي عدد.</div>`,
      'term-act-ok', reopen);
  };
  ACT['term-act-ok'] = (e) => { const t = termBy(e.dataset.t); const c = confirmed(t.id, t.status === 'closed'); if (c) run('term_activate', { p_term: t.id, p_reason: c.r || null }, `أصبح ${label(t)} الفصل النشط.`, true); };
  ACT['term-close'] = (e) => {
    const t = termBy(e.dataset.t); if (!t) return;
    confirmBox(t, `إغلاق ${esc(label(t))}`, '<div class="gnote warn">تُحفظ بيانات الفصل كاملة وتصبح للقراءة فقط، ولن يكون في المنصة فصل نشط حتى تفعّل فصلاً آخر، فتتوقف إضافة التحضير والطلبات حتى ذلك الحين.</div>', 'term-close-ok', false);
  };
  ACT['term-close-ok'] = (e) => { const t = termBy(e.dataset.t); const c = confirmed(t.id, false); if (c) run('term_close', { p_term: t.id, p_reason: c.r || null }, `أُغلق ${label(t)}.`, true); };
  ACT['term-archive'] = (e) => {
    const t = termBy(e.dataset.t); if (!t) return;
    confirmBox(t, `أرشفة ${esc(label(t))}`, '<div class="gnote warn">تُحفظ إحصاءات الفصل، ويبقى للاستعراض والتقارير، ولا يمكن إعادة فتحه بعد الأرشفة.</div>', 'term-archive-ok', false);
  };
  ACT['term-archive-ok'] = (e) => { const t = termBy(e.dataset.t); if (confirmed(t.id, false)) run('term_archive', { p_term: t.id }, `أُرشف ${label(t)}.`); };
  ACT['term-unprep'] = (e) => { const t = termBy(e.dataset.t); modal(`<h2>إلغاء تجهيز ${esc(label(t))}</h2><div class="sub">تُحذف الشعب المجهزة لهذا الفصل المستقبلي فقط، ولا يمس ذلك أي فصل آخر.</div><div class="row"><button class="btn p" data-act="term-unprep-ok" data-t="${esc(t.id)}">إلغاء التجهيز</button><button class="btn" data-act="modal-close">رجوع</button></div>`); };
  ACT['term-unprep-ok'] = (e) => run('term_unprepare', { p_term: e.dataset.t }, 'أُلغي التجهيز.');

  /* التجهيز: الشعب من فصل المصدر، ولكل شعبة رقمها الجديد. المتدربون والتحضير والطلبات لا تُنسخ */
  ACT['term-prep'] = (e) => {
    const t = termBy(e.dataset.t); const src = T.st.active ? termBy(T.st.active) : null;
    const secs = Object.values((A.raw && A.raw.sections) || {}).sort((a, b) => (a.order || 0) - (b.order || 0));
    modal(`<h2>تجهيز ${esc(label(t))}</h2>
      <div class="gnote info">تُنسخ من ${src ? `<b>${esc(label(src))}</b>` : 'الفصل النشط'} الشعب المحددة بمقرراتها ومواعيدها ومدربيها، دون متدربين ولا تحضير ولا طلبات ولا درجات. اكتب لكل شعبة رقمها المرجعي في الفصل الجديد، واترك الخانة فارغة لما لا تريد نسخه.</div>
      ${secs.length ? `<div class="tw"><table><thead><tr><th>الشعبة الحالية</th><th>المقرر</th><th>الرقم الجديد</th></tr></thead><tbody>${secs.map((s) => `<tr><td class="n">${esc(s.crn)}</td><td>${esc(s.course || '')} ${esc(s.kind || '')}</td><td><input type="text" class="tpm" data-old="${esc(s.crn)}" dir="ltr" size="10"></td></tr>`).join('')}</tbody></table></div>` : '<div class="sub">لا توجد شعب في الفصل النشط.</div>'}
      <div class="row"><button class="btn p" data-act="term-prep-ok" data-t="${esc(t.id)}" ${src ? `data-from="${esc(src.id)}"` : 'disabled'}>تجهيز</button><button class="btn" data-act="modal-close">إلغاء</button></div>`);
    const b = $('#modal .box'); if (b) b.classList.add('wide');
  };
  ACT['term-prep-ok'] = (e) => {
    const map = {}; document.querySelectorAll('#modal .tpm').forEach((i) => { const v = i.value.trim(); if (v) map[i.dataset.old] = v; });
    if (!Object.keys(map).length) { toast('اكتب رقماً جديداً لشعبة واحدة على الأقل.'); return; }
    run('term_prepare', { p_from: e.dataset.from, p_to: e.dataset.t, p_map: map }, `جُهّز ${Object.keys(map).length} شعبة.`);
  };

  /* ---------- التنسيق ---------- */
  document.head.insertAdjacentHTML('beforeend', `<style>
    .tbadge{display:inline-block;padding:1px 8px;border-radius:999px;font-size:11.5px;font-weight:600;background:#eef1f4;color:#4a5560;white-space:nowrap}
    .tbadge.ok{background:#e3f4e8;color:#17663a}.tbadge.fut{background:#e4eefb;color:#1d4f91}.tbadge.arc{background:#ececec;color:#5f6368}.tbadge.warn{background:#fdecd9;color:#9a4d00}.tbadge.end{background:#e8e6f3;color:#4b3f86}
    .tlegend{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 10px}
    .tterms td.tcell{vertical-align:top;min-width:170px}.tterms td.tcell>div{margin:2px 0}.tterms td.cur{box-shadow:inset 0 0 0 2px #17663a;border-radius:6px}
    .tterms td.tcell.ok{background:rgba(23,102,58,.05)}.tterms td.tcell.fut{background:rgba(29,79,145,.04)}.tterms td.tcell.arc{background:rgba(0,0,0,.03)}.tterms td.tcell.warn{background:rgba(154,77,0,.05)}
    .tbar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:9px 12px;border-radius:10px;margin:0 0 12px;font-size:13.5px}
    .tbar.view{background:#e9eaec;color:#30363b;border:1px solid #cfd3d7}.tbar.none{background:#fdecd9;color:#7a3d00;border:1px solid #f3c99b}
    .tchip{display:flex;flex-direction:column;gap:1px;margin:6px 9px 4px;padding:6px 10px;border-radius:9px;background:rgba(255,255,255,.1);cursor:pointer;line-height:1.35}
    .tchip small{font-size:10.5px;opacity:.75}.tchip b{font-size:12.5px}.tchip.view{background:#e9eaec;color:#30363b}.tchip.none{background:#fdecd9;color:#7a3d00}
    .tpick{gap:12px;flex-wrap:wrap}.tacts .btn{margin:2px 0}.tyear th{background:rgba(0,0,0,.035);text-align:start}
    .tpk{display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:600}.tpk select{max-width:290px;font:inherit;font-weight:700;padding:6px 10px;border-radius:10px;border:1px solid var(--line);background:var(--surface);color:inherit}
    .tpk.view select{border-color:#7a6ad8;box-shadow:0 0 0 2px rgba(122,106,216,.18)}#main>.tpk{margin:0 0 12px;flex-wrap:wrap}#main>.tpk select{max-width:100%;flex:1 1 220px}
    @media (max-width:1150px){.tb-t~.tpk>span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}}
    .tpick{display:flex;gap:8px 18px;flex-wrap:wrap;margin:8px 0}.tck{display:inline-flex!important;flex-direction:row!important;align-items:center;gap:7px;width:auto!important;font-weight:600}.tck input{width:auto!important;margin:0}
    .tkpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px;margin:12px 0}.tkpi{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:14px;display:grid;gap:2px}.tkpi b{font-size:26px;line-height:1.2;font-variant-numeric:tabular-nums}.tkpi span{font-weight:700;font-size:13.5px}.tkpi small{font-size:11.5px;opacity:.75}
    .tsum{display:flex;flex-wrap:wrap;gap:12px 34px}.tsum>div{display:grid;gap:2px;align-content:start;justify-items:start}.tsum small{font-size:12px;opacity:.75}
    .tprogs{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:18px}.tprog>div:first-child{display:flex;justify-content:space-between;font-weight:700}.tpb{height:10px;border-radius:99px;background:color-mix(in srgb,var(--pri) 14%,transparent);overflow:hidden;margin:6px 0 4px}.tpb i{display:block;height:100%;background:var(--pri);border-radius:99px}.tprog small{opacity:.75}
    @media (max-width:860px){.tchip{display:none}}
    @media print{.tbar,.tchip,.tpk{display:none}}
  </style>`);

  /* بعد كل عرض: تحميل الحالة مرة عند الدخول، ورسم الشريط */
  const base = render;
  render = function () {
    const r = base.apply(this, arguments);
    if (A.me && live() && !T.tried) load();
    try { paintBar(); } catch (e) { /* */ }
    return r;
  };
  /* تغيّر الفصل النشط من حساب آخر والصفحة مفتوحة: تُحدَّث عند العودة إليها */
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden || !W || !A.me || !T.st || Date.now() - T.at < 60000) return; T.at = Date.now();
    try { const s = await SRV('term_state'); if (s && s.active !== T.st.active) location.reload(); } catch (e) { /* */ }
  });
})();
