/* منصتا حاضر ومسار: فتح أسرع، وفتح الصفحة عند ضعف الشبكة أو انقطاعها.
   لا تُحفظ هنا أي بيانات: لا طلب إلى الخادم، ولا ما بعد علامة ? في الرابط (رموز QR والاستعادة). ملفات مسار تُحفظ مشفرة كما نُشرت.
   للإيقاف: انشر ملفاً بالاسم نفسه فيه: self.addEventListener('activate', () => self.registration.unregister()) */
const PAGES = 'hm-pages-1', FILES = 'hm-files-1', LAB = 'hm-lab-1', ROOT = new URL('./', self.location).pathname;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('hm-') && ![PAGES, FILES, LAB].includes(k)) await caches.delete(k);
  await self.clients.claim();
})()));
const good = (r) => r && r.status === 200 && r.type === 'basic' && !r.redirected;
const keep = async (name, key, r) => { try { await (await caches.open(name)).put(key, r); } catch (e) { /* المساحة ممتلئة: يعمل دون حفظ */ } };

/* الصفحات: من الشبكة دائماً. والمحفوظة إن انقطعت أو تأخرت 6 ثوانٍ */
async function page(e, key) {
  const net = fetch(e.request).then((r) => { if (good(r)) { const c = r.clone(); e.waitUntil(keep(PAGES, key, c)); } return r; });
  e.waitUntil(net.catch(() => {}));
  const old = await caches.match(key, { cacheName: PAGES }); if (!old) return net;
  return Promise.race([net.then((r) => (r.status >= 500 ? old : r), () => old), new Promise((r) => setTimeout(() => r(old), 6000))]);
}
/* مكتبات ثابتة: المحفوظ فوراً، ويُحدَّث في الخلفية */
async function file(e, key) {
  const old = await caches.match(key, { cacheName: FILES });
  const net = fetch(e.request).then((r) => { if (good(r)) { const c = r.clone(); e.waitUntil(keep(FILES, key, c)); } return r; });
  if (!old) return net; e.waitUntil(net.catch(() => {})); return old;
}
/* محتوى مسار المشفر: اسم الملف يحمل رقم البناء فلا يتغير محتواه. وتُحذف ملفات البناء السابق */
async function lab(e, key) {
  const old = await caches.match(key, { cacheName: LAB }); if (old) return old;
  const r = await fetch(e.request);
  if (good(r)) { const c = r.clone(), b = /-([0-9a-f]{12})\.bin$/.exec(key); e.waitUntil((async () => { const s = await caches.open(LAB); if (b) for (const q of await s.keys()) if (!q.url.includes(b[1])) await s.delete(q); await keep(LAB, key, c); })()); }
  return r;
}
self.addEventListener('fetch', (e) => {
  const q = e.request, u = new URL(q.url);
  if (q.method !== 'GET' || u.origin !== self.location.origin || !u.pathname.startsWith(ROOT) || q.headers.has('range')) return;
  const p = u.pathname.slice(ROOT.length), key = u.origin + u.pathname;
  if (q.mode === 'navigate') { if (/^(masar\/)?(index\.html)?$/.test(p)) e.respondWith(page(e, u.origin + ROOT + (p.startsWith('masar/') ? 'masar/' : ''))); return; }
  if (/^masar\/c\/[^/]+\.bin$/.test(p)) e.respondWith(lab(e, key));
  else if (/^(vendor|icons)\//.test(p)) e.respondWith(file(e, key));
});
