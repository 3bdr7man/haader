/* ====================================================================
   استثناء قبل الاختبار النهائي (الرمز «ث»)
   - المعيار والتطبيق على الخادم (supabase/19_exc.sql): المحروم بالغياب ونسبة غيابه 35% فأقل.
   - الأثر: «غ» → «ث» (حاضر في رايات عبر الجسر)، «سحب» → «أعيد من الحرمان»، والمتدرب بالأخضر الغامق.
   - الأصل محفوظ في ملاحظة كل خانة وفي سجل التشغيل، والتراجع يعيد ما غيّره التشغيل فقط.
   - هذه الصفحة: التقرير التفصيلي لكل الشعب، ومعاينة التطبيق وتشغيله والتراجع عنه، وتصدير Excel.
   ==================================================================== */
if (document.getElementById('shell')) (() => {
  const W = window.HAADER_WEB || null;
  const REFRESH = () => { if (W && W.bump) ['marks', 'notes', 'meta', 'exc'].forEach((c) => W.bump(c)); };
  const SRV = (fn, a) => (W ? W.rpc(fn, a || {}) : Promise.reject(new Error('الإجراءات من الرابط الرسمي للمنصة.')));
  const MAX = 0.35;
  const errMsg = (e, d) => (e && e.message && /[؀-ۿ]/.test(e.message) ? e.message : d);
  const fmtAt = (iso) => { if (!iso) return '—'; try { return new Date(iso).toLocaleString('ar-SA-u-nu-latn', { timeZone: 'Asia/Riyadh', dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return iso; } };
  const P = (x) => (x == null ? '—' : (x * 100).toFixed(1) + '%');
  A.raw.exc = A.raw.exc || {};
  try { if (Array.isArray(HCOLS) && !HCOLS.includes('exc')) HCOLS.push('exc'); } catch (e) { /* */ }
  { const o = boot; boot = async function () { await o(); if (typeof db !== 'undefined' && db) { try { gWatch('exc'); } catch (e) { /* */ } } }; }
  NAV.forEach(([g, items]) => { if (g === '' && !items.some((x) => x[0] === 'exc')) { const i = items.findIndex((x) => x[0] === 'dreq'); items.splice(i >= 0 ? i + 1 : items.length, 0, ['exc', 'استثناء قبل الاختبار النهائي']); } });
  const seeAll = () => !!(A.me && (isAdmin() || A.me.role === 'head' || isViewer()));
  const owns = (crn) => !!(A.me && !isViewer() && secOwner(crn) === A.me.id);
  const E = { open: {}, prev: null, busy: false };

  /* ---------- الحسابات ---------- */
  function trainees(sec) {
    const m = A.m;
    return sec.rows.map((r) => {
      const st = H.stat(m, sec, r), real = /تم سحبه/.test(r.name || '');
      const orig = st.absent + (st.excN || 0), den = st.denom || 0;
      const origRate = den > 0 ? orig / den : null;
      const [, dep] = H.limits(m, sec);
      let status, tone;
      if (real) { status = 'مسحوب'; tone = ''; }
      else if (st.excR) { status = 'استثناء «ث» — أعيد من الحرمان'; tone = 'exc'; }
      else if (st.reinst) { status = 'أعيد من الحرمان'; tone = 'ok'; }
      else if (st.withdrawn && orig < dep) { status = 'منسحب'; tone = ''; }
      else if (orig >= dep) { status = origRate !== null && origRate <= MAX ? 'مستحق للاستثناء (لم يُطبَّق)' : 'محروم — تجاوز 35%'; tone = origRate !== null && origRate <= MAX ? 'warn' : 'bad'; }
      else { status = 'منتظم'; tone = ''; }
      return { id: r.id, name: r.name, real, orig, den, origRate, rate: st.withdrawn ? null : (den > 0 ? st.absent / den : null), excN: st.excN || 0, excR: st.excR, reinst: st.reinst, status, tone, dep };
    });
  }
  function syncState(sec) {
    const m = A.m, map = (A.raw.meta.rayat && A.raw.meta.rayat.synced) || {};
    const ds = sec.dates.filter((d) => sec.rows.some((r) => H.code(m, sec.crn, r.id, d) === 'ث'));
    if (!ds.length) return { n: 0, ok: 0, txt: 'لا خانات «ث»', tone: '' };
    let ok = 0, bad = 0;
    ds.forEach((d) => { const rec = map[sec.crn + '_' + H.dk(d)]; if (rec && rec.st !== 'fail' && rec.h === H.lectureHash(m, sec, d)) { if (rec.d) bad++; else ok++; } });
    const pend = ds.length - ok - bad;
    return { n: ds.length, ok, bad, pend, txt: pend ? `بانتظار المزامنة: ${pend} من ${ds.length} محاضرة` : bad ? `${bad} محاضرة فيها خلاف مع رايات` : `متزامنة (${ds.length} محاضرة)`, tone: pend ? 'warn' : bad ? 'bad' : 'ok' };
  }
  function report() {
    const secs = (A.m ? A.m.sections : []).filter((s) => seeAll() || secOwner(s.crn) === (A.me && A.me.id));
    return secs.map((sec) => {
      const T = trainees(sec), act = T.filter((t) => !t.real);
      return { sec, T, total: sec.rows.length, le: act.filter((t) => t.origRate !== null && t.origRate <= MAX).length, gt: act.filter((t) => t.origRate !== null && t.origRate > MAX).length,
        rein: T.filter((t) => t.reinst).length, exc: T.filter((t) => t.excR).length, due: T.filter((t) => t.tone === 'warn').length, sync: syncState(sec) };
    });
  }

  /* ---------- الصفحة ---------- */
  VIEWS.exc = () => {
    const R = report(), runs = Object.values(A.raw.exc || {}).filter((x) => x && x.id).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const sum = (k) => R.reduce((a, x) => a + x[k], 0);
    const mine = R.some((x) => owns(x.sec.crn));
    const head = gHead('استثناء قبل الاختبار النهائي', 'المحروم بالغياب ونسبة غيابه 35% فأقل يُستثنى قبل الاختبار النهائي: خانات «غ» تصبح «ث» وتُحتسب حضوراً، والأصل محفوظ.',
      `<button class="btn s" data-act="exc-xl">تصدير Excel</button>${W && mine ? '<button class="btn p" data-act="exc-prev">معاينة التطبيق</button>' : ''}`);
    const rule = `<div class="gnote info"><b>القاعدة:</b> نسبة الغياب = الغياب ÷ محاضرات الفصل التدريبية (دون الإجازات والملغاة)، كما تحسبها المنصة. المستحق: من بلغ حد الحرمان بالغياب ونسبته 35% فأقل.
      <br><b>في الكشف:</b> «غ» ← <i class="c c-t">ث</i>، و«سحب» ← «أعيد من الحرمان»، ويظهر المتدرب <span class="t3 nm-t">بالأخضر الغامق</span>. الرمز الأصلي في ملاحظة كل خانة وفي سجل التشغيل.
      <br><b>رايات:</b> «ث» تُرسل «حاضر» عبر «جسر حاضر» في صفحة المزامنة، ولا يُكتب في رايات شيء إلا بضغطك «تطبيق» في تبويب رايات.${!W ? '<br>نسخة للاطلاع: التطبيق والتراجع من الرابط الرسمي.' : ''}</div>`;
    const tiles = `<div class="tiles"><div class="tile"><b>${sum('total')}</b><span>المتدربون في الشعب</span></div><div class="tile ok"><b>${sum('le')}</b><span>نسبة غيابهم 35% فأقل</span></div><div class="tile bad"><b>${sum('gt')}</b><span>تجاوزوا 35%</span></div><div class="tile"><b>${sum('rein')}</b><span>المعادون من الحرمان</span><small>منهم ${sum('exc')} بالاستثناء</small></div><div class="tile ${sum('due') ? 'warn' : ''}"><b>${sum('due')}</b><span>مستحقون لم يُطبَّق عليهم</span></div></div>`;
    const tbl = `<div class="tw"><table class="exc-t"><thead><tr><th>المقرر</th><th class="n">الشعبة</th><th>النوع</th><th class="n">المتدربون</th><th class="n">35% فأقل</th><th class="n">أكثر من 35%</th><th class="n">المعادون</th><th>المزامنة مع رايات</th><th></th></tr></thead><tbody>${R.map((x) => `<tr>
      <td>${esc(x.sec.course)}</td><td class="n">${esc(x.sec.crn)}</td><td>${esc(x.sec.kind || 'نظري')}</td><td class="n">${x.total}</td><td class="n">${x.le}</td><td class="n">${x.gt}</td><td class="n">${x.rein}${x.exc ? ` <small>(${x.exc} «ث»)</small>` : ''}</td>
      <td>${x.sync.tone ? `<span class="chip ${x.sync.tone}">${esc(x.sync.txt)}</span>` : `<span class="sub">${esc(x.sync.txt)}</span>`}${x.sync.pend && owns(x.sec.crn) ? ' <button class="btn s" data-act="h-go" data-v="sync">المزامنة</button>' : ''}</td>
      <td><button class="btn s" data-act="exc-open" data-crn="${esc(x.sec.crn)}">${E.open[x.sec.crn] ? 'إخفاء' : 'المتدربون'}</button></td></tr>
      ${E.open[x.sec.crn] ? `<tr class="exc-det"><td colspan="9"><table><thead><tr><th>المتدرب</th><th class="n">الغياب الأصلي</th><th class="n">من</th><th class="n">نسبة الغياب</th><th class="n">النسبة الآن</th><th class="n">«ث»</th><th>الحالة</th></tr></thead><tbody>${x.T.slice().sort((a, b) => (b.origRate || 0) - (a.origRate || 0)).map((t) => `<tr>
        <td><span class="t3 ${t.excR ? 'nm-t' : ''}">${esc(t.name)}</span><br><small class="n">${esc(t.id)}</small></td><td class="n">${t.orig}</td><td class="n">${t.den}</td><td class="n">${P(t.origRate)}</td><td class="n">${P(t.rate)}</td><td class="n">${t.excN || ''}</td>
        <td>${t.tone === 'exc' ? `<span class="chip exc">${esc(t.status)}</span>` : t.tone ? `<span class="chip ${t.tone}">${esc(t.status)}</span>` : esc(t.status)}</td></tr>`).join('')}</tbody></table></td></tr>` : ''}`).join('')}</tbody></table></div>`;
    const runsH = runs.length ? `<h3>سجل التشغيل</h3><div class="tw"><table><thead><tr><th>التشغيل</th><th>الوقت</th><th>بواسطة</th><th class="n">المتدربون</th><th class="n">الخانات</th><th>الحالة</th><th></th></tr></thead><tbody>${runs.map((r) => `<tr><td class="n" dir="ltr">${esc(r.id)}</td><td>${fmtAt(r.at)}</td><td>${esc(r.byName || '')}</td><td class="n">${(r.items || []).length}</td><td class="n">${r.cells || 0}</td>
      <td>${r.status === 'undone' ? `<span class="chip" title="${esc((r.undo || {}).why || '')}">متراجع عنه ${fmtAt((r.undo || {}).at)}</span>` : '<span class="chip ok">مطبَّق</span>'}</td>
      <td>${W && r.status === 'applied' && A.me && r.by === A.me.id ? `<button class="btn s" data-act="exc-undo" data-id="${esc(r.id)}">تراجع</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '';
    return `${head}${rule}${tiles}${tbl}${runsH}`;
  };
  ['exc-open', 'exc-xl', 'modal-close'].forEach((a) => VIEW_ACTS.add(a));
  ACT['exc-open'] = (e) => { const c = e.dataset.crn; E.open[c] = !E.open[c]; render(true); };

  /* ---------- المعاينة والتطبيق ---------- */
  ACT['exc-prev'] = async (e) => {
    e.disabled = true;
    try {
      const p = await SRV('exc_apply', { p_dry: true }); E.prev = p;
      const it = p.items || [];
      modal(`<h2>معاينة الاستثناء قبل الاختبار النهائي</h2>
        ${it.length ? `<div class="gnote info">سيُطبَّق على <b>${it.length}</b> متدرب في شعبك، و<b>${p.cells}</b> خانة: «غ» ← «ث» و«سحب» ← «أعيد من الحرمان». الأصل يُحفظ في ملاحظة كل خانة، ويمكن التراجع.</div>
        <div class="tw"><table><thead><tr><th>المتدرب</th><th>المقرر والشعبة</th><th class="n">الغياب</th><th class="n">النسبة</th><th class="n">«غ» ← «ث»</th><th class="n">«سحب»</th></tr></thead><tbody>${it.map((x) => `<tr><td>${esc(x.name)}<br><small class="n">${esc(x.tid)}</small></td><td>${esc(x.course)} <small class="n">${esc(x.crn)}</small></td><td class="n">${x.absent} من ${x.denom}</td><td class="n">${P(x.rate)}</td><td class="n">${x.changes.filter((c) => c.prev === 'غ').length}</td><td class="n">${x.changes.filter((c) => c.prev === 'سحب').length}</td></tr>`).join('')}</tbody></table></div>` : '<div class="gnote">لا يوجد مستحق جديد في شعبك.</div>'}
        ${(p.skipped || []).length ? `<details><summary>لا يشملهم الاستثناء (${p.skipped.length})</summary><ul>${p.skipped.map((x) => `<li>${esc(x.name)} <small class="n">${esc(x.tid)}</small> — ${esc(x.crn)}: ${esc(x.why)}${x.rate != null ? ` (${P(x.rate)})` : ''}</li>`).join('')}</ul></details>` : ''}
        <div class="row">${it.length ? '<button class="btn p" data-act="exc-go">تطبيق الاستثناء</button>' : ''}<button class="btn" data-act="modal-close">إغلاق</button></div>`);
      const b = $('#modal .box'); if (b) b.classList.add('wide');
    } catch (x) { toast(errMsg(x, 'تعذرت المعاينة.')); }
    e.disabled = false;
  };
  ACT['exc-go'] = async (e) => {
    e.disabled = true;
    try { const r = await SRV('exc_apply', { p_dry: false }); closeModal(); REFRESH(); toast(`طُبّق الاستثناء على ${(r.items || []).length} متدرب و${r.cells} خانة. ارفع التغييرات لرايات من صفحة المزامنة.`); }
    catch (x) { toast(errMsg(x, 'تعذر التطبيق.')); e.disabled = false; }
  };
  ACT['exc-undo'] = (e) => {
    const id = e.dataset.id;
    modal(`<h2>التراجع عن التشغيل <span class="n" dir="ltr">${esc(id)}</span></h2><div class="gnote warn">يُعاد ما غيّره التشغيل في الكشف (ما لم يُعدَّل بعده)، ويخرج المتدربون من المعادين، ويبقى التشغيل في السجل «متراجع عنه». إن كانت الخانات قد رُفعت لرايات فارفعها مجدداً بعد التراجع.</div>
      <label>سبب التراجع (إلزامي)<textarea id="excWhy" rows="2" style="width:100%"></textarea></label><div class="row"><button class="btn bad" data-act="exc-undo-go" data-id="${esc(id)}">تأكيد التراجع</button><button class="btn" data-act="modal-close">رجوع</button></div>`);
  };
  ACT['exc-undo-go'] = async (e) => {
    const why = ($('#excWhy') || {}).value || ''; if (why.trim().length < 3) { toast('سبب التراجع إلزامي.'); return; }
    e.disabled = true;
    try { const r = await SRV('exc_undo', { p_run: e.dataset.id, p_why: why }); closeModal(); REFRESH(); toast(`تم التراجع عن ${r.cells} خانة.`); }
    catch (x) { toast(errMsg(x, 'تعذر التراجع.')); e.disabled = false; }
  };

  /* ---------- تصدير Excel ---------- */
  const loadXL = () => (window.ExcelJS ? Promise.resolve() : new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/exceljs-4.4.0.min.js'; s.onload = () => res(); s.onerror = () => rej(new Error('تعذر تحميل مكتبة Excel.')); document.head.appendChild(s); }));
  ACT['exc-xl'] = async () => {
    try {
      await loadXL();
      const R = report(), wb = new window.ExcelJS.Workbook();
      wb.creator = 'منصة حاضر'; wb.created = new Date();
      const style = (ws, widths) => { ws.views = [{ rightToLeft: true, state: 'frozen', ySplit: 1 }]; ws.columns.forEach((c, i) => { c.width = widths[i] || 14; }); const h = ws.getRow(1); h.font = { bold: true, color: { argb: 'FFFFFFFF' } }; h.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0E787D' } }; h.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; };
      const s1 = wb.addWorksheet('ملخص الشعب');
      s1.addRow(['المقرر', 'رقم الشعبة', 'نوع الشعبة', 'إجمالي المتدربين', 'نسبة غيابهم 35% فأقل', 'تجاوزوا 35%', 'المعادون من الحرمان', 'منهم بالاستثناء «ث»', 'حالة المزامنة مع رايات']);
      R.forEach((x) => s1.addRow([x.sec.course, x.sec.crn, x.sec.kind || 'نظري', x.total, x.le, x.gt, x.rein, x.exc, x.sync.txt]));
      style(s1, [26, 12, 10, 14, 16, 12, 16, 16, 30]);
      const s2 = wb.addWorksheet('المتدربون');
      s2.addRow(['المقرر', 'رقم الشعبة', 'نوع الشعبة', 'الرقم التدريبي', 'اسم المتدرب', 'الغياب الأصلي', 'محاضرات الفصل', 'نسبة الغياب', 'النسبة الآن', 'خانات «ث»', 'الحالة']);
      R.forEach((x) => x.T.forEach((t) => {
        const row = s2.addRow([x.sec.course, x.sec.crn, x.sec.kind || 'نظري', t.id, t.name, t.orig, t.den, t.origRate, t.rate, t.excN, t.status]);
        row.getCell(8).numFmt = '0.0%'; row.getCell(9).numFmt = '0.0%';
        if (t.excR) row.getCell(5).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14532D' } }, row.getCell(5).font = { color: { argb: 'FFFFFFFF' }, bold: true };
      }));
      style(s2, [24, 11, 9, 13, 32, 11, 12, 11, 11, 10, 30]);
      const buf = await wb.xlsx.writeBuffer();
      await save(`تقرير الاستثناء قبل الاختبار النهائي - ${todayISO()}.xlsx`, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    } catch (x) { toast(errMsg(x, 'تعذر التصدير.')); }
  };
  window.HAADER_EXC = { report, trainees, syncState };
})();
