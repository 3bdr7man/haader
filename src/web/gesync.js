/* ====================================================================
   منصة حاضر — مزامنة الدرجات مع رايات (داخل صفحة تعديل درجات المتدربين)
   1) يفتح المدرب رايات بجلسته، ويصدّر الملف من «الأدوات» فيها.  2) يستورده هنا، أو يلصق نتيجة «جسر حاضر».
   3) مقارنة وعرض الاختلافات.  4) يختار ما يعتمده من درجات رايات في حاضر. لا يُستبدل شيء تلقائياً.
   حالة كل نظام مستقلة: لا يكتب هذا القسم في رايات، ولا يصف درجة بأنها فيها إلا من آخر قراءة محفوظة بوقتها.
   ==================================================================== */
if (document.getElementById('shell') && window.HAADER_GE) (() => {
  const E = window.HAADER_GE, S = E.S, W = window.HAADER_WEB || null;
  const RAYAT = 'https://rytfac-oc.tvtc.gov.sa/FacultySelfService/ssb/GradeEntry#/gradebook';
  const Y = { rd: {}, busy: {}, err: {}, cmp: '', f: 'all', sel: {}, imp: null, ap: null, done: null, op: {} };
  /* حالة الطي تبقى عند تحديث الصفحة في الخلفية */
  document.addEventListener('click', (ev) => { const s = ev.target && ev.target.closest && ev.target.closest('.gy-h > summary'); if (s) Y.op[s.parentNode.dataset.h] = !s.parentNode.open; });
  const NV = (v) => (v === null || v === undefined ? null : v), kOf = (u) => u.crn + '|' + u.kind;
  const termId = () => ((window.HAADER_TERMS || {}).active || {}).id;

  /* ---------- آخر قراءة من رايات ---------- */
  async function load(crn, force) {
    if (!crn || Y.busy[crn] || (!force && (Y.rd[crn] || Y.err[crn])) || !E.live() || E.PAST()) return;
    Y.busy[crn] = true; try { Y.rd[crn] = (await E.SRV('rayat_read_get', { p_crn: crn })) || { comps: {} }; Y.err[crn] = ''; } catch (e) { Y.err[crn] = E.errMsg(e, 'تعذر تحميل آخر قراءة من رايات.'); }
    Y.busy[crn] = false; if (A.view === 'gedit' && S.crn === crn && !document.getElementById('modal')) render(true);
  }
  const rdg = (crn, k) => ((Y.rd[crn] || {}).comps || {})[k] || null;
  /* حالة رايات لقسم واحد، بلا قيمة: القيم في تبويب المزامنة وحده */
  function state(crn, tid, k, v) {
    const r = rdg(crn, k); if (!r) return ['لم تُقرأ', '']; if (!(tid in r.g)) return ['المتدرب غير موجود', 'warn']; const x = NV(r.g[tid]);
    return x === null ? ['غير مرصودة', 'warn'] : x === NV(v) ? ['مطابقة', 'ok'] : ['تختلف عن حاضر', 'bad'];
  }

  /* ---------- قراءة الملف: بعناوين الأعمدة لا بمواضعها ---------- */
  const nz = (s) => String(s == null ? '' : s).replace(/[ً-ْـ\u200e\u200f]/g, '').replace(/[_\s]+/g, ' ').trim().toLowerCase();
  const COL = {
    id: ['الرقم الجامعي', 'الرقم التدريبي', 'رقم الطالب', 'رقم المتدرب', 'student id', 'id', 'banner id', 'student number'], name: ['اسم الطالب', 'اسم المتدرب', 'الاسم الكامل', 'full name', 'student name', 'name'],
    crn: ['الرقم المرجعي للمقرر', 'الرقم المرجعي', 'رقم الشعبة', 'crn', 'course reference number'], term: ['رمز الفصل', 'الفصل الدراسي', 'الفصل التدريبي', 'الفصل', 'term code', 'term'],
    comp: ['المكون', 'رمز المكون', 'اسم المكون', 'component', 'component name', 'component code'], score: ['النتيجة', 'score', 'points', 'component score', 'raw score'], max: ['من', 'out of', 'maximum score', 'max score', 'points possible', 'الدرجة القصوى'],
    num: ['المقرر', 'رقم المقرر', 'course number', 'course'],
  };
  const txt = (v) => String(v == null ? '' : v).trim().replace(/\.0$/, '');
  function parse(sheets, sec, file) {
    const out = { comps: {}, rows: {}, names: {}, crn: '', termCode: '', errs: [], need: false, skip: [] }, ks = G.comps(sec).map((c) => c.k), compIn = (s) => { const t = String(s || '').toUpperCase(); return ks.find((k) => new RegExp(`(^|[^A-Z0-9])${k}([^A-Z0-9]|$)`).test(t)) || ''; };
    if (sheets.some((s) => txt((s.a[0] || [])[0]) === 'haader-grades')) { out.errs.push('هذا مصنف صدر من حاضر نفسه، وليس ملفاً من رايات.'); return out; }
    let any = false; const crns = new Set();
    sheets.forEach(({ n, a }) => {
      const hi = a.slice(0, 40).findIndex((r) => (r || []).some((c) => COL.id.includes(nz(c)))); if (hi < 0) return; any = true;
      const h = (a[hi] || []).map(nz), ix = (k) => { for (const x of COL[k]) { const i = h.indexOf(x); if (i >= 0) return i; } return -1; }, c = {}; Object.keys(COL).forEach((k) => { c[k] = ix(k); });
      const head = a.slice(0, hi).map((r) => (r || []).map(txt).join(' ')).join(' ') + ' ' + n + ' ' + file, tm = head.match(/(?:^|\D)(14\d{4})(?!\d)/); if (tm && c.term < 0) out.termCode = tm[1];
      const wide = {}; h.forEach((t, i) => { const k = compIn(t); if (!k || /سبب|تاريخ|تعليق|نسبة|reason|date|comment|percent|%/.test(t)) return; if (wide[k] === undefined || /score|نتيجة/.test(t)) wide[k] = i; });
      const one = Object.keys(wide).length || c.comp >= 0 ? '' : compIn(head), body = a.slice(hi + 1);
      if (!Object.keys(wide).length && c.score < 0) { out.errs.push(`الورقة «${n}»: لم أجد عمود الدرجات («النتيجة» أو رمز المكوّن مثل ${ks[0]}). الأعمدة الموجودة: ${(a[hi] || []).map(txt).filter(Boolean).slice(0, 14).join('، ')}.`); return; }
      const put = (id, k, v, line) => {
        const t = txt(v).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace('٫', '.'), x = t === '' || /^[-—–]+$/.test(t) ? null : Number(t);
        if (x !== null && !Number.isFinite(x)) { out.errs.push(`الورقة «${n}» الصف ${line}: «${t}» ليست درجة رقمية.`); return; }
        const g = out.rows[id] = out.rows[id] || {}; if (k in g && g[k] !== x) { out.errs.push(`الرقم التدريبي ${id} مكرر في ${k} بدرجتين مختلفتين.`); return; } g[k] = x; if (!(k in out.comps)) out.comps[k] = null;
      };
      body.forEach((r, i) => {
        r = r || []; const id = txt(r[c.id]).replace(/^'/, ''); if (!id) return; const line = hi + 2 + i; if (!/^\d{6,12}$/.test(id)) { if (/\d/.test(id)) out.errs.push(`الورقة «${n}» الصف ${line}: رقم تدريبي غير صالح «${id}».`); return; }
        if (c.crn >= 0) { const q = txt(r[c.crn]); if (q) { crns.add(q); if (q !== sec.crn) return; } }
        if (c.num >= 0) { const q = (txt(r[c.num]).match(/^\d{3}$/) || [])[0], w = (String(sec.code).match(/\d{3}/) || [])[0]; if (q && w && q !== w) { if (!out.errs.length) out.errs.push(`الملف لمقرر رقمه ${q}، والشعبة ${sec.crn} لمقرر ${sec.code}.`); return; } }
        if (c.term >= 0) { const q = (txt(r[c.term]).match(/\d{6}/) || [])[0]; if (q) out.termCode = q; }
        if (c.name >= 0) out.names[id] = txt(r[c.name]);
        if (Object.keys(wide).length) { Object.keys(wide).forEach((k) => put(id, k, r[wide[k]], line)); return; }
        const k = c.comp >= 0 ? compIn(r[c.comp]) : one || '?'; if (!k) { const q = txt(r[c.comp]); if (q && !out.skip.includes(q)) out.skip.push(q); return; }
        put(id, k, r[c.score], line); if (c.max >= 0) { const m = Number(txt(r[c.max])); if (m > 0) out.comps[k] = m; }
      });
      if (!crns.size) (head.match(/\d{5}(?!\d)/g) || []).forEach((q) => { if (A.raw.gsec[q]) crns.add(q); });
    });
    if (!any) out.errs.push('لم أجد عمود الرقم التدريبي («الرقم الجامعي» أو Student ID) في الملف.');
    if (crns.size) { if (crns.has(sec.crn)) out.crn = sec.crn; else out.errs.push(`الملف للشعبة ${[...crns].join('، ')}، والمختارة هنا ${sec.crn}.`); }
    if (any && !out.errs.length && !Object.keys(out.rows).length) out.errs.push('لا متدربين في الملف لهذه الشعبة.');
    out.need = '?' in out.comps; return out;
  }

  /* ---------- المقارنة: مكوّنات الجزء المختار وحدها ---------- */
  const ST = { same: ['مطابق', 'ok'], diff: ['اختلاف', 'bad'], nor: ['غير مرصودة في رايات', 'warn'], noh: ['غير مرصودة في حاضر', 'warn'], none: ['غير مرصودة في النظامين', ''], abs: ['المتدرب غير موجود في رايات', 'bad'], ext: ['في رايات وليس قابلاً للرصد في حاضر', 'bad'], un: ['لم يُقرأ من رايات', ''] };
  function rows(u) {
    const sec = u.sec, out = [];
    (G.parts(sec)[u.kind] || []).forEach((c) => {
      const r = rdg(u.crn, c.k), its = Array.isArray((sec.items || {})[c.k]);
      sec.rows.forEach((t) => { const inR = r && t.id in r.g; if (!t.el) { if (inR) out.push({ id: t.id, name: t.name, c, h: null, r: NV(r.g[t.id]), st: 'ext' }); return; } const h = NV(E.cur(sec, t.id, c.k, '')), x = inR ? NV(r.g[t.id]) : null; out.push({ id: t.id, name: t.name, c, h, r: x, rid: r && r.id, its, st: !r ? 'un' : !inR ? 'abs' : h === null && x === null ? 'none' : x === null ? 'nor' : h === null ? 'noh' : h === x ? 'same' : 'diff' }); });
      if (r) Object.keys(r.g).filter((id) => !sec.rows.some((t) => t.id === id)).forEach((id) => out.push({ id, name: (r.names || {})[id] || '—', c, h: null, r: NV(r.g[id]), st: 'ext' }));
    });
    return out;
  }
  const isDiff = (x) => !['same', 'none', 'un'].includes(x.st), canTake = (x) => ['diff', 'noh'].includes(x.st) && !x.its && x.r !== null, rk = (x) => x.id + '|' + x.c.k;
  function sum(L) { const n = {}; Object.keys(ST).forEach((k) => { n[k] = L.filter((x) => x.st === k).length; }); return n; }

  function view(F) {
    const T0 = window.HAADER_CTL; if (T0 && T0.ryOff('gr')) return `<section class="panel"><h2>مزامنة الدرجات مع رايات</h2>${T0.ryNote('gr')}</section>`;
    const open = `<a class="btn" id="gyOpen" href="${RAYAT}" target="_blank" rel="noopener noreferrer">فتح سجل الدرجات في رايات</a>`;
    if (!F.u) return `<section class="panel"><h2>مزامنة الدرجات مع رايات</h2><p class="ge-hint">اختر المقرر ونوع الشعبة ورقمها من الأعلى لبدء المطابقة.</p><div class="row">${open}</div></section>`;
    const u = F.u, sec = u.sec, k0 = kOf(u), w = E.why(sec), mine = E.own(u.crn) && !E.PAST(); load(u.crn); if (mine) picker();
    const cs = G.parts(sec)[u.kind] || [], has = cs.some((c) => rdg(u.crn, c.k)), on = Y.cmp === k0 && has, L = has ? rows(u) : [], n = sum(L), D = L.filter(isDiff), show = Y.f === 'diff' ? D : L, sel = D.filter((x) => canTake(x) && (Y.sel[k0] || {})[rk(x)]), brg = mine && !A.readOnly && W;
    const dis = (x) => (x ? '' : 'disabled'), tag = u.no !== u.crn ? `، تُرصد في ${esc(u.crn)}` : '';
    const card = (t, b) => `<div><h3>${t}</h3>${b}</div>`;
    const stR = Y.err[u.crn] ? `<p class="gred">${esc(Y.err[u.crn])} <button class="btn s" data-act="gy-re">إعادة المحاولة</button></p>` : !Y.rd[u.crn] ? '<p>جارٍ التحميل…</p>' : `<ul>${cs.map((c) => { const r = rdg(u.crn, c.k); return `<li><b>${esc(E.cLabel(c))}</b>: ${r ? `قُرئت ${gDT(r.at)} من ${r.src === 'bridge' ? 'جسر حاضر' : `الملف «${esc(r.file)}»`}، المرصود ${Object.values(r.g).filter((v) => v !== null).length} من ${Object.keys(r.g).length}` : 'لم تُقرأ بعد'}</li>`; }).join('')}</ul><p class="ge-hint">هذه حالته وقت القراءة. أي تغيير بعدها يحتاج استيراداً جديداً.</p>`;
    const el = sec.rows.filter((r) => r.el), stH = `<ul>${cs.map((c) => `<li><b>${esc(E.cLabel(c))}</b>: المرصود ${el.filter((r) => E.cur(sec, r.id, c.k, '') !== null).length} من ${el.length}</li>`).join('')}</ul><p class="ge-hint">محفوظ في قاعدة بيانات حاضر.</p>`;
    const sayD = !on ? '' : `<div class="gnote ${D.length ? 'warn' : L.length ? 'ok' : 'info'}" role="status"><b>${D.length ? `${D.length} تحتاج مراجعة من ${L.length}.` : 'كل ما قُرئ مطابق.'}</b> مطابق ${n.same}، اختلاف ${n.diff}، غير مرصودة في رايات ${n.nor}، غير مرصودة في حاضر ${n.noh}${n.abs + n.ext ? `، متدربون غير متطابقين ${n.abs + n.ext}` : ''}${n.none ? `، غير مرصودة في النظامين ${n.none}` : ''}${n.un ? `، لم تُقرأ ${n.un}` : ''}.</div>`;
    const act = (x) => (!isDiff(x) ? '' : x.its && ['diff', 'noh'].includes(x.st) ? `<button class="btn s" data-act="gy-open" data-id="${esc(x.id)}">تعديل من بنوده</button>` : canTake(x) && !w ? `<label class="gy-c"><input type="checkbox" data-change="gy-sel" data-k="${esc(rk(x))}" ${(Y.sel[k0] || {})[rk(x)] ? 'checked' : ''}> اعتماد درجة رايات</label>` : ['nor', 'diff'].includes(x.st) ? '<span class="sub">تُرصد في رايات</span>' : '<span class="sub">راجع القيد</span>');
    return `<section class="panel gy"><h2>مزامنة الدرجات مع رايات</h2><p class="ge-hint">${esc(sec.name)} (${esc(sec.code)})، الشعبة ${esc(u.no)} ${esc(u.kind)}${tag}. تُقارن مكوّنات الجزء ال${esc(u.kind)} وحدها.</p>
      <div class="row gy-b">${open}${mine ? `<button class="btn ${has ? '' : 'p'}" data-act="gy-pick">استيراد درجات رايات</button>` : ''}<button class="btn ${has && !on ? 'p' : ''}" data-act="gy-cmp" ${dis(has)}>مقارنة الدرجات</button><button class="btn" data-act="gy-diff" aria-pressed="${on && Y.f === 'diff'}" ${dis(on)}>${on && Y.f === 'diff' ? 'عرض الكل' : `عرض الاختلافات${on ? ` (${D.length})` : ''}`}</button>${mine ? `<button class="btn ${sel.length ? 'p' : ''}" data-act="gy-ask" ${dis(on && sel.length && !w)}>اعتماد المزامنة${sel.length ? ` (${sel.length})` : ''}</button>` : ''}<button class="btn" data-act="gy-rep" ${dis(on)}>تصدير تقرير المطابقة</button></div>
      ${w ? `<div class="gnote info">${esc(w)}</div>` : ''}${Y.done && Y.done.k === k0 ? `<div class="gnote ok" role="status"><b>حاضر:</b> اعتُمدت ${Y.done.n} من درجات رايات وحُفظت. <b>رايات:</b> لم يُكتب فيها شيء.</div>` : ''}
      <div class="gy-s">${card('حالة حاضر', stH)}${card('حالة رايات', stR)}</div>
      <details class="gy-h" data-h="how" ${(Y.op.how === undefined ? !has : Y.op.how) ? 'open' : ''}><summary>كيف أحصل على ملف رايات؟</summary><ol><li>افتح سجل الدرجات في رايات بحسابك. حاضر لا يطلب كلمة مرور رايات ولا يحفظها.</li><li>اختر الشعبة ${esc(u.crn)} ثم «المكونات».</li><li>من قائمة الأدوات ⚙ اختر «تصدير القالب»، واحفظ الملف.</li><li>ارجع هنا واضغط «استيراد درجات رايات».</li></ol><p class="ge-hint">تعديل الدرجة في حاضر لا يعدّلها في رايات. ارصدها في رايات بنفسك، ثم صدّر الملف واستورده من جديد لتتحقق.</p></details>
      ${brg ? `<details class="gy-h" data-h="br" ${Y.op.br ? 'open' : ''}><summary>القراءة المباشرة بـ«جسر حاضر» بدل الملف</summary><p class="ge-hint">للقراءة فقط، من تبويب رايات بجلستك. الجسر أداة من حاضر وليس واجهة تكامل معتمدة من المؤسسة، فالملف هو الطريقة الأساسية.</p><div class="row"><button class="btn s" data-act="gy-br">نسخ حزمة القراءة</button><button class="btn s" data-act="gy-inst">تثبيت الجسر</button></div><label class="ge-why">نتيجة الجسر<textarea id="gyRes" rows="2" dir="ltr" data-change="gy-res"></textarea></label></details>` : ''}
      ${sayD}${on ? table(show, act) : ''}</section>`;
  }
  const cell = (v) => (v === null ? '—' : G.fmt(v));
  const table = (L, act) => (L.length ? `<div class="tw"><table class="gy-t"><thead><tr><th>المتدرب</th><th>المكون</th><th class="n">درجة حاضر</th><th class="n">درجة رايات</th><th class="n">حالة المطابقة</th>${act ? '<th class="nos">الإجراء</th>' : ''}</tr></thead><tbody>${L.map((x) => `<tr><td><b>${esc(x.name)}</b><br><small dir="ltr">${esc(x.id)}</small></td><td>${esc(E.cLabel(x.c))}<br><small>من ${G.fmt(x.c.max)}</small></td><td class="n" data-l="حاضر">${cell(x.h)}</td><td class="n" data-l="رايات">${cell(x.r)}</td><td class="n gy-st"><span class="chip ${ST[x.st][1]}">${ST[x.st][0]}</span></td>${act ? `<td class="gy-a">${act(x)}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<p class="ge-hint">لا اختلافات.</p>');

  /* ---------- الأزرار ---------- */
  const reset = (u) => { Y.sel[kOf(u)] = {}; Y.done = null; };
  ACT['gy-re'] = () => { const u = E.fix().u; if (u) load(u.crn, true); };
  ACT['gy-cmp'] = () => { const u = E.fix().u; if (!u) return; reset(u); Y.cmp = kOf(u); Y.f = 'all'; render(true); };
  ACT['gy-diff'] = () => { Y.f = Y.f === 'diff' ? 'all' : 'diff'; render(true); };
  ACT['gy-open'] = (e) => { S.tab = 'edit'; S.tid = e.dataset.id; S.q = ''; S.ok = null; render(true); };
  CHG['gy-sel'] = (e) => { const u = E.fix().u, m = Y.sel[kOf(u)] = Y.sel[kOf(u)] || {}; if (e.checked) m[e.dataset.k] = true; else delete m[e.dataset.k]; render(true); };

  /* حقل الملف خارج الصفحة المعاد رسمها، فلا يضيع الاختيار إن وصل تحديث ونافذة الملفات مفتوحة */
  function picker() {
    let i = document.getElementById('gyFile'); if (i) return i; i = document.createElement('input'); i.type = 'file'; i.id = 'gyFile'; i.accept = '.xlsx,.xls,.csv'; i.hidden = true;
    i.addEventListener('change', () => pickFile(i)); document.body.appendChild(i); return i;
  }
  ACT['gy-pick'] = () => picker().click();
  const pickFile = async (e) => {
    const f = e.files && e.files[0], F = E.fix(); e.value = ''; if (!f || !F.u) return; if (f.size > 8e6) { toast('الملف أكبر من 8 ميجابايت.'); return; }
    let X, sheets; try { X = await loadXLSX(); } catch (x) { toast('تعذر تحميل مكتبة Excel. تحقق من الاتصال.'); return; }
    try { const wb = X.read(new Uint8Array(await f.arrayBuffer()), { type: 'array', codepage: 65001 }); sheets = wb.SheetNames.map((n) => ({ n, a: X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null }) })); } catch (x) { toast('تعذرت قراءة الملف. استخدم الملف كما صدّره رايات.'); return; }
    ask(F.u, parse(sheets, F.u.sec, f.name), f.name);
  };
  function ask(u, P, file) {
    Y.imp = { u, P, file, key: 0 }; const ids = Object.keys(P.rows), out = ids.filter((id) => !u.sec.rows.some((r) => r.id === id)), ks = Object.keys(P.comps).filter((k) => k !== '?');
    if (P.errs.length) { modal(`<h2>لم يُستورد الملف</h2><p>${esc(file)}</p><div class="gnote bad"><ul>${P.errs.slice(0, 8).map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div><p class="ge-hint">لم يتغير شيء في حاضر.</p><div class="row"><button class="btn" data-act="modal-close">إغلاق</button></div>`); return; }
    const kv = (a, b) => `<div><dt>${a}</dt><dd>${b}</dd></div>`;
    modal(`<h2>استيراد درجات رايات</h2><dl class="ge-kv">${kv('الملف', esc(file))}${kv('الشعبة', `${esc(u.sec.name)}، ${esc(u.crn)}`)}${kv('المتدربون في الملف', ids.length)}${kv('الدرجات المرصودة فيه', ids.reduce((t, i) => t + Object.values(P.rows[i]).filter((v) => v !== null).length, 0))}${ks.length ? kv('المكوّنات', ks.map((k) => esc(E.cLabel(G.compBy(u.sec, k)) + ' (' + k + ')')).join('، ')) : ''}</dl>
      ${P.need ? `<label class="ge-why">الملف لا يذكر المكوّن. اختره:<select id="gyK" data-change="gy-can"><option value="">اختر المكوّن</option>${G.comps(u.sec).map((c) => `<option value="${esc(c.k)}">${esc(E.cLabel(c))} ${esc(c.part || '')} (${esc(c.k)})</option>`).join('')}</select></label>` : ''}
      ${out.length ? `<div class="gnote warn">${out.length} في الملف وليسوا في الشعبة بحاضر. يظهرون في المقارنة للمراجعة.</div>` : ''}${P.skip.length ? `<div class="gnote warn">مكوّنات في الملف ليست في توزيع الشعبة، فلم تُقرأ: ${esc(P.skip.join('، '))}.</div>` : ''}
      ${P.crn ? '' : `<label class="ck ge-ck"><input type="checkbox" id="gyC" data-change="gy-can"> <span>الملف لا يذكر رقم الشعبة. أؤكد أنه للشعبة <b dir="ltr">${esc(u.crn)}</b></span></label>`}
      <div class="gnote info">يُحفظ الملف قراءةً للمقارنة فقط، ولا تتغير أي درجة في حاضر.</div><div id="gyErr" class="gnote bad" role="alert" hidden></div>
      <div class="row"><button class="btn p" id="gyGo" data-act="gy-save" ${P.need || !P.crn ? 'disabled' : ''}>استيراد ومقارنة</button><button class="btn" data-act="modal-close">إلغاء</button></div>`, { size: 'md', oneCol: true });
  }
  CHG['gy-can'] = () => { const k = document.getElementById('gyK'), c = document.getElementById('gyC'); document.getElementById('gyGo').disabled = !!((k && !k.value) || (c && !c.checked)); };
  async function saveRead(u, P, src, file) {
    const r = await E.SRV('rayat_read_save', { p: { term: termId(), crn: u.crn, src, file, termCode: P.termCode || '', comps: P.comps, rows: P.rows, names: P.names } });
    if (!r || !r.comps) throw new Error('لم يؤكد الخادم حفظ القراءة.'); Y.rd[u.crn] = r; Y.err[u.crn] = ''; reset(u); Y.cmp = kOf(u); Y.f = 'all'; S.tab = 'sync';
  }
  ACT['gy-save'] = async () => {
    const I = Y.imp; if (!I || I.busy) return; const P = clone(I.P), k = document.getElementById('gyK');
    if (k) { if (!k.value) return; P.comps = { [k.value]: P.comps['?'] }; Object.keys(P.rows).forEach((i) => { P.rows[i] = { [k.value]: P.rows[i]['?'] }; }); }
    I.busy = true; try { await saveRead(I.u, P, 'file', I.file); Y.imp = null; closeModal(); render(true); toast('حُفظت قراءة رايات، وهذه المقارنة.'); }
    catch (x) { I.busy = false; const b = document.getElementById('gyErr'); if (b) { b.hidden = false; b.textContent = E.errMsg(x, 'لم تُحفظ القراءة. تحقق من الاتصال وأعد المحاولة.'); } }
  };

  /* الجسر: قراءة فقط، بالآلية القائمة نفسها وتذكرتها */
  ACT['gy-br'] = async () => { const u = E.fix().u; if (!u) return; Y.op.br = true; await gUpGo(u.crn, 'read'); S.tab = 'sync'; if (A.view !== 'gedit') go('gedit'); else render(true); };
  ACT['gy-inst'] = () => go('gsync');
  CHG['gy-res'] = async (e) => {
    const u = E.fix().u, t = e.value; if (!t.trim() || !u) return; const j = G.parseResult(t); if (!j) { toast('النص ليس نتيجة صالحة من جسر الدرجات.'); return; }
    if (String(j.crn) !== u.crn) { toast(`النتيجة للشعبة ${j.crn}، والمختارة ${u.crn}.`); return; }
    if (j.status === 'error' || j.status === 'nosection' || !j.roster) { toast('لم يقرأ الجسر درجات من رايات' + (j.error ? ': ' + j.error : '.')); return; }
    const op = await gTakeResult(t); if (!op) return; const P = { comps: {}, rows: {}, names: {} };
    (j.comps || []).forEach((c) => { if (G.compBy(u.sec, c.k)) P.comps[c.k] = Number(c.max) || null; });
    Object.keys(j.roster).forEach((id) => { const x = j.roster[id], g = {}; Object.keys(P.comps).forEach((k) => { if (x.g && x.g[k] !== undefined && !(x.e && x.e[k])) g[k] = NV(x.g[k]); }); P.rows[id] = g; P.names[id] = x.n || ''; });
    try { await saveRead(u, P, 'bridge', op.id); render(true); toast('حُفظت قراءة رايات، وهذه المقارنة.'); } catch (x) { toast(E.errMsg(x, 'لم تُحفظ القراءة.')); }
  };

  /* ---------- اعتماد درجات رايات في حاضر ---------- */
  ACT['gy-ask'] = () => {
    const u = E.fix().u; if (!u || E.why(u.sec)) return; const L = rows(u).filter((x) => canTake(x) && (Y.sel[kOf(u)] || {})[rk(x)]); if (!L.length) return;
    Y.ap = { u, L, key: E.key().slice(0, 40), busy: false };
    modal(`<h2>اعتماد المزامنة: ${L.length} من درجات رايات</h2><div class="gnote warn">ستحل درجة رايات محل درجة حاضر لهؤلاء وحدهم، ويُسجَّل ذلك في سجل التعديلات. لا يُكتب شيء في رايات.</div>${table(L)}<label class="ck ge-ck"><input type="checkbox" id="gyOk" data-change="gy-ok"> <span>راجعت الدرجات والأرقام التدريبية وأوافق على اعتمادها في حاضر</span></label><div id="gyErr" class="gnote bad" role="alert" hidden></div><div class="row"><button class="btn p" id="gyDo" data-act="gy-do" disabled>اعتماد المزامنة</button><button class="btn" data-act="modal-close">إلغاء</button></div>`, 'wide');
  };
  CHG['gy-ok'] = (e) => { document.getElementById('gyDo').disabled = !e.checked; };
  ACT['gy-do'] = async () => {
    const P = Y.ap; if (!P || P.busy || !document.getElementById('gyOk').checked) return; P.busy = true; const crn = P.u.crn;
    try {
      const r = await E.SRV('grade_sync_apply', { p: { key: P.key, term: termId(), crn, ok: true, rows: P.L.map((x) => ({ tid: x.id, name: x.name, k: x.c.k, old: x.h, new: x.r, rid: x.rid })) } });
      if (!r || r.n !== P.L.length || !r.rows.every((z, i) => Number(z.new) === P.L[i].r)) throw new Error('لم يؤكد الخادم حفظ كل الدرجات.');
      const m = A.raw.gmarks[crn] = clone(A.raw.gmarks[crn] || { g: {}, t: {} }); m.g = m.g || {}; m.t = m.t || {};
      r.rows.forEach((z) => { (m.g[z.tid] = m.g[z.tid] || {})[z.k] = Number(z.new); (m.t[z.tid] = m.t[z.tid] || {})[z.k] = [z.at, z.by]; });
      gLog([['gedit', crn, '', '', '', '', `اعتماد ${r.n} من درجات رايات، والتفصيل في سجل التعديلات`]]);
      reset(P.u); Y.done = { k: kOf(P.u), n: r.n }; Y.ap = null; S.log = null; closeModal(); rebuild(); render(true); toast(`اعتُمدت ${r.n} من درجات رايات في حاضر.`);
    } catch (x) { P.busy = false; const net = !x || x.status === 0 || x.status >= 500, b = document.getElementById('gyErr'); if (b) { b.hidden = false; b.textContent = net ? 'لم يصل تأكيد الخادم. اضغط «اعتماد المزامنة» مرة أخرى؛ لن يتكرر ما حُفظ.' : E.errMsg(x, 'لم تُحفظ الدرجات.') + ' لم تتغير أي درجة.'; } }
    if (W) W.bump('gmarks'); else setTimeout(() => window.HAADER_MIRROR.pull(false), 300);
  };

  /* ---------- تقرير المطابقة ---------- */
  ACT['gy-rep'] = () => { if (!dl || !can('export')) { toast('التصدير غير متاح لهذا الحساب.'); return; } modal('<h2>تصدير تقرير المطابقة</h2><p>يشمل كل المتدربين في الجزء المختار بحالاتهم.</p><div class="row"><button class="btn p" data-act="gy-xl">ملف Excel</button><button class="btn" data-act="gy-pdf">للطباعة أو PDF</button><button class="btn" data-act="modal-close">إلغاء</button></div>'); };
  const src = (u) => (G.parts(u.sec)[u.kind] || []).map((c) => { const r = rdg(u.crn, c.k); return `${E.cLabel(c)}: ${r ? `قراءة رايات ${gDT(r.at)} (${r.src === 'bridge' ? 'جسر حاضر' : r.src === 'page' ? 'صفحة الدرجات المركبة' : r.file})` : 'لم تُقرأ'}`; });
  const fname = (u, x) => `تقرير مطابقة الدرجات ${u.no} - ${new Date().toISOString().slice(0, 10)}.${x}`;
  ACT['gy-xl'] = async () => {
    const u = E.fix().u; let X; try { X = await loadXLSX(); } catch (e) { toast('تعذر تحميل مكتبة Excel.'); return; } const L = rows(u);
    const top = [['تقرير مطابقة الدرجات بين حاضر ورايات'], [`${u.sec.name} (${u.sec.code})، الشعبة ${u.no} ${u.kind}، ${hTermName()}`]].concat(src(u).map((t) => [t]), [[]], [['م', 'المتدرب', 'الرقم التدريبي', 'المكون', 'رمز المكون', 'القصوى', 'درجة حاضر', 'درجة رايات', 'حالة المطابقة']]);
    const wb = X.utils.book_new(), ws = X.utils.aoa_to_sheet(top.concat(L.map((x, i) => [i + 1, x.name, x.id, E.cLabel(x.c), x.c.k, x.c.max, x.h === null ? '' : x.h, x.r === null ? '' : x.r, ST[x.st][0]]))); wb.Workbook = { Views: [{ RTL: true }] }; ws['!cols'] = [6, 34, 14, 18, 10, 9, 11, 11, 30].map((w) => ({ wch: w })); X.utils.book_append_sheet(wb, ws, 'المطابقة');
    closeModal(); await save(fname(u, 'xlsx'), new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  };
  ACT['gy-pdf'] = () => { const u = E.fix().u, L = rows(u); closeModal(); save(fname(u, 'html'), printDoc('تقرير مطابقة الدرجات', `${gDocTop('تقرير مطابقة الدرجات بين حاضر ورايات', u.sec)}<p>الشعبة ${esc(u.no)} ${esc(u.kind)}. ${src(u).map(esc).join('، ')}.</p><table><thead><tr><th>م</th><th>الرقم التدريبي</th><th>المتدرب</th><th>المكون</th><th>درجة حاضر</th><th>درجة رايات</th><th>حالة المطابقة</th></tr></thead><tbody>${L.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.id)}</td><td>${esc(x.name)}</td><td>${esc(E.cLabel(x.c))}</td><td>${cell(x.h)}</td><td>${cell(x.r)}</td><td>${ST[x.st][0]}</td></tr>`).join('')}</tbody></table>${PRINT_JS}`)); };

  { const g = PCAP.find((x) => x[0] === 'الدرجات'); if (g) g[1].push(['مطابقة الدرجات مع رايات واعتمادها في حاضر', 'الشعب المسندة إليه، والاطلاع على غيرها', 'شعبه وحده', '—', '—', '—']); }
  window.HAADER_GS = { Y, view, state, load, parse, rows, RAYAT };
})();
