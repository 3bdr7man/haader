/* ====================================================================
   منصة حاضر — متابعة التحضير غير المكتمل واستكماله
   الاكتشاف من جدول كل شعبة والتقويم التدريبي والكشف المحفوظ، بقواعد المحرك نفسه (H.dateState).
   الحفظ والفحص على الخادم (supabase/25_att.sql): التحضير الجماعي لا يمس حالة مسجلة، ولو سجّلها
   جهاز آخر قبل لحظات. وبعد كل حفظ يُقرأ الكشف من القاعدة بطلب مستقل، وعليه تُبنى النتيجة المعروضة.
   ==================================================================== */
if (document.getElementById('shell')) (() => {
  const W = window.HAADER_WEB || null;
  const MIR = () => !!(!W && window.HAADER_MIRROR && window.HAADER_MIRROR.rpc && A.rpcOn && A.rpcOn());
  const live = () => !!W || MIR();
  const SRV = (fn, a) => (W ? W.rpc(fn, a || {}) : window.HAADER_MIRROR.rpc(fn, a || {}));
  const PAST = () => !!(W && W.termView);
  const errMsg = (e, d) => (e && /[؀-ۿ]/.test(e.message || '') ? e.message : d);
  const fmt = (iso) => { if (!iso) return '—'; try { return new Date(iso).toLocaleString('ar-SA-u-nu-latn', { timeZone: 'Asia/Riyadh', dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return iso; } };
  const uid = () => 'AT' + Date.now().toString(36) + '-' + Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => (b % 36).toString(36)).join('');
  const F = { tab: 'due', f: { week: '', date: '', course: '', crn: '', state: 'open' }, fill: null, q: '', all: false, sel: new Set(), over: false, busy: null, res: null, al: null, alErr: '', alAt: 0, alBusy: false, log: null, logErr: '', told: false, n: 60 };

  const ST = { none: ['لم يُحضَّر', 'n', '✕'], part: ['مكتمل جزئياً', 'p', '!'], done: ['مكتمل', 'd', '✓'], off: ['لا تدريب', 'o', '—'], wait: ['لم ينته موعده', 'w', '…'] };
  const chip = (k) => `<span class="at-c ${ST[k][1]}"><i aria-hidden="true">${ST[k][2]}</i>${ST[k][0]}</span>`;
  const cnt = (n, one, two, few, many) => (n === 1 ? one : n === 2 ? two : n >= 3 && n <= 10 ? `${n} ${few}` : `${n} ${many}`);
  const trn = (n) => cnt(n, 'متدرب واحد', 'متدربان', 'متدربين', 'متدرباً');
  const codeName = (c) => (!c ? 'غير محضر' : c === 'ح' ? 'حاضر' : c === 'غ' ? 'غائب' : c === 'س' ? 'مستأذن' : H.isLate(c) ? (H.lateMin(c) ? `متأخر ${H.lateMin(c)} د` : 'متأخر') : c === 'ث' ? 'استثناء' : c === 'ملغ' ? 'محاضرة ملغاة' : c);

  /* ---------- الاكتشاف ---------- */
  function info(sec, d) {
    const m = A.m, i = sec.dates.indexOf(d), t = today(), st = H.dateState(m, sec, i, t, nowMin()), c = st.cal;
    const act = sec.rows.filter((r) => H.isActive(m, sec, r)); let p = 0, a = 0;
    act.forEach((r) => { const x = H.code(m, sec.crn, r.id, d); if (x === 'ح' || x === 'ث') p++; else if (x === 'غ') a++; });
    const meets = c ? sec.meets.filter((x) => x.day === c.day).map((x) => H.toMin(x.start) + (+x.dur || 0)) : [], end = meets.length ? Math.max(...meets) : 1440;
    let k = 'off';
    if (c && !st.noted && act.length) k = !st.emp ? 'done' : c.serial > t || (c.serial === t && nowMin() < end) ? 'wait' : st.emp === act.length ? 'none' : 'part';
    return { crn: sec.crn, sec, d, c, n: act.length, p, a, miss: k === 'off' ? 0 : st.emp, o: act.length - p - a - st.emp, k, wd: sec.rows.length - act.length };
  }
  function rows(future) {
    const t = today(), out = [];
    (A.m ? A.m.sections : []).forEach((s) => s.dates.forEach((d) => { const c = A.m.calBy[d]; if (c && (future || c.serial <= t)) out.push(info(s, d)); }));
    return out.sort((x, y) => y.c.serial - x.c.serial || (x.sec.order || 0) - (y.sec.order || 0));
  }
  const mine = (r) => mayEdit(r.crn);
  const scope = (R) => (A.m && A.m.sections.some((s) => mayEdit(s.crn)) ? R.filter(mine) : R);
  const open = (R) => R.filter((r) => r.k === 'none' || r.k === 'part');
  /* يوم حُضّرت فيه بعض شعب المدرب دون بقيتها */
  const mixed = (R) => { const own = (c) => (A.raw.sections[c] || {}).trainer || '', done = new Set(R.filter((r) => r.k === 'done' && r.p + r.a + r.o > 0).map((r) => r.d + own(r.crn))); return (r) => done.has(r.d + own(r.crn)); };
  const summary = (L) => ({ days: new Set(L.filter((r) => r.k === 'none').map((r) => r.d)).size, secs: L.filter((r) => r.k === 'none').length, part: L.filter((r) => r.k === 'part').length, miss: L.reduce((n, r) => n + r.miss, 0) });

  /* ---------- البطاقات ---------- */
  const trainerOf = (crn) => { const o = secOwner(crn); return o ? A.raw.accounts[o].name : 'بلا مدرب'; };
  const dayTxt = (r) => `${r.c.day} ${r.d}هـ`;
  const bar = (r) => { const v = r.n ? Math.round(((r.n - r.miss) / r.n) * 100) : 0; return `<div class="at-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}" aria-label="نسبة اكتمال التحضير"><i class="${ST[r.k][1]}" style="width:${v}%"></i></div><small class="at-bt">اكتمل ${v}% (${r.n - r.miss} من ${r.n})</small>`; };
  const can1 = (r) => mine(r) && live() && !PAST() && !attLockWhy(r.crn);
  function card(r, mix) {
    const kv = (a, b) => `<div><dt>${a}</dt><dd>${b}</dd></div>`, b = `data-crn="${esc(r.crn)}" data-d="${esc(r.d)}"`;
    return `<article class="at-card ${ST[r.k][1]}"><header><b>${r.k === 'none' ? 'لم يُسجَّل أي تحضير' : 'التحضير غير مكتمل'}</b>${chip(r.k)}</header>
      <h3>${esc(r.sec.course)}، الشعبة ${esc(r.crn)}</h3><p>${esc(dayTxt(r))}، ${esc(r.c.week)}${mix ? '<br><span class="at-mix">حُضّرت شعب أخرى لك في هذا اليوم</span>' : ''}</p>
      <dl>${kv('إجمالي المتدربين', r.n)}${kv('الحاضرون', r.p)}${kv('الغائبون', r.a)}${r.o ? kv('متأخر أو مستأذن', r.o) : ''}${kv('غير المحضرين', `<b class="at-miss">${r.miss}</b>`)}</dl>${bar(r)}
      <footer>${can1(r) ? `<button class="btn p" data-act="at-open" ${b}>استكمال التحضير</button>${r.k === 'part' ? `<button class="btn" data-act="at-open" data-rest="1" ${b}>تحضير المتبقين فقط</button>` : ''}` : `<button class="btn" data-act="at-open" ${b}>عرض الكشف</button><small>${esc(mine(r) ? '' : trainerOf(r.crn))}</small>`}</footer></article>`;
  }
  const tiles = (s) => `<div class="at-k"><div class="n"><b>${s.days}</b><span>أيام فيها شعب لم تُحضَّر</span></div><div class="n"><b>${s.secs}</b><span>كشوف لم تُحضَّر</span></div><div class="p"><b>${s.part}</b><span>كشوف محضّرة جزئياً</span></div><div class="p"><b>${s.miss}</b><span>متدربون لم تُحدد حالتهم</span></div></div>`;

  /* قسم لوحة التحكم */
  function panel() {
    if (!A.m || !A.m.sections.length || PAST()) return '';
    const R = scope(rows()), L = open(R), mx = mixed(R);
    if (!L.length) return `<section class="panel at-pn ok" id="atPanel"><h2>تنبيهات التحضير غير المكتمل</h2><p class="sub">${chip('done')} كل المحاضرات المنتهية مكتملة التحضير.</p></section>`;
    return `<section class="panel at-pn" id="atPanel"><div class="row between"><h2 style="margin:0">تنبيهات التحضير غير المكتمل</h2><button class="lnk" data-act="at-go">عرض الكل (${L.length})</button></div>${tiles(summary(L))}<div class="at-g">${L.slice(0, 3).map((r) => card(r, r.k === 'none' && mx(r))).join('')}</div></section>`;
  }

  /* ---------- الصفحة ---------- */
  const TABS = [['due', 'التنبيهات'], ['rep', 'متابعة اليوم والشعبة'], ['hist', 'سجل التنبيهات'], ['log', 'سجل العمليات']];
  const opt = (v, t, cur) => `<option value="${esc(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(t)}</option>`;
  function filters(full) {
    const f = F.f, S = A.m.sections, T = window.HAADER_TERMS, weeks = [...new Set(A.m.cal.filter((c) => c.serial <= today()).map((c) => c.week))], courses = [...new Set(S.map((s) => s.course))];
    const ds = [...new Set(S.flatMap((s) => s.dates))].map((d) => A.m.calBy[d]).filter((c) => c && c.serial <= today() && (!f.week || c.week === f.week)).sort((a, b) => b.serial - a.serial);
    const sl = (k, l, o) => `<label>${l}<select data-change="at-f" data-k="${k}">${o}</select></label>`;
    let term = '';
    if (full && W && T && T.all) { const L = T.all().filter((t) => t.status !== 'future'), cur = (T.cur || {}).id, ys = [...new Set(L.map((t) => t.year))], y = (T.cur || {}).year; term = `<label>العام التدريبي<select data-change="at-year">${ys.map((x) => opt(x, x + 'هـ', y)).join('')}</select></label><label>الفصل التدريبي<select data-change="at-term">${L.filter((t) => t.year === y).map((t) => opt(t.id, t.name, cur)).join('')}</select></label>`; }
    return `<section class="panel at-f">${term}${sl('week', 'الأسبوع التدريبي', opt('', 'كل الأسابيع', f.week) + weeks.map((w) => opt(w, w, f.week)).join(''))}${sl('date', 'التاريخ', opt('', 'كل التواريخ', f.date) + ds.map((c) => opt(c.hijri, `${c.day} ${c.hijri}`, f.date)).join(''))}${sl('course', 'المقرر', opt('', 'كل المقررات', f.course) + courses.map((c) => opt(c, c, f.course)).join(''))}${sl('crn', 'الشعبة', opt('', 'كل الشعب', f.crn) + S.filter((s) => !f.course || s.course === f.course).map((s) => opt(s.crn, secLabel(s), f.crn)).join(''))}${full ? sl('state', 'حالة التحضير', [['open', 'غير المكتمل فقط'], ['', 'كل الحالات'], ['none', 'لم يُحضَّر'], ['part', 'مكتمل جزئياً'], ['done', 'مكتمل'], ['off', 'لا تدريب']].map(([v, t]) => opt(v, t, f.state)).join('')) : ''}<button class="btn s" data-act="at-fx">مسح التصفية</button></section>`;
  }
  const pass = (r, st) => { const f = F.f; return (!f.week || r.c.week === f.week) && (!f.date || r.d === f.date) && (!f.course || r.sec.course === f.course) && (!f.crn || r.crn === f.crn) && (!st || !f.state || (f.state === 'open' ? r.k === 'none' || r.k === 'part' : r.k === f.state)); };
  function report(R) {
    const L = R.filter((r) => pass(r, true)), many = new Set(A.m.sections.map((s) => secOwner(s.crn))).size > 1;
    return `${filters(true)}<section class="panel"><div class="row between"><h2 style="margin:0">${F.f.state === 'open' ? 'الأيام التي لم يكتمل تحضيرها' : 'حالة التحضير'} (${L.length})</h2><button class="btn s" data-act="at-x" ${L.length ? '' : 'disabled'}>تصدير Excel</button></div>
      ${L.length ? `<div class="tw"><table class="at-t"><thead><tr><th>التاريخ</th><th>الأسبوع</th><th>المقرر</th><th class="n">الشعبة</th>${many ? '<th>المدرب</th>' : ''}<th class="n">الإجمالي</th><th class="n">حاضر</th><th class="n">غائب</th><th class="n">متأخر أو مستأذن</th><th class="n">غير محضر</th><th>الحالة</th><th></th></tr></thead><tbody>${L.slice(0, F.n).map((r) => `<tr class="at-r ${ST[r.k][1]}" data-act="at-open" data-crn="${esc(r.crn)}" data-d="${esc(r.d)}"><td style="white-space:nowrap">${esc(dayTxt(r))}</td><td>${esc(r.c.week)}${r.k === 'off' && r.c.event ? `<br><small class="sub">${esc(r.c.event)}</small>` : ''}</td><td>${esc(r.sec.course)}</td><td class="n">${esc(r.crn)}</td>${many ? `<td>${esc(trainerOf(r.crn))}</td>` : ''}<td class="n">${r.n}</td><td class="n">${r.p}</td><td class="n">${r.a}</td><td class="n">${r.o}</td><td class="n"><b>${r.k === 'off' ? '—' : r.miss}</b></td><td>${chip(r.k)}</td><td class="n"><button class="btn s" data-act="at-open" data-crn="${esc(r.crn)}" data-d="${esc(r.d)}" ${r.k === 'off' ? 'disabled' : ''}>${['none', 'part'].includes(r.k) && can1(r) ? 'استكمال' : 'عرض'}</button></td></tr>`).join('')}</tbody></table></div>${L.length > F.n ? `<button class="btn" data-act="at-more">عرض المزيد (${L.length - F.n})</button>` : ''}` : '<p class="sub">لا توجد أيام بهذا الاختيار.</p>'}</section>`;
  }
  const AS = { open: ['مفتوح', 'p'], done: ['اكتمل', 'd'], void: ['أُلغي', 'o'] };
  function history() {
    if (!live()) return '<section class="panel"><p class="sub">سجل التنبيهات في الرابط الرسمي.</p></section>';
    if (F.alErr) return `<div class="gnote bad">${esc(F.alErr)} <button class="btn s" data-act="at-re">إعادة المحاولة</button></div>`;
    if (!F.al) { loadAlerts(); return '<div class="sub">جارٍ التحميل…</div>'; }
    const L = F.al.filter((x) => (!F.f.week || x.week === F.f.week) && (!F.f.date || x.date_h === F.f.date) && (!F.f.course || x.course === F.f.course) && (!F.f.crn || x.crn === F.f.crn));
    return `${filters(false)}<section class="panel"><h2>سجل التنبيهات (${L.length})</h2>${L.length ? `<div class="tw"><table class="at-t"><thead><tr><th>اليوم التدريبي</th><th>المقرر</th><th class="n">الشعبة</th><th>آخر حالة قبل الإغلاق</th><th class="n">غير محضر</th><th>اكتُشف</th><th>التنبيه</th><th>الإغلاق</th></tr></thead><tbody>${L.map((x) => `<tr><td>${esc(x.day || '')} ${esc(x.date_h)}هـ<br><small class="sub">${esc(x.week || '')}</small></td><td>${esc(x.course || '')}</td><td class="n">${esc(x.crn)}</td><td>${chip(x.state)}</td><td class="n">${x.status === 'open' ? x.n_miss : 0}</td><td>${esc(fmt(x.first_at))}${x.reopened ? `<br><small class="sub">أُعيد فتحه ${x.reopened}</small>` : ''}</td><td><span class="at-c ${AS[x.status][1]}">${AS[x.status][0]}</span></td><td>${x.closed_at ? `${esc(x.closed_why || '')}<br><small class="sub">${esc([x.closed_by, fmt(x.closed_at)].filter(Boolean).join('، '))}</small>` : '—'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="sub">لا توجد تنبيهات مسجلة.</p>'}</section>`;
  }
  const KIND = { all_p: 'تحضير الجميع حاضر', all_a: 'تسجيل الجميع غائب', sel: 'تحضير المحددين', one: 'تحضير فردي', edit: 'تعديل حالة مسجلة' };
  const RS = { ok: ['حُفظ وتم التحقق', 'd'], partial: ['حُفظ جزئياً', 'p'], fail: ['لم يُحفظ', 'n'], running: ['لم يكتمل التحقق', 'p'] };
  const RL = { saved: ['حُفظ وتم التحقق', 'd'], same: ['مسجل بالحالة نفسها', 'd'], kept: ['مسجل من قبل، لم يتغير', 'p'], changed: ['تغيّرت حالته أثناء عملك، لم تُستبدل', 'p'], locked: ['حالة محمية لا تُعدَّل من هنا', 'o'], lost: ['لم يُحفظ', 'n'], inactive: ['منسحب', 'o'], unknown: ['ليس في هذه الشعبة', 'n'], bad: ['حالة غير مقبولة', 'n'] };
  const lines = (g) => `<div class="tw"><table class="at-t"><thead><tr><th>المتدرب</th><th class="n">الرقم التدريبي</th><th class="n">قبل</th><th class="n">المطلوب</th><th class="n">المحفوظ الآن</th><th>النتيجة</th></tr></thead><tbody>${(g.lines || []).map((l) => `<tr><td>${esc(l.name)}</td><td class="n">${esc(l.id)}</td><td class="n">${esc(codeName(l.old))}</td><td class="n">${esc(codeName(l.new))}</td><td class="n">${l.now === undefined ? '—' : esc(codeName(l.now))}</td><td><span class="at-c ${(RL[l.res] || ['', 'o'])[1]}">${(RL[l.res] || [l.res])[0]}</span></td></tr>`).join('')}</tbody></table></div>`;
  function logTab() {
    if (!live()) return '<section class="panel"><p class="sub">سجل العمليات في الرابط الرسمي.</p></section>';
    if (F.logErr) return `<div class="gnote bad">${esc(F.logErr)} <button class="btn s" data-act="at-re">إعادة المحاولة</button></div>`;
    if (!F.log) { loadLog(); return '<div class="sub">جارٍ التحميل…</div>'; }
    const L = F.log.filter((x) => (!F.f.week || x.week === F.f.week) && (!F.f.date || x.date_h === F.f.date) && (!F.f.course || x.course === F.f.course) && (!F.f.crn || x.crn === F.f.crn));
    return `${filters(false)}<section class="panel"><h2>سجل العمليات (${L.length})</h2><p class="sub">عمليات هذه الصفحة. التحضير من الكشف اليومي في «سجل العمليات» العام.</p>${L.length ? `<div class="tw"><table class="at-t"><thead><tr><th>الوقت</th><th>المدرب</th><th>اليوم التدريبي</th><th>المقرر والشعبة</th><th>العملية</th><th class="n">حُفظ</th><th class="n">لم يتغير</th><th>النتيجة</th><th></th></tr></thead><tbody>${L.map((x) => `<tr><td>${esc(fmt(x.at))}</td><td>${esc(x.by_name || '')}</td><td>${esc(x.date_h)}هـ<br><small class="sub">${esc(x.week || '')}</small></td><td>${esc(x.course || '')}<br><small class="sub">${esc(x.crn)}</small></td><td>${esc(KIND[x.kind] || x.kind)}</td><td class="n">${x.n_saved}</td><td class="n">${x.n_kept}</td><td><span class="at-c ${RS[x.status][1]}">${RS[x.status][0]}</span></td><td class="n"><button class="btn s" data-act="at-det" data-id="${esc(x.id)}">التفاصيل</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="sub">لا توجد عمليات بعد.</p>'}</section>`;
  }
  VIEWS.attdue = () => {
    if (!A.m || !A.m.sections.length) return emptyState();
    if (F.fill) return fillView();
    const R = rows(), all = scope(R), L = open(all), mx = mixed(all);
    const head = gHead('التحضير غير المكتمل', 'المحاضرات المنتهية التي لم يُسجَّل تحضيرها أو لم يكتمل، من جدول كل شعبة والتقويم التدريبي. الإجازات والأيام غير التدريبية لا تظهر.');
    const tabs = `<div class="tabs" role="tablist">${TABS.map(([k, t]) => `<button class="tab ${F.tab === k ? 'on' : ''}" role="tab" aria-selected="${F.tab === k}" data-act="at-tab" data-k="${k}">${t}</button>`).join('')}</div>`;
    let body;
    if (F.tab === 'rep') body = report(R);
    else if (F.tab === 'hist') body = history();
    else if (F.tab === 'log') body = logTab();
    else { const S = L.filter((r) => pass(r)); body = `${tiles(summary(L))}${L.length ? filters(false) : ''}${S.length ? `<div class="at-g">${S.map((r) => card(r, r.k === 'none' && mx(r))).join('')}</div>` : `<section class="panel empty"><h2>${L.length ? 'لا تنبيهات بهذه التصفية' : 'كل المحاضرات المنتهية مكتملة التحضير'}</h2></section>`}`; }
    return head + tabs + body;
  };

  /* ---------- صفحة الاستكمال ---------- */
  const norm = (t) => String(t || '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[ً-ْـ]/g, '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
  const PROT = new Set(['سحب', 'أعيد من الحرمان', 'ث', 'ملغ']);
  const editWhy = (r) => (r.c.serial < today() && !can('past') ? 'تعديل حالة مسجلة في يوم سابق يحتاج صلاحية «تعديل الأيام السابقة» من مسؤول المنصة' : '');
  function people(r) {
    const act = r.sec.rows.filter((x) => H.isActive(A.m, r.sec, x)).map((x) => ({ id: x.id, name: x.name, c: H.code(A.m, r.crn, x.id, r.d) }));
    const q = norm(F.q), show = act.filter((x) => (F.all || !x.c || (F.res && F.res.ids && F.res.ids.has(x.id))) && (!q || norm(x.name).includes(q) || x.id.includes(q)));
    return { act, show };
  }
  function fillView() {
    const sec = A.m.secBy[F.fill.crn]; if (!sec || !sec.dates.includes(F.fill.d)) { F.fill = null; return VIEWS.attdue(); }
    const r = info(sec, F.fill.d), ed = can1(r) && r.k !== 'off' && r.c.serial <= today(), { act, show } = people(r), why = editWhy(r), busy = !!F.busy, sel = [...F.sel].filter((id) => act.some((x) => x.id === id));
    const part = r.miss && r.miss < r.n, N = F.over ? act.filter((x) => !PROT.has(x.c)).length : r.miss, kv = (a, b, c) => `<div class="${c || ''}"><b>${b}</b><span>${a}</span></div>`;
    const st = (x) => (F.busy && F.busy.has(x.id) ? '<span class="at-c w">جارٍ الحفظ…</span>' : `<span class="at-c ${!x.c ? 'n' : x.c === 'ح' || x.c === 'ث' ? 'd' : x.c === 'غ' ? 'a' : 'o'}">${esc(codeName(x.c))}</span>`);
    const two = (x) => `<button class="btn s at-h" data-act="at-one" data-id="${esc(x.id)}" data-c="ح" ${busy ? 'disabled' : ''} aria-label="حاضر: ${esc(x.name)}">حاضر</button><button class="btn s at-a" data-act="at-one" data-id="${esc(x.id)}" data-c="غ" ${busy ? 'disabled' : ''} aria-label="غائب: ${esc(x.name)}">غائب</button>`;
    const acts = (x) => (!ed ? '' : !x.c ? two(x) : PROT.has(x.c) ? '<small class="sub">حالة محمية</small>' : `<button class="btn s" data-act="at-edit" data-id="${esc(x.id)}" ${why || busy ? 'disabled' : ''} ${why ? `title="${esc(why)}"` : ''}>تعديل</button>`);
    return `<div class="head"><div><h1>استكمال التحضير</h1><div class="sub">${esc(r.sec.course)}، الشعبة ${esc(r.crn)}، ${esc(dayTxt(r))}، ${esc(r.c.week)}</div></div><div class="row"><button class="btn" data-act="at-roll" data-crn="${esc(r.crn)}" data-d="${esc(r.d)}">الكشف اليومي</button><button class="btn" data-act="at-back">رجوع إلى التنبيهات</button></div></div>
    ${resBox()}
    <section class="panel at-top"><div class="row between"><h2 style="margin:0">حالة التحضير</h2>${chip(r.k)}</div><div class="at-k">${kv('إجمالي المتدربين', r.n)}${kv('الحاضرون', r.p, 'd')}${kv('الغائبون', r.a, 'a')}${r.o ? kv('متأخر أو مستأذن', r.o) : ''}${kv('غير المحضرين', r.miss, r.miss ? 'n' : '')}</div>${bar(r)}${r.wd ? `<br><small class="at-bt">لا يدخل في العدد ${trn(r.wd)} منسحب.</small>` : ''}</section>
    ${ed && (r.miss || F.over) ? `<section class="panel at-bulk"><h2>${part ? 'تحضير المتبقين' : 'تحضير الجميع'}</h2><p>${F.over ? `يشمل الحالات المسجلة أيضاً: <b>${trn(N)}</b>. ستظهر لك الحالات التي ستتغير قبل الحفظ.` : `يُطبَّق على غير المحضرين فقط: <b>${trn(N)}</b>. الحالات المسجلة لا تتغير.`}</p>
      <div class="at-big"><button class="btn at-h" data-act="at-all" data-c="ح" ${busy || !N ? 'disabled' : ''}>${part && !F.over ? 'تحضير المتبقين حاضر' : 'تحضير الجميع حاضر'}<small>${N}</small></button><button class="btn at-a" data-act="at-all" data-c="غ" ${busy || !N ? 'disabled' : ''}>${part && !F.over ? 'تسجيل المتبقين غائب' : 'تسجيل الجميع غائب'}<small>${N}</small></button><button class="btn" data-act="at-man">تحديد الحالات يدوياً</button></div>
      ${r.n - r.miss ? `<label class="at-ov"><input type="checkbox" data-change="at-over" ${F.over ? 'checked' : ''} ${why ? 'disabled' : ''}> تعديل الحالات المسجلة أيضاً${why ? `<small>${esc(why)}</small>` : '<small>اتركه دون اختيار ليبقى المسجل كما هو</small>'}</label>` : ''}</section>` : ''}
    ${!ed ? `<div class="gnote info">${esc(r.k === 'off' ? `لا تدريب في هذا اليوم${r.c.event ? ': ' + r.c.event : ''}.` : PAST() ? 'تستعرض فصلاً سابقاً للقراءة فقط.' : !mine(r) ? notMine(r.crn) : attLockWhy(r.crn) ? attLockWhy(r.crn) + '.' : !live() ? 'الاستكمال من الرابط الرسمي، أو من نسخة Claude بحساب صاحب المنصة.' : 'لم يحن هذا اليوم بعد.')}</div>` : ''}
    <section class="panel" id="atList"><div class="row between at-lh"><div class="tabs"><button class="tab ${F.all ? '' : 'on'}" data-act="at-show" data-v="0">غير المحضرين (${r.miss})</button><button class="tab ${F.all ? 'on' : ''}" data-act="at-show" data-v="1">الكل (${r.n})</button></div><input type="search" id="atQ" data-at-q placeholder="بحث بالاسم أو الرقم التدريبي" aria-label="بحث عن متدرب بالاسم أو الرقم التدريبي" value="${esc(F.q)}"></div>
      ${ed ? `<div class="at-selb ${sel.length ? 'on' : ''}"><label><input type="checkbox" data-change="at-selall" ${show.some((x) => !x.c) && show.filter((x) => !x.c).every((x) => F.sel.has(x.id)) ? 'checked' : ''} ${show.some((x) => !x.c) ? '' : 'disabled'}> تحديد كل غير المحضرين المعروضين</label>${sel.length ? `<span><b>المحددون: ${sel.length}</b><button class="btn s at-h" data-act="at-sel" data-c="ح" ${busy ? 'disabled' : ''}>تحضيرهم حاضر</button><button class="btn s at-a" data-act="at-sel" data-c="غ" ${busy ? 'disabled' : ''}>تسجيلهم غائبين</button></span>` : ''}</div>` : ''}
      ${show.length ? `<div class="at-l" role="table" aria-label="المتدربون"><div class="at-lr h" role="row"><span></span><span role="columnheader">اسم المتدرب</span><span role="columnheader">الرقم التدريبي</span><span role="columnheader">حالة التحضير</span><span role="columnheader">الإجراء</span></div>${show.map((x) => `<div class="at-lr" role="row"><span>${ed && !x.c ? `<input type="checkbox" data-change="at-pick" data-id="${esc(x.id)}" ${F.sel.has(x.id) ? 'checked' : ''} aria-label="تحديد ${esc(x.name)}">` : ''}</span><b role="cell">${esc(x.name)}</b><span role="cell" class="at-id">${esc(x.id)}</span><span role="cell">${st(x)}</span><span role="cell" class="at-ac">${acts(x)}</span></div>`).join('')}</div>` : `<p class="sub">${F.q ? 'لا نتيجة لهذا البحث.' : r.miss ? '' : 'سُجلت حالة كل المتدربين.'}</p>`}</section>`;
  }
  /* نتيجة آخر عملية: من القراءة بعد الحفظ */
  function resBox() {
    const g = F.res; if (!g || !F.fill || g.crn !== F.fill.crn || g.d !== F.fill.d) return '';
    if (g.err) return `<div class="at-res n" role="alert"><div><b>لم يُحفظ التحضير</b><p>${esc(g.err)}</p></div><button class="btn s" data-act="at-resx">إغلاق</button></div>`;
    const n = g.n_saved, oth = (g.lines || []).filter((l) => !['saved', 'same'].includes(l.res));
    return `<div class="at-res ${RS[g.status][1]}" role="status"><div><b>${g.status === 'ok' ? `حُفظ تحضير ${trn(n)} وتم التحقق منه` : g.status === 'partial' ? `حُفظ ${trn(n)}، وبقي ${oth.length}` : 'لم يُحفظ أي تغيير'}</b><p>أُعيدت قراءة الكشف من قاعدة البيانات: ${g.day ? `غير المحضرين الآن ${g.day.n_miss} من ${g.day.n_all}` : ''}. ${esc(KIND[g.kind] || '')}، ${esc(fmt(g.done_at))}.</p>${oth.length ? `<details open><summary>لم يتغير (${oth.length})</summary>${lines({ lines: oth })}</details>` : ''}</div><button class="btn s" data-act="at-resx">إغلاق</button></div>`;
  }

  /* ---------- الحفظ ---------- */
  async function drain() { for (let i = 0; i < 60 && (Q.length || qBusy); i++) await new Promise((r) => setTimeout(r, 150)); if (Q.length || qBusy) throw new Error('تعديلات سابقة لم تُحفظ بعد. تحقق من الاتصال ثم أعد المحاولة.'); }
  /* انقطاع عابر: يُعاد الطلب نفسه برقمه، والخادم لا ينفذه مرتين */
  async function twice(fn) { try { return await fn(); } catch (e) { if (e && e.status === 0) { await new Promise((r) => setTimeout(r, 1500)); return fn(); } throw e; } }
  async function save(crn, d, set, kind, over, seen) {
    if (F.busy) return null; const ids = Object.keys(set); if (!ids.length) return null;
    const id = uid(); F.busy = new Set(ids); F.res = null; saved('جارٍ الحفظ…'); render(true); let g = null, sent = false;
    try {
      await drain(); sent = true;
      await twice(() => SRV('att_save', { p_id: id, p_crn: crn, p_date: d, p_set: set, p_kind: kind, p_over: !!over, p_seen: seen || {} }));
      g = await twice(() => SRV('att_verify', { p_id: id }));
      g.d = d; g.ids = new Set(ids);
      const k = H.dk(d), M = A.raw.marks[crn] || (A.raw.marks[crn] = { m: {} }); M.m = M.m || {};
      Object.entries(g.codes || {}).forEach(([t, c]) => { if (c || (M.m[t] || {})[k]) { M.m[t] = M.m[t] || {}; M.m[t][k] = c; } });
      saved(g.status === 'ok' ? 'كل التعديلات محفوظة' : 'راجع نتيجة الحفظ');
    } catch (e) { g = { crn, d, err: errMsg(e, sent ? 'انقطع الاتصال قبل التحقق من الحفظ. أعد المحاولة؛ ما حُفظ لن يُكرر ولن يتغير.' : 'تعذر الاتصال.') }; saved('تعذر الحفظ'); }
    F.busy = null; F.res = g; F.log = null; ids.forEach((x) => F.sel.delete(x)); if (!g.err) { F.over = false; F.alAt = 0; F.al = null; }
    rebuild(); render(true);
    if (W) ['marks', 'meta'].forEach((c) => W.bump(c)); else if (window.HAADER_MIRROR && window.HAADER_MIRROR.pull) setTimeout(() => window.HAADER_MIRROR.pull(false), 300);
    const b = document.querySelector('.at-res'); if (b) b.scrollIntoView({ block: 'nearest' });
    if (g.err) toast('لم يُحفظ التحضير. راجع السبب أعلى الصفحة.');
    return g;
  }
  /* التأكيد قبل كل تحضير جماعي */
  let ask = null;
  function confirm(crn, d, code, ids, kind, over) {
    const r = info(A.m.secBy[crn], d), cur = (id) => H.code(A.m, crn, id, d), chg = ids.filter((id) => cur(id) && cur(id) !== code), fresh = ids.filter((id) => !cur(id)), nm = (id) => (r.sec.rows.find((x) => x.id === id) || {}).name || '';
    const set = {}, seen = {}; fresh.concat(chg).forEach((id) => { set[id] = code; if (cur(id)) seen[id] = cur(id); });
    if (!Object.keys(set).length) { toast('لا يوجد متدربون يشملهم هذا التحضير.'); return; }
    ask = { crn, d, set, kind, over: over && chg.length > 0, seen };
    modal(`<h2>${code === 'ح' ? 'تأكيد التحضير: حاضر' : 'تأكيد التحضير: غائب'}</h2><table class="kv"><tbody><tr><th>التاريخ</th><td>${esc(dayTxt(r))}، ${esc(r.c.week)}</td></tr><tr><th>المقرر</th><td>${esc(r.sec.course)}</td></tr><tr><th>الشعبة</th><td>${esc(crn)}</td></tr><tr><th>المتدربون المستهدفون</th><td><b>${fresh.length + chg.length}</b>${chg.length ? ` (${fresh.length} غير محضر، و${chg.length} حالته مسجلة)` : ' غير محضر'}</td></tr><tr><th>الحالة التي ستُسجَّل</th><td><span class="at-c ${code === 'ح' ? 'd' : 'a'}">${codeName(code)}</span></td></tr></tbody></table>
      ${chg.length ? `<div class="gnote bad"><b>ستتغير حالات مسجلة من قبل:</b><ul class="at-chg">${chg.map((id) => `<li>${esc(nm(id))}: من ${esc(codeName(cur(id)))} إلى ${codeName(code)}</li>`).join('')}</ul></div><label class="at-ov"><input type="checkbox" id="atSure"> أوافق على تغيير هذه الحالات</label>` : '<div class="gnote info">الحالات المسجلة من قبل لن تتغير.</div>'}
      <div class="row"><button class="btn p" data-act="at-yes">حفظ التحضير</button><button class="btn" data-act="modal-close">رجوع</button></div>`);
  }
  ACT['at-yes'] = () => { if (!ask) return; if (ask.over && !($('#atSure') || {}).checked) { toast('أكّد موافقتك على تغيير الحالات المسجلة أولاً.'); return; } const a = ask; ask = null; closeModal(); return save(a.crn, a.d, a.set, a.kind, a.over, a.seen).then((g) => { if (g && !g.err && A.view !== 'attdue') toast(`${RS[g.status][0]}: ${trn(g.n_saved)}.`); }); };
  ACT['at-all'] = (e) => { const { crn, d } = F.fill, act = A.m.secBy[crn].rows.filter((x) => H.isActive(A.m, A.m.secBy[crn], x)), c = (x) => H.code(A.m, crn, x.id, d); confirm(crn, d, e.dataset.c, act.filter((x) => !c(x) || (F.over && !PROT.has(c(x)))).map((x) => x.id), e.dataset.c === 'ح' ? 'all_p' : 'all_a', F.over); };
  ACT['at-sel'] = (e) => { const { crn, d } = F.fill; confirm(crn, d, e.dataset.c, [...F.sel].filter((id) => !H.code(A.m, crn, id, d)), 'sel', false); };
  ACT['at-one'] = (e) => save(F.fill.crn, F.fill.d, { [e.dataset.id]: e.dataset.c }, 'one', false);
  ACT['at-edit'] = (e) => {
    const { crn, d } = F.fill, id = e.dataset.id, sec = A.m.secBy[crn], x = sec.rows.find((y) => y.id === id), c = H.code(A.m, crn, id, d);
    modal(`<h2>تعديل حالة مسجلة</h2><div class="sub">${esc(x.name)}، ${esc(id)}</div><p>الحالة المسجلة في ${esc(d)}هـ: <b>${esc(codeName(c))}</b>. اختر الحالة الجديدة. تُحفظ الحالة السابقة في السجل.</p><div class="row">${c === 'ح' ? '' : `<button class="btn at-h" data-act="at-edit-ok" data-id="${esc(id)}" data-c="ح" data-o="${esc(c)}">تغييرها إلى حاضر</button>`}${c === 'غ' ? '' : `<button class="btn at-a" data-act="at-edit-ok" data-id="${esc(id)}" data-c="غ" data-o="${esc(c)}">تغييرها إلى غائب</button>`}<button class="btn" data-act="modal-close">رجوع</button></div>`);
  };
  ACT['at-edit-ok'] = (e) => { const { id, c, o } = e.dataset; closeModal(); return save(F.fill.crn, F.fill.d, { [id]: c }, 'edit', true, { [id]: o }); };
  ACT['at-open'] = (e) => { F.fill = { crn: e.dataset.crn, d: e.dataset.d }; const r = info(A.m.secBy[F.fill.crn], F.fill.d); F.res = null; F.q = ''; F.sel = new Set(); F.over = false; F.all = !r.miss; go('attdue'); if (e.dataset.rest) setTimeout(() => { const b = document.querySelector('.at-bulk'); if (b) b.scrollIntoView({ block: 'center' }); }, 60); };
  ACT['at-back'] = () => { F.fill = null; F.res = null; go('attdue'); };
  ACT['at-go'] = () => { F.fill = null; F.tab = 'due'; go('attdue'); };
  ACT['at-resx'] = () => { F.res = null; render(true); };
  ACT['at-roll'] = (e) => { A.crn = e.dataset.crn; A.date = e.dataset.d; A.mode = 'day'; go('roll'); };
  ACT['at-tab'] = (e) => { F.tab = e.dataset.k; if (F.tab === 'log') F.log = null; if (F.tab === 'hist') F.al = null; render(true); };
  ACT['at-more'] = () => { F.n += 100; render(true); };
  ACT['at-fx'] = () => { F.f = { week: '', date: '', course: '', crn: '', state: F.f.state }; render(true); };
  ACT['at-show'] = (e) => { F.all = e.dataset.v === '1'; if (F.res) F.res.ids = null; render(true); };
  ACT['at-man'] = () => { F.all = false; render(true); const l = $('#atList'); if (l) { l.scrollIntoView({ block: 'start', behavior: 'smooth' }); const b = l.querySelector('.at-ac .btn'); if (b) b.focus({ preventScroll: true }); } };
  ACT['at-re'] = () => { F.alErr = ''; F.logErr = ''; F.al = null; F.log = null; render(true); };
  ACT['at-det'] = (e) => { const g = (F.log || []).find((x) => x.id === e.dataset.id); if (g) modal(`<h2>تفاصيل العملية</h2><table class="kv"><tbody><tr><th>المدرب</th><td>${esc(g.by_name || '')}</td></tr><tr><th>الوقت</th><td>${esc(fmt(g.at))}</td></tr><tr><th>اليوم التدريبي</th><td>${esc(g.date_h)}هـ، ${esc(g.week || '')}</td></tr><tr><th>المقرر والشعبة</th><td>${esc(g.course || '')}، ${esc(g.crn)}</td></tr><tr><th>العملية</th><td>${esc(KIND[g.kind] || '')}</td></tr><tr><th>رقم العملية</th><td dir="ltr" style="text-align:right">${esc(g.id)}</td></tr></tbody></table>${lines(g)}<div class="row"><button class="btn" data-act="modal-close">إغلاق</button></div>`, 'wide'); };
  ACT['at-x'] = () => { const L = rows().filter((r) => pass(r, true)); window.HAADER_XL([['متابعة التحضير', [['التاريخ', 'اليوم', 'الأسبوع', 'المقرر', 'الشعبة', 'المدرب', 'إجمالي المتدربين', 'الحاضرون', 'الغائبون', 'متأخر أو مستأذن', 'غير المحضرين', 'حالة التحضير', 'المناسبة']].concat(L.map((r) => [r.d, r.c.day, r.c.week, r.sec.course, r.crn, trainerOf(r.crn), r.n, r.p, r.a, r.o, r.miss, ST[r.k][0], r.c.event || '']))]], 'متابعة التحضير.xlsx'); };
  CHG['at-f'] = (el) => { F.f[el.dataset.k] = el.value; if (el.dataset.k === 'week') F.f.date = ''; if (el.dataset.k === 'course') F.f.crn = ''; F.n = 60; el.blur(); render(true); };
  CHG['at-year'] = (el) => { const L = window.HAADER_TERMS.all().filter((t) => t.year === el.value && t.status !== 'future'); if (L[0]) CHG['term-pick']({ value: L[0].id }); };
  CHG['at-term'] = (el) => CHG['term-pick']({ value: el.value });
  CHG['at-over'] = (el) => { F.over = el.checked; el.blur(); render(true); };
  CHG['at-pick'] = (el) => { if (el.checked) F.sel.add(el.dataset.id); else F.sel.delete(el.dataset.id); el.blur(); render(true); };
  CHG['at-selall'] = (el) => { const r = info(A.m.secBy[F.fill.crn], F.fill.d), L = people(r).show.filter((x) => !x.c); L.forEach((x) => { if (el.checked) F.sel.add(x.id); else F.sel.delete(x.id); }); el.blur(); render(true); };
  document.addEventListener('input', (ev) => { const q = ev.target; if (!q.matches || !q.matches('[data-at-q]')) return; F.q = q.value; clearTimeout(F.qt); F.qt = setTimeout(() => { const p = q.selectionStart; A.dirty = false; render(true); const n = $('#atQ'); if (n) { n.focus({ preventScroll: true }); try { n.setSelectionRange(p, p); } catch (e) { /* */ } } }, 180); });
  ['at-open', 'at-back', 'at-go', 'at-resx', 'at-roll', 'at-tab', 'at-more', 'at-fx', 'at-show', 'at-re', 'at-det', 'at-x'].forEach((k) => VIEW_ACTS.add(k));
  ['at-f', 'at-year', 'at-term'].forEach((k) => VIEW_CHG.add(k));

  /* التعبئة من الكشف اليومي: التأكيد والفحص والتحقق نفسها. دون اتصال بالخادم تبقى الطريقة السابقة */
  const fill0 = ACT.fill, abs0 = ACT['fill-absent'];
  const fromRoll = (c, base) => function (e) { const sec = A.m.secBy[A.crn], d = A.date; if (!live() || PAST()) return base.call(this, e); if (lockWhy(sec, d, '')) return; const L = sec.rows.filter((r) => H.isActive(A.m, sec, r) && !H.code(A.m, A.crn, r.id, d)); if (!L.length) { toast('لا يوجد متدربون دون تسجيل في هذه المحاضرة.'); return; } confirm(A.crn, d, c, L.map((r) => r.id), c === 'ح' ? 'all_p' : 'all_a', false); };
  ACT.fill = fromRoll('ح', fill0); ACT['fill-absent'] = fromRoll('غ', abs0);

  /* ---------- التنبيهات ---------- */
  async function loadAlerts() {
    if (F.alBusy || !live() || !A.me) return; F.alBusy = true;
    try { const j = await SRV('att_alerts', PAST() ? { p_term: W.termView } : {}); F.al = j.rows || []; F.alErr = ''; } catch (e) { F.alErr = errMsg(e, 'تعذر تحميل سجل التنبيهات.'); }
    F.alBusy = false; F.alAt = Date.now(); if (A.view === 'attdue' && F.tab === 'hist') render(true);
    /* إشعار واحد لكل تنبيه جديد: ما عُرض على مدرب الشعبة لا يتكرر إلا إن أُعيد فتحه */
    if (PAST() || !F.al) return; const N = F.al.filter((x) => x.status === 'open' && !x.seen_at && x.may);
    if (N.length) { toast(N.length === 1 ? `لم يكتمل تحضير الشعبة ${N[0].crn} في ${N[0].date_h}هـ.` : `${cnt(N.length, 'كشف واحد', 'كشفان', 'كشوف', 'كشفاً')} لم يكتمل تحضيرها. راجع «التحضير غير المكتمل».`); SRV('att_seen', { p_keys: N.map((x) => x.crn + '|' + x.date_h) }).catch(() => { /* يُعاد في المرة القادمة */ }); }
  }
  async function loadLog() { if (F.logBusy) return; F.logBusy = true; try { F.log = await SRV('att_log_list', { p: PAST() ? { term: W.termView } : {} }); F.logErr = ''; } catch (e) { F.logErr = errMsg(e, 'تعذر تحميل السجل.'); } F.logBusy = false; if (A.view === 'attdue' && F.tab === 'log') render(true); }
  const inbox0 = hInbox;
  hInbox = function () {
    const out = inbox0.apply(this, arguments);
    try { if (A.m && !PAST()) { const t = today(), L = open(rows()).filter((r) => r.c.serial < t && mayEdit(r.crn) && !attLockWhy(r.crn)), n = L.filter((r) => r.k === 'none').length, p = L.length - n;
      if (n) out.unshift({ p: 1, kind: 'تحضير', text: n === 1 ? 'محاضرة سابقة لم يُسجَّل تحضيرها' : `${cnt(n, '', 'محاضرتان سابقتان', 'محاضرات سابقة', 'محاضرة سابقة')} لم يُسجَّل تحضيرها`, view: 'attdue' });
      if (p) out.push({ p: 2, kind: 'تحضير', text: p === 1 ? 'محاضرة سابقة ينقصها تحضير بعض المتدربين' : `${cnt(p, '', 'محاضرتان سابقتان', 'محاضرات سابقة', 'محاضرة سابقة')} ينقصها تحضير بعض المتدربين`, view: 'attdue' }); } } catch (e) { /* لا يمنع بقية الإشعارات */ }
    return out;
  };
  NAV.forEach(([, L]) => { const i = L.findIndex((x) => x[0] === 'roll'); if (i >= 0 && !L.some((x) => x[0] === 'attdue')) L.splice(i + 1, 0, ['attdue', 'التحضير غير المكتمل']); });
  HICON.attdue = 'M4 6.5h10M4 12h7M4 17.5h6M17 21a5 5 0 100-10 5 5 0 000 10zm0-7.5V16l1.5 1';
  NAV_BADGE.attdue = () => (PAST() ? 0 : open(scope(rows())).length);

  const base = render;
  render = function () {
    const r = base.apply(this, arguments);
    try {
      if (A.me && A.m && A.fresh) {
        const main = $('#main'), head = main && main.querySelector('.head');
        if (A.view === 'home' && head && !document.getElementById('atPanel')) head.insertAdjacentHTML('afterend', panel());
        if (A.view !== 'attdue') { F.fill = null; F.res = null; }
        if (live() && !document.hidden && !F.alBusy && Date.now() - F.alAt > 10 * 60000) loadAlerts();
      }
    } catch (e) { /* العرض أولاً */ }
    return r;
  };
  window.HAADER_ATT = { rows, open, info, F, save };
})();
