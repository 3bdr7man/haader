/* ====================================================================
   استعادة حسابات المتدربين (النسختان)
   - الطلبات: من صفحة الدخول، أو يسجلها المدرب. لكل طلب سبب وطريقة تحقق وإجراء وحالة وتاريخ معالجة.
   - البحث عن حساب: بالرقم التدريبي أو الاسم أو البريد أو الجوال، ببيانات غير حساسة.
   - الإجراء: رابط لمرة واحدة إلى البريد، أو كلمة مؤقتة محددة المدة تظهر مرة واحدة ولا تُحفظ في ملف، أو إغلاق.
   - معالجة جماعية لقائمة محددة: مراجعة بالأسماء، ثم إجراء مستقل لكل حساب، ثم تحقق من الحفظ.
   المدرب لمتدربي شعبه، والمسؤول للكل، ورئيس القسم للاطلاع. الفحص كله على الخادم (supabase/29_acct.sql).
   ==================================================================== */
if (document.getElementById('shell')) (() => {
  const W = window.HAADER_WEB || null, MIR = () => !!(window.HAADER_MIRROR && window.HAADER_MIRROR.rpc && A.rpcOn && A.rpcOn());
  const PAST = !!(W && W.termView), RPC = (fn, a) => (W ? W.rpc(fn, a || {}) : window.HAADER_MIRROR.rpc(fn, a || {}));
  const live = () => !!(A.me && !isViewer() && !PAST && (W || MIR())), mine = () => !!A.asTrainer;
  const SITE = () => (W ? location.origin + location.pathname : 'https://3bdr7man.github.io/haader/');
  const tm = (iso) => { if (!iso) return '—'; try { return new Date(iso).toLocaleString('ar-SA-u-nu-latn-ca-gregory', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh' }); } catch (e) { return String(iso); } };
  const errMsg = (e, d) => (e && e.message && /[؀-ۿ]/.test(e.message) ? e.message : d);
  const S = { d: null, err: '', busy: false, at: 0, told: false, tab: 'req', f: { q: '', crn: '', st: 'open' }, pick: new Set(), acc: { q: '', f: '', r: null, busy: false, err: '', n: 0 }, log: null, logErr: '', cur: null, bulk: null };
  const ST = { new: ['جديد', 'warn'], work: ['قيد المعالجة', 'info'], stuck: ['متعثر', 'bad'], done: ['مكتمل', 'ok'], closed: ['مغلق', 'mute'] };
  const ISSUE = { forgot: 'نسي كلمة المرور', wrong: 'لا تُقبل كلمة المرور', temp: 'الكلمة المؤقتة لا تعمل', noacct: 'لم يستلم كلمة مرور', link: 'الرابط لا يعمل أو لم يصله', disabled: 'الحساب معطّل', other: 'أخرى' };
  const HOW = { mail: 'الرابط يُرسل إلى بريده المسجل وحده', id: 'حضورياً بإثبات الهوية أو بطاقة المتدرب', known: 'حضورياً وأعرفه شخصياً', phone: 'اتصال ومطابقة بيانات', recovery: 'رمز الاستعادة الخاص به' };
  const METH = { link: 'رابط استعادة', temp: 'كلمة مؤقتة', recovery: 'استعادة ذاتية برمزه' };
  const ASK = { trainee: 'متدرب', trainer: 'مدرب', head: 'رئيس القسم' };
  const ACC = { active: ['نشط', 'ok'], never: ['لم يدخل بعد', 'warn'], disabled: ['معطّل', 'bad'], none: ['بلا حساب', 'mute'] };
  const chip = (c) => `<span class="chip ${c[1]}">${c[0]}</span>`, secTxt = (a) => (a || []).map((x) => x.crn).join('، ') || '—';
  const crs = (a) => [...new Set((a || []).map((x) => x.course).filter(Boolean))].join('، ');
  const reqs = () => (S.d && S.d.reqs) || [], nOf = (k) => reqs().filter((r) => r.state === k).length, isOpen = (r) => ['new', 'work', 'stuck'].includes(r.state);
  const dig = (t) => String(t || '').replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c));

  NAV.forEach(([, L]) => { const i = L.findIndex((x) => x[0] === 'taccs'); if (i >= 0 && !L.some((x) => x[0] === 'pwreq')) L.splice(i + 1, 0, ['pwreq', 'استعادة الحسابات']); });
  NAV_BADGE.pwreq = () => (live() ? reqs().filter((r) => r.state === 'new' && r.can).length : 0);
  { const b0 = buildNav; buildNav = function () { const r = b0.apply(this, arguments); if (A.me && isViewer()) { const x = document.querySelector('#nav a[data-v="pwreq"]'); if (x) x.remove(); } return r; }; }

  const typing = () => { const a = document.activeElement; return !!(a && a.closest && a.closest('#main') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox'); };
  const redraw = () => { try { badges(); } catch (e) { /* */ } if (A.view === 'pwreq') render(true); };
  async function load(force) {
    if (!live() || S.busy || (!force && S.d && Date.now() - S.at < 30000)) return; S.busy = true;
    const who = A.me.id + mine();
    try { const d = await RPC('acct_board', { p_mine: mine() }); if (A.me && who === A.me.id + mine()) { S.d = d; S.who = who; S.err = ''; } } catch (e) { S.err = errMsg(e, 'تعذر تحميل الطلبات. تحقق من الاتصال.'); }
    S.busy = false; S.at = Date.now();
    const n = NAV_BADGE.pwreq(); if (n && !S.told) { S.told = true; toast(`${n === 1 ? 'طلب جديد' : n + ' طلبات جديدة'} لاستعادة الدخول. راجعها من «استعادة الحسابات».`); }
    if (!typing()) redraw(); else { try { badges(); } catch (e) { /* */ } }
  }
  setInterval(() => { if (!document.hidden && live() && W) load(true); }, 120000);
  { const b0 = render; render = function () { if (S.d && A.me && S.who !== A.me.id + mine()) { S.d = null; S.log = null; S.acc.r = null; S.err = ''; S.pick.clear(); } const r = b0.apply(this, arguments); if (live() && (W || A.view === 'pwreq') && !S.d && !S.busy && !S.err) setTimeout(() => load(true), 300); return r; }; }

  /* ---------- الصفحة ---------- */
  function rowsNow() {
    const F = S.f, q = G.normName(dig(F.q)), by = { open: isOpen, all: () => true };
    return reqs().filter((r) => (by[F.st] || ((x) => x.state === F.st))(r) && (!F.crn || r.secs.some((s) => s.crn === F.crn)) && (!q || G.normName(r.who.name || '').includes(q) || String(r.who.login).includes(q)));
  }
  const tile = (k, t, n, sub, on) => `<button class="sv-k${on ? ' on' : ''}" data-act="ac-tile" data-v="${k}"><span>${t}</span><b>${n}</b>${sub ? `<small>${sub}</small>` : ''}</button>`;
  const opt = (v, t, c) => `<option value="${esc(v)}" ${c === v ? 'selected' : ''}>${esc(t)}</option>`;
  function reqTab() {
    const R = rowsNow(), secs = [...new Set(reqs().flatMap((r) => r.secs.map((s) => s.crn)))].sort(), nP = R.filter((r) => S.pick.has(r.id)).length;
    return `<div class="sv-fl"><label class="q">بحث<input type="search" id="acQ" value="${esc(S.f.q)}" placeholder="الاسم أو الرقم التدريبي"></label><label>الشعبة<select data-change="ac-f" data-k="crn">${opt('', 'كل الشعب', S.f.crn)}${secs.map((c) => opt(c, c, S.f.crn)).join('')}</select></label><label>الحالة<select data-change="ac-f" data-k="st">${[['open', 'المفتوحة'], ['new', 'جديد'], ['work', 'قيد المعالجة'], ['stuck', 'متعثر'], ['done', 'مكتمل'], ['closed', 'مغلق'], ['all', 'الكل']].map(([v, t]) => opt(v, t, S.f.st)).join('')}</select></label></div>
      ${nP ? `<div class="sv-go" style="margin:10px 0"><b>${nP} محدد</b><button class="btn p" data-act="ac-bulk-sel">معالجة المحددين</button></div>` : ''}
      ${!R.length ? `<div class="sv-e"><b>لا طلبات بهذا التحديد</b><p>${reqs().length ? 'غيّر الحالة أو امسح البحث.' : 'تظهر هنا الطلبات الواردة من صفحة الدخول وما تسجله أنت.'}</p></div>` : `<div class="tw"><table class="sv-t ac-t"><thead><tr><th><span class="sv-sr">تحديد</span></th><th>المتدرب</th><th>الشعبة</th><th>الطلب</th><th>التحقق</th><th>إجراء الاستعادة</th><th>الحالة</th><th></th></tr></thead><tbody>${R.map((r) => `<tr class="${r.state === 'new' ? 'un' : ''}"><td class="ac-c" data-l="تحديد">${isOpen(r) && r.can && r.kind === 'trainee' ? `<input type="checkbox" data-change="ac-pick" data-id="${r.id}" ${S.pick.has(r.id) ? 'checked' : ''} aria-label="تحديد ${esc(r.who.name || r.ref)}">` : ''}</td>
        <td class="nm" data-l="المتدرب"><div><b>${esc(r.who.name || '—')}</b><small dir="ltr" class="ac-id">${esc(r.who.login)}</small>${r.kind === 'staff' ? chip([ASK[r.who.role] || 'حساب منصة', 'mute']) : ''}${r.who.none ? chip(['بلا حساب', 'mute']) : r.who.active === false ? chip(['معطّل', 'bad']) : ''}</div></td>
        <td data-l="الشعبة"><div>${esc(secTxt(r.secs))}</div></td><td data-l="الطلب"><div>${esc(ISSUE[r.issue] || ISSUE.forgot)}<small>${esc(tm(r.at))}${r.src === 'staff' ? ' • سجّله المدرب' : ''}</small></div></td>
        <td data-l="التحقق"><div>${r.verified_at ? `<span class="ac-ok">تم</span><small>${esc(HOW[r.verify_how] || '')}</small>` : r.action ? '<span>لم يُسجَّل</span>' : 'لم يتم'}</div></td>
        <td data-l="الإجراء"><div>${r.method || r.status === 'link' ? esc(METH[r.method || 'link']) : r.state === 'closed' ? 'أُغلق' : '—'}<small>${r.state === 'work' && r.token_exp ? 'صالح حتى ' + esc(tm(r.token_exp)) : r.state === 'stuck' ? 'انتهت مدته دون استخدام' : r.done_at ? esc(tm(r.done_at)) : ''}</small></div></td>
        <td data-l="الحالة"><div>${chip(ST[r.state])}${r.in_after ? '<small>دخل بعد الطلب</small>' : ''}</div></td><td class="ac-a"><button class="btn s ${isOpen(r) && r.can ? 'p' : ''}" data-act="ac-open" data-id="${r.id}">${isOpen(r) && r.can ? 'معالجة' : 'التفاصيل'}</button></td></tr>`).join('')}</tbody></table></div>`}`;
  }
  const accRow = (c) => `<tr><td class="nm" data-l="المتدرب"><div><b>${esc(c.name || '—')}</b><small dir="ltr" class="ac-id">${esc(c.id)}</small></div></td><td data-l="الشعب"><div>${esc(secTxt(c.secs))}<small>${esc(crs(c.secs))}</small></div></td><td data-l="البريد"><div><span dir="ltr">${esc(c.email || '—')}</span><small>الجوال: ${c.tel ? `<span dir="ltr">${esc(c.tel)}</span>` : 'غير مسجل'}</small></div></td>
    <td data-l="الحساب"><div>${chip(c.closed ? ['مغلق بنهاية الفصل', 'mute'] : ACC[c.st])}${c.temp ? `<small>${c.temp_dead ? 'كلمته المؤقتة انتهت' : 'كلمته مؤقتة' + (c.temp_exp ? ' حتى ' + esc(tm(c.temp_exp)) : '')}</small>` : ''}${c.recovery ? '<small>لديه رمز استعادة</small>' : ''}</div></td><td data-l="أُنشئ"><div>${c.made ? esc(tm(c.made)) : '—'}</div></td><td data-l="آخر دخول"><div>${c.last ? esc(tm(c.last)) : '—'}</div></td>
    <td class="ac-a">${c.can ? `<button class="btn s p" data-act="ac-for" data-id="${esc(c.id)}">${c.st === 'none' ? 'إنشاء الدخول' : 'استعادة الدخول'}</button>` : ''}</td></tr>`;
  const accList = () => { const a = S.acc; return a.err ? `<div class="gnote bad">${esc(a.err)}</div>` : a.busy && !a.r ? '<p class="sub">جارٍ البحث…</p>' : !a.r ? '<div class="sv-e"><b>ابحث عن حساب</b><p>اكتب حرفين فأكثر، أو اختر حالة الحساب.</p></div>' : !a.r.length ? '<div class="sv-e"><b>لا نتائج</b><p>جرّب الرقم التدريبي أو جزءاً من الاسم. يظهر متدربو شعبك فقط.</p></div>' : `<p class="sub">${a.n === 1 ? 'نتيجة واحدة' : a.n === 2 ? 'نتيجتان' : `${a.n} ${a.n > a.r.length ? `نتيجة، يظهر أول ${a.r.length}` : a.n <= 10 ? 'نتائج' : 'نتيجة'}`}</p><div class="tw"><table class="sv-t ac-t"><thead><tr><th>المتدرب</th><th>الشعب</th><th>البريد والجوال</th><th>الحساب</th><th>أُنشئ</th><th>آخر دخول</th><th></th></tr></thead><tbody>${a.r.map(accRow).join('')}</tbody></table></div>`; };
  const accTab = () => `<div class="sv-fl"><label class="q">بحث<input type="search" id="acA" value="${esc(S.acc.q)}" placeholder="الرقم التدريبي أو الاسم أو البريد أو الجوال" autocomplete="off"></label><label>حالة الحساب<select data-change="ac-af">${[['', 'نتائج البحث'], ['all', 'كل الحسابات'], ['active', 'النشطة'], ['inactive', 'غير النشطة'], ['temp', 'كلمتها مؤقتة'], ['none', 'بلا حساب']].map(([v, t]) => opt(v, t, S.acc.f)).join('')}</select></label></div><div id="acL" style="margin-top:12px">${accList()}</div>`;
  const ACTN = { 'pw-open': 'تسجيل طلب', 'pw-verify': 'تحقق من الهوية', 'pw-temp': 'إصدار كلمة مؤقتة', 'pw-temp-exp': 'انتهاء كلمة مؤقتة', 'pw-recovery': 'إنشاء رمز استعادة', 'pw-reset-link': 'إنشاء رابط', 'pw-reset-close': 'إغلاق طلب', 'pw-reset-done': 'تعيين كلمة جديدة بالرابط', 'trainee-pw': 'تغيير المتدرب كلمته', 'pw-change': 'تغيير كلمة حساب', 'pw-set': 'تعيين كلمة لحساب' };
  const logTab = () => (S.logErr ? `<div class="gnote bad">${esc(S.logErr)}</div>` : !S.log ? '<p class="sub">جارٍ التحميل…</p>' : !S.log.length ? '<div class="sv-e"><b>لا عمليات مسجلة</b></div>' : `<p class="sub">من سجل الخادم. لا تُسجَّل كلمة مرور ولا رابط ولا رمز.</p><div class="tw"><table class="sv-t ac-t"><thead><tr><th>الوقت</th><th>المنفّذ</th><th>العملية</th><th>المتدرب</th><th>التفاصيل</th></tr></thead><tbody>${S.log.map((x) => `<tr><td data-l="الوقت"><div>${esc(tm(x.at))}</div></td><td data-l="المنفّذ"><div>${esc(x.by || '—')}</div></td><td data-l="العملية"><div>${esc(ACTN[x.act] || x.act)}</div></td><td data-l="المتدرب"><div>${x.tid ? `${esc(x.name || '')}<small dir="ltr" class="ac-id">${esc(x.tid)}</small>` : '—'}</div></td><td data-l="التفاصيل"><div>${esc(x.det || '')}</div></td></tr>`).join('')}</tbody></table></div>`);
  VIEWS.pwreq = () => {
    const head = (x) => gHead('استعادة حسابات المتدربين', 'طلبات من تعذر عليه الدخول، والبحث عن أي حساب، وإصدار رابط أو كلمة مؤقتة بعد التحقق من صاحبه.', x || '');
    if (PAST) return head() + '<section class="panel"><p class="sub">استعادة الحسابات للفصل النشط. ارجع إليه من محدد الفصل.</p></section>';
    if (isViewer()) return head() + '<section class="panel"><p class="sub">هذه الصفحة لمدرب الشعبة ومسؤول المنصة.</p></section>';
    if (!live()) return head() + '<section class="panel"><div class="gnote warn">تعمل هذه الصفحة على الخادم. افتحها من الرابط الرسمي للمنصة، أو اربط Supabase بنسخة Claude.</div></section>';
    setTimeout(() => load(false), 0); if (S.tab === 'log' && !S.log && !S.logErr) setTimeout(loadLog, 0);
    const may = !isHead(), k = (S.d && S.d.kpi) || {}, d = S.d, btn = `${may ? '<button class="btn p" data-act="ac-new">طلب جديد</button><button class="btn" data-act="ac-bulk">معالجة جماعية</button>' : ''}<button class="btn" data-act="ac-tips">نسخ تعليمات للمتدربين</button><button class="btn" data-act="ac-xls">تصدير السجل</button>`;
    return `${head(btn)}${S.err ? `<div class="gnote bad">${esc(S.err)} <button class="btn s" data-act="ac-reload">إعادة المحاولة</button></div>` : ''}
      <div class="sv-ks ac-ks">${tile('a:all', 'حسابات المتدربين', d ? k.total : '…', d && k.none ? `${k.none} بلا حساب` : '')}${tile('a:active', 'النشطة', d ? k.active : '…', 'دخلت المنصة')}${tile('a:inactive', 'غير النشطة', d ? k.inactive : '…', d && k.disabled ? `منها ${k.disabled} معطّل` : 'لم تدخل بعد')}${tile('r:all', 'طلبات الاستعادة', d ? reqs().length : '…', '', S.tab === 'req' && S.f.st === 'all')}${tile('r:new', 'جديدة', d ? nOf('new') : '…', '', S.tab === 'req' && S.f.st === 'new')}${tile('r:work', 'قيد المعالجة', d ? nOf('work') : '…', '', S.tab === 'req' && S.f.st === 'work')}${tile('r:stuck', 'متعثرة', d ? nOf('stuck') : '…', 'انتهت المدة', S.tab === 'req' && S.f.st === 'stuck')}${tile('r:done', 'مكتملة', d ? nOf('done') : '…', d && nOf('closed') ? `و${nOf('closed')} مغلق` : '', S.tab === 'req' && S.f.st === 'done')}</div>
      <section class="panel"><div class="sv-tabs" role="tablist">${[['req', 'الطلبات'], ['acc', 'البحث عن حساب'], ['log', 'سجل العمليات']].map(([v, t]) => `<button role="tab" aria-selected="${S.tab === v}" class="btn s ${S.tab === v ? 'p' : ''}" data-act="ac-tab" data-k="${v}">${t}</button>`).join('')}</div>${S.tab === 'acc' ? accTab() : S.tab === 'log' ? logTab() : d ? reqTab() : S.err ? '' : '<p class="sub">جارٍ التحميل…</p>'}</section>`;
  };
  async function loadLog() { try { S.log = await RPC('acct_log', { p_limit: 300 }); S.logErr = ''; } catch (e) { S.logErr = errMsg(e, 'تعذر تحميل السجل.'); } if (A.view === 'pwreq' && S.tab === 'log') render(true); }
  let seq = 0, deb = 0;
  async function find() {
    const a = S.acc, n = ++seq; if (dig(a.q).trim().length < 2 && !a.f) { a.r = null; a.err = ''; a.busy = false; paintAcc(); return; }
    a.busy = true; paintAcc();
    try { const r = await RPC('acct_find', { p_q: a.q, p_f: a.f, p_mine: mine() }); if (n !== seq) return; a.r = r.rows; a.n = r.n; a.err = ''; } catch (e) { if (n !== seq) return; a.err = errMsg(e, 'تعذر البحث. أعد المحاولة.'); }
    a.busy = false; paintAcc();
  }
  const paintAcc = () => { const e = document.getElementById('acL'); if (e) e.innerHTML = accList(); };
  document.addEventListener('input', (ev) => {
    const t = ev.target; if (!t) return;
    if (t.id === 'acA') { S.acc.q = t.value; clearTimeout(deb); deb = setTimeout(find, 350); }
    if (t.id === 'acQ') { S.f.q = t.value; clearTimeout(deb); deb = setTimeout(() => { render(true); const i = document.getElementById('acQ'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); }
  });

  /* ---------- نافذة الطلب ---------- */
  const radio = (v, t, sub, c, off) => `<label class="ck ac-r"><input type="radio" name="acM" value="${v}" ${c ? 'checked' : ''} ${off ? 'disabled' : ''}><span><b>${t}</b><small>${sub}</small></span></label>`;
  function form(cur) {
    const c = cur.card, r = cur.r, none = cur.none, staff = r && r.kind === 'staff', off = cur.off, m0 = none || off ? 'temp' : 'link';
    return `<form data-submit="acGo" class="stack sv-m">${r ? '' : `<div class="sv-g2"><label>سبب الطلب<select id="acI">${Object.entries(ISSUE).map(([v, t]) => opt(v, t, none ? 'noacct' : 'forgot')).join('')}</select></label><label>ملاحظة (اختيارية)<input type="text" id="acN" maxlength="300"></label></div>`}
      ${off ? '<div class="gnote warn">الحساب معطّل. فعّله أولاً من «حسابات المتدربين»، أو أغلق الطلب.</div>' : ''}
      <fieldset class="sv-fs"><legend>الإجراء</legend>${radio('link', 'رابط استعادة لمرة واحدة', none ? 'لا حساب له بعد، فاستخدم الكلمة المؤقتة' : 'يُرسل إلى بريده المسجل، ويعيّن كلمته بنفسه', m0 === 'link', none || off)}${staff ? '' : radio('temp', none ? 'إنشاء الحساب بكلمة مؤقتة' : 'كلمة مرور مؤقتة', 'تسلمها له مباشرة، ويُلزم بتغييرها عند أول دخول', m0 === 'temp' && !off, off)}${r ? radio('close', 'إغلاق دون استعادة', 'مكرر، أو تذكّر كلمته، أو غير مستحق', off) : ''}</fieldset>
      <div class="sv-g2 ac-do"><label>كيف تحققت من صاحب الحساب؟<select id="acH"></select></label><label>مدة الصلاحية<select id="acE"></select></label></div>
      <label class="ac-cl" hidden>سبب الإغلاق<select id="acC"><option>تواصل صاحب الحساب وتذكّر كلمة مروره</option><option>طلب مكرر</option><option>الحساب معطّل أو غير مستحق</option><option>تعذر التحقق من هوية صاحب الطلب</option><option value="">أخرى (اكتبها)</option></select></label><label class="ac-cl" hidden>توضيح<input type="text" id="acCn" maxlength="200"></label>
      <div class="err" id="acErr" role="alert" hidden></div><div class="row"><button class="btn p" id="acB">تنفيذ</button><button type="button" class="btn" data-act="modal-close">إلغاء</button></div></form>`;
  }
  const howOpts = (m) => `<option value="">اختر</option>` + (m === 'link' ? ['mail', 'id', 'known', 'phone'] : ['id', 'known', 'phone']).map((k) => opt(k, HOW[k], m === 'link' ? 'mail' : '')).join('');
  const expOpts = (m) => (m === 'link' ? [[24, '24 ساعة'], [48, '48 ساعة'], [72, '3 أيام']] : [[24, '24 ساعة'], [72, '3 أيام'], [168, '7 أيام']]).map(([v, t]) => opt(String(v), t, m === 'link' ? '24' : '72')).join('');
  function sync(pre) {
    const m = ($(`#modal input[name="${pre}M"]:checked`) || {}).value; const h = $(`#${pre}H`), e = $(`#${pre}E`); if (!h) return;
    const cl = m === 'close'; document.querySelectorAll('#modal .ac-cl').forEach((x) => { x.hidden = !cl; }); const d = $('#modal .ac-do'); if (d) d.hidden = cl;
    if (!cl && m) { h.innerHTML = howOpts(m); e.innerHTML = expOpts(m); } const b = $('#acB'); if (b) b.textContent = cl ? 'إغلاق الطلب' : m === 'temp' ? 'إصدار الكلمة' : 'إنشاء الرابط';
  }
  document.addEventListener('change', (ev) => { const n = ev.target && ev.target.name; if (n === 'acM') sync('ac'); if (n === 'bkM') sync('bk'); });
  const dl = (L) => `<dl class="sv-dl hi">${L.filter((x) => x && x[1]).map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`;
  function openReq(r) {
    const w = r.who, may = isOpen(r) && r.can; S.cur = { r, none: w.none, off: w.active === false };
    modal(`<h2>${esc(w.name || '—')}</h2>${dl([['الرقم التدريبي', r.kind === 'trainee' ? `<span dir="ltr">${esc(w.login)}</span>` : ''], ['اسم المستخدم', r.kind === 'staff' ? `<span dir="ltr">${esc(w.login)}</span>` : ''], ['الشعبة', r.kind === 'trainee' ? esc(secTxt(r.secs)) : ''], ['البريد', w.email ? `<span dir="ltr">${esc(w.email)}</span>` : ''], ['المشكلة', esc(ISSUE[r.issue] || ISSUE.forgot)], ['ملاحظة', esc(r.note || '')], ['وقت الطلب', esc(tm(r.at)) + (r.src === 'staff' ? ' (سجّله المدرب)' : ' (من صفحة الدخول)')], ['الحالة', chip(ST[r.state])], ['التحقق', r.verified_at ? `${esc(HOW[r.verify_how] || '')}<small>${esc(r.verified_by || '')} • ${esc(tm(r.verified_at))}</small>` : ''], ['آخر إجراء', r.action ? `${esc(r.action)}<small>${esc(r.action_by_name || '')} • ${esc(tm(r.action_at))}</small>` : '']])}
      ${r.in_after && may ? '<div class="gnote info">دخل المتدرب المنصة بعد هذا الطلب، فقد يكون تذكّر كلمته. تأكد منه قبل إصدار رابط جديد.</div>' : ''}${may ? form(S.cur) : '<div class="row"><button class="btn" data-act="modal-close">إغلاق</button></div>'}`); sync('ac');
  }
  function openFor(c) {
    const r = c.open && reqs().find((x) => x.id === c.open); if (r) { openReq(r); return; }
    S.cur = { card: c, none: c.st === 'none', off: c.st === 'disabled' };
    modal(`<h2>${c.st === 'none' ? 'إنشاء الدخول' : 'استعادة الدخول'}: ${esc(c.name || '')}</h2>${dl([['الرقم التدريبي', `<span dir="ltr">${esc(c.id)}</span>`], ['الشعب', esc(secTxt(c.secs))], ['البريد', `<span dir="ltr">${esc(c.email || '—')}</span>`], ['الحساب', chip(ACC[c.st])], ['آخر دخول', c.last ? esc(tm(c.last)) : '']])}${form(S.cur)}`); sync('ac');
  }
  const mailto = (w, link, exp) => (w.email ? 'mailto:' + encodeURIComponent(w.email) + '?subject=' + encodeURIComponent('منصة حاضر: رابط إعادة تعيين كلمة المرور') + '&body=' + encodeURIComponent(`السلام عليكم ${w.name || ''}،\n\nوصلنا طلب استعادة كلمة المرور لحسابك في منصة حاضر (${w.login || ''}).\nلتعيين كلمة مرور جديدة افتح الرابط التالي، وهو صالح مرة واحدة حتى ${tm(exp)}:\n${link}\n\nإن لم تطلب ذلك فتجاهل هذه الرسالة وأبلغ مدربك. لا نرسل كلمات المرور في الرسائل.\n\n${A.me.name || ''}\nمنصة حاضر — ${COLLEGE}`) : '');
  /* تنفيذ إجراء واحد لحساب واحد. الكلمة المؤقتة تُولّد هنا وتصل إلى الخادم بصمتها فقط */
  async function act(req, m, how, hours) {
    if (m === 'link') { const r = await RPC('acct_link', { p_req: req, p_how: how, p_hours: hours }), link = SITE() + '#reset=' + r.token; return { m, link, exp: r.exp, who: r.who, mail: mailto(r.who || {}, link, r.exp) }; }
    const pw = tGenPw(new Set()), f = await pwFields(pw), r = await RPC('acct_temp', { p_req: req, p_how: how, p_salt: f.salt, p_iter: f.iter, p_hash: f.hash, p_hours: hours }); return { m, pw, exp: r.exp, who: { name: r.name, login: r.login }, created: r.created };
  }
  function showResult(x) {
    const w = x.who || {}; S.out = x;
    modal(x.m === 'link' ? `<h2>رابط إعادة تعيين كلمة المرور</h2><p class="sub">للحساب <b>${esc(w.name || '')}</b> (<span dir="ltr">${esc(w.login || '')}</span>). صالح مرة واحدة حتى ${esc(tm(x.exp))}، ويُلغي أي رابط سابق.</p><label>الرابط<input type="text" id="pwrL" dir="ltr" readonly value="${esc(x.link)}"></label><div class="sub">يظهر هذه المرة فقط. ${w.email ? `أرسله إلى <span dir="ltr">${esc(w.email)}</span> وحده، ولا تنشره في مجموعة.` : 'لا بريد مسجل: سلّمه لصاحبه مباشرة.'}</div><div class="row">${x.mail ? `<a class="btn p" href="${esc(x.mail)}">فتح رسالة إلى بريده</a>` : ''}<button type="button" class="btn" data-act="ac-copy">نسخ الرابط</button><button type="button" class="btn" data-act="modal-close">إغلاق</button></div>`
      : `<h2>كلمة المرور المؤقتة</h2><p class="sub">للمتدرب <b>${esc(w.name || '')}</b>، واسم المستخدم <b dir="ltr">${esc(w.login || '')}</b>. تعمل حتى ${esc(tm(x.exp))}، ويُلزم بتغييرها عند أول دخول.</p><div class="pwcode big"><b dir="ltr" id="acPw">${esc(x.pw)}</b></div><div class="gnote warn">تظهر هذه المرة فقط. سلّمها له مباشرة، ولا ترسلها في مجموعة تليجرام ولا تحفظها في ملف.</div><div class="row"><button type="button" class="btn p" data-act="ac-copy">نسخ الكلمة</button><button type="button" class="btn" data-act="modal-close">سلّمتها، إغلاق</button></div>`);
  }
  SUBMIT.acGo = async () => {
    const c = S.cur; if (!c) return; const b = $('#acB'), e = $('#acErr'), fail = (t) => { e.hidden = false; e.textContent = t; b.disabled = false; };
    const m = ($('#modal input[name="acM"]:checked') || {}).value; if (!m) { fail('اختر الإجراء.'); return; }
    if (m === 'close') { const t = [$('#acC').value, $('#acCn').value.trim()].filter(Boolean).join(' — '); if (!t) { fail('اكتب سبب الإغلاق.'); return; } b.disabled = true; try { await RPC('acct_close', { p_req: c.r.id, p_action: t }); closeModal(); toast('أُغلق الطلب وسُجّل السبب.'); S.log = null; load(true); } catch (x) { fail(errMsg(x, 'لم يُغلق الطلب.')); } return; }
    const how = $('#acH').value; if (!how) { fail('حدد كيف تحققت من صاحب الحساب.'); return; }
    b.disabled = true; e.hidden = true;
    try {
      const id = c.r ? c.r.id : await RPC('acct_open', { p_id: c.card.id, p_issue: $('#acI').value, p_note: $('#acN').value }); if (!c.r) c.r = { id, kind: 'trainee' };
      const x = await act(id, m, how, +$('#acE').value); showResult(x); S.log = null; await load(true); if (S.tab === 'acc') find();
    } catch (x) { fail(errMsg(x, 'لم يُنفذ الإجراء. أعد المحاولة.')); }
  };

  /* ---------- المعالجة الجماعية ---------- */
  function bulkAsk() { modal('<h2>معالجة جماعية</h2><p class="sub">الصق الأرقام التدريبية لمن طلبوا الاستعادة (حتى 40). تراجع الأسماء أولاً، ثم يُعالج كل حساب وحده.</p><label>الأرقام التدريبية<textarea id="bkT" rows="6" dir="ltr" inputmode="numeric"></textarea></label><div class="err" id="bkErr" role="alert" hidden></div><div class="row"><button class="btn p" data-act="ac-bulk-rev">مراجعة الأسماء</button><button class="btn" data-act="modal-close">إلغاء</button></div>'); }
  async function bulkReview(ids) {
    const bad = (t) => { const e = $('#bkErr'); if (e) { e.hidden = false; e.textContent = t; } else toast(t); };
    ids = [...new Set(ids)]; if (!ids.length) { bad('اكتب رقماً تدريبياً واحداً على الأقل.'); return; } if (ids.length > 40) { bad('الحد 40 متدرباً في المرة الواحدة.'); return; }
    let C; try { C = await RPC('acct_cards', { p_ids: ids }); } catch (e) { bad(errMsg(e, 'تعذرت المراجعة.')); return; }
    S.bulk = { C, res: {} }; const ok = C.filter((c) => !c.bad && c.st !== 'disabled');
    modal(`<h2>مراجعة ${C.length} متدرباً</h2><div class="tw" style="max-height:38vh;overflow:auto"><table class="sv-t ac-b"><thead><tr><th><span class="sv-sr">تحديد</span></th><th>المتدرب</th><th>الشعبة</th><th>الحساب</th><th>آخر دخول</th></tr></thead><tbody>${C.map((c) => { const no = c.bad || (c.st === 'disabled' ? 'معطّل' : ''); return `<tr><td class="ac-c" data-l="تحديد"><input type="checkbox" class="bkC" value="${esc(c.id)}" ${no ? 'disabled' : 'checked'} aria-label="تحديد ${esc(c.name || c.id)}"></td><td class="nm" data-l="المتدرب"><div><b>${esc(c.name || '—')}</b><small dir="ltr" class="ac-id">${esc(c.id)}</small></div></td><td data-l="الشعبة"><div>${esc(secTxt(c.secs))}</div></td><td data-l="الحساب"><div>${no ? chip([no, 'bad']) : chip(ACC[c.st])}</div></td><td data-l="آخر دخول"><div>${c.last ? esc(tm(c.last)) : '—'}</div></td></tr>`; }).join('')}</tbody></table></div>
      ${ok.length ? `<form data-submit="bkGo" class="stack sv-m"><fieldset class="sv-fs"><legend>الإجراء لكل المحددين</legend><label class="ck ac-r"><input type="radio" name="bkM" value="link" checked><span><b>رابط استعادة لكل متدرب</b><small>رابط مستقل لبريد كل واحد. من لا حساب له يُستبعد</small></span></label><label class="ck ac-r"><input type="radio" name="bkM" value="temp"><span><b>كلمة مؤقتة لكل متدرب</b><small>كلمة مختلفة لكل واحد، تسلمها له مباشرة</small></span></label></fieldset><div class="sv-g2 ac-do"><label>كيف تحققت من أصحاب الحسابات؟<select id="bkH"></select></label><label>مدة الصلاحية<select id="bkE"></select></label></div><label class="ck"><input type="checkbox" id="bkK"><span>راجعت الأسماء، وكل المحددين طلبوا الاستعادة.</span></label><div class="err" id="bkErr" role="alert" hidden></div><div class="row"><button class="btn p" id="bkB">تنفيذ للمحددين</button><button type="button" class="btn" data-act="modal-close">إلغاء</button></div></form>` : '<div class="row"><button class="btn" data-act="modal-close">إغلاق</button></div>'}`, 'wide'); sync('bk');
  }
  function bulkResult() {
    const B = S.bulk, L = B.C.filter((c) => B.res[c.id]), ok = L.filter((c) => B.res[c.id].ok).length, all = L.every((c) => B.res[c.id].ok !== undefined);
    modal(`<h2>${all ? `نجحت ${ok} من ${L.length}` : 'جارٍ التنفيذ…'}</h2><div class="gnote warn">تظهر الروابط والكلمات هذه المرة فقط. أرسل لكل متدرب ما يخصه وحده، ولا تنشر القائمة.</div><div class="tw" style="max-height:52vh;overflow:auto"><table class="sv-t ac-b"><thead><tr><th>المتدرب</th><th>النتيجة</th><th></th></tr></thead><tbody>${L.map((c) => { const r = B.res[c.id]; return `<tr><td class="nm" data-l="المتدرب"><div><b>${esc(c.name || '')}</b><small dir="ltr" class="ac-id">${esc(c.id)}</small></div></td><td data-l="النتيجة"><div>${r.ok === undefined ? '…' : r.ok ? `${chip([r.saved ? 'تم وحُفظ' : 'تم', 'ok'])}${r.x.pw ? `<b dir="ltr" class="ac-pw">${esc(r.x.pw)}</b>` : ''}` : `${chip(['لم يتم', 'bad'])}<small>${esc(r.err)}</small>`}</div></td><td class="ac-a">${r.ok ? `${r.x.mail ? `<a class="btn s p" href="${esc(r.x.mail)}">رسالة</a>` : ''}<button class="btn s" data-act="ac-bcopy" data-id="${esc(c.id)}">نسخ</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div><div class="row"><button class="btn" data-act="modal-close" ${all ? '' : 'disabled'}>إغلاق</button></div>`, 'wide');
  }
  SUBMIT.bkGo = async () => {
    const e = $('#bkErr'), fail = (t) => { e.hidden = false; e.textContent = t; }, ids = [...document.querySelectorAll('#modal .bkC:checked')].map((x) => x.value), m = $('#modal input[name="bkM"]:checked').value, how = $('#bkH').value, h = +$('#bkE').value, B = S.bulk;
    if (!ids.length) { fail('حدد متدرباً واحداً على الأقل.'); return; } if (!how) { fail('حدد كيف تحققت من أصحاب الحسابات.'); return; } if (!$('#bkK').checked) { fail('أكّد مراجعة الأسماء.'); return; }
    B.res = {}; ids.forEach((i) => { B.res[i] = {}; }); bulkResult(); const rq = {};
    for (const i of ids) { const c = B.C.find((x) => x.id === i); try { rq[i] = c.open || await RPC('acct_open', { p_id: i, p_issue: c.st === 'none' ? 'noacct' : 'forgot', p_note: '' }); B.res[i] = { x: await act(rq[i], m, how, h), ok: true }; } catch (x) { B.res[i] = { ok: false, err: errMsg(x, 'تعذر الإجراء.') }; } if (document.getElementById('modal')) bulkResult(); }
    S.pick.clear(); S.log = null; S.busy = false; await load(true);
    ids.forEach((i) => { const r = B.res[i], q = reqs().find((z) => z.id === rq[i]); if (r.ok && q && q.state === 'work' && q.method === m) r.saved = true; }); if (document.getElementById('modal')) bulkResult();
  };

  /* ---------- الأفعال ---------- */
  const TIPS = () => `تعذر عليك الدخول إلى منصة حاضر؟\n\n1) افتح المنصة: ${SITE()}\n2) اختر «مساعدة في الدخول» ثم مشكلتك.\n3) إن كان لديك «رمز استعادة» فعيّن كلمة جديدة فوراً. وإلا فأرسل طلباً برقمك التدريبي واحفظ رقم المتابعة.\n4) يصلك رابط على بريدك التدريبي، أو يسلمك مدربك كلمة مؤقتة مباشرة.\n\nبعد الدخول أنشئ «رمز الاستعادة» من بوابتك واحفظه عندك.\nلا ترسل كلمة مرورك أو رمزك لأحد، ولا تكتبهما في المجموعة.`;
  const COLS = ['رقم الطلب', 'الرقم التدريبي', 'اسم المتدرب', 'الشعبة', 'تاريخ الطلب', 'سبب الطلب', 'حالة التحقق', 'طريقة التحقق', 'إجراء الاستعادة', 'حالة الطلب', 'تاريخ المعالجة', 'نفّذه', 'الملاحظات'];
  const table = () => [COLS].concat((S.tab === 'req' ? rowsNow() : reqs()).map((r) => [r.id, r.who.login, r.who.name || '', secTxt(r.secs), tm(r.at), ISSUE[r.issue] || ISSUE.forgot, r.verified_at ? 'تم' : 'لم يتم', HOW[r.verify_how] || '', r.method || r.status === 'link' ? METH[r.method || 'link'] : r.state === 'closed' ? 'إغلاق' : '', ST[r.state][0], r.done_at ? tm(r.done_at) : '', r.action_by_name || '', [r.note, r.state === 'closed' ? r.action : ''].filter(Boolean).join(' — ')]));
  Object.assign(ACT, {
    'ac-reload': () => { S.err = ''; load(true); },
    'ac-tab': (e) => { S.tab = e.dataset.k; if (S.tab === 'log') { S.log = null; S.logErr = ''; } render(true); if (S.tab === 'acc') { const i = document.getElementById('acA'); if (i) i.focus(); } },
    'ac-tile': (e) => { const [k, v] = e.dataset.v.split(':'); if (k === 'r') { S.tab = 'req'; S.f.st = S.f.st === v ? 'open' : v; render(true); } else { S.tab = 'acc'; S.acc.f = v; S.acc.q = ''; S.acc.r = null; render(true); find(); } },
    'ac-open': (e) => { const r = reqs().find((x) => x.id === +e.dataset.id); if (r) openReq(r); },
    'ac-for': (e) => { const c = (S.acc.r || []).find((x) => x.id === e.dataset.id); if (c) openFor(c); },
    'ac-new': () => { S.tab = 'acc'; render(true); const i = document.getElementById('acA'); if (i) i.focus(); toast('ابحث عن المتدرب، ثم اضغط «استعادة الدخول».'); },
    'ac-copy': () => { const x = S.out || {}; copyText(x.link || x.pw || '', x.link ? 'نُسخ الرابط.' : 'نُسخت الكلمة.'); },
    'ac-bcopy': (e) => { const x = ((S.bulk || {}).res[e.dataset.id] || {}).x || {}; copyText(x.link || x.pw || '', x.link ? 'نُسخ رابط هذا المتدرب.' : 'نُسخت كلمة هذا المتدرب.'); },
    'ac-tips': () => copyText(TIPS(), 'نُسخت التعليمات. الصقها في قناة المتدربين.'),
    'ac-bulk': bulkAsk, 'ac-bulk-rev': () => bulkReview(dig($('#bkT').value).split(/[^0-9]+/).filter(Boolean)),
    'ac-bulk-sel': () => bulkReview(reqs().filter((r) => S.pick.has(r.id)).map((r) => r.ref)),
    'ac-xls': async () => { const T = table(); if (T.length < 2) { toast('لا طلبات في السجل بهذا التحديد.'); return; } let X; try { X = await loadXLSX(); } catch (e) { toast('تعذر تحميل مكتبة Excel.'); return; } const wb = X.utils.book_new(), ws = X.utils.aoa_to_sheet(T); wb.Workbook = { Views: [{ RTL: true }] }; ws['!cols'] = [9, 13, 34, 16, 22, 22, 11, 32, 20, 13, 22, 26, 40].map((wch) => ({ wch })); ws['!autofilter'] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: T.length - 1, c: COLS.length - 1 } }) }; X.utils.book_append_sheet(wb, ws, 'طلبات الاستعادة'); await save('سجل استعادة حسابات المتدربين.xlsx', new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); },
  });
  Object.assign(CHG, {
    'ac-f': (e) => { S.f[e.dataset.k] = e.value; e.blur(); render(true); },
    'ac-af': (e) => { S.acc.f = e.value; S.acc.r = null; find(); },
    'ac-pick': (e) => { const i = +e.dataset.id; if (e.checked) S.pick.add(i); else S.pick.delete(i); e.blur(); render(true); },
  });
  window.HAADER_ACCT = { S, load, table, find, TIPS };
})();
