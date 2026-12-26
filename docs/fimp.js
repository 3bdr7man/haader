/* ====================================================================
   استيراد الملفات: التقويم التدريبي، ومرشدو الفصل النشط، ومتدربو الشعبة. شاشة واحدة لمنصتي حاضر ومسار
   (قاعدة البيانات والشعب والمتدربون واحدة في المنصتين)، ولكل منصة مداخلها وصلاحياتها.
   - الملف يُقرأ في المتصفح وحده: Excel وWord (docx) وPDF، والصور والممسوح ضوئياً بمحرك تعرّف محلي.
   - اختيار الملف لا يستورد شيئاً: قراءة، ثم معاينة يحسبها الخادم دون حفظ، ثم اعتماد (supabase/45_import.sql).
   - ما لا يُقرأ محتواه (doc القديم، أو ملف بلا جدول مفهوم) يُحفظ مرفقاً مرجعياً إن أراد صاحبه.
   - لا بيانات متدربين في رسائل الأخطاء ولا في سجل المتصفح.
   الفتح: FIMP.open({ kind: 'calendar' | 'mentors' | 'roster', crn, platform, rpc, onDone })
   ==================================================================== */
window.FIMP = (() => {
  const BASE = new URL('./', (document.currentScript || {}).src || location.href).href, V = (f) => BASE + 'vendor/' + f;
  const MAX = 6 * 1048576, MAXROWS = 3000, SHOW = 300;
  const TYPES = { pdf: 'PDF', doc: 'Word (doc)', docx: 'Word', xls: 'Excel (xls)', xlsx: 'Excel', jpg: 'صورة JPG', jpeg: 'صورة JPG', png: 'صورة PNG' };
  const MIME = { pdf: /pdf/, doc: /msword/, docx: /wordprocessingml/, xls: /ms-excel/, xlsx: /spreadsheetml/, jpg: /jpe?g/, jpeg: /jpe?g/, png: /png/ };
  const KINDS = {
    calendar: { t: 'استيراد التقويم التدريبي', what: 'تُضاف مناسبات الملف إلى أيام التقويم المحفوظ، ولا يُحذف منه شيء.', cols: 'التاريخ (هجري أو ميلادي، أو من وإلى)، والمناسبة، و«يوم تدريبي» اختياري', head: ['التاريخ', 'إلى', 'المناسبة', 'يوم تدريبي'], f: ['d', 'd2', 'e', 't'], n: 'يوم' },
    mentors: { t: 'استيراد مرشدي الفصل', what: 'يُضاف المتدرب الجديد ويُحدَّث المرشد إن تغيّر. من لا يرد في الملف يبقى كما هو.', cols: 'الرقم التدريبي، واسم المتدرب، ورقم المرشد، واسم المرشد. ويُقبل تقرير «المرشد الطلابي» من رايات', head: ['الرقم التدريبي', 'اسم المتدرب', 'رقم المرشد', 'اسم المرشد'], f: ['id', 'name', 'adv', 'advName'], n: 'متدرب' },
    roster: { t: 'استيراد متدربي الشعبة', what: 'يُضاف المتدرب الجديد إلى الشعبة. لا يُحذف أحد ولا يتغير اسم محفوظ.', cols: 'الرقم التدريبي، واسم المتدرب. و«رقم الشعبة» والبريد والجوال اختيارية', head: ['الرقم التدريبي', 'اسم المتدرب', 'رقم الشعبة', 'البريد', 'الجوال'], f: ['id', 'name', 'crn', 'email', 'mobile'], n: 'متدرب' }
  };
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const digits = (v) => String(v == null ? '' : v).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
  const clean = (v) => digits(v).normalize('NFKC').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\u0640]/g, '').replace(/\s+/g, ' ').trim();
  const norm = (v) => clean(v).replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/^(م|أ|د)\s*\.\s*/, '').replace(/\s+/g, '');
  const say = (e, d) => (e && e.message && /[\u0600-\u06FF]/.test(e.message) ? e.message : d);
  const kb = (n) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} ك.ب` : `${(n / 1048576).toFixed(1)} م.ب`);
  const when = (iso) => { try { return new Date(iso).toLocaleString('ar-SA-u-nu-latn-ca-gregory', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh' }); } catch (e) { return ''; } };
  const waits = {};
  const load = (f, test) => (test() ? Promise.resolve() : waits[f] || (waits[f] = new Promise((res, rej) => { const s = document.createElement('script'); s.src = V(f); s.onload = () => (test() ? res() : rej(new Error('تعذر تحميل قارئ الملفات.'))); s.onerror = () => { delete waits[f]; rej(new Error('تعذر تحميل قارئ الملفات. تحقق من الاتصال وأعد المحاولة.')); }; document.head.appendChild(s); })));

  /* ---------- قراءة PDF والصور ---------- */
  const PDFR = (() => {
  const u16 = (b, o) => (b[o] << 8) | b[o + 1];
  const u32 = (b, o) => ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];
  const latin1 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return s; };
  const AR = (c) => (c >= 0x600 && c <= 0x6ff) || (c >= 0xfb50 && c <= 0xfdff) || (c >= 0xfe70 && c <= 0xfeff);
  /* جدول cmap (الصيغة 4) ← خريطة رقم الحرف إلى النص */
  function glyphMap(b) {
    const n = u16(b, 4); let cm = -1;
    for (let i = 0; i < n; i++) { const o = 12 + i * 16; if (String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]) === 'cmap') cm = u32(b, o + 8); }
    if (cm < 0) return null;
    const nt = u16(b, cm + 2); let sub = -1;
    for (let i = 0; i < nt; i++) { const o = cm + 4 + i * 8, p = u16(b, o), e = u16(b, o + 2), off = u32(b, o + 4); if (p === 3 && (e === 1 || e === 0) && u16(b, cm + off) === 4) { sub = cm + off; break; } }
    if (sub < 0) return null;
    const sc = u16(b, sub + 6) / 2, ends = sub + 14, starts = ends + sc * 2 + 2, deltas = starts + sc * 2, ros = deltas + sc * 2, map = {};
    for (let s = 0; s < sc; s++) {
      const en = u16(b, ends + s * 2), st = u16(b, starts + s * 2), dl = u16(b, deltas + s * 2), ro = u16(b, ros + s * 2);
      for (let c = st; c <= en && c !== 0xffff; c++) {
        if (!(AR(c) || (c >= 0x20 && c <= 0x7e) || c === 0xa0)) continue;
        let g; if (!ro) g = (c + dl) & 0xffff; else { g = u16(b, ros + s * 2 + ro + 2 * (c - st)); if (g) g = (g + dl) & 0xffff; }
        if (!g) continue;
        const t = String.fromCharCode(c).normalize('NFKC');
        if (!(g in map) || (c >= 0x600 && c <= 0x6ff)) map[g] = c === 0xa0 ? ' ' : t;
      }
    }
    return map;
  }
  /* الكائنات */
  function objects(S) {
    const pos = {}, re = /(?:^|[\r\n])(\d+)\s+(\d+)\s+obj\b/g; let m;
    while ((m = re.exec(S))) if (!(m[1] in pos)) pos[m[1]] = m.index + m[0].length;
    const body = (n) => { const p = pos[n]; if (p == null) return ''; const e1 = S.indexOf('endobj', p), e2 = S.indexOf('stream', p); return S.slice(p, e2 >= 0 && e2 < e1 ? e2 : e1); };
    const ref = (t, key) => { const m2 = new RegExp('/' + key + '\\s*(\\d+)\\s+\\d+\\s+R').exec(t); return m2 ? m2[1] : null; };
    const num = (t, key) => { const r = ref(t, key); if (r) return parseFloat(body(r)); const m2 = new RegExp('/' + key + '\\s+(\\d+)').exec(t); return m2 ? +m2[1] : null; };
    const raw = (n) => { const p = pos[n], d = body(n), sp = S.indexOf('stream', p); let st = sp + 6; if (S[st] === '\r') st++; if (S[st] === '\n') st++; const len = num(d, 'Length'); return { dict: d, start: st, len: len != null ? len : S.indexOf('endstream', st) - st }; };
    return { pos, body, ref, raw };
  }
  async function parse(bytes, inflate) {
    const S = latin1(bytes), O = objects(S), fontCache = {};
    const data = async (n) => { const r = O.raw(n), b = bytes.subarray(r.start, r.start + r.len); return /FlateDecode/.test(r.dict) ? inflate(b) : b; };
    const dictOf = (t, key) => { const r = O.ref(t, key); if (r) return O.body(r); const i = t.indexOf('/' + key); if (i < 0) return ''; let j = t.indexOf('<<', i), d = 0, k = j; for (; k < t.length; k++) { if (t.startsWith('<<', k)) { d++; k++; } else if (t.startsWith('>>', k)) { d--; k++; if (!d) break; } } return t.slice(j, k + 1); };
    async function font(n) {
      if (fontCache[n]) return fontCache[n];
      const t = O.body(n), f = { cid: /\/Subtype\s*\/Type0/.test(t), map: null };
      if (f.cid) { try { const dm = /\/DescendantFonts\s*\[?\s*(\d+)\s+\d+\s+R/.exec(t); const d = dm ? O.body(dm[1]) : ''; const fd = O.ref(d, 'FontDescriptor'), ff = fd && O.ref(O.body(fd), 'FontFile2'); if (ff) f.map = glyphMap(await data(ff)); } catch (e) { f.map = null; } }
      return (fontCache[n] = f);
    }
    const root = Object.keys(O.pos).find((n) => /\/Type\s*\/Pages\b/.test(O.body(n)) && !/\/Parent/.test(O.body(n)));
    const kids = (n) => { const t = O.body(n), m = /\/Kids\s*\[([^\]]*)\]/.exec(t); if (!m) return [n]; return [].concat(...(m[1].match(/\d+\s+\d+\s+R/g) || []).map((r) => (/\/Type\s*\/Pages\b/.test(O.body(r.split(/\s+/)[0])) ? kids(r.split(/\s+/)[0]) : [r.split(/\s+/)[0]]))); };
    const pages = [];
    for (const pn of root ? kids(root) : []) {
      const pt = O.body(pn), res = dictOf(pt, 'Resources'), fd = dictOf(res, 'Font'), fonts = {};
      for (const m of fd.matchAll(/\/([^\s/<>\[\]]+)\s+(\d+)\s+\d+\s+R/g)) fonts[m[1]] = await font(m[2]);
      const cm = /\/Contents\s*(\[[^\]]*\]|\d+\s+\d+\s+R)/.exec(pt), cs = cm ? (cm[1].match(/(\d+)\s+\d+\s+R/g) || []).map((r) => r.split(/\s+/)[0]) : [];
      let txt = ''; for (const c of cs) txt += latin1(await data(c)) + '\n';
      pages.push(runs(txt, fonts));
    }
    return pages;
  }
  /* تفكيك محتوى الصفحة إلى مقاطع نصية بمواقعها */
  function runs(T, fonts) {
    const out = [], st = []; let i = 0, f = null, x = 0, y = 0, lx = 0, ly = 0, size = 10;
    const decode = (v) => {
      if (v.hex != null && f && f.cid) {
        const g = []; for (let k = 0; k + 4 <= v.hex.length; k += 4) { const id = parseInt(v.hex.slice(k, k + 4), 16); g.push(f.map && f.map[id] != null ? f.map[id] : id === 3 ? ' ' : ''); }
        return g.some((s) => s && AR(s.charCodeAt(0))) ? g.reverse().join('') : g.join('');
      }
      return v.hex != null ? v.hex.replace(/(..)/g, (h) => String.fromCharCode(parseInt(h, 16))) : v.s;
    };
    const emit = (t) => { t = t.replace(/\s+/g, ' ').replace(/ی/g, 'ي').replace(/ھ|ہ/g, 'ه').replace(/ک/g, 'ك'); if (t.trim()) out.push({ x, y, t: t.trim(), size }); };
    while (i < T.length) {
      const c = T[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === '%') { while (i < T.length && T[i] !== '\n') i++; continue; }
      if (c === '(') { let d = 1, s = ''; i++; while (i < T.length && d) { const ch = T[i]; if (ch === '\\') { const n = T[i + 1]; if (/[0-7]/.test(n)) { const o = /^[0-7]{1,3}/.exec(T.slice(i + 1))[0]; s += String.fromCharCode(parseInt(o, 8)); i += 1 + o.length; continue; } s += { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }[n] || n; i += 2; continue; } if (ch === '(') d++; else if (ch === ')') { d--; if (!d) { i++; break; } } s += ch; i++; } st.push({ s }); continue; }
      if (c === '<' && T[i + 1] !== '<') { const e = T.indexOf('>', i); st.push({ hex: T.slice(i + 1, e).replace(/\s/g, '') }); i = e + 1; continue; }
      if (c === '<' || c === '>') { i += 2; continue; }
      if (c === '[') { st.push({ arr: true }); i++; continue; }
      if (c === ']') { const a = []; while (st.length && !st[st.length - 1].arr) a.unshift(st.pop()); st.pop(); st.push({ list: a }); i++; continue; }
      if (c === '/') { const m = /^\/[^\s/<>\[\]()]+/.exec(T.slice(i, i + 64)); st.push({ n: m[0].slice(1) }); i += m[0].length; continue; }
      const m = /^[^\s/<>\[\]()%]+/.exec(T.slice(i, i + 64)); i += m[0].length; const w = m[0];
      if (/^[-+]?(\d+\.?\d*|\.\d+)$/.test(w)) { st.push({ v: +w }); continue; }
      const A = st.splice(0);
      if (w === 'BT') { x = y = lx = ly = 0; }
      else if (w === 'Tf') { f = fonts[(A[0] || {}).n] || null; size = (A[1] || {}).v || size; }
      else if (w === 'Td' || w === 'TD') { lx += A[0].v; ly += A[1].v; x = lx; y = ly; }
      else if (w === 'Tm') { lx = x = A[4].v; ly = y = A[5].v; }
      else if (w === 'Tj' || w === "'" || w === '"') emit(decode(A[A.length - 1]));
      else if (w === 'TJ') emit((A[0].list || []).map((v) => (v.v != null ? (v.v < -250 ? ' ' : '') : decode(v))).join(''));
      else if (w === 'BI') { const e = T.indexOf('EI', i); i = e < 0 ? T.length : e + 2; }
    }
    return out;
  }
  /* تجميع المقاطع في أسطر حسب الارتفاع، مرتبة من اليمين لليسار */
  function lines(rs, tol = 2.5) {
    const L = [];
    rs.slice().sort((a, b) => b.y - a.y).forEach((r) => { const l = L.find((q) => Math.abs(q.y - r.y) <= tol); if (l) l.r.push(r); else L.push({ y: r.y, r: [r] }); });
    L.forEach((l) => l.r.sort((a, b) => b.x - a.x));
    return L;
  }
  /* تقرير «المرشد الطلابي» SM0101: لكل صفحة رأس المرشد ثم صفوف المتدربين */
  function advisorReport(pages) {
    const AR = /[\u0600-\u06ff]/, tr = {}, adv = {}, dup = [], warn = [];
    let meta = { date: '', sem: '' };
    pages.forEach((pg, pi) => {
      const L = lines(pg); let a = null, dp = '', sp = '', cols = null;
      L.forEach((l) => {
        const t = l.r.map((r) => r.t), has = (re) => t.some((x) => re.test(x));
        if (has(/^التاريخ$/) && !meta.date) { const d = l.r.find((r) => /^\d{4}\/\d{2}\/\d{2}$/.test(r.t)); if (d) meta.date = d.t; }
        if (has(/^الفصل التدريبي/) && !meta.sem) meta.sem = t.filter((x) => x !== ':').join(' ');
        if (has(/^رقم المرشد$/)) {
          const k = (l.r.find((r) => /^\d{4,10}$/.test(r.t)) || {}).t, li = l.r.findIndex((r) => /^اسم المرشد$/.test(r.t)), rest = l.r.slice(li + 1).filter((r) => r.t !== ':' && AR.test(r.t));
          if (k) { a = k.padStart(7, '0'); adv[a] = adv[a] || { n: rest[0] ? rest[0].t : '', t: rest[1] ? rest[1].t : '', sp: '', dp: '', srcN: '', pages: 0 }; adv[a].pages++; }
        } else if (a && has(/^القسم$/) && has(/^التخصص$/)) {
          const qi = l.r.findIndex((r) => r.t === 'القسم'), si = l.r.findIndex((r) => r.t === 'التخصص');
          dp = (l.r.slice(qi + 1, si).find((r) => AR.test(r.t)) || {}).t || ''; sp = (l.r.slice(si + 1).find((r) => AR.test(r.t)) || {}).t || '';
          if (!adv[a].dp) adv[a].dp = dp; if (sp && !adv[a].sp.split(' • ').includes(sp)) adv[a].sp = adv[a].sp ? adv[a].sp + ' • ' + sp : sp;
        } else if (has(/^الرقم التدريبي$/) && has(/^اسم المتدرب$/)) {
          cols = {}; l.r.forEach((r) => { cols[r.t] = r.x; });
        } else if (a && has(/^عدد الطلاب$/)) {
          const n = l.r.find((r) => /^\d+$/.test(r.t)); if (n) adv[a].srcN = n.t;
        } else {
          const idr = l.r.find((r) => /^\d{8,10}$/.test(r.t)); if (!idr || !a) return;
          const ar = l.r.filter((r) => AR.test(r.t) && r.x < idr.x), spX = cols && cols['تخصص المتدرب'] != null ? cols['تخصص المتدرب'] : 300, ttX = cols && cols['نوع التدريب'] != null ? cols['نوع التدريب'] : 230;
          const name = ar.filter((r) => r.x > spX + 30).map((r) => r.t).join(' '), spec = ar.filter((r) => r.x <= spX + 30 && r.x > ttX + 25).map((r) => r.t).join(' '), tt = ar.filter((r) => r.x <= ttX + 25).map((r) => r.t).join(' ');
          const sem = (l.r.find((r) => /^\d{6}$/.test(r.t)) || {}).t || '', ad = (l.r.find((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.t)) || {}).t || '';
          if (!name) warn.push(`صفحة ${pi + 1}: الرقم ${idr.t} دون اسم`);
          if (tr[idr.t] && tr[idr.t].adv !== a) dup.push([idr.t, tr[idr.t].adv, a]);
          tr[idr.t] = { n: name, sp: spec, tt, adv: a, sem, ad };
        }
      });
    });
    return { tr, adv, meta, dup, warn };
  }
  return { parse, lines, glyphMap, advisorReport };
})();
  const fixLig = (t) => t.replace(/ا([أإآ])ل/g, 'ال$1');
  async function ocr(prog) {
    await load('tess/tesseract.min.js', () => !!window.Tesseract);
    const base = V('tess/'), W = {}, opt = { workerPath: base + 'worker.min.js', corePath: base, langPath: base, gzip: true, workerBlobURL: false }; let label = '';
    const main = async () => { if (!W.a) { prog('تجهيز التعرف الضوئي على النص (OCR)…'); W.a = await window.Tesseract.createWorker('ara+eng', 1, Object.assign({ logger: (m) => { if (m.status === 'recognizing text') prog(`التعرف الضوئي${label} — ${Math.round((m.progress || 0) * 100)}%`); } }, opt)); await W.a.setParameters({ preserve_interword_spaces: '1', tessedit_pageseg_mode: String((window.RS_OCR || {}).psm || '6') }); } return W.a; };
    return {
      end: () => Object.values(W).forEach((w) => { try { w.terminate(); } catch (e) { /* انتهى */ } }),
      async read(cv, lb) {
        label = lb; const r = await (await main()).recognize(cv);
        const lines = (r.data.lines && r.data.lines.length ? r.data.lines.map((l) => ({ t: l.text, b: l.bbox })) : String(r.data.text || '').split('\n').map((t) => ({ t }))).map((l) => Object.assign(l, { t: fixLig(digits(l.t).normalize('NFKC')).replace(/\s+$/, '') })).filter((l) => l.t.trim());
        /* قراءة ثانية للأرقام وحدها: تُكمل الرقم التدريبي الذي لم يُقرأ في سطر فيه اسم (حدود الجداول تُربك القراءة الأولى) */
        const miss = lines.filter((l) => l.b && !/(?<!\d)\d{9}(?!\d)/.test(l.t) && /[\u0621-\u064A]{2,}\s+[\u0621-\u064A]{2,}/.test(l.t) && /^\s*\d{1,3}\s/.test(l.t));
        if (miss.length) {
          if (!W.d) { W.d = await window.Tesseract.createWorker('eng', 1, opt); await W.d.setParameters({ tessedit_char_whitelist: '0123456789', tessedit_pageseg_mode: '11' }); }
          prog(`التعرف الضوئي: استكمال الأرقام التدريبية${lb}…`);
          const r2 = await W.d.recognize(cv), N = (r2.data.words || []).filter((w) => /^\d{9}$/.test(w.text));
          miss.forEach((l) => { const cy = (l.b.y0 + l.b.y1) / 2, h = l.b.y1 - l.b.y0, w = N.find((x) => Math.abs((x.bbox.y0 + x.bbox.y1) / 2 - cy) < h * 0.6 && !lines.some((o) => o.t.includes(x.text))); if (w) { l.t += ' ' + w.text; l.fill = true; } });
        }
        return lines;
      }
    };
  }
  async function pdfLines(buf, prog) {
    prog = prog || (() => {}); await load('pdfjs/pdf.min.js', () => !!window.pdfjsLib);
    const pdfjs = window.pdfjsLib; pdfjs.GlobalWorkerOptions.workerSrc = V('pdfjs/pdf.worker.min.js');
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise, out = []; let nOcr = 0, eye = null;
    try {
      for (let p = 1; p <= doc.numPages; p++) {
        prog(`قراءة الصفحة ${p} من ${doc.numPages}…`);
        const page = await doc.getPage(p), tc = await page.getTextContent(), items = tc.items.filter((x) => x.str && x.str.trim());
        const chars = items.reduce((a, x) => a + x.str.trim().length, 0);
        let own = null; if (chars >= 40) try { own = await opLines(pdfjs, page); } catch (e) { own = null; }
        const nId = (arr) => arr.reduce((a, t) => a + ((digits(t).match(/(?<!\d)\d{9}(?!\d)/g) || []).length), 0);
        if (own && own.length && nId(own) >= nId(items.map((x) => x.str)) && own.some((t) => /[\u0621-\u064A]/.test(t))) { own.forEach((t) => out.push({ p, t: t.normalize('NFKC') })); continue; }
        if (chars >= 40) {
          const L = []; items.forEach((x) => { const y = x.transform[5], h = Math.abs(x.transform[3]) || x.height || 8; let l = L.find((q) => Math.abs(q.y - y) < Math.max(3, h * 0.45)); if (!l) { l = { y, it: [] }; L.push(l); } l.it.push({ x: x.transform[4], w: x.width, s: x.str, h }); });
          L.sort((a, b) => b.y - a.y).forEach((l) => { l.it.sort((a, b) => b.x + b.w - (a.x + a.w)); let s = '', prev = null; l.it.forEach((q) => { if (prev) { const gap = prev.x - (q.x + q.w); s += gap > q.h * 1.5 ? ' | ' : gap > q.h * 0.12 ? ' ' : ''; } s += q.s; prev = q; }); out.push({ p, t: fixLig(s.normalize('NFKC')) }); });
        } else {
          if (!eye) eye = await ocr(prog);
          const vp = page.getViewport({ scale: (window.RS_OCR || {}).scale || 2.6 }), cv = document.createElement('canvas'); cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
          const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); await page.render({ canvasContext: cx, viewport: vp }).promise;
          (await eye.read(cv, `: الصفحة ${p} من ${doc.numPages}`)).forEach((l) => out.push({ p, t: l.t, ocr: true })); nOcr++;
        }
      }
    } finally { if (eye) eye.end(); }
    return { lines: out, pages: doc.numPages, ocr: nOcr };
  }
  /* حرف لام ألف (لا، لأ، لإ، لآ) في كثير من ملفات PDF العربية رسم واحد يُكتب في ToUnicode حرفين، فيقلبه
     الاستخراج المعتاد («صلاح» ← «صالح»). لذلك تُبنى الأسطر من رسوم الصفحة نفسها: ترتيب الرسوم المرئي يُحوَّل
     إلى الترتيب المنطقي برسم الحرف كاملاً، فتبقى لام ألف كما هي. وإن تعذر ذلك يُصحَّح الشكل المؤكد (األ ← الأ). */
  async function opLines(pdfjs, page) {
    const O = pdfjs.OPS, ol = await page.getOperatorList(), runs = [];
    const mul = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
    const I = [1, 0, 0, 1, 0, 0]; let ctm = I.slice(), tm = I.slice(), tlm = I.slice(), fs = 10, cs = 0, ws = 0, hs = 1, lead = 0; const st = [];
    const move = (x, y) => { tlm = mul([1, 0, 0, 1, x, y], tlm); tm = tlm.slice(); };
    ol.fnArray.forEach((f, i) => { const a = ol.argsArray[i];
      if (f === O.save) st.push(ctm.slice()); else if (f === O.restore) ctm = st.pop() || I.slice(); else if (f === O.transform) ctm = mul(a, ctm);
      else if (f === O.paintFormXObjectBegin) { st.push(ctm.slice()); if (a && Array.isArray(a[0])) ctm = mul(a[0], ctm); } else if (f === O.paintFormXObjectEnd) ctm = st.pop() || I.slice();
      else if (f === O.beginText) { tm = I.slice(); tlm = I.slice(); } else if (f === O.setTextMatrix) { tm = a.slice(0, 6); tlm = tm.slice(); }
      else if (f === O.moveText) move(a[0], a[1]); else if (f === O.setLeadingMoveText) { lead = -a[1]; move(a[0], a[1]); } else if (f === O.nextLine || f === O.nextLineShowText || f === O.nextLineSetSpacingShowText) move(0, -lead);
      else if (f === O.setLeading) lead = a[0]; else if (f === O.setFont) fs = Math.abs(a[1]) || fs; else if (f === O.setCharSpacing) cs = a[0]; else if (f === O.setWordSpacing) ws = a[0]; else if (f === O.setHScale) hs = (a[0] || 100) / 100;
      if (f === O.showText || f === O.showSpacedText || f === O.nextLineShowText || f === O.nextLineSetSpacingShowText) {
        const gl = a[a.length - 1]; if (!Array.isArray(gl)) return;
        const m0 = mul(tm, ctm), sc = Math.hypot(m0[0], m0[1]) || 1, g = []; let x = 0;
        gl.forEach((q) => { if (typeof q === 'number') { x -= q / 1000 * fs * hs; return; } if (!q) return; const u = q.unicode || '', w = ((q.width || 0) * fs / 1000 + cs + (q.isSpace ? ws : 0)) * hs, m = mul([1, 0, 0, 1, x, 0], m0); if (u) g.push({ u, x: m[4], w: w * sc }); x += w; });
        tm = mul([1, 0, 0, 1, x, 0], tm);
        if (g.length) runs.push({ y: m0[5], h: fs * sc, g });
      } });
    const L = []; runs.forEach((r) => { let l = L.find((q) => Math.abs(q.y - r.y) < Math.max(2, r.h * 0.45)); if (!l) { l = { y: r.y, g: [] }; L.push(l); } r.g.forEach((q) => { q.h = r.h; l.g.push(q); }); });
    const isL = (u) => /^[0-9A-Za-z@._%+-]+$/.test(u);
    return L.sort((a, b) => b.y - a.y).map((l) => {
      const v = l.g.sort((a, b) => a.x - b.x), seq = []; let prev = null;
      v.forEach((q) => { if (prev) { const gap = q.x - (prev.x + prev.w); if (gap > q.h * 1.2) seq.push(' | '); else if (gap > q.h * 0.18 && prev.u !== ' ' && q.u !== ' ') seq.push(' '); } seq.push(q.u); prev = q; });
      const out = []; let i = 0;
      while (i < seq.length) { const l2 = isL(seq[i]); let j = i; while (j < seq.length && isL(seq[j]) === l2) j++; out.unshift(l2 ? seq.slice(i, j).join('') : seq.slice(i, j).reverse().join('')); i = j; }
      return out.join('').replace(/\s+/g, ' ').trim();
    }).filter(Boolean);
  }
  async function imgLines(f, prog) {
    let bmp; try { bmp = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch (e) { throw new Error('الصورة تالفة أو لا يستطيع المتصفح فتحها.'); }
    const big = Math.max(bmp.width, bmp.height), k = big < 1800 ? Math.min(3, 1800 / big) : big > 4200 ? 4200 / big : 1, cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
    const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(bmp, 0, 0, cv.width, cv.height);
    const eye = await ocr(prog); try { return { lines: (await eye.read(cv, '')).map((l) => ({ p: 1, t: l.t, ocr: true })), pages: 1, ocr: 1 }; } finally { eye.end(); }
  }

  /* ---------- Excel وWord: جداول ---------- */
  async function xlsTables(buf) {
    await load('xlsx-0.18.5.full.min.js', () => !!window.XLSX); const X = window.XLSX; let wb;
    try { wb = X.read(buf, { type: 'array', cellDates: false, cellFormula: false, cellHTML: false }); } catch (e) { throw new Error(/password|encrypt/i.test(String(e && e.message)) ? 'الملف محمي بكلمة مرور. احفظه دونها ثم أعد رفعه.' : 'ملف Excel تالف أو غير مقروء.'); }
    return wb.SheetNames.filter((n) => !/^_|التعليمات/.test(n)).map((n) => { const ws = wb.Sheets[n], at = ws && ws['!ref'] ? X.utils.decode_range(ws['!ref']).s.r : 0; return { name: n, at, rows: X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: true }).slice(0, 20000) }; });
  }
  async function docxTables(buf) {
    await load('jszip-3.10.1.min.js', () => !!window.JSZip); let x;
    try { x = await (await window.JSZip.loadAsync(buf)).file('word/document.xml').async('string'); } catch (e) { throw new Error('ملف Word تالف أو غير مقروء.'); }
    const d = new DOMParser().parseFromString(x, 'application/xml'); if (d.getElementsByTagName('parsererror').length) throw new Error('ملف Word تالف أو غير مقروء.');
    const all = (n, t) => [...n.getElementsByTagNameNS('*', t)], text = (n) => all(n, 'p').map((p) => all(p, 't').map((q) => q.textContent).join('')).join(' ').trim();
    const up = (n, t) => { let q = n.parentNode; while (q && q.localName !== t) q = q.parentNode; return q; };
    const para = all(d, 'p').filter((p) => !up(p, 'tbl')).map((p) => all(p, 't').map((q) => q.textContent).join('')).filter((t) => t.trim());
    const T = all(d, 'tbl').map((t, i) => ({ name: 'الجدول ' + (i + 1), at: 0, rows: all(t, 'tr').filter((r) => up(r, 'tbl') === t).map((r) => all(r, 'tc').filter((c) => up(c, 'tr') === r).map(text)) }));
    return { tables: T, para, lines: para.map((t, i) => ({ p: 1, i, t })) };
  }

  /* ---------- فهم المحتوى ---------- */
  const H = {
    calendar: { greg: /ميلادي/, hij: /هجري/, from: /^(من|بداية|تاريخ البداية|من تاريخ|يبدأ)/, to: /^(إلى|الى|نهاية|تاريخ النهاية|حتى|ينتهي)/, date: /^(ال)?تاريخ|^date/i, t: /يوم\s*تدريبي|تدريبي\s*[؟?]/, e: /المناسبة|الحدث|البيان|الفعالية|الوصف|الموضوع|event/i },
    mentors: { id: /الرقم\s*التدريبي|رقم\s*المتدرب|الرقم\s*الأكاديمي|رقم\s*الطالب/, adv: /رقم\s*(المرشد|المشرف)|الرقم\s*الوظيفي/, advName: /اسم\s*(المرشد|المشرف)|^(المرشد|المشرف)/, name: /اسم\s*(المتدرب|الطالب)|^الاسم|^اسم$/, sp: /التخصص/ },
    roster: { id: /الرقم\s*التدريبي|رقم\s*المتدرب|الرقم\s*الأكاديمي|الرقم\s*الجامعي|رقم\s*الطالب|student\s*id|^id$/i, crn: /رقم\s*الشعب|^الشعبة|^شعبة|^crn$/i, email: /البريد|e-?mail/i, mobile: /الجوال|الهاتف|mobile|phone/i, name: /اسم\s*(المتدرب|الطالب)|^الاسم|^اسم$|^name$/i }
  };
  const okHead = { calendar: (m) => m.e !== undefined && ['greg', 'hij', 'from', 'date'].some((k) => m[k] !== undefined), mentors: (m) => m.id !== undefined && (m.adv !== undefined || m.advName !== undefined), roster: (m) => m.id !== undefined && m.name !== undefined };
  function headOf(kind, rows) {
    let best = null; for (let i = 0; i < Math.min(rows.length, 25); i++) { const m = {}; (rows[i] || []).forEach((h, j) => { const t = clean(h).replace(/\*$/, '').trim(); if (!t || t.length > 60) return; for (const k of Object.keys(H[kind])) if (m[k] === undefined && H[kind][k].test(t)) { m[k] = j; return; } });
      const n = Object.keys(m).length; if (okHead[kind](m) && (!best || n > best.n)) best = { i, m, n }; } return best;
  }
  /* رقم الشعبة والفصل المكتوبان في الملف: للتحقق من أن الملف لهذه الشعبة وهذا الفصل */
  function metaOf(text) {
    const t = clean(text), o = {}; let m = t.match(/(?:رقم\s*)?الشعبة\s*[:|-]?\s*(\d{5})(?!\d)/) || t.match(/\bCRN\s*:?\s*(\d{5})\b/i); if (m) o.crn = m[1];
    m = t.match(/الفصل\s*(?:التدريبي)?\s*[:|-]?\s*(الأول|الاول|الثاني|الصيفي)/); if (m) o.seq = /ثان/.test(m[1]) ? 2 : /صيف/.test(m[1]) ? 3 : 1; m = t.match(/(?:العام|السنة|الفصل)[^\d]{0,40}(14\d\d)(?!\d)/); if (m) o.year = m[1]; return o;
  }
  const MONTH = ['محرم', 'صفر', 'ربيع الاول', 'ربيع الاخر', 'جمادي الاولي', 'جمادي الاخره', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعده', 'ذو الحجه'].map((x) => x.replace(/\s/g, ''));
  const ALT = { ربيعالثاني: 3, جماديالاول: 4, جماديالثانيه: 5, جماديالثاني: 5, جماديالاخر: 5, ذيالقعده: 10, ذيالحجه: 11 };
  const DATE = /(?<!\d)(?:(\d{4})\s?[\/.-]\s?(\d{1,2})\s?[\/.-]\s?(\d{1,2})|(\d{1,2})\s?[\/.-]\s?(\d{1,2})\s?[\/.-]\s?(\d{4}))(?!\d)/;
  /* التاريخ ← رقم اليوم في التقويم. '' = لا تاريخ، و'x' = تاريخ غير مفهوم، و'00000' = خارج تقويم الفصل */
  function serial(v, by) {
    if (typeof v === 'number') return v > 30000 && v < 80000 ? String(Math.floor(v)) : 'x';
    const t = clean(v); if (!t) return ''; if (/^\d{5}$/.test(t)) return t; let y, mo, d; const m = t.match(DATE);
    if (m) [y, mo, d] = m[1] ? [+m[1], +m[2], +m[3]] : [+m[6], +m[5], +m[4]];
    else { const w = t.match(/(\d{1,2})\s*([\u0621-\u064A][\u0621-\u064A\s]+?)\s*(14\d\d)/); if (!w) return 'x'; const k = norm(w[2]), i = MONTH.indexOf(k) >= 0 ? MONTH.indexOf(k) : ALT[k]; if (i === undefined) return 'x'; [y, mo, d] = [+w[3], i + 1, +w[1]]; }
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return 'x';
    if (y > 1300 && y < 1600) return by.h[`${d}/${mo}/${y}`] || (d > 30 ? 'x' : '00000');
    if (y < 1900) return 'x'; const g = new Date(Date.UTC(y, mo - 1, d)); return g.getUTCDate() === d ? String(Math.round(g.getTime() / 864e5) + 25569) : 'x';
  }
  const yes = (v) => { const t = norm(v); return !t ? '' : /^(نعم|yes|y|1|✓|✔|تدريبي)$/i.test(t) ? 'نعم' : /^(لا|no|n|0|✗|×|اجازه|غيرتدريبي)$/i.test(t) ? 'لا' : clean(v); };
  const show = (v) => (typeof v === 'number' && v > 30000 && v < 80000 ? new Date((Math.floor(v) - 25569) * 864e5).toISOString().slice(0, 10) : clean(v));
  const idT = (v) => clean(v).replace(/\.0+$/, '').replace(/[\s-]/g, '');

  /* الجداول ← صفوف المعاينة. n = رقم الصف في الملف */
  function fromTables(kind, T, S) {
    const out = [], names = {}; let meta = {}, empty = 0;
    T.forEach((tb) => {
      const h = headOf(kind, tb.rows); meta = Object.assign(metaOf([tb.name].concat(tb.rows.slice(0, h ? h.i : 12).map((r) => r.map(clean).filter(Boolean).join(' '))).join(' | ')), meta);
      if (!h) { if (kind === 'mentors') { const i = tb.rows.findIndex((r) => r.some((c) => /^رقم المرشد/.test(clean(c))) && r.some((c) => /^اسم المرشد/.test(clean(c)))); if (i >= 0) { const a = tb.rows[i].findIndex((c) => /^رقم المرشد/.test(clean(c))), b = tb.rows[i].findIndex((c) => /^اسم المرشد/.test(clean(c))); tb.rows.slice(i + 1).forEach((r) => { const k = idT(r[a]); if (/^\d{3,7}$/.test(k)) names[k.padStart(7, '0')] = clean(r[b]); }); } } return; }
      const g = (r, k) => (h.m[k] === undefined ? '' : r[h.m[k]]), src = T.length > 1 ? tb.name : '';
      tb.rows.slice(h.i + 1).forEach((r, j) => {
        const n = tb.at + h.i + j + 2; if (!r.some((c) => clean(c))) return;
        if (kind === 'calendar') { const a = g(r, 'from') || g(r, 'greg') || g(r, 'date') || g(r, 'hij'), e = clean(g(r, 'e')); if (!e) { empty++; return; } out.push({ n, src, d: show(a), d2: show(g(r, 'to')), h: h.m.greg !== undefined && h.m.hij !== undefined ? show(g(r, 'hij')) : '', e, t: yes(g(r, 't')) }); }
        else if (kind === 'mentors') { if (!clean(g(r, 'id')) && !clean(g(r, 'name'))) return; out.push({ n, src, id: idT(g(r, 'id')), name: clean(g(r, 'name')), adv: idT(g(r, 'adv')), advName: clean(g(r, 'advName')), sp: clean(g(r, 'sp')) }); }
        else { if (!clean(g(r, 'id')) && !clean(g(r, 'name'))) return; out.push({ n, src, id: idT(g(r, 'id')), name: clean(g(r, 'name')), crn: idT(g(r, 'crn')), email: clean(g(r, 'email')).toLowerCase(), mobile: idT(g(r, 'mobile')) }); }
      });
    });
    if (kind === 'mentors') out.forEach((r) => { if (r.adv && !r.advName) r.advName = names[r.adv.padStart(7, '0')] || ''; });
    return { rows: out, meta, empty };
  }
  const WORDS = /(?<![\u0621-\u064A])(الأحد|الاحد|الاثنين|الإثنين|الثلاثاء|الأربعاء|الاربعاء|الخميس|الجمعة|السبت|هـ|ه|م|من|إلى|الى|حتى|يوم)(?![\u0621-\u064A])/g;
  const STOPW = /(?<![\u0621-\u064A])(نشط|نشطة|مسجل|مسجلة|منتظم|منسحب|معلق|معتذر|غير سعودي|سعودي|ذكر|أنثى)(?![\u0621-\u064A])/g;
  const letters = (t) => t.replace(/[^\u0621-\u064A\u0671-\u06D3A-Za-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
  /* أسطر PDF والصور ← صفوف */
  function fromLines(kind, L) {
    const out = [], meta = metaOf(L.slice(0, 25).map((l) => l.t).join(' | ')); let adv = '', advName = '';
    L.forEach((l, i) => {
      const t = clean(l.t), o = { n: i + 1, src: `صفحة ${l.p}`, ocr: !!l.ocr };
      if (kind === 'calendar') {
        const D = []; let rest = t, m; while ((m = rest.match(DATE)) && D.length < 6) { D.push(m[0].replace(/\s/g, '')); rest = rest.replace(m[0], ' | '); } if (!D.length) return;
        const hj = D.filter((x) => /(^|\D)1[34]\d\d(\D|$)/.test(x)), gr = D.filter((x) => !hj.includes(x)), A = gr.length ? gr : hj, e = rest.split('|').map((x) => letters(x.replace(WORDS, ' ').replace(/(الأسبوع|الاسبوع)\s+(\S+)(\s+عشر)?/g, ' '))).filter((x) => x.length > 2).join(' ').trim();
        if (e) out.push(Object.assign(o, { d: A[0], d2: A[1] || '', h: gr.length && hj.length ? hj[0] : '', e, t: '' })); return;
      }
      let m = t.match(/رقم\s*(?:المرشد|المشرف)\s*[:|-]?\s*(\d{3,7})(?!\d)/); if (kind === 'mentors' && m) { adv = m[1]; advName = ''; }
      m = t.match(/(?:اسم\s*(?:المرشد|المشرف)|المرشد)\s*[:|-]\s*([\u0621-\u064A][\u0621-\u064A\s.]+)/); if (kind === 'mentors' && m) advName = m[1].trim();
      const ids = t.match(/(?<!\d)\d{9}(?!\d)/g) || []; let id = ids[0] || '';
      if (!id) { if (!(out.length && /^\s*\d{1,3}\s+\|?\s*[\u0621-\u064A]/.test(t))) return; id = (t.match(/(?<!\d)\d{6,11}(?!\d)/) || [])[0] || ''; if (letters(t).split(' ').length < 2) return; }
      let rest = t.replace(id, ' | '); const email = (rest.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/) || [])[0] || ''; rest = rest.replace(email, ' ');
      const mobile = (rest.match(/(?<!\d)(?:\+?966|0)5\d{8}(?!\d)/) || [])[0] || ''; rest = rest.replace(mobile, ' ');
      const parts = rest.split('|').map((x) => letters(x.replace(STOPW, ' '))).filter((x) => x.length > 2);
      if (kind === 'roster') { const crn = (rest.match(/(?<!\d)\d{5}(?!\d)/) || [])[0] || ''; out.push(Object.assign(o, { id, name: parts[0] || '', crn, email, mobile })); }
      else { const a = (rest.match(/(?<!\d)\d{4,7}(?!\d)/) || [])[0] || ''; out.push(Object.assign(o, { id, name: parts[0] || '', adv: a || adv, advName: a ? parts[1] || '' : advName })); }
    });
    return { rows: out, meta, empty: 0 };
  }
  /* تقرير «المرشد الطلابي» SM0101 من رايات */
  async function rayatMentors(buf) {
    if (typeof DecompressionStream === 'undefined') return null;
    const un = async (b) => { const run = async (f, x) => new Uint8Array(await new Response(new Blob([x]).stream().pipeThrough(new DecompressionStream(f))).arrayBuffer()); try { return await run('deflate', b); } catch (e) { let n = b.length; while (n > 2 && [10, 13, 32].includes(b[n - 1])) n--; try { return await run('deflate', b.subarray(0, n)); } catch (e2) { return run('deflate-raw', b.subarray(2, n)); } } };
    try { const R = PDFR.advisorReport(await PDFR.parse(new Uint8Array(buf), un)), ids = Object.keys(R.tr); if (!ids.length || !Object.keys(R.adv).length) return null;
      return { rows: ids.map((id, i) => ({ n: i + 1, src: '', id, name: clean(R.tr[id].n), adv: String(R.tr[id].adv), advName: clean((R.adv[R.tr[id].adv] || {}).n), sp: clean(R.tr[id].sp) })), meta: metaOf('الفصل ' + (R.meta.sem || '')), empty: 0 }; } catch (e) { return null; }
  }
  const magic = (x, b) => { const at = (...v) => v.every((c, i) => b[i] === c); return x === 'pdf' ? at(0x25, 0x50, 0x44, 0x46) : x === 'png' ? at(0x89, 0x50, 0x4e, 0x47) : /^jpe?g$/.test(x) ? at(0xff, 0xd8, 0xff) : /^(docx|xlsx)$/.test(x) ? at(0x50, 0x4b, 3, 4) : at(0xd0, 0xcf, 0x11, 0xe0); };

  /* ---------- النافذة ---------- */
  const CSS = `.fi{direction:rtl;font:inherit;color:var(--ink,#14202e);background:var(--surface,#fff);border:0;border-radius:16px;padding:0;width:min(980px,calc(100vw - 20px));max-height:calc(100dvh - 20px);box-shadow:0 20px 60px rgba(0,0,0,.35);text-align:right}
.fi::backdrop{background:rgba(8,20,30,.55)}.fi *{box-sizing:border-box}.fi-b{padding:18px;display:grid;gap:14px;min-width:0}.fi-b>*{min-width:0}.fi h2{margin:0;font-size:20px}.fi h3{margin:0;font-size:15px}.fi p{margin:0;line-height:1.7}.fi small,.fi .mut{color:var(--ink2,#56657a);font-size:13px}
.fi-r{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.fi-bt{font:inherit;font-weight:700;min-height:42px;padding:8px 16px;border-radius:10px;border:1px solid var(--fi-l);background:transparent;color:inherit;cursor:pointer}.fi-bt.p{background:#0b6e69;border-color:#0b6e69;color:#fff}.fi-bt:disabled{opacity:.5;cursor:default}
.fi{--fi-l:color-mix(in srgb,currentColor 24%,transparent)}.fi :focus-visible{outline:3px solid #2a9d8f;outline-offset:2px}.fi select,.fi input[type=text]{font:inherit;color:inherit;background:transparent;border:1px solid var(--fi-l);border-radius:8px;padding:7px 9px;min-height:38px;max-width:100%}.fi select option{color:#14202e;background:#fff}
.fi-f{border:1px dashed var(--fi-l);border-radius:12px;padding:14px;display:grid;gap:10px}.fi-f b{overflow-wrap:anywhere}.fi-n{border-radius:10px;padding:10px 12px;border:1px solid var(--fi-l);line-height:1.7}.fi-n.bad{border-color:#c0392b;background:rgba(192,57,43,.1)}.fi-n.warn{border-color:#b7791f;background:rgba(183,121,31,.12)}.fi-n.ok{border-color:#1e8e5a;background:rgba(30,142,90,.12)}
.fi-k{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px}.fi-k div{border:1px solid var(--fi-l);border-radius:10px;padding:8px 10px}.fi-k b{display:block;font-size:22px}.fi-t{overflow:auto;max-height:46vh;border:1px solid var(--fi-l);border-radius:10px}.fi table{border-collapse:collapse;width:100%;font-size:13.5px}.fi th,.fi td{padding:7px 9px;border-bottom:1px solid var(--fi-l);text-align:right;vertical-align:top}.fi th{position:sticky;top:0;background:var(--surface,#fff);z-index:1;white-space:nowrap}
.fi td input[type=text]{min-width:110px;width:100%}.fi td input.w{min-width:190px}.fi input[type=checkbox]{width:20px;height:20px;vertical-align:middle;accent-color:#0b6e69}.fi-c{display:flex;gap:10px;align-items:flex-start;line-height:1.7}.fi-s{white-space:nowrap;font-weight:700}.fi-s.new{color:#1e8e5a}.fi-s.upd{color:#b7791f}.fi-s.bad{color:#c0392b}
@media (max-width:640px){.fi{width:100vw;max-width:100vw;max-height:100dvh;height:100dvh;border-radius:0;margin:0}.fi-b{padding:14px}.fi-r>.fi-bt{flex:1 1 auto}}`;
  async function open(o) {
    const K = KINDS[o.kind], S = { step: 'pick', ctx: null, term: '', crn: o.crn || '', f: null, buf: null, sha: '', rows: [], meta: {}, empty: 0, ocr: false, pv: null, err: '', msg: '', log: null, ck: {}, ref: false, run: 0 };
    const back = document.activeElement, dlg = document.createElement('dialog'); dlg.className = 'fi'; dlg.lang = 'ar'; dlg.setAttribute('aria-labelledby', 'fiH');
    dlg.innerHTML = `<style>${CSS}</style><div class="fi-b"><h2 id="fiH" tabindex="-1">${K.t}</h2><div id="fiM" style="display:grid;gap:14px"></div><input type="file" id="fiF" accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png" hidden aria-label="اختيار الملف"><div id="fiL" role="status" aria-live="polite" class="mut"></div></div>`;
    document.body.appendChild(dlg); dlg.showModal();
    const $ = (q) => dlg.querySelector(q), live = (t) => { $('#fiL').textContent = t || ''; }, shut = () => { S.run++; dlg.close(); };
    dlg.addEventListener('close', () => { dlg.remove(); const q = back && back.isConnected ? back : o.back && document.querySelector(o.back); if (q) q.focus(); }); dlg.addEventListener('cancel', (e) => { if (S.step === 'save') e.preventDefault(); });
    ['click', 'change', 'input', 'submit', 'keydown'].forEach((n) => dlg.addEventListener(n, (e) => e.stopPropagation()));   // لا تصل أحداث النافذة إلى مستمعي المنصة
    const rpc = async (fn, a) => { try { return await o.rpc(fn, a); } catch (e) { throw new Error(say(e, 'تعذر الاتصال بالخادم. لم يُحفظ شيء، فأعد المحاولة.')); } };
    const T = () => ((S.ctx || {}).terms || []).find((t) => t.id === S.term) || {}, by = () => { const t = T(); if (!t.by) { t.by = { h: {}, s: {}, l: t.rows || [] }; t.by.l.forEach((r) => { t.by.s[r[0]] = r; const m = String(r[1]).split('/').map(Number); t.by.h[`${m[0]}/${m[1]}/${m[2]}`] = String(r[0]); }); } return t.by; };
    const sec = () => ((S.ctx || {}).secs || []).find((s) => s.crn === S.crn);
    const termName = () => (o.kind === 'calendar' ? T().name : (S.ctx || {}).name) || '';

    /* الصفوف ← ما يُرسل. يوم التقويم الواحد عنصر، والمدة من تاريخ إلى تاريخ عدة أيام */
    function items() {
      const B = o.kind === 'calendar' ? by() : null, adv = {}; if (o.kind === 'mentors') Object.entries(S.ctx.advs || {}).forEach(([k, n]) => { const x = norm(n); adv[x] = adv[x] ? '?' : k; });
      return S.rows.filter((r) => !r.off).flatMap((r) => {
        const n = r.k;
        if (o.kind === 'calendar') { const a = serial(r.d, B), b = serial(r.d2, B), h = r.h ? serial(r.h, B) : '', one = { n, e: r.e, t: r.t }; if (h && /^\d{5}$/.test(a) && h !== a && h !== '00000') return [Object.assign(one, { x: 'mix' })];
          if (!b || b === a) return [Object.assign(one, { s: a })]; if (!/^\d{5}$/.test(a) || !/^\d{5}$/.test(b) || !B.s[a] || !B.s[b] || +b < +a) return [Object.assign(one, { s: !B.s[a] ? a : !B.s[b] ? b : 'x' })];
          return B.l.filter((c) => c[0] >= +a && c[0] <= +b && c[4] !== 'عطلة نهاية الأسبوع').map((c) => ({ n, s: String(c[0]), e: r.e, t: r.t })); }
        if (o.kind === 'mentors') { const k = r.adv || (r.advName && adv[norm(r.advName)] !== '?' ? adv[norm(r.advName)] : '') || ''; return [{ n, id: r.id, name: r.name, adv: k, advName: r.advName, sp: r.sp || '' }]; }
        return [{ n, id: r.id, name: r.name, crn: r.crn || '', email: r.email || '', mobile: r.mobile || '' }];
      });
    }
    /* حالة كل صف من نتيجة الخادم */
    function status() {
      const st = {}, B = S.pv; if (!B) return st; const key = o.kind === 'calendar' ? (c) => String(c.s) : o.kind === 'mentors' ? (c) => c.id : (c) => c, chg = {}; (B.chg || []).forEach((c) => { const k = key(c); if (k) chg[k] = c; });
      const used = {}; S.items.forEach((i) => { const k = o.kind === 'calendar' ? i.s : i.id, c = chg[k]; if (!c || used[k]) { st[i.n] = st[i.n] || ['same', 'بلا تغيير', '']; return; } used[k] = 1;
        const nw = o.kind === 'roster' || (o.kind === 'calendar' ? !c.e0 : !c.a0), old = o.kind === 'calendar' ? c.e0 : o.kind === 'mentors' && c.a0 ? (S.ctx.advs[c.a0] || c.a0) : ''; if (!st[i.n] || st[i.n][0] === 'same') st[i.n] = [nw ? 'new' : 'upd', nw ? 'جديد' : 'يُحدَّث', old ? `السابق: ${old}` : '']; });
      (B.bad || []).forEach((b) => { if (b.warn) { if (st[b.n]) st[b.n] = [st[b.n][0], st[b.n][1], b.msg]; } else st[b.n] = ['bad', 'مرفوض', b.msg]; }); return st;
    }
    /* تحذيرات تحتاج إقراراً قبل الاعتماد */
    function checks() {
      const L = [], m = S.meta, id = o.kind === 'calendar' ? S.term : S.ctx.term, [y, q] = String(id || '').split('-');
      if ((m.year && m.year !== y) || (m.seq && String(m.seq) !== q)) L.push(['term', `الفصل المكتوب في الملف (${[m.seq ? ['الأول', 'الثاني', 'الصيفي'][m.seq - 1] : '', m.year || ''].filter(Boolean).join(' ')}) غير ${esc(termName())}. أؤكد أن الملف صحيح لهذا الفصل.`]);
      if (o.kind === 'roster' && !m.crn && !S.rows.some((r) => r.crn)) L.push(['crn', `لا يذكر الملف رقم شعبة. أؤكد أنه لمتدربي الشعبة ${esc(S.crn)}.`]);
      if (S.ocr) L.push(['ocr', 'استُخرجت البيانات من صورة بالتعرف الضوئي وقد تخطئ. راجعت الأرقام والأسماء وصححتها.']);
      if (S.pv && S.pv.dup) L.push(['dup', `استُورد هذا الملف نفسه في ${esc(when(S.pv.dup.at))}. أريد استيراده مرة أخرى.`]); return L;
    }
    const wrongSec = () => o.kind === 'roster' && ((S.meta.crn && S.meta.crn !== S.crn) || (S.rows.some((r) => r.crn) && !S.rows.some((r) => !r.crn || r.crn === S.crn)));

    async function preview() {
      const my = ++S.run; S.items = items(); S.pv = null; S.err = ''; if (wrongSec()) { S.err = `الملف لشعبة أخرى${S.meta.crn ? ` (${S.meta.crn})` : ''}، وليس للشعبة ${S.crn}. اختر ملف هذه الشعبة.`; S.step = 'view'; draw(); return; }
      if (!S.items.length) { S.err = 'لا صفوف محددة.'; S.step = 'view'; draw(); return; } live('جارٍ التحقق من الصفوف…');
      try { const r = await rpc('import_preview', { p: { platform: o.platform, kind: o.kind, term: o.kind === 'calendar' ? S.term : S.ctx.term, crn: S.crn, sha: S.sha, items: S.items } }); if (my !== S.run) return; S.pv = r; } catch (e) { if (my !== S.run) return; S.err = e.message; }
      S.step = 'view'; draw();
    }
    async function take(f) {
      const my = ++S.run; Object.assign(S, { f, buf: null, rows: [], pv: null, err: '', ck: {}, meta: {}, ocr: false, ref: false, step: 'file' }); const x = (f.name.match(/\.([A-Za-z]+)$/) || [])[1]; S.x = String(x || '').toLowerCase();
      const no = (t) => { S.err = t; draw(); };
      if (!TYPES[S.x]) return no('نوع الملف غير مدعوم. المقبول: PDF وWord وExcel وJPG وPNG.');
      if (!f.size) return no('الملف فارغ.'); if (f.size > MAX) return no(`حجم الملف ${kb(f.size)}، والحد 6 م.ب.`);
      S.busy = true; draw(); try { S.buf = await f.arrayBuffer(); } catch (e) { S.busy = false; return no('تعذرت قراءة الملف من الجهاز.'); } if (my !== S.run) return; S.busy = false;
      const b = new Uint8Array(S.buf); if (b.length < 64 || !magic(S.x, b) || (f.type && !MIME[S.x].test(f.type) && !/octet-stream|zip/.test(f.type))) { S.buf = null; return no('محتوى الملف لا يطابق امتداده، أو الملف تالف.'); }
      S.sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', S.buf))].map((c) => c.toString(16).padStart(2, '0')).join(''); if (my !== S.run) return; draw(); const g = $('[data-a=read]') || $('[data-a=ref]'); if (g) g.focus();
    }
    async function read() {
      const my = ++S.run, prog = (t) => { if (my === S.run) live(t); }; S.err = ''; S.busy = true; draw(); prog('جارٍ قراءة الملف…'); let r = null;
      try {
        const buf = S.buf.slice(0);
        if (/^xlsx?$/.test(S.x)) r = fromTables(o.kind, await xlsTables(buf), S);
        else if (S.x === 'docx') { const d = await docxTables(buf); r = fromTables(o.kind, d.tables, S); r.meta = Object.assign(metaOf(d.para.join(' | ')), r.meta); if (!r.rows.length) r = fromLines(o.kind, d.lines); }
        else { r = S.x === 'pdf' && o.kind === 'mentors' ? await rayatMentors(buf) : null; if (!r) { let L; try { L = S.x === 'pdf' ? await pdfLines(buf, prog) : await imgLines(S.f, prog); } catch (e) { throw new Error(/password/i.test(String(e && e.name)) ? 'الملف محمي بكلمة مرور. احفظه دونها ثم أعد رفعه.' : say(e, S.x === 'pdf' ? 'ملف PDF تالف أو غير مقروء.' : 'تعذر التعرف على النص في الصورة.')); } r = fromLines(o.kind, L.lines); S.ocr = !!L.ocr; } }
      } catch (e) { if (my !== S.run) return; S.busy = false; S.err = say(e, 'تعذرت قراءة الملف. قد يكون تالفاً.'); draw(); return; }
      if (my !== S.run) return; S.busy = false; live('');
      if (!r.rows.length) { S.ref = true; S.err = `لم أجد في الملف صفوفاً مفهومة. الأعمدة المطلوبة: ${K.cols}.`; draw(); return; }
      if (r.rows.length > MAXROWS) { S.err = `في الملف ${r.rows.length} صفاً، والحد ${MAXROWS}. قسّمه إلى ملفين.`; draw(); return; }
      S.rows = r.rows.map((q, i) => Object.assign(q, { k: i + 1 })); S.meta = r.meta; S.empty = r.empty; await preview(); const h = $('#fiH'); if (h) h.focus();
    }
    const b64 = () => { const b = new Uint8Array(S.buf); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
    const rowNo = (k) => { const r = S.rows[k - 1] || {}; return { n: r.n, src: r.src || '' }; };
    async function save(ref) {
      const was = S.step; S.step = 'save'; S.err = ''; draw(); live('جارٍ الحفظ…'); const base = { platform: o.platform, kind: o.kind, term: o.kind === 'calendar' ? S.term : S.ctx.term, crn: S.crn, name: S.f.name, b64: b64() };
      try { if (ref) { await rpc('import_ref', { p: base }); S.res = { ref: true }; } else S.res = await rpc('import_apply', { p: Object.assign(base, { items: S.items, again: !!S.ck.dup }) }); } catch (e) { S.step = was; S.err = e.message; draw(); live(''); return; }
      S.step = 'done'; S.log = null; draw(); live(''); $('#fiH').focus(); if (!ref && o.onDone) try { o.onDone(S.res); } catch (e) { /* تحديث الصفحة خلف النافذة */ }
    }
    async function report() {
      try { await load('xlsx-0.18.5.full.min.js', () => !!window.XLSX); const X = window.XLSX, bad = ((S.res && S.res.bad) || (S.pv && S.pv.bad) || []), aoa = [['رقم الصف في الملف', 'الموضع', 'الحالة', 'السبب']].concat(bad.map((b) => { const q = rowNo(b.n); return [q.n, q.src, b.warn ? 'ملاحظة' : 'مرفوض', b.msg]; }));
        const ws = X.utils.aoa_to_sheet(aoa); ws['!cols'] = [{ wch: 18 }, { wch: 22 }, { wch: 12 }, { wch: 60 }]; const wb = X.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] }; X.utils.book_append_sheet(wb, ws, 'تقرير الأخطاء'); down('تقرير أخطاء الاستيراد.xlsx', X.write(wb, { type: 'array', bookType: 'xlsx' }), ''); } catch (e) { live(say(e, 'تعذر إنشاء التقرير.')); }
    }
    const down = (name, data, type) => { const u = URL.createObjectURL(new Blob([data], { type: type || 'application/octet-stream' })), a = document.createElement('a'); a.href = u; a.download = name; dlg.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); };
    async function history() { try { S.log = await rpc('import_log', { p_kind: o.kind, p_crn: S.crn || null }); } catch (e) { S.log = []; } if (S.step === 'pick') draw(); }

    const bt = (a, t, c, x) => `<button type="button" class="fi-bt ${c || ''}" data-a="${a}" ${x || ''}>${t}</button>`;
    const errBox = () => (S.err ? `<div class="fi-n bad" role="alert">${esc(S.err)}</div>` : '');
    const pickBtn = (t, c) => bt('pick', t, c);
    function scope() {
      if (o.kind === 'calendar') return `<label class="fi-r">الفصل <select id="fiT">${(S.ctx.terms || []).map((t) => `<option value="${esc(t.id)}" ${t.id === S.term ? 'selected' : ''}>${esc(t.name)}${t.st === 'active' ? ' (النشط)' : ' (قادم)'}</option>`).join('')}</select></label>`;
      const s = sec(); return `<div class="fi-r">${o.kind === 'roster' ? (o.crn ? `<span>الشعبة <b>${esc(S.crn)}</b>${s ? ` — ${esc(s.course)}، فيها ${s.n} متدرباً` : ''}</span>` : `<label class="fi-r">الشعبة <select id="fiC"><option value="">اختر الشعبة</option>${S.ctx.secs.map((x) => `<option value="${esc(x.crn)}" ${x.crn === S.crn ? 'selected' : ''}>${esc(x.crn)} — ${esc(x.course)}</option>`).join('')}</select></label>`) : ''}<span>الفصل النشط: <b>${esc(S.ctx.name)}</b></span></div>`;
    }
    const logBox = () => (!S.log || !S.log.length ? '' : `<details><summary>آخر الملفات (${S.log.length})</summary><div class="fi-t" style="max-height:30vh"><table><thead><tr><th>الوقت</th><th>الملف</th><th>بواسطة</th><th>المنصة</th><th>النتيجة</th><th></th></tr></thead><tbody>${S.log.map((x) => `<tr><td>${esc(when(x.at))}</td><td style="overflow-wrap:anywhere">${esc(x.name)}</td><td>${esc(x.by_name)}</td><td>${x.platform === 'masar' ? 'مسار' : 'حاضر'}، ${esc(x.term)}</td><td>${x.st === 'ref' ? 'مرفق مرجعي' : `جديد ${x.n_new}، محدَّث ${x.n_upd}، بلا تغيير ${x.n_same}، مرفوض ${x.n_bad}`}</td><td><button type="button" class="fi-bt" data-get="${esc(x.id)}" aria-label="تنزيل ${esc(x.name)}">تنزيل</button></td></tr>`).join('')}</tbody></table></div></details>`);
    function table() {
      const st = status(), rank = { bad: 0, upd: 1, new: 2, same: 3 }, L = S.rows.slice().sort((a, b) => (S.ocr ? 0 : ((rank[(st[a.k] || [])[0]] ?? 4) - (rank[(st[b.k] || [])[0]] ?? 4))) || a.k - b.k);
      return `<div class="fi-t" tabindex="0" role="region" aria-label="صفوف الملف"><table><thead><tr><th>استيراد</th><th>الصف</th>${K.head.map((h) => `<th>${h}</th>`).join('')}<th>الحالة</th></tr></thead><tbody>${L.slice(0, SHOW).map((r) => { const s = r.off ? ['', 'مستبعد', ''] : st[r.k] || ['', '—', ''], ed = r.ocr || r.ed || s[0] === 'bad'; return `<tr><td><input type="checkbox" data-on="${r.k}" ${r.off ? '' : 'checked'} aria-label="استيراد الصف ${r.n}"></td><td>${r.n}${r.src ? `<br><small>${esc(r.src)}</small>` : ''}</td>${K.f.map((f, i) => `<td>${ed && !r.off ? `<input type="text" class="${/^(name|e|advName)$/.test(f) ? 'w' : ''}" data-r="${r.k}" data-f="${f}" value="${esc(r[f] || '')}" aria-label="${K.head[i]}، الصف ${r.n}">` : `<bdi>${esc(r[f] || (f === 'adv' ? '' : '—'))}</bdi>`}</td>`).join('')}<td><span class="fi-s ${s[0]}">${s[1]}</span>${s[2] ? `<br><small>${esc(s[2])}</small>` : ''}</td></tr>`; }).join('')}</tbody></table></div>${L.length > SHOW ? `<p class="mut">يظهر ${SHOW} من ${L.length} صفاً، والمرفوض أولاً. الأعداد أعلاه تشمل الكل.</p>` : ''}`;
    }
    const kpi = (r) => `<div class="fi-k"><div><b>${r.new}</b>${o.kind === 'calendar' ? 'يوم أضيفت مناسبته' : 'متدرب جديد'}</div>${o.kind === 'roster' ? '' : `<div><b>${r.upd}</b>محدَّث</div>`}<div><b>${r.same}</b>بلا تغيير أو مكرر</div>${o.kind === 'mentors' ? `<div><b>${r.adv || 0}</b>مرشد جديد</div>` : ''}<div><b>${(r.bad || []).filter((b) => !b.warn).length}</b>مرفوض</div></div>`;
    function draw() {
      const M = $('#fiM'), a = document.activeElement, keep = a && a.dataset && a.dataset.r ? `[data-r="${a.dataset.r}"][data-f="${a.dataset.f}"]` : a && a.dataset && a.dataset.on ? `[data-on="${a.dataset.on}"]` : a && a.dataset && a.dataset.ck ? `[data-ck="${a.dataset.ck}"]` : '', tb = $('.fi-t'), sc = tb ? tb.scrollTop : 0;
      if (!S.ctx) { M.innerHTML = `${errBox() || '<p>جارٍ التحميل…</p>'}<div class="fi-r">${bt('x', 'إغلاق')}</div>`; return; }
      if (S.step === 'pick') M.innerHTML = `${scope()}<p>${K.what}</p>${o.kind === 'mentors' && !S.ctx.ready ? '<div class="fi-n warn">قاعدة الإرشاد لم تُجهَّز بعد. ارفع ملف «بوصلة» من إعدادات التوجيه في حاضر أولاً.</div>' : ''}<div class="fi-f"><p><b>الأعمدة:</b> ${K.cols}.</p><p class="mut">PDF أو Word أو Excel أو JPG أو PNG، حتى 6 م.ب. لا يُستورد شيء قبل أن تراجع المعاينة وتعتمدها.</p><div class="fi-r">${pickBtn('اختيار ملف', 'p')}</div></div>${logBox()}<div class="fi-r">${bt('x', 'إغلاق')}</div>`;
      else if (S.step === 'file') { const old = S.x === 'doc'; M.innerHTML = `${scope()}<div class="fi-f"><div><b><bdi>${esc(S.f.name)}</bdi></b><br><span class="mut">${esc(TYPES[S.x] || 'نوع غير مدعوم')}، ${kb(S.f.size)}. لم يُستورد بعد.</span></div>
          ${old && S.buf && !S.err ? '<div class="fi-n warn">صيغة doc القديمة لا يقرؤها المتصفح بثقة. احفظ الملف من Word بصيغة docx لاستيراد محتواه، أو احفظه هنا مرفقاً مرجعياً دون استيراد.</div>' : ''}${S.ocr || /^(jpe?g|png)$/.test(S.x) ? '<p class="mut">تُقرأ الصورة داخل جهازك بالتعرف الضوئي، وقد تستغرق دقيقة. راجع النتيجة قبل اعتمادها.</p>' : ''}${errBox()}
          <div class="fi-r">${S.buf && !old && !S.busy && !S.ref ? bt('read', 'قراءة ومعاينة', 'p') : ''}${S.buf && !S.busy && (old || S.ref || S.err) ? bt('ref', 'حفظ الملف مرفقاً مرجعياً') : ''}${pickBtn('استبدال الملف')}${bt('drop', S.busy ? 'إيقاف' : 'إزالة')}</div>${S.buf && (old || S.ref) ? '<p class="mut">المرفق المرجعي يُحفظ كما هو ويُنزَّل من هذه النافذة، ولا يُستورد من محتواه شيء.</p>' : ''}</div><div class="fi-r">${bt('x', 'إغلاق')}</div>`; }
      else if (S.step === 'view') { const C = S.err ? [] : checks(), n = S.pv ? S.pv.new + S.pv.upd + (S.pv.adv || 0) : 0, ready = S.pv && !S.err && n > 0 && C.every((c) => S.ck[c[0]]);
        M.innerHTML = `${scope().replace(/<select/g, '<select disabled')}<p><b><bdi>${esc(S.f.name)}</bdi></b><br><span class="mut">${esc(TYPES[S.x])}، ${S.rows.length} صفاً${S.empty ? `، و${S.empty} يوماً بلا مناسبة تُجوهلت` : ''}. لم يُستورد شيء بعد.</span></p>${errBox()}${S.pv ? kpi(S.pv) : ''}${C.length ? `<div class="fi-n warn" style="display:grid;gap:8px">${C.map(([k, t]) => `<label class="fi-c"><input type="checkbox" data-ck="${k}" ${S.ck[k] ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>` : ''}${S.pv && !n ? '<div class="fi-n">لا جديد في الملف: كل الصفوف الصحيحة مسجلة كما هي.</div>' : ''}${wrongSec() ? '' : table()}
          <div class="fi-r">${bt('go', n ? `اعتماد الاستيراد` : 'لا شيء للاستيراد', 'p', ready ? '' : 'disabled')}${S.pv && (S.pv.bad || []).length ? bt('rep', 'تنزيل تقرير الأخطاء') : ''}${pickBtn('استبدال الملف')}${bt('x', 'إلغاء')}</div>`; }
      else if (S.step === 'save') M.innerHTML = '<p>جارٍ الحفظ. لا تغلق النافذة.</p>';
      else { const r = S.res; M.innerHTML = r.ref ? '<div class="fi-n ok">حُفظ الملف مرفقاً مرجعياً. لم يُستورد من محتواه شيء.</div>' : `<div class="fi-n ok">اكتمل الاستيراد إلى ${o.kind === 'roster' ? `الشعبة ${esc(S.crn)}` : esc(termName())}، وحُفظ الملف وسُجلت العملية.</div>${kpi(r)}${(r.bad || []).length ? `<div class="fi-t"><table><thead><tr><th>الصف</th><th>الحالة</th><th>السبب</th></tr></thead><tbody>${r.bad.slice(0, SHOW).map((b) => { const q = rowNo(b.n); return `<tr><td>${q.n}${q.src ? ` <small>${esc(q.src)}</small>` : ''}</td><td>${b.warn ? 'ملاحظة' : 'مرفوض'}</td><td>${esc(b.msg)}</td></tr>`; }).join('')}</tbody></table></div>` : ''}`; M.innerHTML += `<div class="fi-r">${bt('x', 'تم', 'p')}${!r.ref && (r.bad || []).length ? bt('rep', 'تنزيل تقرير الأخطاء') : ''}${bt('again', 'ملف آخر')}</div>`; }
      const t2 = $('.fi-t'); if (t2) t2.scrollTop = sc; if (keep && $(keep)) $(keep).focus(); if (S.step !== 'save' && !S.busy) live('');
    }
    dlg.addEventListener('click', async (e) => {
      const g = e.target.closest('[data-get]'), b = e.target.closest('[data-a]');
      if (g) { g.disabled = true; try { const f = await rpc('import_get', { p_id: g.dataset.get }), s = atob(f.b64.replace(/\s/g, '')), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); down(f.name, u, f.type); } catch (x) { live(x.message); } g.disabled = false; return; }
      if (!b || b.disabled) return; const a = b.dataset.a;
      if (a === 'x') shut(); else if (a === 'pick') { if (o.kind === 'roster' && !S.crn) { live('اختر الشعبة أولاً.'); $('#fiC').focus(); } else $('#fiF').click(); }
      else if (a === 'drop' || a === 'again') { S.run++; Object.assign(S, { step: 'pick', f: null, buf: null, rows: [], pv: null, err: '', busy: false, ck: {} }); draw(); live(a === 'drop' ? 'أُزيل الملف، ولم يُستورد شيء.' : ''); if (!S.log) history(); const p = $('[data-a=pick]'); if (p) p.focus(); }
      else if (a === 'read') read(); else if (a === 'go') save(false); else if (a === 'ref') save(true); else if (a === 'rep') report();
    });
    dlg.addEventListener('change', (e) => {
      const t = e.target, d = t.dataset;
      if (t.id === 'fiF') { const f = t.files[0]; t.value = ''; if (f) take(f); }
      else if (t.id === 'fiT') S.term = t.value; else if (t.id === 'fiC') { S.crn = t.value; S.log = null; if (S.crn) history(); }
      else if (d.ck) { S.ck[d.ck] = t.checked; draw(); } else if (d.on) { S.rows[d.on - 1].off = !t.checked; preview(); } else if (d.r) { const r = S.rows[d.r - 1]; r[d.f] = d.f === 't' ? yes(t.value) : /^(id|adv|crn|mobile)$/.test(d.f) ? idT(t.value) : clean(t.value); if (d.f === 'd') r.h = ''; r.ed = true; S.ck.ocr = false; preview(); }
    });
    draw(); try { S.ctx = await rpc('import_ctx', { p_kind: o.kind, p_crn: o.crn || null }); S.term = o.term && (S.ctx.terms || []).some((t) => t.id === o.term) ? o.term : S.ctx.term; draw(); $('#fiH').focus(); if (o.kind !== 'roster' || S.crn) history(); } catch (e) { S.err = e.message; draw(); }
  }
  return { open, pdfLines, _t: { fromTables, fromLines, serial, metaOf } };
})();
