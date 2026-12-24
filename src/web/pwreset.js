/* ====================================================================
   «نسيت كلمة المرور؟» (نسخة الويب: الدخول وكلمات المرور فيها وحدها)
   - صفحة الدخول: طلب باسم المستخدم أو الرقم التدريبي أو البريد المرتبط بالحساب. الرد واحد دائماً
     فلا يُكشف هل الحساب مسجل. يصل الطلب إلى المدرب ومسؤول المنصة.
   - «مساعدة في الدخول»: يختار المتدرب مشكلته فيُوجَّه إلى حلها، أو يستعيد حسابه برمز الاستعادة،
     أو يرسل طلباً ويتابعه برقم المتابعة.
   - المعالجة في «استعادة الحسابات» (src/web/acct.js).
   - صاحب الرابط: يعيّن كلمة مرور جديدة بنفسه؛ تصل إلى الخادم بصمة PBKDF2 لا الكلمة.
   الخادم: supabase/11_pw_reset.sql و29_acct.sql
   ==================================================================== */
if (document.getElementById('shell') && window.HAADER_WEB) (() => {
  const W = window.HAADER_WEB;
  const F = { mode: '', sent: false, err: '', busy: false, token: '', check: null, done: '' };
  const mt = /(?:^#|&)reset=([0-9a-f]{64})(?:&|$)/.exec(location.hash || '');
  if (mt) {
    F.mode = 'reset'; F.token = mt[1];
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* يبقى الرمز في الذاكرة */ }
  }
  const refresh = () => { try { if (window.HAADER_WEB_RENDER) window.HAADER_WEB_RENDER(); else render(true); } catch (e) { /* */ } };
  const back = '<p class="sub gatehelp"><button type="button" class="linkbtn" data-act="pw-back">العودة إلى تسجيل الدخول</button></p>';
  const tm = (iso) => { try { return new Date(iso).toLocaleString('ar-SA-u-nu-latn-ca-gregory', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh' }); } catch (e) { return String(iso || ''); } };

  /* مشكلات الدخول: العنوان، الشرح المختصر، الخطوات، هل ينفع رمز الاستعادة */
  const ISS = {
    forgot: ['نسيت كلمة المرور', 'ولا أذكر ما اخترته', ['إن كنت أنشأت «رمز استعادة» من بوابتك فاستخدمه الآن، وعيّن كلمة جديدة فوراً دون انتظار.', 'إن لم يكن لديك رمز فأرسل طلباً، ويعالجه مدربك.'], true],
    wrong: ['أكتب كلمة المرور ولا يقبلها', 'تظهر: اسم المستخدم أو كلمة المرور غير صحيحة', ['اسم المستخدم هو رقمك التدريبي (9 أرقام) بلا مسافات.', 'حوّل لوحة المفاتيح إلى الإنجليزية، وانتبه للأحرف الكبيرة والصغيرة.', 'كلمة مرور حاضر مستقلة عن كلمة مرور «مسار» و«تقني».', 'إن غيّرت الكلمة المؤقتة عند أول دخول فاستخدم الكلمة التي اخترتها أنت.'], true],
    temp: ['الكلمة المؤقتة لا تعمل', 'سلّمني المدرب كلمة ولم أستطع الدخول بها', ['للكلمة المؤقتة مدة محددة، وبعدها تتوقف. اطلب كلمة جديدة.', 'إن صدرت لك أكثر من كلمة فالأخيرة وحدها تعمل.', 'انسخها كما هي مع الشرطة بين الجزأين.'], false],
    noacct: ['لم أستلم كلمة مرور', 'لم أدخل المنصة من قبل', ['أرسل طلباً برقمك التدريبي، فيُصدر لك مدربك بيانات الدخول ويسلمها لك مباشرة.'], false],
    link: ['رابط الاستعادة لا يعمل أو لم يصلني', 'انتهت صلاحيته أو استُخدم', ['ابحث عن الرسالة في بريدك التدريبي (الرقم التدريبي@tvtc.edu.sa)، وفي مجلد البريد غير الهام.', 'الرابط يعمل مرة واحدة ولمدة محددة، والرابط الأحدث يُلغي ما قبله.', 'إن انتهى فأرسل طلباً جديداً.'], false],
    disabled: ['تظهر رسالة أن الحساب معطّل', '', ['تعطيل الحساب وتفعيله من مسؤول المنصة. أرسل طلباً ليراجع حالتك.'], false],
  };
  const codeFmt = (v) => String(v || '').toUpperCase().replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c));
  const TR = { new: ['وصل طلبك', 'لم يبدأ العمل عليه بعد. أعد المتابعة لاحقاً.'], work: ['طلبك قيد المعالجة', ''], stuck: ['انتهت المدة دون إكمال', 'انتهت صلاحية الرابط أو الكلمة المؤقتة قبل استخدامها. أرسل طلباً جديداً.'], done: ['اكتمل طلبك', 'عُيّنت كلمة مرور جديدة لحسابك. سجّل الدخول بها.'], closed: ['أُغلق الطلب', 'أغلقه المدرب أو مسؤول المنصة. إن بقيت المشكلة فراجع مدربك أو أرسل طلباً جديداً.'] };
  function trackMsg(t) {
    const x = TR[t.st] || TR.new; let d = x[1];
    if (t.st === 'work') d = t.method === 'link' ? `أُنشئ لك رابط استعادة يُرسل إلى بريدك التدريبي، وهو صالح حتى ${tm(t.exp)}. تحقق من البريد غير الهام أيضاً.` : t.method === 'temp' ? `صدرت لك كلمة مرور مؤقتة صالحة حتى ${tm(t.exp)}. استلمها من مدربك مباشرة.` : 'تحقق المدرب من طلبك ويجري إكماله.';
    return `<div class="${t.st === 'stuck' ? 'err' : 'okbox'}" role="status"><b>${x[0]}</b><br>${esc(d)}</div>`;
  }
  function gate() {
    if (F.mode === 'help') {
      const it = ISS[F.iss];
      if (!it) return { key: 'pw-help', inner: `<h2>مساعدة في الدخول</h2><p class="sub">اختر ما يواجهك.</p><div class="pwh">${Object.entries(ISS).map(([k, x]) => `<button type="button" data-act="pw-iss" data-k="${k}"><b>${x[0]}</b>${x[1] ? `<small>${x[1]}</small>` : ''}</button>`).join('')}</div><p class="sub gatehelp"><button type="button" class="linkbtn" data-act="pw-track">متابعة طلب سابق</button></p>${back}` };
      return { key: 'pw-help-' + F.iss, inner: `<h2>${it[0]}</h2><ul class="pwhl">${it[2].map((x) => `<li>${esc(x)}</li>`).join('')}</ul><div class="stack">${it[3] ? '<button type="button" class="btn p" data-act="pw-recover">لدي رمز استعادة</button>' : ''}<button type="button" class="btn ${it[3] ? '' : 'p'}" data-act="pw-ask">إرسال طلب</button></div><p class="sub gatehelp"><button type="button" class="linkbtn" data-act="pw-help">مشكلة أخرى</button></p>${back}` };
    }
    if (F.mode === 'otp') return { key: 'pw-otp' + (F.busy ? 'b' : '') + (F.err ? 'e' + F.err.length : ''), inner: `<h2>نسيت كلمة المرور؟</h2><p class="sub">اكتب بياناتك المسجلة، ويصلك رمز تحقق تعيّن به كلمة مرور جديدة بنفسك.</p>
        <form class="stack" data-pwo novalidate><label>الرقم التدريبي أو اسم المستخدم<input type="text" id="poU" dir="ltr" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="100" value="${esc(F.v || '')}"></label>
        <label>${F.ch && F.ch.sms ? 'البريد الرسمي أو رقم الجوال المسجل' : 'البريد الرسمي المسجل'}<input type="${F.ch && F.ch.sms ? 'text' : 'email'}" id="poC" dir="ltr" autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="200" placeholder="بريدك في الكلية" value="${esc(F.c || '')}"></label><p class="sub">بريد المتدرب: الرقم التدريبي@tvtc.edu.sa</p>
        <div id="poE" class="err" role="alert" ${F.err ? '' : 'hidden'}>${esc(F.err)}</div><button class="btn p" type="submit" ${F.busy ? 'disabled' : ''}>${F.busy ? 'جارٍ التحقق…' : 'التحقق من الهوية وإرسال رمز التحقق'}</button></form><p class="sub gatehelp"><button type="button" class="linkbtn" data-act="pw-recover">لدي رمز استعادة</button></p>${back}` };
    if (F.mode === 'code') return { key: 'pw-code' + (F.busy ? 'b' : '') + (F.err ? 'e' + F.err.length : '') + (F.cn || 0), inner: `<h2>أدخل رمز التحقق</h2><div class="okbox" role="status">إن كانت بياناتك مطابقة للمسجل فقد أرسلنا رمزاً من 6 أرقام إلى ${F.c.indexOf('@') > 0 ? 'بريدك' : 'جوالك'}. الرمز صالح 10 دقائق ولمرة واحدة. تحقق من البريد غير الهام أيضاً.</div>
        <form class="stack" data-pwoc novalidate><label>رمز التحقق<input type="text" id="poK" class="otpk" dir="ltr" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••"></label>
        <div id="poKE" class="err" role="alert" ${F.err ? '' : 'hidden'}>${esc(F.err)}</div><button class="btn p" type="submit" ${F.busy ? 'disabled' : ''}>${F.busy ? 'جارٍ التحقق…' : 'تأكيد الرمز'}</button></form>
        <p class="sub gatehelp"><button type="button" class="linkbtn" data-act="pw-again" id="poA" ${F.at && Date.now() - F.at < 60000 ? 'disabled' : ''}>إرسال رمز جديد</button> <button type="button" class="linkbtn" data-act="pw-otp">تعديل البيانات</button> <button type="button" class="linkbtn" data-act="pw-help">لم يصلني الرمز</button></p>${back}` };
    if (F.mode === 'recover') return { key: 'pw-rec' + (F.busy ? 'b' : '') + (F.err ? 'e' + F.err.length : ''), inner: `<h2>الاستعادة برمزك</h2><p class="sub">الرمز الذي أنشأته من بوابتك: 20 حرفاً ورقماً.</p><form class="stack" data-pwrc novalidate><label>الرقم التدريبي<input type="text" id="rcU" dir="ltr" inputmode="numeric" autocomplete="username" maxlength="40" value="${esc(F.v || '')}"></label><label>رمز الاستعادة<input type="text" id="rcC" dir="ltr" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" value="${esc(F.c || '')}"></label>
        <div id="rcE" class="err" role="alert" ${F.err ? '' : 'hidden'}>${esc(F.err)}</div><button class="btn p" type="submit" ${F.busy ? 'disabled' : ''}>${F.busy ? 'جارٍ التحقق…' : 'متابعة'}</button></form><p class="sub gatehelp"><button type="button" class="linkbtn" data-act="pw-ask">ليس لدي رمز: إرسال طلب</button></p>${back}` };
    if (F.mode === 'track') return { key: 'pw-track' + (F.busy ? 'b' : '') + (F.err ? 'e' + F.err.length : '') + (F.tr ? F.tr.st + (F.tn || 0) : ''), inner: `<h2>متابعة الطلب</h2><form class="stack" data-pwtr novalidate><label>رقم المتابعة<input type="text" id="trC" dir="ltr" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="XXXX-XXXX" value="${esc(F.c || '')}"></label>
        <div id="trE" class="err" role="alert" ${F.err ? '' : 'hidden'}>${esc(F.err)}</div>${F.tr ? trackMsg(F.tr) : ''}<button class="btn p" type="submit" ${F.busy ? 'disabled' : ''}>${F.busy ? 'جارٍ البحث…' : 'عرض الحالة'}</button></form>${F.tr && (F.tr.st === 'stuck' || F.tr.st === 'closed') ? '<p class="sub gatehelp"><button type="button" class="linkbtn" data-act="pw-ask">إرسال طلب جديد</button></p>' : ''}${back}` };
    if (F.mode === 'forgot') {
      const as = F.as || 'trainee';
      const AS = { trainee: ['متدرب', 'الرقم التدريبي أو بريدك التدريبي', 'numeric', 'بريدك التدريبي (الرقم التدريبي@tvtc.edu.sa)'], trainer: ['مدرب', 'اسم المستخدم أو البريد المرتبط بحسابك', 'text', 'بريدك المسجل في المنصة'], head: ['رئيس القسم', 'اسم المستخدم أو البريد المرتبط بحسابك', 'text', 'بريدك المسجل في المنصة'] };
      const a = AS[as];
      if (F.sent) return { key: 'pw-sent' + as, inner: `<h2>استلمنا طلبك</h2><div class="okbox" role="status">إن كان ما كتبته مرتبطاً ${as === 'trainee' ? 'بمتدرب' : 'بحساب'} في المنصة فقد وصل طلبك إلى ${as === 'trainee' ? 'مدربك و' : ''}مسؤول المنصة. يصلك على ${a[3]} رابط آمن لمرة واحدة تعيّن به كلمة مرور جديدة بنفسك${as === 'trainee' ? '، أو يسلمك مدربك كلمة مؤقتة مباشرة' : ''}. لن تُرسل إليك كلمة مرور في أي رسالة.</div>
        <div class="pwcode"><span>رقم المتابعة</span><b dir="ltr">${esc(F.code)}</b><button type="button" class="btn s" data-act="pw-code">نسخ</button></div><p class="sub">احفظه لتعرف حالة طلبك من «مساعدة في الدخول».</p>${back}` };
      return { key: 'pw-forgot' + as + (F.busy ? 'b' : '') + (F.err ? 'e' + F.err.length : ''), inner: `<h2>${F.iss && F.iss !== 'forgot' && ISS[F.iss] ? 'إرسال طلب' : 'نسيت كلمة المرور؟'}</h2><p class="sub">${F.iss && F.iss !== 'forgot' && ISS[F.iss] ? 'المشكلة: ' + ISS[F.iss][0] + '.' : 'اختر نوع حسابك، واكتب ما يعرّف به، ثم أرسل الطلب.'}</p>
        <form class="stack" data-pwf novalidate><div class="pwas" role="radiogroup" aria-label="نوع الحساب">${Object.keys(AS).map((k) => `<label class="pwas-o${k === as ? ' on' : ''}"><input type="radio" name="pwas" value="${k}" ${k === as ? 'checked' : ''}> ${AS[k][0]}</label>`).join('')}</div>
        <label>${a[1]}<input type="text" id="pfU" dir="ltr" inputmode="${a[2]}" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="200" value="${esc(F.v || '')}"></label>
        <label>ملاحظة (اختيارية)<input type="text" id="pfN" maxlength="200" value="${esc(F.n || '')}"></label>
        <div id="pfE" class="err" role="alert" ${F.err ? '' : 'hidden'}>${esc(F.err)}</div>
        <button class="btn p" id="pfB" type="submit" ${F.busy ? 'disabled' : ''}>${F.busy ? 'جارٍ الإرسال…' : 'إرسال الطلب'}</button></form>${as === 'trainee' ? '<p class="sub gatehelp"><button type="button" class="linkbtn" data-act="pw-recover">لدي رمز استعادة</button></p>' : ''}${back}` };
    }
    if (F.mode === 'reset') {
      if (F.done) return { key: 'pw-done', inner: `<h2>تغيّرت كلمة المرور</h2><div class="okbox" role="status">عُيّنت كلمة المرور الجديدة للحساب <b dir="ltr">${esc(F.done)}</b>. أُنهيت الجلسات السابقة على كل الأجهزة. سجّل الدخول بها الآن.</div><p class="sub gatehelp"><button type="button" class="btn p" data-act="pw-back">تسجيل الدخول</button></p>` };
      const c = F.check;
      if (!c) return { key: 'pw-check', inner: '<h2>إعادة تعيين كلمة المرور</h2><p class="sub">جارٍ التحقق من الرابط…</p><div class="gspin" aria-hidden="true"></div>' };
      if (!c.ok) {
        const why = c.why === 'used' ? 'استُخدم هذا الرابط من قبل.' : c.why === 'expired' ? 'انتهت صلاحية هذا الرابط.' : c.why === 'net' ? 'تعذر التحقق من الرابط الآن. تحقق من الاتصال وأعد فتحه.' : 'هذا الرابط غير صالح.';
        return { key: 'pw-bad' + c.why, inner: `<h2>إعادة تعيين كلمة المرور</h2><div class="err" role="alert">${why}</div><p class="sub">اطلب رابطاً جديداً من «نسيت كلمة المرور؟».</p><p class="sub gatehelp"><button type="button" class="btn" data-act="pw-forgot">طلب جديد</button> <button type="button" class="linkbtn" data-act="pw-back">العودة إلى تسجيل الدخول</button></p>` };
      }
      return { key: 'pw-reset' + (F.busy ? 'b' : '') + (F.err ? 'e' + F.err.length : ''), inner: `<h2>تعيين كلمة مرور جديدة</h2><p class="sub">للحساب <b dir="ltr">${esc(c.login || '')}</b>. ${F.otp ? 'أكمل قبل' : 'الرابط صالح مرة واحدة حتى'} ${esc(tm(c.exp))}.</p>
        <form class="stack" data-pwr novalidate><label>كلمة المرور الجديدة<input type="password" id="prN" dir="ltr" autocomplete="new-password" minlength="8"></label><label>تأكيد كلمة المرور<input type="password" id="prR" dir="ltr" autocomplete="new-password" minlength="8"></label>
        <div id="prE" class="err" role="alert" ${F.err ? '' : 'hidden'}>${esc(F.err)}</div>
        <button class="btn p" id="prB" type="submit" ${F.busy ? 'disabled' : ''}>${F.busy ? 'جارٍ الحفظ…' : 'حفظ كلمة المرور الجديدة'}</button></form>${back}` };
    }
    return null;
  }
  async function checkToken() {
    try { F.check = await W.rpc('pw_reset_check', { p_token: F.token }); } catch (e) { F.check = { ok: false, why: 'net' }; }
    refresh();
  }
  if (F.mode === 'reset') checkToken();
  /* رابط الاستعادة القادم من صفحة دخول مسار (حساب واحد للمنصتين) */
  else if (location.hash === '#forgot') { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* */ } W.S.ready && setTimeout(() => { if (W.S.phase === 'login') ACT['pw-forgot'](); }, 400); }
  /* فتح رابط آخر والصفحة مفتوحة (تغيّر الجزء بعد # دون إعادة تحميل) */
  window.addEventListener('hashchange', () => {
    const m2 = /(?:^#|&)reset=([0-9a-f]{64})(?:&|$)/.exec(location.hash || ''); if (!m2) return;
    Object.assign(F, { mode: 'reset', token: m2[1], check: null, done: '', err: '', busy: false, sent: false });
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* */ }
    refresh(); checkToken();
  });

  /* التركيز فوراً: التأخير قد يخطف المؤشر من حقل بدأ المستخدم الكتابة فيه */
  const foc = () => { const u = document.querySelector('#gate input:not([type=radio])'); if (u) u.focus(); };
  const to = (o) => { Object.assign(F, { sent: false, err: '', busy: false, tr: null }, o); refresh(); foc(); };
  ACT['pw-help'] = () => to({ mode: 'help', iss: '' });
  ACT['pw-iss'] = (e) => to({ mode: 'help', iss: e.dataset.k });
  ACT['pw-ask'] = () => to({ mode: 'forgot', as: 'trainee', iss: F.iss || 'forgot', n: '' });
  ACT['pw-recover'] = () => { const u = document.getElementById('pfU'); to({ mode: 'recover', v: (u && u.value) || F.v || '', c: '' }); };
  ACT['pw-track'] = () => to({ mode: 'track', c: F.code || '' });
  ACT['pw-code'] = async () => { try { await navigator.clipboard.writeText(F.code || ''); toast('نُسخ رقم المتابعة.'); } catch (e) { toast('انسخ الرقم يدوياً: ' + F.code); } };
  /* قناة الرمز: يسأل الخادم مرة واحدة. إن لم تُفعّل بعد يبقى مسار الطلب السابق كما هو */
  const FN = () => (W.sb && W.sb.u ? W.sb.u + '/functions/v1/pw-otp' : '');
  async function call(body) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), body ? 20000 : 5000);
    try { const r = await fetch(FN(), { method: body ? 'POST' : 'GET', signal: c.signal, headers: Object.assign({ apikey: W.sb.k }, body ? { 'content-type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined }); return Object.assign({ status: r.status }, await r.json().catch(() => ({}))); } finally { clearTimeout(t); }
  }
  let chP = null; const channels = () => (chP = chP || call().then((r) => { F.ch = r.status === 200 && (r.email || r.sms) ? r : null; return F.ch; }).catch(() => { chP = null; return null; }));
  let tick = 0; const wait = () => { clearInterval(tick); tick = setInterval(() => { const b = document.getElementById('poA'), s = Math.ceil((60000 - (Date.now() - F.at)) / 1000); if (!b || s <= 0) { clearInterval(tick); if (b) { b.disabled = false; b.textContent = 'إرسال رمز جديد'; } return; } b.disabled = true; b.textContent = `إرسال رمز جديد بعد ${s} ث`; }, 500); };
  async function sendCode() {
    F.busy = true; F.err = ''; refresh(); let r;
    try { r = await call({ login: F.v, contact: F.c }); } catch (e) { r = { status: 0 }; }
    F.busy = false;
    if (r.ok) { F.oid = r.id; F.at = Date.now(); F.cn = (F.cn || 0) + 1; F.mode = 'code'; refresh(); foc(); wait(); return; }
    F.err = r.why === 'limited' ? 'محاولات كثيرة من هذا الاتصال. أعد المحاولة بعد ساعة، أو استخدم «مساعدة في الدخول».' : 'تعذر الإرسال الآن. تحقق من الاتصال وأعد المحاولة.'; refresh();
  }
  ACT['pw-otp'] = () => to({ mode: 'otp' });
  ACT['pw-again'] = () => { if (!F.busy && Date.now() - (F.at || 0) >= 60000) sendCode(); };
  ACT['pw-forgot'] = async () => {
    if (FN()) { const m0 = F.mode; const c = await channels(); if (F.mode !== m0) return; if (c) { to({ mode: 'otp', iss: 'forgot', v: F.v || '', c: '' }); return; } }
    oldForgot();
  };
  const oldForgot = () => { F.iss = 'forgot'; F.n = ''; F.mode = 'forgot'; F.sent = false; F.err = ''; F.v = ''; F.as = F.as || 'trainee'; refresh(); foc(); };
  document.addEventListener('change', (ev) => { const r = ev.target; if (r && r.name === 'pwas') { const u = document.getElementById('pfU'), n = document.getElementById('pfN'); F.v = u ? u.value : F.v; F.n = n ? n.value : F.n; F.as = r.value; F.err = ''; refresh(); foc(); } });
  ACT['pw-back'] = () => { F.mode = ''; F.iss = ''; F.tr = null; F.c = ''; F.n = ''; F.sent = false; F.err = ''; F.token = ''; F.check = null; F.done = ''; F.otp = false; F.oid = ''; refresh(); };

  document.addEventListener('submit', async (ev) => {
    const f = ev.target;
    if (f.matches && f.matches('form[data-pwf]')) {
      ev.preventDefault(); ev.stopPropagation();
      const v = String($('#pfU').value || '').trim(); F.v = v; F.n = String(($('#pfN') || {}).value || '').trim();
      if (!v) { F.err = (F.as || 'trainee') === 'trainee' ? 'اكتب رقمك التدريبي أو بريدك التدريبي.' : 'اكتب اسم المستخدم أو البريد المرتبط بحسابك.'; refresh(); return; }
      if ((F.as || 'trainee') === 'trainee' && v.indexOf('@') < 0 && !/^[0-9٠-٩]{9}$/.test(v)) { F.err = 'الرقم التدريبي 9 أرقام.'; refresh(); return; }
      F.busy = true; F.err = ''; refresh();
      try { const r = await W.rpc('help_request', { p_login: v, p_as: F.as || 'trainee', p_issue: F.iss || 'forgot', p_note: F.n || '' }); F.code = (r && r.code) || ''; F.sent = true; F.v = ''; F.n = ''; }
      catch (e) { F.err = 'تعذر إرسال الطلب الآن. تحقق من الاتصال وأعد المحاولة.'; }
      F.busy = false; refresh();
      return;
    }
    if (f.matches && f.matches('form[data-pwo]')) {
      ev.preventDefault(); ev.stopPropagation(); if (F.busy) return;
      F.v = codeFmt($('#poU').value).trim().toLowerCase(); F.c = codeFmt($('#poC').value).trim().toLowerCase();
      const fail = (t) => { F.err = t; refresh(); };
      if (!F.v) return fail('اكتب رقمك التدريبي أو اسم المستخدم.');
      if (/^\d+$/.test(F.v) && F.v.length !== 9) return fail('الرقم التدريبي 9 أرقام.');
      const isMail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(F.c), isTel = F.ch && F.ch.sms && /^(\+?966|00966|0)?5\d{8}$/.test(F.c.replace(/[\s-]/g, ''));
      if (!isMail && !isTel) return fail(F.ch && F.ch.sms ? 'اكتب بريدك الرسمي أو رقم جوالك المسجل.' : 'اكتب بريدك الرسمي كاملاً.');
      await sendCode(); return;
    }
    if (f.matches && f.matches('form[data-pwoc]')) {
      ev.preventDefault(); ev.stopPropagation(); if (F.busy) return;
      const k = codeFmt($('#poK').value).replace(/\D/g, ''), fail = (t) => { F.err = t; F.busy = false; F.cn = (F.cn || 0) + 1; refresh(); foc(); wait(); };
      if (k.length !== 6) return fail('الرمز 6 أرقام.');
      F.busy = true; F.err = ''; refresh();
      let r; try { r = await W.rpc('otp_verify', { p_id: F.oid, p_code: k }); } catch (e) { return fail('تعذر التحقق الآن. تحقق من الاتصال وأعد المحاولة.'); }
      if (!r || !r.ok) return fail('الرمز غير صحيح أو انتهت صلاحيته. بعد 5 محاولات اطلب رمزاً جديداً.');
      Object.assign(F, { mode: 'reset', token: r.token, otp: true, oid: '', check: null, done: '', err: '', busy: false, c: '' }); refresh(); checkToken(); return;
    }
    if (f.matches && f.matches('form[data-pwrc]')) {
      ev.preventDefault(); ev.stopPropagation();
      F.v = $('#rcU').value.trim(); F.c = $('#rcC').value.trim();
      const c = codeFmt(F.c).replace(/[^A-Z0-9]/g, ''), fail = (t) => { F.err = t; F.busy = false; refresh(); };
      if (!/^[0-9٠-٩]{9}$/.test(F.v.split('@')[0])) return fail('الرقم التدريبي 9 أرقام.');
      if (c.length !== 20) return fail('رمز الاستعادة 20 حرفاً ورقماً. راجع ما كتبته.');
      F.busy = true; F.err = ''; refresh();
      let r; try { r = await W.rpc('recovery_use', { p_id: F.v, p_code: c }); } catch (e) { return fail('تعذر التحقق الآن. تحقق من الاتصال وأعد المحاولة.'); }
      if (!r || !r.ok) return fail('الرقم التدريبي أو رمز الاستعادة غير صحيح، أو أُبدل الرمز بأحدث منه.');
      Object.assign(F, { mode: 'reset', token: r.token, check: null, done: '', err: '', busy: false, c: '' }); refresh(); checkToken();
      return;
    }
    if (f.matches && f.matches('form[data-pwtr]')) {
      ev.preventDefault(); ev.stopPropagation();
      F.c = $('#trC').value.trim(); F.tr = null; F.tn = (F.tn || 0) + 1; F.busy = true; F.err = ''; refresh();
      try { const r = await W.rpc('help_status', { p_code: F.c }); if (r && r.ok) F.tr = r; else F.err = 'رقم المتابعة غير صحيح. راجع ما كتبته.'; } catch (e) { F.err = 'تعذر الاتصال. أعد المحاولة.'; }
      F.busy = false; refresh();
      return;
    }
    if (f.matches && f.matches('form[data-pwr]')) {
      ev.preventDefault(); ev.stopPropagation();
      const n = $('#prN').value, r = $('#prR').value, login = (F.check && F.check.login) || '';
      const fail = (t) => { F.err = t; F.busy = false; refresh(); };
      const pt = window.HAADER_PWR.test(n, login); if (!pt.ok) return fail(pt.err);
      if (n !== r) return fail('كلمتا المرور غير متطابقتين.');
      F.busy = true; F.err = ''; refresh();
      try {
        const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join('');
        const hash = await W.pbkdf2(n, salt, 150000);
        const res = await W.rpc('pw_reset_finish', { p_token: F.token, p_salt: salt, p_iter: 150000, p_hash: hash });
        F.done = (res && res.login) || login; F.token = ''; F.busy = false; refresh();
      } catch (e) { fail((e && e.message) || 'لم تُحفظ كلمة المرور. أعد المحاولة.'); }
    }
  }, true);

  /* سجل تغيير كلمات المرور (من سجل الخادم) في صفحة «سجل الدخول» للمسؤول */
  const PL = { rows: null, busy: false, err: '' };
  async function loadPl() { if (PL.busy) return; PL.busy = true; try { PL.rows = await W.rpc('pw_change_log', { p_limit: 200 }); PL.err = ''; } catch (e) { PL.err = 'تعذر تحميل سجل كلمات المرور.'; } PL.busy = false; if (A.view === 'logins') render(true); }
  const PACT = { 'pw-change': 'غيّر كلمة مروره', 'pw-set': 'عيّن كلمة مرور لحساب', 'pw-reset-done': 'استعادة كلمة المرور', 'pw-reset-link': 'رابط استعادة' };
  const baseLogins = VIEWS.logins;
  VIEWS.logins = function () {
    const h = baseLogins.apply(this, arguments);
    if (!isAdmin()) return h;
    if (!PL.rows && !PL.busy && !PL.err) setTimeout(loadPl, 0);
    const fmt = (x) => { try { return new Date(x).toLocaleString('ar-SA-u-nu-latn', { timeZone: 'Asia/Riyadh', dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return x; } };
    return h + `<section class="panel" id="pwLog"><div class="row between"><h2 style="margin:0">سجل تغيير كلمات المرور</h2><button class="btn s" data-act="pwlog-refresh">تحديث</button></div>
      <div class="sub">من سجل الخادم: كل تغيير لكلمة مرور حساب في المنصة بهوية من أجراه ووقته. لا تُسجَّل كلمة المرور نفسها.</div>
      ${PL.err ? `<div class="gnote bad">${esc(PL.err)}</div>` : !PL.rows ? '<div class="sub">جارٍ التحميل…</div>' : !PL.rows.length ? '<div class="sub">لا تغييرات مسجلة بعد.</div>'
        : `<div class="tw"><table><thead><tr><th>الوقت</th><th>المنفّذ</th><th>العملية</th><th>التفاصيل</th></tr></thead><tbody>${PL.rows.map((x) => `<tr><td style="white-space:nowrap">${esc(fmt(x.at))}</td><td>${esc(x.by || '—')}</td><td>${esc(PACT[x.act] || x.act)}</td><td>${esc(x.det || '')}</td></tr>`).join('')}</tbody></table></div>`}</section>`;
  };
  ACT['pwlog-refresh'] = () => { PL.rows = null; loadPl(); };
  /* ---------- بوابة المتدرب: رمز الاستعادة ---------- */
  const RC = { st: null, busy: false };
  const rcBody = () => (!RC.st ? '<p class="sub">جارٍ التحميل…</p>' : RC.st.err ? '<p class="sub">تعذر التحميل. أعد فتح الصفحة.</p>' : `<p class="sub">${RC.st.at ? `لديك رمز أُنشئ في ${esc(tm(RC.st.at))}. إنشاء رمز جديد يُلغي القديم.` : 'أنشئ رمزاً واحفظه، فإن نسيت كلمة المرور استعدت حسابك بنفسك فوراً دون انتظار المدرب.'}</p><button class="btn ${RC.st.at ? '' : 'p'}" data-rc="make">${RC.st.at ? 'رمز جديد' : 'إنشاء رمز الاستعادة'}</button>`);
  const rcPaint = () => { const e = document.getElementById('rcCard'); if (e) e.innerHTML = rcBody(); };
  async function rcLoad() { if (RC.busy) return; RC.busy = true; try { RC.st = await W.rpc('recovery_state', {}); } catch (e) { RC.st = { err: 1 }; } RC.busy = false; rcPaint(); }
  function card() { if (!RC.st) setTimeout(rcLoad, 0); return `<section class="tp-card"><h2>رمز الاستعادة</h2><div id="rcCard">${rcBody()}</div></section>`; }
  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest && ev.target.closest('[data-rc]'); if (!b) return;
    if (b.dataset.rc === 'copy') { try { await navigator.clipboard.writeText(RC.code || ''); toast('نُسخ الرمز. احفظه في مكان خاص بك.'); } catch (e) { toast('انسخ الرمز يدوياً.'); } return; }
    if (b.dataset.rc === 'ok') { RC.code = ''; const m = b.closest('.tp-modal'); if (m) m.remove(); rcLoad(); return; }
    b.disabled = true; let r;
    try { r = await W.rpc('recovery_make', {}); } catch (e) { b.disabled = false; toast((e && e.message) || 'لم يُنشأ الرمز.'); return; }
    RC.code = r.code; const w = document.createElement('div'); w.className = 'tp-modal'; w.dir = 'rtl';
    w.innerHTML = `<div class="tp-card stack"><h2>رمز الاستعادة</h2><p class="sub">يظهر هذه المرة فقط. احفظه في مكان خاص بك، ولا ترسله لأحد: من يملكه يستطيع تغيير كلمة مرورك.</p><div class="pwcode big"><b dir="ltr" id="rcCode">${esc(r.code)}</b></div><div class="row"><button class="btn" type="button" data-rc="copy">نسخ</button><button class="btn p" type="button" data-rc="ok">حفظته، إغلاق</button></div></div>`;
    document.body.appendChild(w);
  });
  window.HAADER_PW = { gate, F, PL, card, tm, ISS };
})();
