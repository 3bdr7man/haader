/* ====================================================================
   منصة حاضر — مزامنة الدرجات من منصة مسار
   المدرب ينسخ «حزمة الدرجات» من مسار مرة واحدة ويلصقها هنا، فتبقى في قاعدة حاضر، ثم يزامن
   شعبة أو اختباراً أو مقرراً أو الكل، أو يعيد الحالات غير المكتملة وحدها، أو يفحص دون تنفيذ.
   كل وحدة (اختبار في شعبة) تُنفَّذ ثم يُطلب التحقق منها بطلب مستقل يقرأ المحفوظ فعلاً،
   فالحالة المعروضة نتيجة قراءة لا نتيجة اتصال. السجل دائم على الخادم (supabase/24_msync.sql).
   ==================================================================== */
if (document.getElementById('shell')) (() => {
  const W = window.HAADER_WEB || null;
  const MIR = () => !!(!W && window.HAADER_MIRROR && window.HAADER_MIRROR.rpc && A.rpcOn && A.rpcOn());
  const live = () => !!W || MIR();
  const SRV = (fn, a) => (W ? W.rpc(fn, a || {}) : MIR() ? window.HAADER_MIRROR.rpc(fn, a || {}) : Promise.reject(new Error('المزامنة من الرابط الرسمي، أو من نسخة Claude بحساب صاحب المنصة.')));
  const ar = (t) => /[؀-ۿ]/.test(t || '');
  const errMsg = (e, d) => (e && ar(e.message) ? e.message : d);
  const fmt = (iso) => { if (!iso) return '—'; try { return new Date(iso).toLocaleString('ar-SA-u-nu-latn', { timeZone: 'Asia/Riyadh', dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return iso; } };
  const S = { ov: null, err: '', busy: false, tab: 'sec', f: { course: '', crn: '', exam: '' }, over: 'none', run: null, plan: null, log: null, lf: {}, det: null, pasting: false };
  const PAST = () => !!(W && W.termView);

  NAV.forEach(([, items]) => { const i = items.findIndex((x) => x[0] === 'gsync'); if (i >= 0 && !items.some((x) => x[0] === 'msync')) items.splice(i, 0, ['msync', 'مزامنة الدرجات']); });

  /* ---------- النصوص والحالات ---------- */
  const MSG = {
    ok: ['ok', '✓', 'تمت المزامنة بنجاح', 'تمت المزامنة بنجاح، وتم رصد جميع الدرجات المستهدفة في منصة حاضر.'],
    fail: ['bad', '✕', 'لم تتم المزامنة', 'لم تتم المزامنة، لم يتم تحديث أي درجة. يرجى مراجعة سبب الخطأ والمحاولة مرة أخرى.'],
    partial: ['part', '!', 'تمت المزامنة جزئياً', 'تمت المزامنة جزئياً، تم رصد بعض الدرجات وتعذر رصد الدرجات المتبقية. يرجى مراجعة تقرير التفاصيل.'],
  };
  const chip = (st) => { const m = MSG[st]; return m ? `<span class="ms-c ${m[0]}">${m[1]} ${m[2]}</span>` : `<span class="ms-c run">… ${st === 'running' ? 'لم يكتمل التحقق' : esc(st || 'لم تُزامن بعد')}</span>`; };
  const PST = { new: ['تحتاج مزامنة', 'run'], same: ['مرصودة مسبقاً', 'ok'], up: ['مختلفة: مسار أعلى', 'part'], down: ['مختلفة: حاضر أعلى', 'part'], none: ['لا درجة', 'off'], wait: ['غير معتمدة في مسار', 'off'], mis: ['عدم مطابقة', 'bad'], err: ['خطأ', 'bad'], notel: ['غير قابل للرصد', 'off'], nosrc: ['غير موجود في مسار', 'off'] };
  const RST = { ok: ['رُصدت وتم التحقق', 'ok'], fail: ['لم تُرصد', 'bad'], same: ['مرصودة مسبقاً', 'ok'], kept: ['لم تُستبدل', 'part'], mis: ['عدم مطابقة', 'bad'], none: ['لا درجة', 'off'], wait: ['غير معتمدة في مسار', 'off'], notel: ['غير قابل للرصد', 'off'], nosrc: ['غير موجود في مسار', 'off'] };
  const tag = (m, k) => { const x = m[k] || [k, 'off']; return `<span class="ms-c ${x[1]}">${esc(x[0])}</span>`; };
  const uid = () => 'MS' + Date.now().toString(36) + '-' + Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => (b % 36).toString(36)).join('');
  const termName = () => (S.ov && S.ov.name) || '';

  async function load(force) {
    if (!live() || S.busy || (S.ov && !force)) return; S.busy = true;
    try { S.ov = await SRV('msync_overview'); S.err = ''; } catch (e) { S.err = errMsg(e, 'تعذر الاتصال بقاعدة حاضر. تحقق من الاتصال ثم أعد المحاولة.'); }
    S.busy = false; render(true);
  }
  const exams = () => (S.ov && S.ov.exams) || [];
  const units = () => exams().flatMap((x) => x.secs.map((s) => Object.assign({ ex: x }, s)));
  const courses = () => [...new Map(units().map((u) => [u.code || u.course, u.course])).entries()];
  /* الوحدات المختارة حسب التبويب */
  function picked(tab, f) {
    const U = units().filter((u) => u.may);
    if (tab === 'all') return U;
    if (tab === 'course') return U.filter((u) => (u.code || u.course) === f.course);
    if (tab === 'sec') return U.filter((u) => u.crn === f.crn);
    if (tab === 'exam') return U.filter((u) => u.ex.exam === f.exam);
    if (tab === 'retry') return U.filter((u) => u.last && ['fail', 'partial', 'running'].includes(u.last.status));
    return [];
  }

  /* ---------- تحميل حزمة مسار ---------- */
  function readPkg(txt) {
    const t = String(txt || ''), m = /MASAR-GRADES-1:([A-Za-z0-9+/=_-]+)/.exec(t);
    let j = null;
    try { j = m ? JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))) : JSON.parse(t); } catch (e) { throw new Error('النص الملصوق ليس حزمة درجات كاملة من مسار. انسخها من جديد من زر «نسخ حزمة المزامنة لحاضر».'); }
    if (!j || j.app !== 'masar-grades') throw new Error('هذه ليست حزمة درجات من منصة مسار.');
    return j;
  }
  async function loadPkg(txt) {
    let p; try { p = readPkg(txt); } catch (e) { toast(e.message); return; }
    /* التحذير قبل الإرسال: حزمة من فصل غير الفصل المحدد (والخادم يرفضها أيضاً) */
    if (S.ov && p.term !== S.ov.term) {
      const H = window.HAADER_TERMS, t = H && H.all ? H.all().find((x) => x.id === p.term) : null;
      modal(`<h2>الحزمة من فصل تدريبي آخر</h2><div class="gnote bad">درجات هذه الحزمة من <b>${esc(t ? H.label(t) : p.term || 'فصل غير محدد')}</b>، والفصل المحدد في حاضر هو <b>${esc(termName())}</b>. لا تُزامن درجات فصل داخل سجلات فصل آخر، فلم يُحمَّل شيء.</div><div class="row"><button class="btn p" data-act="modal-close">حسناً</button></div>`); return;
    }
    try {
      const r = await SRV('msync_load', { p_pkg: p }); S.pasting = false; S.plan = null; S.run = null; await load(true);
      toast(r.new ? `حُمّلت الحزمة: ${r.exams} اختبار، الجديد أو المحدَّث منها ${r.new}.` : 'الحزمة مطابقة لآخر حزمة محمّلة، فلم يتغير شيء.');
    } catch (e) { toast(errMsg(e, 'تعذر تحميل الحزمة.')); }
  }
  ACT['ms-paste'] = async () => { try { const t = await navigator.clipboard.readText(); if (/MASAR-GRADES-1:/.test(t)) { loadPkg(t); return; } } catch (e) { /* يُلصق يدوياً */ } S.pasting = !S.pasting; render(true); const x = $('#msTxt'); if (x) x.focus(); };
  ACT['ms-load'] = () => loadPkg(($('#msTxt') || {}).value);
  CHG['ms-file'] = async (el) => { const f = el.files && el.files[0]; if (f) loadPkg(await f.text()); el.value = ''; };

  /* ---------- الفحص دون تنفيذ ---------- */
  ACT['ms-check'] = async (e) => {
    const U = sel(e); if (!U.length) { toast('اختر ما تريد فحصه أولاً.'); return; }
    S.run = null; S.plan = { busy: true, items: [] }; render(true);
    try { for (const u of U) S.plan.items.push(await SRV('msync_plan', { p_exam: u.ex.exam, p_crn: u.crn })); S.plan.busy = false; }
    catch (x) { S.plan = { items: [], err: errMsg(x, 'تعذر الفحص.') }; }
    render(true); scrollTo0('msOut');
  };
  const scrollTo0 = (id) => setTimeout(() => { const x = document.getElementById(id); if (x) x.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 60);
  function sel(e) {
    const d = (e && e.dataset) || {};
    if (d.crn && d.exam) return units().filter((u) => u.may && u.crn === d.crn && u.ex.exam === d.exam);
    if (d.crn) return units().filter((u) => u.may && u.crn === d.crn);
    return picked(S.tab, S.f);
  }

  /* ---------- التنفيذ ---------- */
  ACT['ms-go'] = (e) => {
    const retry = !!e.dataset.retry, U = retry ? (S.run ? S.run.units.filter((u) => u.r && u.r.status !== 'ok').map((u) => u.u) : picked('retry', S.f)) : sel(e);
    if (!U.length) { toast('لا يوجد ما يُزامن في هذا الاختيار.'); return; }
    const no = U.filter((u) => u.error); if (no.length) { toast(no[0].error + '.'); return; }
    const need = U.reduce((n, u) => n + u.need, 0), diff = U.reduce((n, u) => n + u.diff, 0), ov = S.over;
    modal(`<h2>تأكيد المزامنة</h2><table><tbody><tr><th>الفصل التدريبي</th><td>${esc(termName())}</td></tr><tr><th>النطاق</th><td>${U.map((u) => `${esc(u.ex.title)}، الشعبة ${esc(u.crn)}، في ${esc(u.comp || '')}${u.item ? ' ← ' + esc(u.item) : ''}`).join('<br>')}</td></tr><tr><th>درجات جديدة</th><td>${need}</td></tr><tr><th>درجات مختلفة عن المحفوظ</th><td>${diff}${diff ? `، ${ov === 'none' ? 'لن تُستبدل' : ov === 'higher' ? 'يُستبدل منها الأقل بالأعلى فقط' : '<b>ستُستبدل كلها بدرجات مسار</b>'}` : ''}</td></tr></tbody></table>
      <div class="row"><button class="btn p" data-act="ms-run" data-u="${esc(U.map((u) => u.ex.exam + '|' + u.crn).join(','))}" ${retry ? 'data-retry="1"' : ''}>${retry ? 'إعادة المزامنة' : 'بدء المزامنة'}</button><button class="btn" data-act="modal-close">إلغاء</button></div>`);
  };
  ACT['ms-run'] = async (e) => {
    const keys = e.dataset.u.split(','), retry = !!e.dataset.retry; closeModal(); if (S.run && S.run.on) return;
    const all = units(), prev = S.run;
    const R = S.run = { on: true, stop: false, at: new Date().toISOString(), batch: uid(), retry, done: 0, units: keys.map((k) => { const [x, c] = k.split('|'); return { u: all.find((y) => y.ex.exam === x && y.crn === c) }; }).filter((x) => x.u) };
    S.plan = null; render(true); scrollTo0('msOut');
    for (const x of R.units) {
      if (R.stop) break;                                                   // الإيقاف بين الوحدات: ما بدأ يكتمل ويُتحقق منه
      const id = uid(); let only = null, parent = null; x.id = id;
      if (retry) {
        const pr = prev && prev.units.find((y) => y.u.ex.exam === x.u.ex.exam && y.u.crn === x.u.crn && y.r); let lines = pr ? pr.r.lines : null; parent = pr ? pr.r.id : (x.u.last || {}).id || null;
        if (!lines && parent) { try { lines = ((await SRV('msync_run_get', { p_id: parent })) || {}).lines; } catch (er) { /* */ } }
        if (lines) only = lines.filter((l) => !['ok', 'same', 'nosrc'].includes(l.res)).map((l) => l.id).filter(Boolean);
      }
      try {
        await twice(() => SRV('msync_exec', { p_id: id, p_exam: x.u.ex.exam, p_crn: x.u.crn, p_over: S.over, p_only: only, p_batch: R.batch, p_parent: parent }));
        x.r = await twice(() => SRV('msync_verify', { p_id: id }));
      } catch (er) { x.r = { id, status: 'fail', error: errMsg(er, 'انقطع الاتصال بحاضر قبل التحقق. أعد المزامنة؛ ما رُصد لن يُكرر.'), lines: [], title: x.u.ex.title, crn: x.u.crn, course: x.u.course, at: R.at, n_all: 0, n_ok: 0, n_fail: 0, n_exist: 0, n_kept: 0, n_mismatch: 0, n_none: 0, n_target: 0 }; }
      R.done++; paintProg(R);
    }
    R.on = false; R.end = new Date().toISOString(); S.log = null; await load(true);
    if (W) W.bump('gmarks'); else if (window.HAADER_MIRROR) setTimeout(() => window.HAADER_MIRROR.pull(false), 300);
    const st = overall(R); toast(MSG[st][3]);
  };
  /* انقطاع عابر: يُعاد الطلب نفسه بمعرّفه نفسه، والخادم لا ينفذه مرتين */
  async function twice(fn) { try { return await fn(); } catch (e) { if (e && e.status === 0) { await new Promise((r) => setTimeout(r, 1500)); return fn(); } throw e; } }
  ACT['ms-stop'] = () => { if (S.run) { S.run.stop = true; render(true); } };
  const overall = (R) => { const s = R.units.filter((x) => x.r).map((x) => x.r.status); if (!s.length) return 'fail'; if (s.every((x) => x === 'ok') && s.length === R.units.length) return 'ok'; return s.every((x) => x === 'fail') ? 'fail' : 'partial'; };
  function paintProg(R) { const p = document.getElementById('msProg'); if (!p) { render(true); return; } const v = Math.round((R.done / R.units.length) * 100); p.querySelector('i').style.width = v + '%'; p.setAttribute('aria-valuenow', v); const t = document.getElementById('msProgT'); if (t) t.textContent = progText(R); }
  const progText = (R) => `${Math.round((R.done / R.units.length) * 100)}%، أُنجز ${R.done} من ${R.units.length}${R.done < R.units.length ? `، الآن: ${R.units[R.done].u.ex.title}، الشعبة ${R.units[R.done].u.crn}` : ''}`;

  /* ---------- العرض ---------- */
  const lineTable = (L, M, key, over) => `<div class="tw"><table class="ms-t"><thead><tr><th class="n">م</th><th>المتدرب</th><th class="n">الرقم التدريبي</th><th class="n">درجة مسار</th><th class="n">المحوّلة</th><th class="n">قبلها في حاضر</th>${over ? '<th class="n">الآن في حاضر</th>' : ''}<th>الحالة</th><th>السبب</th></tr></thead><tbody>${L.map((l, i) => `<tr><td class="n">${i + 1}</td><td>${esc(l.name || '')}</td><td class="n">${esc(l.id || '—')}</td><td class="n">${l.src == null ? '—' : `${l.src} / ${l.srcMax}`}</td><td class="n">${l.v ?? '—'}</td><td class="n">${l.old ?? '—'}</td>${over ? `<td class="n">${l.now ?? '—'}</td>` : ''}<td>${tag(M, l[key])}</td><td><small>${esc(l.msg || '')}</small></td></tr>`).join('')}</tbody></table></div>`;
  function runReport(r) {
    const k = (v, t) => `<div><b>${v}</b><small>${t}</small></div>`;
    return `<section class="panel ms-r"><div class="row between"><div><h3>${esc(r.title || '')}، الشعبة ${esc(r.crn)}</h3><div class="sub">${esc(r.course || '')}${r.target ? '، ' + esc(r.target) : ''}</div></div>${chip(r.status)}</div>
      ${r.error ? `<div class="gnote bad">السبب: ${esc(r.error)}</div>` : ''}
      <div class="ms-k">${k(r.n_target + r.n_exist, 'المتدربون المستهدفون')}${k(r.n_ok, 'تمت مزامنتها')}${k(r.n_fail + r.n_mismatch + r.n_kept, 'لم تتم مزامنتها')}${k(r.n_exist, 'كانت موجودة مسبقاً')}${k(r.n_kept, 'مختلفة لم تُستبدل')}${k(r.n_mismatch, 'عدم مطابقة')}${k(r.n_fail, 'أخطاء')}${k(r.n_none, 'بلا درجة معتمدة')}</div>
      <div class="sub">بدأت ${esc(fmt(r.at))}، وانتهت ${esc(fmt(r.done_at))}، رقم العملية <span dir="ltr">${esc(r.id)}</span></div>
      ${(r.lines || []).length ? `<details ${r.status === 'ok' ? '' : 'open'}><summary>تفاصيل المتدربين (${r.lines.length})</summary>${lineTable(r.lines, RST, 'res', true)}</details>` : ''}</section>`;
  }
  function out() {
    if (S.plan) return `<div id="msOut">${S.plan.err ? `<div class="gnote bad">${esc(S.plan.err)}</div>` : `<div class="gnote info">${S.plan.busy ? 'جارٍ الفحص…' : 'هذا فحص فقط: لم تُكتب أي درجة.'}</div>${S.plan.items.map((p) => `<section class="panel"><h3>${esc(p.title)}، الشعبة ${esc(p.crn)}</h3><div class="sub">${esc(p.course || '')}، ${esc(p.comp || 'الخانة غير محددة')}${p.item ? ' ← ' + esc(p.item) : ''}${p.max ? ` من ${p.max}` : ''}</div>${p.error || p.gate ? `<div class="gnote bad">${esc(p.error || p.gate)}</div>` : ''}${lineTable(p.lines, PST, 'st')}</section>`).join('')}`}</div>`;
    const R = S.run; if (!R) return '';
    if (R.on) return `<section class="panel" id="msOut"><h2>${R.stop ? 'يتوقف بعد إكمال العملية الجارية…' : 'المزامنة جارية'}</h2><div class="tpb ms-p" id="msProg" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round((R.done / R.units.length) * 100)}"><i style="width:${Math.round((R.done / R.units.length) * 100)}%"></i></div><div class="row between"><span id="msProgT" role="status">${esc(progText(R))}</span><button class="btn d" data-act="ms-stop" ${R.stop ? 'disabled' : ''}>إيقاف المزامنة</button></div><div class="sub">الإيقاف آمن: ما بدأ رصده يكتمل ويُتحقق منه، ولا يبدأ غيره.</div></section>`;
    const st = overall(R), m = MSG[st], left = R.units.filter((x) => !x.r).length, bad = R.units.some((x) => x.r && x.r.status !== 'ok');
    return `<div id="msOut"><div class="ms-b ${m[0]}" role="alert"><span class="ms-i" aria-hidden="true">${m[1]}</span><div><b>${m[2]}</b><p>${m[3]}</p>${left ? `<p>أوقفت المزامنة قبل ${left} من العمليات المختارة، فلم تبدأ.</p>` : ''}</div></div>
      <div class="row">${bad || left ? '<button class="btn p" data-act="ms-go" data-retry="1">إعادة مزامنة الحالات غير المكتملة</button>' : ''}<button class="btn" data-act="ms-x">تصدير التقرير Excel</button><button class="btn" data-act="ms-done">إغلاق التقرير</button></div>${R.units.filter((x) => x.r).map((x) => runReport(x.r)).join('')}</div>`;
  }
  ACT['ms-done'] = () => { S.run = null; S.plan = null; render(true); };
  const repSheets = (L) => { const s1 = [['رقم العملية', 'الفصل التدريبي', 'المقرر', 'الشعبة', 'الاختبار', 'خانة الرصد', 'المستهدفون', 'تمت مزامنتها', 'لم تتم', 'موجودة مسبقاً', 'مختلفة لم تُستبدل', 'عدم مطابقة', 'أخطاء', 'البدء', 'الانتهاء', 'المستخدم', 'الحالة', 'السبب']], s2 = [['رقم العملية', 'الاختبار', 'الشعبة', 'المتدرب', 'الرقم التدريبي', 'درجة مسار', 'من', 'المحوّلة', 'قبلها في حاضر', 'الآن في حاضر', 'الحالة', 'السبب']];
    L.forEach((r) => { s1.push([r.id, r.term || '', r.course || '', r.crn, r.title || '', r.target || '', r.n_target + r.n_exist, r.n_ok, r.n_fail + r.n_mismatch + r.n_kept, r.n_exist, r.n_kept, r.n_mismatch, r.n_fail, fmt(r.at), fmt(r.done_at), r.by_name || '', (MSG[r.status] || [0, 0, r.status])[2], r.error || '']); (r.lines || []).forEach((l) => s2.push([r.id, r.title || '', r.crn, l.name || '', l.id || '', l.src ?? '', l.srcMax ?? '', l.v ?? '', l.old ?? '', l.now ?? '', (RST[l.res] || [l.res || ''])[0], l.msg || ''])); });
    return [['ملخص العمليات', s1], ['تفاصيل المتدربين', s2]]; };
  ACT['ms-x'] = () => window.HAADER_XL(repSheets(S.run.units.filter((x) => x.r).map((x) => x.r)), 'تقرير مزامنة الدرجات.xlsx');

  /* خانة الرصد */
  ACT['ms-target'] = (e) => {
    const x = exams().find((y) => y.exam === e.dataset.exam); if (!x) return; S.tg = x.exam;
    const c0 = x.secs.map((s) => s.crn).find((c) => S.ov.comps[c]), D = S.ov.comps[c0] || { comps: [], items: {} }, opts = [];
    (D.comps || []).forEach((c) => { const it = (D.items || {})[c.k]; if (Array.isArray(it)) it.forEach((i) => opts.push([c.k, i.n, `${c.k} ← ${i.n} (من ${i.max})`])); else opts.push([c.k, '', `${c.k}: ${c.desc || ''} (من ${c.max})`]); });
    const t = x.target || {};
    modal(`<h2>خانة الرصد: ${esc(x.title)}</h2><div class="sub">درجة الاختبار في مسار من ${x.max}، وتُحوَّل بالتناسب إلى حد الخانة المختارة. لا يُخصص لخانة واحدة أكثر من اختبار.</div>
      <label>الخانة في توزيع درجات حاضر<select id="mtK"><option value="">اختر الخانة</option>${opts.map((o) => `<option value="${esc(o[0] + '|' + o[1])}" ${t.comp === o[0] && (t.item || '') === o[1] ? 'selected' : ''}>${esc(o[2])}</option>`).join('')}</select></label>
      <label>التقريب<select id="mtS">${[[0.01, 'منزلتان عشريتان'], [0.25, 'أقرب ربع درجة'], [0.5, 'أقرب نصف درجة'], [1, 'أقرب درجة']].map(([v, l]) => `<option value="${v}" ${+(t.step || 0.01) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <div class="row"><button class="btn p" data-act="ms-target-ok">حفظ</button><button class="btn" data-act="modal-close">إلغاء</button></div>`);
  };
  ACT['ms-target-ok'] = async () => { const [c, i] = (($('#mtK') || {}).value || '').split('|'); if (!c) { toast('اختر الخانة.'); return; } modalBusy(true, 'جارٍ الحفظ…'); try { S.ov = await SRV('msync_target', { p_exam: S.tg, p_comp: c, p_item: i || '', p_step: +$('#mtS').value }); closeModal(); render(true); toast('حُفظت خانة الرصد.'); } catch (e) { modalBusy(false); toast(errMsg(e, 'تعذر الحفظ.')); } };

  /* بطاقات الشعب */
  const row = (a, b) => `<div><dt>${a}</dt><dd>${b}</dd></div>`;
  function secCards(U) {
    const by = new Map(); U.forEach((u) => { if (!by.has(u.crn)) by.set(u.crn, []); by.get(u.crn).push(u); });
    return [...by.entries()].map(([crn, L]) => { const sum = (k) => L.reduce((n, u) => n + (u[k] || 0), 0), one = L[0], may = L.some((u) => u.may);
      return `<article class="ms-card"><header><b>الشعبة ${esc(crn)}</b><span>${esc(one.course || '')}</span></header><dl>${row('رمز المقرر', esc(one.code || '—'))}${row('الفصل التدريبي', esc(termName()))}${row('شعبة مسار', esc(one.sec || '—'))}${row('عدد المتدربين', Math.max(...L.map((u) => u.n)))}${row('الدرجات في مسار', sum('masar'))}${row('المرصودة في حاضر', sum('haader'))}${row('تحتاج إلى مزامنة', `<b class="${sum('need') ? 'hot' : ''}">${sum('need')}</b>`)}</dl>
        <ul>${L.map((u) => `<li><div><b>${esc(u.ex.title)}</b><small>${u.error ? `<span class="badt">${esc(u.error)}</span>` : `${esc(u.comp || '')}${u.item ? ' ← ' + esc(u.item) : ''} من ${u.max}، تحتاج ${u.need}${u.diff ? `، مختلفة ${u.diff}` : ''}${u.prob ? `، مشكلات ${u.prob}` : ''}`}</small></div><div>${u.last ? chip(u.last.status) : ''}${u.may ? `<button class="btn s" data-act="ms-check" data-crn="${esc(crn)}" data-exam="${esc(u.ex.exam)}">فحص</button><button class="btn s" data-act="ms-target" data-exam="${esc(u.ex.exam)}">الخانة</button>` : ''}</div></li>`).join('')}</ul>
        ${may ? `<footer><button class="btn p" data-act="ms-go" data-crn="${esc(crn)}" ${L.some((u) => u.error) || (S.run && S.run.on) ? 'disabled' : ''}>بدء مزامنة الشعبة</button><button class="btn" data-act="ms-check" data-crn="${esc(crn)}">فحص الدرجات</button></footer>` : '<footer><small class="sub">للاطلاع: الرصد لمدرب الشعبة.</small></footer>'}</article>`; }).join('');
  }
  const TABS = [['sec', 'شعبة محددة'], ['exam', 'اختبار محدد'], ['course', 'مقرر محدد'], ['all', 'جميع المقررات'], ['retry', 'غير المكتملة'], ['log', 'سجل العمليات']];
  ACT['ms-tab'] = (e) => { S.tab = e.dataset.k; if (S.run && !S.run.on) S.run = null; S.plan = null; if (S.tab === 'log') loadLog(); render(true); };
  CHG['ms-f'] = (el) => { S.f[el.dataset.k] = el.value; S.plan = null; render(true); };
  CHG['ms-over'] = (el) => { S.over = el.value; render(true); };

  function picker() {
    const U = units(), t = S.tab, crns = [...new Set(U.map((u) => u.crn))];
    if (!S.f.exam && exams()[0]) S.f.exam = exams()[0].exam; if (!S.f.course && courses()[0]) S.f.course = courses()[0][0];
    const sl = (k, l, o) => `<label>${l}<select data-change="ms-f" data-k="${k}">${o.map(([v, x]) => `<option value="${esc(v)}" ${S.f[k] === v ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>`;
    const ov = `<label>الدرجات المختلفة عن المحفوظ في حاضر<select data-change="ms-over">${[['none', 'لا تُستبدل'], ['higher', 'يُستبدل الأقل بالأعلى فقط'], ['all', 'تُستبدل كلها بدرجات مسار']].map(([v, x]) => `<option value="${v}" ${S.over === v ? 'selected' : ''}>${x}</option>`).join('')}</select></label>`;
    if (t === 'sec') { const L = S.f.crn ? U.filter((u) => u.crn === S.f.crn) : U; return `<section class="panel"><div class="row">${sl('crn', 'الشعبة', [['', 'كل شعبي']].concat(crns.map((c) => [c, `${c} ${(U.find((u) => u.crn === c) || {}).course || ''}`])))}${ov}</div></section><div class="ms-grid">${secCards(L)}</div>`; }
    const P = picked(t, S.f), need = P.reduce((n, u) => n + u.need, 0), diff = P.reduce((n, u) => n + u.diff, 0), lab = { exam: 'مزامنة الاختبار', course: 'مزامنة المقرر', all: 'مزامنة جميع المقررات', retry: 'إعادة مزامنة الحالات غير المكتملة' }[t];
    return `<section class="panel"><div class="row">${t === 'exam' ? sl('exam', 'الاختبار', exams().map((x) => [x.exam, x.title])) : t === 'course' ? sl('course', 'المقرر', courses().map(([k, n]) => [k, `${n} (${k})`])) : ''}${ov}</div>
      <p>${P.length ? `${P.length} عملية (اختبار في شعبة)، درجات جديدة ${need}${diff ? `، ومختلفة ${diff}` : ''}.` : t === 'retry' ? 'لا توجد عمليات غير مكتملة.' : 'لا توجد شعب مسندة إليك في هذا الاختيار.'}</p>
      ${P.length ? `<div class="tw"><table><thead><tr><th>الاختبار</th><th class="n">الشعبة</th><th>المقرر</th><th>الخانة</th><th class="n">مسار</th><th class="n">حاضر</th><th class="n">تحتاج</th><th>آخر عملية</th></tr></thead><tbody>${P.map((u) => `<tr><td>${esc(u.ex.title)}</td><td class="n">${esc(u.crn)}</td><td>${esc(u.course || '')}</td><td>${u.error ? `<span class="badt">${esc(u.error)}</span>` : esc(u.comp || '') + (u.item ? ' ← ' + esc(u.item) : '')} <button class="btn s" data-act="ms-target" data-exam="${esc(u.ex.exam)}">تغيير</button></td><td class="n">${u.masar}</td><td class="n">${u.haader}</td><td class="n">${u.need}</td><td>${u.last ? chip(u.last.status) : '—'}</td></tr>`).join('')}</tbody></table></div>
      <div class="row"><button class="btn p" data-act="ms-go" ${t === 'retry' ? 'data-retry="1"' : ''} ${S.run && S.run.on ? 'disabled' : ''}>${lab}</button><button class="btn" data-act="ms-check">فحص دون تنفيذ</button></div>` : ''}</section>`;
  }

  /* ---------- السجل ---------- */
  async function loadLog() { try { S.log = { rows: await SRV('msync_log', { p: S.lf }) }; } catch (e) { S.log = { err: errMsg(e, 'تعذر تحميل السجل.'), rows: [] }; } render(true); }
  CHG['ms-lf'] = (el) => { S.lf[el.dataset.k] = el.value; loadLog(); };
  ACT['ms-det'] = async (e) => { try { const r = await SRV('msync_run_get', { p_id: e.dataset.id }); modal(`<h2>تفاصيل العملية</h2>${runReport(r)}<div class="row"><button class="btn" data-act="ms-det-x">تصدير Excel</button><button class="btn" data-act="modal-close">إغلاق</button></div>`, 'wide'); S.det = r; } catch (x) { toast(errMsg(x, 'تعذر فتح العملية.')); } };
  ACT['ms-det-x'] = () => window.HAADER_XL(repSheets([S.det]), `عملية ${S.det.id}.xlsx`);
  ACT['ms-log-x'] = () => window.HAADER_XL([repSheets(S.log.rows)[0]], 'سجل مزامنة الدرجات.xlsx');
  function logView() {
    const H = window.HAADER_TERMS, T = H && H.all ? H.all().filter((t) => t.status !== 'future') : [], L = S.log, R = (L && L.rows) || [], f = S.lf;
    if (!('term' in f)) f.term = (S.ov && S.ov.term) || '';
    const u = (k) => [...new Set(R.map((r) => r[k]).filter(Boolean))]; ['code', 'crn'].forEach((k) => { S['u' + k] = [...new Set((S['u' + k] || []).concat(u(k)))].sort(); });
    const sl = (k, l, o) => `<label>${l}<select data-change="ms-lf" data-k="${k}"><option value="">الكل</option>${o.map(([v, x]) => `<option value="${esc(v)}" ${f[k] === v ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>`;
    return `<section class="panel"><div class="row">${T.length ? sl('term', 'الفصل التدريبي', T.map((t) => [t.id, H.label(t)])) : ''}${sl('code', 'المقرر', (S.ucode || []).map((x) => [x, x]))}${sl('crn', 'الشعبة', (S.ucrn || []).map((x) => [x, x]))}${sl('status', 'الحالة', Object.entries(MSG).map(([k, m]) => [k, m[2]]))}<label>من تاريخ<input type="date" data-change="ms-lf" data-k="from" value="${esc(f.from || '')}"></label><label>إلى تاريخ<input type="date" data-change="ms-lf" data-k="to" value="${esc(f.to || '')}"></label><label>بحث<input type="search" data-change="ms-lf" data-k="q" value="${esc(f.q || '')}"></label>${R.length ? '<button class="btn s" data-act="ms-log-x">تصدير Excel</button>' : ''}</div></section>
      ${!L ? '<div class="sub">جارٍ التحميل…</div>' : L.err ? `<div class="gnote bad">${esc(L.err)}</div>` : `<section class="panel"><h2>${R.length} عملية</h2>${R.length ? `<div class="tw"><table><thead><tr><th>الوقت</th><th>المستخدم</th><th>المقرر</th><th class="n">الشعبة</th><th>الاختبار</th><th class="n">ناجحة</th><th class="n">فاشلة</th><th>الحالة</th><th>الخطأ</th><th></th></tr></thead><tbody>${R.map((r) => `<tr><td class="n">${esc(fmt(r.at))}</td><td>${esc(r.by_name || '')}</td><td>${esc(r.course || '')}<br><small class="sub">${esc(r.code || '')}</small></td><td class="n">${esc(r.crn)}</td><td>${esc(r.title)}</td><td class="n">${r.n_ok}</td><td class="n">${r.n_fail + r.n_mismatch + r.n_kept}</td><td>${chip(r.status)}</td><td><small>${esc(r.error || '')}</small></td><td><button class="btn s" data-act="ms-det" data-id="${esc(r.id)}">التفاصيل</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="sub">لا توجد عمليات بهذه التصفية.</div>'}</section>`}`;
  }

  VIEWS.msync = () => {
    const head = `<div class="head"><div><h1>مزامنة الدرجات</h1><div class="sub">رصد نتائج اختبارات «مسار» المعتمدة في درجات حاضر، لكل شعبة على حدة، مع التحقق بعد الحفظ.</div></div></div>`;
    if (!live()) return head + '<div class="gnote info">المزامنة من الرابط الرسمي للمنصة، أو من نسخة Claude بحساب صاحبها.</div>';
    if (isViewer()) return head + '<div class="gnote info">حساب الاطلاع لا يعرض الدرجات.</div>';
    if (PAST()) return head + '<div class="gnote warn">تعرض الآن فصلاً غير الفصل الحالي. المزامنة تعمل على الفصل الحالي وحده، وسجل العمليات السابقة أدناه.</div>' + (S.log || (S.lf.term = W.termView, loadLog()), logView());
    if (S.err) return head + `<div class="gnote bad">${esc(S.err)} <button class="btn s" data-act="ms-reload">إعادة المحاولة</button></div>`;
    if (!S.ov) { load(); return head + '<div class="sub">جارٍ التحميل…</div>'; }
    if (!S.ov.allowed) return head + '<div class="gnote warn">مزامنة الدرجات من مسار معطلة أو غير مصرح بها لحسابك. يديرها مسؤول المنصة من «تكامل الأنظمة والمزامنة».</div>' + (S.tab === 'log' ? logView() : '');
    const X = exams(), last = X.map((x) => x.at).sort().pop();
    const src = `<section class="panel ms-src"><div class="row between"><div><b>درجات مسار المحمّلة في ${esc(termName())}</b><div class="sub">${X.length ? `${X.length} اختبار، آخر تحميل ${esc(fmt(last))}` : 'لم تُحمَّل درجات بعد. في مسار: مركز الاختبارات ← «مزامنة حاضر» ← «نسخ حزمة المزامنة لحاضر»، ثم الصقها هنا.'}</div></div><div class="row"><button class="btn ${X.length ? '' : 'p'}" data-act="ms-paste">لصق حزمة مسار</button><label class="btn ms-f">من ملف<input type="file" accept=".json,.txt" data-change="ms-file" hidden></label></div></div>${S.pasting ? '<label>الصق الحزمة هنا<textarea id="msTxt" rows="4" dir="ltr"></textarea></label><div class="row"><button class="btn p" data-act="ms-load">تحميل</button></div>' : ''}</section>`;
    const tabs = `<div class="ms-tabs" role="tablist">${TABS.map(([k, l]) => `<button role="tab" aria-selected="${S.tab === k}" data-act="ms-tab" data-k="${k}">${l}${k === 'retry' && picked('retry').length ? ` <i>${picked('retry').length}</i>` : ''}</button>`).join('')}</div>`;
    return head + src + tabs + out() + (S.tab === 'log' ? logView() : X.length ? (S.run && S.run.on ? '' : picker()) : '<div class="gnote info">بعد تحميل الحزمة تظهر هنا شعبك واختباراتك.</div>');
  };
  ACT['ms-reload'] = () => { S.err = ''; S.ov = null; load(true); };
  window.HAADER_MSYNC = { S, readPkg, load };

  document.head.insertAdjacentHTML('beforeend', `<style>
    .ms-c{display:inline-block;padding:2px 9px;border-radius:99px;font-size:12px;font-weight:700;white-space:nowrap;background:#eceff3;color:#46505c}.ms-c.ok{background:#dff3e6;color:#12603a}.ms-c.bad{background:#fbe1e1;color:#97201f}.ms-c.part{background:#fdeccf;color:#8a4a00}.ms-c.run{background:#e3ecfb;color:#1d4f91}
    .ms-b{display:flex;gap:14px;align-items:flex-start;padding:16px 18px;border-radius:16px;margin:12px 0;border:1px solid}.ms-b p{margin:4px 0 0}.ms-b b{font-size:17px}.ms-i{font-size:22px;line-height:1;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;color:#fff;flex:none}
    .ms-b.ok{background:#e9f7ee;border-color:#a9d9bb;color:#0f4f30}.ms-b.ok .ms-i{background:#17804a}.ms-b.bad{background:#fdecec;border-color:#eeb4b3;color:#7c1a19}.ms-b.bad .ms-i{background:#b3302e}.ms-b.part{background:#fff4e0;border-color:#f0cd94;color:#6f3c00}.ms-b.part .ms-i{background:#b96a00}
    .ms-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:12px 0}.ms-tabs button{font:inherit;font-weight:700;font-size:13.5px;padding:8px 14px;border-radius:11px;border:1px solid var(--line);background:var(--surface);color:inherit;cursor:pointer;min-height:40px}.ms-tabs button[aria-selected="true"]{background:var(--pri);border-color:var(--pri);color:#fff}.ms-tabs i{font-style:normal;background:#b3302e;color:#fff;border-radius:99px;padding:0 7px;font-size:11.5px}
    .ms-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:14px;margin:12px 0}.ms-card{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:16px;display:flex;flex-direction:column;gap:10px;min-width:0}.ms-card header{display:grid}.ms-card header b{font-size:17px}
    .ms-card dl{display:grid;grid-template-columns:1fr 1fr;gap:6px 14px;margin:0;font-size:13px}.ms-card dl>div{display:flex;justify-content:space-between;gap:8px;border-bottom:1px dashed var(--line);padding-bottom:4px}.ms-card dt{opacity:.75}.ms-card dd{margin:0;font-weight:700;text-align:end}.ms-card .hot{color:#1d4f91;font-size:16px}
    .ms-card ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}.ms-card li{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:13px}.ms-card li>div{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.ms-card li>div:first-child{display:grid;gap:1px}.ms-card footer{display:flex;gap:8px;flex-wrap:wrap;margin-top:auto;padding-top:4px}.badt{color:#97201f}
    .ms-k{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin:10px 0}.ms-k>div{border:1px solid var(--line);border-radius:11px;padding:8px 10px;display:grid}.ms-k b{font-size:20px;font-variant-numeric:tabular-nums}.ms-k small{font-size:11.5px;opacity:.8}.ms-p{height:14px}.ms-f{cursor:pointer}.ms-src textarea{width:100%}.ms-r h3{margin:0}
    @media (max-width:700px){.ms-grid{grid-template-columns:1fr}.ms-card dl{grid-template-columns:1fr}}
  </style>`);
})();
