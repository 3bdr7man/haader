/* ====================================================================
   طلبات رفع الحرمان (المرحلة الأولى)
   - المتدرب (بوابة المتدرب): يقدّم الطلب لشعبة له فيها غياب مسجل، ويحدد تواريخ اللقاءات من غياباته
     المسجلة فعلاً، ويرفق الشواهد، ويتابع حالته وإشعاراته، ويستكمل المستندات عند طلبها.
   - مدرب المقرر: يرى طلبات شعبه، مع مقارنة جاهزة بين ما أدخله المتدرب وما في الكشف، وعدّاد مهلة الأيام
     السبعة؛ فيقبل العذر أو يرفضه بسبب أو يطلب استكمالاً، ثم يصدر قرار الإعادة من الحرمان بمرجع نظامي.
   - رئيس القسم والمسؤول والاطلاع: الاطلاع والمتابعة وقائمة المحرومين دون معالجة، دون قرار.
   - كل التحقق والصلاحيات على الخادم (supabase/18_dreq.sql)؛ الواجهة تعرض وتستدعي الدوال فقط.
   - نسخة Claude للاطلاع: تعرض الطلبات وقائمة المحرومين كما في الرابط، والإجراءات من الرابط الرسمي.
   ==================================================================== */
if (document.getElementById('shell')) (() => {
  const W = window.HAADER_WEB || null;
  const SRV = (fn, a) => (W ? W.rpc(fn, a || {}) : Promise.reject(new Error('الإجراءات من الرابط الرسمي للمنصة.')));
  const TG = 'https://t.me/gbgab';
  const DEF = { deadline: 7, unresolvedDays: 14, maxFiles: 5, maxMB: 5, maxCount: 7, other: 'أسباب أخرى',
    reasons: ['مراجعة المستشفى أو المركز الصحي', 'التنويم في المستشفى', 'موعد طبي أو مراجعة صحية', 'ظرف صحي طارئ', 'وفاة أحد الأقارب', 'مرافقة مريض من أفراد الأسرة', 'حادث مروري', 'مراجعة جهة حكومية رسمية', 'ظروف قهرية أو طارئة', 'أسباب أخرى'] };
  const cfg = () => Object.assign({}, DEF, ((A.raw.meta || {}).dreqcfg) || {});
  const ST = { new: ['جديد', 'info'], review: ['قيد المراجعة', 'warn'], docs: ['بانتظار استكمال المستندات', 'warn'], accepted: ['عذر مقبول — ينتظر قرار الإعادة', 'ok'], rejected: ['مرفوض', 'bad'], reinstated: ['أُعيد من الحرمان', 'ok'], cancelled: ['ألغاه المتدرب', ''], closed: ['مغلق', ''] };
  const PENDING = ['new', 'review', 'docs'];
  const NOTICE = 'يرجى إرفاق الشواهد والمستندات الرسمية التي تثبت سبب الغياب، حيث سيخضع الطلب للمراجعة من قبل مدرب المقرر، ولن يتم رفع الحرمان تلقائياً بمجرد تقديم الطلب.';
  const errMsg = (e, d) => (e && e.message && /[؀-ۿ]/.test(e.message) ? e.message : d);
  const fmtAt = (iso) => { if (!iso) return '—'; try { return new Date(iso).toLocaleString('ar-SA-u-nu-latn', { timeZone: 'Asia/Riyadh', dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return iso; } };
  const fmtD = (iso) => { if (!iso) return '—'; try { return new Date(iso).toLocaleDateString('ar-SA-u-nu-latn', { timeZone: 'Asia/Riyadh', dateStyle: 'medium' }); } catch (e) { return iso; } };
  const chip = (s) => { const x = ST[s] || [s, '']; return `<span class="chip ${x[1]}">${esc(x[0])}</span>`; };
  const kb = (n) => (n < 1024 ? `${n} بايت` : n < 1048576 ? `${Math.round(n / 1024)} ك.ب` : `${(n / 1048576).toFixed(1)} م.ب`);
  const ld = (d) => `<span dir="ltr" class="n">${esc(d)}</span>`;
  const dk = (d) => 'd' + String(d).slice(6) + String(d).slice(3, 5) + String(d).slice(0, 2);
  const days = (iso) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 864e5));
  /* لون مرات الإعادة من الحرمان: 1 أخضر، 2 أصفر، 3 فأكثر أحمر */
  const lvOf = (n) => (!n || n <= 0 ? 'none' : n === 1 ? 'green' : n === 2 ? 'yellow' : 'red');
  const LVT = { green: 'أُعيد مرة واحدة', yellow: 'أُعيد مرتين', red: 'أُعيد 3 مرات فأكثر' };
  const lvChip = (n, title) => { const l = lvOf(n); return l === 'none' ? '' : `<span class="chip dq-lv ${l}" title="${esc(title || 'مرات الإعادة من الحرمان في كل المقررات')}">${esc(LVT[l])}${n > 3 ? ` (${n})` : ''}</span>`; };
  const pc = (x) => (x === null || x === undefined ? '—' : `${(x * 100).toFixed(1)}%`);
  /* المهلة: 7 أيام من الإرسال، لا تتوقف أثناء انتظار المستندات */
  function clock(r) {
    if (!PENDING.includes(r.status)) return { open: false, txt: '—', tone: '', rank: 9 };
    const n = cfg().deadline, e = days(r.at), left = n - e;
    if (left <= 0) return { open: true, over: true, e, left, txt: `متأخر ${-left ? -left + ' يوم' : ''}`.trim(), tone: 'bad', rank: 0, note: 'تجاوز مهلة الرد — صُعِّد لرئيس القسم' };
    if (e >= 6) return { open: true, e, left, txt: `يبقى ${left} يوم`, tone: 'bad', rank: 1, note: 'تنبيه عاجل' };
    if (e >= 5) return { open: true, e, left, txt: `يبقى ${left} يوم`, tone: 'warn', rank: 2, note: 'يجب اتخاذ القرار' };
    if (e >= 3) return { open: true, e, left, txt: `يبقى ${left} أيام`, tone: 'warn', rank: 3, note: 'تذكير' };
    return { open: true, e, left, txt: `يبقى ${left} أيام`, tone: 'info', rank: 4 };
  }

  /* ---------- البيانات (المجموعات تُحمَّل كغيرها؛ القراءة محكومة بصلاحيات الخادم) ---------- */
  A.raw.dreq = A.raw.dreq || {}; A.raw.dlist = A.raw.dlist || {};
  try { ['dreq', 'dlist'].forEach((c) => { if (Array.isArray(HCOLS) && !HCOLS.includes(c)) HCOLS.push(c); }); } catch (e) { /* */ }
  { const o = boot; boot = async function () { await o(); if (typeof db !== 'undefined' && db) { try { gWatch('dreq'); gWatch('dlist'); } catch (e) { /* */ } } }; }
  const own = (r) => !!(A.me && !isViewer() && secOwner(r.crn) === A.me.id && (!A.readOnly || W));
  const isHead = () => !!(A.me && A.me.role === 'head');
  const seeAll = () => !!(A.me && (isAdmin() || isHead() || isViewer()));
  function list() {
    const all = Object.values(A.raw.dreq || {}).filter((r) => r && r.id);
    return seeAll() ? all : all.filter((r) => secOwner(r.crn) === (A.me && A.me.id));
  }
  const D = { tab: 'req', f: { crn: '', st: '', rsn: '', q: '' }, sort: 'pri', U: null, uAt: 0, uBusy: false, uErr: '', cnt: {} };

  /* ---------- القائمة والشارة ---------- */
  NAV.forEach(([g, items]) => { if (g === '' && !items.some((x) => x[0] === 'dreq')) { const i = items.findIndex((x) => x[0] === 'alerts'); items.splice(i >= 0 ? i + 1 : items.length, 0, ['dreq', 'طلبات رفع الحرمان']); } });
  NAV_BADGE.dreq = () => {
    const L = list();
    if (isHead() || (isAdmin() && !A.asTrainer)) { if (W) loadF(false); return L.filter((r) => clock(r).over).length + ((D.F && D.F.unseen) || 0); }
    return L.filter((r) => own(r) && (r.status === 'new' || (clock(r).open && clock(r).e >= 3))).length;
  };

  /* ---------- الصفحة ---------- */
  const tile = (v, l, s, k) => `<div class="tile ${k || ''}"><b>${v}</b><span>${l}</span>${s ? `<small>${s}</small>` : ''}</div>`;
  function stats(L) {
    const c = (f) => L.filter(f).length;
    return { all: L.length, nw: c((r) => r.status === 'new'), rv: c((r) => r.status === 'review'), dc: c((r) => r.status === 'docs'), ac: c((r) => r.status === 'accepted'),
      ri: c((r) => r.status === 'reinstated'), rj: c((r) => r.status === 'rejected'), ov: c((r) => clock(r).over), near: c((r) => { const k = clock(r); return k.open && !k.over && k.e >= 5; }) };
  }
  function unresolvedRows() {
    if (W && D.U) return D.U.list || [];
    /* نسخة Claude: آخر حالة سجّلها الرابط في dlist */
    const out = [];
    Object.values(A.raw.dlist || {}).forEach((d) => Object.entries((d && d.e) || {}).forEach(([tid, e]) => {
      if (e && !e.out && (seeAll() || secOwner(d.crn) === (A.me && A.me.id))) { const s = A.raw.sections[d.crn] || {}; out.push({ crn: d.crn, tid, name: e.name, course: s.course || '', depDate: e.depDate, days: null, trainerName: ((A.raw.accounts || {})[s.trainer] || {}).name || '', req: (latest(d.crn, tid) || {}).status || 'none', since: e.in }); }
    }));
    return out;
  }
  function loadU(force) {
    if (!W || D.uBusy || (!force && D.U && Date.now() - D.uAt < 120000)) return;
    D.uBusy = true; D.uErr = '';
    SRV('dreq_unresolved').then((x) => { D.U = x; D.uAt = Date.now(); }).catch((e) => { D.uErr = errMsg(e, 'تعذر تحميل القائمة.'); }).finally(() => { D.uBusy = false; if (A.view === 'dreq') render(); });
  }
  /* إشعارات رئيس القسم والمسؤول: قبول العذر والرفض وقرار الإعادة وإلغاؤه (dreq_feed) */
  const feedOn = () => !!(W && A.me && (isHead() || isAdmin()));
  function loadF(force) {
    if (!feedOn() || D.fBusy || (!force && D.fAt && Date.now() - D.fAt < 120000)) return;
    D.fBusy = true; D.fAt = Date.now();
    SRV('dreq_feed').then((x) => { D.F = x; D.fErr = ''; }).catch((e) => { D.fErr = errMsg(e, 'تعذر تحميل الإشعارات.'); }).finally(() => { D.fBusy = false; try { if (A.view === 'dreq') render(); else if (typeof badges === 'function') badges(); } catch (e) { /* */ } });
  }
  const FT = { 'قبول العذر': 'ok', 'رفض الطلب': 'bad', 'قرار الإعادة من الحرمان': 'ok', 'إلغاء قرار الإعادة': 'warn' };
  function feedHtml() {
    if (!feedOn()) return '';
    loadF(false);
    if (D.fErr && !D.F) return `<div class="gnote warn">${esc(D.fErr)}</div>`;
    const F = D.F; if (!F) return '';
    const L = F.list || [];
    return `<details class="panel dq-feed"${F.unseen ? ' open' : ''}><summary><b>إشعارات قرارات المدربين</b> ${F.unseen ? `<span class="chip info">${F.unseen} جديد</span>` : '<span class="sub">لا جديد</span>'}</summary>
      ${L.length ? `<ul class="dq-flist">${L.slice(0, 30).map((x) => `<li class="${x.new ? 'new' : ''}"><span class="chip ${FT[x.act] || ''}">${esc(x.act)}</span> <b>${esc(x.name)}</b> <small class="n">${esc(x.tid)}</small> — ${esc(x.course)} <small class="n">${esc(x.crn)}</small> — ${esc(x.by || x.trainerName || '')} <small>${fmtAt(x.at)}</small> <button class="linkbtn" data-act="dq-open" data-id="${esc(x.id)}">الطلب</button></li>`).join('')}</ul>` : '<div class="sub">لا قرارات خلال 90 يوماً.</div>'}
      <div class="row">${F.unseen ? '<button class="btn s" data-act="dq-feed-seen">تعليم الكل مقروءاً</button>' : ''}<span class="sub">تصلك هنا قرارات قبول العذر ورفضه وقرارات الإعادة من الحرمان وإلغاؤها في كل الشعب.</span></div></details>`;
  }
  ACT['dq-feed-seen'] = async (e) => { e.disabled = true; try { await SRV('dreq_feed_seen'); D.fAt = 0; loadF(true); } catch (x) { toast(errMsg(x, 'تعذر التعليم.')); e.disabled = false; } };
  const latest = (crn, tid) => list().filter((r) => r.crn === crn && r.tid === tid).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
  const WHERE = { none: ['لم يقدّم طلباً', 'المتدرب'], rejected: ['طلبه مرفوض', 'المتدرب'], docs: ['بانتظار مستنداته', 'المتدرب'], new: ['طلب جديد', 'المدرب'], review: ['قيد المراجعة', 'المدرب'], accepted: ['عذر مقبول ينتظر قرار الإعادة', 'المدرب'], reinstated: ['أُعيد', '—'] };

  /* ---------- لوحة رئيس القسم والتقارير الشهرية (للاطلاع: لا تغيّر أي طلب) ----------
     تُحسب من الطلبات التي يتيحها الخادم لرئيس القسم والمسؤول والاطلاع، وتُصدَّر Excel أو PDF.
     الشهر هجري (أم القرى) حسب تاريخ تقديم الطلب. */
  const HM = (iso) => { try { const p = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { timeZone: 'Asia/Riyadh', year: 'numeric', month: 'numeric' }).formatToParts(new Date(iso)); const g = (t) => +(p.find((x) => x.type === t) || {}).value; return `${g('year')}-${String(g('month')).padStart(2, '0')}`; } catch (e) { return ''; } };
  const HMN = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'];
  const hmLabel = (k) => { if (!k || k === 'all') return 'كل الفترة'; const [y, m] = k.split('-'); return `${HMN[+m - 1] || m} ${y}هـ`; };
  const FIRST_ACT = ['قبول العذر', 'رفض الطلب', 'طلب استكمال مستندات'];
  /* أيام أول رد من مدرب المقرر: من التقديم إلى أول قبول أو رفض أو طلب استكمال */
  function firstReply(r) { const l = (r.log || []).find((x) => Array.isArray(x) && FIRST_ACT.includes(x[1])); return l ? Math.max(0, (Date.parse(l[0]) - Date.parse(r.at)) / 864e5) : null; }
  const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
  const d1 = (x) => (x === null || x === undefined ? '—' : x.toFixed(1));
  const rate = (a, b) => (b ? a / b : null);
  function dashData(month) {
    const ALL = list(), L = ALL.filter((r) => month === 'all' || HM(r.at) === month);
    const grp = (key) => { const o = {}; L.forEach((r) => { const k = key(r); (o[k] = o[k] || []).push(r); }); return o; };
    const sum = (R) => { const c = (f) => R.filter(f).length, dec = c((r) => ['accepted', 'reinstated', 'rejected'].includes(r.status)), ok = c((r) => ['accepted', 'reinstated'].includes(r.status)), fr = R.map(firstReply).filter((x) => x !== null);
      return { n: R.length, pend: c((r) => PENDING.includes(r.status)), docs: c((r) => r.status === 'docs'), ok, rj: c((r) => r.status === 'rejected'), ri: c((r) => r.status === 'reinstated'), wait: c((r) => r.status === 'accepted'), over: c((r) => clock(r).over), dec, okRate: rate(ok, dec), avgReply: avg(fr), late: fr.filter((x) => x > cfg().deadline).length }; };
    const T = sum(L);
    const bySec = Object.entries(grp((r) => r.crn)).map(([crn, R]) => Object.assign({ crn, course: R[0].course || '', trainer: R[0].trainerName || '' }, sum(R))).sort((a, b) => b.n - a.n);
    const byRsn = Object.entries(grp((r) => r.reason || '—')).map(([rsn, R]) => Object.assign({ rsn }, sum(R))).sort((a, b) => b.n - a.n);
    const byTr = Object.entries(grp((r) => r.trainerName || '—')).map(([tr, R]) => Object.assign({ tr }, sum(R))).sort((a, b) => b.n - a.n);
    /* المتكررون: مرات الإعادة القائمة في كل المقررات (الملغى لا يُحتسب)، وعدد طلباتهم */
    const per = {}; ALL.forEach((r) => { const p = per[r.tid] || (per[r.tid] = { tid: r.tid, name: r.name, reqs: 0, ri: 0, rj: 0, c: new Set() }); p.reqs++; if (r.status === 'reinstated') { p.ri++; p.c.add(r.course); } if (r.status === 'rejected') p.rj++; });
    const rep = Object.values(per).filter((p) => p.ri >= 1 || p.reqs >= 2).sort((a, b) => b.ri - a.ri || b.reqs - a.reqs);
    const months = [...new Set(ALL.map((r) => HM(r.at)).filter(Boolean))].sort().reverse();
    return { L, T, bySec, byRsn, byTr, rep, months, U: unresolvedRows() };
  }
  if (!D.month) D.month = HM(new Date().toISOString()) || 'all';
  function dashHtml() {
    const X = dashData(D.month), T = X.T, C = cfg();
    const opts = [...new Set([D.month, HM(new Date().toISOString()), ...X.months])].filter((k) => k && k !== 'all');
    const pick = `<select data-change="dq-month" aria-label="الشهر">${opts.map((k) => `<option value="${esc(k)}"${k === D.month ? ' selected' : ''}>${esc(hmLabel(k))}</option>`).join('')}<option value="all"${D.month === 'all' ? ' selected' : ''}>كل الفترة</option></select>`;
    const bar = `<div class="row dq-dbar"><label>الشهر ${pick}</label><button class="btn s" data-act="dq-xl">تصدير Excel</button><button class="btn s" data-act="dq-pdf">تقرير PDF</button><span class="sub">الشهر حسب تاريخ تقديم الطلب. اللوحة للمتابعة فقط، والقرار لمدرب المقرر.</span></div>`;
    const tiles = `<div class="tiles">${tile(T.n, 'طلبات الشهر')}${tile(T.pend, 'معلقة دون قرار', T.docs ? `منها ${T.docs} بانتظار مستندات` : '', T.pend ? 'warn' : '')}${tile(T.over, 'تجاوزت المهلة', `${C.deadline} أيام`, T.over ? 'bad' : '')}${tile(pc(T.okRate), 'نسبة قبول العذر', `${T.ok} من ${T.dec} قرار`)}${tile(T.rj, 'مرفوضة')}${tile(T.ri, 'أُعيدوا من الحرمان', T.wait ? `${T.wait} ينتظرون قرار الإعادة` : '', T.wait ? 'warn' : '')}${tile(d1(T.avgReply), 'متوسط أيام أول رد', T.late ? `${T.late} تجاوزت المهلة` : '', T.late ? 'warn' : '')}${tile(X.U.length, 'محرومون دون معالجة', 'الآن', X.U.length ? 'warn' : '')}</div>`;
    const tb = (head, rows) => (rows.length ? `<div class="tw"><table class="dq-t"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>` : '<div class="sub">لا طلبات في هذا الشهر.</div>');
    const n = (v, k) => `<td class="n${k ? ' ' + k : ''}">${v}</td>`;
    const sec = tb(['الشعبة والمقرر', 'المدرب', 'الطلبات', 'معلقة', 'متأخرة', 'مقبولة', 'مرفوضة', 'أُعيدوا', 'متوسط أول رد'], X.bySec.map((s) => `<tr><td>${esc(s.course)} <small class="n">${esc(s.crn)}</small></td><td>${esc(s.trainer)}</td>${n(s.n)}${n(s.pend, s.pend ? 'warn' : '')}${n(s.over, s.over ? 'bad' : '')}${n(s.ok)}${n(s.rj)}${n(s.ri)}${n(d1(s.avgReply))}</tr>`));
    const tr = tb(['المدرب', 'الطلبات', 'قرارات', 'معلقة', 'متأخرة', 'متوسط أول رد (يوم)', 'ردود بعد المهلة'], X.byTr.map((s) => `<tr><td>${esc(s.tr)}</td>${n(s.n)}${n(s.dec)}${n(s.pend)}${n(s.over, s.over ? 'bad' : '')}${n(d1(s.avgReply))}${n(s.late, s.late ? 'warn' : '')}</tr>`));
    const rs = tb(['السبب', 'الطلبات', 'مقبولة', 'مرفوضة', 'نسبة القبول'], X.byRsn.map((s) => `<tr><td>${esc(s.rsn)}</td>${n(s.n)}${n(s.ok)}${n(s.rj)}${n(pc(s.okRate))}</tr>`));
    const rp = X.rep.length ? `<div class="tw"><table class="dq-t"><thead><tr><th>المتدرب</th><th>مرات الإعادة</th><th>الطلبات</th><th>المرفوضة</th><th>المقررات</th><th></th></tr></thead><tbody>${X.rep.slice(0, 50).map((p) => `<tr><td><b>${esc(p.name)}</b> ${lvChip(p.ri)}<br><small class="n">${esc(p.tid)}</small></td>${n(p.ri)}${n(p.reqs)}${n(p.rj)}${n(p.c.size)}<td><button class="btn s" data-act="dq-cnt" data-id="${esc(p.tid)}">التفاصيل</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="sub">لا متكررين: لم يُعَد أي متدرب، ولم يقدّم أحد أكثر من طلب.</div>';
    return `${bar}${tiles}<h3>حسب الشعبة</h3>${sec}<h3>حسب المدرب</h3>${tr}<h3>حسب سبب الغياب</h3>${rs}<h3>المتكررون <small class="sub">كل الفترة، في كل المقررات</small></h3>${rp}`;
  }
  CHG['dq-month'] = (e) => { D.month = e.value; render(true); };
  VIEW_CHG.add('dq-month');
  ['dq-xl', 'dq-pdf'].forEach((a) => VIEW_ACTS.add(a));
  const repName = () => `تقرير طلبات رفع الحرمان - ${hmLabel(D.month)}`;
  ACT['dq-xl'] = async () => {
    toast('جارٍ تجهيز الملف…');
    let XL; try { XL = await loadXLSX(); } catch (e) { toast('تعذر تحميل مكتبة Excel.'); return; }
    const X = dashData(D.month), T = X.T, wb = XL.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
    const add = (rows, name) => { const ws = XL.utils.aoa_to_sheet(rows); ws['!views'] = [{ RTL: true }]; XL.utils.book_append_sheet(wb, ws, name.slice(0, 31)); };
    const num = (x) => (x === null || x === undefined ? '' : +x.toFixed(4));
    add([[`${COLLEGE} — ${repName()}`], [`أُعدّ في ${fmtAt(new Date().toISOString())}`], [], ['البند', 'القيمة'], ['طلبات الشهر', T.n], ['معلقة دون قرار', T.pend], ['منها بانتظار مستندات', T.docs], ['تجاوزت المهلة', T.over], ['قرارات العذر', T.dec], ['مقبولة', T.ok], ['مرفوضة', T.rj], ['نسبة قبول العذر', num(T.okRate)], ['أُعيدوا من الحرمان', T.ri], ['ينتظرون قرار الإعادة', T.wait], ['متوسط أيام أول رد', num(T.avgReply)], ['ردود بعد المهلة', T.late], ['محرومون دون معالجة (الآن)', X.U.length], [], ['اللوحة للمتابعة فقط، والقرار لمدرب المقرر وفق الصلاحيات واللوائح.']], 'الملخص');
    add([['رقم الشعبة', 'المقرر', 'المدرب', 'الطلبات', 'معلقة', 'متأخرة', 'مقبولة', 'مرفوضة', 'أُعيدوا', 'متوسط أول رد (يوم)'], ...X.bySec.map((s) => [s.crn, s.course, s.trainer, s.n, s.pend, s.over, s.ok, s.rj, s.ri, num(s.avgReply)])], 'حسب الشعبة');
    add([['المدرب', 'الطلبات', 'قرارات', 'معلقة', 'متأخرة', 'متوسط أول رد (يوم)', 'ردود بعد المهلة'], ...X.byTr.map((s) => [s.tr, s.n, s.dec, s.pend, s.over, num(s.avgReply), s.late])], 'حسب المدرب');
    add([['السبب', 'الطلبات', 'مقبولة', 'مرفوضة', 'نسبة القبول'], ...X.byRsn.map((s) => [s.rsn, s.n, s.ok, s.rj, num(s.okRate)])], 'حسب السبب');
    add([['الرقم التدريبي', 'الاسم', 'مرات الإعادة', 'المستوى', 'الطلبات', 'المرفوضة', 'المقررات'], ...X.rep.map((p) => [p.tid, p.name, p.ri, LVT[lvOf(p.ri)] || '', p.reqs, p.rj, p.c.size])], 'المتكررون');
    add([['رقم الطلب', 'تاريخ التقديم', 'الرقم التدريبي', 'الاسم', 'الشعبة', 'المقرر', 'المدرب', 'السبب', 'عدد اللقاءات', 'الحالة', 'أيام أول رد', 'مرجع الإعادة'], ...X.L.map((r) => [r.id, fmtAt(r.at), r.tid, r.name, r.crn, r.course, r.trainerName || '', r.reason || '', (r.dates || []).length || r.count || '', (ST[r.status] || [r.status])[0], num(firstReply(r)), (r.reinst && r.reinst.ref) || ''])], 'الطلبات');
    await save(`${repName()}.xlsx`, new Blob([XL.write(wb, { type: 'array', bookType: 'xlsx' })]));
  };
  ACT['dq-pdf'] = () => {
    const X = dashData(D.month), T = X.T;
    const t = (head, rows) => (rows.length ? `<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p>لا طلبات في هذه الفترة.</p>');
    const body = `${docHead(`${esc(repName())}<br>${ORG} – ${COLLEGE}`)}
      <h3>الملخص</h3>${t(['طلبات الشهر', 'معلقة', 'تجاوزت المهلة', 'مقبولة', 'مرفوضة', 'نسبة القبول', 'أُعيدوا', 'متوسط أول رد (يوم)', 'محرومون دون معالجة'], [[T.n, T.pend, T.over, T.ok, T.rj, pc(T.okRate), T.ri, d1(T.avgReply), X.U.length]])}
      <h3>حسب الشعبة</h3>${t(['الشعبة', 'المقرر', 'المدرب', 'الطلبات', 'معلقة', 'متأخرة', 'مقبولة', 'مرفوضة', 'أُعيدوا', 'متوسط أول رد'], X.bySec.map((s) => [s.crn, s.course, s.trainer, s.n, s.pend, s.over, s.ok, s.rj, s.ri, d1(s.avgReply)]))}
      <h3>حسب المدرب</h3>${t(['المدرب', 'الطلبات', 'قرارات', 'معلقة', 'متأخرة', 'متوسط أول رد', 'ردود بعد المهلة'], X.byTr.map((s) => [s.tr, s.n, s.dec, s.pend, s.over, d1(s.avgReply), s.late]))}
      <h3>حسب سبب الغياب</h3>${t(['السبب', 'الطلبات', 'مقبولة', 'مرفوضة', 'نسبة القبول'], X.byRsn.map((s) => [s.rsn, s.n, s.ok, s.rj, pc(s.okRate)]))}
      <h3>المتكررون (كل الفترة)</h3>${t(['الرقم التدريبي', 'الاسم', 'مرات الإعادة', 'المستوى', 'الطلبات', 'المرفوضة'], X.rep.slice(0, 40).map((p) => [p.tid, p.name, p.ri, LVT[lvOf(p.ri)] || '—', p.reqs, p.rj]))}
      <p style="font-size:12px;color:#555">أُعدّ في ${esc(fmtAt(new Date().toISOString()))}. التقرير للمتابعة فقط، والقرار لمدرب المقرر وفق الصلاحيات واللوائح.</p>
      <div class="sign"><div>رئيس القسم: ....................</div><div>التوقيع: ....................</div></div>${PRINT_JS}`;
    save(`${repName()}.html`, printDoc(repName(), body));
  };

  /* ---------- الإنذار المبكر: متابعة المعادين من الحرمان (تُضاف إلى صفحة «الإنذار المبكر» القائمة) ----------
     لكل متدرب صدر له قرار إعادة في شعبة: الغياب بعد تاريخ آخر قرار، والغياب الآن، وما يبقى قبل الحرمان.
     للتنبيه فقط؛ لا تغيّر الكشف ولا الطلبات. المدرب يرى شعبه، ورئيس القسم والمسؤول والاطلاع يرون الكل. */
  const EWL = [['bad', 'بلغ حد الحرمان مجدداً'], ['bad', 'بقي يوم واحد قبل الحرمان'], ['warn', 'غاب بعد قرار الإعادة'], ['ok', 'منتظم بعد الإعادة']];
  function ewRows() {
    const m = A.m; if (!m || !m.sections) return [];
    const R = m.reinstated || [], cnt = {};
    R.forEach((x) => { cnt[x.id] = (cnt[x.id] || 0) + 1; });
    const out = [];
    m.sections.forEach((sec) => {
      if (!(seeAll() || secOwner(sec.crn) === (A.me && A.me.id))) return;
      (sec.rows || []).forEach((row) => {
        const mine = R.filter((x) => x.crn === sec.crn && x.id === row.id);
        if (!mine.length || (row.name || '').includes('تم سحبه')) return;
        const st = H.stat(m, sec, row); if (st.withdrawn) return;
        const [, dep] = H.limits(m, sec);
        const last = mine.map((x) => x.date || '').filter(Boolean).sort((a, b) => dk(a).localeCompare(dk(b))).pop() || '';
        const absAt = (i) => { const c = st.codes[i]; return c === 'غ' || (H.isLate(c) && H.lateMin(c) > m.s.lateLimit); };
        const after = last ? sec.dates.filter((d, i) => dk(d) > dk(last) && absAt(i)).length : 0;
        const left = typeof st.leftDep === 'number' ? st.leftDep : 0;
        const lvl = st.cat === 2 ? 0 : left <= 1 ? 1 : after ? 2 : 3;
        out.push({ id: row.id, name: row.name, crn: sec.crn, course: sec.course, absent: st.absent, dep, left, after, last, n: cnt[row.id] || mine.length, lvl, req: (mine[mine.length - 1] || {}).req || '' });
      });
    });
    return out.sort((a, b) => a.lvl - b.lvl || a.left - b.left || b.after - a.after);
  }
  function ewHtml() {
    const R = ewRows(); if (!R.length) return '';
    const risk = R.filter((x) => x.lvl < 3).length;
    return `<section class="panel dq-ew"><h2>متابعة المعادين من الحرمان${seeAll() ? '' : ' في شعبك'}</h2><div class="sub">متدربون صدر لهم قرار إعادة في الشعبة: ${risk ? `${risk} منهم ${risk === 1 ? 'يحتاج' : 'يحتاجون'} متابعة.` : 'كلهم منتظمون بعد الإعادة.'} القائمة للتنبيه فقط، ولا تغيّر شيئاً في الكشف أو الطلبات.</div>
    <div class="tw"><table class="dq-t"><thead><tr><th>المتدرب</th><th>المقرر والشعبة</th><th class="n">آخر قرار إعادة</th><th class="n">غياب بعد القرار</th><th class="n">الغياب الآن</th><th class="n">يبقى قبل الحرمان</th><th>الحالة</th><th></th></tr></thead><tbody>${R.map((x) => `<tr data-ew="${esc(x.crn + '_' + x.id)}"><td><b>${esc(x.name)}</b> ${lvChip(x.n)}<br><small class="n">${esc(x.id)}</small></td><td>${esc(x.course)}<br><small class="n">${esc(x.crn)}</small></td><td class="n">${x.last ? ld(x.last) : '—'}</td><td class="n">${x.after}</td><td class="n">${x.absent} من ${x.dep}</td><td class="n">${x.lvl === 0 ? 'بلغ الحد' : x.left}</td><td><span class="chip ${EWL[x.lvl][0]}">${EWL[x.lvl][1]}</span></td><td>${x.req && (A.raw.dreq || {})[x.req] ? `<button class="btn s" data-act="dq-open" data-id="${esc(x.req)}">الطلب</button>` : ''}</td></tr>`).join('')}</tbody></table></div></section>`;
  }
  { const oAl = VIEWS.alerts; if (oAl) VIEWS.alerts = () => { const h = oAl(), p = ewHtml(), k = '<section class="panel"><h2>قائمة اليوم'; return !p ? h : h.includes(k) ? h.replace(k, () => p + k) : h + p; }; }

  /* ---------- قرارات الإعادة لإدخالها في رايات (دون اتصال برايات) ----------
     لا يوجد تكامل رسمي مع رايات أو تقني؛ فالمنصة لا ترسل إليهما شيئاً. الملف يجمع ما يحتاجه صاحب الصلاحية
     لإدخال كل قرار يدوياً في رايات، ويبيّن القرارات التي لم يُسجَّل لها «مرجع التنفيذ في رايات». */
  const rayEv = () => list().filter((r) => r.status === 'reinstated' && r.reinst).sort((a, b) => String(b.reinst.at).localeCompare(String(a.reinst.at)));
  const rayBar = () => {
    const ev = rayEv(), no = ev.filter((r) => !String(r.reinst.rayat || '').trim()).length;
    return `<div class="row dq-dbar"><div class="sub" style="flex:1">${ev.length ? `${ev.length} ${ev.length === 1 ? 'قرار قائم' : 'قرارات قائمة'}، ${no ? `${no} منها دون مرجع تنفيذ في رايات` : 'ولكلها مرجع تنفيذ في رايات'}.` : 'لا قرارات إعادة قائمة.'} المنصة لا تتصل برايات ولا تغيّر فيه شيئاً؛ يُدخَل القرار في رايات يدوياً من صاحب الصلاحية.</div>${ev.length ? '<button class="btn" data-act="dq-rayat">تصدير القرارات لإدخالها في رايات</button>' : ''}</div>`;
  };
  ACT['dq-rayat'] = async () => {
    const ev = rayEv(); if (!ev.length) { toast('لا قرارات إعادة قائمة.'); return; }
    toast('جارٍ تجهيز الملف…');
    let XL; try { XL = await loadXLSX(); } catch (e) { toast('تعذر تحميل مكتبة Excel.'); return; }
    const wb = XL.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
    const head = ['رقم الطلب', 'الرقم التدريبي', 'اسم المتدرب', 'الشعبة', 'المقرر', 'تاريخ القرار', 'المرجع النظامي', 'تاريخ المرجع', 'التواريخ التي أصبحت «ح»', 'عدد التواريخ', 'خانات «سحب» المعدّلة', 'مدرب المقرر', 'مرجع التنفيذ في رايات', 'الحالة'];
    const rows = ev.map((r) => { const x = r.reinst, ds = x.dates || []; return [r.id, r.tid, r.name, r.crn, r.course, x.hijri ? `${x.hijri}هـ` : fmtD(x.at), x.ref || '', x.refDate || '', ds.join('، '), ds.length, (x.changes || []).filter((c) => c.code === 'أعيد من الحرمان').length, x.byName || '', x.rayat || '', String(x.rayat || '').trim() ? 'سُجّل مرجع التنفيذ' : 'لم يُسجَّل مرجع التنفيذ']; });
    const ws = XL.utils.aoa_to_sheet([[`${COLLEGE} — قرارات الإعادة من الحرمان لإدخالها في رايات`], [`أُعدّ في ${fmtAt(new Date().toISOString())}. المنصة لا تتصل برايات ولا تغيّر فيه شيئاً؛ يُدخَل كل قرار يدوياً من صاحب الصلاحية.`], [], head, ...rows]);
    ws['!views'] = [{ RTL: true }]; ws['!cols'] = [18, 13, 26, 9, 24, 13, 22, 13, 40, 9, 11, 20, 20, 20].map((w) => ({ wch: w }));
    XL.utils.book_append_sheet(wb, ws, 'قرارات الإعادة');
    await save(`قرارات الإعادة لإدخالها في رايات - ${new Date().toISOString().slice(0, 10)}.xlsx`, new Blob([XL.write(wb, { type: 'array', bookType: 'xlsx' })]));
  };
  VIEW_ACTS.add('dq-rayat');

  VIEWS.dreq = () => {
    const L = list(), s = stats(L), C = cfg(), U = unresolvedRows();
    if (W) loadU(false);
    const head = gHead('طلبات رفع الحرمان', isHead() ? 'متابعة طلبات الأقسام وقرارات المدربين، والتصعيد عند تجاوز المهلة.' : seeAll() ? 'كل طلبات رفع الحرمان وقراراتها.' : 'طلبات متدربي شعبك: قبول العذر أو رفضه أو طلب استكماله، ثم قرار الإعادة من الحرمان.', `${W ? '<button class="btn s" data-act="dq-refresh">تحديث</button>' : ''}`);
    const ro = !W ? '<div class="gnote info">نسخة للاطلاع: الطلبات والقرارات كما في الرابط الرسمي للمنصة، والإجراءات تُتخذ منه.</div>' : '';
    const esc8 = s.ov && (isHead() || seeAll()) ? `<div class="gnote bad"><b>تصعيد:</b> ${s.ov} ${s.ov === 1 ? 'طلب تجاوز' : 'طلبات تجاوزت'} مهلة الأيام ${C.deadline} دون قرار. التأخر لا يعني القبول؛ الطلب يبقى معلقاً حتى يقرر مدرب المقرر.<ul>${L.filter((r) => clock(r).over).map((r) => `<li>${esc(r.id)} — ${esc(r.name)} — ${esc(r.course)} (${esc(r.crn)}) — المدرب: ${esc(r.trainerName || '')} — مضى ${clock(r).e} يوم</li>`).join('')}</ul></div>` : '';
    const tabs = `<div class="tabs dq-tabs">${[...(seeAll() ? [['dash', 'لوحة المتابعة والتقارير']] : []), ['req', `الطلبات (${s.all})`], ['unres', `المحرومون دون معالجة (${U.length})`], ['reinst', 'سجل الإعادة من الحرمان']].map(([k, t]) => `<button class="tab${D.tab === k ? ' on' : ''}" data-act="dq-tab" data-k="${k}">${t}</button>`).join('')}</div>`;
    const tiles = `<div class="tiles">${tile(s.all, 'إجمالي الطلبات')}${tile(s.nw, 'الجديدة', '', s.nw ? 'info' : '')}${tile(s.rv, 'قيد المراجعة')}${tile(s.dc, 'بانتظار المستندات', '', s.dc ? 'warn' : '')}${tile(s.near, 'تقترب من المهلة', 'اليوم 5 و6', s.near ? 'warn' : '')}${tile(s.ov, 'المتأخرة', `تجاوزت ${C.deadline} أيام`, s.ov ? 'bad' : '')}${tile(s.ac, 'عذر مقبول', 'ينتظر قرار الإعادة', s.ac ? 'ok' : '')}${tile(s.ri, 'أُعيد من الحرمان', '', 'ok')}${tile(s.rj, 'المرفوضة', '', s.rj ? 'bad' : '')}${tile(U.length, 'محرومون دون معالجة', `${C.unresolvedDays} يوم تدريب فأكثر`, U.length ? 'bad' : '')}</div>`;
    return `${head}${ro}${esc8}${feedHtml()}${tiles}${tabs}${D.tab === 'dash' && seeAll() ? dashHtml() : D.tab === 'unres' ? unresHtml(U) : D.tab === 'reinst' ? reinstHtml(L) : reqHtml(L)}`;
  };
  ['dq-tab', 'dq-open', 'dq-file', 'dq-refresh', 'dq-clear', 'dq-cnt', 'dq-feed-seen', 'modal-close'].forEach((a) => VIEW_ACTS.add(a));
  VIEW_CHG.add('dq-f');
  ACT['dq-tab'] = (e) => { D.tab = e.dataset.k; render(true); };
  ACT['dq-refresh'] = () => { D.U = null; loadU(true); loadF(true); render(true); };
  ACT['dq-clear'] = () => { D.f = { crn: '', st: '', rsn: '', q: '' }; render(true); };
  CHG['dq-f'] = (e) => { const k = e.dataset.k; if (k === 'sort') D.sort = e.value; else D.f[k] = e.value; render(true); };
  document.addEventListener('input', (ev) => { if (ev.target && ev.target.id === 'dqQ') { D.f.q = ev.target.value; clearTimeout(D.qt); D.qt = setTimeout(() => { render(true); const i = $('#dqQ'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 300); } });

  function reqHtml(L) {
    const C = cfg(), F = D.f, q = F.q.trim();
    let R = L.filter((r) => (!F.crn || r.crn === F.crn) && (!F.rsn || r.reason === F.rsn) && (!q || String(r.name).includes(q) || String(r.tid).includes(q) || String(r.id).includes(q))
      && (!F.st || (F.st === 'over' ? clock(r).over : r.status === F.st)));
    const by = { pri: (a, b) => clock(a).rank - clock(b).rank || String(a.at).localeCompare(String(b.at)), at: (a, b) => String(b.at).localeCompare(String(a.at)), crs: (a, b) => String(a.course).localeCompare(String(b.course), 'ar') || String(a.crn).localeCompare(String(b.crn)), rsn: (a, b) => String(a.reason).localeCompare(String(b.reason), 'ar') };
    R = R.sort(by[D.sort] || by.pri);
    const crns = [...new Set(L.map((r) => r.crn))].sort();
    const LB = { crn: 'تصفية حسب الشعبة', st: 'تصفية حسب الحالة', rsn: 'تصفية حسب السبب', sort: 'ترتيب الطلبات' };
    const sel = (k, opts, v) => `<select data-change="dq-f" data-k="${k}" aria-label="${LB[k] || ''}">${opts.map(([x, t]) => `<option value="${esc(x)}"${x === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
    const bar = `<div class="row dq-bar">${sel('crn', [['', 'كل الشعب']].concat(crns.map((c) => [c, `${c} — ${(A.raw.sections[c] || {}).course || (L.find((r) => r.crn === c) || {}).course || ''}`])), F.crn)}
      ${sel('st', [['', 'كل الحالات']].concat(Object.entries(ST).map(([k, v]) => [k, v[0]])).concat([['over', 'المتأخرة']]), F.st)}
      ${sel('rsn', [['', 'كل الأسباب']].concat(C.reasons.map((x) => [x, x])), F.rsn)}
      ${sel('sort', [['pri', 'الترتيب: الأولوية الزمنية'], ['at', 'الترتيب: تاريخ التقديم'], ['crs', 'الترتيب: المقرر والشعبة'], ['rsn', 'الترتيب: سبب الغياب']], D.sort)}
      <input type="search" id="dqQ" aria-label="بحث في الطلبات" placeholder="بحث بالاسم أو الرقم التدريبي أو رقم الطلب" value="${esc(F.q)}">${F.crn || F.st || F.rsn || q ? '<button class="btn s" data-act="dq-clear">مسح التصفية</button>' : ''}</div>`;
    if (!L.length) return `${bar}<div class="panel empty"><h2>لا طلبات بعد</h2><div class="sub">${seeAll() ? 'لم يقدّم أي متدرب طلب رفع حرمان.' : 'لم يقدّم متدربو شعبك طلبات رفع حرمان.'}</div></div>`;
    return `${bar}<div class="sub">كل طلب يُفتح ويُقرَّر وحده؛ لا اعتماد جماعي. المهلة ${C.deadline} أيام من تاريخ التقديم، ولا تتوقف أثناء انتظار المستندات.</div>
    <div class="tw"><table class="dq-t"><thead><tr><th>رقم الطلب</th><th>المتدرب</th><th>المقرر والشعبة</th><th>سبب الغياب</th><th class="n">اللقاءات</th><th>التقديم</th><th>المهلة</th><th>الحالة</th><th></th></tr></thead><tbody>${R.map((r) => { const k = clock(r); return `<tr class="${k.over ? 'dq-over' : ''}">
      <td class="n" dir="ltr">${esc(r.id)}</td><td><b>${esc(r.name)}</b> ${lvChip(localCounts(r.tid).total, 'مرات الإعادة من الطلبات الظاهرة لك؛ العدد في كل المقررات يظهر عند فتح الطلب')}<br><small class="n">${esc(r.tid)}</small></td><td>${esc(r.course)}<br><small class="n">${esc(r.crn)}</small></td><td>${esc(r.reason)}</td>
      <td class="n">${r.count} من ${(r.snap || {}).absent ?? '—'} <span class="chip ${r.match === 'ok' ? 'ok' : 'info'}">${r.match === 'ok' ? 'مطابق' : 'جزئي'}</span></td>
      <td>${fmtD(r.at)}</td><td>${k.open ? `<span class="chip ${k.tone}" title="${esc(k.note || '')}">${esc(k.txt)}</span>` : '—'}</td><td>${chip(r.status)}</td>
      <td><button class="btn s${own(r) && PENDING.includes(r.status) ? ' p' : ''}" data-act="dq-open" data-id="${esc(r.id)}">${own(r) && (PENDING.includes(r.status) || r.status === 'accepted') ? 'مراجعة' : 'عرض'}</button></td></tr>`; }).join('') || '<tr><td colspan="9" class="sub">لا نتائج لهذه التصفية.</td></tr>'}</tbody></table></div>`;
  }

  function unresHtml(U) {
    const C = cfg();
    const top = `<div class="sub">كل متدرب بلغ الحرمان في مقرر ومضى ${C.unresolvedDays} يوم تدريب دون أن يُعاد منه. لا تُحسب الإجازات والأيام غير التدريبية في التقويم، ويخرج من القائمة تلقائياً عند صدور قرار إعادته أو انسحابه من الشعبة.${D.U && D.U.at ? ` آخر تحديث: ${fmtAt(D.U.at)}.` : ''}</div>`;
    if (W && D.uBusy && !D.U) return top + '<div class="panel"><div class="gspin"></div></div>';
    if (D.uErr) return top + `<div class="gnote bad">${esc(D.uErr)}</div>`;
    if (!U.length) return top + '<div class="panel empty"><h2>لا أحد في القائمة</h2><div class="sub">لا يوجد متدرب محروم مضت عليه المدة دون معالجة.</div></div>';
    const R = U.slice().sort((a, b) => (b.days || 0) - (a.days || 0) || String(a.name).localeCompare(String(b.name), 'ar'));
    return `${top}<div class="tw"><table class="dq-t"><thead><tr><th>المتدرب</th><th>المقرر والشعبة</th><th>المدرب</th><th>تاريخ بلوغ الحرمان</th><th class="n">أيام التدريب المنقضية</th><th>حالة المعالجة</th><th>تتوقف عند</th><th></th></tr></thead><tbody>${R.map((x) => { const w = WHERE[x.req] || [x.req, '']; const r = latest(x.crn, x.tid); return `<tr>
      <td><b>${esc(x.name)}</b><br><small class="n">${esc(x.tid)}</small></td><td>${esc(x.course)}<br><small class="n">${esc(x.crn)}</small></td><td>${esc(x.trainerName || '')}</td><td class="n">${esc(x.depDate || '')}</td>
      <td class="n">${x.days === null || x.days === undefined ? '—' : x.days}</td><td>${esc(w[0])}</td><td><span class="chip ${w[1] === 'المدرب' ? 'warn' : 'bad'}">${esc(w[1])}</span></td>
      <td>${r ? `<button class="btn s" data-act="dq-open" data-id="${esc(r.id)}">الطلب</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>`;
  }

  function reinstHtml(L) {
    const ev = [];
    L.forEach((r) => {
      if (r.reinst) ev.push({ r, x: r.reinst, on: true });
      (r.reinstHist || []).forEach((x) => ev.push({ r, x, on: false }));
    });
    ev.sort((a, b) => String(b.x.at).localeCompare(String(a.x.at)));
    const per = {}; ev.filter((e) => e.on).forEach((e) => { const p = per[e.r.tid] || (per[e.r.tid] = { name: e.r.name, n: 0, c: new Set() }); p.n++; p.c.add(e.r.course); });
    const top = Object.entries(per).sort((a, b) => b[1].n - a[1].n);
    return `${rayBar()}<div class="sub">كل قرار إعادة سجلٌ مستقل لا يُحذف. القرار الملغى يبقى ظاهراً ولا يُحتسب في العداد. العدد الإجمالي لمتدرب في كل المقررات يظهر عند فتح طلبه وفي ملفه الشامل.</div>
    ${top.length ? `<h3>المعادون من الحرمان${seeAll() ? '' : ' في شعبك'}</h3><div class="tw"><table class="dq-t"><thead><tr><th>المتدرب</th><th class="n">مرات الإعادة</th><th class="n">المقررات</th><th></th></tr></thead><tbody>${top.map(([tid, p]) => `<tr><td><b>${esc(p.name)}</b> ${lvChip(p.n)}<br><small class="n">${esc(tid)}</small></td><td class="n">${p.n}</td><td class="n">${p.c.size}</td><td><button class="btn s" data-act="dq-cnt" data-id="${esc(tid)}">في كل المقررات</button></td></tr>`).join('')}</tbody></table></div>` : ''}
    <h3>القرارات</h3>${ev.length ? `<div class="tw"><table class="dq-t"><thead><tr><th>التاريخ</th><th>المتدرب</th><th>المقرر والشعبة</th><th>المرجع النظامي</th><th>المدرب</th><th>رايات</th><th>الحالة</th><th></th></tr></thead><tbody>${ev.map(({ r, x, on }) => `<tr><td>${fmtD(x.at)}${x.hijri ? `<br><small class="n">${esc(x.hijri)}هـ</small>` : ''}</td><td><b>${esc(r.name)}</b><br><small class="n">${esc(r.tid)}</small></td><td>${esc(r.course)}<br><small class="n">${esc(r.crn)}</small></td><td>${esc(x.ref || '')}</td><td>${esc(x.byName || '')}</td><td>${!on ? '—' : String(x.rayat || '').trim() ? esc(x.rayat) : '<span class="chip warn">لم يُسجَّل</span>'}</td><td>${on ? '<span class="chip ok">قائم</span>' : `<span class="chip" title="${esc((x.cancelled || {}).why || '')}">ملغى</span>`}</td><td><button class="btn s" data-act="dq-open" data-id="${esc(r.id)}">الطلب</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="panel empty"><div class="sub">لم يصدر قرار إعادة بعد.</div></div>'}`;
  }
  ACT['dq-cnt'] = (e) => { const tid = e.dataset.id; modal(`<h2>مرات الإعادة من الحرمان</h2><div id="dqCnt">${countsHtml(tid)}</div><div class="row"><button class="btn" data-act="modal-close">إغلاق</button></div>`); fetchCounts(tid); };

  /* ---------- مرات الإعادة لمتدرب (من الخادم: كل المقررات) ---------- */
  function localCounts(tid) {
    const lst = Object.values(A.raw.dreq || {}).filter((r) => r && r.tid === tid && r.status === 'reinstated').map((r) => ({ id: r.id, crn: r.crn, course: r.course, at: r.reinst.at, hijri: r.reinst.hijri, byName: r.reinst.byName, ref: r.reinst.ref }));
    const byCourse = {}; lst.forEach((x) => { byCourse[x.course] = (byCourse[x.course] || 0) + 1; });
    return { tid, list: lst, total: lst.length, courses: Object.keys(byCourse).length, byCourse, local: true };
  }
  function countsHtml(tid, crs) {
    const c = D.cnt[tid];
    if (!c) return '<div class="sub">جارٍ التحميل…</div>';
    if (c.err) return `<div class="gnote warn">${esc(c.err)}</div>`;
    const here = crs ? (c.byCourse[crs] || 0) : null;
    return `<div class="tiles">${crs ? tile(here, 'في هذا المقرر') : ''}${tile(c.total, 'في كل المقررات', lvChip(c.total), { green: 'ok', yellow: 'warn', red: 'bad' }[lvOf(c.total)] || '')}${tile(c.courses, 'عدد المقررات')}</div>
      ${c.list.length ? `<div class="tw"><table><thead><tr><th>المقرر والشعبة</th><th>التاريخ</th><th>المرجع</th><th>المدرب</th></tr></thead><tbody>${c.list.map((x) => `<tr><td>${esc(x.course)} <small class="n">${esc(x.crn)}</small></td><td>${fmtD(x.at)}${x.hijri ? ` <small class="n">${esc(x.hijri)}هـ</small>` : ''}</td><td>${esc(x.ref || '')}</td><td>${esc(x.byName || '')}</td></tr>`).join('')}</tbody></table></div>` : '<div class="sub">لم يُعَد من الحرمان من قبل.</div>'}
      ${c.local ? '<div class="sub">محسوب من الطلبات الظاهرة لك في هذه النسخة.</div>' : ''}`;
  }
  function fetchCounts(tid, crs, target) {
    const paint = () => { const el = document.getElementById(target || 'dqCnt'); if (el) el.innerHTML = countsHtml(tid, crs); };
    if (!W) { D.cnt[tid] = localCounts(tid); paint(); return; }
    SRV('dreq_counts', { p_tid: tid }).then((c) => { D.cnt[tid] = c; }).catch((e) => { D.cnt[tid] = { err: errMsg(e, 'تعذر تحميل مرات الإعادة.') }; }).finally(paint);
  }

  /* ---------- نافذة الطلب ---------- */
  ACT['dq-open'] = (e) => openReq(e.dataset.id);
  function openReq(id, keepTab) {
    const r = (A.raw.dreq || {})[id]; if (!r) { toast('الطلب غير متاح.'); return; }
    D.cur = id; if (!keepTab) D.sub = null;
    if (W && !keepTab) SRV('dreq_open', { p_id: id }).then((d) => { if (d && d.id && D.cur === d.id && !D.sub) { A.raw.dreq[d.id] = d; if ($('#modal .dq-m')) openReq(d.id, true); } }).catch(() => {});
    modal(reqModal(r)); const b = $('#modal .box'); if (b) b.classList.add('wide');
    fetchCounts(r.tid, r.course, 'dqCntR');
    loadProf(r);
  }
  function current(r) {
    try {
      const sec = A.m && A.m.secBy && A.m.secBy[r.crn]; if (!sec) return null;
      const row = sec.rows.find((x) => x.id === r.tid); if (!row) return null;
      const st = H.stat(A.m, sec, row), [, dep] = H.limits(A.m, sec);
      const abs = sec.dates.filter((d, i) => { const c = st.codes[i]; return c === 'غ' || (H.isLate(c) && H.lateMin(c) > A.m.s.lateLimit); });
      return { absent: st.absent, abs, dep, deprived: !st.withdrawn ? st.cat === 2 : sec.dates.some((d, i) => st.codes[i] === 'سحب'), reinst: st.reinst };
    } catch (e) { return null; }
  }
  function reqModal(r) {
    const k = clock(r), now = current(r), sn = r.snap || {}, C = cfg();
    const changed = now && (now.absent !== sn.absent || (r.dates || []).some((d) => !now.abs.includes(d)));
    const prev = list().filter((x) => x.tid === r.tid && x.course === r.course && x.id !== r.id);
    const kv = (a, b) => `<tr><th>${a}</th><td>${b}</td></tr>`;
    const log = (r.log || []).slice().reverse();
    const files = Object.values(r.files || {}).length ? r.files : null;
    const acts = own(r) ? (PENDING.includes(r.status) ? `<button class="btn p" data-act="dq-dec" data-d="accept">قبول العذر</button><button class="btn" data-act="dq-dec" data-d="docs">طلب استكمال مستندات</button><button class="btn bad" data-act="dq-dec" data-d="reject">رفض الطلب</button>`
      : r.status === 'accepted' ? `<button class="btn p" data-act="dq-rein">قرار الإعادة من الحرمان</button>` : r.status === 'reinstated' ? '<button class="btn" data-act="dq-rein-x">إلغاء قرار الإعادة</button>' : '') + (r.decision && ['accepted', 'rejected', 'closed'].includes(r.status) ? '<button class="btn" data-act="dq-dec" data-d="fix">تصحيح القرار</button>' : '') + `<button class="btn" data-act="dq-mail">إشعار المتدرب بالبريد</button>` : '';
    return `<div class="dq-m"><div class="row between"><div><h2 style="border:0;padding:0;margin:0">طلب رفع حرمان <span dir="ltr" class="n">${esc(r.id)}</span></h2><div class="sub">${esc(r.name)} • ${esc(r.tid)} • ${esc(r.course)} — الشعبة ${esc(r.crn)}</div></div><div class="row">${chip(r.status)}${k.open ? `<span class="chip ${k.tone}">${esc(k.txt)}${k.note ? ' — ' + esc(k.note) : ''}</span>` : ''}</div></div>
    ${!W ? '<div class="gnote info">نسخة للاطلاع: القرارات وفتح المرفقات من الرابط الرسمي للمنصة.</div>' : !own(r) && PENDING.concat(['accepted']).includes(r.status) ? '<div class="gnote info">القرار في هذا الطلب لمدرب المقرر وحده.</div>' : ''}
    <div class="dq-grid"><section><h3>بيانات الطلب</h3><table class="kv"><tbody>
      ${kv('سبب الغياب', esc(r.reason) + (r.other ? `<br><small>${esc(r.other)}</small>` : ''))}
      ${r.detail ? kv('شرح المتدرب', esc(r.detail).replace(/\n/g, '<br>')) : ''}
      ${kv('عدد اللقاءات', `${r.count} <span class="chip ${r.match === 'ok' ? 'ok' : 'info'}">${r.match === 'ok' ? 'مطابق للسجل' : `جزئي: يغطي ${r.count} من ${sn.absent}`}</span>`)}
      ${kv('التواريخ', (r.dates || []).map((d) => `<span class="chip n">${esc(d)}</span>`).join(' '))}
      ${kv('تاريخ التقديم', fmtAt(r.at))}
      ${kv('مهلة الرد', k.open ? `${C.deadline} أيام — مضى ${k.e} يوم، ${k.left > 0 ? `يبقى ${k.left}` : 'انتهت المهلة'}` : '—')}
      ${r.seenAt ? kv('اطلاع المدرب', fmtAt(r.seenAt)) : ''}
    </tbody></table></section>
    <section><h3>التقييم المبدئي</h3><table class="kv"><tbody>
      ${kv('الغياب وقت التقديم', `${sn.absent ?? '—'} من حد الحرمان ${sn.dep ?? '—'}${sn.deprived ? ' — <b>محروم</b>' : ''}${sn.depDate ? ` (منذ ${esc(sn.depDate)})` : ''}`)}
      ${kv('الغياب الآن في الكشف', now ? `${now.absent}${now.deprived ? ' — محروم' : ''}${now.reinst ? ' — في قائمة المعادين' : ''}` : '<span class="sub">غير متاح في عرضك</span>')}
      ${changed ? kv('تنبيه', '<span class="chip warn">تغيّر السجل بعد التقديم</span>' + ((r.dates || []).filter((d) => !now.abs.includes(d)).length ? `<br><small>لم تعد غياباً: ${(r.dates || []).filter((d) => !now.abs.includes(d)).map(ld).join('، ')}</small>` : '')) : ''}
      ${kv('طلبات سابقة في المقرر', prev.length ? prev.map((x) => `${esc(x.id)} ${chip(x.status)}`).join('<br>') : 'لا يوجد')}
    </tbody></table><div id="dqCntR" class="dq-cnt"></div><div class="sub">العرض لمساعدة المدرب ولا يوصي بقرار؛ القرار لمدرب المقرر وفق اللوائح.</div></section></div>
    ${r.docsReq ? `<div class="gnote ${r.status === 'docs' ? 'warn' : 'info'}"><b>طلب استكمال المستندات</b> (${fmtAt(r.docsReq.at)}): ${esc(r.docsReq.text || '')}${r.docsReq.doneAt ? `<br>استكمل المتدرب في ${fmtAt(r.docsReq.doneAt)}${r.docsReq.note ? ': ' + esc(r.docsReq.note) : ''}` : ''}</div>` : ''}
    ${r.decision ? `<div class="gnote ${r.decision.dec === 'reject' ? 'bad' : 'ok'}"><b>${r.decision.dec === 'reject' ? 'رُفض الطلب' : 'قُبل العذر'}</b> — ${esc(r.decision.byName)} — ${fmtAt(r.decision.at)}${r.decision.text ? `<br>${esc(r.decision.text)}` : ''}${r.decision.dec === 'accept' && r.status === 'accepted' ? '<br><small>قبول العذر لا يغيّر الكشف ولا حالة الحرمان حتى يصدر قرار الإعادة.</small>' : ''}</div>` : ''}
    ${(r.corrections || []).map((c) => `<div class="gnote"><b>صُحّح القرار</b> — ${esc(c.byName)} — ${fmtAt(c.at)}<br>كان: ${c.from.dec === 'accept' ? 'قبول العذر' : 'رفض الطلب'}. سبب التصحيح: ${esc(c.why)}</div>`).join('')}
    ${r.reinst ? `<div class="gnote ok"><b>قرار الإعادة من الحرمان</b> — ${esc(r.reinst.byName)} — ${fmtAt(r.reinst.at)}<br>المرجع: ${esc(r.reinst.ref)}${r.reinst.refDate ? ` بتاريخ ${esc(r.reinst.refDate)}` : ''}${r.reinst.rayat ? ` • رايات: ${esc(r.reinst.rayat)}` : ''}<br><small>عُدّلت ${(r.reinst.changes || []).length} خانة في الكشف.</small></div>` : ''}
    ${(r.reinstHist || []).map((x) => `<div class="gnote"><b>قرار إعادة ملغى</b> (${fmtAt(x.at)}، المرجع ${esc(x.ref)}) — أُلغي في ${fmtAt((x.cancelled || {}).at)} بواسطة ${esc((x.cancelled || {}).byName || '')}: ${esc((x.cancelled || {}).why || '')}</div>`).join('')}
    <section class="dq-prof"><h3>بطاقة التقييم قبل القرار</h3><div id="dqProf">${W ? profHtml(r) : '<div class="sub">تظهر البطاقة كاملة في الرابط الرسمي للمنصة.</div>'}</div></section>
    <h3>الشواهد والمرفقات</h3><div id="dqFiles">${W ? filesHtml(r) : '<div class="sub">تُفتح المرفقات من الرابط الرسمي.</div>'}</div>
    ${window.HAADER_SVC ? window.HAADER_SVC.notesHtml(r) : ''}
    <div id="dqSub">${D.sub ? subForm(r) : ''}</div>
    <details><summary>سجل الإجراءات (${log.length})</summary><div class="tw"><table><thead><tr><th>الوقت</th><th>الإجراء</th><th>بواسطة</th><th>التفاصيل</th></tr></thead><tbody>${log.map((x) => `<tr><td>${fmtAt(x[0])}</td><td>${esc(x[1])}</td><td>${esc(x[2])}</td><td>${esc(x[3])}</td></tr>`).join('')}</tbody></table></div></details>
    <div class="row">${D.sub ? '' : acts}<button class="btn" data-act="modal-close">إغلاق</button></div></div>`;
  }
  /* بطاقة التقييم قبل القرار (dreq_profile): وقائع للمراجعة دون توصية، ولا تغيّر أي بيانات */
  const PROF = {};
  function loadProf(r, force) {
    if (!W || (PROF[r.id] && !PROF[r.id].err && !force)) return;
    PROF[r.id] = null;
    SRV('dreq_profile', { p_id: r.id }).then((x) => { PROF[r.id] = x; }).catch((e) => { PROF[r.id] = { err: errMsg(e, 'تعذر تحميل بطاقة التقييم.') }; })
      .finally(() => { const el = $('#dqProf'); if (el && D.cur === r.id) el.innerHTML = profHtml(r); });
  }
  const STN = { new: 'جديد', review: 'قيد المراجعة', docs: 'بانتظار المستندات', accepted: 'عذر مقبول', rejected: 'مرفوض', reinstated: 'أُعيد', cancelled: 'ملغي', closed: 'مغلق' };
  function profHtml(r) {
    const p = PROF[r.id];
    if (!p) return '<div class="sub">جارٍ التحميل…</div>';
    if (p.err) return `<div class="gnote warn">${esc(p.err)}</div>`;
    const a = p.att || {}, g = p.grades, ri = p.reinst || {};
    const tone = { green: 'ok', yellow: 'warn', red: 'bad' }[ri.level] || '';
    const tiles = `<div class="tiles">${tile(pc(a.attRate), 'نسبة الحضور', `من ${a.recorded} محاضرة مسجلة`, 'ok')}${tile(pc(a.absRate), 'نسبة الغياب', `من ${a.denom} محاضرة تدريبية في الفصل`, a.absent >= a.dep ? 'bad' : a.absent >= a.warn ? 'warn' : '')}${tile(`${a.absent} من ${a.dep}`, 'الغياب وحد الحرمان', a.deprived ? 'محروم الآن' : a.absent >= a.warn ? 'بلغ حد الإنذار' : '', a.deprived ? 'bad' : '')}${tile(ri.total, 'مرات الإعادة السابقة', lvChip(ri.total) || 'لم يُعَد من قبل', tone)}</div>`;
    const att = `<table class="kv"><tbody><tr><th>حاضر</th><td class="n">${a.pres}</td></tr><tr><th>متأخر</th><td class="n">${a.late}${a.lateAbs ? ` <small>(منها ${a.lateAbs} تجاوزت حد التأخير فتُحسب غياباً)</small>` : ''}</td></tr><tr><th>غائب</th><td class="n">${a.abs}</td></tr>${a.exc ? `<tr><th>بعذر</th><td class="n">${a.exc}</td></tr>` : ''}${a.cancelled ? `<tr><th>محاضرات ملغاة</th><td class="n">${a.cancelled}</td></tr>` : ''}<tr><th>حد الإنذار والحرمان</th><td class="n">${a.warn} و${a.dep}</td></tr></tbody></table>`;
    let gr;
    if (!g) gr = '<div class="sub">لا توجد شعبة درجات لهذا المقرر في حاضر.</div>';
    else if (!g.entered && !(g.tests || []).some((x) => x.v !== null)) gr = '<div class="sub">لم تُرصد درجات لهذا المتدرب في حاضر بعد.</div>';
    else gr = `<table class="kv"><tbody><tr><th>المعامل (الجزء العملي)</th><td>${g.labs.of ? `${g.labs.n} من ${g.labs.of} مرصودة` : '—'}</td></tr>
      ${(g.tests || []).map((x) => `<tr><th>${esc(x.n)} <small>${esc(x.part || x.k)}</small></th><td class="n">${x.v === null ? '<span class="sub">لم تُرصد</span>' : `${x.v} من ${x.max}`}</td></tr>`).join('')}
      <tr><th>مجموع المرصود</th><td class="n">${g.total} من ${g.max} <small>(${g.entered} من ${g.of} مكوّنات)</small></td></tr></tbody></table>`;
    const reqs = (p.reqs || []).length ? `<ul class="dq-plist">${p.reqs.map((x) => `<li>${esc(x.course)} <small class="n">${esc(x.crn)}</small> — ${esc(STN[x.status] || x.status)} — ${fmtD(x.at)}${x.same && x.reason ? ` — ${esc(x.reason)}` : ''}</li>`).join('')}</ul>` : '<div class="sub">لا طلبات سابقة.</div>';
    const ck = `<ul class="dq-checks">${(p.checks || []).map((c) => `<li class="${c.ok === true ? 'ok' : c.ok === false ? 'bad' : ''}"><i>${c.ok === true ? '✓' : c.ok === false ? '!' : '•'}</i><span>${esc(c.t)}</span><b class="n">${esc(c.v)}</b>${c.level ? lvChip(+c.v) : ''}</li>`).join('')}</ul>`;
    return `${tiles}<div class="dq-grid"><section><h4>الحضور والغياب</h4>${att}</section><section><h4>الاختبارات والمعامل <small>من رصد الدرجات في حاضر</small></h4>${gr}</section>
      <section><h4>نقاط للمراجعة</h4>${ck}</section><section><h4>الطلبات السابقة</h4>${reqs}<div class="sub">${p.files.n} مرفق في هذا الطلب.</div></section></div>
      <div class="sub">${esc(p.note)}</div>`;
  }
  /* المرفقات: أسماؤها من قائمة الطلب في الخادم (لا تُخزَّن في الوثيقة) */
  const FILES = {};
  function filesHtml(r) {
    const f = FILES[r.id];
    if (!f) { loadFiles(r); return '<div class="sub">جارٍ التحميل…</div>'; }
    if (f.err) return `<div class="gnote warn">${esc(f.err)}</div>`;
    if (!f.list.length) return '<div class="sub">لا مرفقات.</div>';
    return `<ul class="dq-files">${f.list.map((x) => `<li><span>${/pdf/.test(x.type) ? 'PDF' : 'صورة'}</span><b>${esc(x.name)}</b><small>${kb(x.size)}</small><button class="btn s" data-act="dq-file" data-id="${esc(x.id)}" data-n="${esc(x.name)}">فتح</button></li>`).join('')}</ul><div class="sub">كل فتح لمرفق يُسجَّل في سجل الطلب باسم من فتحه.</div>`;
  }
  function loadFiles(r) {
    if (FILES[r.id] && !FILES[r.id].err) return;
    FILES[r.id] = null;
    SRV('dreq_files', { p_id: r.id }).then((x) => { FILES[r.id] = { list: x || [] }; }).catch((e) => { FILES[r.id] = { err: errMsg(e, 'تعذر تحميل قائمة المرفقات.'), list: [] }; })
      .finally(() => { const el = $('#dqFiles'); if (el && D.cur === r.id) el.innerHTML = filesHtml(r); });
  }
  ACT['dq-file'] = async (e) => {
    const w = window.open('', '_blank');
    try {
      const f = await SRV('dreq_file_get', { p_id: e.dataset.id });
      const bin = atob(f.b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([u8], { type: f.type }));
      if (w) w.location.href = url; else { const a = document.createElement('a'); a.href = url; a.download = f.name; a.click(); }
      setTimeout(() => URL.revokeObjectURL(url), 120000);
    } catch (x) { if (w) w.close(); toast(errMsg(x, 'تعذر فتح المرفق.')); }
  };

  /* ---------- القرارات ---------- */
  function subForm(r) {
    const s = D.sub;
    if (s === 'accept') return `<div class="gnote ok stack"><b>قبول العذر</b><div class="sub">القبول يعتمد العذر فقط، ولا يغيّر الكشف ولا حالة الحرمان. الإعادة من الحرمان قرار مستقل بعده.</div><label>ملاحظات (اختيارية)<textarea id="dqT" rows="2"></textarea></label><div class="row"><button class="btn p" data-act="dq-dec-ok" data-d="accept">تأكيد القبول</button><button class="btn" data-act="dq-sub-x">رجوع</button></div></div>`;
    if (s === 'reject') return `<div class="gnote bad stack"><b>رفض الطلب</b><label>سبب الرفض (إلزامي)<textarea id="dqT" rows="3" required></textarea></label><div class="row"><button class="btn bad" data-act="dq-dec-ok" data-d="reject">تأكيد الرفض</button><button class="btn" data-act="dq-sub-x">رجوع</button></div></div>`;
    if (s === 'fix') { const back = r.decision.dec === 'accept'; return `<div class="gnote warn stack"><b>تصحيح القرار</b><div class="sub">القرار الحالي: ${back ? 'قبول العذر' : 'رفض الطلب'}. القرار الجديد: <b>${back ? 'رفض الطلب' : 'قبول العذر'}</b>. يبقى القرار الأول في سجل الطلب، ويصل المتدرب إشعار بالجديد. لا يتغير الكشف.</div><label>سبب التصحيح (إلزامي، ويُحفظ في السجل)<textarea id="dqW" rows="2" maxlength="500"></textarea></label><label>${back ? 'سبب الرفض (إلزامي، ويظهر للمتدرب)' : 'ملاحظة للمتدرب (اختيارية)'}<textarea id="dqT" rows="2" maxlength="1000"></textarea></label><div class="row"><button class="btn p" data-act="dq-fix-ok" data-d="${back ? 'reject' : 'accept'}">اعتماد التصحيح</button><button class="btn" data-act="dq-sub-x">رجوع</button></div></div>`; }
    if (s === 'docs') return `<div class="gnote warn stack"><b>طلب استكمال المستندات</b><div class="sub">يعود الطلب للمتدرب ليستكمل دون رفضه. المهلة لا تتوقف.</div><label>المستندات المطلوبة (إلزامي)<textarea id="dqT" rows="3" required></textarea></label><div class="row"><button class="btn p" data-act="dq-dec-ok" data-d="docs">إرسال الطلب للمتدرب</button><button class="btn" data-act="dq-sub-x">رجوع</button></div></div>`;
    if (s === 'rein') {
      const sec = A.m && A.m.secBy && A.m.secBy[r.crn], now = current(r);
      const absD = now ? now.abs : (r.dates || []);
      const opts = [...new Set(absD.concat(r.dates || []))].sort((a, b) => dk(a).localeCompare(dk(b)));
      const sCount = sec ? sec.dates.filter((d) => H.code(A.m, r.crn, r.tid, d) === 'سحب').length : 0;
      return `<div class="gnote ok stack"><b>قرار الإعادة من الحرمان</b><div class="sub">يصدره مدرب المقرر بعد اعتماد الإجراء النظامي. التواريخ المختارة تصبح «ح» مع ملاحظة تذكر الطلب، وباقي خانات «سحب» تصبح «أعيد من الحرمان»، ويُضاف المتدرب إلى قائمة المعادين ويُحتسب في سجل مرات الإعادة.</div>
        <label>مرجع الإجراء النظامي (إلزامي)<input type="text" id="dqRef" placeholder="رقم القرار أو الإجراء المعتمد"></label>
        <div class="row"><label>تاريخ المرجع<input type="text" id="dqRefD" placeholder="مثل 20/06/1448"></label><label>مرجع التنفيذ في رايات (إن وُجد)<input type="text" id="dqRay"></label></div>
        <fieldset class="dq-dates"><legend>التواريخ التي تصبح «ح»</legend>${opts.map((d) => `<label class="ck"><input type="checkbox" name="dqD" value="${esc(d)}"${(r.dates || []).includes(d) ? ' checked' : ''}> <span class="n">${esc(d)}</span></label>`).join('') || '<span class="sub">لا غياب مسجل حالياً.</span>'}</fieldset>
        ${sCount ? `<div class="sub">${sCount} خانة «سحب» ستصبح «أعيد من الحرمان».</div>` : ''}
        <label>الملاحظة على الخانات<input type="text" id="dqNt" value="المتدرب كان محروماً وأُعيد من الحرمان"></label>
        <div class="row"><button class="btn p" data-act="dq-rein-ok">إصدار قرار الإعادة</button><button class="btn" data-act="dq-sub-x">رجوع</button></div></div>`;
    }
    if (s === 'reinx') return `<div class="gnote warn stack"><b>إلغاء قرار الإعادة</b><div class="sub">يُعاد ما غيّره القرار في الكشف (ما لم يُعدَّل بعده)، ويخرج المتدرب من قائمة المعادين، ويبقى القرار في السجل «ملغى» ولا يُحتسب.</div><label>سبب الإلغاء (إلزامي)<textarea id="dqT" rows="2"></textarea></label><div class="row"><button class="btn bad" data-act="dq-rein-x-ok">تأكيد الإلغاء</button><button class="btn" data-act="dq-sub-x">رجوع</button></div></div>`;
    return '';
  }
  const reopen = () => { if (D.cur) openReq(D.cur, true); };
  ACT['dq-dec'] = (e) => { D.sub = e.dataset.d; reopen(); };
  ACT['dq-rein'] = () => { D.sub = 'rein'; reopen(); };
  ACT['dq-rein-x'] = () => { D.sub = 'reinx'; reopen(); };
  ACT['dq-sub-x'] = () => { D.sub = null; reopen(); };
  async function run(btn, fn, args, ok) {
    if (btn) btn.disabled = true;
    try {
      const d = await SRV(fn, args);
      if (d && d.id) { A.raw.dreq[d.id] = d; }
      D.sub = null; toast(ok); D.U = null;
      if (W && W.bump && /reinst/.test(fn)) ['marks', 'notes', 'meta', 'dlist'].forEach((c) => W.bump(c));
      try { rebuild(); } catch (e) { /* */ }
      if (D.cur) delete PROF[D.cur];
      render(true); reopen();
    } catch (x) { toast(errMsg(x, 'تعذر تنفيذ الإجراء.')); if (btn) btn.disabled = false; }
  }
  ACT['dq-dec-ok'] = (e) => { const d = e.dataset.d, t = ($('#dqT') || {}).value || ''; if (d !== 'accept' && t.trim().length < 3) { toast(d === 'reject' ? 'سبب الرفض إلزامي.' : 'حدد المستندات المطلوبة.'); return; }
    run(e, 'dreq_decide', { p_id: D.cur, p_dec: d, p_text: t }, d === 'accept' ? 'قُبل العذر. قرار الإعادة من الحرمان خطوة مستقلة.' : d === 'reject' ? 'رُفض الطلب.' : 'أُرسل طلب الاستكمال للمتدرب.'); };
  ACT['dq-fix-ok'] = (e) => { const d = e.dataset.d, w = $('#dqW').value.trim(), t = $('#dqT').value.trim(); if (w.length < 3) { toast('سبب التصحيح إلزامي.'); return; } if (d === 'reject' && t.length < 3) { toast('سبب الرفض إلزامي.'); return; }
    run(e, 'svc_correct', { p_id: D.cur, p: { dec: d, why: w, text: t } }, 'صُحّح القرار، والقرار الأول محفوظ في السجل.'); };
  ACT['dq-rein-ok'] = (e) => { const ref = $('#dqRef').value.trim(); if (ref.length < 2) { toast('مرجع الإجراء النظامي إلزامي.'); return; }
    const dates = [...document.querySelectorAll('input[name="dqD"]:checked')].map((x) => x.value);
    run(e, 'dreq_reinstate', { p_id: D.cur, p_ref: ref, p_ref_date: $('#dqRefD').value.trim(), p_rayat: $('#dqRay').value.trim(), p_dates: dates, p_note: $('#dqNt').value.trim() }, 'صدر قرار الإعادة من الحرمان وحُدّث الكشف.'); };
  ACT['dq-rein-x-ok'] = (e) => { const t = $('#dqT').value.trim(); if (t.length < 3) { toast('سبب الإلغاء إلزامي.'); return; } run(e, 'dreq_reinst_cancel', { p_id: D.cur, p_why: t }, 'أُلغي قرار الإعادة.'); };
  ACT['dq-mail'] = () => {
    const r = (A.raw.dreq || {})[D.cur]; if (!r) return;
    const t = { new: 'استُلم طلبك وسيراجعه مدرب المقرر.', review: 'طلبك قيد المراجعة لدى مدرب المقرر.', docs: `يحتاج طلبك إلى استكمال مستندات: ${(r.docsReq || {}).text || ''}`, accepted: 'قُبل عذرك، ولم يُرفع الحرمان بعد. ستُشعَر عند صدور قرار الإعادة.', rejected: `رُفض طلبك. السبب: ${(r.decision || {}).text || ''}`, reinstated: 'صدر قرار إعادتك من الحرمان في هذا المقرر.' }[r.status] || '';
    const body = `المتدرب ${r.name}،\n\nبخصوص طلب رفع الحرمان رقم ${r.id} في مقرر «${r.course}» (الشعبة ${r.crn}):\n${t}\n\nيمكنك متابعة الطلب من منصة حاضر: طلبات رفع الحرمان.\n\n${A.me ? A.me.name : ''}\n${COLLEGE}`;
    window.open(`mailto:${encodeURIComponent(r.tid + '@tvtc.edu.sa')}?subject=${encodeURIComponent('طلب رفع الحرمان ' + r.id)}&body=${encodeURIComponent(body)}`, '_blank');
  };

  /* ---------- الملف الشامل للمتدرب: مرات الإعادة ---------- */
  try {
    if (typeof t360 === 'function') {
      const o360 = t360;
      t360 = function (id) {
        const r = o360.apply(this, arguments);
        const box = $('#modal .t360');
        if (box && !$('#dq360')) { const s = document.createElement('section'); s.innerHTML = `<h3>الإعادة من الحرمان</h3><div id="dq360"><div class="sub">جارٍ التحميل…</div></div>`; box.appendChild(s); fetchCounts(id, null, 'dq360'); }
        return r;
      };
    }
  } catch (e) { /* الملف يعمل دونها */ }

  /* ====================================================================
     بوابة المتدرب
     ==================================================================== */
  const Q = { data: null, busy: false, err: '', loaded: false, form: null, up: false, done: '' };
  const tidOf = () => (window.HAADER_PORTAL && window.HAADER_PORTAL.P && window.HAADER_PORTAL.P.data && window.HAADER_PORTAL.P.data.id) || '';
  const repaint = () => { try { window.HAADER_PORTAL.paint(); } catch (e) { /* */ } };
  const qcfg = () => Object.assign({}, DEF, (Q.data && Q.data.cfg) || {});
  function qload() {
    if (!W || Q.busy) return;
    Q.busy = true; Q.err = '';
    W.rpc('dreq_mine', {}).then((x) => { Q.data = x; Q.loaded = true; }).catch((e) => { Q.err = errMsg(e, 'تعذر تحميل طلباتك.'); }).finally(() => { Q.busy = false; repaint(); });
  }
  /* مراحل الطلب كما يراها المتدرب: التقديم ← مراجعة المدرب ← قرار العذر ← قرار الإعادة */
  function steps(r) {
    const S = r.status;
    const st = (k) => {
      if (k === 1) return ['done', 'تقديم الطلب'];
      if (k === 2) return S === 'new' ? ['cur', 'بانتظار مراجعة المدرب'] : S === 'review' ? ['cur', 'قيد المراجعة'] : S === 'docs' ? ['att', 'بانتظار مستنداتك'] : ['done', 'مراجعة المدرب'];
      if (k === 3) return S === 'rejected' ? ['bad', 'رُفض الطلب'] : S === 'accepted' || S === 'reinstated' ? ['done', 'قُبل العذر'] : ['todo', 'قرار العذر'];
      return S === 'reinstated' ? ['done', 'أُعيد من الحرمان'] : S === 'accepted' ? ['cur', 'بانتظار قرار الإعادة'] : S === 'rejected' ? ['skip', 'قرار الإعادة'] : ['todo', 'قرار الإعادة'];
    };
    return `<ol class="dq-steps" aria-label="مراحل الطلب">${[1, 2, 3, 4].map((k) => { const [c, t] = st(k); return `<li class="${c}"${c === 'cur' || c === 'att' ? ' aria-current="step"' : ''}><b>${c === 'done' ? '✓' : c === 'bad' ? '✕' : k}</b><span>${esc(t)}</span></li>`; }).join('')}</ol>`;
  }
  function portalCard() {
    const P = window.HAADER_PORTAL && window.HAADER_PORTAL.P;
    if (P && P.pv) return '<section class="tp-card"><h2>طلبات رفع الحرمان</h2><p class="sub">تظهر للمتدرب بحسابه: تقديم الطلب ومتابعته.</p></section>';
    if (!W) return '';
    if (!Q.loaded && !Q.busy && !Q.err) setTimeout(qload, 0);
    const d = Q.data, C = qcfg();
    if (!d) return `<section class="tp-card"><h2>طلبات رفع الحرمان</h2>${Q.err ? `<p class="sub">${esc(Q.err)}</p><button class="btn" data-tq="reload">إعادة المحاولة</button>` : '<div class="gspin"></div>'}</section>`;
    const un = d.sections.filter((s) => s.unresolved);
    const canNew = d.sections.some((s) => s.absent > 0);
    return `<section class="tp-card dq-p"><div class="tp-ch"><div><h2>طلبات رفع الحرمان</h2><p class="sub">قدّم طلباً لرفع الحرمان بسبب الغياب، وأرفق الشواهد. الطلب يراجعه مدرب المقرر خلال ${C.deadline} أيام.</p></div>${canNew ? '<button class="btn p" data-tq="new">تقديم طلب جديد</button>' : ''}</div>
      ${Q.done ? `<div class="tp-gnote ok" role="status">${esc(Q.done)}</div>` : ''}
      ${un.map((s) => `<div class="tp-gnote bad">مضى ${s.days} يوم تدريب على حرمانك في «${esc(s.course)}» دون معالجة. قدّم طلبك أو تابع طلبك القائم.</div>`).join('')}
      <h3>طلباتي</h3>${d.requests.length ? d.requests.map((r) => `<div class="dq-pr"><div class="row between"><b>${esc(r.course)} <small class="n">${esc(r.crn)}</small></b>${chip(r.status)}</div>
        <div class="sub"><span dir="ltr" class="n">${esc(r.id)}</span> • ${esc(r.reason)} • ${r.count} لقاء • ${fmtAt(r.at)}</div>
        ${steps(r)}
        ${r.status === 'docs' && r.docsReq ? `<div class="tp-gnote warn">طلب المدرب استكمال المستندات: ${esc(r.docsReq.text || '')}<br><button class="btn p s" data-tq="docs" data-id="${esc(r.id)}">استكمال المستندات</button></div>` : ''}
        ${r.decision && r.decision.dec === 'reject' ? `<div class="tp-gnote bad">سبب الرفض: ${esc(r.decision.text || '')}</div>` : ''}
        ${r.status === 'accepted' ? '<div class="tp-gnote ok">قُبل عذرك، ولم يُرفع الحرمان بعد. ستُشعَر عند صدور قرار الإعادة من مدرب المقرر.</div>' : ''}
        ${r.status === 'reinstated' ? `<div class="tp-gnote ok">صدر قرار إعادتك من الحرمان في ${fmtD(r.reinst && r.reinst.at)}.</div>` : ''}
        ${(r.replies || []).map((x) => `<div class="tp-gnote info"><b>رد المدرب</b> ${fmtAt(x.at)}<br>${esc(x.text)}</div>`).join('')}
        ${PENDING.includes(r.status) ? `<div><button class="btn s" data-sv="cancel" data-id="${esc(r.id)}">إلغاء الطلب</button></div>` : ''}
        <details><summary>التفاصيل والردود</summary>${r.detail ? `<p class="sub">الشرح: ${esc(r.detail)}</p>` : ''}<p class="sub">التواريخ: ${(r.dates || []).map(ld).join('، ')}</p><p class="sub">المرفقات: ${(r.files || []).map((f) => `<button class="linkbtn" data-tq="file" data-id="${esc(f.id)}">${esc(f.name)}</button>`).join('، ') || '—'}</p>
        <ul class="tp-alerts">${(r.log || []).slice().reverse().map((x) => `<li>${esc(x[1])}${x[3] ? ': ' + esc(x[3]) : ''} <small>${fmtAt(x[0])}</small></li>`).join('')}</ul></details></div>`).join('') : '<p class="sub">لا طلبات سابقة.</p>'}
      <p class="sub">${esc(NOTICE)}</p></section>`;
  }

  /* ---------- نموذج التقديم ---------- */
  const dkey = () => 'haader.dqDraft.' + tidOf();
  const draftGet = () => { try { return JSON.parse(localStorage.getItem(dkey()) || 'null'); } catch (e) { return null; } };
  const draftSet = (v) => { try { if (v) localStorage.setItem(dkey(), JSON.stringify(v)); else localStorage.removeItem(dkey()); } catch (e) { /* */ } };
  function newForm() {
    const d = Q.data, dr = draftGet() || {};
    const other = window.HAADER_SVC ? window.HAADER_SVC.draftFiles() : [], files = (d.drafts || []).filter((f) => !other.includes(f.id));
    Q.form = { crn: dr.crn || '', reason: dr.reason || '', other: dr.other || '', count: dr.count || 0, dates: dr.dates || [], detail: dr.detail || '', files, err: '' };
    paintForm();
  }
  function fsave() { const f = Q.form; if (f) draftSet({ crn: f.crn, reason: f.reason, other: f.other, count: f.count, dates: f.dates, detail: f.detail, files: f.files.map((x) => x.id) }); }
  /* النسبة والساعات من سجل المتدرب نفسه في البوابة */
  const rateOf = (crn) => { try { const r = window.HAADER_PORTAL.rowsOf().find((x) => x.sec.crn === crn); return r ? ` نسبة غيابك ${(r.st.rate * 100).toFixed(1)}%${r.absMin ? `، وساعات الغياب ${(r.absMin / 60).toFixed(1)}` : ''}.` : ''; } catch (e) { return ''; } };
  function paintForm() {
    let w = document.getElementById('dqForm');
    if (!w) { w = document.createElement('div'); w.className = 'tp-modal dq-fm'; w.id = 'dqForm'; w.dir = 'rtl'; document.body.appendChild(w); }
    const d = Q.data, f = Q.form, C = qcfg(), s = d.sections.find((x) => x.crn === f.crn);
    const maxN = s ? Math.min(C.maxCount, s.absent) : 0;
    const okDates = s && f.count && f.dates.length === +f.count;
    const sum = s && f.reason && okDates && f.files.length && f.detail.trim().length >= 10 && (f.reason !== C.other || f.other.trim().length >= 5);
    w.innerHTML = `<form class="tp-card stack" data-tqf="new" novalidate><h2>طلب رفع حرمان جديد</h2>
      <label>المقرر التدريبي والشعبة<select id="dqC"><option value="">اختر</option>${d.sections.map((x) => `<option value="${esc(x.crn)}"${x.crn === f.crn ? ' selected' : ''}${x.absent ? '' : ' disabled'}>${esc(x.course)} — الشعبة ${esc(x.crn)}${x.absent ? '' : ' (لا غياب مسجل)'}</option>`).join('')}</select></label>
      ${s ? `<div class="tp-gnote ${s.deprived ? 'bad' : 'info'}">سجل الحضور: ${s.absent} ${s.absent === 1 ? 'غياب' : 'غيابات'} محتسبة من حد الحرمان ${s.dep}${s.deprived ? ' — محروم' : ''}. التأخير بأكثر من ${s.lateLimit} دقيقة يُحتسب غياباً.${rateOf(s.crn)}<br>المدرب المسؤول: ${esc(s.trainerName || '—')}</div>
        <label>عدد المحاضرات (اللقاءات) التي تم الغياب عنها<select id="dqN"><option value="">اختر</option>${Array.from({ length: maxN }, (_, i) => i + 1).map((n) => `<option${+f.count === n ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        ${f.count ? `<fieldset class="dq-dates"><legend>حدد ${f.count} من تواريخ غيابك المسجلة</legend>${s.abs.map((x) => `<label class="ck"><input type="checkbox" name="dqPD" value="${esc(x)}"${f.dates.includes(x) ? ' checked' : ''}> <span class="n">${esc(x)}</span></label>`).join('')}</fieldset>
          <div class="sub">${f.dates.length} من ${f.count} محددة.</div>` : ''}` : ''}
      <label>سبب الغياب<select id="dqR"><option value="">اختر</option>${C.reasons.map((x) => `<option${x === f.reason ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
      ${f.reason === C.other ? `<label>وضّح السبب (إلزامي)<textarea id="dqO" rows="2">${esc(f.other)}</textarea></label>` : ''}
      <label>شرح تفصيلي للطلب (10 أحرف فأكثر)<textarea id="dqDt" rows="3" maxlength="2000">${esc(f.detail)}</textarea></label>
      <div class="stack"><b>الشواهد والمستندات</b><div class="sub">PDF أو صورة، حتى ${C.maxMB} ميجابايت للملف، و${C.maxFiles} ملفات للطلب.</div>
        <ul class="dq-files">${f.files.map((x) => `<li><span>${/pdf/.test(x.type) ? 'PDF' : 'صورة'}</span><b>${esc(x.name)}</b><small>${kb(x.size)}</small><button type="button" class="btn s" data-tq="file" data-id="${esc(x.id)}">معاينة</button><button type="button" class="btn s" data-tq="rm" data-id="${esc(x.id)}">حذف</button><button type="button" class="btn s" data-tq="rep" data-id="${esc(x.id)}">استبدال</button></li>`).join('')}</ul>
        ${f.files.length < C.maxFiles ? `<label class="btn">${Q.up ? 'جارٍ الرفع…' : 'إرفاق ملف'}<input type="file" id="dqF" accept="application/pdf,image/jpeg,image/png,image/webp" multiple hidden></label>` : ''}</div>
      <div class="tp-gnote warn">${esc(NOTICE)}</div>
      ${sum ? `<div class="tp-gnote info"><b>ملخص الطلب</b><br>${esc(s.course)} — الشعبة ${esc(s.crn)}<br>${f.count} من ${s.absent} لقاءات مسجلة (${+f.count === s.absent ? 'مطابق للسجل' : 'جزئي'}): ${f.dates.map(ld).join('، ')}<br>السبب: ${esc(f.reason)}${f.reason === C.other ? ' — ' + esc(f.other) : ''}<br>المرفقات: ${f.files.length}</div>` : ''}
      <div class="err" id="dqE"${f.err ? '' : ' hidden'}>${esc(f.err)}</div>
      <div class="row"><button class="btn p" type="submit"${sum && !Q.up ? '' : ' disabled'}>إرسال طلب رفع الحرمان</button><button type="button" class="btn" data-tq="close">حفظ كمسودة وإغلاق</button><button type="button" class="btn" data-tq="discard">تجاهل المسودة</button></div></form>`;
  }
  /* الصور الكبيرة تُصغَّر في المتصفح قبل الرفع (أقصى بُعد 2000 بكسل) */
  async function shrink(file, maxB) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size <= maxB) return file;
    const img = await createImageBitmap(file), k = Math.min(1, 2000 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const b = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
    return new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  }
  const b64 = (buf) => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
  async function upload(list, replace) {
    const f = Q.form, C = qcfg(), maxB = C.maxMB * 1048576;
    Q.up = true; f.err = ''; paintForm();
    try {
      if (replace) { await W.rpc('dreq_file_del', { p_id: replace }); f.files = f.files.filter((x) => x.id !== replace); }
      for (const raw of list) {
        if (f.files.length >= C.maxFiles) { f.err = `الحد الأعلى ${C.maxFiles} ملفات.`; break; }
        if (!/^(application\/pdf|image\/(jpeg|png|webp))$/.test(raw.type)) { f.err = `«${raw.name}»: الصيغ المقبولة PDF أو صورة.`; continue; }
        const file = await shrink(raw, maxB);
        if (file.size > maxB) { f.err = `«${raw.name}» أكبر من ${C.maxMB} ميجابايت.`; continue; }
        const r = await W.rpc('dreq_file_put', { p_name: file.name, p_type: file.type, p_b64: b64(await file.arrayBuffer()) });
        f.files.push(r);
      }
    } catch (e) { f.err = errMsg(e, 'تعذر رفع الملف.'); }
    Q.up = false; fsave(); paintForm();
  }
  function docsForm(id) {
    const r = Q.data.requests.find((x) => x.id === id); if (!r) return;
    Q.form = { docs: id, files: [], err: '', note: '' };
    let w = document.getElementById('dqForm');
    if (!w) { w = document.createElement('div'); w.className = 'tp-modal dq-fm'; w.id = 'dqForm'; w.dir = 'rtl'; document.body.appendChild(w); }
    const paint = () => { const f = Q.form, C = qcfg(); w.innerHTML = `<form class="tp-card stack" data-tqf="docs" novalidate><h2>استكمال المستندات</h2><div class="tp-gnote warn">${esc((r.docsReq || {}).text || '')}</div>
      <ul class="dq-files">${f.files.map((x) => `<li><b>${esc(x.name)}</b><button type="button" class="btn s" data-tq="rm" data-id="${esc(x.id)}">حذف</button></li>`).join('')}</ul>
      <label class="btn">${Q.up ? 'جارٍ الرفع…' : 'إرفاق ملف'}<input type="file" id="dqF" accept="application/pdf,image/jpeg,image/png,image/webp" multiple hidden></label>
      <label>ملاحظة (اختيارية)<textarea id="dqNote" rows="2">${esc(f.note)}</textarea></label><div class="err"${f.err ? '' : ' hidden'}>${esc(f.err)}</div>
      <div class="row"><button class="btn p" type="submit"${f.files.length && !Q.up ? '' : ' disabled'}>إرسال المستندات</button><button type="button" class="btn" data-tq="close">إغلاق</button></div></form>`; };
    Q.paintDocs = paint; paint();
  }
  const fpaint = () => { if (Q.form && Q.form.docs) Q.paintDocs(); else paintForm(); };
  document.addEventListener('change', async (ev) => {
    const t = ev.target; if (!t || !t.closest || !t.closest('#dqForm')) return;
    const f = Q.form; if (!f) return;
    if (t.id === 'dqC') { f.crn = t.value; f.count = 0; f.dates = []; }
    else if (t.id === 'dqN') { f.count = +t.value || 0; f.dates = f.dates.slice(0, f.count); }
    else if (t.name === 'dqPD') { const v = t.value; if (t.checked) { if (f.dates.length >= f.count) { t.checked = false; toast(`حدد ${f.count} تواريخ فقط.`); return; } f.dates.push(v); } else f.dates = f.dates.filter((x) => x !== v); }
    else if (t.id === 'dqR') f.reason = t.value;
    else if (t.id === 'dqF') { const L = [...t.files]; const rep = Q.rep; Q.rep = null; if (f.docs) { await uploadDocs(L); return; } await upload(L, rep); return; }
    else return;
    fsave(); fpaint();
  });
  document.addEventListener('input', (ev) => { const t = ev.target; if (!t || !Q.form) return; if (t.id === 'dqO') { Q.form.other = t.value; fsave(); } if (t.id === 'dqDt') { const was = Q.form.detail.trim().length >= 10; Q.form.detail = t.value; fsave(); if (was !== (t.value.trim().length >= 10)) { const p = t.selectionStart; paintForm(); const n = document.getElementById('dqDt'); n.focus({ preventScroll: true }); n.setSelectionRange(p, p); } } if (t.id === 'dqNote') Q.form.note = t.value; });
  async function uploadDocs(L) {
    const f = Q.form, maxB = qcfg().maxMB * 1048576; Q.up = true; f.err = ''; Q.paintDocs();
    try { for (const raw of L) { const file = await shrink(raw, maxB); if (file.size > maxB) { f.err = `«${raw.name}» أكبر من الحد.`; continue; } f.files.push(await W.rpc('dreq_file_put', { p_name: file.name, p_type: file.type, p_b64: b64(await file.arrayBuffer()) })); } }
    catch (e) { f.err = errMsg(e, 'تعذر رفع الملف.'); }
    Q.up = false; Q.paintDocs();
  }
  const closeForm = () => { const w = document.getElementById('dqForm'); if (w) w.remove(); Q.form = null; };
  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest && ev.target.closest('[data-tq]'); if (!b) return;
    const k = b.dataset.tq;
    if (k === 'reload') { Q.err = ''; Q.loaded = false; qload(); repaint(); }
    else if (k === 'new') { Q.done = ''; newForm(); }
    else if (k === 'docs') { docsForm(b.dataset.id); }
    else if (k === 'close') closeForm();
    else if (k === 'discard') { const f = Q.form; for (const x of (f && f.files) || []) { try { await W.rpc('dreq_file_del', { p_id: x.id }); } catch (e) { /* */ } } draftSet(null); closeForm(); qload(); }
    else if (k === 'rm') { try { await W.rpc('dreq_file_del', { p_id: b.dataset.id }); Q.form.files = Q.form.files.filter((x) => x.id !== b.dataset.id); fsave(); fpaint(); } catch (e) { toast(errMsg(e, 'تعذر الحذف.')); } }
    else if (k === 'rep') { Q.rep = b.dataset.id; const i = document.getElementById('dqF'); if (i) i.click(); }
    else if (k === 'file') { const w = window.open('', '_blank'); try { const f = await W.rpc('dreq_file_get', { p_id: b.dataset.id }); const bin = atob(f.b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); const url = URL.createObjectURL(new Blob([u8], { type: f.type })); if (w) w.location.href = url; setTimeout(() => URL.revokeObjectURL(url), 120000); } catch (e) { if (w) w.close(); toast(errMsg(e, 'تعذر فتح الملف.')); } }
  });
  document.addEventListener('submit', async (ev) => {
    const fm = ev.target.closest && ev.target.closest('[data-tqf]'); if (!fm) return;
    ev.preventDefault(); ev.stopPropagation();
    const f = Q.form; if (!f) return;
    const btn = fm.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
    try {
      if (fm.dataset.tqf === 'docs') {
        await W.rpc('dreq_complete', { p_id: f.docs, p_files: f.files.map((x) => x.id), p_note: f.note || '' });
        Q.done = 'أُرسلت المستندات، وعاد طلبك للمراجعة.';
      } else {
        const r = await W.rpc('svc_dreq', { p: { crn: f.crn, reason: f.reason, other: f.other, detail: f.detail, count: +f.count, dates: f.dates, files: f.files.map((x) => x.id) } });
        draftSet(null);
        Q.done = `تم استلام طلبك بنجاح (رقم الطلب ${r.id})، وسيتم إشعار مدرب المقرر لمراجعته. يمكنك متابعة حالة الطلب من خلال قسم طلباتي السابقة.`;
      }
      closeForm(); qload();
    } catch (e) { f.err = errMsg(e, 'تعذر الإرسال.'); if (btn) btn.disabled = false; fpaint(); }
  }, true);

  /* ---------- شاشة الدخول: من لا يملك حساب دخول ---------- */
  const TPL = 'السلام عليكم ورحمة الله،\nأنا المتدرب: \nالرقم التدريبي: \nالمقرر: \nالشعبة: \nليس لدي حساب دخول في منصة حاضر، وأرغب في تقديم طلب رفع حرمان.';
  window.HAADER_DREQ_GATE = () => `<div class="dq-tg"><p>ليس لديك حساب دخول؟ تواصل مع مسؤول المنصة عبر تليجرام</p><div class="row"><a class="btn" href="${TG}" target="_blank" rel="noopener">t.me/gbgab</a><button type="button" class="btn s" data-act="dq-tg-copy">نسخ قالب الرسالة</button></div><small>أرسل اسمك ورقمك التدريبي والمقرر والشعبة.</small></div>`;
  ACT['dq-tg-copy'] = async () => { try { await navigator.clipboard.writeText(TPL); toast('نُسخ قالب الرسالة. الصقه في تليجرام وأكمل بياناتك.'); } catch (e) { toast('انسخ الرسالة يدوياً: الاسم والرقم التدريبي والمقرر والشعبة.'); } };

  window.HAADER_DREQ = { portalCard, D, Q, clock, list, openReq, load: qload, shrink, b64 };
})();
