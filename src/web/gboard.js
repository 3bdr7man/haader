/* ====================================================================
   منصة حاضر — لوحة نتائج المتدربين
   قراءة وعرض فقط: لا تكتب درجة ولا تغيّر ترتيب السجلات. الدرجة المعروضة هي المحفوظة في gmarks كما هي.
   - العظمى: مجموع حدود ما بدأ رصده، فلا يُحسب الاختبار الذي لم يُعقد بعد نقصاً على أحد.
   - من تنقصه درجة مرصودة لزملائه لا يُعطى صفراً ولا مركزاً، ويظهر بعد أصحاب المراكز بما ينقصه.
   - المركز: ترتيب تنافسي (1، 2، 2، 4)، ويُحسب من كل المتدربين فلا يتغير بالبحث أو التصفية.
   - المستويات من إعدادات المنصة (gLvSet في index.html).
   ==================================================================== */
if (document.getElementById('shell')) (() => {
  const D0 = () => ({ code: '', crn: '', scope: 'total', sort: 'score', dir: -1, q: '', lvl: '', from: '', to: '' });
  const B = Object.assign(D0(), { open: new Set(), n: 150, tab: 'res' });
  const LAB = { LEC1: 'أعمال الفصل، نظري', LEC2: 'الاختبار النهائي، نظري', LAB1: 'أعمال الفصل، عملي', LAB2: 'الاختبار النهائي، عملي' };
  const cname = (c) => LAB[c.k] || `${c.desc || c.k}`;
  const opt = (v, t, cur) => `<option value="${esc(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(t)}</option>`;
  const pc = (v, max) => Math.round((v / max) * 1000) / 10;
  const ptx = (x) => `${x}%`;

  /* سجل المزامنة مع منصة تقني: للقراءة هنا، ويكتبه الخادم وحده */
  A.raw.gsrc = A.raw.gsrc || {}; try { if (Array.isArray(HCOLS) && !HCOLS.includes('gsrc')) HCOLS.push('gsrc'); } catch (e) { /* النسخة الاحتياطية */ }
  { const o = boot; boot = async function () { await o(); if (typeof db !== 'undefined' && db) try { gWatch('gsrc'); } catch (e) { /* */ } }; }

  /* ---------- البيانات ---------- */
  const seen = () => gSecs().filter((s) => gSee(s.crn));
  const sub = (crn, id, k, n) => { const v = ((((A.raw.gmarks[crn] || {}).s || {})[id] || {})[k] || {})[n]; return G.isNum(v) ? v : null; };
  const itemsOf = (sec, k) => (sec.items || {})[k] || [];
  /* المكوّنات التي رُصدت في كل الشعب المختارة، حتى تكون المقارنة بين الشعب عادلة */
  function basis(secs, part) {
    const L = secs.map((s) => gBasis(s, gMarks(s.crn)).filter((c) => !part || c.part === part));
    return (L[0] || []).filter((c) => L.every((x) => x.some((y) => y.k === c.k && y.max === c.max)));
  }
  function scopes(secs) {
    const s = secs[0]; if (!s) return []; const parts = G.parts(s), pk = Object.keys(parts), o = [['الإجمالي', [['total', 'الدرجة الإجمالية']]]];
    if (pk.length > 1) o.push(['الجزء', pk.map((p) => ['p:' + p, `مجموع الجزء ال${p}`])]);
    o.push(['المكوّنات', G.comps(s).map((c) => ['c:' + c.k, cname(c)])]);
    pk.forEach((p) => { const L = parts[p].flatMap((c) => itemsOf(s, c.k).map((i) => [`i:${c.k}:${i.n}`, `${i.n}${pk.length > 1 ? `، ${p}` : ''}`])); if (L.length) o.push([`الواجبات والاختبارات${pk.length > 1 ? `، ${p}` : ''}`, L]); });
    return o;
  }
  /* درجة متدرب في النطاق المختار: v المحفوظ، وmax عظماه، وmiss ما لم يُرصد له */
  function model(secs, scope, all) {
    const [t, a, b] = scope.split(':'), out = { rows: [], base: [], later: [], max: 0, kind: t };
    if (!secs.length) return out;
    if (t === 'total' || t === 'p') { out.base = all ? G.comps(secs[0]) : basis(secs, t === 'p' ? a : ''); out.later = G.comps(secs[0]).filter((c) => (t !== 'p' || c.part === a) && !out.base.some((x) => x.k === c.k)); out.max = out.base.reduce((n, c) => n + c.max, 0); }
    else if (t === 'c') { const c = G.compBy(secs[0], a); out.base = c ? [c] : []; out.max = c ? c.max : 0; }
    else { const it = itemsOf(secs[0], a).find((x) => x.n === b); out.max = it ? it.max : 0; }
    secs.forEach((sec) => {
      const M = gMarks(sec.crn); let max = out.max; if (t === 'i') { const it = itemsOf(sec, a).find((x) => x.n === b); max = it ? it.max : out.max; } else if (t === 'c') { const c = G.compBy(sec, a); max = c ? c.max : out.max; }
      sec.rows.forEach((r, i) => {
        const x = { id: r.id, name: r.name, sec, crn: sec.crn, el: !!r.el, st: r.st || '', ord: i, v: null, max, miss: [], bad: '' };
        if (t === 'i') { x.v = sub(sec.crn, r.id, a, b); if (x.v !== null && (x.v < 0 || x.v > max)) x.bad = `خارج الحد ${G.fmt(max)}`; if (x.v === null) x.miss = [b]; }
        else { let n = 0, sum = 0, m = 0; out.base.forEach((c) => { const v = G.val(M, r.id, c.k), e = G.storedBad(sec, c.k, v); if (e) x.bad = `${cname(c)}: ${e}`; if (G.isNum(v)) { n++; sum += v; m += c.max; } else x.miss.push(cname(c)); }); if (n) { x.v = G.round2 ? G.round2(sum) : Math.round(sum * 100) / 100; x.got = m; } }
        x.k = !x.el ? 'na' : x.bad ? 'err' : x.v === null ? 'none' : x.miss.length ? 'part' : 'ok';
        if (x.k === 'ok' && max > 0) { x.p = pc(x.v, max); x.l = gLevel(x.v, max, sec.code); }
        out.rows.push(x);
      });
    });
    const R = out.rows.filter((x) => x.k === 'ok').sort((x, y) => y.v - x.v); let last = null;
    R.forEach((x, i) => { x.rank = last && last.v === x.v ? last.rank : i + 1; if (last && last.v === x.v) { x.tie = true; last.tie = true; } last = x; });
    out.n = R.length; return out;
  }
  const KO = { ok: 0, err: 1, part: 2, none: 3, na: 4 };
  const byName = (a, b) => String(a.name).localeCompare(String(b.name), 'ar');
  function order(rows) {
    const d = B.dir, f = B.sort === 'name' ? (a, b) => byName(a, b) * d : B.sort === 'id' ? (a, b) => String(a.id).localeCompare(String(b.id), 'en', { numeric: true }) * d : (a, b) => KO[a.k] - KO[b.k] || ((a.v ?? -1) - (b.v ?? -1)) * (a.k === 'ok' ? d : -1) || byName(a, b) || String(a.id).localeCompare(String(b.id));
    return rows.slice().sort(f);
  }
  const num = (t) => { const s = String(t).replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace('٫', '.').trim(); return s === '' || isNaN(+s) ? null : +s; };
  function filter(rows) {
    const q = G.normName(String(B.q).replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c))), lo = num(B.from), hi = num(B.to);
    return rows.filter((x) => (!q || G.normName(x.name).includes(q) || x.id.includes(q)) && (B.lvl === '' || (B.lvl === 'x' ? x.k !== 'ok' : x.l === +B.lvl && x.k === 'ok')) && (lo === null || (x.k === 'ok' && x.v >= lo)) && (hi === null || (x.k === 'ok' && x.v <= hi)));
  }
  const filtered = () => !!(B.q || B.lvl !== '' || B.from !== '' || B.to !== '');

  /* ---------- الاختيار ---------- */
  function pick(fix) {
    const L = seen(); if (fix) { const s = L.filter((x) => x.crn === fix); return { L, secs: s, course: null }; }
    const C = [...new Map(L.map((s) => [s.code, s])).values()];
    if (!C.some((s) => s.code === B.code)) B.code = ((L.find((s) => s.crn === A.gCrn) || L.find((s) => gMay(s.crn)) || L[0]) || {}).code || '';
    const inC = L.filter((s) => s.code === B.code); if (B.crn !== '*' && !inC.some((s) => s.crn === B.crn)) B.crn = inC.some((s) => s.crn === A.gCrn) ? A.gCrn : (inC[0] || {}).crn || '';
    return { L, C, inC, secs: B.crn === '*' ? inC : inC.filter((s) => s.crn === B.crn) };
  }
  function scopeOk(secs) { const ok = scopes(secs).some(([, L]) => L.some(([k]) => k === B.scope)); if (!ok) B.scope = 'total'; }
  const scopeName = (secs) => { for (const [, L] of scopes(secs)) for (const [k, t] of L) if (k === B.scope) return t; return ''; };

  /* ---------- العرض ---------- */
  const IC = { rank: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0zM7 6H4v1.500A3.500 3.500 0 007.500 11M17 6h3v1.500a3.500 3.500 0 01-3.500 3.500' };
  const lvChip = (i, tip) => `<span class="gl gl${i + 1}"${tip ? ` title="${esc(tip)}"` : ''}><i aria-hidden="true">${LVN[i][1]}</i>${LVN[i][0]}</span>`;
  const rng = (s, i) => (i === 0 ? `${s.a}% فأعلى` : i === 1 ? `من ${s.b}% إلى أقل من ${s.a}%` : i === 2 ? `من ${s.c}% إلى أقل من ${s.b}%` : `أقل من ${s.c}%`), rs = (s, i) => (i === 0 ? `من ${s.a}%` : i === 1 ? `من ${s.b}%` : i === 2 ? `من ${s.c}%` : `دون ${s.c}%`);
  const KS = { part: 'غير مكتمل', none: 'لم تُرصد', err: 'قيمة تحتاج مراجعة', na: 'غير قابل للرصد' };
  const bar = (p, l) => `<span class="gb" aria-hidden="true"><i class="${l === undefined ? 'b' : 'l' + (l + 1)}" style="width:${Math.max(0, Math.min(100, p))}%"></i></span>`;
  function kpis(rows, m, secs) {
    const ok = rows.filter((x) => x.k === 'ok'), vs = ok.map((x) => x.v), s = gLvSet(secs[0] && secs[0].code), one = new Set(ok.map((x) => x.max)).size <= 1, of = one && m.max ? `<small>من ${G.fmt(m.max)}</small>` : '';
    const avg = vs.length ? Math.round((vs.reduce((a, b) => a + b, 0) / vs.length) * 100) / 100 : null, tot = m.kind === 'total', hi = ok.filter((x) => x.l <= 1).length, lo = ok.filter((x) => x.l === 3).length, ps = s.p == null ? null : ok.filter((x) => x.p >= s.p).length;
    const c = (cls, v, t, sm, tip) => `<div class="gk ${cls}"${tip ? ` title="${esc(tip)}"` : ''}><span>${t}</span><b>${v}</b>${sm || ''}</div>`;
    return `<div class="gks">${c('', rows.length, 'إجمالي المتدربين', `<small>${ok.length} لهم مركز</small>`, 'يشمل من لم تكتمل درجاتهم وغير القابلين للرصد')}${c('', vs.length ? G.fmt(Math.max(...vs)) : '—', 'أعلى درجة', vs.length ? of : '')}${c('', vs.length ? G.fmt(Math.min(...vs)) : '—', 'أقل درجة', vs.length ? of : '')}${c('', avg === null ? '—' : G.fmt(avg), 'متوسط الدرجات', avg !== null && one && m.max ? `<small>${ptx(pc(avg, m.max))}</small>` : '', 'من اكتملت درجاتهم فقط')}${c('up', hi, 'درجات مرتفعة', `<small>${s.b}% فأعلى</small>`)}${c('dn', lo, 'يحتاجون إلى تحسين', `<small>أقل من ${s.c}%</small>`)}${!tot ? '' : s.p == null ? c('mt', 'غير محدد', 'نسبة النجاح', '<small>لم يُحدَّد حد النجاح</small>', 'يحدده مسؤول المنصة من «حدود المستويات»') : c('', ok.length ? ptx(pc(ps, ok.length)) : '—', 'نسبة النجاح', `<small>${ps} من ${ok.length}، الحد ${s.p}%</small>`, m.later.length ? 'محسوبة من المرصود حتى الآن، وليست نتيجة نهائية' : '')}</div>`;
  }
  function detail(x) {
    const M = gMarks(x.crn), sec = x.sec, line = (t, v, max, big) => `<li class="${big ? 'b' : ''}"><span>${esc(t)}</span><b>${G.isNum(v) ? `${G.fmt(v)} <small>/ ${G.fmt(max)}</small>` : '<em>لم تُرصد</em>'}</b>${G.isNum(v) && max > 0 ? bar(pc(v, max), gLevel(v, max, sec.code)) : bar(0)}</li>`;
    return `<div class="gdt">${G.comps(sec).map((c) => `<div><h4>${esc(cname(c))}</h4><ul>${itemsOf(sec, c.k).map((i) => line(i.n, sub(x.crn, x.id, c.k, i.n), i.max)).join('')}${line(itemsOf(sec, c.k).length ? 'المجموع' : 'الدرجة', G.val(M, x.id, c.k), c.max, true)}</ul></div>`).join('')}</div>`;
  }
  function row(x, many) {
    const o = B.open.has(x.crn + x.id), top = x.k === 'ok' && x.rank <= 3 && (B.sort === 'score' || true), miss = x.k === 'part' ? `ينقصه: ${x.miss.join('، ')}` : '';
    const rk = x.k === 'ok' ? `<span class="grk ${top ? 'r' + x.rank : ''}" title="المركز ${x.rank}${x.tie ? '، مكرر لتساوي الدرجة' : ''}">${x.rank}</span>${x.tie ? '<small class="gtie" title="مركز مكرر لتساوي الدرجة">مكرر</small>' : ''}` : '<span class="grk z" title="لا مركز قبل اكتمال الدرجات">—</span>';
    const sc = x.k === 'ok' ? `<span class="gs gs${x.l + 1}"><b>${G.fmt(x.v)}</b><em>/ ${G.fmt(x.max)}</em></span>` : x.k === 'part' ? `<span class="gs gs0" title="مجموع المرصود له حتى الآن"><b>${G.fmt(x.v)}</b><em>/ ${G.fmt(x.got)}</em></span>` : x.k === 'err' ? `<span class="gs gs4"><b>${x.v === null ? '!' : G.fmt(x.v)}</b></span>` : '<span class="gs gsz">—</span>';
    const c2 = many ? `<td class="n gc-s" data-l="الشعبة">${esc(x.crn)}</td>` : '';
    return `<tr class="gr ${x.k === 'ok' ? '' : 'off'} ${top ? 'top' : ''} ${o ? 'op' : ''}"><td class="n gc-r">${rk}</td><td class="gc-n"><button class="gnx" data-act="gb-open" data-k="${esc(x.crn + x.id)}" aria-expanded="${o}" title="تفصيل الدرجات"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg><span>${esc(x.name)}</span></button>${x.k === 'part' ? `<small>${esc(miss)}</small>` : x.k === 'err' ? `<small>${esc(x.bad)}</small>` : x.k === 'na' ? `<small>${esc(x.st)}</small>` : ''}</td><td class="n gc-i">${esc(x.id)}</td>${c2}<td class="n gc-v">${sc}</td><td class="n gc-m">${x.k === 'ok' ? G.fmt(x.max) : x.k === 'part' ? G.fmt(x.got) : '—'}</td><td class="gc-p">${x.k === 'ok' ? `${bar(x.p, x.l)}<b>${ptx(x.p)}</b>` : '<span class="sub">—</span>'}</td><td class="gc-l">${x.k === 'ok' ? lvChip(x.l, rng(gLvSet(x.sec.code), x.l)) : `<span class="gl gl0"${miss ? ` title="${esc(miss)}"` : ''}>${KS[x.k]}</span>`}</td></tr>${o ? `<tr class="gdr"><td colspan="${many ? 8 : 7}">${detail(x)}</td></tr>` : ''}`;
  }
  const th = (k, t, cls) => { const on = B.sort === k; return `<th class="nos ${cls}" scope="col" ${on ? `aria-sort="${B.dir === 1 ? 'ascending' : 'descending'}"` : ''}><button data-act="gb-sort" data-k="${k}" title="ترتيب حسب ${t}">${t}<i aria-hidden="true">${on ? (B.dir === 1 ? '▲' : '▼') : '↕'}</i></button></th>`; };
  /* ---------- عرض الدرجات الموحد: تطبيقات الحاسب المتقدمة وحده ----------
     قسمان فقط: أعمال السنة /60 والاختبار النهائي /40، والإجمالي لا يُحسب إلا باكتمالهما.
     «إظهار / إخفاء التنسيق السابق» يبدّل العرض في هذا المتصفح وحده، ولا يمس أي درجة. */
  const UT = 'عرض الدرجات الموحد – تطبيقات الحاسب المتقدمة', UKEY = 'haader.gOldFmt';
  const U = { old: (() => { try { return localStorage.getItem(UKEY) === '1'; } catch (e) { return false; } })() };
  const isUni = (s) => { const c = s ? G.comps(s) : []; return !!s && G.normName(s.name || '') === G.normName('تطبيقات الحاسب المتقدمة') && c.length === 2 && c.some((x) => x.k === 'LAB1' && +x.max === 60) && c.some((x) => x.k === 'LAB2' && +x.max === 40); };
  const uBar = (s) => `<div class="ubar" id="uBar"><div><b>${U.old ? 'التنسيق السابق' : esc(UT)}</b><small>${U.old ? 'معروض الآن. العرض الموحد محفوظ، والدرجات واحدة في العرضين.' : `المعتمد لهذا المقرر.${gMay(s.crn) && !A.readOnly ? ' لإدخال درجة أو تعديلها أظهر التنسيق السابق.' : ''}`}</small></div><button class="btn ${U.old ? 'p' : ''}" data-act="gb-uni" aria-pressed="${U.old}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12s3.300-6 9-6 9 6 9 6-3.300 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.600"/>${U.old ? '<path d="M4 4l16 16"/>' : ''}</svg>إظهار / إخفاء التنسيق السابق</button></div>`;
  const src = (crn) => (A.raw.gsrc || {})[crn] || null;
  const srcOf = (x) => { const s = src(x.crn), o = s && (s.g || {})[x.id]; return o && G.val(gMarks(x.crn), x.id, s.k) === o.v ? Object.assign({ f: s.f, max: s.max }, o) : null; };
  const revOf = (x) => { const s = src(x.crn); return (s && (s.rev || {})[x.id]) || null; };
  const uTone = (v, max, code) => { const l = gLevel(v, max, code); return l <= 1 ? 1 : l === 2 ? 2 : 3; };
  const UL = { 1: 'مرتفعة', 2: 'متوسطة', 3: 'منخفضة' };
  const uModel = (secs) => { const m = model(secs, 'total', true); m.rows.forEach((x) => { const M = gMarks(x.crn); x.y = G.val(M, x.id, 'LAB1'); x.f = G.val(M, x.id, 'LAB2'); if (x.k === 'none' && x.el) x.k = 'part'; x.t = x.k === 'ok' ? uTone(x.v, x.max, x.sec.code) : 0; }); return m; };
  const uFilter = (rows) => { const q = G.normName(String(B.q).replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c))); return rows.filter((x) => !q || G.normName(x.name).includes(q) || x.id.includes(q)); };
  function uRow(x, many) {
    const o = B.open.has(x.crn + x.id), ok = x.k === 'ok', top = ok && x.rank <= 3, s = x.sec.code, rv = revOf(x), sr = srcOf(x);
    const part = (v, max) => (G.isNum(v) ? `<span class="up w${uTone(v, max, s)}">${G.fmt(v)}</span>` : '<span class="up z" title="لم تُرصد، ولا تُحسب صفراً">—</span>');
    const st = x.k === 'na' ? x.st || 'غير قابل للرصد' : x.k === 'err' ? x.bad : ok ? '' : `لم تُرصد: ${x.miss.map((t) => (/النهائي/.test(t) ? 'الاختبار النهائي' : 'أعمال السنة')).join('، ')}`;
    return `<tr class="gr ${ok ? '' : 'off'} ${top ? 'top u' + x.rank : ''} ${o ? 'op' : ''}"><td class="n uc-r">${ok ? `<span class="grk ${top ? 'r' + x.rank : ''}" title="المركز ${x.rank}${x.tie ? '، مكرر لتساوي الإجمالي' : ''}">${x.rank}</span>` : '<span class="grk z" title="لا مركز قبل اكتمال الدرجتين">—</span>'}</td><td class="uc-n"><button class="gnx" data-act="gb-open" data-k="${esc(x.crn + x.id)}" aria-expanded="${o}" title="تفصيل الدرجات"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg><span>${esc(x.name)}</span></button>${st ? `<small>${esc(st)}</small>` : ''}${rv ? `<small class="urv">قيد المراجعة: ${esc(x.k === 'na' && G.isNum(rv.o) ? `درجته في تقني ${G.fmt(rv.o)} من 100 ولم تُستورد` : rv.why)}</small>` : ''}</td><td class="n uc-i">${esc(x.id)}${many ? `<small>الشعبة ${esc(x.crn)}</small>` : ''}</td><td class="n uc-y" data-l="أعمال السنة /60">${x.el ? part(x.y, 60) : '<span class="up z">—</span>'}</td><td class="n uc-f" data-l="الاختبار النهائي /40">${x.el ? part(x.f, 40) : '<span class="up z">—</span>'}</td><td class="n uc-t">${ok ? `<span class="ut w${x.t}" title="${UL[x.t]}: ${ptx(x.p)}">${G.fmt(x.v)}</span>` : `<span class="ut z">${x.k === 'na' ? 'غير قابل للرصد' : x.k === 'err' ? 'تحتاج مراجعة' : 'غير مكتمل'}</span>`}</td></tr>${o ? `<tr class="gdr"><td colspan="6">${sr ? `<p class="usr">درجة الاختبار في منصة تقني <b>${G.fmt(sr.o)}</b> من ${G.fmt(sr.max)}، وبعد التحويل (× ${sr.f}) <b>${G.fmt(sr.v)}</b> من 40.</p>` : rv ? `<p class="usr">${G.isNum(rv.o) ? `درجته في منصة تقني ${G.fmt(rv.o)}، ولم تُستورد. ` : ''}السبب: ${esc(rv.why)}.</p>` : ''}${detail(x)}</td></tr>` : ''}`;
  }
  function uni(P, fix) {
    const secs = P.secs, many = secs.length > 1, m = uModel(secs), s = gLvSet(secs[0].code), ok = m.rows.filter((x) => x.k === 'ok'), vs = ok.map((x) => x.v), n = (f) => m.rows.filter(f).length, rows = m.rows;
    if (!['score', 'name', 'id'].includes(B.sort)) B.sort = 'score';
    const avg = vs.length ? Math.round((vs.reduce((a, b) => a + b, 0) / vs.length) * 100) / 100 : null, ps = s.p == null ? null : ok.filter((x) => x.p >= s.p).length, imp = n((x) => srcOf(x)), rv = rows.filter((x) => revOf(x)), na = n((x) => x.k === 'na'), part = n((x) => x.k === 'part' || x.k === 'err');
    const c = (cls, v, t, sm, tip) => `<div class="gk ${cls}"${tip ? ` title="${esc(tip)}"` : ''}><span>${t}</span><b>${v}</b><small>${sm || ''}</small></div>`, d = (v) => (v === null || !vs.length ? '—' : G.fmt(v));
    const ks = `<div class="gks uks">${c('', rows.length, 'عدد المتدربين', na ? `غير القابلين للرصد: ${na}` : 'كلهم قابلون للرصد')}${c('', vs.length ? d(Math.max(...vs)) : '—', 'أعلى إجمالي', 'من 100')}${c('', vs.length ? d(Math.min(...vs)) : '—', 'أقل إجمالي', 'من 100')}${c('', d(avg), 'متوسط الإجمالي', 'لمن اكتملت درجاتهم')}${c('ug', n((x) => x.t === 1), 'درجات مرتفعة', `${s.b} فأعلى`)}${c(part ? 'uo' : '', part, 'لم تكتمل درجاتهم', 'تنقصهم درجة أو أكثر')}${c('', imp, 'درجات مستوردة بنجاح', rv.length ? `${rv.length} قيد المراجعة` : 'من منصة تقني', 'درجات الاختبار النهائي المطابقة لسجل المزامنة مع منصة تقني')}${c('', ps === null || !ok.length ? '—' : ps, 'الناجحون', ps === null ? 'لم يُحدَّد حد النجاح' : `من ${ok.length}، والحد ${s.p}`)}</div>`;
    const sel = fix ? '' : `<label>المقرر<select data-change="gb-set" data-k="code">${P.C.map((x) => opt(x.code, `${x.name} (${x.code})`, B.code)).join('')}</select></label><label>الشعبة<select data-change="gb-set" data-k="crn">${P.inC.length > 1 ? opt('*', `كل الشعب (${P.inC.length})`, B.crn) : ''}${P.inC.map((x) => opt(x.crn, `الشعبة ${x.crn}`, B.crn)).join('')}</select></label>`;
    const tl = `<div class="utl">${sel}<label class="q">بحث<input type="search" data-gbq="q" id="gbQ" placeholder="الاسم أو الرقم التدريبي" value="${esc(B.q)}"></label><label>الترتيب<select data-change="gb-ord">${[['score:-1', 'الإجمالي: الأعلى أولاً'], ['score:1', 'الإجمالي: الأقل أولاً'], ['name:1', 'الاسم'], ['id:1', 'الرقم التدريبي']].concat(['name:-1', 'id:-1'].includes(B.sort + ':' + B.dir) ? [[B.sort + ':-1', B.sort === 'name' ? 'الاسم (تنازلي)' : 'الرقم التدريبي (تنازلي)']] : []).map(([k, t]) => opt(k, t, B.sort + ':' + B.dir)).join('')}</select></label></div>`;
    const vis = order(uFilter(rows)), one = !many && src(secs[0].crn), al = one ? `آخر مزامنة مع منصة تقني: ${gDT(one.at)}، من «${esc(one.exam)}» بدرجة عظمى ${G.fmt(one.max)}.` : '';
    const tb = vis.length ? `<div class="gtw"><table class="gbt ubt"><thead><tr><th class="n nos uc-r" scope="col">الترتيب</th>${th('name', 'اسم المتدرب', 'uc-n')}${th('id', 'الرقم التدريبي', 'n uc-i')}<th class="n nos uc-y" scope="col">أعمال السنة <i>/60</i></th><th class="n nos uc-f" scope="col">الاختبار النهائي <i>/40</i></th>${th('score', 'الإجمالي /100', 'n uc-t')}</tr></thead><tbody>${vis.slice(0, B.n).map((x) => uRow(x, many)).join('')}</tbody></table></div>${vis.length > B.n ? `<button class="btn" data-act="gb-more">عرض المزيد (${vis.length - B.n})</button>` : ''}` : '<div class="gemp"><b>لا متدرب بهذا البحث</b><p>غيّر الاسم أو الرقم التدريبي.</p></div>';
    const ex = can('export') ? `<div class="row"><button class="btn s" data-act="gb-x" ${vis.length ? '' : 'disabled'}>تصدير Excel</button><button class="btn s" data-act="gb-pdf" ${vis.length ? '' : 'disabled'}>طباعة أو PDF</button></div>` : '';
    return `<section class="panel gbp ubx"><div class="row between gbh"><h2>${many ? 'كل الشعب' : `الشعبة ${esc(secs[0].crn)}`}</h2>${ex}</div>${ks}${tl}${tb}<p class="gnt gkey"><span class="ukey"><i class="w1"></i>مرتفعة ${s.b} فأعلى<i class="w2"></i>متوسطة من ${s.c} إلى أقل من ${s.b}<i class="w3"></i>منخفضة أقل من ${s.c}</span> الترتيب بالإجمالي من 100. المتساوون يحملون المركز نفسه ويُرتبون بالاسم. من تنقصه إحدى الدرجتين يظهر «غير مكتمل» دون إجمالي. ${al}</p></section>`;
  }

  function inner(fix) { const P = pick(fix), s = P.secs[0]; return s && isUni(s) ? uBar(s) + (U.old ? old(fix, P) : uni(P, fix)) : old(fix, P); }
  function old(fix, P) {
    const secs = P.secs; if (!secs.length) return '<section class="panel empty"><h2>لا توجد نتائج لعرضها</h2><p>الدرجات تظهر لمدرب الشعبة ورئيس القسم ومسؤول المنصة.</p></section>';
    scopeOk(secs); const code = secs[0].code, m = model(secs, B.scope), vis = order(filter(m.rows)), s = gLvSet(code), many = secs.length > 1, cnt = [0, 1, 2, 3].map((i) => m.rows.filter((x) => x.k === 'ok' && x.l === i).length), rest = m.rows.length - m.n;
    const sl = (id, l, o) => `<label>${l}<select data-change="gb-set" data-k="${id}">${o}</select></label>`;
    const sels = `<div class="gsel">${fix ? '' : sl('code', 'المقرر', P.C.map((c) => opt(c.code, `${c.name} (${c.code})`, B.code)).join('')) + sl('crn', 'الشعبة', (P.inC.length > 1 ? opt('*', `كل الشعب (${P.inC.length})`, B.crn) : '') + P.inC.map((x) => opt(x.crn, `الشعبة ${x.crn}`, B.crn)).join(''))}${sl('scope', 'الاختبار أو الدرجة', scopes(secs).map(([g, L]) => `<optgroup label="${esc(g)}">${L.map(([k, t]) => opt(k, t, B.scope)).join('')}</optgroup>`).join(''))}</div>`;
    const note = (m.kind === 'total' || m.kind === 'p') && m.base.length && m.later.length ? `<p class="gnt">الدرجة العظمى الآن <b>${G.fmt(m.max)}</b>، وهي مجموع ما رُصد. لم يُرصد بعد${many ? ' في كل الشعب المختارة' : ''}: ${esc(m.later.map((c) => `${cname(c)} (${G.fmt(c.max)})`).join('، '))}.</p>` : '';
    const lv = `<div class="glv" role="group" aria-label="مستويات الأداء"><button class="${B.lvl === '' ? 'on' : ''}" data-act="gb-lv" data-v="" aria-pressed="${B.lvl === ''}">الكل <b>${m.rows.length}</b></button>${LVN.map((_, i) => `<button class="${B.lvl === String(i) ? 'on' : ''}" data-act="gb-lv" data-v="${i}" aria-pressed="${B.lvl === String(i)}" title="${rng(s, i)}. اضغط لعرض هذا المستوى وحده">${lvChip(i)}<small>${rs(s, i)}</small><b>${cnt[i]}</b></button>`).join('')}${rest ? `<button class="${B.lvl === 'x' ? 'on' : ''}" data-act="gb-lv" data-v="x" aria-pressed="${B.lvl === 'x'}" title="درجات غير مكتملة، أو متدرب غير قابل للرصد"><span class="gl gl0">بلا مركز</span><b>${rest}</b></button>` : ''}</div>`;
    const def = B.sort === 'score' && B.dir === -1 && !filtered();
    const tools = `<div class="gtl"><label class="q">بحث<input type="search" data-gbq="q" id="gbQ" placeholder="الاسم أو الرقم التدريبي" value="${esc(B.q)}"></label><label>الدرجة من<input type="text" inputmode="decimal" data-gbq="from" id="gbF" placeholder="0" value="${esc(B.from)}"></label><label>إلى<input type="text" inputmode="decimal" data-gbq="to" id="gbT" placeholder="${m.max ? G.fmt(m.max) : ''}" value="${esc(B.to)}"></label><label>الترتيب<select data-change="gb-ord">${[['score:-1', 'الدرجة: الأعلى أولاً'], ['score:1', 'الدرجة: الأقل أولاً'], ['name:1', 'الاسم'], ['id:1', 'الرقم التدريبي']].concat(['name:-1', 'id:-1'].includes(B.sort + ':' + B.dir) ? [[B.sort + ':-1', B.sort === 'name' ? 'الاسم (تنازلي)' : 'الرقم التدريبي (تنازلي)']] : []).map(([k, t]) => opt(k, t, B.sort + ':' + B.dir)).join('')}</select></label><button class="btn" data-act="gb-reset" ${def ? 'disabled' : ''} title="الدرجة من الأعلى إلى الأقل، بلا بحث ولا تصفية">الترتيب الافتراضي</button></div>`;
    const none = !m.n && !m.rows.some((x) => x.v !== null);
    const body = none ? `<div class="gemp"><b>لم تُرصد درجات بعد</b><p>${esc(scopeName(secs))}: لا توجد درجة محفوظة في ${many ? 'هذه الشعب' : 'هذه الشعبة'}. ستظهر النتائج هنا فور رصدها.</p></div>` : !vis.length ? '<div class="gemp"><b>لا نتائج بهذه التصفية</b><p>غيّر البحث أو النطاق، أو اضغط «الترتيب الافتراضي».</p></div>'
      : `<div class="gtw"><table class="gbt"><thead><tr><th class="n nos gc-r" scope="col" title="المتساوون في الدرجة يحملون المركز نفسه، ويُتخطى ما بعده: 1، 2، 2، 4">الترتيب</th>${th('name', 'اسم المتدرب', 'gc-n')}${th('id', 'الرقم التدريبي', 'n gc-i')}${many ? '<th class="n nos gc-s" scope="col">الشعبة</th>' : ''}${th('score', 'الدرجة', 'n gc-v')}<th class="n nos gc-m" scope="col">الدرجة العظمى</th><th class="nos gc-p" scope="col">النسبة</th><th class="nos gc-l" scope="col">مستوى الأداء</th></tr></thead><tbody>${vis.slice(0, B.n).map((x) => row(x, many)).join('')}</tbody></table></div>${vis.length > B.n ? `<button class="btn" data-act="gb-more">عرض المزيد (${vis.length - B.n})</button>` : ''}`;
    const adm = isAdmin() && !A.readOnly && !(window.HAADER_WEB && window.HAADER_WEB.termView);
    return `<section class="panel gbp">${sels}${note}${kpis(filter(m.rows), m, secs)}${filtered() ? `<p class="gnt">المؤشرات محسوبة من ${filter(m.rows).length} ظاهرين من ${m.rows.length}.</p>` : ''}</section>
      <section class="panel gbp"><div class="row between gbh"><h2>${esc(scopeName(secs))}${many ? '، كل الشعب' : `، الشعبة ${esc(secs[0].crn)}`}</h2><div class="row">${can('export') ? `<button class="btn s" data-act="gb-x" ${none || !vis.length ? 'disabled' : ''}>تصدير Excel</button><button class="btn s" data-act="gb-pdf" ${none || !vis.length ? 'disabled' : ''}>طباعة أو PDF</button>` : ''}${adm ? '<button class="btn s" data-act="gb-lim">حدود المستويات</button>' : ''}</div></div>${lv}${tools}${body}<p class="gnt gkey">معايير المستويات من الدرجة العظمى: ${LVN.map((x, i) => `${x[1]} ${x[0]} ${rng(s, i)}`).join('، ')}. ${s.set ? '' : 'هذه حدود مبدئية لم يعتمدها مسؤول المنصة بعد. '}المتساوون في الدرجة يحملون المركز نفسه، ومن لم تكتمل درجاته يظهر بعدهم بلا مركز.</p></section>`;
  }
  const board = (fix) => `<div id="gBoard" data-fix="${esc(fix || '')}">${inner(fix)}</div>`;
  const paint = () => { const b = document.getElementById('gBoard'); if (b) b.innerHTML = inner(b.dataset.fix); };
  const cur = () => { const b = document.getElementById('gBoard'), P = pick(b && b.dataset.fix), u = isUni(P.secs[0]) && !U.old, m = u ? uModel(P.secs) : model(P.secs, B.scope); return { u, secs: P.secs, m, vis: order((u ? uFilter : filter)(m.rows)), many: P.secs.length > 1 }; };

  VIEWS.gresults = () => {
    if (!gHas()) return gNoData('نتائج المتدربين');
    return `${gHead('نتائج المتدربين', 'الدرجات المحفوظة مرتبة من الأعلى إلى الأقل. العرض للقراءة، والتعديل من «إدخال درجات المتدربين».')}${gLoading()}${board('')}`;
  };
  /* نافذة الشعبة: النتائج أولاً، ثم مراحل الرصد وبيانات المقرر كما كانت */
  const sec0 = VIEWS.gsec;
  VIEWS.gsec = () => {
    const h = sec0(), crn = A.gCrn; if (A.view !== 'gsec' || !gSee(crn)) return h;
    const g = h.lastIndexOf('<section class="panel"><div class="row between"><h2 style="margin:0">جدول المتدربين'), s = h.indexOf('<ol class="gstages">'); if (g < 0 || s < 0) return h;
    const tabs = `<div class="tabs" role="tablist">${[['res', 'النتائج والترتيب'], ['det', 'كشف الدرجات التفصيلي']].map(([k, t]) => `<button class="tab ${B.tab === k ? 'on' : ''}" role="tab" aria-selected="${B.tab === k}" data-act="gb-tab" data-k="${k}">${t}</button>`).join('')}</div>`;
    return h.slice(0, s) + tabs + (B.tab === 'det' ? h.slice(g) : board(crn)) + h.slice(s, g);
  };

  /* صفحة الإدخال لهذا المقرر: العرض الموحد، والتنسيق السابق كما هو كاملاً بضغطة */
  const ent0 = VIEWS.gentry;
  VIEWS.gentry = () => {
    const h = ent0(), sec = gHas() ? gPick() : null; if (!sec || !isUni(sec) || !gSee(sec.crn)) return h;
    const i = h.indexOf('<section class="panel">'); if (i < 0) return h;
    return h.slice(0, i) + (U.old ? uBar(sec) + h.slice(i) : board(sec.crn));
  };
  ACT['gb-uni'] = () => { U.old = !U.old; try { localStorage.setItem(UKEY, U.old ? '1' : '0'); } catch (e) { /* تفضيل محلي */ } if (U.old) B.scope = 'total'; B.open.clear(); render(true); const n = document.querySelector('[data-act="gb-uni"]'); if (n) n.focus({ preventScroll: true }); };

  /* ---------- الأحداث ---------- */
  ACT['gb-open'] = (e) => { const k = e.dataset.k; if (B.open.has(k)) B.open.delete(k); else B.open.add(k); paint(); const n = document.querySelector(`[data-act="gb-open"][data-k="${k}"]`); if (n) n.focus({ preventScroll: true }); };
  ACT['gb-sort'] = (e) => { const k = e.dataset.k; if (B.sort === k) B.dir = -B.dir; else { B.sort = k; B.dir = k === 'score' ? -1 : 1; } paint(); const n = document.querySelector(`[data-act="gb-sort"][data-k="${k}"]`); if (n) n.focus({ preventScroll: true }); };
  ACT['gb-lv'] = (e) => { B.lvl = B.lvl === e.dataset.v ? '' : e.dataset.v; paint(); };
  ACT['gb-reset'] = () => { Object.assign(B, { sort: 'score', dir: -1, q: '', lvl: '', from: '', to: '', n: 150 }); paint(); };
  ACT['gb-more'] = () => { B.n += 300; paint(); };
  ACT['gb-tab'] = (e) => { B.tab = e.dataset.k; render(true); };
  ACT['gb-go'] = (e) => { const s = A.raw.gsec[e.dataset.crn]; if (s) { B.code = s.code; B.crn = s.crn; A.gCrn = s.crn; } go('gresults'); };
  CHG['gb-set'] = (el) => { const k = el.dataset.k; B[k] = el.value; if (k === 'code') B.crn = ''; if (k === 'crn' && el.value !== '*') A.gCrn = el.value; B.from = ''; B.to = ''; B.open.clear(); B.n = 150; el.blur(); A.dirty = false; paint(); };
  CHG['gb-ord'] = (el) => { const [k, d] = el.value.split(':'); B.sort = k; B.dir = +d; el.blur(); A.dirty = false; paint(); };
  let qt = null;
  document.addEventListener('input', (ev) => { const t = ev.target; if (!t.dataset || !t.dataset.gbq) return; B[t.dataset.gbq] = t.value; clearTimeout(qt); qt = setTimeout(() => { const i = t.id, p = t.selectionStart; paint(); const n = document.getElementById(i); if (n) { n.focus({ preventScroll: true }); try { n.setSelectionRange(p, p); } catch (e) { /* */ } } }, 160); });
  ['gb-open', 'gb-sort', 'gb-lv', 'gb-reset', 'gb-more', 'gb-tab', 'gb-go', 'gb-x', 'gb-pdf', 'gb-uni'].forEach((k) => VIEW_ACTS.add(k)); ['gb-set', 'gb-ord'].forEach((k) => VIEW_CHG.add(k));

  /* ---------- حدود المستويات (مسؤول المنصة) ---------- */
  ACT['gb-lim'] = () => {
    if (!isAdmin()) return; const b = document.getElementById('gBoard'), code = ((b ? pick(b.dataset.fix).secs[0] : gSecs()[0]) || {}).code || '', nm = (gSecs().find((s) => s.code === code) || {}).name || code, own = gLvSet(code).own, f = own ? gLvSet(code) : gLvSet();
    const inp = (id, t, v, r) => `<label>${t}<input type="number" id="${id}" min="0" max="100" step="0.5" value="${v == null ? '' : v}" ${r ? 'required' : ''}></label>`;
    modal(`<h2>حدود المستويات</h2><div class="sub">نسب من الدرجة العظمى. تغيّر التصنيف والألوان في العرض فقط، ولا تمس أي درجة.</div><form data-submit="gbLim" class="stack"><label>تُطبَّق على<select id="glS"><option value="*" ${own ? '' : 'selected'}>كل المقررات</option><option value="${esc(code)}" ${own ? 'selected' : ''}>${esc(nm)} وحده</option></select></label>${inp('glA', '★ متميز من (%)', f.a, 1)}${inp('glB', '▲ مرتفع من (%)', f.b, 1)}${inp('glC', '● متوسط من (%)، وما دونه يحتاج إلى تحسين', f.c, 1)}${inp('glP', 'حد النجاح (%)، اتركه فارغاً إن لم يُحدَّد', f.p, 0)}<div class="row"><button class="btn p">حفظ</button>${own ? `<button type="button" class="btn" data-act="gb-lim-x" data-c="${esc(code)}">العودة إلى حدود كل المقررات</button>` : ''}<button type="button" class="btn" data-act="modal-close">إلغاء</button></div></form>`, { oneCol: true });
  };
  const putLim = (code, v, what) => { const old = (gSet().lv || {})[code] || null; A.raw.gcfg.main = Object.assign({}, A.raw.gcfg.main || {}, { set: Object.assign({}, (A.raw.gcfg.main || {}).set, { lv: Object.assign({}, gSet().lv, { [code]: v }) }) }); enqueue('gcfg/main', { set: { lv: { [code]: v } } }); gLog([['set', '', '', '', JSON.stringify(old || ''), JSON.stringify(v || ''), what]]); closeModal(); render(true); };
  SUBMIT.gbLim = () => {
    if (!isAdmin()) return; const v = (i) => { const x = $(i).value.trim(); return x === '' ? null : +x; }, a = v('#glA'), b = v('#glB'), c = v('#glC'), p = v('#glP'), code = $('#glS').value;
    if (!(a <= 100 && a > b && b > c && c >= 0)) { toast('الحدود غير صحيحة: يجب أن يكون «متميز» أعلى من «مرتفع»، و«مرتفع» أعلى من «متوسط»، وكلها بين 0 و100.'); return; }
    if (p !== null && !(p > 0 && p <= 100)) { toast('حد النجاح غير صحيح: اكتب نسبة بين 1 و100، أو اتركه فارغاً.'); return; }
    putLim(code, { a, b, c, p }, `حدود مستويات الأداء: ${code === '*' ? 'كل المقررات' : code}`); toast('حُفظت حدود المستويات.');
  };
  ACT['gb-lim-x'] = (e) => { if (isAdmin()) { putLim(e.dataset.c, null, `حدود مستويات الأداء: ${e.dataset.c} يتبع كل المقررات`); toast('صار المقرر يتبع حدود كل المقررات.'); } };

  /* ---------- التصدير: بترتيب الشاشة وتصفيتها ---------- */
  const HX = [['FF12764A', 'FFE3F3EA'], ['FF0B6F78', 'FFDDF2F3'], ['FF9A4A00', 'FFFDEEDC'], ['FFA83A34', 'FFF9E8E6']];
  const UX = { 1: HX[0], 2: HX[2], 3: HX[3] };
  function info(c) { const s = gLvSet(c.secs[0].code), L = [`المقرر: ${c.secs[0].name} (${c.secs[0].code})`, `الشعبة: ${c.secs.map((x) => x.crn).join('، ')}`, c.u ? 'أعمال السنة 60 + الاختبار النهائي 40' : scopeName(c.secs), c.secs[0].term || ''].filter(Boolean);
    const f = []; if (B.q) f.push(`بحث «${B.q}»`); if (!c.u && B.lvl !== '') f.push(`المستوى: ${B.lvl === 'x' ? 'بلا مركز' : LVN[+B.lvl][0]}`); if (!c.u && (B.from !== '' || B.to !== '')) f.push(`الدرجة من ${B.from || 0} إلى ${B.to || G.fmt(c.m.max)}`);
    return { head: L.join(' | '), filt: f.join('، '), ord: B.sort === 'score' ? (B.dir === -1 ? 'الدرجة من الأعلى إلى الأقل' : 'الدرجة من الأقل إلى الأعلى') : B.sort === 'name' ? 'الاسم' : 'الرقم التدريبي', lv: c.u ? `الإجمالي: مرتفع ${s.b} فأعلى، متوسط من ${s.c} إلى أقل من ${s.b}، منخفض أقل من ${s.c}` : LVN.map((x, i) => `${x[1]} ${x[0]}: ${rng(s, i)}`).join('، '), later: c.m.later.length && c.m.base.length ? `الدرجة العظمى ${G.fmt(c.m.max)} من المرصود حتى الآن. لم يُرصد بعد: ${c.m.later.map(cname).join('، ')}` : '' }; }
  const fname = (c, e) => `نتائج ${c.secs[0].name} - ${c.many ? 'كل الشعب' : c.secs[0].crn} - ${c.u ? 'العرض الموحد' : scopeName(c.secs)}`.replace(/[^\p{L}\p{N} ._-]/gu, ' ').replace(/\s+/g, ' ').trim() + '.' + e;
  const libX = () => new Promise((res, rej) => { if (window.ExcelJS) return res(); const s = document.createElement('script'); s.src = 'vendor/exceljs-4.4.0.min.js'; s.onload = () => (window.ExcelJS ? res() : rej(new Error('load'))); s.onerror = () => rej(new Error('load')); document.head.appendChild(s); });
  ACT['gb-x'] = async () => {
    if (!can('export')) return; const c = cur(), I = info(c); try { await libX(); } catch (e) { toast('تعذر تحميل مكتبة Excel.'); return; }
    const wb = new window.ExcelJS.Workbook(), ws = wb.addWorksheet('النتائج', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 5, showGridLines: false }] });
    const H = ['الترتيب', 'اسم المتدرب', 'الرقم التدريبي'].concat(c.many ? ['الشعبة'] : [], c.u ? ['أعمال السنة /60', 'الاختبار النهائي /40', 'الإجمالي /100', 'الدرجة الأصلية في تقني /100', 'ملاحظة'] : ['الدرجة', 'الدرجة العظمى', 'النسبة', 'مستوى الأداء', 'ملاحظة']), W = [10, 38, 17].concat(c.many ? [11] : [], c.u ? [15, 18, 15, 20, 44] : [11, 14, 12, 19, 40]), N = H.length, R0 = 6;
    const font = (o) => Object.assign({ name: 'Arial', size: 11 }, o), al = (h) => ({ horizontal: h || 'center', vertical: 'middle', readingOrder: 'rtl', wrapText: true }), fill = (a) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: a } }), ln = { style: 'thin', color: { argb: 'FFE1E5EA' } };
    W.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    [[`${c.u ? UT : 'نتائج المتدربين'}، ${COLLEGE}`, { bold: true, size: 15, color: { argb: 'FF062B4F' } }, 28], [I.head, { size: 11 }, 20], [[`الترتيب: ${I.ord}`, I.filt && `التصفية: ${I.filt}`, I.later].filter(Boolean).join(' | '), { size: 10, color: { argb: 'FF5C6978' } }, 30], [I.lv, { size: 10, color: { argb: 'FF5C6978' } }, 20]].forEach(([t, f, h], i) => { ws.mergeCells(i + 1, 1, i + 1, N); const x = ws.getCell(i + 1, 1); x.value = t; x.font = font(f); x.alignment = al('right'); ws.getRow(i + 1).height = h; });
    H.forEach((t, i) => { const x = ws.getCell(5, i + 1); x.value = t; x.font = font({ bold: true, color: { argb: 'FFFFFFFF' } }); x.fill = fill('FF062B4F'); x.alignment = al(); }); ws.getRow(5).height = 26;
    c.vis.forEach((x, i) => {
      const r = ws.getRow(R0 + i); r.height = 22; const ok = x.k === 'ok', why = x.k === 'part' ? `ينقصه: ${x.miss.join('، ')}` : x.k === 'na' ? x.st : x.k === 'err' ? x.bad : x.tie ? 'مركز مكرر لتساوي الدرجة' : '', sr = c.u && srcOf(x), v = [ok ? x.rank : null, x.name, x.id].concat(c.many ? [x.crn] : [], c.u ? [x.el ? x.y : null, x.el ? x.f : null, ok ? x.v : null, sr ? sr.o : null, ok ? why : x.k === 'part' ? `غير مكتمل، ${why}` : why] : [x.k === 'ok' || x.k === 'part' ? x.v : null, ok ? x.max : x.k === 'part' ? x.got : null, ok ? x.v / x.max : null, ok ? `${LVN[x.l][1]} ${LVN[x.l][0]}` : KS[x.k], why]);
      v.forEach((y, j) => { const q = r.getCell(j + 1); q.value = y; q.font = font(ok ? {} : { color: { argb: 'FF5C6978' } }); q.alignment = al(j === 1 || j === N - 1 ? 'right' : 'center'); q.border = { bottom: ln }; }); r.getCell(3).numFmt = '@';
      const o = c.many ? 5 : 4; if (c.u) { [0, 1, 2, 3].forEach((j) => { r.getCell(o + j).numFmt = '0.##'; }); const t = r.getCell(o + 2); t.font = font({ bold: true, size: 13, color: { argb: ok ? UX[x.t][0] : 'FF5C6978' } }); if (ok) t.fill = fill(UX[x.t][1]); return; } r.getCell(o).font = font({ bold: true, size: 12 }); r.getCell(o).numFmt = '0.##'; r.getCell(o + 2).numFmt = '0.0%'; if (ok) { const l = r.getCell(o + 3); l.font = font({ bold: true, color: { argb: HX[x.l][0] } }); l.fill = fill(HX[x.l][1]); }
    });
    const pcx = String.fromCharCode(64 + (c.many ? 7 : 6)), last = R0 + c.vis.length - 1;
    if (!c.u) ws.addConditionalFormatting({ ref: `${pcx}${R0}:${pcx}${last}`, rules: [{ type: 'dataBar', priority: 1, cfvo: [{ type: 'num', value: 0 }, { type: 'num', value: 1 }], color: { argb: 'FF9CC7EC' }, gradient: false, minLength: 0, maxLength: 100 }] });
    ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: last, column: N } }; ws.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '5:5' };
    const buf = await wb.xlsx.writeBuffer(); await save(fname(c, 'xlsx'), new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  };
  function pdfDoc() {
    const c = cur(), I = info(c), ok = (c.u ? uFilter : filter)(c.m.rows).filter((x) => x.k === 'ok'), vs = ok.map((x) => x.v), f = (n) => (vs.length ? G.fmt(Math.round(n * 100) / 100) : '—');
    const css = `<style>@page{size:A4 portrait;margin:12mm}body{font-family:Cairo,Tahoma,Arial,sans-serif;font-size:12.5px;color:#13202F}table.r{border-collapse:collapse;width:100%}.r th{background:#062B4F;color:#fff;border:0;padding:7px 6px;font-size:12px}.r td{border:0;border-bottom:1px solid #E1E5EA;padding:6px;text-align:center}.r td.nm{text-align:right;font-weight:600}.r tr{break-inside:avoid}.r thead{display:table-header-group}.lv{padding:1px 9px;border-radius:99px;font-weight:700;white-space:nowrap}.bx{display:flex;gap:8px;margin:8px 0 12px}.bx div{flex:1;border:1px solid #E1E5EA;border-radius:8px;padding:6px 10px}.bx b{display:block;font-size:17px}.br{display:inline-block;width:64px;height:6px;border-radius:9px;background:#E1E5EA;overflow:hidden;vertical-align:middle;margin-inline-end:6px}.br i{display:block;height:6px}.i{color:#43505F;margin:3px 0}.r b{font-size:14px}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style>`;
    const MB = ['#2E9E6B', '#1C9AA6', '#E08A2E', '#D0655E'], h = (a) => '#' + a.slice(2);
    const body = `${css}${docHead(`${c.u ? UT : 'نتائج المتدربين'}<br>${ORG} – ${COLLEGE}<br>${esc(I.head)}`)}<p class="i">الترتيب: ${esc(I.ord)}${I.filt ? `. التصفية: ${esc(I.filt)}` : ''}.${I.later ? ' ' + esc(I.later) + '.' : ''}</p><div class="bx"><div>المتدربون<b>${c.vis.length}</b></div><div>أعلى درجة<b>${f(Math.max(...vs))}</b></div><div>أقل درجة<b>${f(Math.min(...vs))}</b></div><div>المتوسط<b>${f(vs.reduce((a, b) => a + b, 0) / (vs.length || 1))}</b></div></div><table class="r"><thead><tr><th>الترتيب</th><th>اسم المتدرب</th><th>الرقم التدريبي</th>${c.many ? '<th>الشعبة</th>' : ''}${c.u ? '<th>أعمال السنة /60</th><th>الاختبار النهائي /40</th><th>الإجمالي /100</th>' : '<th>الدرجة</th><th>العظمى</th><th>النسبة</th><th>مستوى الأداء</th>'}</tr></thead><tbody>${c.vis.map((x) => `<tr><td>${x.k === 'ok' ? x.rank : '—'}</td><td class="nm">${esc(x.name)}</td><td>${esc(x.id)}</td>${c.many ? `<td>${x.crn}</td>` : ''}${c.u ? `<td>${x.el && G.isNum(x.y) ? G.fmt(x.y) : '—'}</td><td>${x.el && G.isNum(x.f) ? G.fmt(x.f) : '—'}</td><td>${x.k === 'ok' ? `<span class="lv" style="font-size:14px;color:${h(UX[x.t][0])};background:${h(UX[x.t][1])}">${G.fmt(x.v)}</span>` : x.k === 'na' ? esc(x.st || KS.na) : 'غير مكتمل'}</td></tr>` : `<td><b>${x.k === 'ok' || x.k === 'part' ? G.fmt(x.v) : '—'}</b></td><td>${x.k === 'ok' ? G.fmt(x.max) : x.k === 'part' ? G.fmt(x.got) : '—'}</td><td style="white-space:nowrap">${x.k === 'ok' ? `<span class="br"><i style="width:${x.p}%;background:${MB[x.l]}"></i></span>${ptx(x.p)}` : '—'}</td><td>${x.k === 'ok' ? `<span class="lv" style="color:${h(HX[x.l][0])};background:${h(HX[x.l][1])}">${LVN[x.l][1]} ${LVN[x.l][0]}</span>` : KS[x.k]}</td></tr>`}`).join('')}</tbody></table><p class="i">${esc(I.lv)}</p>`;
    return { name: fname(c, 'html'), html: printDoc('نتائج المتدربين', body) };
  }
  ACT['gb-pdf'] = () => {
    if (!can('export')) return; const d = pdfDoc();
    if (!window.HAADER_WEB) { save(d.name, d.html.replace('</body>', PRINT_JS + '</body>')); return; }   // نسخة Claude لا تفتح نافذة الطباعة من الصفحة
    const o = document.getElementById('gbPr'); if (o) o.remove(); const f = document.createElement('iframe'); f.id = 'gbPr'; f.title = 'نسخة الطباعة'; f.style.cssText = 'position:fixed;inset-inline-start:-10000px;width:800px;height:600px;border:0'; f.srcdoc = d.html;
    f.onload = () => { try { f.contentDocument.title = d.name.replace(/\.html$/, ''); f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { save(d.name, d.html); } }; document.body.appendChild(f); toast('اختر «حفظ بتنسيق PDF» من نافذة الطباعة.');
  };

  /* ---------- الربط بالقائمة والصفحات ---------- */
  NAV.forEach(([, L]) => { const i = L.findIndex((x) => x[0] === 'gsecs'); if (i >= 0 && !L.some((x) => x[0] === 'gresults')) L.splice(i, 0, ['gresults', 'نتائج المتدربين']); });
  HICON.gresults = IC.rank;
  const cfg0 = VIEWS.gcfg;
  VIEWS.gcfg = () => { const h = cfg0(), s = gLvSet(), own = Object.entries(gSet().lv || {}).filter(([k, v]) => k !== '*' && v).map(([k]) => k); return `${h}<section class="panel"><div class="row between"><h2 style="margin:0">مستويات الأداء</h2>${isAdmin() && !A.readOnly ? '<button class="btn s" data-act="gb-lim">تعديل الحدود</button>' : ''}</div><div class="glv s">${LVN.map((_, i) => `<span>${lvChip(i)}<small>${rng(s, i)}</small></span>`).join('')}</div><div class="sub">${s.set ? 'حددها مسؤول المنصة.' : 'حدود مبدئية لم تُعتمد بعد.'} حد النجاح: ${s.p == null ? 'غير محدد' : s.p + '%'}.${own.length ? ` لمقررات بحدود خاصة: ${esc(own.join('، '))}.` : ''} تغيّر العرض فقط ولا تمس الدرجات.</div></section>`; };
  window.addEventListener('hashchange', () => { GX.ord = null; });
  window.HAADER_GB = { uModel, isUni, U, model, B, scopes, seen, pdfDoc };
})();
