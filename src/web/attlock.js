/* ====================================================================
   منصة حاضر — إغلاق تحضير الفصل وإعادة فتحه
   المنع في الخادم (supabase/42_attlock.sql)، وهنا العرض: رسالة واضحة بدل أزرار لا تعمل،
   ولوحة مسؤول المنصة: إغلاق الآن أو في وقت محدد، وإعادة فتح شعبة أو الكل بسبب يُحفظ في السجل.
   ==================================================================== */
if (document.getElementById('shell') && window.HAADER_WEB) (() => {
  const W = window.HAADER_WEB, K = { s: null, at: 0, busy: false, err: '' };
  const RPC = (f, a) => W.rpc(f, a || {}), errT = (e, d) => (e && /[\u0600-\u06FF]/.test(e.message || '') ? e.message : d);
  const TM = (iso) => new Date(iso).toLocaleString('ar-SA-u-nu-latn-ca-gregory', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' });
  const on = () => !!(K.s && K.s.at && !W.termView && Date.now() >= new Date(K.s.at).getTime());
  const locked = (crn) => on() && !K.s.open.includes(String(crn));
  const WHY = 'أُغلق تحضير الفصل. السجلات للاطلاع، ويعيد مسؤول المنصة الفتح عند الحاجة';
  window.HAADER_ATTLOCK = { why: (crn) => (locked(crn) ? WHY : ''), locked, on, state: () => K.s, load: () => load(true) };

  async function load(force) {
    if (K.busy || !A.me || !A.fresh || W.termView || (!force && K.at && Date.now() - K.at < 180000)) return;
    K.busy = true; const was = JSON.stringify([K.s && K.s.at, K.s && K.s.open, K.s && K.s.log]);
    try { K.s = await RPC('att_lock_state'); K.err = ''; } catch (e) { K.err = errT(e, 'تعذر تحميل حالة إغلاق التحضير.'); }
    K.busy = false; K.at = Date.now();
    const f = document.activeElement, typing = f && /^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName);
    if (JSON.stringify([K.s && K.s.at, K.s && K.s.open, K.s && K.s.log]) !== was && (force || (!typing && !document.getElementById('modal')))) render(true);
  }

  /* ---------- العرض ---------- */
  const secs = () => (A.m ? A.m.sections.map((s) => s.crn) : []);
  function banner() {
    const s = K.s; if (!s || !s.at || W.termView) return '';
    if (!on()) return `<div class="gnote warn" id="alBar"><b>يُغلق تحضير الفصل ${esc(TM(s.at))}.</b> أكمل ما ينقص من التحضير قبل هذا الموعد.</div>`;
    const op = secs().filter((c) => s.open.includes(c));
    return `<div class="gnote info" id="alBar"><b>أُغلق تحضير الفصل منذ ${esc(TM(s.at))}.</b> السجلات محفوظة للاطلاع والتقارير، وتوقف رفع التحضير والحرمان إلى رايات.${op.length ? ` مفتوحة استثناءً: <span class="n">${op.map(esc).join('، ')}</span>.` : ''}</div>`;
  }
  const ACTN = { close: 'إغلاق', open: 'إعادة فتح الكل', open_sec: 'فتح شعبة', close_sec: 'إغلاق شعبة' };
  function adminBox() {
    if (!isAdmin() || W.termView || !K.s) return '';
    const s = K.s, L = secs();
    const row = (c) => { const x = A.m.secBy[c], op = !locked(c); return `<tr><td>${esc(x.course)}</td><td class="n">${esc(c)}</td><td><span class="chip ${op ? 'warn' : 'ok'}">${op ? 'مفتوحة' : 'مغلقة'}</span></td><td><button class="btn s" data-act="al-sec" data-crn="${esc(c)}" data-k="${op ? 'close_sec' : 'open_sec'}">${op ? 'إغلاق الشعبة' : 'فتح الشعبة'}</button></td></tr>`; };
    return `<details class="panel" id="alBox"><summary><b>إغلاق التحضير وإعادة الفتح</b> <span class="chip ${on() ? 'ok' : s.at ? 'warn' : ''}">${on() ? 'مغلق' : s.at ? 'مجدول' : 'مفتوح'}</span></summary>
      <p class="sub">الإغلاق يمنع إضافة حالات الحضور وتعديلها وإنشاء رموز QR في الفصل الحالي، ولا يغيّر أي سجل. ويتوقف معه رفع التحضير إلى رايات. لا يشمل الدرجات، ويبدأ الفصل القادم مفتوحاً.</p>
      <div class="row">${s.at ? '<button class="btn" data-act="al-open">إعادة فتح التحضير لكل الشعب</button>' : ''}${on() ? '' : `<button class="btn p" data-act="al-close">${s.at ? 'تغيير موعد الإغلاق' : 'إغلاق التحضير'}</button>`}</div>
      ${on() && L.length ? `<div class="tw"><table><thead><tr><th>المقرر</th><th class="n">الشعبة</th><th>التحضير</th><th>الإجراء</th></tr></thead><tbody>${L.map(row).join('')}</tbody></table></div>` : ''}
      ${(s.log || []).length ? `<h3>سجل الإغلاق والفتح</h3><div class="tw"><table><thead><tr><th>الوقت</th><th>العملية</th><th>المنفّذ</th><th>السبب</th></tr></thead><tbody>${s.log.map((x) => `<tr><td>${esc(TM(x.at))}</td><td>${ACTN[x.act]}${x.crns && x.crns.length ? ` <span class="n">${x.crns.map(esc).join('، ')}</span>` : ''}${x.act === 'close' && x.lock_at && new Date(x.lock_at) - new Date(x.at) > 60000 ? ` <small>يبدأ ${esc(TM(x.lock_at))}</small>` : ''}</td><td>${esc(x.by_name || '')}</td><td>${esc(x.why || '')}</td></tr>`).join('')}</tbody></table></div>` : ''}</details>`;
  }
  const form = (t, body, act, btn, data) => modal(`<h2>${t}</h2><div class="stack">${body}<label>السبب (إلزامي، ويُحفظ في السجل)<input type="text" id="alW" maxlength="300"></label><div class="err" id="alE" role="alert" hidden></div><div class="row"><button class="btn p" data-act="${act}" ${data || ''}>${btn}</button><button class="btn" data-act="modal-close">إلغاء</button></div></div>`);
  ACT['al-close'] = () => { const due = K.s.due || 0; form('إغلاق تحضير الفصل', `<p>يتوقف تسجيل الحضور وتعديله في كل الشعب، ولا يتغير أي سجل.</p>${due ? `<div class="gnote warn">ما زالت ${due} من المحاضرات المنتهية ناقصة التحضير، وتبقى ناقصة كما هي بعد الإغلاق.</div>` : ''}<label>موعد الإغلاق بتوقيت الرياض (اتركه فارغاً للإغلاق الآن)<input type="datetime-local" id="alT"></label>`, 'al-do', 'تأكيد الإغلاق', 'data-k="close"'); };
  ACT['al-open'] = () => form('إعادة فتح التحضير', '<p>يستطيع المدربون تسجيل الحضور وتعديله من جديد في كل شعبهم، حسب صلاحياتهم.</p>', 'al-do', 'إعادة الفتح', 'data-k="open"');
  ACT['al-sec'] = (e) => { const { crn, k } = e.dataset; form(k === 'open_sec' ? `فتح تحضير الشعبة ${esc(crn)}` : `إغلاق تحضير الشعبة ${esc(crn)}`, `<p>${k === 'open_sec' ? 'تُفتح هذه الشعبة وحدها، وتبقى بقية الشعب مغلقة. أغلقها بعد الانتهاء.' : 'يتوقف تعديل الحضور في هذه الشعبة.'}</p>`, 'al-do', k === 'open_sec' ? 'فتح الشعبة' : 'إغلاق الشعبة', `data-k="${k}" data-crn="${esc(crn)}"`); };
  ACT['al-do'] = async (b) => {
    const w = $('#alW').value.trim(), e = $('#alE'), fail = (t) => { e.hidden = false; e.textContent = t; b.disabled = false; }, t = ($('#alT') || {}).value || '';
    if (w.length < 3) return fail('اكتب السبب باختصار.');
    b.disabled = true;
    try {
      K.s = await RPC('att_lock_set', { p: { act: b.dataset.k, why: w, at: t ? t + ':00+03:00' : '', crns: b.dataset.crn ? [b.dataset.crn] : [] } }); K.at = Date.now(); closeModal();
      toast({ close: on() ? 'أُغلق التحضير.' : 'حُفظ موعد الإغلاق.', open: 'فُتح التحضير لكل الشعب.', open_sec: 'فُتحت الشعبة.', close_sec: 'أُغلقت الشعبة.' }[b.dataset.k]); render(true); const d = $('#alBox'); if (d) d.open = true;
    } catch (x) { fail(errT(x, 'تعذر الحفظ. لم يتغير شيء.')); }
  };

  const base = render;
  render = function () {
    const box = document.getElementById('alBox'), open = box && box.open, r = base.apply(this, arguments);
    try {
      if (A.me && A.m) {
        const head = document.querySelector('#main .head');
        if (head && !document.getElementById('alBar') && ['roll', 'qr', 'attdue'].includes(A.view)) {
          head.insertAdjacentHTML('afterend', banner() + (A.view === 'attdue' && !(window.HAADER_ATT && window.HAADER_ATT.F.fill) ? adminBox() : ''));
          const d = document.getElementById('alBox'); if (d && open) d.open = true;
        }
        if (!document.hidden) load();
      }
    } catch (e) { /* العرض أولاً */ }
    return r;
  };
})();
