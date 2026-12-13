/* ====================================================================
   منصة حاضر على الويب — الأعوام والفصول التدريبية
   - «الأعوام والفصول التدريبية»: جدول الأعوام وفصولها وحالاتها، لكل الكادر،
     مع استعراض أي فصل سابق للقراءة فقط، والمقارنة بين الفصول.
   - «مركز إدارة الفصول التدريبية»: لمسؤول المنصة وحده (والقاعدة تفرض ذلك):
     إضافة عام، والفصل الصيفي، وتعديل الأسماء والتواريخ، وتجهيز فصل بنسخ
     إعداد الشعب دون متدربين ولا تحضير ولا طلبات، والتفعيل والإغلاق والأرشفة.
   - شريط يبيّن الفصل المعروض، وشريط رمادي عند استعراض فصل سابق.
   الخادم: supabase/21_terms.sql. لا تُكتب الجداول من هنا إلا عبر دوال الخادم.
   ==================================================================== */
if (document.getElementById('shell')) (() => {
  const W = window.HAADER_WEB || null;
  const SRV = (fn, a) => (W ? W.rpc(fn, a || {}) : Promise.reject(new Error('هذه الصفحة من الرابط الرسمي للمنصة.')));
  const errMsg = (e, d) => (e && e.message && /[؀-ۿ]/.test(e.message) ? e.message : d);
  const VIEW = (W && W.termView) || null;
  const T = { st: null, busy: false, err: '', tried: false, cmp: null, cmpSel: [], log: null, edit: null };
  window.HAADER_TERMS = { st: null, cur: null, view: VIEW };
  if (VIEW) A.readOnly = true;                                          // استعراض فصل سابق: لا تعديل من الواجهة، والخادم يمنع أيضاً

  NAV.forEach(([g, items]) => {
    if (g === 'الأدوات' && !items.some((x) => x[0] === 'terms')) {
      const i = items.findIndex((x) => x[0] === 'calendar');
      items.splice(i >= 0 ? i : items.length, 0, ['terms', 'الأعوام والفصول التدريبية']);
    }
    if (g === 'الإدارة' && !items.some((x) => x[0] === 'termadmin')) items.unshift(['termadmin', 'مركز إدارة الفصول التدريبية', 'admin']);
  });

  const ST = { active: ['نشط', 'ok'], future: ['مستقبلي', 'fut'], closed: ['مغلق', 'warn'], archived: ['مؤرشف', 'arc'] };
  const today = () => new Date().toISOString().slice(0, 10);
  const allTerms = () => ((T.st && T.st.years) || []).flatMap((y) => y.terms.map((t) => Object.assign({ year: y.label, yid: y.id }, t)));
  const termBy = (id) => allTerms().find((t) => t.id === id) || null;
  const label = (t) => (t ? `${t.name} ${t.year}هـ` : '');
  /* الحالة التي تحتاج إجراء: فصل مغلق لم يؤرشف، أو نشط انتهى تاريخه، أو مستقبلي حلّ تاريخه */
  const needs = (t) => (t.status === 'closed') || (t.status === 'active' && t.ends && t.ends < today()) || (t.status === 'future' && t.starts && t.starts <= today());
  const badge = (t) => { const [txt, c] = ST[t.status] || [t.status, '']; return `<span class="tbadge ${needs(t) && t.status !== 'closed' ? 'warn' : c}">${txt}${needs(t) && t.status !== 'closed' ? ' — يحتاج إجراء' : ''}</span>`; };
  const yearState = (y) => {
    const s = y.terms.map((t) => t.status);
    if (s.includes('active')) return ['نشط', 'ok'];
    if (y.terms.some(needs)) return ['يحتاج إجراء', 'warn'];
    if (s.length && s.every((x) => x === 'archived')) return ['مؤرشف', 'arc'];
    if (s.length && s.every((x) => x === 'future')) return ['مستقبلي', 'fut'];
    return ['مغلق', 'warn'];
  };

  async function load(force) {
    if (!W || T.busy || (T.st && !force)) return;
    T.busy = true; T.tried = true;
    try {
      T.st = await SRV('term_state'); T.err = '';
      const act = T.st && T.st.active ? termBy(T.st.active) : null;
      let cur = act;
      if (VIEW) {
        const v = termBy(VIEW);
        if (!v || !['closed', 'archived'].includes(v.status)) { W.setTermView(null); return; }   // لم يعد فصلاً سابقاً: عودة إلى الحالي
        cur = v;
      }
      window.HAADER_TERMS = { st: T.st, cur, view: VIEW, active: act };
    } catch (e) { T.err = errMsg(e, 'تعذر تحميل الأعوام والفصول التدريبية.'); }
    T.busy = false;
    try { render(true); } catch (e) { /* */ }
  }

  /* ---------- شريط الفصل في الأعلى ---------- */
  function paintBar() {
    const main = $('#main'); if (!main || !A.me) return;
    let bar = main.querySelector('.tbar'); if (bar) bar.remove();
    const H = window.HAADER_TERMS; if (!H.st) return;
    let html = '';
    if (VIEW && H.cur) html = `<div class="tbar view" role="status"><span>تستعرض <b>${esc(label(H.cur))}</b> للقراءة فقط. لا يُعدَّل فيه شيء، ولا تختلط بياناته بالفصل الحالي.</span><button class="btn s" data-act="term-back">العودة إلى الفصل الحالي</button></div>`;
    else if (!H.st.active && (H.st.years || []).length) html = `<div class="tbar none" role="status"><span>لا يوجد فصل تدريبي نشط الآن، فبيانات الفصول للاطلاع فقط حتى يفعّل مسؤول المنصة فصلاً.</span>${isAdmin() ? '<button class="btn s" data-act="term-go-admin">مركز إدارة الفصول</button>' : ''}</div>`;
    if (html) main.insertAdjacentHTML('afterbegin', html);
    const side = $('#nav'); if (side) {
      let chip = document.getElementById('termChip');
      if (!chip) { chip = document.createElement('div'); chip.id = 'termChip'; side.parentNode.insertBefore(chip, side); }
      chip.className = 'tchip' + (VIEW ? ' view' : H.cur ? '' : ' none');
      chip.innerHTML = H.cur ? `<small>${VIEW ? 'تستعرض' : 'الفصل الحالي'}</small><b>${esc(H.cur.name)}</b><small>${esc(H.cur.year)}هـ</small>` : '<small>لا يوجد فصل نشط</small>';
      chip.title = 'الأعوام والفصول التدريبية'; chip.dataset.act = 'term-go'; chip.setAttribute('role', 'button'); chip.tabIndex = 0;
    }
  }

  /* ---------- صفحة الأعوام والفصول ---------- */
  const seeCmp = () => !!(A.me && (isAdmin() || A.me.role === 'head' || isViewer()));
  function cell(t) {
    if (!t) return '<td class="tcell empty">—</td>';
    const dates = t.starts || t.ends ? `<small class="sub">${esc(t.starts || '…')} ← ${esc(t.ends || '…')}</small>` : '<small class="sub">التواريخ لم تحدد</small>';
    const H = window.HAADER_TERMS;
    const btn = ['closed', 'archived'].includes(t.status) && VIEW !== t.id ? `<button class="btn s" data-act="term-view" data-t="${esc(t.id)}">استعراض للقراءة</button>`
      : VIEW === t.id ? '<small class="sub">تستعرضه الآن</small>' : t.status === 'active' && VIEW ? '<button class="btn s" data-act="term-back">العودة إليه</button>' : '';
    const cur = H.cur && H.cur.id === t.id ? ' cur' : '';
    return `<td class="tcell ${(ST[t.status] || [])[1] || ''}${cur}"><div><b>${esc(t.name)}</b> ${badge(t)}</div>${dates}${t.status === 'future' && t.staged ? `<small class="sub">مجهز: ${t.staged} سجل</small>` : ''}<div>${btn}</div></td>`;
  }
  VIEWS.terms = () => {
    if (!T.st && !T.err) { load(); return '<div class="head"><div><h1>الأعوام والفصول التدريبية</h1><div class="sub">جارٍ التحميل…</div></div></div>'; }
    const head = `<div class="head"><div><h1>الأعوام والفصول التدريبية</h1><div class="sub">كل عام تدريبي وفصوله وحالة كل فصل. الفصل النشط هو الذي تعمل عليه المنصة، والفصول السابقة تُستعرض للقراءة فقط.</div></div>${isAdmin() ? '<div class="row"><button class="btn p s" data-act="term-go-admin">مركز إدارة الفصول التدريبية</button></div>' : ''}</div>`;
    if (T.err) return head + `<div class="gnote bad">${esc(T.err)} <button class="btn s" data-act="term-reload">إعادة المحاولة</button></div>`;
    const years = T.st.years || [];
    const summer = years.some((y) => y.terms.some((t) => t.seq === 3));
    const legend = `<div class="tlegend"><span class="tbadge ok">نشط</span><span class="tbadge fut">مستقبلي</span><span class="tbadge arc">مؤرشف</span><span class="tbadge warn">يحتاج إجراء</span></div>`;
    const tbl = years.length ? `<div class="tw"><table class="tterms"><thead><tr><th>العام التدريبي</th><th>الفصل الأول</th><th>الفصل الثاني</th>${summer ? '<th>الفصل الصيفي</th>' : ''}<th>الحالة</th></tr></thead><tbody>
      ${years.map((y) => { const by = (s) => y.terms.find((t) => t.seq === s); const [ys, yc] = yearState(y); return `<tr><th scope="row">${esc(y.label)}هـ</th>${cell(by(1))}${cell(by(2))}${summer ? cell(by(3)) : ''}<td><span class="tbadge ${yc}">${ys}</span></td></tr>`; }).join('')}
      </tbody></table></div>` : '<div class="gnote info">لم تُنشأ أعوام تدريبية بعد.</div>';
    let cmp = '';
    if (seeCmp()) {
      const opts = allTerms().filter((t) => t.status !== 'future');
      cmp = `<section class="panel"><h2>المقارنة بين الفصول</h2><div class="sub">اختر فصلين أو أكثر لمقارنة أعداد الشعب والمتدربين والتحضير والطلبات.</div>
        <div class="row tpick">${opts.map((t) => `<label><input type="checkbox" data-change="term-cmp" value="${esc(t.id)}" ${T.cmpSel.includes(t.id) ? 'checked' : ''}> ${esc(label(t))}</label>`).join('') || '<span class="sub">لا توجد فصول للمقارنة بعد.</span>'}</div>
        <div class="row"><button class="btn s" data-act="term-cmp-go" ${T.cmpSel.length < 2 ? 'disabled' : ''}>قارن</button></div>
        ${T.cmp ? cmpTable(T.cmp) : ''}</section>`;
    }
    return `${head}${legend}${tbl}${cmp}`;
  };
  const CMP = [['sections', 'الشعب'], ['courses', 'المقررات'], ['trainers', 'المدربون'], ['trainees', 'المتدربون'], ['attendance', 'خانات التحضير المرصودة'], ['qr', 'جلسات QR'], ['warnings', 'الإنذارات'], ['dreq', 'طلبات رفع الحرمان'], ['exc', 'الاستثناءات'], ['grade_sections', 'شعب الدرجات']];
  const cmpTable = (rows) => `<div class="tw"><table><thead><tr><th>المؤشر</th>${rows.map((r) => `<th class="n">${esc(r.name)}<br><small>${esc(r.year)}هـ</small></th>`).join('')}</tr></thead><tbody>
    ${CMP.map(([k, l]) => `<tr><td>${l}</td>${rows.map((r) => `<td class="n">${(r.stats || {})[k] ?? '—'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

  /* ---------- مركز إدارة الفصول التدريبية ---------- */
  VIEWS.termadmin = () => {
    const head = `<div class="head"><div><h1>مركز إدارة الفصول التدريبية</h1><div class="sub">لمسؤول المنصة وحده. كل عملية تُسجَّل، وتغيير الفصل النشط ينقل بياناته كاملة ويتحقق من أعدادها قبل أن يكتمل.</div></div></div>`;
    if (!isAdmin()) return head + '<div class="gnote bad">هذه الصفحة لمسؤول المنصة وحده.</div>';
    if (VIEW) return head + '<div class="gnote warn">أنت تستعرض فصلاً سابقاً. عد إلى الفصل الحالي لإدارة الفصول.</div>';
    if (!T.st && !T.err) { load(); return head + '<div class="sub">جارٍ التحميل…</div>'; }
    if (T.err) return head + `<div class="gnote bad">${esc(T.err)}</div>`;
    const add = `<section class="panel"><h2>إضافة عام تدريبي</h2><div class="sub">يُنشأ العام بفصليه الأول والثاني بحالة «مستقبلي». لا حد لعدد الأعوام.</div>
      <div class="row"><label>سنة البداية الهجرية <input type="number" id="tyY" min="1400" max="1600" value="${Math.max(1447, ...(T.st.years || []).map((y) => y.id)) + 1}"></label><button class="btn p s" data-act="term-year-add">إضافة العام</button></div></section>`;
    const rows = (T.st.years || []).map((y) => `<tr class="tyear"><th colspan="5">${esc(y.label)}هـ ${y.terms.some((t) => t.seq === 3) ? '' : `<button class="btn s" data-act="term-summer" data-y="${y.id}">إضافة فصل صيفي</button>`}</th></tr>
      ${y.terms.map((t) => { const x = Object.assign({ year: y.label }, t); return `<tr><td><b>${esc(t.name)}</b><br><small class="sub">${esc(t.id)}</small></td><td>${badge(x)}</td><td class="n">${esc(t.starts || '—')}<br>${esc(t.ends || '—')}</td><td class="n">${t.status === 'future' ? (t.staged || 0) : '—'}</td><td class="tacts">${acts(x)}</td></tr>`; }).join('')}`).join('');
    const tbl = `<section class="panel"><h2>الأعوام والفصول</h2><div class="tw"><table><thead><tr><th>الفصل</th><th>الحالة</th><th class="n">البداية / النهاية</th><th class="n">مجهز</th><th>الإجراءات</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
    const log = `<section class="panel"><h2>سجل العمليات</h2>${T.log ? (T.log.length ? `<div class="tw"><table><thead><tr><th>الوقت</th><th>الفصل</th><th>العملية</th><th>التفاصيل</th></tr></thead><tbody>${T.log.map((l) => `<tr><td class="n">${esc(fmt(l.at))}</td><td>${esc(l.term || '—')}</td><td>${esc(ACTN[l.action] || l.action)}</td><td><small>${esc(logDetail(l))}</small></td></tr>`).join('')}</tbody></table></div>` : '<div class="sub">لا عمليات بعد.</div>') : '<button class="btn s" data-act="term-log">عرض السجل</button>'}</section>`;
    const bk = T.bk;
    const KIND = { weekly: 'أسبوعية تلقائية', manual: 'يدوية', before_term_change: 'قبل تغيير الفصل', initial: 'أولى', publish: 'قبل النشر' };
    const kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' م.ب' : Math.max(1, Math.round(n / 1024)) + ' ك.ب');
    const backup = `<section class="panel"><h2>النسخ الاحتياطية</h2><div class="sub">تؤخذ نسخة كاملة من القاعدة تلقائياً نهاية كل أسبوع تدريبي (الخميس 11 مساءً) ما دام هناك فصل نشط، وقبل كل تفعيل أو إغلاق لفصل. تبقى كل نسخ الفصل الحالي والسابق، ولكل فصل أقدم آخر نسخة منه، والنسخ اليدوية لا تُحذف.</div>
      ${bk ? `<div class="row">${bk.schedule ? '<span class="tbadge ok">الجدولة الأسبوعية تعمل</span>' : '<span class="tbadge warn">الجدولة الأسبوعية غير مفعلة</span>'}<span class="sub">${bk.count} نسخة، ${kb(bk.total_bytes || 0)}${bk.last_run ? '، آخر تشغيل أسبوعي ' + esc(fmt(bk.last_run.at)) : ''}</span><button class="btn s p" data-act="term-bk-now">نسخة احتياطية الآن</button></div>
        ${(bk.items || []).length ? `<div class="tw"><table><thead><tr><th>الوقت</th><th>النوع</th><th>الفصل</th><th class="n">الأسبوع</th><th class="n">السجلات</th><th class="n">الحجم</th></tr></thead><tbody>${bk.items.map((b) => `<tr><td class="n">${esc(fmt(b.taken_at))}</td><td>${esc(KIND[b.kind] || b.kind)}${b.note ? '<br><small class="sub">' + esc(b.note) + '</small>' : ''}</td><td>${esc(b.term || '—')}</td><td class="n">${b.week || '—'}</td><td class="n">${b.total_rows}</td><td class="n">${kb(b.bytes || 0)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="sub">لا نسخ بعد.</div>'}`
        : '<button class="btn s" data-act="term-bk">عرض النسخ الاحتياطية</button>'}</section>`;
    return head + add + tbl + backup + log;
  };
  ACT['term-bk'] = async () => { try { T.bk = await SRV('backup_list', { p_limit: 60 }); render(true); } catch (e) { toast(errMsg(e, 'تعذر تحميل النسخ الاحتياطية.')); } };
  ACT['term-bk-now'] = async () => { toast('جارٍ أخذ نسخة احتياطية…'); try { T.bk = await SRV('backup_now', { p_note: null }); render(true); toast('أُخذت نسخة احتياطية كاملة.'); } catch (e) { toast(errMsg(e, 'تعذر أخذ النسخة الاحتياطية.')); } };
  const ACTN = { init: 'بدء النظام', year_add: 'إضافة عام', summer_add: 'إضافة فصل صيفي', update: 'تعديل', activate: 'تفعيل', reopen: 'إعادة فتح', close: 'إغلاق', archive: 'أرشفة', prepare: 'تجهيز بالنسخ', unprepare: 'إلغاء التجهيز', backup: 'نسخة احتياطية يدوية' };
  const fmt = (iso) => { try { return new Date(iso).toLocaleString('ar-SA-u-nu-latn', { timeZone: 'Asia/Riyadh', dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return iso; } };
  const logDetail = (l) => { const d = l.detail || {}; const p = []; if (d.from) p.push('من ' + d.from); if (d.moved_out != null) p.push('حُفظ ' + d.moved_out + ' سجل'); if (d.moved_in != null) p.push('نُقل ' + d.moved_in + ' سجل'); if (d.sections != null) p.push(d.sections + ' شعبة'); if (d.reason) p.push('السبب: ' + d.reason); if (d.year) p.push(d.year + '-' + (d.year + 1)); if (d.note) p.push(d.note); return p.join('، '); };
  function acts(t) {
    const b = (a, txt, cls) => `<button class="btn s ${cls || ''}" data-act="${a}" data-t="${esc(t.id)}">${txt}</button>`;
    const o = [];
    if (t.status !== 'archived') o.push(b('term-edit', 'تعديل'));
    if (t.status === 'future') { o.push(b('term-prep', 'تجهيز بنسخ الشعب')); if (t.staged) o.push(b('term-unprep', 'إلغاء التجهيز')); o.push(b('term-act', 'تفعيل', 'p')); }
    if (t.status === 'active') o.push(b('term-close', 'إغلاق'));
    if (t.status === 'closed') { o.push(b('term-act', 'إعادة فتح')); o.push(b('term-archive', 'أرشفة')); }
    return o.join(' ');
  }
  async function run(fn, args, ok) {
    modalBusy(true, 'جارٍ التنفيذ…');
    try { T.st = await SRV(fn, args); T.log = null; closeModal(); toast(ok); await load(true); }
    catch (e) { modalBusy(false); toast(errMsg(e, 'تعذر تنفيذ العملية.')); }
  }

  ACT['term-go'] = () => go('terms');
  ACT['term-go-admin'] = () => go('termadmin');
  ACT['term-reload'] = () => { T.st = null; T.err = ''; load(true); };
  ACT['term-view'] = (e) => { if (W) W.setTermView(e.dataset.t); };
  ACT['term-back'] = () => { if (W) W.setTermView(null); };
  ACT['term-log'] = async () => { try { T.log = await SRV('term_log_list', { p_limit: 200 }); render(true); } catch (e) { toast(errMsg(e, 'تعذر تحميل السجل.')); } };
  CHG['term-cmp'] = (el) => { T.cmpSel = [...document.querySelectorAll('[data-change="term-cmp"]:checked')].map((x) => x.value); T.cmp = null; render(true); };
  ACT['term-cmp-go'] = async () => { try { T.cmp = await SRV('term_compare', { p_terms: T.cmpSel }); render(true); } catch (e) { toast(errMsg(e, 'تعذرت المقارنة.')); } };
  ['term-go', 'term-go-admin', 'term-reload', 'term-view', 'term-back', 'term-cmp-go', 'modal-close'].forEach((a) => VIEW_ACTS.add(a));
  VIEW_CHG.add('term-cmp');

  ACT['term-year-add'] = () => { const y = +($('#tyY') || {}).value; if (!(y >= 1400 && y <= 1600)) { toast('اكتب سنة هجرية صحيحة، مثل 1451.'); return; } run('term_year_add', { p_year: y }, `أُضيف العام التدريبي ${y}-${y + 1}.`); };
  ACT['term-summer'] = (e) => { const y = +e.dataset.y; modal(`<h2>إضافة فصل صيفي للعام ${y}-${y + 1}</h2><div class="row"><button class="btn p" data-act="term-summer-ok" data-y="${y}">إضافة</button><button class="btn" data-act="modal-close">إلغاء</button></div>`); };
  ACT['term-summer-ok'] = (e) => run('term_summer_add', { p_year: +e.dataset.y }, 'أُضيف الفصل الصيفي.');
  ACT['term-edit'] = (e) => {
    const t = termBy(e.dataset.t); if (!t) return;
    modal(`<h2>تعديل ${esc(label(t))}</h2><div class="row rw"><label>الاسم <input type="text" id="teN" value="${esc(t.name)}"></label></div>
      <div class="row rw"><label>تاريخ البداية <input type="date" id="teS" value="${esc(t.starts || '')}"></label><label>تاريخ النهاية <input type="date" id="teE" value="${esc(t.ends || '')}"></label></div>
      <div class="row rw"><label>ملاحظة <input type="text" id="teO" value="${esc(t.note || '')}"></label></div>
      <div class="row"><button class="btn p" data-act="term-edit-ok" data-t="${esc(t.id)}">حفظ</button><button class="btn" data-act="modal-close">إلغاء</button></div>`);
  };
  ACT['term-edit-ok'] = (e) => { const v = (id) => ($('#' + id) || {}).value || null; run('term_update', { p_term: e.dataset.t, p_name: v('teN'), p_starts: v('teS'), p_ends: v('teE'), p_note: v('teO') }, 'حُفظ الفصل.'); };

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
  ACT['term-act'] = (e) => {
    const t = termBy(e.dataset.t), a = T.st.active ? termBy(T.st.active) : null; if (!t) return;
    const reopen = t.status === 'closed';
    confirmBox(t, reopen ? `إعادة فتح ${esc(label(t))}` : `تفعيل ${esc(label(t))}`,
      `<div class="gnote warn">${a ? `سيُغلق الفصل الحالي <b>${esc(label(a))}</b> وتُحفظ بياناته كاملة كما هي، وتُستعرض لاحقاً للقراءة. ` : ''}${reopen ? 'ستعود بيانات هذا الفصل المحفوظة إلى المنصة.' : t.staged ? `سيبدأ الفصل بالشعب المجهزة (${t.staged} سجل) دون متدربين.` : 'سيبدأ الفصل فارغاً من الشعب والتحضير، وتبقى الحسابات والإعدادات كما هي.'} لا تُحذف أي بيانات، وتُلغى العملية كاملة إن اختلف أي عدد.</div>`,
      'term-act-ok', reopen);
  };
  ACT['term-act-ok'] = (e) => { const t = termBy(e.dataset.t); const c = confirmed(t.id, t.status === 'closed'); if (c) run('term_activate', { p_term: t.id, p_reason: c.r || null }, `أصبح ${label(t)} الفصل النشط.`); };
  ACT['term-close'] = (e) => {
    const t = termBy(e.dataset.t); if (!t) return;
    confirmBox(t, `إغلاق ${esc(label(t))}`, '<div class="gnote warn">تُحفظ بيانات الفصل كاملة وتصبح للقراءة فقط، ولن يكون في المنصة فصل نشط حتى تفعّل فصلاً آخر، فتتوقف إضافة التحضير والطلبات حتى ذلك الحين.</div>', 'term-close-ok', false);
  };
  ACT['term-close-ok'] = (e) => { const t = termBy(e.dataset.t); const c = confirmed(t.id, false); if (c) run('term_close', { p_term: t.id, p_reason: c.r || null }, `أُغلق ${label(t)}.`); };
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
    .tbadge.ok{background:#e3f4e8;color:#17663a}.tbadge.fut{background:#e4eefb;color:#1d4f91}.tbadge.arc{background:#ececec;color:#5f6368}.tbadge.warn{background:#fdecd9;color:#9a4d00}
    .tlegend{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 10px}
    .tterms td.tcell{vertical-align:top;min-width:170px}.tterms td.tcell>div{margin:2px 0}.tterms td.cur{box-shadow:inset 0 0 0 2px #17663a;border-radius:6px}
    .tterms td.tcell.ok{background:rgba(23,102,58,.05)}.tterms td.tcell.fut{background:rgba(29,79,145,.04)}.tterms td.tcell.arc{background:rgba(0,0,0,.03)}.tterms td.tcell.warn{background:rgba(154,77,0,.05)}
    .tbar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:9px 12px;border-radius:10px;margin:0 0 12px;font-size:13.5px}
    .tbar.view{background:#e9eaec;color:#30363b;border:1px solid #cfd3d7}.tbar.none{background:#fdecd9;color:#7a3d00;border:1px solid #f3c99b}
    .tchip{display:flex;flex-direction:column;gap:1px;margin:6px 9px 4px;padding:6px 10px;border-radius:9px;background:rgba(255,255,255,.1);cursor:pointer;line-height:1.35}
    .tchip small{font-size:10.5px;opacity:.75}.tchip b{font-size:12.5px}.tchip.view{background:#e9eaec;color:#30363b}.tchip.none{background:#fdecd9;color:#7a3d00}
    .tpick{gap:12px;flex-wrap:wrap}.tacts .btn{margin:2px 0}.tyear th{background:rgba(0,0,0,.035);text-align:start}
    @media print{.tbar,.tchip{display:none}}
  </style>`);

  /* بعد كل عرض: تحميل الحالة مرة عند الدخول، ورسم الشريط */
  const base = render;
  render = function () {
    const r = base.apply(this, arguments);
    if (A.me && W && !T.tried) load();
    try { paintBar(); } catch (e) { /* */ }
    return r;
  };
})();
