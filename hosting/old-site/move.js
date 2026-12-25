/* التحويل من الاستضافة السابقة إلى الرابط الجديد (hosting/old-site/move.js). لا يعمل إلا على 3bdr7man.github.io.
   يُسأل الرابط الجديد أولاً: إن أجاب انتقلت الصفحة بالمسار و?… و#… كما هي (رموز QR وروابط الاستعادة)، وإن تعذر (شبكة تحجبه أو عطل)
   بقيت هذه النسخة تعمل كما كانت. ?stay=1 يبقي هذا التبويب هنا. للرجوع عن التحويل: ON = false ثم إعادة البناء والنشر. */
(() => {
  const ON = true, NEW = 'https://haader-masar.pages.dev';
  if (!ON || location.hostname !== '3bdr7man.github.io') return;
  try { if (/[?&]stay=1\b/.test(location.search)) sessionStorage.setItem('haader.stay', '1'); if (sessionStorage.getItem('haader.stay')) return; } catch (e) { /* يستمر */ }
  const to = NEW + location.pathname + location.search + location.hash, c = new AbortController(), t = setTimeout(() => c.abort(), 4000);
  fetch(NEW + '/haader/version.json?t=' + Date.now(), { cache: 'no-store', credentials: 'omit', signal: c.signal })
    .then((r) => (r.ok ? r.json() : null)).then((v) => { clearTimeout(t); if (v && v.build) location.replace(to); }).catch(() => { /* تبقى النسخة الحالية */ });
})();
