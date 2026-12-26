/* ====================================================================
   منصة مسار على الويب: طبقة الاتصال بالخادم نفسه الذي تعمل عليه حاضر.
   - الجلسة مشتركة مع حاضر (المتصفح نفسه والنطاق نفسه)، فالدخول مرة واحدة.
   - تقدّم لصفحة مسار الواجهة التي كانت تقدمها بيئة Claude (claude.use)، والصلاحيات كلها في الخادم.
   - محتوى الصفحة مشفر، ولا يصل مفتاحه إلا لحساب فعّال مدرج في شعب مسار (masar_boot).
   ==================================================================== */
(() => {
  const qs = new URLSearchParams(location.search), local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const CFG = Object.assign({}, window.MASAR_CFG, local && qs.get('sb') ? { url: qs.get('sb'), key: 'local' } : {});
  const REST = CFG.url + '/rest/v1/', AUTH = CFG.url + '/auth/v1/', KEY = 'haader.auth.v2';
  const S = { a: null, r: null, e: 0, u: null, busy: null, me: null, out: false, off: 0 };
  const lget = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const lset = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* التخزين ممنوع: تبقى الجلسة في الذاكرة */ } };
  const sset = (k, v) => { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { /* */ } };
  class MErr extends Error { constructor(m, status, code) { super(m); this.status = status; this.code = code || ''; } }

  /* ---------- الجلسة ---------- */
  const take = (v) => { if (v && v.r) { S.a = v.a; S.r = v.r; S.e = v.e; S.u = v.u; } };
  const keep = (j) => { S.a = j.access_token; S.r = j.refresh_token; S.e = Date.now() + (j.expires_in || 3600) * 1000; S.u = (j.user || {}).id || S.u; lset(KEY, { r: S.r, a: S.a, e: S.e, u: S.u }); };
  const clear = () => { S.a = S.r = null; S.e = 0; lset(KEY, null); };
  take(lget(KEY));
  async function auth(path, body, token) {
    let r; try { r = await fetch(AUTH + path, { method: 'POST', headers: Object.assign({ apikey: CFG.key, 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}), body: JSON.stringify(body || {}) }); }
    catch (e) { throw new MErr('تعذر الاتصال بالخادم. تحقق من اتصالك بالإنترنت.', 0, 'unavailable'); }
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new MErr(j.error_description || j.msg || j.message || '', r.status, j.error_code || j.error || ''); return j;
  }
  function refresh() {   // تجديد واحد مهما تعددت الطلبات، ويُستفاد من تجديد حاضر في تبويب آخر
    if (!S.busy) S.busy = (async () => {
      const v = lget(KEY); if (v && v.r && v.r !== S.r && v.e > Date.now() + 60000) { take(v); return true; } if (!S.r) return false;
      try { keep(await auth('token?grant_type=refresh_token', { refresh_token: S.r })); return true; } catch (e) {
        if (e.status === 0 || e.status >= 500 || e.status === 429) return false;
        const w = lget(KEY); if (w && w.r && w.r !== S.r) { take(w); return true; } clear(); ended(); return false;
      }
    })().finally(() => { S.busy = null; });
    return S.busy;
  }
  function ended() { if (!S.me || S.out) return; S.out = true; sset('masar.flash', 'انتهت جلستك أو أُوقف الحساب. سجّل الدخول من جديد.'); sset('srwe-s', null); sset('srwe-t', null); location.reload(); }
  window.addEventListener('storage', onStorage);
  function onStorage(e) { if (e.key !== KEY) return; const v = lget(KEY); if (v && v.r) { if (S.me && v.u !== S.u) { S.out = true; location.reload(); return; } take(v); } else if (S.me && !S.out) { S.out = true; sset('srwe-s', null); sset('srwe-t', null); location.reload(); } }

  const CODE = (s, c) => (s === 401 ? 'unauthenticated' : s === 403 || c === '42501' ? 'not_granted' : c === '22023' || s === 400 ? 'invalid_argument' : s === 0 || s >= 500 ? 'unavailable' : c || 'error');
  async function rpc(fn, args, again) {
    if (S.r && S.e - Date.now() < 60000) await refresh();
    let r; try { r = await fetch(REST + 'rpc/' + fn, { method: 'POST', headers: Object.assign({ apikey: CFG.key, 'Content-Type': 'application/json' }, S.a ? { Authorization: 'Bearer ' + S.a } : {}), body: JSON.stringify(args || {}) }); }
    catch (e) { throw new MErr('تعذر الاتصال بالخادم. تحقق من اتصالك بالإنترنت.', 0, 'unavailable'); }
    if (r.status === 401 && S.r && !again && await refresh()) return rpc(fn, args, true);
    const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { /* */ }
    if (!r.ok) throw new MErr((j && j.message) || 'تعذر تنفيذ الطلب.', r.status, CODE(r.status, j && j.code)); return j;
  }

  /* ---------- الدخول ---------- */
  async function pbkdf2(pw, hex, iter) {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
    const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: Uint8Array.from(hex.match(/../g), (x) => parseInt(x, 16)), iterations: iter }, k, 256);
    return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
  }
  async function login(user, pw) {
    const s = await rpc('login_salt', { p_user: user }), h = await pbkdf2(pw, s.salt, s.iter);
    try { keep(await auth('token?grant_type=password', { email: s.email, password: h })); } catch (e) {
      const x = e.code + e.message; if (e.status === 0) throw e;
      if (/banned/i.test(x)) { const c = await rpc('login_closed', { p_user: user }).catch(() => null);
        throw new MErr(c ? `أُغلق حسابك بنهاية ${c.term}. بياناتك محفوظة، ويعود الحساب تلقائياً عند تسجيلك في الفصل القادم${c.next ? `، وبدايته ${c.next}` : ''}.` : 'هذا الحساب معطّل. راجع مسؤول المنصة أو مدرب المقرر.', e.status, 'closed'); }
      if (e.status === 429 || /rate|too many/i.test(x)) throw new MErr('محاولات كثيرة متتالية. انتظر دقائق ثم أعد المحاولة.', e.status, 'rate');
      if (e.status === 400 || e.status === 401) { rpc('login_fail', { p_user: user }).catch(() => {}); throw new MErr('اسم المستخدم أو كلمة المرور غير صحيحة.', e.status, 'bad'); }
      throw new MErr('تعذر تسجيل الدخول الآن. أعد المحاولة بعد قليل.', e.status, 'unavailable');
    }
  }
  async function signOut() { S.out = true; try { await Promise.race([push(true), new Promise((r) => setTimeout(r, 4000))]); } catch (e) { /* */ } try { if (S.a) await auth('logout?scope=local', {}, S.a); } catch (e) { /* يكفي مسحها محلياً */ } clear(); sset('srwe-s', null); sset('srwe-t', null); }

  /* ---------- المحتوى المشفر ---------- */
  let CK = null; const FILES = new Map();
  const open_ = async (buf) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(buf, 0, 12) }, CK, new Uint8Array(buf, 12));
  async function blobOf(name) {
    const r = await fetch(new URL('c/' + name, W.base), { cache: 'force-cache' }); if (!r.ok) throw new MErr('تعذر تحميل محتوى المنصة. أعد المحاولة.', r.status, 'unavailable'); return open_(await r.arrayBuffer());
  }
  async function content() {
    const gz = await blobOf('app-' + window.MASAR_BUILD + '.bin');
    return new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  }
  const FT = { pdf: 'application/pdf', jpg: 'image/jpeg', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
  function file(id) { if (!FILES.has(id)) { const p = blobOf('f-' + id + '-' + window.MASAR_BUILD + '.bin').then((b) => new Blob([b], { type: FT[id.split('.').pop()] || 'application/octet-stream' })); p.catch(() => FILES.delete(id)); FILES.set(id, p); } return FILES.get(id); }
  const fillImgs = (root) => root.querySelectorAll('img[data-mf]').forEach((i) => file(i.dataset.mf).then((b) => { i.src = URL.createObjectURL(b); }).catch(() => { i.alt = 'تعذر تحميل الصفحة'; }));

  /* ---------- تقدم المستخدم: نسخة في المتصفح ونسخة في الخادم ---------- */
  const PG = { term: '', v: null, get: null, on: null, t: null, last: '', key: () => 'masar-sync:' + S.u + ':' + PG.term };
  const score = (l) => (l ? Object.values(l.t || {}).filter(Boolean).length * 10 + Object.keys(l.q || {}).length * 5 + (l.doneAt ? 1000 : 0) + (l.sub ? 5000 : 0) + (l.log || []).length / 1000 : -1);
  function mergeSt(a, b) {   // «اختبر نفسك»: لكل سؤال أكثر الجهازين محاولات، وما صح أو قُرئ شرحه يبقى
    const o = {}; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const x = a[k] || {}, y = b[k] || {}, q = {}; for (const i of new Set([...Object.keys(x.q || {}), ...Object.keys(y.q || {})])) { const u = (x.q || {})[i] || {}, v = (y.q || {})[i] || {}; q[i] = Object.assign({ n: Math.max(u.n || 0, v.n || 0) }, u.h || v.h ? { h: Math.max(u.h || 0, v.h || 0) } : {}, u.ok || v.ok ? { ok: 1 } : {}, u.x || v.x ? { x: 1 } : {}); }
      o[k] = Object.assign({}, y, x, { q }); if (x.runs || y.runs) o[k].runs = Math.max(x.runs || 0, y.runs || 0); if (x.at || y.at) o[k].at = String(x.at || '') > String(y.at || '') ? x.at : y.at;
    } return o;
  }
  function merge(a, b) {   // لا يضيع إنجاز أي من الجهازين: لكل تجربة أكثرهما تقدماً، ومن غيرها أحدثهما
    if (!a) return b; if (!b) return a; const o = Object.assign({}, b, a); o.labs = Object.assign({}, b.labs);
    for (const [k, l] of Object.entries(a.labs || {})) if (score(l) >= score(o.labs[k])) o.labs[k] = l;
    o.badges = Array.from(new Set([].concat(a.badges || [], b.badges || []))); o.logins = Math.max(a.logins || 0, b.logins || 0); if (a.st || b.st) o.st = mergeSt(a.st || {}, b.st || {}); return o;
  }
  async function pull(lsKey, term) {
    PG.term = term || '';
    const m = lget(PG.key()) || {}, mine = lget(lsKey), srv = await rpc('masar_state_get', { p_term: PG.term }); if (!srv) { PG.v = null; return; }
    PG.v = srv.v; const same = m.v === srv.v; if (same && mine) return;                        // الخادم لم يتغير: ما في المتصفح هو الأحدث
    const out = mine && m.v && m.dirty ? merge(mine, srv.s) : mine && !m.v ? merge(srv.s, mine) : srv.s;
    lset(lsKey, out); lset(PG.key(), { v: srv.v, dirty: out !== srv.s });
  }
  function dirty(get, on) { PG.get = get; PG.on = on; const s = JSON.stringify(get()); if (s === PG.last) return; lset(PG.key(), { v: PG.v, dirty: true }); if (!PG.t) PG.t = setTimeout(() => { PG.t = null; push().catch(() => {}); }, 8000); }
  let pushing = null;
  function push(final) {
    if (!PG.get || (S.out && !final)) return Promise.resolve(); if (pushing) return final ? pushing.then(() => push(true)) : pushing;
    pushing = (async () => {
      const o = PG.get(), s = JSON.stringify(o); if (s === PG.last) return;
      let r = await rpc('masar_state_put', { p_data: o, p_base: PG.v, p_term: PG.term });
      if (r.conflict) { const m = merge(o, r.s); PG.v = r.v; if (PG.on && !final) PG.on(m); r = await rpc('masar_state_put', { p_data: m, p_base: r.v, p_term: PG.term }); }
      if (r.v) { PG.v = r.v; PG.last = s; lset(PG.key(), { v: r.v, dirty: false }); }
    })().finally(() => { pushing = null; });
    return pushing;
  }

  /* ---------- قاعدة البيانات بالواجهة التي تتوقعها الصفحة ---------- */
  const cp = (d) => JSON.parse(JSON.stringify(d)), dsnap = (id, d) => ({ id, exists: d != null, data: () => (d == null ? undefined : cp(d)), metadata: { fromCache: false } });
  const lsnap = (rows) => { const docs = (rows || []).map((r) => dsnap(r[0], r[1])); return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false } }; };
  const SUB = new Map(); let sigT = null, sigBusy = false;
  const load = (k) => (k.indexOf('/') > 0 && !/\/p$/.test(k) ? rpc('masar_get', { p_path: k }).then((d) => dsnap(k.split('/').pop(), d)) : rpc('masar_list', { p_col: k }).then(lsnap));
  async function fire(k) { const L = SUB.get(k); if (!L) return; let s; try { s = await load(k); } catch (e) { L.sig = undefined; L.fns.forEach((x) => { try { if (x.err) x.err(e); } catch (er) { console.error(er); } }); return; } L.fns.forEach((x) => { try { x.fn(s); } catch (er) { console.error(er); } }); }
  // الاختبارات والمراقبة كل 5 ثوانٍ، وبقية الصفحات أبطأ، والنافذة المخفية أبطأ منها. ويُسأل فوراً عند العودة إليها
  const live = () => document.body.classList.contains('xm-on') || /^#?exams/.test(location.hash), pace = () => (live() ? 4700 : document.hidden ? 60000 : 15000);
  async function poll() {   // يُسأل عن بصمة التغير فقط، ثم يُنزَّل ما تغير
    clearTimeout(sigT); sigT = null; if (!SUB.size || S.out) return;
    if (!sigBusy) { sigBusy = true;
      try { const keys = Array.from(SUB.keys()).slice(0, 30), g = await rpc('masar_sig', { p_keys: keys }); for (const k of keys) { const L = SUB.get(k); if (!L) continue; const v = String(g[k]); if (L.sig === undefined || L.sig !== v) { L.sig = v; await fire(k); } } } catch (e) { /* انقطاع مؤقت */ } sigBusy = false; }
    if (!sigT && SUB.size) sigT = setTimeout(poll, pace() * (.85 + Math.random() * .3));
  }
  function watch(k, fn, err) { let L = SUB.get(k); if (!L) SUB.set(k, L = { fns: new Set(), sig: undefined }); const x = { fn, err }; L.fns.add(x); L.sig = undefined; clearTimeout(sigT); sigT = setTimeout(poll, 30); return () => { L.fns.delete(x); if (!L.fns.size) SUB.delete(k); }; }
  const touched = (p) => { for (const k of SUB.keys()) if (k === p || k === p.replace(/\/[^/]+$/, '')) { SUB.get(k).sig = undefined; clearTimeout(sigT); sigT = setTimeout(poll, 30); } };
  const doc = (p) => ({ id: p.split('/').pop(), path: p, get: () => load(p), set: async (d) => { await rpc('masar_set', { p_path: p, p_data: cp(d) }); touched(p); },
    update: async (d) => { const o = await rpc('masar_get', { p_path: p }); await rpc('masar_set', { p_path: p, p_data: Object.assign({}, o, cp(d)) }); touched(p); }, delete: async () => { await rpc('masar_del', { p_path: p }); touched(p); },
    onSnapshot: (f, e) => watch(p, f, e), acquire: (o) => rpc('masar_acquire', { p_path: p, p_holder: String((o || {}).holder || ''), p_ttl: (o || {}).ttlMs || 1000 }) });
  const query = (c, o) => ({ get: () => rpc('masar_list', { p_col: c, p_desc: o.desc || null, p_limit: o.n || null }).then(lsnap), orderBy: (f, d) => query(c, Object.assign({}, o, d === 'desc' ? { desc: f } : {})), limit: (n) => query(c, Object.assign({}, o, { n })), onSnapshot: (f, e) => watch(c, f, e), doc: (i) => doc(c + '/' + i) });
  const DB = { doc, collection: (c) => query(c, {}) };

  /* ---------- الغرف: العمل الجماعي والفريق ---------- */
  function room(name, every) {
    const R = { cbs: {}, pcb: new Set(), peers: [], raw: '', at: {}, pres: null, dirty: false, q: [], since: null, t: null, busy: false, dead: false, fails: 0 };
    const mk = (L) => (L || []).map(([u, b]) => { const k = JSON.stringify(b); if (!R.at[u] || R.at[u][0] !== k) R.at[u] = [k, Date.now()]; return { peer: u, isMe: u === S.u, sameTab: u === S.u, presence: b || {}, updatedAt: R.at[u][1] }; });
    async function tick() {
      clearTimeout(R.t); if (R.dead || S.out) return; if (R.busy) { R.t = setTimeout(tick, 200); return; } R.busy = true; const q = R.q.splice(0, 50), sent = R.pres;
      try {
        const j = await rpc('masar_room', { p_room: name, p_since: R.since, p_presence: sent, p_msgs: q }); R.fails = 0;
        const first = R.since == null; R.since = first ? j.last : Math.max(R.since, j.last || 0); const raw = JSON.stringify(j.peers); R.peers = mk(j.peers); if (raw !== R.raw) { R.raw = raw; R.pcb.forEach((f) => { try { f({ peers: R.peers }); } catch (e) { console.error(e); } }); }
        (j.msgs || []).forEach(([u, t, b]) => (R.cbs[t] || []).forEach((f) => { try { f({ peer: u, data: b, topic: t, sameTab: false }); } catch (e) { console.error(e); } }));
      } catch (e) { if (e.status === 0 || e.status >= 500) R.q = q.concat(R.q); R.fails++; }
      R.busy = false; if (!R.dead) R.t = setTimeout(tick, R.q.length ? 150 : Math.min(30000, every * (1 + R.fails)));
    }
    const soon = () => { clearTimeout(R.t); R.t = setTimeout(tick, 60); };
    return { tick, on: (t, f) => { (R.cbs[t] = R.cbs[t] || []).push(f); return () => { R.cbs[t] = R.cbs[t].filter((x) => x !== f); }; }, onPeers: (f) => { R.pcb.add(f); return () => R.pcb.delete(f); }, peers: () => R.peers,
      presence: async (o) => { R.pres = cp(o); soon(); }, emit: async (t, d) => { R.q.push([t, cp(d)]); soon(); }, leave: async () => { R.dead = true; clearTimeout(R.t); await rpc('masar_room', { p_room: name, p_leave: true }).catch(() => {}); } };
  }
  let lobby = null;
  async function rooms() { if (!lobby) { lobby = room('lobby', 20000); lobby.join = async (n) => { const r = room(String(n).toLowerCase(), 1500); await r.tick(); return r; }; await lobby.tick(); } return lobby; }

  const DL = { save: async ({ filename, data }) => { const a = document.createElement('a'); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])); a.download = filename || 'file'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return true; } };
  const USER = { id: async () => S.u, isOwner: async () => false, canEdit: async () => false, can: async () => !!S.me && S.me.k !== 'viewer' };
  const W = window.MASAR_WEB = { S, CFG, rpc, login, signOut, refresh, pull, dirty, push, file, fillImgs, content, merge, MErr, base: new URL('.', location.href).href, haader: new URL('..', location.href).pathname + (local && qs.get('sb') ? '?sb=' + encodeURIComponent(qs.get('sb')) : ''),
    get me() { return S.me; },
    async boot() { const m = await rpc('masar_boot', { p_build: window.MASAR_BUILD }); S.u = m.uid; if (m.key && !m.temp) { const raw = Uint8Array.from(atob(m.key), (c) => c.charCodeAt(0)); CK = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']); } delete m.key; return m; },
    start(m) { S.me = m; } };
  // كتابة الصفحة فوق صفحة الدخول تزيل المستمعات، فتعاد من داخل الصفحة نفسها
  W.wake = () => { window.addEventListener('storage', onStorage); document.addEventListener('visibilitychange', () => { if (document.hidden) push().catch(() => {}); else if (SUB.size) { clearTimeout(sigT); sigT = setTimeout(poll, 50); } }); window.addEventListener('online', () => push().catch(() => {}));
    window.addEventListener('hashchange', () => { if (live() && sigT) { clearTimeout(sigT); sigT = setTimeout(poll, 50); } }); if (window.HM_PLUS) window.HM_PLUS.start(true); };
  window.claude = { use: async (n) => (n === 'db' ? DB : n === 'user' ? USER : n === 'downloads' ? DL : n === 'room' ? rooms() : null) };
})();
