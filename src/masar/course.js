  // =====================================================================
  // أسابيع المقرر ولاباته ودرجاتها والمتأخر منها و«اختبر نفسك» (3.3.0)
  // - المحتوى (الشرح والأسئلة) بيانات في قاعدة المنصة، لا في هذه الشيفرة: config/stq ما اعتُمد للمتدربين، وxap/st_draft المسودات للمدربين.
  // - تقدم المراجعة في S.st داخل تقدم المتدرب نفسه، فيتبع الفصل والجهاز. لا يدخل في labScore ولا في أي درجة.
  // =====================================================================
  const CX = { qs: [], labs: {}, weeks: {}, since: {}, at: '', got: false, draft: null, open: {} };
  const cxT = t => esc(t).replace(/[A-Za-z0-9_(*][\x21-\x25\x27-\x3b\x3d\x3f-\x7E]*(?: +[A-Za-z0-9_(*#][\x21-\x25\x27-\x3b\x3d\x3f-\x7E]*)*/g, x => { const m = x.match(/^(.*?)([:.,;!]*)$/); return /^\d+$/.test(m[1]) || !m[1] ? x : `<bdi dir="ltr">${m[1]}</bdi>${m[2]}`; });
  const cxN = (n, a, b, c, d) => n === 1 ? a : n === 2 ? b : n >= 3 && n <= 10 ? `${n} ${c}` : `${n} ${d}`;
  const cxLabs = n => cxN(n, 'لاب واحد', 'لابان', 'لابات', 'لابًا');
  const cxQs = n => cxN(n, 'سؤال واحد', 'سؤالان', 'أسئلة', 'سؤالًا');
  const cxTrainee = () => !!S.student && !navStaff();

  // ---------- المحتوى المعتمد ----------
  const CXQ = { mc: 'اختيار من متعدد', cmd: 'اختر الأمر الصحيح', out: 'تحليل ناتج', ord: 'رتّب الخطوات' };
  const cxStr = (v, n) => String(v == null ? '' : v).slice(0, n);
  function cxClean(d) {
    const pairs = (a, n) => (Array.isArray(a) ? a : []).slice(0, 12).filter(Array.isArray).map(r => r.slice(0, n).map(v => cxStr(v, 400))), list = a => (Array.isArray(a) ? a : []).slice(0, 12).map(v => cxStr(v, 400));
    const o = { at: cxStr(d && d.at, 20), qs: [], labs: {}, weeks: {}, since: {} }; if (!d || typeof d !== 'object') return o;
    for (const q of (Array.isArray(d.qs) ? d.qs : []).slice(0, 600)) {
      if (!q || !/^[wl]:[\w-]{1,20}$/.test(q.k || '') || !/^[\w-]{1,30}$/.test(q.id || '') || !CXQ[q.t] || !Array.isArray(q.o) || q.o.length < 2) continue;
      if (q.t !== 'ord' && !(Number.isInteger(q.a) && q.a >= 0 && q.a < q.o.length)) continue;
      o.qs.push({ id: q.id, k: q.k, t: q.t, q: cxStr(q.q, 600), pre: cxStr(q.pre, 1500), o: q.o.slice(0, 8).map(v => cxStr(v, 300)), a: q.t === 'ord' ? 0 : q.a, hs: list(q.hs).slice(0, 3), x: cxStr(q.x, 900), obj: cxStr(q.obj, 200), src: cxStr(q.src, 200), ok: q.ok ? 1 : 0 });
    }
    for (const [k, v] of Object.entries(d.labs || {})) if (v && /^[\w-]{1,20}$/.test(k)) o.labs[k] = { goal: cxStr(v.goal, 500), need: list(v.need), con: pairs(v.con, 2), exp: pairs(v.exp, 2), err: pairs(v.err, 3), ok: v.ok ? 1 : 0 };
    for (const [k, v] of Object.entries(d.weeks || {})) if (v && /^[\w-]{1,20}$/.test(k)) o.weeks[k] = { sum: cxStr(v.sum, 900), pts: list(v.pts), cmds: pairs(v.cmds, 2), note: cxStr(v.note, 400), ok: v.ok ? 1 : 0 };
    for (const [k, v] of Object.entries(d.since || {})) if (/^[wl]:[\w-]{1,20}$/.test(k)) o.since[k] = cxStr(v, 20);
    return o;
  }
  async function cxLoad() {
    if (!DB || CX.got) return; CX.got = true;
    try { const d = await DB.doc('config/stq').get(); if (d.exists) Object.assign(CX, cxClean(d.data())); } catch (e) { CX.got = false; return; }
    calm('cx', () => { try { if (cur.lab && !cur.lab.xm) keepDraft(renderSheet); renderSide(); for (const id of ['home', 'lessons', 'mygrades', 'selftest']) { const P = NAV.pages.get(id); if (P && P.refresh && !P.m.hidden) P.refresh(); } bellPaint(); } catch (e) { logErr('js', e); } }, 0);
  }
  const cxSet = k => CX.qs.filter(q => q.k === k);

  // ---------- الأسبوع ومحتواه ----------
  const cxKeyOf = w => (TERM.PLAN.find(p => p.w === w) || {}).key || '';
  const cxWkLabs = w => { const L = CLESSONS.forWeek(w); return ALL.filter(l => BASE_LAB(l) && inCourse(l) && L.some(x => x.labs.includes(l.id))); };
  const cxCal = w => TERM.known() ? TERM.CAL.find(c => c.short === w) || null : null;
  const cxEnd = c => (c.e - 25569 + 1) * 864e5 - 3 * 36e5;   // منتصف ليل آخر يوم في الأسبوع بتوقيت الرياض
  const cxDay = t => new Date(t - 6e4).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { timeZone: 'Asia/Riyadh', day: 'numeric', month: 'long' });
  const cxPhase = w => { const c = cxCal(w); if (!c || ttOther()) return ''; const n = Date.now(); return n >= cxEnd(c) ? 'past' : n >= (c.s - 25569) * 864e5 - 3 * 36e5 ? 'now' : 'next'; };
  // أسابيع اللاب من توصيف المقرر. ما لا يرد فيه فهو تجربة إضافية بلا موعد
  const cxWeeks = l => BASE_LAB(l) ? TERM.PLAN.filter(p => CLESSONS.forWeek(p.w).some(x => x.labs.includes(l.id))) : [];
  function cxDue(l) {   // ما حدده المدرب أولًا، ثم نهاية آخر أسبوع يرد فيه اللاب
    const c = hwCfg(l), d = c ? c.vis === 'show' && (c.due || c.close) : dlOf(l); if (d) return { t: Date.parse(d), set: 1 }; if (c) return null;
    const w = cxWeeks(l).pop(), k = w && cxCal(w.w); return k ? { t: cxEnd(k), w: w.w } : null;
  }

  // ---------- حالة المراجعة ----------
  // لكل سؤال: n محاولاته، ok صحت إجابته، h تلميحات فُتحت، x عُرض شرحه. يكتمل النشاط بمحاولة كل سؤال ثم تغذيته الراجعة، لا بالإجابة الصحيحة من أول مرة
  const cxRec = k => { S.st = S.st || {}; const r = S.st[k] = S.st[k] || { q: {} }; r.q = r.q || {}; return r; };
  function cxStat(k) {
    const Q = cxSet(k), r = (S.st || {})[k], q = (r && r.q) || {}; let done = 0, ok = 0, n = 0, h = 0;
    for (const x of Q) { const a = q[x.id]; if (!a) continue; n += a.n || 0; h += a.h || 0; if (a.ok) ok++; if (a.ok || a.x) done++; }
    return { n: Q.length, done, ok, tries: n, hints: h, runs: (r && r.runs) || 0, full: Q.length > 0 && done === Q.length, best: Q.length > 0 && ok === Q.length, at: r && r.at };
  }
  const cxStLbl = s => !s.n ? '' : s.best ? 'مكتملة، وكل إجاباتها صحيحة' : s.full ? `مكتملة، والصحيح ${s.ok} من ${s.n}` : s.tries ? `أجبت ${s.done} من ${s.n}` : 'لم تبدأ';
  function cxSum() { const o = {}; for (const k of new Set(CX.qs.map(q => q.k))) { const s = cxStat(k); if (s.tries) o[k] = [s.done, s.n, s.ok, s.tries, s.hints, s.full ? 1 : 0, s.at || '']; } return o; }

  // ---------- حالة اللاب: الدرجة والإكمال والإتقان ثلاثة أشياء منفصلة ----------
  function cxLab(l) {
    const sc = labScore(l), st = S.labs[l.id] || {}, q = Object.values(st.q || {}), rv = cxStat('l:' + l.id); const started = sc.got > 0 || Object.keys(st.t || {}).length > 0 || q.length > 0;
    const m = !started && !rv.tries ? 'no' : sc.done && (!rv.n || rv.full) ? 'yes' : 'part';
    const d = cxDue(l), late = cxTrainee() && !ttOther() && !sc.done && !!d && d.t > CX_FROM && Date.now() > d.t;
    return { sc, st, done: sc.done, started, m, rv, tries: q.reduce((a, r) => a + (r.tries || 0), 0), hints: q.filter(r => r.hint).length, due: d, late };
  }
  const CXM = { yes: ['أتقنتها', 'c-ok', 'badge-check'], part: ['قيد الإتقان', 'c-info', 'repeat'], no: ['لم تبدأ', ''] };
  const cxChip = (t, c, ic) => `<span class="xchip ${c}">${ic ? luSvg(ic) : ''}${t}</span>`;
  const cxDoneChip = x => x.done ? cxChip('مكتملة', 'c-ok', 'circle-check') : x.started ? cxChip('قيد التنفيذ', 'c-info', 'play') : cxChip('لم تبدأ', '');

  // ---------- المتأخر: من تقويم الفصل النشط وحده، فيبدأ الفصل الجديد بلا متأخرات ----------
  // المراجعة لا تُعد متأخرة إلا إذا نُشرت قبل نهاية أسبوعها، فلا يُحاسب المتدرب على ما لم يكن متاحًا له
  // وما حلّ موعده قبل بدء التنبيه لا يُعد متأخرًا: إنجاز المتدربين قبل نقل مسار إلى الدخول الموحد (2026-12-25) محفوظ في أجهزتهم لا في المنصة، فلا يُحكم عليه منها
  const CX_FROM = Date.parse('2027-01-17T00:00:00+03:00');
  const cxRevDue = p => { const c = cxCal(p.w), at = Date.parse(String(CX.since['w:' + p.key] || CX.at || '').replace(' ', 'T') + ':00+03:00'); return c && at < cxEnd(c) && cxEnd(c) > CX_FROM ? cxEnd(c) : null; };
  function cxLate() {
    if (!S.student || S.student.trainer || ttOther()) return [];
    const L = ALL.filter(l => !l.exam && inCourse(l)).map(l => ({ l, x: cxLab(l) })).filter(o => o.x.late).map(o => ({ k: 'lab', l: o.l, t: o.x.due.t, set: o.x.due.set, w: (cxWeeks(o.l).pop() || {}).w || '', go: 'lab-' + o.l.id }));
    for (const p of TERM.PLAN) { const t = cxRevDue(p), s = cxStat('w:' + p.key); if (t && s.n && !s.full && Date.now() > t) L.push({ k: 'rev', t, w: p.w, p, go: 'selftest-w_' + p.key }); }
    return L.sort((a, b) => a.t - b.t || (a.k === 'lab' ? -1 : 1));
  }
  const cxAgo = t => { const d = Math.floor((Date.now() - t) / 864e5); return d < 1 ? 'منذ اليوم' : d === 1 ? 'منذ يوم' : d === 2 ? 'منذ يومين' : d <= 10 ? `منذ ${d} أيام` : `منذ ${d} يومًا`; };
  const cxLateNm = o => o.k === 'lab' ? `${esc(o.l.code)} ${cxT(shortTitle(o.l))}` : `مراجعة درس «${esc(o.p.ar)}»`;
  function cxLateCard(max) {
    const L = cxLate(); if (!L.length) return ''; const labs = L.filter(o => o.k === 'lab'), rev = L.length - labs.length, bad = Date.now() - L[0].t > 7 * 864e5, f = L[0], W = new Set(L.map(o => o.w)).size;
    return `<section class="cxlate ${bad ? 'bad' : 'warn'}" id="cxLate" role="status" aria-label="تنبيه بالمتأخر"><span class="cxli" aria-hidden="true">${luSvg('alarm-clock')}</span><div class="cxlb"><h3>لديك متأخرات: ${[labs.length ? cxLabs(labs.length) : '', rev ? cxN(rev, 'مراجعة درس واحد', 'مراجعة درسين', 'مراجعات دروس', 'مراجعة درس') : ''].filter(Boolean).join(' و')}${W > 1 ? ` من ${cxN(W, 'أسبوع', 'أسبوعين', 'أسابيع', 'أسبوعًا')}` : ''}</h3>
      <ul>${L.slice(0, max || 3).map(o => `<li><b>${cxLateNm(o)}</b><span>${o.w ? esc(wkName(o.w)) + '، ' : ''}كان موعده ${cxDay(o.t)} (${cxAgo(o.t)})</span></li>`).join('')}</ul>
      <p>${luSvg('arrow-left')}<b>الخطوة التالية:</b> ابدأ بالأقدم. ما تنجزه الآن يُحسب لك${DEAD.mode === 'lock' ? ' ما لم يُقفل موعده' : ''}.</p>
      <div class="acts st"><button type="button" class="btn" data-go="${f.go}">${f.k === 'lab' ? `افتح ${esc(f.l.code)}` : 'ابدأ المراجعة'}</button>${labs.length > 1 ? `<button type="button" class="btn ghost" data-go="mygrades-late">كل اللابات المتأخرة (${labs.length})</button>` : ''}${rev > 1 ? `<button type="button" class="btn ghost" data-go="selftest">المراجعات المتأخرة (${rev})</button>` : ''}</div></div></section>`;
  }

  // ---------- صفحة «درجات اللابات» ----------
  let CXF = 'all';
  function cxGrades(tab) {
    if (tab) CXF = tab; const m = el('<div class="modal cxp"><div class="box"><div id="cxG"></div><div class="acts"><button type="button" class="btn ghost" id="cxX">إغلاق</button></div></div></div>'); pageIn(m, { id: 'mygrades', t: 'درجات اللابات', x: '#cxX' });
    const paint = () => {
      const gs = gradeSrc(S.student.sec), G = gradeModel(gs), gr = gradeOf(id => { const l = ALL.find(x => x.id === id); return l ? labScore(l).pct : 0; }, gs), mx = {}; for (const M of G.mods) for (const x of M.labs) mx[x.id] = x.max;
      const R = ALL.filter(l => !l.exam).map(l => ({ l, x: cxLab(l), w: cxWeeks(l) })), n = R.length || 1, late = R.filter(r => r.x.late).length, dn = R.filter(r => r.x.done).length, ms = R.filter(r => r.x.m === 'yes').length;
      const ok = { all: () => 1, todo: r => !r.x.done, late: r => r.x.late, done: r => r.x.done }[CXF] || (() => 1), used = new Set();
      const note = r => { const o = [], x = r.x; if (x.tries) o.push(cxN(x.tries, 'محاولة واحدة', 'محاولتان', 'محاولات', 'محاولة') + ' في أسئلته'); if (x.hints) o.push(cxN(x.hints, 'تلميح واحد', 'تلميحان', 'تلميحات', 'تلميحًا')); if (x.rv.n) o.push('المراجعة: ' + cxStLbl(x.rv)); if (x.st.late) o.push('سُلّم متأخرًا'); if (x.st.grp) o.push('تنفيذ جماعي'); if (hwCfg(r.l) && x.due) o.push('التسليم ' + cxDay(x.due.t)); return o.join('، ') || 'لا ملاحظات'; };
      const row = r => { const M = mx[r.l.id], x = r.x; return `<tr data-id="${r.l.id}"><td data-h="اللاب"><button type="button" class="lnk cxnm" data-go="lab-${r.l.id}"><b>${esc(r.l.code)}</b> ${cxT(shortTitle(r.l))}</button></td><td data-h="الأسبوع">${r.w.length ? r.w.map(p => TERM.PLAN.indexOf(p) + 1).join(' و') : 'إضافي'}</td>
        <td data-h="الدرجة">${M ? `<span class="cxgv"><b class="ltr">${g2(gr.labs[r.l.id] || 0)}</b> من <span class="ltr">${g2(M)}</span></span>` : '<span class="hint-bar">تدريبية بلا درجة</span>'}<span class="bar" aria-hidden="true"><i style="width:${x.sc.pct}%"></i></span></td>
        <td data-h="إكمال التجربة">${cxDoneChip(x)}${x.late ? cxChip('متأخر', 'c-bad', 'alarm-clock') : ''}<small>${x.sc.tasksDone} من ${x.sc.tasks} مهمة، و${x.sc.qOk} من ${x.sc.qs} سؤال</small></td><td data-h="إتقان المهارة">${cxChip(...CXM[x.m])}</td><td data-h="المحاولات والملاحظات"><small>${note(r)}</small></td></tr>`; };
      const sec = (t, L) => L.length ? `<tbody><tr class="cxgh"><th colspan="6" scope="colgroup">${t}</th></tr>${L.map(row).join('')}</tbody>` : '';
      const body = TERM.PLAN.map(p => { const L = R.filter(r => r.w[0] === p && !used.has(r.l.id)); L.forEach(r => used.add(r.l.id)); return sec(`${esc(wkName(p.w))}: ${esc(p.ar)}${p.w === curWeek() ? ' <span class="wkbadge">الأسبوع الحالي</span>' : ''}`, L.filter(ok)); }).join('') + sec('واجبات وتجارب إضافية', R.filter(r => !used.has(r.l.id)).filter(ok));
      const h = `<h2>درجات اللابات</h2><p class="hint-bar">${esc(COURSE.term)}. الدرجة تُحسب آليًا من مهام اللاب وأسئلته، ويعتمد مدربك الدرجة النهائية.</p>
        <div class="hmk cxk"><div class="kp"><span class="kpt">درجة المعمل</span><b class="kpv"><span class="ltr">${g2(gr.total)}</span><small class="of">/20</small></b></div><div class="kp"><span class="kpt">لابات مكتملة</span><b class="kpv">${dn}<small class="of">/${n}</small></b></div><div class="kp"><span class="kpt">مهارات أتقنتها</span><b class="kpv">${ms}<small class="of">/${n}</small></b></div><div class="kp ${late ? 'bad' : ''}"><span class="kpt">متأخرة</span><b class="kpv">${late}</b></div></div>
        <details class="cxd" data-cxd="diff" ${CX.open.diff === false ? '' : 'open'}><summary>ما الفرق بين الدرجة والإكمال والإتقان؟</summary><dl class="cxdef"><div><dt>الدرجة</dt><dd>نصيب اللاب من 20 درجة حسب ما أنجزته من مهامه وأسئلته. قد تنال جزءًا منها قبل أن تكمله.</dd></div><div><dt>إكمال التجربة</dt><dd>أنجزت كل مهام اللاب وأجبت عن كل أسئلته.</dd></div><div><dt>إتقان المهارة</dt><dd>أكملت اللاب، ثم حاولت كل أسئلة مراجعته واطلعت على شرحها. هذا معيار تعليمي لا يغيّر درجتك.</dd></div></dl></details>
        <div class="cxf" role="group" aria-label="تصفية اللابات">${[['all', 'كل اللابات', n], ['todo', 'لم تكتمل', n - dn], ['late', 'المتأخرة', late], ['done', 'المكتملة', dn]].map(([k, t, c]) => `<button type="button" class="btn ${CXF === k ? '' : 'ghost'}" data-cxf="${k}" aria-pressed="${CXF === k}">${t} (${c})</button>`).join('')}</div>
        <div class="tblwrap cxtw" tabindex="0"><table class="rep cxg"><thead><tr><th>اللاب</th><th>الأسبوع</th><th>الدرجة</th><th>إكمال التجربة</th><th>إتقان المهارة</th><th>المحاولات والملاحظات</th></tr></thead>${body || `<tbody><tr><td colspan="6">${CXF === 'late' ? 'لا لابات متأخرة. أحسنت.' : 'لا لابات في هذه القائمة.'}</td></tr></tbody>`}</table></div>`;
      const B = $('#cxG', m); if (B._h !== h) { B._h = h; B.innerHTML = h; }
    };
    m.addEventListener('click', e => { const f = e.target.closest('[data-cxf]'), g = e.target.closest('[data-go]'); if (f) { CXF = f.dataset.cxf; paint(); $(`[data-cxf="${CXF}"]`, m).focus({ preventScroll: true }); } else if (g) goHash(g.dataset.go); });
    paint(); const P = NAV.pages.get('mygrades'); if (P) P.refresh = paint;
  }

  // ---------- «اختبر نفسك» ----------
  const cxSetNm = k => { if (k[0] === 'w') { const p = TERM.PLAN.find(x => x.key === k.slice(2)); return p ? `درس ${p.ar}` : k; } const l = ALL.find(x => x.id === k.slice(2)) || LABS.list.find(x => x.id === k.slice(2)); return l ? `لاب ${l.code}: ${shortTitle(l)}` : k; };
  function cxSelf(sub) {
    if (navStaff()) return cxStaff(); if (sub && sub !== 'list') return cxRun(sub.replace('_', ':'));
    const m = el('<div class="modal cxp"><div class="box"><div id="cxS"></div><div class="acts"><button type="button" class="btn ghost" id="cxX">إغلاق</button></div></div></div>'); pageIn(m, { id: 'selftest', t: 'اختبر نفسك', x: '#cxX' });
    const paint = () => {
      const used = new Set(), cw = curWeek(); const card = k => { const s = cxStat(k); if (!s.n) return ''; used.add(k); return `<div class="wka"><div><b>${cxT(cxSetNm(k))}</b><small>${cxQs(s.n)}، ${cxStLbl(s)}${s.tries ? '، ' + cxN(s.tries, 'محاولة واحدة', 'محاولتان', 'محاولات', 'محاولة') : ''}</small></div><button type="button" class="btn ${s.full ? 'ghost' : ''}" data-go="selftest-${k.replace(':', '_')}">${s.full ? 'راجع مرة أخرى' : s.tries ? 'أكمل' : 'ابدأ'}</button></div>`; };
      const W = TERM.PLAN.map(p => { const c = card('w:' + p.key) + cxWkLabs(p.w).filter(l => !used.has('l:' + l.id)).map(l => card('l:' + l.id)).join(''); return c ? `<section class="lsw ${p.w === cw ? 'cur' : ''}" data-lw="${esc(p.w)}"><h3>${esc(wkName(p.w))}: ${esc(p.ar)}${p.w === cw ? ' <span class="wkbadge">الأسبوع الحالي</span>' : ''}</h3>${c}</section>` : ''; }).join('');
      const K = [...new Set(CX.qs.map(q => q.k))], rest = K.filter(k => !used.has(k)).map(card).join(''), S0 = K.map(cxStat), full = S0.filter(s => s.full).length;
      const h = `<h2>اختبر نفسك</h2><p>أسئلة قصيرة تراجع بها كل درس ولاب. حاول، واستعن بالتلميح إن تعثرت، ثم اقرأ الشرح. <b>لا تؤثر في درجاتك.</b></p>${K.length ? `<div class="cxpr"><span class="bar" aria-hidden="true"><i style="width:${Math.round(full / K.length * 100)}%"></i></span><small>أكملت ${full} من ${cxN(K.length, 'مراجعة واحدة', 'مراجعتين', 'مراجعات', 'مراجعة')}</small></div>${W}${rest ? `<section class="lsw"><h3>تجارب إضافية</h3>${rest}</section>` : ''}` : `<div class="empt">${luSvg('clipboard-list')}<p>لم تُنشر أسئلة المراجعة بعد. تظهر هنا حين يعتمدها مدربك.</p></div>`}`;
      const B = $('#cxS', m); if (B._h !== h) { B._h = h; B.innerHTML = h; }
    };
    m.addEventListener('click', e => { const g = e.target.closest('[data-go]'); if (g) goHash(g.dataset.go); }); paint(); const P = NAV.pages.get('selftest'); if (P) P.refresh = paint;
  }
  // نشاط مراجعة واحد: سؤال سؤال، بتلميح متدرج بعد التعثر، وشرح بعد المحاولة
  function cxRun(k) {
    const Q = cxSet(k), r = cxRec(k); if (!Q.length) { toast('لا أسئلة معتمدة لهذه المراجعة بعد.', 'warn'); return cxSelf(); }
    const m = el('<div class="modal cxp"><div class="box"><div id="cxR"></div></div></div>'); pageIn(m, { id: 'selftest-' + k.replace(':', '_'), sec: 'selftest', parent: 'selftest', t: cxSetNm(k) });
    let again = cxStat(k).full, L = again ? Q.slice() : Q.filter(q => { const a = r.q[q.id]; return !(a && (a.ok || a.x)); }), i = 0, T = null;
    const seed = U.hashStr(String(S.student.id) + k + (r.runs || 0)) >>> 0, shuf = q => U.rng((seed + U.hashStr(q.id)) >>> 0).shuffle(q.o.map((_, j) => j));
    const start = () => { const q = L[i]; T = q ? { q, o: shuf(q), pick: [], n: 0, h: 0, st: '', no: new Set() } : null; if (T && q.t === 'ord' && T.o.every((v, j) => v === j)) T.o.reverse(); paint(true); };
    const log = ok => { const a = r.q[T.q.id] = r.q[T.q.id] || { n: 0 }; a.n = (a.n || 0) + 1; if (ok) a.ok = 1; r.at = nowS(); T.n++; save(); };
    const fin = () => { const s = cxStat(k); if (s.full && (!r.done || again)) { r.done = r.done || nowS(); r.runs = (r.runs || 0) + 1; act('اختبر نفسك', `${cxSetNm(k)}: ${s.ok} من ${s.n}`); save(); if (cur.lab && k === 'l:' + cur.lab.id) keepDraft(renderSheet); renderSide(); } };
    function paint(foc) {
      const B = $('#cxR', m), n = L.length; if (!T) { fin(); const s = cxStat(k), bad = Q.filter(q => !(r.q[q.id] || {}).ok), l = k[0] === 'l' && ALL.find(x => x.id === k.slice(2));
        B.innerHTML = `<div class="cxend">${luSvg(s.best ? 'badge-check' : 'circle-check')}<h2 tabindex="-1">${s.best ? 'أتقنت هذه المراجعة' : 'أكملت هذه المراجعة'}</h2><p>الصحيح ${s.ok} من ${s.n}. ${bad.length ? 'قرأت شرح الباقي، ويمكنك إعادة محاولته متى شئت.' : 'كل الإجابات صحيحة.'}</p>${l && !labScore(l).done ? `<p>بقي عليك إكمال مهام اللاب نفسه ليُحسب إتقانًا.</p>` : ''}<div class="acts">${bad.length ? '<button type="button" class="btn" data-a="bad">أعد ما أخطأت فيه</button>' : ''}<button type="button" class="btn ghost" data-a="all">أعد كل الأسئلة</button>${l ? `<button type="button" class="btn ghost" data-go="lab-${l.id}">افتح اللاب</button>` : ''}<button type="button" class="btn ghost" data-go="selftest">كل المراجعات</button></div></div>`; $('h2', B).focus({ preventScroll: true }); return; }
      const q = T.q, over = T.st === 'ok' || T.st === 'x', ord = q.t === 'ord', cl = q.t === 'cmd' ? 'cmd' : '';
      const opts = ord ? `<ol class="cxord">${T.pick.map((j, a) => `<li class="${over ? 'right' : T.st === 'no' ? (j === a ? 'right' : 'wrong') : ''}">${cxT(q.o[j])}</li>`).join('')}</ol>${over ? '' : `<div class="lqo">${T.o.filter(j => !T.pick.includes(j)).map(j => `<button type="button" class="lqop" data-j="${j}">${cxT(q.o[j])}</button>`).join('')}</div>`}`
        : `<div class="lqo">${T.o.map(j => `<button type="button" class="lqop ${cl} ${over && j === q.a ? 'right' : ''} ${T.no.has(j) ? 'wrong' : ''} ${!over && T.pick[0] === j && !T.no.has(j) ? 'sel' : ''}" data-j="${j}" aria-pressed="${T.pick[0] === j}" ${over || T.no.has(j) ? 'disabled' : ''}>${cl || q.t === 'out' && /^[\x00-\x7f]+$/.test(q.o[j]) ? `<bdi dir="ltr">${esc(q.o[j])}</bdi>` : cxT(q.o[j])}</button>`).join('')}</div>`;
      B.innerHTML = `<div class="cxqh"><h2>${cxT(cxSetNm(k))}</h2><small>السؤال ${i + 1} من ${n}</small></div><span class="bar" aria-hidden="true"><i style="width:${Math.round(i / n * 100)}%"></i></span>
        <div class="lqq cxq"><div class="lqt"><span class="lqty">${CXQ[q.t]}</span>${S.student.preview ? '<span class="hint-bar">معاينة</span>' : ''}</div><p class="lqtx" tabindex="-1">${cxT(q.q)}</p>${q.pre ? `<pre class="ltr">${esc(q.pre)}</pre>` : ''}${ord ? '<p class="hint-bar">اضغط الخطوات بالترتيب الصحيح.</p>' : ''}${opts}
        ${T.h && !over ? `<div class="cxh">${q.hs.slice(0, T.h).map((h, a) => `<p>${luSvg('lightbulb')}<span><b>تلميح ${a + 1}:</b> ${cxT(h)}</span></p>`).join('')}</div>` : ''}
        <div class="cxfb ${T.st === 'ok' ? 'ok' : T.st ? 'bad' : ''}" role="status">${T.st === 'ok' ? `<b>✓ إجابة صحيحة.</b> ${cxT(q.x)}` : T.st === 'x' ? `<b>الإجابة الصحيحة:</b> ${ord ? `<ol>${q.o.map(o => `<li>${cxT(o)}</li>`).join('')}</ol>` : `«${cl ? `<bdi dir="ltr">${esc(q.o[q.a])}</bdi>` : cxT(q.o[q.a])}». `}${cxT(q.x)}` : T.st === 'no' ? '<b>✗ ليست الصحيحة.</b> حاول مرة أخرى، أو استعن بالتلميح أو الشرح.' : ''}</div>${over && q.obj ? `<p class="hint-bar">الهدف من التوصيف: ${cxT(q.obj)}</p>` : ''}</div>
        <div class="acts st">${over ? `<button type="button" class="btn" data-a="next">${i + 1 < n ? 'السؤال التالي' : 'إنهاء المراجعة'}</button>` : `<button type="button" class="btn" data-a="chk" ${T.pick.length === (ord ? q.o.length : 1) && T.st !== 'no' ? '' : 'disabled'}>تحقق</button>${ord && T.pick.length ? '<button type="button" class="btn ghost" data-a="clr">أعد الترتيب</button>' : ''}${T.h < q.hs.length ? `<button type="button" class="btn ghost" data-a="hint">${T.h ? 'تلميح أوضح' : 'تلميح'}</button>` : ''}${T.n ? '<button type="button" class="btn ghost" data-a="why">اعرض الشرح</button>' : ''}`}</div>`;
      if (foc) { const p = $('.lqtx', B); if (p) p.focus({ preventScroll: true }); }
    }
    m.addEventListener('click', e => {
      const g = e.target.closest('[data-go]'), b = e.target.closest('[data-j]'), a = (e.target.closest('[data-a]') || { dataset: {} }).dataset.a; if (g) return goHash(g.dataset.go);
      if (b && T) { const j = +b.dataset.j; if (T.st === 'no' && T.q.t === 'ord') T.pick = []; T.st = ''; if (T.q.t === 'ord') T.pick.push(j); else T.pick = [j]; return paint(); }
      if (a === 'chk') { const ok = T.q.t === 'ord' ? T.pick.every((v, j) => T.q.o[v] === T.q.o[j]) : T.pick[0] === T.q.a; log(ok); T.st = ok ? 'ok' : 'no'; if (!ok && T.q.t !== 'ord') { T.no.add(T.pick[0]); if (T.o.length - T.no.size === 1) { r.q[T.q.id].x = 1; T.st = 'x'; save(); } } return paint(); }
      if (a === 'hint') { T.h++; const z = r.q[T.q.id] = r.q[T.q.id] || { n: 0 }; z.h = Math.max(z.h || 0, T.h); save(); return paint(); }
      if (a === 'clr') { T.pick = []; T.st = ''; return paint(); } if (a === 'why') { r.q[T.q.id].x = 1; T.st = 'x'; save(); return paint(); }
      if (a === 'next') { i++; start(); $('.box', m).scrollTop = 0; } if (a === 'bad' || a === 'all') { again = true; L = a === 'all' ? Q.slice() : Q.filter(q => !(r.q[q.id] || {}).ok); i = 0; start(); }
    });
    start();
  }

  // ---------- شرح اللاب للمبتدئ داخل ورقته ----------
  const cxDet = (id, ic, t, h, first) => h ? `<details class="cxd" data-cxd="${id}" ${(CX.open[id] == null ? first : CX.open[id]) ? 'open' : ''}><summary>${luSvg(ic)}<span>${t}</span></summary><div>${h}</div></details>` : '';
  document.addEventListener('toggle', e => { const d = e.target; if (d.dataset && d.dataset.cxd && d.isConnected) CX.open[d.dataset.cxd] = d.open; }, true);
  function cxCmds(lab) { return (lab.cards || []).filter(c => CARDS.C[c]).map(c => `<h4>${esc(CARDS.C[c].label)}</h4><table class="cxc"><tbody>${CARDS.C[c].cards.map(([t, , a]) => `<tr><td><code dir="ltr">${esc(t.replace(/\{[^}:]+:([^}]*)\}/g, '$1'))}</code></td><td>${cxT(a)}</td></tr>`).join('')}</tbody></table>`).join(''); }
  function cxLabBox(lab) {
    if (!lab || lab.exam || lab.team || lab.xm) return ''; const x = cxLab(lab), G = CX.labs[lab.id] || {}, dl = !hwCfg(lab) && !dlOf(lab) && x.late;
    const late = dl ? `<div class="cxlate ${Date.now() - x.due.t > 7 * 864e5 ? 'bad' : 'warn'}"><span class="cxli" aria-hidden="true">${luSvg('alarm-clock')}</span><div class="cxlb"><b>هذا اللاب متأخر.</b> <span>كان موعده نهاية ${esc(wkName(x.due.w))}، ${cxDay(x.due.t)}. أكمله الآن وسيُحسب لك.</span></div></div>` : '';
    const ul = a => a && a.length ? `<ul>${a.map(t => `<li>${cxT(t)}</li>`).join('')}</ul>` : '', dv = [...new Set((cur.net ? [...cur.net.devices.values()] : []).map(d => NET.MODELS[d.model].label))];
    const has = CX.labs[lab.id]; if (!has && !BASE_LAB(lab)) return late;
    return `${late}<section class="cxguide" aria-label="شرح اللاب"><h3>شرح اللاب خطوة بخطوة</h3>
      ${cxDet('goal', 'target', 'الهدف', `<p>${cxT(G.goal || lab.idea)}</p>`, true)}
      ${cxDet('need', 'wrench', 'ما تحتاج إليه', ul(G.need) || (dv.length ? ul(dv) : ''))}
      ${cxDet('con', 'lightbulb', 'المفاهيم الأساسية', G.con && G.con.length ? `<dl class="cxdef">${G.con.map(([a, b]) => `<div><dt>${cxT(a)}</dt><dd>${cxT(b || '')}</dd></div>`).join('')}</dl>` : '')}
      ${cxDet('steps', 'list-checks', 'خطوات التنفيذ', `<ol>${lab.steps.filter(s => !(LABS.NO_V6 && /^\W*IPv6/i.test(s))).map(s => `<li>${cxT(s)}</li>`).join('')}</ol>`)}
      ${cxDet('cmds', 'terminal', 'الأوامر ومعنى كل أمر', cxCmds(lab))}
      ${cxDet('exp', 'circle-check', 'النتيجة المتوقعة وطريقة التحقق', G.exp && G.exp.length ? `<table class="cxc"><tbody>${G.exp.map(([a, b]) => `<tr><td><code dir="ltr">${esc(a)}</code></td><td>${cxT(b || '')}</td></tr>`).join('')}</tbody></table>` : '')}
      ${cxDet('err', 'triangle-alert', 'أخطاء شائعة وإصلاحها', G.err && G.err.length ? G.err.map(([a, b, c]) => `<div class="cxe"><b>${cxT(a)}</b><p><b>السبب:</b> ${cxT(b || '')}</p><p><b>الإصلاح:</b> ${cxT(c || '')}</p></div>`).join('') : '')}
      ${x.rv.n ? `<div class="wka"><div><b>أسئلة مراجعة قصيرة</b><small>${cxQs(x.rv.n)}، ${cxStLbl(x.rv)}</small></div><button type="button" class="btn ${x.rv.full ? 'ghost' : ''}" data-go="selftest-l_${lab.id}">${x.rv.full ? 'راجع مرة أخرى' : x.rv.tries ? 'أكمل' : 'ابدأ'}</button></div>` : ''}
      <p class="cxm">${cxChip(...CXM[x.m])}<small>${x.m === 'yes' ? 'أكملت اللاب ومراجعته.' : 'يتحقق الإتقان بإكمال مهام اللاب وأسئلته' + (x.rv.n ? '، ثم محاولة أسئلة المراجعة وقراءة شرحها' : '') + '. المحاولة الخاطئة لا تمنعك من متابعة الدرس.'}</small></p></section>`;
  }

  // ---------- الأسبوع في صفحة الدروس ----------
  function cxWkState(p) { const L = cxWkLabs(p.w), s = cxStat('w:' + p.key), n = L.length + (s.n ? 1 : 0), d = L.filter(l => labScore(l).done).length + (s.full ? 1 : 0), now = Date.now(), t = cxRevDue(p), late = ttOther() ? 0 : L.filter(l => cxLab(l).late).length + (t && s.n && !s.full && now > t ? 1 : 0); return { L, s, n, d, late, ph: cxPhase(p.w), done: n > 0 && d === n }; }
  const cxTest = p => /^t\d$/.test(p.key), cxFin = p => p.key === 'fin';
  function cxStrip() {   // شريط الأسابيع: انتقال بضغطة، والحالة بالرمز والنص لا باللون وحده
    setTimeout(() => { const n = $('.cxst'), b = n && $('.cur', n); if (b) { const x = b.getBoundingClientRect(), y = n.getBoundingClientRect(); n.scrollBy({ left: x.left + x.width / 2 - y.left - y.width / 2 }); } }, 60);
    return `<nav class="cxst" aria-label="الانتقال إلى أسبوع">${TERM.PLAN.map((p, i) => { const s = cxWkState(p), T = cxTrainee(), k = T && s.done ? 'ok' : T && s.late ? 'late' : '', now = p.w === curWeek(), t = cxTest(p) || cxFin(p) ? 'اختبار' : k === 'ok' ? 'مكتمل' : k === 'late' ? 'متأخر' : now ? 'الآن' : ''; return `<button type="button" class="${k} ${now ? 'cur' : ''} ${t === 'اختبار' ? 'tst' : ''}" data-cxw="${esc(p.w)}" title="${esc(wkName(p.w) + ': ' + p.ar)}" aria-label="${esc(wkName(p.w) + ': ' + p.ar + (t ? '، ' + t : ''))}"><b>${i + 1}</b><small>${t || '·'}</small></button>`; }).join('')}</nav>`;
  }
  function cxWkHead(w) {
    const p = TERM.PLAN.find(x => x.w === w); if (!p) return ''; const s = cxWkState(p), T = cxTrainee(); const W = CX.weeks[p.key];
    const st = cxTest(p) || cxFin(p) ? cxChip('أسبوع اختبار', 'c-info', 'clipboard-list') : !T || !s.n ? '' : s.done ? cxChip('مكتمل', 'c-ok', 'circle-check') : s.late ? cxChip(`متأخر: ${cxN(s.late, 'بند واحد', 'بندان', 'بنود', 'بندًا')}`, 'c-bad', 'alarm-clock') : s.d ? cxChip(`أنجزت ${s.d} من ${s.n}`, 'c-info', 'play') : '';
    return `<p class="cxar"><b>${esc(p.ar)}</b> ${st}</p>${W ? cxDet('wk-' + p.key, 'book-open', 'شرح مبسّط', `<p>${cxT(W.sum)}</p>${W.pts.length ? `<ul>${W.pts.map(t => `<li>${cxT(t)}</li>`).join('')}</ul>` : ''}${W.cmds.length ? `<table class="cxc"><tbody>${W.cmds.map(([a, b]) => `<tr><td><code dir="ltr">${esc(a)}</code></td><td>${cxT(b || '')}</td></tr>`).join('')}</tbody></table>` : ''}${W.note ? `<p class="hint-bar">${cxT(W.note)}</p>` : ''}`, w === curWeek()) : ''}`;
  }
  function cxWkSelf(w) { const k = 'w:' + cxKeyOf(w), s = cxStat(k); return s.n && cxTrainee() ? `<div class="wka"><div><b>اختبر نفسك في هذا الدرس</b><small>${cxQs(s.n)}، ${cxStLbl(s)}. لا تؤثر في درجتك.</small></div><button type="button" class="btn ${s.full ? 'ghost' : ''}" data-go="selftest-${k.replace(':', '_')}">${s.full ? 'راجع مرة أخرى' : s.tries ? 'أكمل' : 'ابدأ'}</button></div>` : ''; }
  const cxLabTag = l => { if (!cxTrainee()) return ''; const x = cxLab(l); return x.done ? cxChip('مكتمل', 'c-ok') : x.late ? cxChip('متأخر', 'c-bad') : x.started ? cxChip(x.sc.pct + '%', 'c-info') : ''; };

  // ---------- الرئيسية والتقدم والقائمة ----------
  function cxHero() { if (cur.lab && S.last === cur.lab.id && !cur.lab.exam) { const x = cxLab(cur.lab); if (x.started && !x.done) return cur.lab; } const f = cxLate().find(o => o.k === 'lab'); return (f && f.l) || cxWkLabs(curWeek() || '').find(l => !labScore(l).done) || cur.lab; }
  function cxProg() {
    return `<h3>تقدمك حسب الأسابيع</h3><div class="cxwp">${TERM.PLAN.filter(p => !cxFin(p)).map((p, i) => { const s = cxWkState(p); return `<button type="button" class="cxwr" data-cxgo="${esc(p.w)}"><b>${i + 1}</b><span>${esc(p.ar)}</span>${s.n ? `<span class="bar" aria-hidden="true"><i style="width:${Math.round(s.d / s.n * 100)}%"></i></span><small>${s.d} من ${s.n}</small>` : `<small class="cxno">${cxTest(p) ? 'أسبوع اختبار' : 'درس نظري'}</small>`}</button>`; }).join('')}</div>`;
  }
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-cxgo]'); if (b) lessonsWin(b.dataset.cxgo); });
  function cxNavHtml(now, it0) {
    const it = (r, ic, t) => ROUTES[r].can() ? `<button type="button" class="mi" data-ni="r:${r}" data-r="${r}" title="${t}" ${now === r ? 'aria-current="page"' : ''}><span class="ic" aria-hidden="true">${luSvg(ic)}</span><span class="tx">${t}</span></button>` : '';
    const O = cxLate(), nl = O.filter(o => o.k === 'lab').length, bdg = (h, n) => n ? h.replace('</button>', `<span class="cxnb" title="متأخر"><span class="cxsr">المتأخر </span>${n}</span></button>`) : h; return `<h5><span>المقرر</span></h5>${it('lessons', 'book-open', 'دروس الأسابيع')}${it0('lab', 'network', 'التجارب واللابات')}${bdg(it('mygrades', 'graduation-cap', 'درجات اللابات'), nl)}${bdg(it('selftest', 'circle-help', 'اختبر نفسك'), O.length - nl)}${it('report', 'chart-line', 'التقدم')}<h5><span>الاختبارات</span></h5>`;
  }

  // ---------- المدرب: التقدم في المراجعة، واعتماد الأسئلة والشرح ----------
  let CXT = 'prog';
  async function cxStaff() {
    const m = el('<div class="modal cxp"><div class="box"><h2>اختبر نفسك: متابعة المدرب</h2><div class="cxf" role="group" aria-label="أقسام الصفحة"></div><div id="cxA"></div><div class="acts"><button type="button" class="btn ghost" id="cxX">إغلاق</button></div></div></div>'); pageIn(m, { id: 'selftest', t: 'اختبر نفسك', x: '#cxX' });
    const B = $('#cxA', m); let sec = '', kf = '';
    const tabs = () => { $('.cxf', m).innerHTML = [['prog', 'تقدم المتدربين'], ['rev', 'مراجعة المحتوى واعتماده']].map(([k, t]) => `<button type="button" class="btn ${CXT === k ? '' : 'ghost'}" data-ct="${k}" aria-pressed="${CXT === k}">${t}</button>`).join(''); };
    const prog = async () => {
      B.innerHTML = '<div class="sk big"></div>'; HOME.at = 0; await homeLoad(); if (!m.isConnected) return; const K = [...new Set(CX.qs.map(q => q.k))], N = {}; CX.qs.forEach(q => { N[q.k] = (N[q.k] || 0) + 1; });
      const by = new Map((HOME.rows || []).map(r => [hid(String(r.sid)), r])), all = ROSTER.items.filter(x => inScope(x[2])), secs = [...new Set(all.map(x => x[2]))].sort(), L = all.filter(x => !sec || x[2] === sec).map(x => ({ x, st: ((by.get(x[0]) || {}).st) || {} }));
      const tot = a => Object.values(a.st).reduce((o, v) => { o.d += v[5] || 0; o.ok += v[2] || 0; o.n += v[1] || 0; o.t += v[3] || 0; o.at = String(v[6] || '') > o.at ? String(v[6]) : o.at; return o; }, { d: 0, ok: 0, n: 0, t: 0, at: '' });
      B.innerHTML = !K.length ? `<div class="empt">${luSvg('clipboard-list')}<p>لم تُنشر أسئلة للمتدربين بعد. راجعها واعتمدها من «مراجعة المحتوى واعتماده».</p></div>` : `<p class="hint-bar">نشاط تدريبي لا يدخل في أي درجة.</p><label class="fld">الشعبة <select id="cxSec"><option value="">كل شعبي</option>${secs.map(s => `<option ${s === sec ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
        <h3>المتدربون</h3><div class="tblwrap" tabindex="0"><table class="rep"><thead><tr><th>المتدرب</th><th>الشعبة</th><th>مراجعات أكملها</th><th>الصحيح</th><th>المحاولات</th><th>آخر نشاط</th></tr></thead><tbody>${L.map(a => { const o = tot(a); return `<tr><td>${esc(a.x[1])}</td><td class="ltr">${esc(a.x[2])}</td><td>${o.d} من ${K.length}</td><td>${o.n ? `${o.ok} من ${o.n}` : 'لم يبدأ'}</td><td>${o.t}</td><td class="ltr">${esc(o.at || '—')}</td></tr>`; }).join('') || '<tr><td colspan="6">لا متدربين في نطاقك.</td></tr>'}</tbody></table></div>
        <h3>المراجعات</h3><div class="tblwrap" tabindex="0"><table class="rep"><thead><tr><th>المراجعة</th><th>الأسئلة</th><th>أكملها</th><th>متوسط الصحيح</th></tr></thead><tbody>${K.map(k => { const V = L.map(a => a.st[k]).filter(Boolean), c = V.filter(v => v[5]).length; return `<tr><td>${cxT(cxSetNm(k))}</td><td>${N[k]}</td><td>${c} من ${L.length}</td><td class="ltr">${V.length ? Math.round(V.reduce((p, v) => p + v[2] / (v[1] || 1), 0) / V.length * 100) + '%' : '—'}</td></tr>`; }).join('')}</tbody></table></div>`;
      const s = $('#cxSec', m); if (s) s.onchange = () => { sec = s.value; prog(); };
    };
    const D = () => CX.draft || cxClean({}), adm = () => isAdm() && !!DB && !ttOther();
    const rev = async () => {
      if (!CX.draft) { B.innerHTML = '<div class="sk big"></div>'; try { const d = await DB.doc('xap/st_draft').get(); CX.draft = cxClean(d.exists ? d.data() : { ...CX }); } catch (e) { B.innerHTML = '<p class="err">تعذر تحميل المسودة. أعد المحاولة.</p>'; return; } } if (!m.isConnected) return;
      const d = D(), K = [...new Set([...TERM.PLAN.flatMap(p => ['w:' + p.key, ...cxWeeksLabs(p.w)]), ...Object.keys(d.weeks).map(k => 'w:' + k), ...Object.keys(d.labs).map(k => 'l:' + k), ...d.qs.map(q => q.k)])].filter(k => d.qs.some(q => q.k === k) || (k[0] === 'w' ? d.weeks : d.labs)[k.slice(2)]); if (!K.includes(kf)) kf = K[0] || '';
      const nOk = d.qs.filter(q => q.ok).length, G = kf && (kf[0] === 'w' ? d.weeks : d.labs)[kf.slice(2)], Q = d.qs.filter(q => q.k === kf), ed = adm();
      const chk = (id, on, t) => `<label class="chk"><input type="checkbox" data-ck="${esc(id)}" ${on ? 'checked' : ''} ${ed ? '' : 'disabled'}> ${t}</label>`;
      B.innerHTML = !K.length ? '<p>لا توجد مسودات.</p>' : `<div class="cxrv"><p>اعتمدت <b>${nOk}</b> من ${d.qs.length} سؤال، والمنشور للمتدربين الآن <b>${CX.qs.length}</b>${CX.at ? ` (${esc(CX.at)})` : ''}. لا يرى المتدرب إلا ما تعتمده ثم تنشره.</p>
        <div class="acts st"><button type="button" class="btn" data-rv="pub" ${ed ? '' : 'disabled'}>نشر المعتمد للمتدربين</button><button type="button" class="btn ghost" data-rv="save" ${ed ? '' : 'disabled'}>حفظ الاعتماد فقط</button></div>${ed ? '' : '<p class="hint-bar">الاعتماد والنشر لمسؤول المنصة.</p>'}
        <label class="fld">الدرس أو اللاب <select id="cxK">${K.map(k => { const q = d.qs.filter(x => x.k === k); return `<option value="${esc(k)}" ${k === kf ? 'selected' : ''}>${esc(cxSetNm(k))} (${q.filter(x => x.ok).length}/${q.length})</option>`; }).join('')}</select></label>
        ${G ? `<section class="lsw"><h3>الشرح ${chk('g', G.ok, 'معتمد')}</h3><p>${cxT(G.sum || G.goal)}</p>${[['ما يحتاج إليه', G.need], ['نقاط', G.pts]].filter(x => x[1] && x[1].length).map(([t, a]) => `<h4>${t}</h4><ul>${a.map(v => `<li>${cxT(v)}</li>`).join('')}</ul>`).join('')}${[['المفاهيم', G.con], ['الأوامر', G.cmds], ['النتيجة المتوقعة', G.exp], ['أخطاء شائعة', G.err]].filter(x => x[1] && x[1].length).map(([t, a]) => `<h4>${t}</h4><ul>${a.map(v => `<li>${v.map(cxT).join('، ')}</li>`).join('')}</ul>`).join('')}${G.note ? `<p class="hint-bar">${cxT(G.note)}</p>` : ''}</section>` : ''}
        ${Q.length ? `<div class="acts st"><button type="button" class="btn ghost" data-rv="all" ${ed ? '' : 'disabled'}>اعتماد أسئلة هذا القسم كلها</button></div>` : ''}
        ${Q.map((q, i) => `<div class="lqq"><div class="lqt"><span class="lqn">${i + 1}</span><span class="lqty">${CXQ[q.t]}</span>${chk(q.id, q.ok, 'معتمد')}</div><p class="lqtx">${cxT(q.q)}</p>${q.pre ? `<pre class="ltr">${esc(q.pre)}</pre>` : ''}<ol class="cxro">${q.o.map((o, j) => `<li class="${q.t === 'ord' || j === q.a ? 'right' : ''}">${cxT(o)}</li>`).join('')}</ol><p class="hint-bar">${q.t === 'ord' ? 'الترتيب المعروض هو الصحيح. ' : ''}التلميحات: ${q.hs.map(cxT).join(' ثم ') || 'لا يوجد'}</p><div class="lqx">${cxT(q.x)}</div><p class="hint-bar">الهدف: ${cxT(q.obj || '—')}. المصدر: ${cxT(q.src || '—')}</p>${ed ? `<button type="button" class="btn ghost sm" data-ed="${esc(q.id)}">تعديل</button>` : ''}</div>`).join('')}<div class="err" id="cxMsg" role="status"></div></div>`;
      $('#cxK', m).onchange = e => { kf = e.target.value; rev(); };
    };
    const cxWeeksLabs = w => CLESSONS.forWeek(w).flatMap(x => x.labs).map(id => 'l:' + id);
    const store = async () => { D().at = nowS(); await DB.doc('xap/st_draft').set(JSON.parse(JSON.stringify(D()))); };
    const edit = q => {
      const f = el(`<div class="modal" role="dialog" aria-modal="true" aria-labelledby="ceH"><div class="box" style="width:min(640px,100%)"><h2 id="ceH">تعديل السؤال</h2><label class="fld">نص السؤال<textarea id="ceQ" rows="3">${esc(q.q)}</textarea></label>${q.pre ? `<label class="fld">الناتج المعروض<textarea id="ceP" class="ltr" rows="5">${esc(q.pre)}</textarea></label>` : ''}<label class="fld">${q.t === 'ord' ? 'الخطوات بترتيبها الصحيح' : 'الخيارات'}، كل واحد في سطر<textarea id="ceO" rows="5">${esc(q.o.join('\n'))}</textarea></label>${q.t === 'ord' ? '' : `<label class="fld">رقم الخيار الصحيح<input id="ceA" type="number" min="1" max="8" value="${q.a + 1}"></label>`}<label class="fld">التلميحات، كل واحد في سطر<textarea id="ceH1" rows="3">${esc(q.hs.join('\n'))}</textarea></label><label class="fld">الشرح<textarea id="ceX" rows="3">${esc(q.x)}</textarea></label><div class="err" id="ceE" role="alert"></div><div class="acts"><button class="btn" id="ceS">حفظ</button><button class="btn ghost" id="ceN">إلغاء</button></div></div></div>`);
      document.body.append(f); $('#ceQ', f).focus(); $('#ceN', f).onclick = () => f.remove(); const lines = id => $(id, f).value.split('\n').map(s => s.trim()).filter(Boolean);
      $('#ceS', f).onclick = async () => { const o = lines('#ceO'), a = q.t === 'ord' ? 0 : +$('#ceA', f).value - 1; if (!$('#ceQ', f).value.trim() || o.length < 2 || !(a >= 0 && a < o.length)) { $('#ceE', f).textContent = 'أكمل نص السؤال وخيارين على الأقل، وحدد رقم الخيار الصحيح.'; return; }
        Object.assign(q, { q: $('#ceQ', f).value.trim(), o, a, hs: lines('#ceH1').slice(0, 3), x: $('#ceX', f).value.trim(), ok: 0 }, $('#ceP', f) ? { pre: $('#ceP', f).value } : {}); try { await store(); f.remove(); toast('حُفظ السؤال. راجعه ثم اعتمده.'); rev(); } catch (e) { $('#ceE', f).textContent = 'تعذر الحفظ. أعد المحاولة.'; } };
    };
    m.addEventListener('change', e => { const c = e.target.closest('[data-ck]'); if (!c) return; const d = D(), id = c.dataset.ck; if (id === 'g') (kf[0] === 'w' ? d.weeks : d.labs)[kf.slice(2)].ok = c.checked ? 1 : 0; else { const q = d.qs.find(x => x.id === id); if (q) q.ok = c.checked ? 1 : 0; } });
    m.addEventListener('click', async e => {
      const t = e.target.closest('[data-ct]'), r = e.target.closest('[data-rv]'), d = e.target.closest('[data-ed]'); if (t) { CXT = t.dataset.ct; tabs(); return CXT === 'prog' ? prog() : rev(); } if (d) return edit(D().qs.find(q => q.id === d.dataset.ed)); if (!r) return;
      if (r.dataset.rv === 'all') { D().qs.forEach(q => { if (q.k === kf) q.ok = 1; }); return rev(); }
      const pub = async () => { const x = D(), only = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v.ok)), P = { at: nowS(), qs: x.qs.filter(q => q.ok), labs: only(x.labs), weeks: only(x.weeks), since: {} }; for (const q of P.qs) P.since[q.k] = CX.since[q.k] || P.at; await store(); await DB.doc('config/stq').set(JSON.parse(JSON.stringify(P))); Object.assign(CX, cxClean(P)); audit('نشر أسئلة المراجعة', `${P.qs.length} سؤال`); };
      if (r.dataset.rv === 'save') { try { await store(); toast('حُفظ الاعتماد، ولم يُنشر شيء للمتدربين.'); } catch (x) { toast('تعذر الحفظ. أعد المحاولة.', 'warn'); } return; }
      const n = D().qs.filter(q => q.ok).length; confirmBox('نشر للمتدربين', `سيرى المتدربون ${cxQs(n)} والشرح المعتمد. لا تتغير أي درجة.`, 'انشر', async () => { try { await pub(); toast('نُشر المحتوى المعتمد للمتدربين.'); rev(); } catch (x) { toast('تعذر النشر. أعد المحاولة.', 'warn'); } });
    });
    tabs(); CXT === 'prog' ? prog() : rev(); const P = NAV.pages.get('selftest'); if (P) P.refresh = () => { };
  }

