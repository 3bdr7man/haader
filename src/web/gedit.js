/* ====================================================================
   منصة حاضر — تعديل درجات المتدربين
   المدرب يختار الشعبة والمتدرب ثم قسم الدرجة ويعتمد الدرجة الجديدة من نافذة واحدة.
   الحفظ والتحقق والسجل على الخادم (supabase/31_gedit.sql) في معاملة واحدة، ولا تظهر رسالة نجاح
   إلا بعد أن يعيد الخادم الدرجة مقروءة من المحفوظ. بعد الاعتماد لا تُعرض الدرجة السابقة في أي
   واجهة معتادة؛ تبقى في سجل التعديلات وحده، لمدرب الشعبة ولمسؤول المنصة.
   ==================================================================== */
if (document.getElementById('shell')) (() => {
  const W = window.HAADER_WEB || null;
  const MIR = () => !!(!W && window.HAADER_MIRROR && window.HAADER_MIRROR.rpc && A.rpcOn && A.rpcOn());
  const live = () => !!W || MIR();
  const SRV = (fn, a) => (W ? W.rpc(fn, a) : window.HAADER_MIRROR.rpc(fn, a));
  const PAST = () => !!(W && W.termView);
  const errMsg = (e, d) => (e && /[؀-ۿ]/.test(e.message || '') ? e.message : d);
  const S = { code: '', kind: '', crn: '', tid: '', q: '', tab: 'edit', ed: null, ok: null, log: null, logErr: '', logBusy: false, lf: { crn: '', q: '' } };
  const digits = (v) => String(v == null ? '' : v).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٫،]/g, '.').trim();
  const key = () => 'GE-' + Date.now().toString(36) + '-' + hex(crypto.getRandomValues(new Uint8Array(10)));

  /* ---------- الصلاحيات ---------- */
  const role = () => (!A.me ? '' : isViewer() ? 'viewer' : isHead() ? 'head' : isAdmin() ? 'admin' : 'trainer');
  const allowed = () => ['admin', 'trainer'].includes(role());
  /* التعديل لمدرب الشعبة المسندة إليه وحده. مسؤول المنصة يطّلع ويراجع السجل، ولا يعدّل شعبة غيره */
  const own = (crn) => !!A.me && gOwner(crn) === A.me.id && gMay(crn);

  /* ---------- الشعب: رقم مستقل لكل جزء، والدرجات في الشعبة المرجعية ---------- */
  function units() {
    const out = [];
    gSecs().filter((s) => gSee(s.crn)).forEach((sec) => {
      const pair = String(sec.pair || ''), pk = Object.keys(G.parts(sec)), kindOf = (n) => (A.raw.sections[n] || {}).kind;
      pk.forEach((p) => { const no = pk.length > 1 && pair && kindOf(pair) === p ? pair : sec.crn; out.push({ sec, crn: sec.crn, no, kind: p, code: sec.code, name: sec.name }); });
    });
    return out;
  }
  const uniq = (a) => [...new Set(a)];
  function fix() {
    const U = units(), codes = uniq(U.map((u) => u.code)); if (!codes.includes(S.code)) S.code = codes.length === 1 ? codes[0] : '';
    const C = U.filter((u) => u.code === S.code), kinds = uniq(C.map((u) => u.kind)); if (!kinds.includes(S.kind)) S.kind = kinds.length === 1 ? kinds[0] : '';
    const N = C.filter((u) => u.kind === S.kind); if (!N.some((u) => u.crn === S.crn)) { S.crn = N.length === 1 ? N[0].crn : ''; S.tid = ''; }
    const u = N.find((x) => x.crn === S.crn) || null;
    if (!u || !u.sec.rows.some((r) => r.id === S.tid)) S.tid = '';
    return { U, C, N, u, row: u && S.tid ? u.sec.rows.find((r) => r.id === S.tid) : null };
  }
  const cLabel = (c) => (/نهائي/.test(c.desc || '') ? 'الاختبار النهائي' : /فصلي|أعمال/.test(c.desc || '') ? 'أعمال السنة' : c.desc || c.k);
  const subs = (crn, tid, k) => ((((A.raw.gmarks[crn] || {}).s || {})[tid] || {})[k]) || {};
  const cur = (sec, tid, k, item) => { if (!item) return G.val(gMarks(sec.crn), tid, k); const v = subs(sec.crn, tid, k)[item]; return G.isNum(v) ? v : null; };
  const show = (v) => (v === null || v === undefined ? '<span class="ge-no">غير مرصودة</span>' : G.fmt(v));

  /* ---------- البحث ---------- */
  function found(F) {
    const q = G.normName(digits(S.q)), pool = F.u ? [F.u] : F.U.filter((u) => (!S.code || u.code === S.code) && (!S.kind || u.kind === S.kind));
    if (!F.u && q.length < 2) return null;
    const out = [], words = q.split(' ').filter(Boolean);
    pool.forEach((u) => u.sec.rows.forEach((r) => { const n = G.normName(r.name); if (!q || r.id.includes(q) || words.every((w) => n.includes(w))) out.push({ u, r }); }));
    return out.sort((a, b) => (b.r.el ? 1 : 0) - (a.r.el ? 1 : 0) || String(a.r.name).localeCompare(String(b.r.name), 'ar'));
  }
  function list(F) {
    const L = found(F);
    if (!L) return '<p class="ge-hint">اختر الشعبة لعرض متدربيها، أو اكتب حرفين فأكثر من الاسم أو الرقم التدريبي للبحث في كل شعبك.</p>';
    if (!L.length) return `<p class="ge-hint"><b>لا متدرب بهذا البحث${F.u ? ` في الشعبة ${esc(F.u.no)}` : ''}.</b> راجع الاسم أو الرقم${F.u ? '، أو غيّر الشعبة' : ''}.</p>`;
    return `<div class="ge-c">${F.u ? `${L.length} من ${F.u.sec.rows.length} في الشعبة` : `النتائج: ${L.length}`}</div><ul class="ge-l">${L.slice(0, 60).map(({ u, r }) => `<li><button type="button" class="${S.tid === r.id && F.u ? 'on' : ''}" data-act="ge-pick" data-crn="${esc(u.crn)}" data-kind="${esc(u.kind)}" data-id="${esc(r.id)}" ${S.tid === r.id && F.u ? 'aria-current="true"' : ''}><b>${esc(r.name)}</b><span dir="ltr">${esc(r.id)}</span>${F.u ? '' : `<small>${esc(u.name)}، الشعبة ${esc(u.no)} ${esc(u.kind)}</small>`}${r.el ? `<small>${(G.parts(u.sec)[u.kind] || []).map((c) => { const v = cur(u.sec, r.id, c.k, ''); return `${esc(cLabel(c))}: ${v === null ? 'غير مرصودة' : G.fmt(v)}`; }).join('، ')}</small>` : ''}${r.el ? '' : `<small class="na">غير قابل للرصد: ${esc(r.st || '')}</small>`}</button></li>`).join('')}</ul>${L.length > 60 ? '<p class="ge-hint">يظهر أول 60. ضيّق البحث لعرض غيرهم.</p>' : ''}`;
  }

  /* ---------- بطاقة المتدرب وأقسام درجاته ---------- */
  function why(sec) {
    if (PAST()) return 'هذا فصل سابق معروض للاطلاع، والتعديل في الفصل النشط وحده.';
    if (!own(sec.crn)) return `الشعبة مسندة إلى ${gOwnerName(sec.crn)}. التعديل لمدرب المقرر وحده، وهي لك للاطلاع والمتابعة.`;
    const g = gGate(sec.crn); if (g) return g;
    if ((A.raw.sections[sec.crn] || {}).state === 'مغلقة') return 'الشعبة مغلقة، فلا تُعدَّل درجاتها.';
    return live() ? '' : 'التعديل من الرابط الرسمي للمنصة.';
  }
  function card(F) {
    const { u, row } = F, sec = u.sec, rs = G.rowState(sec, gMarks(sec.crn), row), w = why(sec), can1 = !w && row.el, max = G.total(sec), done = rs.st === 'done';
    const pct = done && max ? Math.round((rs.total / max) * 10000) / 100 : null, lv = done ? LVN[gLevel(rs.total, max, sec.code)] : null;
    const btn = (k, item, label) => (can1 ? `<button type="button" class="btn s ge-b" data-act="ge-edit" data-k="${esc(k)}" data-item="${esc(item)}" aria-label="تعديل ${esc(label)}"><span aria-hidden="true">✏️</span> تعديل</button>` : '<span class="sub">للاطلاع</span>');
    const ry = (k, v) => { const q = window.HAADER_GS ? window.HAADER_GS.state(sec.crn, row.id, k, v) : ['', '']; return `<span class="chip ${q[1]}">${q[0]}</span>`; };
    const tr = (label, v, m, act, cls, r) => `<tr class="${cls || ''}"><th scope="row">${esc(label)}</th><td class="n ge-v">${show(v)}<small class="ge-m"> من ${G.fmt(m)}</small></td><td class="n ge-x">${G.fmt(m)}</td><td class="n ge-r">${r || ''}</td><td class="n">${act}</td></tr>`;
    const body = (G.parts(sec)[u.kind] || []).map((c) => {
      const its = (sec.items || {})[c.k], v = rs.g[c.k];
      if (!Array.isArray(its)) return tr(cLabel(c), v, c.max, btn(c.k, '', cLabel(c)), 'gm', ry(c.k, v));
      return tr(cLabel(c), v, c.max, '<span class="sub">مجموع بنوده</span>', 'gm sum', ry(c.k, v)) + its.map((i) => tr(i.n, cur(sec, row.id, c.k, i.n), i.max, btn(c.k, i.n, i.n), 'it')).join('');
    }).join('');
    const ok = S.ok && S.ok.crn === sec.crn && S.ok.tid === row.id ? `<div class="gnote ok ge-ok" role="status"><b>اعتُمد التعديل وحُفظ.</b> «${esc(S.ok.label)}» الآن ${G.fmt(S.ok.v)} من ${G.fmt(S.ok.max)}.${S.ok.miss ? ' مجموع القسم يُحسب عند اكتمال بنوده.' : ''} رايات: لم يُكتب فيها شيء، فارصد الدرجة فيها أيضاً. <small dir="ltr">${esc(S.ok.id)}</small></div>` : '';
    return `<section class="panel ge-card" id="geCard"><header><div><h2>${esc(row.name)}</h2><p>الرقم التدريبي <b dir="ltr">${esc(row.id)}</b></p><p>${esc(sec.name)} (${esc(sec.code)})، الشعبة ${esc(u.no)} ${esc(u.kind)}${u.no !== u.crn ? `، تُرصد درجاتها في ${esc(u.crn)}` : ''}</p></div>
      <dl>${Object.keys(G.parts(sec)).length > 1 ? (() => { const P = G.parts(sec)[u.kind], v = P.map((c) => rs.g[c.k]).filter((x) => G.isNum(x)); return `<div><dt>مجموع الجزء ال${esc(u.kind)}</dt><dd>${v.length ? G.fmt(G.round2(v.reduce((a, b) => a + b, 0))) : '—'} <small>من ${G.fmt(P.reduce((a, c) => a + Number(c.max), 0))}</small></dd></div>`; })() : ''}<div><dt>المجموع الكلي</dt><dd>${rs.total === null ? '—' : G.fmt(rs.total)} <small>من ${G.fmt(max)}</small></dd></div><div><dt>النسبة</dt><dd>${pct === null ? '—' : pct + '%'}</dd></div><div><dt>المستوى</dt><dd>${lv ? `${lv[1]} ${lv[0]}` : '—'}</dd></div></dl></header>
      ${done || !row.el ? '' : '<p class="ge-hint">بعض الدرجات لم تُرصد، فالمجموع لما رُصد حتى الآن، والنسبة والمستوى يظهران عند الاكتمال.</p>'}${ok}
      ${row.el ? '' : `<div class="gnote warn">غير قابل للرصد (${esc(row.st || 'حالة القيد')})، فلا تُعدَّل درجاته.</div>`}${w ? `<div class="gnote info">${esc(w)}</div>` : ''}
      <div class="tw"><table class="ge-t"><thead><tr><th class="nos" scope="col">قسم الدرجة</th><th class="n nos" scope="col">الدرجة الحالية</th><th class="n nos ge-x" scope="col">الدرجة القصوى</th><th class="n nos ge-r" scope="col">في رايات</th><th class="n nos" scope="col">الإجراء</th></tr></thead><tbody>${body}</tbody></table></div></section>`;
  }

  /* ---------- الصفحة ---------- */
  const opt = (v, t, s, d) => `<option value="${esc(v)}" ${v === s ? 'selected' : ''} ${d ? 'disabled' : ''}>${esc(t)}</option>`;
  function terms() {
    const T = window.HAADER_TERMS || {}, all = T.all ? T.all().filter((t) => t.status !== 'future' || t.id === (T.active || {}).id) : [], c = T.cur || T.active;
    if (!all.length || !c) return `<select disabled><option>${esc(hTermName())}</option></select>`;
    return `<select data-change="ge-term" id="geTerm">${all.map((t) => opt(t.id, `${T.label(t)}${t.status === 'active' ? '' : ' (للاطلاع)'}`, c.id)).join('')}</select>`;
  }
  function form(F) {
    const sel = (id, k, first, items, v, off) => `<select id="${id}" data-change="ge-set" data-k="${k}" ${off ? 'disabled' : ''}>${opt('', first, v)}${items}</select>`;
    return `<section class="panel ge-f"><label>الفصل التدريبي${terms()}</label>
      <label>المقرر${sel('geCode', 'code', 'اختر المقرر', uniq(F.U.map((u) => u.code)).map((c) => opt(c, `${F.U.find((u) => u.code === c).name} (${c})`, S.code)).join(''), S.code)}</label>
      <label>نوع الشعبة${sel('geKind', 'kind', 'نظري أو عملي', uniq(F.C.map((u) => u.kind)).map((k) => opt(k, k, S.kind)).join(''), S.kind, !S.code)}</label>
      <label>رقم الشعبة${sel('geCrn', 'crn', 'اختر الشعبة', F.N.map((u) => opt(u.crn, u.no, S.crn)).join(''), S.crn, !S.kind)}</label></section>`;
  }
  const tabs = () => `<div class="tabs" role="tablist">${[['edit', 'تعديل الدرجات'], ['sync', 'مزامنة الدرجات مع رايات'], ['log', 'سجل التعديلات']].map(([k, t]) => `<button class="tab ${S.tab === k ? 'on' : ''}" role="tab" aria-selected="${S.tab === k}" data-act="ge-tab" data-k="${k}">${t}</button>`).join('')}</div>`;
  VIEWS.gedit = () => {
    const T = 'تعديل درجات المتدربين';
    if (!allowed()) return `${gHead(T, 'لمدرب المقرر، ولمسؤول المنصة للمتابعة.')}<section class="panel empty"><p>هذا الحساب لا يعدّل الدرجات ولا يعرض سجل تعديلها.</p></section>`;
    if (!gHas()) return gNoData(T);
    const head = `${gHead(T, 'اختر الشعبة والمتدرب، ثم القسم المراد تعديله.', `<a class="btn" id="geRayat" href="${(window.HAADER_GS || {}).RAYAT || RAYAT_GRADES}" target="_blank" rel="noopener noreferrer">فتح سجل الدرجات في رايات</a>`)}${gLoading()}${tabs()}`;
    if (S.tab === 'log') return head + logView();
    const F = fix(), Y = window.HAADER_GS; if (Y && F.u) Y.load(F.u.crn); if (S.tab === 'sync' && Y) return head + form(F) + Y.view(F);
    return `${head}${form(F)}<div class="ge-g ${F.row ? 'has' : ''}"><section class="panel ge-s"><label for="geQ">البحث عن المتدرب</label><input type="search" id="geQ" autocomplete="off" placeholder="الاسم أو جزء منه، أو الرقم التدريبي" value="${esc(S.q)}"><div id="geList">${list(F)}</div></section>
      ${F.row ? card(F) : '<section class="panel ge-e"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9a2.500 2.500 0 00-3.500-3.500L4.500 16.500 4 20z"/></svg><p>اختر متدرباً لعرض أقسام درجاته.</p></section>'}</div>`;
  };
  const paint = () => { const b = document.getElementById('geList'); if (b) b.innerHTML = list(fix()); };
  document.addEventListener('input', (ev) => { if (ev.target && ev.target.id === 'geQ') { S.q = ev.target.value; paint(); } });
  CHG['ge-set'] = (e) => { const k = e.dataset.k; S[k] = e.value; if (k === 'code') { S.kind = ''; S.crn = ''; } if (k !== 'kind') S.tid = ''; S.ok = null;   /* تبديل النظري والعملي يبقي المتدرب نفسه إن كان في الشعبة المرجعية نفسها */
    const F = fix(); if (F.u) S.q = ''; render(true); const n = document.getElementById(F.u ? 'geQ' : S.kind ? 'geCrn' : S.code ? 'geKind' : 'geCode'); if (n) n.focus({ preventScroll: true }); };
  CHG['ge-term'] = (e) => { const T = window.HAADER_TERMS || {}; if (!W || !W.setTermView) { toast('استعراض الفصول السابقة من الرابط الرسمي للمنصة.'); render(true); return; } W.setTermView(T.active && e.value === T.active.id ? null : e.value); };
  ACT['ge-tab'] = (e) => { S.tab = e.dataset.k; render(true); if (S.tab === 'log') loadLog(); };
  ACT['ge-pick'] = (e) => {
    const s = A.raw.gsec[e.dataset.crn]; if (!s) return;
    S.code = s.code; S.kind = e.dataset.kind; S.crn = e.dataset.crn; S.tid = e.dataset.id; S.ok = null; render(true);
    const c = document.getElementById('geCard'); if (c && c.getBoundingClientRect().top > innerHeight * 0.6) c.scrollIntoView({ block: 'start' });
  };

  /* ---------- نافذة التعديل ---------- */
  ACT['ge-edit'] = (e) => {
    const F = fix(); if (!F.row) return; const { u, row } = F, sec = u.sec, k = e.dataset.k, item = e.dataset.item || '', c = G.compBy(sec, k), it = item ? ((sec.items || {})[k] || []).find((x) => x.n === item) : null;
    const w = why(sec); if (w || !c || (item && !it)) { toast(w || 'قسم الدرجة غير موجود في التوزيع. حدّث الصفحة.'); return; }
    const E = S.ed = { key: key(), crn: sec.crn, tid: row.id, name: row.name, k, item, old: cur(sec, row.id, k, item), max: it ? it.max : c.max, label: item || cLabel(c), sec: c, busy: false };
    const kv = (a, b) => `<div><dt>${a}</dt><dd>${b}</dd></div>`;
    modal(`<h2>تعديل درجة: ${esc(E.label)}</h2><dl class="ge-kv">${kv('اسم المتدرب', `<b>${esc(row.name)}</b>`)}${kv('الرقم التدريبي', `<b dir="ltr">${esc(row.id)}</b>`)}${kv('المقرر والشعبة', `${esc(sec.name)}، الشعبة ${esc(u.no)} ${esc(u.kind)}`)}${kv('قسم الدرجة', `${esc(E.label)}${item ? `، من ${esc(cLabel(c))}` : ''}`)}${kv('الدرجة الحالية', show(E.old))}${kv('الدرجة القصوى', `<b>${G.fmt(E.max)}</b>`)}</dl>
      <div class="ge-in"><label for="geNew">الدرجة الجديدة</label><input id="geNew" type="text" inputmode="decimal" autocomplete="off" dir="ltr" aria-describedby="geErr geSum" placeholder="من 0 إلى ${G.fmt(E.max)}"><p id="geSum" class="ge-hint" aria-live="polite"></p></div>
      <label class="ge-why" for="geWhy">سبب التعديل (اختياري)<input id="geWhy" type="text" maxlength="500" autocomplete="off"></label>
      <label class="ck ge-ck"><input type="checkbox" id="geCk"> <span>تحققت أن الرقم التدريبي <b dir="ltr">${esc(row.id)}</b> للمتدرب المقصود</span></label>
      <div id="geErr" class="gnote bad" role="alert" hidden></div>
      <div class="row"><button class="btn p" id="geOk" data-act="ge-ok" disabled>اعتماد التعديل</button><button class="btn" data-act="modal-close">إلغاء</button></div>`, { size: 'md', icon: 'edit', oneCol: true });
  };
  /* قيمة الخانة: رقم صالح، أو رسالة الخطأ */
  function read() {
    const E = S.ed, raw = digits((document.getElementById('geNew') || {}).value); if (raw === '') return { msg: '' };
    if (!/^-?\d+(\.\d+)?$/.test(raw)) return { msg: 'الدرجة رقم فقط.' };
    const v = Number(raw); if (v < 0) return { msg: 'الدرجة لا تقل عن صفر.' };
    if (v > E.max) return { msg: `الدرجة تتجاوز القصوى المسموح بها، وهي ${G.fmt(E.max)}.` };
    if (Math.round(v * 100) / 100 !== v) return { msg: 'خانتان عشريتان على الأكثر.' };
    if (E.old !== null && v === E.old) return { msg: 'هذه هي الدرجة المعتمدة الآن.' };
    return { v };
  }
  const err = (t) => { const b = document.getElementById('geErr'); if (b) { b.hidden = !t; b.textContent = t || ''; } };
  function live1() {
    const E = S.ed, ok = document.getElementById('geOk'); if (!E || !ok) return; const r = read(), sum = document.getElementById('geSum'); err(r.msg);
    ok.disabled = E.busy || r.v === undefined || !document.getElementById('geCk').checked;
    if (!E.item) { sum.textContent = ''; return; }
    const its = A.raw.gsec[E.crn].items[E.k], vs = its.map((i) => (i.n === E.item ? r.v : cur(A.raw.gsec[E.crn], E.tid, E.k, i.n)));
    sum.textContent = r.v === undefined ? '' : vs.some((x) => !G.isNum(x)) ? `مجموع ${cLabel(E.sec)} يُحسب بعد رصد بقية بنوده.` : `مجموع ${cLabel(E.sec)} بعد الاعتماد: ${G.fmt(G.round2(vs.reduce((a, b) => a + b, 0)))} من ${G.fmt(E.sec.max)}`;
  }
  ['input', 'change'].forEach((t) => document.addEventListener(t, (ev) => { if (ev.target && ['geNew', 'geCk'].includes(ev.target.id)) live1(); }));
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target && ['geNew', 'geWhy', 'geCk'].includes(ev.target.id)) { ev.preventDefault(); const b = document.getElementById('geOk'); if (b && !b.disabled) b.click(); else if (S.ed && read().v !== undefined) err('أكّد مطابقة الرقم التدريبي أولاً.'); } });

  ACT['ge-ok'] = async () => {
    const E = S.ed; if (!E || E.busy) return; const r = read(); if (r.v === undefined || !document.getElementById('geCk').checked) { live1(); return; }
    const T = window.HAADER_TERMS || {}, term = (T.active || {}).id; if (!term) { err('لم يُحمَّل الفصل التدريبي بعد. انتظر لحظة ثم أعد المحاولة.'); return; }
    E.busy = true; err(''); const lock = (on) => ['geNew', 'geWhy', 'geCk'].forEach((i) => { const x = document.getElementById(i); if (x) x.disabled = on; }); lock(true);
    let res;
    try { res = await SRV('grade_edit_set', { p: { key: E.key, term, crn: E.crn, tid: E.tid, name: E.name, k: E.k, item: E.item, old: E.old, new: r.v, reason: document.getElementById('geWhy').value, ok: true } }); if (!res || !res.id || Number(res.new) !== r.v) throw new Error('لم يؤكد الخادم حفظ الدرجة، فلا يُعد التعديل معتمداً.'); }
    catch (x) {
      E.busy = false; lock(false); const net = !x || x.status === 0 || x.status >= 500;
      setTimeout(() => { live1(); err(net ? 'لم يصل تأكيد الخادم. تحقق من الاتصال ثم اضغط «اعتماد التعديل» مرة أخرى؛ لن يتكرر التعديل إن كان قد حُفظ.' : errMsg(x, 'لم تُحفظ الدرجة. أعد المحاولة.')); }, 0);
      if (W) W.bump('gmarks'); return;
    }
    const m = A.raw.gmarks[E.crn] = clone(A.raw.gmarks[E.crn] || { g: {}, t: {} }), put = (o, p, v) => { p.slice(0, -1).forEach((q) => { o = o[q] = o[q] || {}; }); o[p[p.length - 1]] = v; };
    if (E.item) put(m, ['s', E.tid, E.k, E.item], r.v); if (res.comp !== null && res.comp !== undefined) put(m, ['g', E.tid, E.k], Number(res.comp)); put(m, ['t', E.tid, E.k], [res.at, res.by]);
    gLog([['gedit', E.crn, E.tid, E.item ? `${E.k}: ${E.item}` : E.k, '', '', `العملية ${res.id}، والتفصيل في سجل التعديلات`]]);
    S.ok = { crn: E.crn, tid: E.tid, label: E.label, v: r.v, max: E.max, miss: !!res.miss, id: res.id }; S.ed = null; S.log = null;
    closeModal(); rebuild(); render(true); toast(`اعتُمد التعديل: ${E.label} ${G.fmt(r.v)} من ${G.fmt(E.max)}.`);
    if (W) W.bump('gmarks'); else setTimeout(() => window.HAADER_MIRROR.pull(false), 300);
  };
  Object.assign(GACT, { gedit: 'تعديل درجة متدرب' });

  /* ---------- سجل التعديلات: لمدرب الشعبة ولمسؤول المنصة ---------- */
  async function loadLog() {
    if (S.logBusy) return; S.logBusy = true; S.logErr = ''; const a = JSON.stringify(S.lf);
    try { if (!live()) throw new Error('السجل من الرابط الرسمي للمنصة.'); S.log = await SRV('grade_edit_log', { p: { crn: S.lf.crn, q: S.lf.q, term: (window.HAADER_TERMS || {}).view || '', limit: 500 } }); }
    catch (e) { S.log = null; S.logErr = errMsg(e, 'تعذر تحميل السجل.'); }
    S.logBusy = false; const b = document.getElementById('geLog'); if (b) b.innerHTML = logBody(); if (a !== JSON.stringify(S.lf)) loadLog();
  }
  const SRC = { edit: 'صفحة التعديل', rayat: 'اعتماد من رايات', zero: 'قاعدة الصفر', entry: 'إدخال الدرجات', import: 'استيراد أو إجراء على الخادم' }, sup = () => isAdmin();
  const mineRows = () => ((S.log && S.log.rows) || []).filter((r) => isAdmin() || PAST() || gOwner(r.crn) === A.me.id);
  function logBody() {
    if (S.logErr) return `<div class="gnote bad">${esc(S.logErr)} <button class="btn s" data-act="ge-relog">إعادة المحاولة</button></div>`;
    if (!S.log) return '<p class="ge-hint">جارٍ تحميل السجل…</p>'; const L = mineRows();
    if (!L.length) return `<p class="ge-hint">${S.lf.crn || S.lf.q ? 'لا تعديلات بهذه التصفية.' : 'لا تعديلات مسجلة بعد. يظهر هنا كل تعديل يُعتمد من هذه الصفحة.'}</p>`;
    return `<div class="tw"><table class="ge-lt"><thead><tr><th class="n">الوقت</th><th>المتدرب</th><th>المقرر والشعبة</th><th>قسم الدرجة</th>${sup() ? '<th class="n">السابقة</th>' : ''}<th class="n">الجديدة</th><th>المنفذ</th><th>السبب</th><th class="n">حالة العملية</th></tr></thead><tbody>${L.map((r) => `<tr><td class="n">${gDT(r.at)}<br><small dir="ltr">${esc(r.id)}</small></td><td><b>${esc(r.name)}</b><br><small dir="ltr">${esc(r.tid)}</small></td><td>${esc(r.course)}<br><small>${esc(r.crn)}</small></td><td>${esc(r.label)}<br><small>من ${G.fmt(r.max)}</small></td>${sup() ? `<td class="n">${r.old === null || r.old === undefined ? '—' : G.fmt(r.old)}</td>` : ''}<td class="n"><b>${r.new === null ? 'حُذفت' : G.fmt(r.new)}</b></td><td>${esc(r.by)}</td><td>${esc(r.reason || '—')}</td><td class="n"><span class="chip ok">${r.status === 'done' || !r.status ? 'محفوظة في حاضر' : esc(r.status)}</span><br><small>${SRC[r.src] || ''}</small></td></tr>`).join('')}</tbody></table></div>${S.log.n > S.log.rows.length ? `<p class="ge-hint">يظهر آخر ${S.log.rows.length} من ${S.log.n}. استخدم التصفية لعرض الأقدم.</p>` : ''}`;
  }
  function logView() {
    if (!S.log && !S.logErr && !S.logBusy) setTimeout(loadLog, 0); const crns = uniq(units().map((u) => u.crn));
    return `<section class="panel"><div class="gnote info">سجل داخلي دائم لا يُعدَّل ولا يُحذف. ${isAdmin() ? 'تراه بصفتك مسؤول المنصة لكل الشعب.' : 'ترى فيه عمليات شعبك، والدرجة السابقة لمسؤول المنصة وحده.'}</div>
      <div class="ge-f ge-lf"><label>الشعبة<select data-change="ge-lcrn">${opt('', 'كل الشعب', S.lf.crn)}${crns.map((c) => opt(c, c, S.lf.crn)).join('')}</select></label><label>المتدرب<input type="search" id="geLq" autocomplete="off" placeholder="الاسم أو الرقم التدريبي" value="${esc(S.lf.q)}"></label>${dl && can('export') ? '<button class="btn" data-act="ge-xl">تنزيل Excel</button>' : ''}</div><div id="geLog">${logBody()}</div></section>`;
  }
  CHG['ge-lcrn'] = (e) => { S.lf.crn = e.value; loadLog(); };
  document.addEventListener('input', (ev) => { if (ev.target && ev.target.id === 'geLq') { S.lf.q = digits(ev.target.value); clearTimeout(S.lt); S.lt = setTimeout(loadLog, 350); } });
  ACT['ge-relog'] = () => loadLog();
  ACT['ge-xl'] = async () => {
    const L = mineRows(); if (!L.length) { toast('لا تعديلات للتصدير.'); return; } let X; try { X = await loadXLSX(); } catch (e) { toast('تعذر تحميل مكتبة Excel.'); return; }
    const wb = X.utils.book_new(), ws = X.utils.aoa_to_sheet([['رقم العملية', 'الوقت', 'اسم المتدرب', 'الرقم التدريبي', 'المقرر', 'الشعبة', 'قسم الدرجة', 'القصوى', ...(sup() ? ['السابقة'] : []), 'الجديدة', 'المنفذ', 'السبب', 'حالة العملية', 'المصدر']].concat(L.map((r) => [r.id, gDT(r.at), r.name, r.tid, r.course, r.crn, r.label, r.max, ...(sup() ? [r.old === null || r.old === undefined ? '' : r.old] : []), r.new === null ? '' : r.new, r.by, r.reason, 'محفوظة في حاضر', SRC[r.src] || ''])));
    wb.Workbook = { Views: [{ RTL: true }] }; ws['!cols'] = [28, 18, 32, 14, 26, 9, 18, 9, 9, 9, 28, 40, 18, 18].map((w) => ({ wch: w })); X.utils.book_append_sheet(wb, ws, 'سجل التعديلات');
    await save(`سجل تعديل الدرجات - ${new Date().toISOString().slice(0, 10)}.xlsx`, new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  };

  /* ---------- القائمة ومصفوفة الصلاحيات ---------- */
  if (!NAV.some(([, L]) => L.some((x) => x[0] === 'gedit'))) NAV[0][1].push(['gedit', 'تعديل درجات المتدربين']);
  HICON.gedit = 'M4 20h4L19 9a2.500 2.500 0 00-3.500-3.500L4.500 16.500 4 20zM14 7l3.500 3.500M13 20h7';
  { const b0 = buildNav; buildNav = function () { const r = b0.apply(this, arguments); if (A.me && !allowed()) { const x = document.querySelector('#nav a[data-v="gedit"]'); if (x) x.remove(); } return r; }; }
  { const g = PCAP.find((x) => x[0] === 'الدرجات'); if (g) g[1].push(['تعديل درجات المتدربين', 'الشعب المسندة إليه وحدها', 'شعبه وحده', '—', '—', '—'], ['سجل تعديل الدرجات', 'كل الشعب، مع الدرجة السابقة', 'شعبه، دون الدرجة السابقة', '—', '—', '—']); }
  { const b = render; render = function () { const r = b.apply(this, arguments); if (A.view !== 'gedit') { S.ok = null; S.log = null; S.logErr = ''; } return r; }; }
  window.HAADER_GE = { S, units, found, fix, loadLog, own, why, live, SRV, PAST, cLabel, cur, key, errMsg };
})();
