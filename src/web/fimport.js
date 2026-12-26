/* ====================================================================
   مداخل استيراد الملفات في حاضر (src/shared/fimp.js و supabase/45_import.sql)
   - التقويم التدريبي: «الإعدادات»، وصفحة «التقويم التدريبي». لمسؤول المنصة
   - مرشدو الفصل النشط: «الإرشاد والسلوك» ← «الإعدادات والاستيراد». لمسؤول المنصة
   - متدربو الشعبة: صفحة الشعبة في «التحضير»، و«إدارة الشعب والمتدربين». لمدرب الشعبة ومسؤول المنصة
   ==================================================================== */
if (document.getElementById('shell') && window.HAADER_WEB) (() => {
  const W = window.HAADER_WEB, can = () => !!A.me && !isViewer() && !W.termView && !A.readOnly;
  const admin = () => can() && isAdmin(), mine = (s) => can() && !!s && s.state !== 'مغلقة' && (isAdmin() || (A.me.role === 'trainer' && s.trainer === A.me.id));
  const btn = (kind, label, crn, cls) => `<button type="button" class="btn ${cls || ''}" data-act="fi-open" data-kind="${kind}"${crn ? ` data-crn="${esc(crn)}"` : ''}>${label}</button>`;
  const panel = (id, t, sub, b) => `<section class="panel" id="${id}"><h2>${t}</h2><p class="sub">${sub}</p><div class="row" style="margin-top:8px">${b}</div></section>`;
  const TYPES = 'PDF أو Word أو Excel أو JPG أو PNG. تظهر معاينة قبل الحفظ، ولا يُحذف شيء.';
  const calPanel = () => panel('fiCal', 'ملف التقويم التدريبي', `استورد مناسبات الفصل من ملف. ${TYPES}`, btn('calendar', 'استيراد ملف التقويم', '', 'p'));
  { const v = VIEWS.prefs; VIEWS.prefs = () => { const h = v(); return admin() ? h.replace('<section class="panel"><h2>مواعيد المحاضرات</h2>', () => calPanel() + '<section class="panel"><h2>مواعيد المحاضرات</h2>') : h; }; }
  { const v = VIEWS.calendar; VIEWS.calendar = () => v() + (admin() ? calPanel() : ''); }
  { const v = bSetTab; bSetTab = function () { return v.apply(this, arguments) + (admin() ? panel('fiMen', 'ملف مرشدي الفصل النشط', `يضيف المتدربين الجدد ويحدّث المرشد إن تغيّر، ومن لا يرد في الملف يبقى كما هو. ${TYPES}`, btn('mentors', 'استيراد ملف المرشدين', '', 'p')) : ''); }; }
  { const v = VIEWS.roll; VIEWS.roll = function () { const h = v.apply(this, arguments), s = A.raw.sections[A.crn]; return mine(s) ? h.replace('<div class="tabs">', () => `<div class="row fi-sec">${btn('roster', `استيراد متدربي الشعبة ${esc(A.crn)} من ملف`, A.crn, 's')}</div><div class="tabs">`) : h; }; }
  { const v = VIEWS.roster; if (v) VIEWS.roster = function () { const h = v.apply(this, arguments); return can() && ['admin', 'trainer'].includes(A.me.role) ? h + panel('fiRos', 'إضافة متدربين إلى شعبة قائمة من ملف', TYPES, btn('roster', 'اختيار الشعبة والملف', '', 'p')) : h; }; }
  let wait; const lib = () => (window.FIMP ? Promise.resolve() : wait || (wait = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'fimp.js?v=' + window.HAADER_BUILD; s.onload = () => res(); s.onerror = () => { wait = null; rej(new Error('load')); }; document.head.appendChild(s); })));
  ACT['fi-open'] = async (e) => {
    const kind = e.dataset.kind, crn = e.dataset.crn || '';
    if (kind === 'roster' ? crn && !mine(A.raw.sections[crn]) : !admin()) { toast('لا تملك صلاحية هذا الاستيراد.'); return; }
    try { await lib(); } catch (x) { toast('تعذر فتح الاستيراد. تحقق من الاتصال.'); return; }
    window.FIMP.open({ kind, crn, platform: 'haader', rpc: W.rpc, back: `#main [data-act="fi-open"][data-kind="${kind}"]`, onDone: () => { (kind === 'calendar' ? ['meta'] : kind === 'mentors' ? ['bosla'] : ['sections', 'gsec', 'marks', 'notes']).forEach((c) => W.bump(c)); if (kind === 'calendar' && window.HAADER_TERMS && window.HAADER_TERMS.calDrop) window.HAADER_TERMS.calDrop(); } });
  };
})();
