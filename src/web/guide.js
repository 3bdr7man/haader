/* ====================================================================
   الملاحظة الإرشادية (وحدة التوجيه والإرشاد)
   المشرف: صفحة الملاحظات (إضافة وتحديث وإغلاق وسجل)، بحساب مستقل أو بصفة إضافية على حساب مدرب.
   المرشد ومدربو المتدرب: علامة هادئة بجانب الاسم، وتوجيه عملي بلا سبب، وإشعار بلا اسم.
   مسؤول المنصة: منح الصفة، وفتح التفاصيل بعد تسجيل الاعتماد، دون الاطلاع على الملاحظات.
   الصلاحية والتحقق والسجل كلها في الخادم (supabase/41_guide.sql).
   لا تظهر العلامة في الدرجات والإنذار والمخالفات والتقارير والطباعة وشاشة QR.
   ==================================================================== */
if (document.getElementById('shell') && window.HAADER_WEB) (() => {
  const W = window.HAADER_WEB, G = { d: null, at: 0, busy: false, b: null, err: '', tab: 'on', q: '', log: null, adm: null, admBusy: false, me: null };
  const RPC = (f, a) => W.rpc(f, a || {}), solo = () => W.phase === 'guide';
  const msg = (e, d) => (e && e.message && /[\u0600-\u06FF]/.test(e.message) ? e.message : d || 'تعذر تنفيذ الطلب. تحقق من الاتصال ثم أعد المحاولة.');
  const HD = (iso) => { if (!iso) return '—'; try { const p = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(iso + 'T12:00:00+03:00')), g = (t) => p.find((x) => x.type === t).value; return `${g('day')}/${g('month')}/${g('year')}هـ`; } catch (e) { return iso; } };
  const TM = (iso) => { try { return new Date(iso).toLocaleString('ar-SA-u-nu-latn-ca-gregory', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh' }); } catch (e) { return String(iso || ''); } };
  const SIGN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M5 6h11l3 3-3 3H5zM9 21h6"/></svg>', TIP = 'توجد ملاحظة إرشادية؛ راجع التوجيه المتاح لك';
  const TIPS = ['السماح بوقت إضافي في الأنشطة العملية', 'مرونة في مواعيد تسليم الواجبات', 'التواصل معه على انفراد، وتجنب سؤاله أمام زملائه', 'إتاحة مكان جلوس مناسب في القاعة أو المعمل', 'السماح باستراحة قصيرة عند الحاجة', 'إعادة شرح التعليمات بخطوات قصيرة ومكتوبة', 'توجيهه إلى وحدة الإرشاد عند طلبه المساعدة'];
  const CAT = { social: 'اجتماعي', family: 'أسري', money: 'مالي', health: 'صحي', psych: 'نفسي', other: 'أخرى' };
  const ACTN = { add: 'إضافة ملاحظة', edit: 'تعديل ملاحظة', close: 'إغلاق ملاحظة', view: 'عرض التفاصيل', read: 'عرض التوجيه', ack: 'تأكيد الاطلاع', grant: 'منح صفة المشرف', revoke: 'سحب صفة المشرف', cfg: 'تغيير الإعداد', purge: 'حذف التفاصيل بانتهاء مدة الحفظ' };
  const tips = (n) => `<ul class="gd-tips">${n.tips.concat(n.extra ? [n.extra] : []).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;

  /* ---------- المرشد والمدربون ---------- */
  const past = () => !!W.termView, able = () => !solo() && A.me && A.fresh && !past();
  async function load(force) {
    if (!able() || isViewer() || G.busy || (!force && G.at && Date.now() - G.at < 300000)) return;
    G.busy = true; const who = A.me.id, was = JSON.stringify(G.d), s0 = sup();
    try { const d = await RPC('guide_me'); if (A.me && A.me.id === who) G.d = d; } catch (e) { /* العلامة تظهر في التحميل التالي */ }
    G.busy = false; G.at = Date.now(); if (sup() !== s0) buildNav();
    if (JSON.stringify(G.d) !== was) { if (!document.getElementById('modal') && !typing()) render(true); else mark(); }
  }
  const typing = () => { const a = document.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
  const markOf = (id) => (G.d && !past() ? G.d.marks.find((m) => m.tid === String(id)) : null);
  const HK = 'haader.gd.hide', hid = () => W.sstore.get(HK) === '1';
  const chip = (m) => `<button type="button" class="gd-m" data-gd="open" data-id="${m.id}" title="${TIP}" aria-label="${TIP}">${SIGN}<span>توجيه</span></button>`;
  function mark() {
    document.querySelectorAll('#main .gd-m, #main .gd-hb').forEach((x) => x.remove());
    if (!able() || !G.d || !G.d.marks.length) return;
    const main = document.getElementById('main'); if (!main) return;
    if (A.view === 'roll') {
      const L = [...main.querySelectorAll('button.t3[data-id]')].filter((b) => markOf(b.dataset.id)); if (!L.length) return;
      if (!hid()) L.forEach((b) => b.insertAdjacentHTML('afterend', chip(markOf(b.dataset.id))));
      const h = main.querySelector('.head'); if (h) h.insertAdjacentHTML('afterend', `<div class="gd-hb"><button type="button" class="btn s" data-gd="hide" aria-pressed="${hid()}">${hid() ? 'إظهار علامات التوجيه' : 'إخفاء علامات التوجيه'}</button><small class="sub">أخفها عند عرض الشاشة أمام المتدربين.</small></div>`);
    } else if (/^b/.test(A.view)) {
      const on = main.querySelector('.btabs .tab.on'); if (on && on.textContent.trim() === 'متدربيّ في الإرشاد') main.querySelectorAll('button.lnk[data-act="b-open"][data-id]').forEach((b) => { const m = markOf(b.dataset.id); if (m) b.insertAdjacentHTML('afterend', chip(m)); });
    }
  }
  { const b0 = render; render = function () { const r = b0.apply(this, arguments); if (!solo()) { mark(); load(); if (A.view === 'gdn') board(); if (A.view === 'users') admin(); } return r; }; }
  { const o = t360; t360 = function (id) { const r = o.apply(this, arguments), m = able() && markOf(id), h = m && document.querySelector('#modal h2'); if (h && !document.querySelector('#modal .gd-m')) h.insertAdjacentHTML('beforeend', ' ' + chip(m)); return r; }; }
  async function openTip(id) {
    let d; try { d = await RPC('guide_open', { p_id: +id }); } catch (e) { toast(msg(e)); load(true); return; }
    modal(`<h2>التوجيه الإرشادي</h2><div class="gd-box"><b>${esc(d.name)}</b> <small class="sub" dir="ltr">${esc(d.tid)}</small>${tips(d)}<small class="sub">ساري حتى ${HD(d.ends)}. للاستفسار تواصل مع وحدة التوجيه والإرشاد.</small></div><p class="sub">هذا التوجيه لمساعدة المتدرب. لا تناقشه أمام زملائه، ولا يُستخدم في الدرجات أو المخالفات.</p><div class="row">${d.seen ? '<span class="chip ok">أكدت الاطلاع</span>' : `<button class="btn p" data-gd="ack" data-id="${d.id}">اطلعت على التوجيه</button>`}<button class="btn" data-act="modal-close">إغلاق</button></div>`);
    load(true);
  }
  /* الإشعارات: بلا اسم وبلا سبب */
  const NT = { new: 'لديك توجيه إرشادي جديد لأحد متدربيك.', upd: 'تغيّر توجيه إرشادي لأحد متدربيك.', end: 'انتهى توجيه إرشادي لأحد متدربيك، ولا يلزم العمل به.', member: 'تغيّرت قائمة مشرفي وحدة التوجيه والإرشاد. راجع السجل.', cfg: 'غيّر مسؤول المنصة إعداد الملاحظات الإرشادية. راجع السجل.' };
  const ntHtml = (L) => (L.length ? `<section class="panel gd-nt"><h2>وحدة التوجيه والإرشاد</h2>${L.map((n) => `<div class="gd-n"><span>${NT[n.kind] || ''}<small class="sub">${TM(n.at)}</small></span>${n.note && (n.kind === 'new' || n.kind === 'upd') ? `<button class="btn s p" data-gd="open" data-id="${n.note}">افتح التوجيه</button>` : `<button class="btn s" data-gd="nread" data-id="${n.id}">تم</button>`}</div>`).join('')}</section>` : '');
  { const v = VIEWS.inbox; if (v) VIEWS.inbox = function () { return v.apply(this, arguments).replace(/(<div class="tiles kpi">)/, (G.d && !past() ? ntHtml(G.d.notifs) : '') + '$1'); }; }
  { const n = NAV_BADGE.inbox; NAV_BADGE.inbox = () => (n ? n() : 0) + (G.d && !past() ? G.d.notifs.length : 0); }

  /* ---------- المشرف ---------- */
  { const g = NAV.find((x) => x[0] === 'الإرشاد والسلوك') || NAV[0]; g[1].push(['gdn', 'الملاحظات الإرشادية']); }
  const sup = () => solo() || !!(G.d && G.d.sup && !A.termView);
  { const b0 = buildNav; buildNav = function () { const r = b0.apply(this, arguments); if (!sup() || past()) document.querySelectorAll('#nav a[data-v="gdn"]').forEach((x) => x.remove()); return r; }; }
  NAV_BADGE.gdn = () => (G.d && G.d.sup ? G.d.due || 0 : 0);
  VIEWS.gdn = () => (sup() ? `<div id="gdB">${boardHtml()}</div>` : '<section class="panel empty"><h2>هذه الصفحة لمشرفي وحدة التوجيه والإرشاد</h2></section>');
  const paint = () => { const e = document.getElementById('gdB'); if (e) e.innerHTML = boardHtml(); };
  let bBusy = false, bAt = 0;
  async function board(force) {
    if (!sup() || bBusy || (!force && Date.now() - bAt < 60000)) return; bBusy = true;
    try { G.b = await RPC('guide_board'); G.err = ''; } catch (e) { G.err = msg(e); G.b = null; }
    bBusy = false; bAt = Date.now(); if (!document.querySelector('#gdB input:focus')) paint();
  }
  function noteHtml(n) {
    const t = G.b.today, late = n.st === 'active' && n.ends < t, soon = n.st === 'active' && !late && n.review && n.review <= t, fut = n.st === 'active' && n.starts > t;
    const st = n.st === 'closed' ? '<span class="chip">مغلقة</span>' : late ? '<span class="chip warn">انتهت مدتها</span>' : soon ? '<span class="chip warn">حان موعد مراجعتها</span>' : fut ? '<span class="chip info">تبدأ لاحقاً</span>' : '<span class="chip ok">نشطة</span>';
    return `<section class="panel gd-c"><div class="row between"><div><b>${esc(n.name || 'حُذفت التفاصيل')}</b> <small class="sub" dir="ltr">${esc(n.tid)}</small></div>${st}</div>${tips(n)}
      <small class="sub">من ${HD(n.starts)} إلى ${HD(n.ends)}${n.review ? ` • المراجعة ${HD(n.review)}` : ''} • أضافها ${esc(n.by || '')}</small>
      ${n.st === 'active' ? `<div class="gd-to">${n.to.map((x) => `<span class="chip ${x.seen ? 'ok' : ''}">${esc(x.name)}${x.adv ? ' (المرشد)' : ''}: ${x.seen ? 'اطلع' : 'لم يؤكد بعد'}</span>`).join('') || '<span class="chip warn">لا يوجد مرتبط بحساب في حاضر</span>'}</div>${n.noadv ? '<div class="gnote warn">مرشد هذا المتدرب بلا حساب مرتبط في حاضر، فلن يصله التوجيه.</div>' : ''}` : `<small class="sub">أُغلقت: ${esc(n.why || '—')}</small>`}
      <div class="row"><button class="btn s" data-gd="view" data-id="${n.id}">عرض الملاحظة</button>${n.st === 'active' ? `<button class="btn s" data-gd="edit" data-id="${n.id}">تحديث</button><button class="btn s d" data-gd="close" data-id="${n.id}">إغلاق</button>` : ''}</div></section>`;
  }
  function boardHtml() {
    const head = `<div class="head hero"><div><h1>الملاحظات الإرشادية</h1><div class="sub">سجّل توجيهاً عملياً يساعد المدربين على مراعاة المتدرب. لا يراه إلا مرشده ومدربو شعبه.</div></div><div class="row"><button class="btn p" data-gd="new">إضافة ملاحظة</button></div></div>`;
    if (G.err) return head + `<div class="gnote bad">${esc(G.err)}</div><button class="btn" data-gd="reload">إعادة المحاولة</button>`;
    if (!G.b) return head + '<p class="sub">جارٍ التحميل…</p>';
    const N = G.b.notes, on = N.filter((n) => n.st === 'active'), off = N.filter((n) => n.st === 'closed'), due = on.filter((n) => n.ends < G.b.today || (n.review && n.review <= G.b.today)), T = [['on', 'النشطة', on.length], ['due', 'تحتاج مراجعة', due.length], ['off', 'المغلقة', off.length], ['log', 'سجل التدقيق', '']];
    const L = G.tab === 'due' ? due : G.tab === 'off' ? off : on;
    return `${head}${solo() ? ntHtml(G.b.notifs || []) : ''}${G.b.detail ? '' : '<div class="gnote info">تسجيل التصنيف ووصف الحالة مغلق حتى يسجل مسؤول المنصة اعتماد الجهة المختصة. التوجيه العملي متاح الآن.</div>'}
      <nav class="tabs" role="tablist" aria-label="حالة الملاحظات">${T.map(([k, t, n]) => `<button class="tab ${G.tab === k ? 'on' : ''}" role="tab" aria-selected="${G.tab === k}" data-gd="tab" data-k="${k}">${t}${n === '' ? '' : ` (${n})`}</button>`).join('')}</nav>
      ${G.tab === 'log' ? logHtml(G.log, true) : L.length ? `<div class="gd-g">${L.map(noteHtml).join('')}</div>` : `<section class="panel empty"><h2>${G.tab === 'due' ? 'لا توجد ملاحظات تحتاج مراجعة' : G.tab === 'off' ? 'لا توجد ملاحظات مغلقة' : 'لا توجد ملاحظات نشطة'}</h2></section>`}`;
  }
  const logHtml = (L, full) => (!L ? '<p class="sub">جارٍ التحميل…</p>' : !L.length ? '<p class="sub">لا توجد عمليات مسجلة.</p>' : `<div class="tw"><table><thead><tr><th>الوقت</th><th>المستخدم</th><th>الإجراء</th>${full ? '<th class="n">الملاحظة</th><th class="n">المتدرب</th>' : ''}<th>البيان</th></tr></thead><tbody>${L.map((x) => `<tr><td>${TM(x.at)}</td><td>${esc(x.by || '')}</td><td>${ACTN[x.act] || esc(x.act)}</td>${full ? `<td class="n">${x.note || '—'}</td><td class="n" dir="ltr">${esc(x.tid || '—')}</td>` : ''}<td>${esc(x.det || '—')}</td></tr>`).join('')}</tbody></table></div>`);
  async function loadLog() { try { G.log = await RPC('guide_logs', { p_limit: 300 }); } catch (e) { G.log = []; toast(msg(e)); } paint(); }

  /* نموذج الملاحظة */
  let F = null;
  function form(n) {
    F = n; const B = G.b || {}, own = n.tips || [], other = own.filter((t) => !TIPS.includes(t)), dt = (id, t, v, req) => `<label>${t}<input type="date" id="${id}" value="${v || ''}" max="${B.max || ''}" ${req ? 'required' : ''} data-gdd="1"><small class="sub" id="${id}h">${v ? HD(v) : ''}</small></label>`;
    modal(`<h2>${n.id ? 'تحديث الملاحظة الإرشادية' : 'إضافة ملاحظة إرشادية'}</h2><form id="gdF" class="stack" novalidate><p style="margin:0"><b>${esc(n.name)}</b> <small class="sub" dir="ltr">${esc(n.tid)}</small></p>
      <fieldset class="gd-box"><legend>التوجيه العملي: يراه المرشد والمدربون</legend>${TIPS.concat(other).map((t) => `<label class="ck"><input type="checkbox" name="gdT" value="${esc(t)}" ${own.includes(t) ? 'checked' : ''}> ${esc(t)}</label>`).join('')}<label>إضافة قصيرة (اختياري)<input type="text" id="gdX" maxlength="200" value="${esc(n.extra || '')}" autocomplete="off"></label><label class="ck gd-ok"><input type="checkbox" id="gdOk"> راجعت النص، ولا يذكر سبباً ولا تشخيصاً ولا ظرفاً خاصاً.</label></fieldset>
      <div class="gd-3">${dt('gdS', 'تاريخ البدء', n.starts || B.today, 1)}${dt('gdE', 'تاريخ الانتهاء', n.ends || '', 1)}${dt('gdR', 'موعد المراجعة (اختياري)', n.review || '')}</div>
      <div class="gd-2"><label>أساس التسجيل<select id="gdBs"><option value="">اختر</option><option value="consent" ${n.basis === 'consent' ? 'selected' : ''}>موافقة المتدرب الصريحة</option><option value="legal" ${n.basis === 'legal' ? 'selected' : ''}>أساس نظامي آخر</option></select></label><label>مرجع الأساس<input type="text" id="gdBr" maxlength="200" value="${esc(n.basis_ref || '')}" placeholder="رقم النموذج أو المستند"></label></div>
      ${B.detail ? `<fieldset class="gd-lock"><legend>تفاصيل الحالة: لمشرفي الوحدة وحدهم</legend><p class="sub" style="margin:0">اختيارية. سجّل الحد الأدنى اللازم فقط، ولا تكتب تشخيصاً ولا أسماء أفراد الأسرة ولا مبالغ.</p><label>التصنيف<select id="gdC"><option value="">غير محدد</option>${Object.entries(CAT).map(([k, t]) => `<option value="${k}" ${n.cat === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label><label>وصف مختصر للاحتياج<textarea id="gdD" rows="3" maxlength="500">${esc(n.detail || '')}</textarea></label></fieldset>` : ''}
      <div class="gnote bad" id="gdErr" role="alert" hidden></div><div class="row"><button class="btn p" data-gd="save" data-tell="1" type="button">حفظ وإشعار المرتبطين</button><button class="btn" data-gd="save" data-tell="" type="button">حفظ دون إشعار</button><button type="button" class="btn" data-act="modal-close">إلغاء</button></div></form>`);
  }
  async function save(tell, btn) {
    const v = (i) => { const e = document.getElementById(i); return e ? e.value.trim() : ''; }, er = document.getElementById('gdErr'), bad = (t) => { er.textContent = t; er.hidden = false; er.scrollIntoView({ block: 'nearest' }); };
    const p = { id: F.id || '', ver: F.ver, key: F.key, tid: F.tid, tips: [...document.querySelectorAll('input[name=gdT]:checked')].map((x) => x.value), extra: v('gdX'), clean: document.getElementById('gdOk').checked, starts: v('gdS'), ends: v('gdE'), review: v('gdR'), basis: v('gdBs'), basisRef: v('gdBr'), tell };
    if (document.getElementById('gdC')) { p.cat = v('gdC'); p.detail = v('gdD'); }
    if (!p.starts || !p.ends) { bad('حدد تاريخي البدء والانتهاء.'); return; }
    const all = document.querySelectorAll('#gdF [data-gd="save"]'); all.forEach((x) => { x.disabled = true; }); const t0 = btn.textContent; btn.textContent = 'جارٍ الحفظ…';
    try { const r = await RPC('guide_save', { p }); closeModal(); G.tab = 'on'; toast(r.sent ? `حُفظت الملاحظة، ووصل الإشعار إلى ${r.sent}.` : 'حُفظت الملاحظة.'); await board(true); load(true); }
    catch (e) { all.forEach((x) => { x.disabled = false; }); btn.textContent = t0; bad(msg(e)); }
  }
  function pick() { modal('<h2>إضافة ملاحظة إرشادية</h2><label>ابحث عن المتدرب بالاسم أو الرقم التدريبي<input type="search" id="gdQ" autocomplete="off" placeholder="3 أحرف أو أرقام على الأقل"></label><div id="gdL" class="gd-l" aria-live="polite"></div><div class="row"><button class="btn" data-act="modal-close">إلغاء</button></div>'); document.getElementById('gdQ').focus(); }
  let qt = 0, FL = [];
  document.addEventListener('input', (e) => {
    if (e.target.id === 'gdQ') { clearTimeout(qt); const q = e.target.value.trim(), box = document.getElementById('gdL'); if (q.length < 3) { box.innerHTML = ''; return; } qt = setTimeout(async () => { let L; try { L = await RPC('guide_find', { p_q: q }); } catch (x) { box.textContent = msg(x); return; } const i = document.getElementById('gdQ'); if (!i || i.value.trim() !== q) return; FL = L;
      box.innerHTML = L.length ? L.map((x, n) => `<button type="button" data-gd="pick" data-i="${n}"><b>${esc(x.name)}</b><small class="sub"><span dir="ltr">${esc(x.id)}</span> • ${x.secs.length === 1 ? 'الشعبة' : 'الشعب'} ${x.secs.map(esc).join('، ')} • ${x.adv ? 'المرشد: ' + esc(x.adv) : 'مرشده بلا حساب مرتبط'}${x.note ? ' • له ملاحظة نشطة' : ''}</small></button>`).join('') : '<p class="sub">لا توجد نتائج.</p>'; }, 300); }
    if (e.target.dataset && e.target.dataset.gdd) { const h = document.getElementById(e.target.id + 'h'); if (h) h.textContent = e.target.value ? HD(e.target.value) : ''; }
  });

  /* ---------- مسؤول المنصة ---------- */
  { const v = VIEWS.users; if (v) VIEWS.users = function () { return v.apply(this, arguments).replace('<button class="btn" data-act="user-viewer">', '<button class="btn" data-act="user-guide">إضافة مشرف إرشاد</button><button class="btn" data-act="user-viewer">') + `<div id="gdA">${admHtml()}</div>`; }; }
  function admHtml() {
    const d = G.adm; if (!d) return '';
    const P = d.people;
    return `<section class="panel"><h2>وحدة التوجيه والإرشاد</h2><p class="sub">مشرف الوحدة يضيف الملاحظات الإرشادية ويحدّثها ويغلقها. لا يطّلع مسؤول المنصة على الملاحظات، ولا يمنح هذه الصفة لنفسه. وكل منح أو سحب يُسجَّل ويصل المشرفين.</p>
      ${P.some((x) => x.on) ? '' : '<div class="gnote warn">لا يوجد مشرف للوحدة بعد. أضف حساباً مستقلاً من «إضافة مشرف إرشاد»، أو امنح الصفة لمدرب.</div>'}
      <div class="tw"><table><thead><tr><th>الاسم</th><th>الحساب</th><th class="n">صفة مشرف الوحدة</th><th></th></tr></thead><tbody>${P.map((x) => `<tr><td><b>${esc(x.name)}</b></td><td>${x.role === 'guide' ? 'مشرف إرشاد مستقل' : 'مدرب'}</td><td class="n">${x.on ? '<span class="chip ok">ممنوحة</span>' : '<span class="chip">لا</span>'}</td><td>${x.role === 'trainer' && x.id !== A.me.id ? `<button class="btn s ${x.on ? 'd' : ''}" data-gd="member" data-id="${esc(x.id)}" data-on="${x.on ? '' : '1'}">${x.on ? 'سحب الصفة' : 'منح الصفة'}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
      <h3>تسجيل التصنيف ووصف الحالة</h3>${d.detail ? `<div class="gnote ok">مفتوح باعتماد ${esc(d.ref || '')} بتاريخ ${HD(d.refDate)} من ${esc(d.org || '')}.</div><button class="btn" data-gd="cfg" data-k="detail">إغلاق تسجيل التفاصيل</button>` : '<div class="gnote info">مغلق. يُفتح بعد اعتماد الجهة المختصة لسياسة تسجيل البيانات الحساسة. التوجيه العملي يعمل دونه.</div><button class="btn" data-gd="cfgopen">تسجيل الاعتماد وفتح التفاصيل</button>'}
      <h3>التشغيل</h3><div class="row"><span class="chip ${d.on ? 'ok' : 'bad'}">${d.on ? 'تعمل' : 'متوقفة'}</span><button class="btn ${d.on ? 'd' : 'p'}" data-gd="cfg" data-k="on">${d.on ? 'إيقاف الملاحظات الإرشادية' : 'تشغيل الملاحظات الإرشادية'}</button><button class="btn" data-gd="admlog">سجل العمليات</button></div></section>`;
  }
  let aAt = 0;
  async function admin(force) {
    if (!able() || !isAdmin() || G.admBusy || (!force && Date.now() - aAt < 30000)) return; G.admBusy = true;
    try { G.adm = await RPC('guide_admin'); } catch (e) { G.adm = null; } G.admBusy = false; aAt = Date.now(); const e = document.getElementById('gdA'); if (e) e.innerHTML = admHtml();
  }
  { const f0 = userForm; userForm = function () { const r = f0.apply(this, arguments), s = document.getElementById('uR'); if (s) { const f = () => { const g = s.value === 'guide'; document.querySelectorAll('#modal form fieldset').forEach((x) => { x.hidden = g; }); const sp = document.getElementById('uS'); if (sp) sp.closest('label').hidden = g; }; s.addEventListener('change', f); f(); } return r; }; }
  { const s0 = SUBMIT.saveUser; SUBMIT.saveUser = async function () { const r = await s0.apply(this, arguments); setTimeout(() => admin(true), 2500); return r; }; }
  /* مصفوفة الصلاحيات: عمود المشرف */
  try {
    PROLE.push(['guide', 'مشرف وحدة التوجيه والإرشاد']); PCAP.forEach(([, rows]) => rows.forEach((r) => { while (r.length < 7) r.push('—'); }));
    PCAP.push(['الملاحظات الإرشادية', [['إضافة ملاحظة وتحديثها وإغلاقها', '—', '—', '—', '—', '—', 'نعم'], ['التصنيف ووصف الحالة', '—', '—', '—', '—', '—', 'بعد تسجيل الاعتماد'], ['العلامة والتوجيه العملي', 'متدربو شعبه المسندة إليه', 'متدربو شعبه ومن يرشدهم', '—', '—', '—', 'نعم'], ['منح صفة المشرف وسحبها', 'لغيره فقط', '—', '—', '—', '—', '—'], ['سجل تدقيق الملاحظات', 'بلا اسم المتدرب', '—', '—', '—', '—', 'كامل']]]);
  } catch (e) { /* المصفوفة للعرض */ }

  /* ---------- حساب المشرف المستقل ---------- */
  let root = null, who = null;
  async function start(me, fresh) {
    who = me; document.getElementById('gate').hidden = true; document.getElementById('shell').hidden = true;
    if (!root) { root = document.createElement('div'); root.id = 'gdsolo'; root.dir = 'rtl'; root.lang = 'ar'; document.body.appendChild(root); }
    root.innerHTML = `<header><div><strong>منصة حاضر</strong><small>وحدة التوجيه والإرشاد • ${COLLEGE}</small></div><div class="row"><span>${esc(me.name)}</span><button class="btn s" data-gd="pw">تغيير كلمة المرور</button><button class="btn s" data-gd="out">تسجيل الخروج</button></div></header><main id="gdB">${boardHtml()}</main>`;
    document.title = 'الملاحظات الإرشادية — منصة حاضر';
    let e; try { e = await RPC('guide_enter', { p_fresh: !!fresh }); } catch (x) { G.err = msg(x); paint(); return; }
    if (e.must) { pwForm(true); return; }
    board(true); setInterval(() => { if (document.visibilityState === 'visible' && !document.getElementById('modal')) board(true); }, 300000);
  }
  function pwForm(must) {
    modal(`<h2>${must ? 'غيّر كلمة المرور المؤقتة' : 'تغيير كلمة المرور'}</h2><form id="gdP" class="stack">${must ? '' : '<label>كلمة المرور الحالية<input type="password" id="gpC" dir="ltr" autocomplete="current-password" required></label>'}<label>كلمة المرور الجديدة<input type="password" id="gpN" dir="ltr" autocomplete="new-password" required></label><label>تأكيد كلمة المرور<input type="password" id="gpR" dir="ltr" autocomplete="new-password" required></label><small class="sub">8 أحرف على الأقل، فيها حرف ورقم، ولا تتضمن اسم المستخدم.</small><div class="gnote bad" id="gdErr" role="alert" hidden></div><div class="row"><button class="btn p">حفظ</button>${must ? '' : '<button type="button" class="btn" data-act="modal-close">إلغاء</button>'}</div></form>`);
    document.getElementById('gdP').onsubmit = async (ev) => {
      ev.preventDefault(); ev.stopPropagation(); const er = document.getElementById('gdErr'), bad = (t) => { er.textContent = t; er.hidden = false; }, p = document.getElementById('gpN').value, b = ev.target.querySelector('.btn.p');
      const why = pwRuleErr(p, document.getElementById('gpR').value, { username: who.username }); if (why) { bad(why); return; }
      b.disabled = true;
      try { if (!must && !(await W.verifyPassword(who.username, document.getElementById('gpC').value))) { b.disabled = false; bad('كلمة المرور الحالية غير صحيحة.'); return; } const f = await pwFields(p); await RPC('guide_pw', { p_salt: f.salt, p_iter: f.iter, p_hash: f.hash }); }
      catch (x) { b.disabled = false; bad(msg(x)); return; }
      closeModal(); toast('تغيّرت كلمة المرور. استخدمها في الدخول القادم.'); if (must) board(true);
    };
  }
  window.HAADER_GUIDE = { start, get state() { return G; } };

  const DO = {
    open: (x) => openTip(x.id), nread: async (x) => { try { await RPC('guide_notif_read', { p_id: +x.id }); } catch (e) { toast(msg(e)); return; } if (solo()) board(true); else load(true); },
    ack: async (x, b) => { b.disabled = true; try { await RPC('guide_ack', { p_id: +x.id }); closeModal(); toast('سُجّل اطلاعك على التوجيه.'); load(true); } catch (e) { b.disabled = false; toast(msg(e)); } },
    hide: () => { W.sstore.set(HK, hid() ? null : '1'); mark(); }, reload: () => { G.err = ''; paint(); board(true); }, new: pick, pick: (x) => { const f = FL[+x.i]; if (!f) return; if (f.note) { closeModal(); toast('لهذا المتدرب ملاحظة نشطة. حدّثها أو أغلقها.'); return; } form({ tid: f.id, name: f.name, key: genId('g') }); },
    tab: (x) => { G.tab = x.k; if (x.k === 'log') { G.log = null; loadLog(); } paint(); }, save: (x, b) => save(!!x.tell, b), pw: () => pwForm(false), out: () => W.signOut(),
    edit: async (x) => { try { form(await RPC('guide_note', { p_id: +x.id })); } catch (e) { toast(msg(e)); } },
    view: async (x) => { let n; try { n = await RPC('guide_note', { p_id: +x.id }); } catch (e) { toast(msg(e)); return; }
      modal(`<h2>الملاحظة الإرشادية ${n.id}</h2><p style="margin:0"><b>${esc(n.name)}</b> <small class="sub" dir="ltr">${esc(n.tid)}</small></p><div class="gd-box"><b>التوجيه العملي</b>${tips(n)}</div><p class="sub">من ${HD(n.starts)} إلى ${HD(n.ends)}${n.review ? ` • المراجعة ${HD(n.review)}` : ''}<br>الأساس: ${n.basis === 'legal' ? 'أساس نظامي' : 'موافقة المتدرب الصريحة'}${n.basis_ref ? ' • ' + esc(n.basis_ref) : ''}</p>${G.b && G.b.detail ? `<div class="gd-lock"><b>تفاصيل الحالة: لمشرفي الوحدة وحدهم</b><div>${n.cat ? CAT[n.cat] : 'بلا تصنيف'}</div><div>${esc(n.detail || 'لا يوجد وصف.')}</div></div>` : ''}<div class="row"><button class="btn" data-act="modal-close">إغلاق</button></div>`); },
    close: (x) => { const n = G.b.notes.find((q) => String(q.id) === x.id); modal(`<h2>إغلاق الملاحظة الإرشادية</h2><p>تختفي العلامة والتوجيه لمن يرتبط بالمتدرب <b>${esc(n.name)}</b>. لا تُعدَّل الملاحظة بعد إغلاقها.</p><label>سبب الإغلاق باختصار، دون ظروف خاصة<input type="text" id="gdW" maxlength="200" value="انتهت الحاجة إلى التوجيه"></label><div class="row"><button class="btn d" data-gd="closeok" data-id="${n.id}">إغلاق الملاحظة</button><button class="btn" data-act="modal-close">رجوع</button></div>`); },
    closeok: async (x, b) => { b.disabled = true; try { await RPC('guide_close', { p_id: +x.id, p_why: document.getElementById('gdW').value }); closeModal(); toast('أُغلقت الملاحظة.'); await board(true); load(true); } catch (e) { b.disabled = false; toast(msg(e)); } },
    member: async (x, b) => { b.disabled = true; try { await RPC('guide_member_set', { p_id: x.id, p_on: !!x.on }); toast(x.on ? 'مُنحت الصفة. تظهر الصفحة للمدرب عند فتحه المنصة.' : 'سُحبت الصفة.'); } catch (e) { toast(msg(e)); } admin(true); },
    cfg: async (x, b) => { b.disabled = true; try { await RPC('guide_cfg_set', { p: { [x.k]: x.k === 'on' ? !G.adm.on : false } }); toast('حُفظ الإعداد.'); } catch (e) { toast(msg(e)); } admin(true); load(true); },
    cfgopen: () => modal('<h2>فتح تسجيل تفاصيل الحالة</h2><p>سجّل الاعتماد الذي يجيز للوحدة تسجيل بيانات صحية أو نفسية أو أسرية أو مالية.</p><form class="stack"><label>الجهة التي اعتمدت<input type="text" id="gaO" maxlength="160"></label><label>رقم الاعتماد أو المستند<input type="text" id="gaR" maxlength="120"></label><label>تاريخ الاعتماد<input type="date" id="gaD" data-gdd="1"><small class="sub" id="gaDh"></small></label><div class="gnote bad" id="gdErr" role="alert" hidden></div><div class="row"><button type="button" class="btn p" data-gd="cfgsave">تسجيل الاعتماد وفتح التفاصيل</button><button type="button" class="btn" data-act="modal-close">إلغاء</button></div></form>'),
    cfgsave: async (x, b) => { const v = (i) => document.getElementById(i).value.trim(); b.disabled = true; try { await RPC('guide_cfg_set', { p: { detail: true, org: v('gaO'), ref: v('gaR'), refDate: v('gaD') } }); closeModal(); toast('فُتح تسجيل التفاصيل لمشرفي الوحدة.'); admin(true); } catch (e) { b.disabled = false; const er = document.getElementById('gdErr'); er.textContent = msg(e); er.hidden = false; } },
    admlog: async () => { let L; try { L = await RPC('guide_logs', { p_limit: 200 }); } catch (e) { toast(msg(e)); return; } modal(`<h2>سجل الملاحظات الإرشادية</h2><p class="sub">يعرض المستخدم والوقت والإجراء دون المتدرب.</p>${logHtml(L, false)}<div class="row"><button class="btn" data-act="modal-close">إغلاق</button></div>`); },
  };
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-gd]'); if (!b || !DO[b.dataset.gd]) return; e.preventDefault(); e.stopPropagation(); DO[b.dataset.gd](b.dataset, b); }, true);
})();
