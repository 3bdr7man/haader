/* ====================================================================
   منصة حاضر — مركز رصد ومزامنة الدرجات (المرحلة الأولى: رايات ← حاضر)
   المدرب يختار شعبة واحدة، ويستورد درجاتها من ملفات «تصدير القالب» الرسمية في رايات أو بقراءة
   «جسر حاضر» داخل رايات بجلسته هو. تُعرض المقارنة أولاً، ثم يختار ما يُزامن، ثم يحفظ بموافقة صريحة.
   لا تُطلب كلمة مرور رايات ولا تُحفظ، ولا يُكتب شيء في رايات من هنا.
   المطابقة والحفظ والتحقق والسجل على الخادم (supabase/30_rgs.sql). تبديل الشعبة يمسح كل ما على الشاشة.
   ==================================================================== */
if (document.getElementById('shell')) (() => {
  const W = window.HAADER_WEB || null;
  const MIR = () => !!(!W && window.HAADER_MIRROR && window.HAADER_MIRROR.rpc && A.rpcOn && A.rpcOn());
  const live = () => !!W || MIR();
  const SRV = (fn, a) => (W ? W.rpc(fn, a || {}) : MIR() ? window.HAADER_MIRROR.rpc(fn, a || {}) : Promise.reject(new Error('المركز يعمل من الرابط الرسمي للمنصة.')));
  const PAST = () => !!(W && W.termView);
  const errMsg = (e, d) => (e && /[؀-ۿ]/.test(e.message || '') ? e.message : d);
  const fmt = (iso) => { if (!iso) return '—'; try { return new Date(iso).toLocaleString('ar-SA-u-nu-latn', { timeZone: 'Asia/Riyadh', dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return iso; } };
  const uid = () => 'RG' + Date.now().toString(36) + '-' + Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => (b % 36).toString(36)).join('');
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : null), P = (v) => (v == null ? '—' : v + '%');
  const RAYAT = 'https://rytfac-oc.tvtc.gov.sa/FacultySelfService/ssb/GradeEntry#/final', TITLE = 'مركز رصد ومزامنة الدرجات';
  const S = { ov: null, err: '', busy: false, f: { term: '', code: '', kind: '' }, u: '', tok: 0, chart: 'avg', log: null, lf: {}, det: null };
  const clean = () => { S.tok++; Object.assign(S, { plan: null, perr: '', loading: false, stage: null, run: null, sel: {}, nameOk: {}, errs: [], show: 'all', pkg: null, paste: false, saving: false, review: false }); };
  clean();

  /* ---------- القائمة: قسم مستقل ---------- */
  const PAGES = [['rgs', 'لوحة المتابعة'], ['rgsync', 'استيراد ومزامنة الدرجات'], ['rgslog', 'سجل المزامنة']];
  { const i = NAV.findIndex(([, L]) => L.some((x) => x[0] === 'gsync')); NAV.splice(i < 0 ? NAV.length : i + 1, 0, [TITLE, PAGES.slice()]); }

  /* ---------- الحالات ---------- */
  const SYNC = { none: ['off', '○', 'لم تُستورد بعد'], empty: ['off', '⚪', 'لا درجات في رايات'], review: ['warn', '🟡', 'تحتاج مراجعة'], ok: ['ok', '🟢', 'متطابقة'], nodist: ['bad', '🔴', 'بلا توزيع درجات'] };
  const LINE = { same: ['ok', '🟢', 'مطابق'], diff: ['warn', '🟡', 'اختلاف في الدرجة'], empty: ['off', '⚪', 'درجة غير مرصودة'], mis: ['bad', '🔴', 'متدرب غير موجود في حاضر'], nosrc: ['bad', '🔴', 'متدرب غير موجود في رايات'], dup: ['bad', '🔴', 'رقم مكرر'], name: ['bad', '🔴', 'اسم مختلف'], notel: ['bad', '🔴', 'حالة القيد مختلفة'], err: ['bad', '🔴', 'درجة غير صالحة'], out: ['off', '—', 'خارج الرصد'] };
  const RUN = { ok: ['ok', '✓', 'ناجحة'], partial: ['warn', '!', 'ناجحة وبقيت حالات للمراجعة'], fail: ['bad', '✕', 'فاشلة'], cancel: ['off', '○', 'أُلغيت'], running: ['off', '…', 'لم يكتمل التحقق'] };
  const chip = (m, k) => { const x = m[k] || ['off', '', k]; return `<span class="rg-c ${x[0]}"><i aria-hidden="true">${x[1]}</i> ${esc(x[2])}</span>`; };
  const units = () => (S.ov && S.ov.units) || [];
  const unit = (c) => units().find((u) => u.crn === c);
  const compT = (c, C) => (C.filter((x) => x.role === c.role).length > 1 ? `${c.label} (${c.part})` : c.label);
  const roleC = (u, r) => (u.comps || []).find((c) => c.role === r);

  async function load(force) {
    if (!live() || S.busy || (S.ov && !force)) return; S.busy = true;
    try { S.ov = await SRV('rgs_overview'); S.err = ''; } catch (e) { S.err = errMsg(e, 'تعذر الاتصال بقاعدة حاضر. تحقق من الاتصال ثم أعد المحاولة.'); }
    S.busy = false; if (['rgs', 'rgsync', 'rgslog'].includes(A.view)) render(true);
  }
  /* كل نتيجة تعود بعد تبديل الشعبة تُهمل */
  async function forUnit(fn) { const crn = S.u, t = S.tok, r = await fn(crn); return S.u === crn && S.tok === t ? r : undefined; }
  function setPlan(p) {
    S.plan = p; S.perr = ''; S.sel = {}; S.stage = null; S.nameOk = {};
    if (p.src) p.lines.forEach((l) => Object.entries(l.c).forEach(([k, c]) => { if (can1(l, c) && c.st === 'new' && l.st !== 'name') S.sel[l.id + '|' + k] = true; }));
  }
  const can1 = (l, c) => ['diff', 'name', 'err'].includes(l.st) && ['new', 'diff'].includes(c.st);
  async function openUnit(crn) {
    clean(); S.u = crn; if (!crn) { render(true); return; }
    const u = unit(crn); if (u) { S.f.code = u.code || ''; if (S.f.kind !== u.kind) S.f.kind = ''; }
    S.loading = true; render(true); await plan();
  }
  async function plan() {
    const t = S.tok;
    try { const p = await forUnit((c) => SRV('rgs_plan', { p_crn: c })); if (p) setPlan(p); } catch (e) { if (S.tok === t) S.perr = errMsg(e, 'تعذر تحميل بيانات الشعبة. تحقق من الاتصال ثم أعد المحاولة.'); }
    if (S.tok === t) { S.loading = false; render(true); }
  }
  const fail = (code, msg, fix) => { S.errs.push({ code, lvl: 'stop', msg, fix }); };

  /* ---------- قراءة ملفات رايات الرسمية: الأعمدة بعناوينها، والمكوّن بوصفه ---------- */
  const nz = (t) => String(t == null ? '' : t).replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();
  const HEAD = { term: ['الفصل الدراسي', 'Term'], crn: ['الرقم المرجعي للمقرر', 'CRN'], name: ['اسم الطالب', 'اسم المتدرب', 'Student Name'], id: ['الرقم الجامعي للطالب', 'الرقم التدريبي', 'Student ID'], k: ['اسم المكون', 'Component Name'], desc: ['وصف المكون', 'Component Description'], v: ['النتيجة', 'Score'], max: ['من', 'Out Of'] };
  function readSheet(aoa) {
    for (let i = 0; i < Math.min(aoa.length, 12); i++) {
      const row = (aoa[i] || []).map(nz), at = {};
      Object.entries(HEAD).forEach(([k, L]) => { at[k] = row.findIndex((c) => L.some((x) => nz(x).toLowerCase() === c.toLowerCase())); });
      if (at.id < 0 || at.v < 0) continue;
      const miss = Object.keys(HEAD).filter((k) => k !== 'name' && at[k] < 0); if (miss.length) return { miss: miss.map((k) => HEAD[k][0]) };
      const g = (r, k) => (at[k] < 0 || r[at[k]] == null ? '' : r[at[k]]);
      return { rows: aoa.slice(i + 1).filter((r) => r && r.some((x) => String(x == null ? '' : x).trim() !== '')).map((r) => Object.fromEntries(Object.keys(HEAD).map((k) => [k, typeof g(r, k) === 'string' ? g(r, k).trim() : g(r, k)]))) };
    }
    return null;
  }
  async function readFiles(files) {
    const X = await loadXLSX(), out = { kind: 'xlsx', term: '', crn: '', files: [], comps: [], cells: [] }, crns = new Set(), terms = new Set();
    for (const f of files) {
      let got = null, miss = null;
      try { const wb = X.read(await f.arrayBuffer(), { type: 'array' }); for (const n of wb.SheetNames) { const r = readSheet(X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null })); if (r && r.rows) { got = r.rows; break; } if (r && r.miss) miss = r.miss; } }
      catch (e) { throw { code: 'file', msg: `تعذرت قراءة الملف «${f.name}»`, fix: 'تأكد أنه ملف Excel الذي صدّره رايات، غير تالف وغير محمي بكلمة مرور.' }; }
      if (!got) throw { code: 'file', msg: miss ? `الملف «${f.name}» تنقصه أعمدة: ${miss.join('، ')}` : `الملف «${f.name}» ليس ملف درجات مصدَّراً من رايات`, fix: 'في رايات: المكونات ← اختر المكوّن ← الأدوات ← «تصدير القالب»، ثم استورد الملف كما هو دون تعديل أعمدته.' };
      if (!got.length) throw { code: 'rows', msg: `الملف «${f.name}» بلا متدربين`, fix: 'افتح المكوّن في رايات وتأكد من ظهور المتدربين، ثم صدّره من جديد.' };
      got.forEach((r) => { crns.add(String(r.crn).trim()); terms.add(String(r.term).trim()); });
      if (crns.size > 1) throw { code: 'crn', msg: `الملفات المختارة لأكثر من شعبة: ${[...crns].join('، ')}`, fix: 'استورد ملفات شعبة واحدة في كل مرة. درجات الشعب لا تُجمع معاً.' };
      if (terms.size > 1) throw { code: 'term', msg: 'الملفات المختارة من أكثر من فصل تدريبي', fix: 'صدّر مكونات الفصل الحالي وحده.' };
      got.forEach((r) => {
        const k = String(r.k).trim();
        const mx = r.max === '' ? null : Number(String(r.max).replace(',', '.')), c = out.comps.find((x) => x.name === k);
        if (!c) out.comps.push({ name: k, desc: String(r.desc).trim(), max: mx, f: f.name });
        else if (c.f !== f.name) throw { code: 'comps', msg: `المكوّن «${c.desc}» موجود في ملفين: «${c.f}» و«${f.name}»`, fix: 'اختر ملفاً واحداً لكل مكوّن.' };
        else if (c.max !== mx || nz(c.desc) !== nz(r.desc)) throw { code: 'file', msg: `بيانات المكوّن ${k} غير موحدة داخل الملف «${f.name}»`, fix: 'صدّر الملف من رايات من جديد دون تعديل.' };
        out.cells.push({ id: String(r.id).trim(), name: String(r.name).trim(), k, v: r.v === '' ? null : r.v });
      });
      out.files.push(f.name);
    }
    out.crn = [...crns][0]; out.term = [...terms][0]; out.comps.forEach((c) => delete c.f);
    return out;
  }
  /* نتيجة الجسر: قراءة سجل رايات بجلسة المدرب */
  function readBridge(txt) {
    let j; try { j = JSON.parse(String(txt || '').trim()); } catch (e) { throw { code: 'paste', msg: 'النص الملصوق ليس نتيجة كاملة من الجسر', fix: 'ارجع إلى تبويب رايات واضغط «نسخ النتيجة»، ثم الصقها هنا.' }; }
    if (!j || j.app !== 'haader-grades-result') throw { code: 'paste', msg: 'هذه ليست نتيجة قراءة درجات من رايات', fix: 'انسخ حزمة القراءة من هنا، وشغّل بها «جسر حاضر» في صفحة إدخال الدرجات.' };
    if (j.status === 'nosection') throw { code: 'nosection', msg: `الشعبة ${j.crn} غير ظاهرة في مقرراتك في رايات`, fix: 'تأكد من الفصل المختار في رايات ومن إسناد الشعبة إليك، ثم أعد المحاولة.' };
    if (j.status === 'error') { const s = /جلسة|HTTP 401|HTTP 403/.test(j.error || ''); throw s ? { code: 'session', msg: 'انتهت جلسة رايات أو لا تسمح بالقراءة', fix: 'سجّل الدخول في رايات من جديد، ثم شغّل الجسر مرة أخرى.' } : { code: 'conn', msg: `تعذر الاتصال برايات${j.error ? ': ' + j.error : ''}`, fix: 'تحقق من الشبكة وأعد المحاولة، أو استورد ملفات Excel من رايات.' }; }
    if (!(j.comps || []).length) throw { code: 'comps', msg: 'لا توجد مكونات درجات لهذه الشعبة في رايات', fix: 'افتح «المكونات» في رايات وتأكد من ظهورها.' };
    if (j.comps.some((c) => c.desc === undefined)) throw { code: 'old', msg: 'إشارة «جسر حاضر» في متصفحك قديمة ولا تقرأ وصف المكونات', fix: 'حدّثها من الزر أدناه: احذف الإشارة القديمة واسحب الجديدة، ثم أعد القراءة.' };
    const cells = []; Object.entries(j.roster || {}).forEach(([id, x]) => j.comps.forEach((c) => { if (!c.err && c.k in (x.g || {})) cells.push({ id, name: x.n || '', k: c.k, v: x.g[c.k] }); }));
    return { kind: 'bridge', term: String(j.term || ''), crn: String(j.crn), code: j.sec ? `${j.sec.subject || ''} ${j.sec.courseNumber || ''}`.trim() : '', files: ['قراءة مباشرة بجسر حاضر'], comps: j.comps.map((c) => ({ name: c.k, desc: c.desc || '', max: c.max, err: c.err || '' })), cells };
  }
  async function take(make) {
    const t = S.tok, crn = S.u; S.errs = []; S.run = null; S.stage = null; S.saving = true; render(true);
    try {
      const src = await make(), r = await SRV('rgs_load', { p_crn: crn, p_src: src });
      if (S.tok !== t) return;
      if (!r.ok) { fail(r.code, r.msg, r.fix); if (r.code === 'term_new' && isAdmin()) S.errs[0].term = r.rterm; }
      else { setPlan(r.plan); S.paste = false; S.pkg = null; S.review = true; const g = stats(); toast(g.got ? `استُوردت ${g.got} درجة للمراجعة. لم يُحفظ شيء بعد.` : 'قُرئ كشف رايات، والدرجات فيه فارغة.'); }
    } catch (e) { if (S.tok === t) { if (e && e.code && e.fix) fail(e.code, e.msg, e.fix); else fail('conn', errMsg(e, 'تعذر الاستيراد: انقطع الاتصال بحاضر'), 'تحقق من الاتصال ثم أعد المحاولة. لم يُحفظ شيء.'); } }
    if (S.tok === t) { S.saving = false; S.log = null; render(true); toTop(S.errs.length ? 'rgErr' : 'rgRev'); load(true); }
  }
  const toTop = (id) => setTimeout(() => { const x = document.getElementById(id); if (x) x.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 60);
  CHG['rg-files'] = (el) => { const L = [...(el.files || [])]; if (L.length && S.u) take(() => readFiles(L)); el.value = ''; };

  /* ---------- الجسر: وضع قراءة فقط ---------- */
  (function patchBridge() {
    const el = document.getElementById('bridge-src'); if (!el) return;
    let b = el.textContent; if (b.includes('__hbPull')) return;
    const rep = (o, n) => { if (b.split(o).length !== 2) throw new Error('bridge:' + o.slice(0, 40)); b = b.replace(o, () => n); };
    try {
      rep('window.__HB&&window.__HB.show&&window.__HB.v>=3', 'window.__HB&&window.__HB.show&&window.__HB.v>=4');
      rep('window.__HB={v:3,', 'window.__HB={v:4,');
      rep('sub:!!d.subcomponents,', 'sub:!!d.subcomponents,desc:d.description||"",');
      rep('if(t){var r=t.el,n=t.btn,a=t.d.main,s=!1', 'if(t){if("pull"===e.mode)return void window.__hbPull(e,t,i);var r=t.el,n=t.btn,a=t.d.main,s=!1');
      b = 'window.__hbPull=function(p,U,read){var m=U.d.main,E=U.el;function go(){U.clear();m.appendChild(E("div","b","قراءة درجات الشعبة "+p.crn+" إلى حاضر"));var l=E("div","","جارٍ قراءة رايات…");m.appendChild(l);read(p,function(t){l.textContent=t}).then(function(g){var r=g.res,s=JSON.stringify(r),n=Object.keys(r.roster).length,c=0;Object.keys(r.roster).forEach(function(i){var x=r.roster[i].g;Object.keys(x).forEach(function(k){x[k]!==null&&c++})});U.clear();m.appendChild(E("div",r.status==="ok"?"ok b":"e b",r.status==="ok"?"قُرئ "+n+" متدرباً و"+r.comps.length+" مكونات، فيها "+c+" درجة مرصودة.":r.status==="nosection"?"الشعبة "+p.crn+" غير ظاهرة في مقرراتك.":"تعذرت القراءة: "+(r.error||"")));m.appendChild(E("div","m","قراءة فقط: لم يُكتب أي شيء في رايات."));var w=E("div","row");w.appendChild(U.btn("نسخ النتيجة","p",function(){var bt=this;U.copy(s).then(function(k){bt.textContent=k?"نُسخت ✓ الصقها في حاضر":"تعذر النسخ";k||U.dump(s)})}));w.appendChild(U.btn("إعادة القراءة","",go));w.appendChild(U.btn("رجوع","",function(){U.back()}));m.appendChild(w)}).catch(function(e){U.clear();m.appendChild(E("div","e","تعذرت القراءة: "+(e.message||e)));m.appendChild(U.btn("رجوع","",function(){U.back()}))})}go()};' + b;
      el.textContent = b;
    } catch (e) { console.warn('rgs: تعذر تجهيز وضع القراءة في الجسر', e); el.dataset.rgFail = '1'; }
  })();
  const bridgeOk = () => { const e = document.getElementById('bridge-src'); return !!e && !e.dataset.rgFail && !e.dataset.ctlFail; };
  ACT['rg-pkg'] = async () => {
    const p = S.plan, crn = S.u; if (!p) return;
    try {
      const t = await forUnit(() => SRV('sync_begin', { p_svc: 'rayat.grades_pull', p_key: 'rgs:' + crn, p_detail: `قراءة درجات الشعبة ${crn} إلى حاضر` })); if (!t) return;
      const sb = W ? W.sb : { u: 'https://urtdulwbpabslicxtsoa.supabase.co', k: 'sb_publishable_6VS8qehDCUIjjOOgB6hchg_w9J-4ubi' };
      S.pkg = { id: t.id, crn }; S.paste = true; render(true);
      await copyText(JSON.stringify({ app: 'haader-grades3', v: 1, mode: 'pull', op: t.id, crn: p.unit.host, name: p.unit.course || '', term: (S.ov && S.ov.code) || '', rows: [], comps: [], tk: t.tk, run: t.id, sb }), 'نُسخت حزمة القراءة (صالحة 30 دقيقة). شغّل الجسر في تبويب رايات.');
    } catch (e) { fail('conn', errMsg(e, 'تعذر تجهيز حزمة القراءة'), 'أعد المحاولة، أو استورد ملفات Excel من رايات.'); render(true); }
  };
  ACT['rg-take'] = async () => {
    const v = ($('#rgTxt') || {}).value, pk = S.pkg; await take(async () => readBridge(v));
    if (pk) SRV('sync_end', { p_id: pk.id, p_status: S.errs.length ? 'fail' : 'ok', p_n: null, p_detail: S.errs.length ? S.errs[0].msg.slice(0, 200) : null }).catch(() => { /* السجل يكتمل من الخادم */ });
  };
  ACT['rg-conn'] = () => {
    window.open(RAYAT, '_blank', 'noopener');
    const p = S.plan, u = p && p.unit, C = p ? p.comps : [];
    modal(`<h2>الاتصال برايات</h2><p>فُتحت صفحة إدخال الدرجات الرسمية في تبويب جديد. سجّل دخولك هناك؛ حاضر لا يطلب كلمة مرور رايات ولا يحفظها.</p>
      ${u ? `<ol class="rg-steps"><li>من «سجل الدرجات» اختر الفصل الحالي، ثم المقرر <b>${esc(u.course || '')}</b> (${esc(u.code || '')})، الشعبة <b>${esc(u.host || '')}</b>.${u.host !== u.crn ? ` الشعبة العملية ${esc(u.crn)} ليس لها سجل مستقل في رايات، ودرجاتها مكوّنات الجزء العملي في سجل الشعبة ${esc(u.host)}.` : ''}</li><li>افتح «المكونات»، واختر بالوصف: ${C.map((c) => `«${esc(c.desc)}»`).join('، ثم ')}.</li><li>من الأدوات داخل كل مكوّن اختر «تصدير القالب».</li><li>عد إلى هنا واختر الملفين معاً من «استيراد الدرجات».</li></ol>` : '<p>اختر شعبة أولاً لتظهر خطواتها.</p>'}
      <p class="sub">إن لم تُفتح الصفحة فاسمح بالنوافذ لموقع حاضر، أو افتحها من <a href="${RAYAT}" target="_blank" rel="noopener">هذا الرابط</a>.</p><div class="row"><button class="btn p" data-act="modal-close">فهمت</button></div>`);
  };
  ACT['rg-bm'] = () => modal(`<h2>تحديث إشارة «جسر حاضر»</h2><p>احذف الإشارة القديمة من شريط الإشارات، ثم اسحب الزر التالي إليه، أو انسخ الكود وضعه في عنوان إشارة جديدة.</p><p><a class="btn p" id="rgBm" href="${esc('javascript:' + encodeURIComponent(document.getElementById('bridge-src').textContent.trim()))}" onclick="return false">جسر حاضر</a> <button class="btn" data-act="bm-copy">نسخ الكود</button></p><div class="row"><button class="btn" data-act="modal-close">إغلاق</button></div>`);
  ACT['rg-term-ok'] = (e) => modal(`<h2>تأكيد رمز الفصل</h2><p>هل الرمز <b>${esc(e.dataset.c)}</b> في رايات هو <b>${esc(S.ov.name)}</b>؟ تُرفض بعد ذلك ملفات أي فصل آخر.</p><div class="row"><button class="btn p" data-act="rg-term-set" data-c="${esc(e.dataset.c)}">نعم، هو نفسه</button><button class="btn" data-act="modal-close">إلغاء</button></div>`);
  ACT['rg-term-set'] = async (e) => { try { await SRV('rgs_term_set', { p_code: e.dataset.c }); closeModal(); S.errs = []; await load(true); toast('رُبط رمز الفصل. أعد استيراد الملفات.'); } catch (x) { toast(errMsg(x, 'تعذر الحفظ.')); } };

  /* ---------- المراجعة والاختيار والحفظ ---------- */
  function stats() {
    const L = (S.plan && S.plan.lines) || [], cells = L.flatMap((l) => Object.values(l.c).map((c) => [l, c]));
    return { n: L.filter((l) => l.el).length, all: L.length, same: L.filter((l) => l.st === 'same').length, review: L.filter((l) => l.st && !['same', 'empty', 'out'].includes(l.st)).length,
      got: cells.filter(([, c]) => c.r != null).length, blank: cells.filter(([, c]) => c.st === 'empty').length, can: cells.filter(([l, c]) => can1(l, c)).length };
  }
  const picked = () => { const out = []; if (S.plan) S.plan.lines.forEach((l) => S.plan.comps.forEach((c) => { const x = l.c[c.k]; if (x && can1(l, x) && S.sel[l.id + '|' + c.k]) out.push({ id: l.id, name: l.name, k: c.k, label: compT(c, S.plan.comps), old: x.h, v: x.r, st: x.st, warn: x.warn, nm: l.st === 'name' }); })); return out; };
  ACT['rg-review'] = async () => { if (!S.plan || !S.plan.src) { toast('استورد الدرجات من رايات أولاً.'); return; } S.loading = true; S.run = null; S.review = true; render(true); await plan(); toTop('rgRev'); };
  CHG['rg-pick'] = (el) => {
    const id = el.dataset.id, l = S.plan.lines.find((x) => x.id === id);
    if (el.checked && l.st === 'name' && !S.nameOk[id]) {
      el.checked = false; S.ask = el.dataset.k;
      modal(`<h2>تأكيد المتدرب</h2><p>الرقم التدريبي <b>${esc(id)}</b> واحد، والاسم مختلف:</p><table><tbody><tr><th>في حاضر</th><td>${esc(l.name)}</td></tr><tr><th>في رايات</th><td>${esc(l.rname || '')}</td></tr></tbody></table><div class="row"><button class="btn p" data-act="rg-name-ok" data-id="${esc(id)}">هو المتدرب نفسه</button><button class="btn" data-act="modal-close">إلغاء</button></div>`); return;
    }
    S.sel[id + '|' + el.dataset.k] = el.checked; S.stage = null; render(true);
  };
  ACT['rg-name-ok'] = (e) => { S.nameOk[e.dataset.id] = true; S.sel[e.dataset.id + '|' + S.ask] = true; S.stage = null; closeModal(); render(true); };
  ACT['rg-all'] = (e) => { const v = e.dataset.v, st = { new: ['new'], diff: ['new', 'diff'], none: [] }[v]; S.plan.lines.forEach((l) => Object.entries(l.c).forEach(([k, c]) => { if (can1(l, c) && l.st !== 'name') S.sel[l.id + '|' + k] = st.includes(c.st); })); S.stage = null; render(true); };
  CHG['rg-show'] = (el) => { S.show = el.value; render(true); };
  ACT['rg-sync'] = () => { const L = picked(); if (!L.length) { toast(S.plan && S.plan.src ? 'لم تُحدد درجة للمزامنة. ضع علامة أمام الدرجات التي تعتمدها.' : 'استورد الدرجات من رايات أولاً.'); return; } S.stage = L; render(true); toTop('rgStage'); };
  const changeT = (L) => `<div class="tw"><table class="rg-t"><thead><tr><th>المتدرب</th><th class="n">الرقم التدريبي</th><th>المكوّن</th><th class="n">القديمة في حاضر</th><th class="n">الجديدة من رايات</th></tr></thead><tbody>${L.map((x) => `<tr class="${x.st}"><td>${esc(x.name)}</td><td class="n">${esc(x.id)}</td><td>${esc(x.label)}</td><td class="n">${x.old == null ? '<span class="sub">فارغة</span>' : `<s>${x.old}</s>`}</td><td class="n"><b>${x.v}</b>${x.warn ? `<br><small class="rg-w">${esc(x.warn)}</small>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
  ACT['rg-save'] = () => {
    const L = S.stage; if (!L) { toast('اضغط «مزامنة الدرجات» أولاً لتجهيز التغييرات.'); return; }
    const ov = L.filter((x) => x.st === 'diff'), u = S.plan.unit;
    modal(`<h2>تأكيد حفظ الدرجات في حاضر</h2><p><b>${esc(u.course || '')}</b>، الشعبة <b>${esc(u.crn)}</b> (${esc(u.kind)}): ${L.length - ov.length} درجة جديدة${ov.length ? `، و<b>${ov.length} درجة ستُستبدل</b>` : ''}. لا يتغير شيء في رايات.</p>${changeT(ov.concat(L.filter((x) => x.st !== 'diff')))}
      ${ov.length ? `<label class="rg-ok"><input type="checkbox" id="rgOver" data-change="rg-over"> راجعت الدرجات القديمة والجديدة، وأوافق على استبدال ${ov.length} درجة موجودة في حاضر</label>` : ''}
      <div class="row"><button class="btn p" id="rgGo" data-act="rg-commit" ${ov.length ? 'disabled' : ''}>حفظ ${L.length} درجة</button><button class="btn" data-act="modal-close">رجوع دون حفظ</button></div>`, 'wide');
  };
  CHG['rg-over'] = (el) => { const b = $('#rgGo'); if (b) b.disabled = !el.checked; };
  /* انقطاع عابر: الطلب نفسه بمعرّفه نفسه، والخادم لا ينفذه مرتين */
  async function twice(fn) { try { return await fn(); } catch (e) { if (e && e.status === 0) { await new Promise((r) => setTimeout(r, 1500)); return fn(); } throw e; } }
  ACT['rg-commit'] = async () => {
    const L = S.stage, crn = S.u, t = S.tok, src = S.plan.src.id, over = L.some((x) => x.st === 'diff'); if (!L || S.saving) return;
    if (over && !($('#rgOver') || {}).checked) return;
    S.saving = true; modalBusy(true, 'جارٍ الحفظ والتحقق…'); const id = uid(); let r = null, err = null, sent = false;
    try { await twice(() => SRV('rgs_commit', { p_id: id, p_crn: crn, p_src: src, p_accept: L.map((x) => [x.id, x.k, x.old == null ? null : x.old, x.v, x.nm]), p_over: over })); sent = true; r = await twice(() => SRV('rgs_verify', { p_id: id })); }
    catch (e) { err = errMsg(e, sent ? 'حُفظت الدرجات وتعذر التحقق منها. افتح المراجعة من جديد لترى المحفوظ.' : 'انقطع الاتصال قبل تأكيد الحفظ. أعد المراجعة لترى ما حُفظ فعلاً.'); }
    modalBusy(false); closeModal(); S.log = null;
    if (S.tok === t) { S.saving = false; S.stage = null; S.errs = []; if (err) fail('save', err, 'اضغط «مراجعة الدرجات» ثم أعد المزامنة. ما حُفظ لا يتكرر.'); await plan(); S.run = r; render(true); toTop(err ? 'rgErr' : 'rgRun'); }
    if (r) toast(r.status === 'fail' ? 'لم تُحفظ الدرجات. راجع السبب.' : `حُفظت ${r.n_ok} درجة وتحققنا منها.`);
    if (W) W.bump('gmarks'); else if (window.HAADER_MIRROR) setTimeout(() => window.HAADER_MIRROR.pull(false), 300);
    load(true);
  };
  ACT['rg-cancel'] = async () => {
    const p = S.plan; if (!p || !p.src || p.src.status !== 'open') { if (S.stage) { S.stage = null; render(true); } toast('لا يوجد استيراد غير محفوظ لإلغائه.'); return; }
    try { const r = await forUnit((c) => SRV('rgs_cancel', { p_crn: c, p_src: p.src.id })); if (!r) return; setPlan(r.plan); S.errs = []; S.review = false; S.log = null; toast('أُلغيت المزامنة. درجات حاضر لم تتغير.'); render(true); load(true); } catch (e) { toast(errMsg(e, 'تعذر الإلغاء.')); }
  };
  ACT['rg-undo'] = (e) => modal(`<h2>التراجع عن المزامنة</h2><p>تعود الدرجات التي حفظتها هذه العملية إلى قيمها السابقة. ما عدّلته بعدها يبقى كما هو.</p><div class="row"><button class="btn d" data-act="rg-undo-ok" data-gi="${esc(e.dataset.gi)}">تراجع</button><button class="btn" data-act="modal-close">إلغاء</button></div>`);
  ACT['rg-undo-ok'] = async (e) => { modalBusy(true, 'جارٍ التراجع…'); try { const r = await SRV('grades_import_undo', { p_id: e.dataset.gi }); closeModal(); S.run = null; S.log = null; toast(`أُعيدت ${r.restored.length} درجة إلى قيمتها السابقة${r.skipped.length ? `، وبقيت ${r.skipped.length} عُدّلت بعد المزامنة` : ''}.`); if (W) W.bump('gmarks'); if (A.view === 'rgslog') loadLog(); else if (S.u) await plan(); load(true); } catch (x) { modalBusy(false); toast(errMsg(x, 'تعذر التراجع.')); } };

  /* ---------- التقارير ---------- */
  const planRows = (p) => { const C = p.comps, h = ['م', 'اسم المتدرب', 'الرقم التدريبي']; C.forEach((c) => h.push(`${compT(c, C)} رايات /${c.max}`, `${compT(c, C)} حاضر /${c.max}`)); h.push('الإجمالي رايات', 'الإجمالي حاضر', 'الحالة', 'ملاحظة');
    return [h].concat(p.lines.map((l, i) => { const r = [i + 1, l.name || '', l.id]; C.forEach((c) => { const x = l.c[c.k] || {}; r.push(x.r ?? '', x.h ?? ''); }); r.push(l.rt ?? '', l.ht ?? '', l.st ? LINE[l.st][2] : l.el ? '' : l.reg || '', [l.msg].concat(C.map((c) => (l.c[c.k] || {}).warn)).filter(Boolean).join('، ')); return r; })); };
  const info = (p) => { const u = p.unit, g = stats(); return [['المقرر', u.course || ''], ['رمز المقرر', u.code || ''], ['الشعبة', u.crn], ['نوع الشعبة', u.kind], ['الفصل التدريبي', (S.ov && S.ov.name) || u.termName || ''], ['عدد المتدربين', g.n], ['المطابقون', g.same], ['يحتاجون مراجعة', g.review], ['الدرجات المستوردة', g.got], ['درجات غير مرصودة في رايات', g.blank], ['وقت الاستيراد', p.src ? fmt(p.src.at) : 'لم تُستورد درجات من رايات'], ['المستخدم', (A.me && A.me.name) || ''], ['تاريخ التقرير', fmt(new Date().toISOString())]]; };
  const fname = (x) => `مطابقة الدرجات - الشعبة ${S.u}.${x}`;
  ACT['rg-xl'] = async () => {
    if (!can('export')) { toast('التصدير غير مفعّل لحسابك.'); return; } const p = S.plan; if (!p) return;
    let lg = []; try { lg = await SRV('rgs_log', { p: { crn: S.u, term: p.term } }); } catch (e) { /* التقرير يكتمل دون السجل */ }
    const n = p.comps.length * 2; await window.HAADER_XL([['بيانات الشعبة', [['البيان', 'القيمة']].concat(info(p)), [28, 40]], ['المقارنة', planRows(p), [5, 32, 15].concat(Array(n).fill(20), [15, 15, 26, 40])], ['سجل المزامنة', logRows(lg), [24, 12, 24, 12, 22, 12, 12, 12, 24, 24, 40]]], fname('xlsx'));
  };
  function pdfDoc() {
    const p = S.plan, C = p.comps, I = info(p), R = planRows(p), T = { ok: '#12603a', warn: '#8a4a00', bad: '#97201f', off: '#46505c' };
    const css = '<style>@page{size:A4 landscape;margin:11mm}body{font-family:Cairo,Tahoma,Arial,sans-serif;font-size:12px;color:#13202F}table.r{border-collapse:collapse;width:100%}.r th{background:#062B4F;color:#fff;border:1px solid #244a70;padding:5px;font-size:11.5px}.r td{border:0;border-bottom:1px solid #D5DBE2;padding:5px;text-align:center}.r td.nm{text-align:right;font-weight:600}.r tr{break-inside:avoid}.r thead{display:table-header-group}.bx{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin:8px 0 12px}.bx div{border:1px solid #D5DBE2;border-radius:7px;padding:5px 9px;font-size:11px}.bx b{display:block;font-size:13.5px}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style>';
    const body = `${css}${docHead(`تقرير مطابقة الدرجات بين رايات وحاضر<br>${ORG} – ${COLLEGE}<br>${esc(p.unit.course || '')} – الشعبة ${esc(p.unit.crn)} (${esc(p.unit.kind)})`)}<div class="bx">${I.map(([a, b]) => `<div>${esc(a)}<b>${esc(String(b))}</b></div>`).join('')}</div>
      <table class="r"><thead><tr><th rowspan="2">م</th><th rowspan="2">اسم المتدرب</th><th rowspan="2">الرقم التدريبي</th>${C.map((c) => `<th colspan="2">${esc(compT(c, C))} /${c.max}</th>`).join('')}<th colspan="2">الإجمالي</th><th rowspan="2">الحالة</th></tr><tr>${C.concat([0]).map(() => '<th>رايات</th><th>حاضر</th>').join('')}</tr></thead><tbody>${p.lines.map((l, i) => { const r = R[i + 1], m = l.st ? LINE[l.st] : null; return `<tr>${r.slice(0, -2).map((v, j) => `<td class="${j === 1 ? 'nm' : ''}">${v === '' ? '—' : esc(String(v))}</td>`).join('')}<td style="color:${m ? T[m[0]] : '#46505c'};font-weight:700">${esc(r[r.length - 2] || '—')}</td></tr>`; }).join('')}</tbody></table>`;
    return { name: fname('html'), html: printDoc('تقرير مطابقة الدرجات', body) };
  }
  ACT['rg-pdf'] = () => {
    if (!can('export')) { toast('التصدير غير مفعّل لحسابك.'); return; } if (!S.plan) return; const d = pdfDoc();
    if (!W) { save(d.name, d.html.replace('</body>', PRINT_JS + '</body>')); return; }
    const o = document.getElementById('rgPr'); if (o) o.remove(); const f = document.createElement('iframe'); f.id = 'rgPr'; f.title = 'نسخة الطباعة'; f.style.cssText = 'position:fixed;inset-inline-start:-10000px;width:1100px;height:700px;border:0'; f.srcdoc = d.html;
    f.onload = () => { try { f.contentDocument.title = d.name.replace(/\.html$/, ''); f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { save(d.name, d.html); } }; document.body.appendChild(f); toast('اختر «حفظ بتنسيق PDF» من نافذة الطباعة.');
  };

  /* ---------- العرض ---------- */
  const kpi = (v, l, s, c) => `<div class="rg-k ${c || ''}"><b>${v}</b><span>${l}</span>${s ? `<small>${s}</small>` : ''}</div>`;
  const barT = (x) => { const p = x ? pct(x.f, x.t) : null; return `<span class="rg-m" title="${x ? `${x.f} من ${x.t}` : ''}"><i style="width:${p || 0}%"></i></span> ${P(p)}`; };
  const errBox = (L) => (L.length ? `<div class="rg-e" id="rgErr" role="alert">${L.map((e) => `<div class="${e.lvl}"><b>${e.lvl === 'stop' ? '🔴' : e.lvl === 'warn' ? '🟡' : '⚪'} ${esc(e.msg)}</b>${e.fix ? `<p><u>الحل المقترح:</u> ${esc(e.fix)}</p>` : ''}${e.term ? `<button class="btn s" data-act="rg-term-ok" data-c="${esc(e.term)}">تأكيد الرمز ${esc(e.term)}</button>` : ''}${e.code === 'old' ? '<button class="btn s" data-act="rg-bm">تحديث الجسر</button>' : ''}</div>`).join('')}</div>` : '');
  function gate0(sub) {
    const head = `<div class="head"><div><h1>${TITLE}</h1><div class="sub">${sub}</div></div></div>`;
    if (!live()) return [head + '<div class="gnote info">المركز يعمل من الرابط الرسمي للمنصة، أو من نسخة Claude بحساب صاحبها.</div>'];
    if (isViewer()) return [head + '<div class="gnote info">حساب الاطلاع لا يعرض الدرجات.</div>'];
    if (PAST() && A.view !== 'rgslog') return [head + '<div class="gnote warn">تعرض الآن فصلاً غير الفصل الحالي. الاستيراد والمزامنة للفصل الحالي وحده، وعمليات الفصول السابقة في <button class="lnk" data-act="rg-page" data-v="rgslog">سجل المزامنة</button>.</div>'];
    if (A.view === 'rgslog') return ['', head];
    if (S.err) return [head + `<div class="gnote bad">${esc(S.err)} <button class="btn s" data-act="rg-reload">إعادة المحاولة</button></div>`];
    if (!S.ov) { load(); return [head + '<div class="sub">جارٍ التحميل…</div>']; }
    return ['', head + (S.ov.allowed ? '' : '<div class="gnote warn">استيراد الدرجات من رايات معطل أو غير مصرح به لحسابك. يديره مسؤول المنصة من «تكامل الأنظمة والمزامنة». العرض متاح للاطلاع.</div>')];
  }
  ACT['rg-reload'] = () => { S.err = ''; S.ov = null; load(true); };
  ACT['rg-page'] = (e) => go(e.dataset.v);
  ACT['rg-unit'] = (e) => { openUnit(e.dataset.crn); if (A.view !== 'rgsync') go('rgsync'); };
  ACT['rg-chart'] = (e) => { S.chart = e.dataset.k; render(true); };

  function chart(U) {
    const avg = S.chart === 'avg', L = U.filter((u) => u.host), v = (u, r) => { const x = u[r]; return avg ? x.avg : pct(x.f, x.t); };
    const bar = (u, r, l) => { const x = v(u, r), t = `${l}، الشعبة ${u.crn}: ${x == null ? 'لا درجات' : x + '%'} (مرصود ${u[r].f} من ${u[r].t})`; return `<div class="rg-b ${r}" tabindex="0" data-t="${esc(t)}" aria-label="${esc(t)}"><span><i style="width:${x || 0}%"></i></span><em>${x == null ? '—' : x + '%'}</em></div>`; };
    return `<section class="panel"><div class="row between"><h2 style="margin:0">أعمال السنة والاختبار النهائي في كل شعبة</h2><div class="rg-tabs" role="group">${[['avg', 'متوسط الدرجات'], ['fill', 'نسبة الرصد']].map(([k, l]) => `<button aria-pressed="${S.chart === k}" data-act="rg-chart" data-k="${k}">${l}</button>`).join('')}</div></div>
      <div class="sub">${avg ? 'متوسط الدرجات المرصودة في حاضر نسبةً إلى الدرجة العظمى لكل مكوّن.' : 'المرصود في حاضر من المتدربين القابلين للرصد.'}</div><div class="rg-lg"><span class="work">أعمال السنة</span><span class="final">الاختبار النهائي</span></div>
      <div class="rg-ch">${L.map((u) => `<div class="rg-g"><div><b>${esc(u.crn)}</b> <small>${esc(u.kind)}</small><small class="cn">${esc(u.course || '')}</small></div><div>${bar(u, 'work', 'أعمال السنة')}${bar(u, 'final', 'الاختبار النهائي')}</div></div>`).join('')}</div></section>`;
  }
  const secTable = (U) => `<div class="tw"><table class="rg-t rg-s"><thead><tr><th>المقرر</th><th>نوع الشعبة</th><th class="n">رقم الشعبة</th><th class="n">المتدربون</th><th>أعمال السنة</th><th>الاختبار النهائي</th><th>حالة المزامنة</th><th>آخر مزامنة</th><th></th></tr></thead><tbody>${U.map((u) => `<tr><td>${esc(u.course || '')}<br><small class="sub">${esc(u.code || '')}</small></td><td>${esc(u.kind)}</td><td class="n"><b>${esc(u.crn)}</b></td><td class="n">${u.n}</td><td>${barT(u.work)}</td><td>${barT(u.final)}</td><td>${chip(SYNC, u.sync)}</td><td><small>${u.last ? fmt(u.last.at) : 'لا توجد'}</small></td><td><button class="btn s p" data-act="rg-unit" data-crn="${esc(u.crn)}">فتح الشعبة</button></td></tr>`).join('')}</tbody></table></div>`;

  VIEWS.rgs = () => {
    const [stop, head] = gate0('درجات شعبك في رايات وحاضر، كل شعبة على حدة. الاتجاه الحالي: من رايات إلى حاضر.'); if (stop) return stop;
    const U = units(), sum = (f) => U.reduce((n, u) => n + f(u), 0), G = U.filter((u) => u.host);
    if (!U.length) return head + '<div class="gnote info">لا توجد شعب مسندة إليك في هذا الفصل.</div>';
    const th = U.filter((u) => u.kind !== 'عملي').length, un = U.filter((u) => ['none', 'empty'].includes(u.sync)), rv = U.filter((u) => u.sync === 'review'), got = sum((u) => u.got), same = sum((u) => u.csame);
    /* الشعبة العملية المقترنة تضم متدربي النظرية أنفسهم، فلا يُعدّون مرتين */
    const tr = G.filter((u) => !(u.host !== u.crn && unit(u.host))).reduce((n, u) => n + u.n, 0);
    const list = (L) => (L.length ? L.map((u) => `<button class="rg-p" data-act="rg-unit" data-crn="${esc(u.crn)}">${esc(u.crn)} <small>${esc(u.kind)}</small></button>`).join('') : '<span class="sub">لا توجد.</span>');
    return `${head}<div class="rg-ks">${kpi(new Set(U.map((u) => u.code || u.course)).size, 'المقررات')}${kpi(th, 'الشعب النظرية')}${kpi(U.length - th, 'الشعب العملية')}${kpi(tr, 'المتدربون', 'دون تكرار الشعبة العملية المقترنة')}${kpi(P(pct(sum((u) => u.work.f), sum((u) => u.work.t))), 'اكتمال أعمال السنة')}${kpi(P(pct(sum((u) => u.final.f), sum((u) => u.final.t))), 'اكتمال الاختبار النهائي')}${kpi(P(pct(same, got)), 'المطابقة بين حاضر ورايات', got ? `${same} من ${got} درجة مستوردة` : 'لا درجات مستوردة بعد')}${kpi(un.length, 'شعب لم تتم مزامنتها')}${kpi(rv.length, 'شعب تحتاج مراجعة', '', rv.length ? 'hot' : '')}</div>
      <div class="rg-2"><section class="panel"><h2>لم تتم مزامنتها</h2><div class="rg-ps">${list(un)}</div></section><section class="panel"><h2>تحتاج إلى مراجعة</h2><div class="rg-ps">${list(rv)}</div></section></div>
      ${G.length ? chart(U) : ''}<section class="panel"><h2>المقررات والشعب</h2>${secTable(U)}</section>`;
  };

  CHG['rg-f'] = (el) => {
    const k = el.dataset.k, v = el.value;
    if (k === 'term') { S.f.term = v; openUnit(''); return; }
    if (k === 'crn') { openUnit(v); return; }
    S.f[k] = v; if (k === 'code') S.f.kind = ''; openUnit('');
  };
  function picker() {
    const U = units(), H = window.HAADER_TERMS, T = H && H.all ? H.all().filter((t) => t.status !== 'future') : [], f = S.f, cur = S.ov.term, C = [...new Map(U.map((u) => [u.code || u.course, u.course])).entries()];
    const V = U.filter((u) => (!f.code || (u.code || u.course) === f.code)), Ks = [...new Set(V.map((u) => u.kind))], N = V.filter((u) => !f.kind || u.kind === f.kind);
    const sl = (k, l, o, v) => `<label>${l}<select data-change="rg-f" data-k="${k}" id="rgF-${k}">${o.map(([a, b]) => `<option value="${esc(a)}" ${v === a ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label>`;
    const other = f.term && f.term !== cur;
    return `<section class="panel rg-pick"><div class="row">${sl('term', 'الفصل التدريبي', T.length ? T.map((t) => [t.id, H.label ? H.label(t) : t.name]) : [[cur, S.ov.name]], f.term || cur)}${other ? '' : sl('code', 'المقرر', [['', 'كل المقررات']].concat(C.map(([k, n]) => [k, `${n} (${k})`])), f.code) + sl('kind', 'نوع الشعبة', [['', 'الكل']].concat(Ks.map((k) => [k, k])), f.kind) + sl('crn', 'رقم الشعبة', [['', 'اختر الشعبة']].concat(N.map((u) => [u.crn, `${u.crn} (${u.kind})، ${u.n} متدرباً`])), S.u)}</div>
      ${other ? '<div class="gnote warn">الاستيراد والمزامنة للفصل الحالي وحده حتى لا تدخل درجات فصل في فصل آخر. عمليات الفصول السابقة في <button class="lnk" data-act="rg-page" data-v="rgslog">سجل المزامنة</button>.</div>' : ''}</section>`;
  }
  const doneSteps = (p) => { const s = S.run && S.run.status !== 'fail' ? 4 : S.stage ? 3 : p.src ? 2 : 1; return `<ol class="rg-st">${['اختيار الشعبة', 'استيراد من رايات', 'مراجعة الدرجات', 'اختيار ما يُزامن', 'الحفظ والتحقق'].map((x, i) => `<li class="${i < s ? 'done' : i === s ? 'cur' : ''}" ${i === s ? 'aria-current="step"' : ''}>${x}</li>`).join('')}</ol>`; };
  function reviewTable(p) {
    const C = p.comps, src = !!p.src, may = p.may && !p.gate && S.ov.allowed, R = (l) => (S.show === 'all' ? true : S.show === 'red' ? l.st && !['same', 'diff', 'empty', 'out'].includes(l.st) : l.st === S.show), L = p.lines.filter(R), n = (v) => (v == null ? '<span class="sub">—</span>' : v);
    const cell = (l, c) => { const x = l.c[c.k] || {}, id = l.id + '|' + c.k, pick = may && can1(l, x);
      return `<td class="n rg-r ${x.st || ''}" data-l="${esc(compT(c, C))} في رايات">${pick ? `<label><input type="checkbox" data-change="rg-pick" data-id="${esc(l.id)}" data-k="${esc(c.k)}" ${S.sel[id] ? 'checked' : ''} aria-label="اعتماد ${esc(compT(c, C))} لـ${esc(l.name || l.id)}"> ${n(x.r)}</label>` : n(x.r)}${x.warn ? `<small class="rg-w">${esc(x.warn)}</small>` : ''}</td><td class="n ${x.st === 'diff' ? 'old' : ''}" data-l="${esc(compT(c, C))} في حاضر">${n(x.h)}</td>`; };
    return `<div class="tw"><table class="rg-t rg-v"><thead><tr><th rowspan="2" class="n">م</th><th rowspan="2">اسم المتدرب</th><th rowspan="2" class="n">الرقم التدريبي</th>${src ? C.map((c) => `<th colspan="2" class="n">${esc(compT(c, C))} <small>/${c.max}</small></th>`).join('') + '<th colspan="2" class="n">الإجمالي</th><th rowspan="2">حالة المطابقة</th>' : C.map((c) => `<th rowspan="2" class="n">${esc(compT(c, C))} <small>/${c.max}</small></th>`).join('') + '<th rowspan="2" class="n">الإجمالي</th><th rowspan="2">حالة القيد</th>'}</tr>${src ? `<tr>${C.concat([0]).map(() => '<th class="n">رايات</th><th class="n">حاضر</th>').join('')}</tr>` : '<tr></tr>'}</thead><tbody>
      ${L.map((l, i) => `<tr class="l-${l.st || ''}"><td class="n">${i + 1}</td><td class="nm" data-l="المتدرب">${esc(l.name || '')}</td><td class="n" data-l="الرقم">${esc(l.id)}</td>${src ? C.map((c) => cell(l, c)).join('') + `<td class="n" data-l="الإجمالي في رايات"><b>${n(l.rt)}</b></td><td class="n" data-l="الإجمالي في حاضر"><b>${n(l.ht)}</b></td><td data-l="الحالة">${chip(LINE, l.st)}${l.msg ? `<small class="rg-n">${esc(l.msg)}</small>` : l.st === 'diff' && Object.values(l.c).every((x) => x.st !== 'diff') ? '<small class="rg-n">مرصودة في رايات وفارغة في حاضر</small>' : ''}</td>` : C.map((c) => `<td class="n" data-l="${esc(compT(c, C))}">${n((l.c[c.k] || {}).h)}</td>`).join('') + `<td class="n" data-l="الإجمالي"><b>${n(l.ht)}</b></td><td data-l="حالة القيد"><small>${esc(l.reg || '')}</small></td>`}</tr>`).join('') || `<tr><td colspan="20" class="sub">لا متدربين بهذه التصفية.</td></tr>`}</tbody></table></div>`;
  }
  function runBox(r) {
    if (!r) return ''; const m = RUN[r.status];
    return `<section class="panel rg-run ${m[0]}" id="rgRun" role="status"><h2>${m[1]} ${r.status === 'ok' ? `حُفظت ${r.n_ok} درجة في حاضر` : r.status === 'partial' ? `حُفظت ${r.n_ok} درجة، وبقي ما يحتاج مراجعة` : 'لم تكتمل المزامنة'}</h2><p>أُعيدت قراءة المحفوظ: صحيح ${r.n_ok}${r.n_fail ? `، لم يُحفظ ${r.n_fail}` : ''}${r.n_left ? `، حالات لم تُعتمد أو تحتاج تحققاً ${r.n_left}` : ''}. جديدة ${r.n_add}، مستبدلة ${r.n_chg}. رقم العملية <span dir="ltr">${esc(r.id)}</span>، ${esc(fmt(r.done_at))}.</p>${r.gi ? `<button class="btn s" data-act="rg-undo" data-gi="${esc(r.gi)}">تراجع عن هذه العملية</button>` : ''}</section>`;
  }
  function unitView() {
    const p = S.plan, o = unit(S.u) || {}; if (S.perr) return `<div class="gnote bad">${esc(S.perr)} <button class="btn s" data-act="rg-re">إعادة المحاولة</button></div>`;
    if (!p) return '<div class="sub">جارٍ تحميل الشعبة…</div>';
    const u = p.unit, C = p.comps, g = stats(), src = p.src, may = p.may && !p.gate && S.ov.allowed && u.host, open = src && src.status === 'open', nSel = picked().length, dis = (x) => (x ? '' : 'disabled'), w = o.work || { f: 0, t: 0 }, fi = o.final || { f: 0, t: 0 };
    const b = (act, l, on, c) => `<button class="btn ${c || ''}" data-act="${act}" ${dis(on)}>${l}</button>`;
    return `<section class="panel rg-h"><div class="row between"><div><h2>${esc(u.course || '')} <small dir="auto">${esc(u.code || '')}</small></h2><div class="sub">الشعبة <b>${esc(u.crn)}</b>، ${esc(u.kind)}، ${esc(S.ov.name || '')}${o.trainer ? `، ${esc(o.trainer)}` : ''}</div></div>${chip(SYNC, o.sync || 'none')}</div>
        <dl><div><dt>المتدربون</dt><dd>${g.n}</dd></div><div><dt>أعمال السنة</dt><dd>${barT(w)}</dd></div><div><dt>الاختبار النهائي</dt><dd>${barT(fi)}</dd></div><div><dt>اكتمال الدرجات</dt><dd>${P(pct(w.f + fi.f, w.t + fi.t))}</dd></div><div><dt>آخر مزامنة</dt><dd>${o.last ? esc(fmt(o.last.at)) : 'لا توجد'}</dd></div></dl>
        ${u.host && u.host !== u.crn ? `<div class="gnote info">ليس لهذه الشعبة العملية سجل درجات مستقل في رايات: درجاتها مكوّنات الجزء العملي في سجل الشعبة ${esc(u.host)}، ولا يُقرأ هنا غيرها.</div>` : ''}${u.host === u.crn && u.part ? `<div class="gnote info">تُعرض هنا مكوّنات الجزء ال${esc(u.part)} وحدها، ومكوّنات الجزء الآخر في الشعبة ${esc(u.pair)}.</div>` : ''}
        ${doneSteps(p)}
        ${p.may ? `<div class="row rg-a">${b('rg-conn', 'الاتصال برايات', u.host)}<label class="btn p ${may && !S.saving ? '' : 'off'}">استيراد الدرجات<input type="file" id="rgFile" accept=".xlsx,.xls" multiple hidden data-change="rg-files" ${dis(may && !S.saving)}></label>${bridgeOk() ? b('rg-pkg', 'قراءة عبر الجسر', may) : ''}${b('rg-review', 'مراجعة الدرجات', src && !S.loading)}${b('rg-sync', `مزامنة الدرجات${nSel ? ` (${nSel})` : ''}`, may && nSel, nSel && !S.stage ? 'p' : '')}${b('rg-save', 'حفظ التغييرات', may && S.stage, S.stage ? 'p' : '')}${b('rg-cancel', 'إلغاء المزامنة', open)}${b('rg-xl', 'تصدير تقرير Excel', 1)}${b('rg-pdf', 'تصدير تقرير PDF', 1)}</div>
        <div class="sub">الاستيراد: ملفات «تصدير القالب» من رايات، ملف لكل مكوّن، ويمكن اختيارها معاً: ${C.map((c) => `«${esc(c.desc)}»`).join('، ')}.</div>` : `<div class="sub">للاطلاع: الاستيراد والحفظ لمدرب الشعبة.</div><div class="row">${b('rg-xl', 'تصدير تقرير Excel', 1)}${b('rg-pdf', 'تصدير تقرير PDF', 1)}</div>`}
        ${S.paste ? `<div class="rg-br"><b>القراءة عبر «جسر حاضر»</b><ol class="rg-steps"><li>افتح <a href="${RAYAT}" target="_blank" rel="noopener">إدخال الدرجات في رايات</a> وسجّل دخولك.</li><li>اضغط إشارة «جسر حاضر» والصق الحزمة المنسوخة. الجسر يقرأ فقط ولا يكتب. <button class="lnk" data-act="rg-bm">تثبيت الإشارة أو تحديثها</button></li><li>انسخ النتيجة والصقها هنا.</li></ol><label>نتيجة الجسر<textarea id="rgTxt" rows="3" dir="ltr">${esc(($('#rgTxt') || {}).value || '')}</textarea></label><div class="row"><button class="btn p" data-act="rg-take">استيراد النتيجة</button></div></div>` : ''}</section>
      ${S.saving && !S.stage ? '<div class="gnote info" role="status">جارٍ القراءة والمطابقة…</div>' : ''}${errBox(S.errs)}${runBox(S.run)}
      ${S.stage ? `<section class="panel rg-stage" id="rgStage"><h2>جاهزة للحفظ: ${S.stage.length} درجة</h2><p>لم يُحفظ شيء بعد. راجع القديمة والجديدة، ثم اضغط «حفظ التغييرات».</p>${changeT(S.stage)}<div class="row"><button class="btn p" data-act="rg-save">حفظ التغييرات</button><button class="btn" data-act="rg-unstage">رجوع إلى الاختيار</button></div></section>` : ''}
      <section id="rgRev" class="panel"><div class="row between"><h2 style="margin:0">${src ? 'مراجعة الدرجات' : 'درجات الشعبة في حاضر'}</h2>${src ? `<small class="sub">مستوردة ${esc(fmt(src.at))}، ${esc((src.files || []).join('، '))}${src.status === 'done' ? '، حُفظ منها' : '، لم تُحفظ'}</small>` : ''}</div>
        ${src ? `<div class="rg-ks s">${kpi(g.n, 'إجمالي المتدربين')}${kpi(g.same, 'المطابقون')}${kpi(g.review, 'يحتاجون مراجعة', '', g.review ? 'hot' : '')}${kpi(g.got, 'الدرجات المستوردة')}${kpi(g.blank, 'درجات غير مرصودة')}</div>${errBox2(p.errors)}
        <div class="row rg-fl"><label>عرض<select data-change="rg-show">${[['all', 'كل المتدربين'], ['diff', '🟡 اختلاف في الدرجة'], ['red', '🔴 غير موجود أو يحتاج تحققاً'], ['empty', '⚪ درجة غير مرصودة'], ['same', '🟢 مطابق']].map(([k, l]) => `<option value="${k}" ${S.show === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>${may && g.can ? `<button class="btn s" data-act="rg-all" data-v="new">تحديد الجديدة فقط</button><button class="btn s" data-act="rg-all" data-v="diff">تحديد كل الاختلافات</button><button class="btn s" data-act="rg-all" data-v="none">إلغاء التحديد</button>` : ''}</div>` : errBox2(p.errors)}
        ${reviewTable(p)}</section>`;
  }
  const errBox2 = (L) => errBox(L).replace(' id="rgErr" role="alert"', '');
  ACT['rg-unstage'] = () => { S.stage = null; render(true); };
  ACT['rg-re'] = () => openUnit(S.u);
  VIEWS.rgsync = () => {
    const [stop, head] = gate0('اختر الشعبة، واستورد درجاتها من رايات، وراجعها، ثم احفظ ما تعتمده.'); if (stop) return stop;
    if (S.u && !S.plan && !S.loading && !S.perr) { S.loading = true; plan(); }
    return head + picker() + (S.f.term && S.f.term !== S.ov.term ? '' : S.u ? unitView() : `<section class="panel"><h2>شعبك في ${esc(S.ov.name || '')}</h2>${units().length ? secTable(units().filter((u) => (!S.f.code || (u.code || u.course) === S.f.code) && (!S.f.kind || u.kind === S.f.kind))) : '<div class="sub">لا توجد شعب مسندة إليك في هذا الفصل.</div>'}</section>`);
  };

  /* ---------- السجل ---------- */
  const OP = { sync: 'مزامنة', cancel: 'إلغاء', import: 'استيراد مرفوض' };
  const logRows = (L) => [['رقم العملية', 'النوع', 'المقرر', 'الشعبة', 'نوع الشعبة', 'المستوردة', 'الجديدة', 'المستبدلة', 'التاريخ والوقت', 'المستخدم', 'النتيجة']].concat(L.map((r) => [r.id, OP[r.op], r.course || '', r.crn, r.kind || '', r.n_read, r.n_add, r.n_chg, fmt(r.at), r.by_name || '', (RUN[r.status] || [0, 0, r.status])[2] + (r.undone ? '، تم التراجع عنها' : '') + (r.error ? ': ' + r.error : '')]));
  async function loadLog() { S.lbusy = true; try { S.log = { rows: await SRV('rgs_log', { p: S.lf }) }; } catch (e) { S.log = { rows: [], err: errMsg(e, 'تعذر تحميل السجل.') }; } S.lbusy = false; render(true); }
  CHG['rg-lf'] = (el) => { S.lf[el.dataset.k] = el.value; loadLog(); };
  ACT['rg-log-x'] = () => window.HAADER_XL([['سجل المزامنة', logRows(S.log.rows), [26, 14, 28, 12, 12, 12, 12, 12, 24, 26, 44]]], 'سجل مزامنة الدرجات مع رايات.xlsx');
  ACT['rg-det'] = async (e) => {
    try {
      const r = await SRV('rgs_run_get', { p_id: e.dataset.id }), C = r.comps || [], n = (v) => (v == null ? '—' : v);
      modal(`<h2>تفاصيل العملية</h2><p>${chip(RUN, r.status)} ${esc(OP[r.op])}، ${esc(r.course || '')}، الشعبة ${esc(r.crn)} (${esc(r.kind || '')})، ${esc(fmt(r.at))}، ${esc(r.by_name || '')}. <span dir="ltr">${esc(r.id)}</span></p>${r.error ? `<div class="gnote bad">${esc(r.error)}</div>` : ''}${(r.files || []).length ? `<p class="sub">المصدر: ${esc(r.files.join('، '))}</p>` : ''}
        ${(r.lines || []).length ? `<p class="sub">الدرجات الأصلية كما وردت من رايات، وما كان في حاضر قبلها وما صار بعدها.</p><div class="tw"><table class="rg-t"><thead><tr><th>المتدرب</th><th class="n">الرقم</th>${C.map((c) => `<th class="n">${esc(compT(c, C))}<br><small>رايات | قبل | بعد</small></th>`).join('')}<th>الحالة عند المراجعة</th></tr></thead><tbody>${r.lines.map((l) => `<tr><td>${esc(l.name || '')}</td><td class="n">${esc(l.id)}</td>${C.map((c) => { const x = l.c[c.k] || {}, d = (l.do || []).includes(c.k); return `<td class="n ${d ? 'rg-d' : ''}">${n(x.r)} | ${n(x.h)} | ${d ? `<b>${n((l.now || {})[c.k])}</b>` : n((l.now || {})[c.k])}</td>`; }).join('')}<td>${l.st ? chip(LINE, l.st) : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
        <div class="row">${r.gi && !r.undone && !PAST() && (r.by_name === (A.me || {}).name) ? `<button class="btn d" data-act="rg-undo" data-gi="${esc(r.gi)}">تراجع عن العملية</button>` : ''}<button class="btn" data-act="modal-close">إغلاق</button></div>`, 'wide');
    } catch (x) { toast(errMsg(x, 'تعذر فتح العملية.')); }
  };
  VIEWS.rgslog = () => {
    const [stop, head] = gate0('كل استيراد ومزامنة وإلغاء: من نفّذه ومتى، وماذا تغيّر.'); if (stop) return stop;
    const H = window.HAADER_TERMS, T = H && H.all ? H.all().filter((t) => t.status !== 'future') : [], f = S.lf; if (!('term' in f)) f.term = PAST() ? W.termView : (H && H.active && (H.active.id || H.active)) || '';
    if (!S.log) { if (!S.lbusy) loadLog(); return head + '<div class="sub">جارٍ التحميل…</div>'; }
    const R = S.log.rows; S.lcrn = [...new Set((S.lcrn || []).concat(R.map((r) => r.crn)))].sort();
    const sl = (k, l, o) => `<label>${l}<select data-change="rg-lf" data-k="${k}"><option value="">الكل</option>${o.map(([v, x]) => `<option value="${esc(v)}" ${f[k] === v ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>`;
    return `${head}<section class="panel"><div class="row">${T.length ? sl('term', 'الفصل التدريبي', T.map((t) => [t.id, H.label(t)])) : ''}${sl('crn', 'الشعبة', S.lcrn.map((x) => [x, x]))}${sl('status', 'النتيجة', Object.entries(RUN).map(([k, m]) => [k, m[2]]))}${R.length && can('export') ? '<button class="btn s" data-act="rg-log-x">تصدير Excel</button>' : ''}</div></section>
      ${S.log.err ? `<div class="gnote bad">${esc(S.log.err)}</div>` : `<section class="panel"><h2>${R.length} عملية</h2>${R.length ? `<div class="tw"><table class="rg-t"><thead><tr><th>التاريخ والوقت</th><th>العملية</th><th>المقرر</th><th class="n">الشعبة</th><th>النوع</th><th class="n">المستوردة</th><th class="n">التغييرات</th><th>المستخدم</th><th>النتيجة</th><th></th></tr></thead><tbody>${R.map((r) => `<tr><td><small>${esc(fmt(r.at))}</small></td><td>${OP[r.op]}</td><td>${esc(r.course || '')}</td><td class="n">${esc(r.crn)}</td><td>${esc(r.kind || '')}</td><td class="n">${r.n_read}</td><td class="n">${r.n_add + r.n_chg}</td><td>${esc(r.by_name || '')}</td><td>${chip(RUN, r.status)}${r.undone ? '<small class="rg-n">تم التراجع عنها</small>' : ''}${r.error ? `<small class="rg-n">${esc(r.error)}</small>` : ''}</td><td><button class="btn s" data-act="rg-det" data-id="${esc(r.id)}">التفاصيل</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="sub">لا توجد عمليات بهذه التصفية.</div>'}</section>`}`;
  };
  if (typeof VIEW_ACTS !== 'undefined') ['rg-page', 'modal-close'].forEach((k) => VIEW_ACTS.add(k));
  window.HAADER_RGS = { S, readFiles, readBridge, readSheet, pdfDoc, openUnit };
})();
