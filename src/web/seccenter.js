/* ====================================================================
   مركز إدارة الأمان والحسابات (الويب، لمسؤول المنصة وحده)
   نظرة عامة، وكلمات المرور، وإغلاق الحسابات بنهاية الفصل، والأداء.
   كل رقم من الخادم (supabase/38_termclose.sql و39_seccenter.sql)، والفحص والصلاحية هناك.
   ==================================================================== */
if (document.getElementById('shell') && window.HAADER_WEB) (() => {
  const W = window.HAADER_WEB, S = { tab: 'all', d: null, t: null, list: null, err: '', busy: false, at: 0 };
  const tm = (iso) => { if (!iso) return '—'; try { return new Date(iso).toLocaleString('ar-SA-u-nu-latn-ca-gregory', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh' }); } catch (e) { return String(iso); } };
  const errMsg = (e, d) => (e && e.message && /[\u0600-\u06FF]/.test(e.message) ? e.message : d);
  const dt = (g, h) => (g ? `${h ? esc(h) + 'هـ ' : ''}<small class="sub" dir="ltr">${esc(g)}</small>` : '—');
  const chip = (t, c) => `<span class="chip ${c}">${t}</span>`, tile = (t, n, sub) => `<div class="sv-k sc-k"><span>${t}</span><b>${n == null ? '…' : n}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
  const live = () => !!(A.me && isAdmin() && !W.termView);

  NAV.forEach(([, L]) => { const i = L.findIndex((x) => x[0] === 'users'); if (i >= 0 && !L.some((x) => x[0] === 'seccenter')) L.splice(i + 1, 0, ['seccenter', 'مركز الأمان والحسابات']); });
  { const b0 = buildNav; buildNav = function () { const r = b0.apply(this, arguments); if (A.me && !isAdmin()) document.querySelectorAll('#nav a[data-v="seccenter"]').forEach((x) => x.remove()); return r; }; }

  async function load(force) {
    if (!live() || S.busy || (!force && S.d && Date.now() - S.at < 60000)) return; S.busy = true;
    try { [S.d, S.t] = await Promise.all([W.rpc('sec_center'), W.rpc('term_close_state')]); S.err = ''; } catch (e) { S.err = errMsg(e, 'تعذر تحميل المؤشرات. تحقق من الاتصال.'); }
    S.busy = false; S.at = Date.now(); if (A.view === 'seccenter' && !document.getElementById('modal')) render(true);
  }

  const ACTN = { 'trainee-pw': 'تغيير كلمة مرور متدرب', 'pw-change': 'تغيير كلمة مرور حساب منصة', 'pw-set': 'تعيين كلمة مرور', 'pw-reset-done': 'اكتمال استعادة', 'pw-temp': 'إصدار كلمة مؤقتة', 'pw-reset-link': 'إصدار رابط استعادة' };
  const JOB = { 'haader-weekly-backup': 'النسخة الاحتياطية الأسبوعية', 'haader-att-sync': 'متابعة التحضير', 'haader-temp-expire': 'انتهاء الكلمات المؤقتة', 'haader-otp-clean': 'حذف رموز التحقق القديمة', 'haader-sess-clean': 'إنهاء الجلسات المهجورة', 'haader-term-close': 'إغلاق الحسابات وإعادة تفعيلها', 'haader-perf-snap': 'قياس الأداء' };
  const table = (h, rows, none) => (rows.length ? `<div class="tw"><table><thead><tr>${h.map((x) => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<p class="sub">${none}</p>`);

  function allTab(d) {
    const a = d.acc, s = d.sec, al = d.alerts || [];
    return `<section class="panel"><h2>التنبيهات</h2>${al.length ? al.map((x) => `<div class="gnote ${x.l === 'bad' ? 'bad' : 'warn'}">${esc(x.t)}</div>`).join('') : '<div class="gnote ok">لا تنبيهات الآن.</div>'}</section>
      <div class="sv-ks">${tile('حسابات المتدربين', a.total, `${a.active} دخلوا المنصة`)}${tile('مغلقة بنهاية الفصل', a.closed, 'بياناتها محفوظة')}${tile('معطلة يدوياً', a.manual)}${tile('لم تدخل بعد', a.never, a.temp ? `${a.temp} بكلمة مؤقتة` : '')}
      ${tile('حسابات المنصة', a.staff, `منها ${a.admins} مسؤول`)}${tile('دخول فاشل، 24 ساعة', s.fail24, `${s.fail7} خلال 7 أيام`)}${tile('جلسات المتدربين', s.sess_tr, 'مفتوحة الآن')}${tile('جلسات المنصة', s.sess_staff, 'مفتوحة الآن')}</div>
      ${s.top.length ? `<section class="panel"><h2>حسابات تكرر فشل الدخول إليها</h2>${table(['الحساب', 'المحاولات', 'آخرها'], s.top.map((x) => [`<bdi>${esc(x.login)}</bdi>`, x.n, esc(tm(x.at))]), '')}</section>` : ''}
      <section class="panel"><h2>النسخ والمهام المجدولة</h2><p>آخر نسخة احتياطية: ${d.backup ? esc(tm(d.backup.at)) : 'لا توجد'}</p>${table(['المهمة', 'آخر تشغيل', 'الحالة'], (d.jobs || []).map((j) => [esc(JOB[j.name] || j.name), esc(tm(j.at)), !j.on ? chip('متوقفة', 'bad') : j.st === 'failed' ? chip('فشلت', 'bad') : j.at ? chip('تعمل', 'ok') : chip('لم تعمل بعد', 'mute')]), 'لا تتوفر حالة المهام في هذه البيئة.')}</section>`;
  }
  const pwTab = (d) => { const p = d.pw; return `<div class="sv-ks">${tile('رموز طُلبت، 7 أيام', p.asked7, `${p.today} خلال 24 ساعة`)}${tile('استعادات اكتملت', p.ok7, 'خلال 7 أيام')}${tile('رموز خاطئة', p.wrong7, 'خلال 7 أيام')}${tile('تعذر إرسالها', p.unsent7, 'خلال 7 أيام')}${tile('تغييرات كلمة المرور', p.changes30, 'خلال 30 يوماً')}${tile('طلبات مفتوحة', p.open, 'في استعادة الحسابات')}</div>
    <section class="panel"><h2>آخر العمليات</h2>${table(['الوقت', 'العملية', 'بواسطة', 'المتدرب'], p.last.map((x) => [esc(tm(x.at)), esc(ACTN[x.act] || x.act), esc(x.by || '—'), `<bdi>${esc(x.tid || '—')}</bdi>`]), 'لا عمليات مسجلة.')}<p class="sub">لا تُعرض كلمات المرور ولا الرموز، ولا تُحفظ في السجل.</p></section>`; };

  const KIND = { close: 'إغلاق', undo: 'تراجع', reopen: 'إعادة تفعيل بالتسجيل', one: 'إعادة تفعيل حساب' };
  function closeTab(t) {
    const T = t.terms.filter((x) => x.ends && (x.status === 'active' || x.status === 'closed' || x.starts)), run = t.runs;
    return `${T.map((x) => { const p = x.plan, done = x.done_at, ended = t.today > x.ends; return `<section class="panel"><div class="sv-go"><h2>${esc(x.name)} ${x.status === 'active' ? chip('النشط', 'ok') : x.status === 'closed' ? chip('منتهٍ', 'mute') : chip('قادم', 'info')}</h2><div class="row"><button class="btn s" data-act="sc-edit" data-t="${esc(x.id)}">تعديل الموعد والإشعارات</button>${ended && !done && x.status !== 'future' ? `<button class="btn s d" data-act="sc-now" data-t="${esc(x.id)}">إغلاق الآن</button>` : ''}</div></div>
      ${table(['البداية', 'النهاية', 'نهاية الدوام', 'موعد إغلاق الحسابات', 'الإشعار قبل (أيام)', 'الإغلاق الآلي', 'بداية الفصل التالي'], [[dt(x.starts, x.starts_h), dt(x.ends, x.ends_h), dt(x.work_end, x.work_end_h), `<b>${dt(x.eff, x.eff_h)}</b>`, esc(x.days.join('، ') || 'لا إشعار'), x.auto ? chip('يعمل', 'ok') : chip('متوقف', 'warn'), x.next ? dt(x.next.starts, x.next.starts_h) : 'لم يُحدد']], '')}
      ${done ? `<div class="gnote ok">نُفّذ الإغلاق في ${esc(tm(done))}.</div>` : p ? `<p class="sub">لو نُفّذ الإغلاق الآن لأُغلق <b>${p.todo}</b> حساباً، وبقي مفتوحاً ${p.next} مسجلون في فصل لاحق و${p.keep} مستثنون. المعطلة يدوياً ${p.manual} لا تتغير، والمدربون والمسؤولون خارج الإغلاق.</p>` : ''}</section>`; }).join('')}
      <section class="panel"><div class="sv-go"><h2>الحسابات المغلقة الآن: ${t.closed}</h2>${t.closed ? '<button class="btn s" data-act="sc-list">عرض القائمة</button>' : ''}</div><p class="sub">يعود الحساب تلقائياً عند تسجيل المتدرب في شعبة من فصل جديد، بكلمة مروره وسجلاته السابقة.</p>
      ${S.list ? table(['الرقم التدريبي', 'الاسم', 'أُغلق في', ''], S.list.map((x) => [`<bdi>${esc(x.id)}</bdi>`, esc(x.name || '—'), esc(tm(x.at)), `<button class="btn s" data-act="sc-one" data-id="${esc(x.id)}">إعادة تفعيل</button>`]), 'لا حسابات مغلقة.') : ''}</section>
      <section class="panel"><h2>سجل العمليات</h2>${table(['الوقت', 'العملية', 'الفصل', 'العدد', 'بواسطة', 'السبب', ''], run.map((r) => [esc(tm(r.at)), esc(KIND[r.kind]), esc(r.term), r.n + (r.kind === 'close' && (r.rep.failed || []).length ? ` <span class="chip bad">تعذر ${r.rep.failed.length}</span>` : ''), esc(r.by_name), esc(r.reason || '—'), r.kind === 'close' ? `<button class="btn s" data-act="sc-rep" data-r="${r.id}">التقرير</button> ${r.undone_at ? chip('تُراجع عنه', 'warn') : `<button class="btn s d" data-act="sc-undo" data-r="${r.id}">تراجع</button>`}` : '']), 'لم تُنفذ أي عملية بعد.')}</section>`;
  }
  function perfTab(d) {
    const p = d.perf, L = p.days.slice(-1)[0], mb = Math.round(p.db / 1048576);
    return `<div class="sv-ks">${tile('متوسط زمن الطلب اليوم', L && L.ms != null ? L.ms + ' م.ث' : 'يُجمع', L ? `${L.n} طلب` : 'يبدأ العرض بعد ساعة من التشغيل')}${tile('حجم قاعدة البيانات', mb + ' م.ب', 'من 500 في الخطة المجانية')}${tile('الاتصالات الآن', p.conns, `من ${p.maxc}`)}</div>
      <section class="panel"><h2>زمن الخادم يومياً</h2>${table(['اليوم', 'الطلبات', 'متوسط الزمن (م.ث)'], p.days.slice().reverse().map((x) => [`<bdi>${esc(x.d)}</bdi>`, x.n, x.ms == null ? '—' : x.ms]), 'لا قياسات بعد. يؤخذ قياس كل ساعة.')}</section>
      <section class="panel"><h2>أبطأ وظائف الخادم</h2>${table(['الوظيفة', 'مرات الاستدعاء', 'المتوسط (م.ث)', 'الأقصى (م.ث)'], p.slow.map((x) => [`<bdi>${esc(x.fn)}</bdi>`, x.n, x.ms, x.max]), 'لا تتوفر إحصاءات الاستعلامات في هذه البيئة.')}<p class="sub">الأرقام متراكمة منذ آخر تصفير لإحصاءات القاعدة، وهي زمن الخادم دون زمن الشبكة.</p></section>`;
  }

  VIEWS.seccenter = () => {
    const head = gHead('مركز الأمان والحسابات', 'كلمات المرور والأمان والحسابات والأداء في مكان واحد، وإغلاق حسابات المتدربين بنهاية الفصل.', '<button class="btn" data-act="sc-reload">تحديث</button>');
    if (!isAdmin()) return head + '<section class="panel"><p class="sub">هذه الصفحة لمسؤول المنصة.</p></section>';
    if (W.termView) return head + '<section class="panel"><p class="sub">ارجع إلى الفصل النشط من محدد الفصل لعرض هذه الصفحة.</p></section>';
    setTimeout(() => load(false), 0);
    const T = [['all', 'نظرة عامة'], ['pw', 'كلمات المرور'], ['close', 'إغلاق الحسابات'], ['perf', 'الأداء']];
    return `${head}<div class="sv-tabs" role="tablist">${T.map(([k, t]) => `<button role="tab" aria-selected="${S.tab === k}" class="btn s ${S.tab === k ? 'p' : ''}" data-act="sc-tab" data-k="${k}">${t}</button>`).join('')}</div>
      ${S.err ? `<div class="gnote bad">${esc(S.err)} <button class="btn s" data-act="sc-reload">إعادة المحاولة</button></div>` : ''}${!S.d ? (S.err ? '' : '<p class="sub">جارٍ التحميل…</p>') : S.tab === 'pw' ? pwTab(S.d) : S.tab === 'close' ? closeTab(S.t) : S.tab === 'perf' ? perfTab(S.d) : allTab(S.d)}`;
  };

  ACT['sc-tab'] = (e) => { S.tab = e.dataset.k; render(true); };
  ACT['sc-reload'] = () => { S.list = null; load(true); };
  async function run(fn, a, ok) {
    modalBusy(true, 'جارٍ التنفيذ…');
    try { const r = await W.rpc(fn, a); S.t = r; closeModal(); W.bump('tacc'); toast(typeof ok === 'function' ? ok(r) : ok); if (S.list) S.list = await W.rpc('term_close_list'); load(true); render(true); } catch (e) { modalBusy(false); toast(errMsg(e, 'تعذر تنفيذ العملية.')); }
  }
  const why = (title, body, act, data, btn) => modal(`<h2>${title}</h2><p>${body}</p><label>السبب (يُحفظ في السجل)<input type="text" id="scR" maxlength="200"></label><div class="row"><button class="btn p" data-act="${act}" ${data}>${btn}</button><button class="btn" data-act="modal-close">إلغاء</button></div>`);
  const reason = () => { const v = ($('#scR').value || '').trim(); if (v.length < 4) { toast('اكتب السبب.'); $('#scR').focus(); return ''; } return v; };
  ACT['sc-edit'] = (e) => {
    const x = S.t.terms.find((t) => t.id === e.dataset.t); if (!x) return;
    modal(`<h2>إغلاق حسابات ${esc(x.name)}</h2><p class="sub">ينتهي الفصل ${dt(x.ends, x.ends_h)}. لتغيير تاريخي الفصل نفسه افتح «إدارة الأعوام والفصول».</p>
      <div class="row rw"><label>نهاية الدوام بالهجري<input type="text" id="scWH" dir="ltr" inputmode="numeric" placeholder="29/07/1448" value="${esc(x.work_end_h || '')}"></label><label>أو بالميلادي<input type="date" id="scW" value="${esc(x.work_end || '')}"></label></div>
      <div class="row rw"><label>بدء الإغلاق بالهجري<input type="text" id="scCH" dir="ltr" inputmode="numeric" placeholder="01/08/1448" value="${x.close_on ? esc(x.eff_h) : ''}"></label><label>أو بالميلادي<input type="date" id="scC" value="${esc(x.close_on || '')}"></label></div>
      <p class="sub">إن تُرك فارغاً بدأ الإغلاق في اليوم التالي لنهاية الفصل أو نهاية الدوام. ينفذ بعد منتصف الليل بتوقيت الرياض.</p>
      <label>الإشعار قبل الإغلاق بأيام<input type="text" id="scD" dir="ltr" value="${esc(x.days.join(', '))}" placeholder="7, 3, 1"></label>
      <label class="tck"><input type="checkbox" id="scA" ${x.auto ? 'checked' : ''}><span>تشغيل الإغلاق الآلي لهذا الفصل</span></label>
      <div class="row"><button class="btn p" data-act="sc-save" data-t="${esc(x.id)}">حفظ</button><button class="btn" data-act="modal-close">إلغاء</button></div>`);
    [['scW', 'scWH'], ['scC', 'scCH']].forEach(([g, h]) => $('#' + g).addEventListener('input', () => { $('#' + h).value = ''; }));
  };
  ACT['sc-save'] = (e) => { const v = (i) => $('#' + i).value.trim() || null, d = ($('#scD').value.replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).match(/\d+/g) || []).map(Number); run('term_close_save', { p_term: e.dataset.t, p: { work_end_h: v('scWH'), work_end: v('scW'), close_on_h: v('scCH'), close_on: v('scC'), days: d, auto: $('#scA').checked } }, 'حُفظ موعد الإغلاق.'); };
  ACT['sc-now'] = (e) => { const x = S.t.terms.find((t) => t.id === e.dataset.t); why(`إغلاق حسابات ${esc(x.name)} الآن`, `${x.plan ? `سيُغلق ${x.plan.todo} حساباً. ` : ''}لا يُحذف أي بيان، ويمكن التراجع من سجل العمليات.`, 'sc-now-ok', `data-t="${esc(x.id)}"`, 'إغلاق الحسابات'); };
  ACT['sc-now-ok'] = (e) => { const r = reason(); if (r) run('term_close_now', { p_term: e.dataset.t, p_reason: r }, 'أُغلقت الحسابات. راجع التقرير في سجل العمليات.'); };
  ACT['sc-undo'] = (e) => why('التراجع عن الإغلاق', 'تعود الحسابات التي أغلقتها هذه العملية ولم تُفعّل بعد، ويتوقف الإغلاق الآلي لهذا الفصل حتى تعيد تشغيله.', 'sc-undo-ok', `data-r="${e.dataset.r}"`, 'تراجع وإعادة التفعيل');
  ACT['sc-undo-ok'] = (e) => { const r = reason(); if (r) run('term_close_undo', { p_run: +e.dataset.r, p_reason: r }, (x) => `أُعيد تفعيل ${x.reopened} حساباً.`); };
  ACT['sc-one'] = (e) => why(`إعادة تفعيل الحساب ${esc(e.dataset.id)}`, 'يعود الحساب بحالته السابقة، ولا يشمله الإغلاق الآلي لهذا الفصل مرة أخرى.', 'sc-one-ok', `data-id="${esc(e.dataset.id)}"`, 'إعادة التفعيل');
  ACT['sc-one-ok'] = (e) => { const r = reason(); if (r) run('term_close_reopen', { p_tid: e.dataset.id, p_reason: r }, 'أُعيد تفعيل الحساب.'); };
  ACT['sc-list'] = async () => { try { S.list = await W.rpc('term_close_list'); render(true); } catch (e) { toast(errMsg(e, 'تعذر تحميل القائمة.')); } };
  ACT['sc-rep'] = async (e) => {
    try { const L = await W.rpc('term_close_list', { p_run: +e.dataset.r }), r = S.t.runs.find((x) => x.id === +e.dataset.r), k = r.rep;
      modal(`<h2>تقرير الإغلاق</h2><p>أُغلق ${r.n} حساباً، وتحقق الخادم من إغلاق ${k.verified}. الجلسات المتبقية لها: ${k.sessions_left}. بقي مفتوحاً: ${k.next} مسجلون في فصل لاحق، و${k.keep} مستثنون.</p>${(k.failed || []).length ? `<div class="gnote bad">تعذر إغلاق: ${k.failed.map((x) => esc(x.id + ' ' + x.err)).join('، ')}</div>` : ''}${table(['الرقم التدريبي', 'الاسم', 'حالته الآن'], L.map((x) => [`<bdi>${esc(x.id)}</bdi>`, esc(x.name || '—'), x.now === 'closed' ? chip('مغلق', 'mute') : x.now === 'disabled' ? chip('معطّل', 'bad') : chip('مفعّل', 'ok')]), 'لا حسابات.')}<div class="row"><button class="btn" data-act="modal-close">إغلاق</button></div>`);
    } catch (x) { toast(errMsg(x, 'تعذر تحميل التقرير.')); }
  };
})();
