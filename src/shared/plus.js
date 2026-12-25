/* ====================================================================
   مشترك بين حاضر ومسار: التثبيت على الجهاز، وتشغيل ملف الفتح السريع (sw.js).
   لا يعمل على الاستضافة السابقة، ولا داخل إطار (منصة تقني).
   بطاقة التثبيت للجوال فقط، بعد الدخول، ولا تظهر أثناء اختبار. «لاحقاً» تخفيها 30 يوماً.
   ==================================================================== */
window.HM_PLUS = (() => {
  const masar = /\/masar\/(index\.html)?$/.test(location.pathname), ROOT = new URL(masar ? '../' : './', location.href).pathname, KEY = 'hm.install.later';
  const framed = window.top !== window, on = 'serviceWorker' in navigator && !framed && location.hostname !== '3bdr7man.github.io';
  const alone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let ev = null, bar = null, ready = false, done = false;
  if (on) navigator.serviceWorker.register(ROOT + 'sw.js', { scope: ROOT, updateViaCache: 'none' }).catch(() => { /* تعمل المنصة دونه */ });
  const later = () => { try { return Date.now() - (+localStorage.getItem(KEY) || 0) < 2592e6; } catch (e) { return false; } };
  const hide = (keep) => { if (bar) bar.remove(); bar = null; if (keep) { done = true; try { localStorage.setItem(KEY, String(Date.now())); } catch (e) { /* */ } } };
  const can = () => on && !alone() && (!!ev || ios);
  function card(force) {
    if (!can() || bar || !ready || (!force && (done || later() || innerWidth > 860)) || document.body.classList.contains('xm-on')) return;
    const name = masar ? 'مسار' : 'حاضر', b = bar = document.createElement('section');
    b.id = 'hmInstall'; b.dir = 'rtl'; b.lang = 'ar'; b.setAttribute('aria-label', 'تثبيت التطبيق');
    b.innerHTML = `<style>#hmInstall{position:fixed;inset-inline:12px;bottom:calc(84px + env(safe-area-inset-bottom,0px));z-index:60;max-width:440px;margin-inline:auto;display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:14px;border-radius:16px;background:#0a3f3d;color:#fff;font:inherit;font-size:15px;line-height:1.6;box-shadow:0 12px 32px rgba(0,0,0,.28)}#hmInstall img{width:44px;height:44px;border-radius:10px}#hmInstall p{flex:1 1 200px;margin:0}#hmInstall b{display:block}#hmInstall div{display:flex;gap:8px;margin-inline-start:auto}#hmInstall button{min-height:44px;padding:0 16px;border-radius:10px;border:1px solid rgba(255,255,255,.5);background:none;color:#fff;font:inherit;font-weight:600;cursor:pointer}#hmInstall button.p{background:#fff;color:#0a3f3d;border-color:#fff}#hmInstall button:focus-visible{outline:3px solid #89c389;outline-offset:2px}@media print{#hmInstall{display:none}}</style>
      <img src="${ROOT}icons/${masar ? 'masar' : 'haader'}-192.png" alt=""><p><b>ثبّت ${name} على جهازك</b>${ev ? 'يفتح من الشاشة الرئيسية مباشرة.' : 'من زر المشاركة في المتصفح اختر «إضافة إلى الشاشة الرئيسية».'}</p><div>${ev ? '<button type="button" class="p" data-i="1">تثبيت</button>' : ''}<button type="button" data-i="0">${ev ? 'لاحقاً' : 'حسناً'}</button></div>`;
    b.onclick = async (e) => { const t = e.target.closest('[data-i]'); if (!t) return; const go = t.dataset.i === '1' && ev; hide(true); if (go) { const x = ev; ev = null; x.prompt(); } };
    document.body.appendChild(b);
  }
  const hear = () => { addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ev = e; card(); }); addEventListener('appinstalled', () => { ev = null; hide(true); }); };
  hear();
  /* بعد الدخول. و«again» لمسار: كتابة صفحته فوق صفحة الدخول تزيل المستمعات ورابط ملف التطبيق */
  function start(again) {
    if (again) { hear(); if (!document.querySelector('link[rel=manifest]')) { const l = document.createElement('link'); l.rel = 'manifest'; l.href = 'app.webmanifest'; document.head.appendChild(l); } }
    if (again) (function link(n) {   // زر منصة حاضر في الشريط العلوي لمسار
      const bell = document.getElementById('tbBell'); if (!bell) { if (n < 40) setTimeout(link, 250, n + 1); return; } if (document.getElementById('tbHaader')) return;
      const a = document.createElement('a'); a.id = 'tbHaader'; a.className = 'tbi'; a.href = (window.MASAR_WEB && MASAR_WEB.haader) || ROOT; a.title = 'فتح منصة حاضر'; a.setAttribute('aria-label', 'فتح منصة حاضر');
      a.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16v14H4zM4 10h16M8.500 3.500v4M15.500 3.500v4M9 15l2 2 4-4"/></svg>';
      const s = document.createElement('style'); s.textContent = '#tbHaader{display:inline-grid;place-items:center;color:inherit;text-decoration:none}body.xm-on #tbHaader{display:none!important}@media (max-width:760px){#tbHaader{display:none!important}}@media print{#tbHaader{display:none!important}}';
      document.head.appendChild(s); bell.insertAdjacentElement('beforebegin', a);
    })(0);
    if (!ready) { ready = true; setTimeout(card, 6000); }
  }
  return { start, can, install: () => card(true), root: ROOT, get prompt() { return !!ev; } };
})();
