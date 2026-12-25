/* ====================================================================
   منصة حاضر على الويب — طبقة الاتصال بالخادم (Supabase)
   تقدّم للمنصة الواجهة نفسها التي تقدّمها بيئة Claude (claude.use)
   فتعمل شيفرة المنصة كما هي، وبياناتها وصلاحياتها على الخادم.

   الدخول: اسم المستخدم (أو الرقم التدريبي) وكلمة المرور، في خطوة واحدة.
   كلمة المرور لا تغادر المتصفح: تُحسب بصمتها PBKDF2 بالملح القادم من الخادم،
   وتُرسل البصمة إلى نظام المصادقة. الدور يأتي من الخادم لا من الواجهة.
   ==================================================================== */
(() => {
  const qs = new URLSearchParams(location.search);
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const CFG = Object.assign({}, window.HAADER_CFG, local && qs.get('sb') ? { url: qs.get('sb'), key: 'local' } : {});
  const REST = CFG.url + '/rest/v1/', AUTH = CFG.url + '/auth/v1/';
  const KEY = 'haader.auth.v2';
  const S = { token: null, refresh: null, exp: 0, uid: null, me: null, ready: null, done: null, refreshing: null, timer: null, phase: 'boot', flash: '' };
  S.ready = new Promise((r) => { S.done = r; });

  /* ---------- التخزين: المتصفح، ثم الذاكرة إن مُنع ---------- */
  const mem = {};
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return mem[k] || null; } },
    set(k, v) { mem[k] = v; try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* الذاكرة تكفي */ } },
  };
  const sstore = {
    get(k) { try { return sessionStorage.getItem(k); } catch (e) { return mem['s.' + k] || null; } },
    set(k, v) { mem['s.' + k] = v; try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { /* */ } },
  };

  /* ---------- رسائل الأخطاء بالعربية ---------- */
  class HErr extends Error { constructor(msg, status, code) { super(msg); this.status = status; this.code = code || ''; } }
  const arabic = (t) => /[؀-ۿ]/.test(t || '');
  function errOf(status, j, t) {
    const m = (j && (j.message || j.msg || j.error_description || j.error)) || t || '';
    if (arabic(m)) return new HErr(m, status, (j && j.code) || '');
    if (status === 401) return new HErr('انتهت الجلسة. سجّل الدخول من جديد.', status, 'unauthenticated');
    if (status === 403 || (j && j.code === '42501')) return new HErr('لا تملك صلاحية هذه العملية.', status, 'permission_denied');
    if (status === 409 || (j && j.code === '23505')) return new HErr('القيمة مستخدمة مسبقاً.', status, 'conflict');
    if (status >= 500) return new HErr('تعذر الحفظ في الخادم. أعد المحاولة بعد قليل.', status, 'unavailable');
    return new HErr('تعذر تنفيذ الطلب (' + status + ').', status, (j && j.code) || '');
  }

  /* ---------- الجلسة ---------- */
  function keep(j) {
    S.token = j.access_token; S.refresh = j.refresh_token; S.exp = Date.now() + (j.expires_in || 3600) * 1000;
    S.uid = (j.user || {}).id || S.uid;
    store.set(KEY, { r: S.refresh, a: S.token, e: S.exp, u: S.uid });
    clearTimeout(S.timer);
    S.timer = setTimeout(() => { refresh(); }, Math.max(30000, S.exp - Date.now() - 120000));
    if (RT) { try { RT.realtime.setAuth(S.token); } catch (e) { /* */ } }
  }
  function clearSession() { clearTimeout(S.timer); S.token = S.refresh = null; S.exp = 0; store.set(KEY, null); }
  async function authCall(path, body, token) {
    let r;
    try { r = await fetch(AUTH + path, { method: 'POST', headers: Object.assign({ apikey: CFG.key, 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}), body: JSON.stringify(body || {}) }); }
    catch (e) { throw new HErr('تعذر الاتصال بالخادم. تحقق من اتصالك بالإنترنت.', 0, 'unavailable'); }
    const t = await r.text(); let j = {}; try { j = t ? JSON.parse(t) : {}; } catch (e) { /* */ }
    if (!r.ok) { const e = new HErr(j.error_description || j.msg || j.message || 'تعذر الدخول', r.status, j.error_code || j.error || ''); throw e; }
    return j;
  }
  /* تجديد واحد في كل مرة مهما تعددت الطلبات، ويُستفاد من تجديد تبويب آخر */
  function refresh() {
    if (S.refreshing) return S.refreshing;
    S.refreshing = (async () => {
      const saved = store.get(KEY);
      if (saved && saved.r && saved.r !== S.refresh && saved.e > Date.now() + 60000) { S.refresh = saved.r; S.token = saved.a; S.exp = saved.e; S.uid = saved.u; return true; }
      if (!S.refresh) return false;
      try { keep(await authCall('token?grant_type=refresh_token', { refresh_token: S.refresh })); return true; }
      catch (e) {
        if (e.status === 0) return false;                 // انقطاع مؤقت: تبقى الجلسة
        const again = store.get(KEY);                      // تبويب آخر جدّد في اللحظة نفسها
        if (again && again.r && again.r !== S.refresh) { S.refresh = again.r; S.token = again.a; S.exp = again.e; return true; }
        clearSession(); expired(); return false;
      } finally { setTimeout(() => { S.refreshing = null; }, 0); }
    })();
    return S.refreshing;
  }
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    const v = store.get(KEY);
    if (v && v.r) { S.refresh = v.r; S.token = v.a; S.exp = v.e; }
    else if (S.token && S.phase !== 'login') { S.token = null; location.reload(); }   // خروج من تبويب آخر
  });
  function expired() {
    if (S.phase === 'login') return;
    sstore.set('haader.flash', 'انتهت جلستك أو أُوقف الحساب. سجّل الدخول من جديد.');
    location.reload();
  }

  /* ---------- استعراض فصل تدريبي سابق للقراءة فقط ----------
     يُختار من صفحة الأعوام والفصول ويبقى في هذا التبويب وحده. تُقرأ بيانات الفصل
     من doc_term، وتبقى البيانات العامة (الحسابات والإعدادات) من doc، وتُمنع أي كتابة
     إلا سجل الدخول، فلا يُعدَّل فصل سابق ولا تختلط بياناته بالفصل الحالي. */
  const TV = (() => { const v = sstore.get('haader.termview'); return v && /^\d{4}-[123]$/.test(v) ? v : null; })();
  const TMETA = new Set(['calendar', 'excuses', 'reinstated', 'lectures', 'timeline', 'audit', 'rayat']);
  const TCOLS = new Set(['sections', 'marks', 'notes', 'qrs', 'gsec', 'gmarks', 'gsnap', 'gops', 'gvis', 'gsrc', 'dlist', 'dreq', 'sreq', 'lead', 'rein', 'rstat', 'exc', 'warnlog', 'glog', 'glogs']);
  const termCol = (col, id) => (col === 'meta' ? TMETA.has(id) : TCOLS.has(col) || /^glogs?\//.test(col));
  const RO_RPC = new Set(['login_salt', 'whoami', 'term_state', 'term_compare', 'term_log_list', 'term_compare2', 'term_dash', 'term_sections', 'term_search', 'term_fix', 'term_section_save', 'term_section_state', 'term_managers', 'grades_imports', 'grade_edit_log', 'rayat_read_get', 'grade_board', 'msync_log', 'msync_run_get', 'att_alerts', 'att_log_list', 'ctl_config', 'email_check', 'advisor_lookup', 'pw_change_log']);
  const roErr = () => new HErr('أنت تستعرض فصلاً تدريبياً سابقاً للقراءة فقط. ارجع إلى الفصل الحالي لأي تعديل.', 403, 'read_only');
  function roBlocked(path, o) {
    if (!TV) return false;
    if (path.startsWith('rpc/')) return !RO_RPC.has(path.slice(4).split('?')[0]);
    if (!/^doc(\?|$)/.test(path) || !o.method || o.method === 'GET') return false;
    try { const b = JSON.parse(o.body || 'null'); const l = Array.isArray(b) ? b : [b]; return !(o.method === 'POST' && l.length && l.every((x) => x && x.col === 'logins')); } catch (e) { return true; }
  }

  /* ---------- طبقة الوصول إلى القاعدة ---------- */
  async function api(path, opts = {}, retried) {
    if (roBlocked(path, opts)) throw roErr();
    if (S.token && S.exp - Date.now() < 60000) await refresh();
    const o = Object.assign({}, opts);
    o.headers = Object.assign({ apikey: CFG.key, 'Content-Type': 'application/json' }, S.token ? { Authorization: 'Bearer ' + S.token } : {}, S.term ? { 'X-Client-Info': 'haader-web; haader-term=' + S.term } : {}, opts.headers || {});
    let r;
    try { r = await fetch(REST + path, o); }
    catch (e) { throw new HErr('تعذر الاتصال بالخادم. تحقق من اتصالك بالإنترنت.', 0, 'unavailable'); }
    if (r.status === 401 && S.refresh && !retried) { if (await refresh()) return api(path, opts, true); }
    const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
    if (!r.ok) {
      const e = errOf(r.status, j, t);
      if (arabic(e.message) && window.toast && e.status !== 0) setTimeout(() => { try { window.toast(e.message); } catch (x) { /* */ } }, 50);
      throw e;
    }
    return j;
  }
  const rpc = (fn, args) => api('rpc/' + fn, { method: 'POST', body: JSON.stringify(args || {}) });
  const esc = (v) => encodeURIComponent(v);

  /* ---------- مجموعات الوثائق: الواجهة نفسها التي تستخدمها المنصة ---------- */
  const snapOf = (rows) => {
    const docs = (rows || []).map((r) => { const d = r.data || {}; return { id: r.id, exists: true, data: () => JSON.parse(JSON.stringify(d)), metadata: { fromCache: false } }; });
    return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false, hasPendingWrites: false }, docChanges: () => [] };
  };
  const SUBS = {};
  let RT = null, poll = null;
  const fetchCol = (col) => {
    if (!TV) return api('doc?col=eq.' + esc(col) + '&select=id,data');
    const past = 'doc_term?term=eq.' + esc(TV) + '&col=eq.' + esc(col) + '&select=id,data';
    if (col === 'meta') return Promise.all([api('doc?col=eq.meta&select=id,data'), api(past)]).then(([a, b]) => a.filter((r) => !TMETA.has(r.id)).concat(b));
    return api(termCol(col) ? past : 'doc?col=eq.' + esc(col) + '&select=id,data');
  };
  const tableOf = (col, id) => (TV && termCol(col, id) ? 'doc_term?term=eq.' + esc(TV) + '&' : 'doc?');
  function bump(col) {
    const L = SUBS[col]; if (!L || !L.length) return;
    clearTimeout(L.t);
    L.t = setTimeout(async () => {
      try { const rows = await fetchCol(col); L.forEach((x) => x.fn(snapOf(rows))); }
      catch (e) { L.forEach((x) => { if (x.err) x.err({ code: e.code || 'unavailable', message: e.message }); }); }
    }, 120);
  }
  /* المراجعة الدورية: يُسأل الخادم عن بصمة المجموعات، فلا يُعاد إلا تنزيل ما تغيّر. وكل عشر دقائق، أو إن تغيّر ما تُبنى عليه
     الصلاحيات (الشعب والحسابات وتوزيع المرشدين)، تُنزَّل كلها. والصفحة المخفية تنتظر حتى تُفتح. */
  const SIG = {}, WIDE = ['sections', 'accounts', 'bosla', 'gsec']; let fullAt = Date.now(), sweeping = false, noState = false, due = false;
  async function sweep() {
    if (document.hidden) { due = true; return; }
    if (sweeping) return;
    const cols = Object.keys(SUBS).filter((c) => SUBS[c].length); due = false;
    if (TV || noState || !cols.length || cols.length > 80) { cols.forEach(bump); return; }
    sweeping = true;
    try {
      const st = await rpc('doc_state', { p_cols: Array.from(new Set(cols.concat(WIDE))) }), full = Date.now() - fullAt > 600000;
      const ch = (c) => SIG[c] !== st[c], all = full || WIDE.some((c) => SIG[c] && ch(c));
      if (all) fullAt = Date.now();
      cols.forEach((c) => { if (all || ch(c)) bump(c); });
      Object.assign(SIG, st);
    } catch (e) { if (e.status === 404) noState = true; cols.forEach(bump); } finally { sweeping = false; }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && due) sweep(); });
  window.addEventListener('online', () => setTimeout(sweep, 1500));   // ما فات أثناء الانقطاع لا يصل من القناة الحية
  async function startRealtime() {
    if (RT || TV || !window.supabase || !S.token) return;
    try {
      RT = window.supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: false, autoRefreshToken: false } });
      RT.realtime.setAuth(S.token);
      RT.channel('doc-all').on('postgres_changes', { event: '*', schema: 'public', table: 'doc' }, (p) => {
        const col = (p.new && p.new.col) || (p.old && p.old.col); if (col) bump(col);
      }).subscribe();
    } catch (e) { RT = null; }
  }
  function docRef(col, id) {
    return {
      id, path: col + '/' + id,
      async get() {
        const rows = await api(tableOf(col, id) + 'col=eq.' + esc(col) + '&id=eq.' + esc(id) + '&select=id,data');
        const r = rows && rows[0];
        return { id, exists: !!r, data: () => (r ? JSON.parse(JSON.stringify(r.data || {})) : undefined), metadata: { fromCache: false } };
      },
      async set(data) {
        await api('doc?on_conflict=col,id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ col, id, data }) });
        bump(col);
      },
      async update(patch) { await rpc('doc_merge', { p_col: col, p_id: id, p_patch: patch, p_crn: null }); bump(col); },
      async delete() {
        const rows = await api('doc?col=eq.' + esc(col) + '&id=eq.' + esc(id), { method: 'DELETE', headers: { Prefer: 'return=representation' } });
        if (!rows || !rows.length) throw new HErr('لا تملك صلاحية الحذف، أو أن هذا السجل لا يُحذف.', 403, 'permission_denied');
        bump(col);
      },
      collection(sub) { return colRef(col + '/' + id + '/' + sub); },
    };
  }
  const newId = () => 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  /* استعلام بسيط بالواجهة نفسها: orderBy و limit و where (==) */
  function query(col, q) {
    const self = {
      orderBy(f, dir) { return query(col, Object.assign({}, q, { order: (q.order || []).concat([`data->>${f}.${dir === 'desc' ? 'desc' : 'asc'}`]) })); },
      limit(n) { return query(col, Object.assign({}, q, { limit: n })); },
      where(f, op, v) { if (op !== '==') throw new HErr('عملية استعلام غير مدعومة', 400); return query(col, Object.assign({}, q, { where: (q.where || []).concat([`data->>${f}=eq.${esc(v)}`]) })); },
      async get() {
        let u = tableOf(col) + 'col=eq.' + esc(col) + '&select=id,data';
        (q.where || []).forEach((w) => { u += '&' + w; });
        if ((q.order || []).length) u += '&order=' + q.order.join(',');
        if (q.limit) u += '&limit=' + q.limit;
        return snapOf(await api(u));
      },
    };
    return self;
  }
  function colRef(col) {
    return {
      path: col,
      orderBy: (f, d) => query(col, {}).orderBy(f, d),
      limit: (n) => query(col, {}).limit(n),
      where: (f, o, v) => query(col, {}).where(f, o, v),
      onSnapshot(fn, err) {
        const x = { fn, err };
        (SUBS[col] = SUBS[col] || []).push(x);
        bump(col);
        if (!poll) poll = setInterval(sweep, 45000);
        startRealtime();
        return () => { SUBS[col] = (SUBS[col] || []).filter((f) => f !== x); };
      },
      async get() { return snapOf(await fetchCol(col)); },
      doc(id) { return docRef(col, id || newId()); },
      async add(d) {
        const id = newId();
        await api('doc', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ col, id, data: d }) });
        bump(col); return docRef(col, id);
      },
    };
  }
  const DB = { collection: colRef, doc: (p) => { const i = p.lastIndexOf('/'); return docRef(p.slice(0, i), p.slice(i + 1)); } };

  /* ---------- التنزيلات: من المتصفح مباشرة ---------- */
  const DL = {
    async save({ filename, data }) {
      const blob = data instanceof Blob ? data : new Blob([data], { type: 'application/octet-stream' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename || 'file';
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    },
  };

  /* ---------- الدخول ---------- */
  async function pbkdf2(pw, saltHex, iter) {
    const salt = Uint8Array.from(saltHex.match(/../g).map((x) => parseInt(x, 16)));
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
    const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, k, 256);
    return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
  }
  async function credentialsFor(user, pw) {
    const s = await rpc('login_salt', { p_user: user });
    return { email: s.email, password: await pbkdf2(pw, s.salt, s.iter) };
  }
  function loginMessage(e) {
    if (e.status === 0) return e.message;
    if (/banned/i.test(e.code + e.message)) return 'هذا الحساب معطّل. راجع مسؤول المنصة أو مدرب المقرر.';
    if (e.status === 429 || /rate|too many/i.test(e.code + e.message)) return 'محاولات كثيرة متتالية. انتظر دقائق ثم أعد المحاولة.';
    if (e.status === 400 || e.status === 401 || /invalid/i.test(e.code + e.message)) return 'اسم المستخدم أو كلمة المرور غير صحيحة.';
    return 'تعذر تسجيل الدخول الآن. أعد المحاولة بعد قليل.';
  }
  async function login(user, pw) {
    user = String(user || '').trim(); pw = String(pw || '');
    if (!user || !pw) throw new HErr('أدخل اسم المستخدم وكلمة المرور.', 400);
    let c;
    try { c = await credentialsFor(user, pw); } catch (e) { throw new HErr(e.status === 0 ? e.message : 'تعذر الاتصال بالخادم. أعد المحاولة.', e.status); }
    try { keep(await authCall('token?grant_type=password', c)); }
    catch (e) {
      let m = loginMessage(e);
      if (/banned/i.test(e.code + e.message)) {   // مغلق بنهاية الفصل: يظهر السبب وموعد العودة بدل «معطّل»
        const c = await rpc('login_closed', { p_user: user }).catch(() => null);
        if (c) m = `أُغلق حسابك بنهاية ${c.term}. بياناتك محفوظة، ويعود الحساب تلقائياً عند تسجيلك في الفصل القادم${c.next ? `، وبدايته ${c.next}` : ''}.`;
      } else if (e.status === 400) rpc('login_fail', { p_user: user }).catch(() => {});
      throw new HErr(m, e.status, e.code);
    }
    await afterAuth(true);
  }
  /* التحقق من كلمة المرور الحالية (لتغييرها) دون المساس بالجلسة */
  async function verifyPassword(user, pw) {
    try { const c = await credentialsFor(user, pw); await authCall('token?grant_type=password', c); return true; } catch (e) { return false; }
  }
  async function afterAuth(fresh) {
    let who;
    try { who = await rpc('whoami', {}); } catch (e) {
      /* انقطاع الشبكة أو تعطل الخادم لا ينهي الجلسة المحفوظة */
      if (!fresh && (!e.status || e.status >= 500)) throw new HErr('لا يوجد اتصال بالخادم. دخولك محفوظ، وتُفتح المنصة عند عودة الاتصال.', e.status || 0, 'offline');
      clearSession(); throw new HErr('تعذر التحقق من الحساب. أعد المحاولة.', e.status);
    }
    if (!who || who.kind === 'none' || (who.kind === 'staff' && !who.active)) {
      await signOut(true);
      throw new HErr('هذا الحساب غير مرتبط بالمنصة أو معطّل. راجع مسؤول المنصة.', 403);
    }
    /* الإدارة المركزية: وضع التشغيل وقناة الإتاحة ورابط الشعبة من تقني (الخادم يفرضها، وهذا لعرض الرسالة) */
    if (window.HAADER_WEB_AUTH_HOOK) {
      try { await window.HAADER_WEB_AUTH_HOOK(who); }
      catch (e) { if (e && e.ctl) { await signOut(true); throw new HErr(e.message, e.status || 403); } }
    }
    S.me = who;
    if (who.kind === 'staff' && who.role === 'guide') {   // مشرف وحدة التوجيه والإرشاد: صفحته وحدها، ولا تُحمَّل بيانات المنصة
      S.phase = 'guide';
      if (window.HAADER_GUIDE) window.HAADER_GUIDE.start(who, fresh);
    } else if (who.kind === 'staff') {
      S.phase = 'staff';
      if (fresh) { try { await api('doc', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ col: 'logins', id: newId(), data: { at: new Date().toISOString(), username: who.username, ok: true, note: 'دخول', ua: (navigator.userAgent.match(/(Edg|Chrome|Firefox|Safari)\/[\d]+/) || ['متصفح'])[0] } }) }); } catch (e) { /* السجل لا يمنع الدخول */ } }
      S.done(true);
    } else {
      S.phase = 'trainee';
      if (window.HAADER_PORTAL) window.HAADER_PORTAL.start(who, fresh);
    }
    if (window.HAADER_WEB_RENDER) window.HAADER_WEB_RENDER();
  }
  async function signOut(silent) {
    try { if (S.token) await authCall('logout?scope=local', {}, S.token); } catch (e) { /* يكفي مسح الجلسة محلياً */ }
    clearSession();
    if (!silent) { try { history.replaceState(null, '', location.pathname); } catch (e) { /* */ } location.reload(); }
  }

  /* ---------- واجهة claude كما تتوقعها المنصة ---------- */
  const CAP = {
    db: DB,
    downloads: DL,
    assets: null,
    user: {
      id: async () => S.uid,
      isOwner: async () => !!(S.me && S.me.role === 'admin'),
      can: async () => !!(S.me && S.me.role !== 'viewer'),
      canEdit: async () => !!(S.me && S.me.role !== 'viewer'),
      me: async () => ({ id: S.uid, name: (S.me && S.me.name) || '' }),
    },
  };
  window.claude = { use: async (n) => { await S.ready; return CAP[n] || null; } };

  /* رمز QR في الرابط: يُحفظ حتى يكتمل الدخول */
  const qrIn = /(?:^#|&)qr=([^&]+)/.exec(location.hash);
  if (qrIn) { sstore.set('haader.qr', decodeURIComponent(qrIn[1])); try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* */ } }

  window.HAADER_WEB = {
    S, CFG, api, rpc, login, termView: TV, setTerm(t) { S.term = t || null; }, setTermView(v) { sstore.set('haader.termview', v && /^\d{4}-[123]$/.test(v) ? v : null); location.reload(); }, sb: { u: CFG.url, k: CFG.key }, signOut, verifyPassword, pbkdf2, bump, store, sstore, HErr,
    get phase() { return S.phase; },
    get me() { return S.me; },
    takeFlash() { const f = sstore.get('haader.flash'); sstore.set('haader.flash', null); return f || ''; },
    takeQr() { const q = sstore.get('haader.qr'); sstore.set('haader.qr', null); return q || ''; },
    peekQr() { return sstore.get('haader.qr') || ''; },
    qrLink(code) { return location.origin + location.pathname + '#qr=' + encodeURIComponent(code); },
  };

  /* ---------- الإقلاع: جلسة محفوظة أو شاشة الدخول ---------- */
  document.addEventListener('DOMContentLoaded', async () => {
    const saved = store.get(KEY);
    if (saved && saved.r) {
      S.refresh = saved.r; S.token = saved.a; S.exp = saved.e || 0; S.uid = saved.u;
      const ok = S.exp - Date.now() > 90000 ? true : await refresh();
      if (ok) { try { await afterAuth(false); return; } catch (e) { S.flash = e.message; } }
      if (store.get(KEY)) {   // الجلسة باقية والخادم لا يجيب: إعادة الفتح عند عودته، ما لم يبدأ المستخدم الكتابة
        if (!S.flash) S.flash = 'لا يوجد اتصال بالخادم. دخولك محفوظ، وتُفتح المنصة عند عودة الاتصال.';
        const again = () => { const u = document.getElementById('liU'); if (S.phase === 'login' && !S.me && store.get(KEY) && !(u && u.value)) location.reload(); };
        window.addEventListener('online', again);
      }
    }
    S.phase = 'login';
    if (window.HAADER_WEB_RENDER) window.HAADER_WEB_RENDER();
  });
})();
