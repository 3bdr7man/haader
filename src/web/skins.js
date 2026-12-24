/* ====================================================================
   سمات الألوان: السمات المبنية على الشعار الجديد، ووصف كل سمة ومعاينتها.
   قيم الألوان في src/web/skins.css. يُحمَّل بعد theme-v2.js.
   ==================================================================== */
if (document.getElementById('shell')) (() => {
  const root = document.documentElement, KEY = 'haader.skin';
  /* [المفتاح، الاسم، [القائمة، الرئيسي، المميّز، الخلفية]، الوصف] */
  SKINS.unshift(
    ['leaf', 'ألوان الشعار الجديد', ['#0A3F3D', '#0B7E79', '#89C389', '#F4F8F6'], 'فيروزي الأوراق وأخضرها على خلفية هادئة. النسق الأساسي للمنصة.'],
    ['calm', 'أزرق هادئ', ['#1F3B4A', '#3B6B82', '#89C389', '#F4F6F9'], 'أزرق رمادي من الشعار، مريح للجداول الطويلة والعمل المتواصل.'],
    ['contrast', 'تباين عالٍ', ['#00211F', '#00524E', '#FFD66B', '#FFFFFF'], 'نصوص وحدود أوضح، للعرض على الشاشة الكبيرة ولضعف النظر.']);
  const DESC = {
    haader: 'أزرق المؤسسة مع الأخضر للإنجاز.', navy: 'كحلي رسمي مع لمسة فيروزية.', tvtc: 'فيروزي شعار المؤسسة على خلفية رمادية.',
    oasis: 'فيروزي داكن مع ذهبي.', vision: 'أخضر داكن مع ذهبي.', steel: 'رمادي مزرق مع برتقالي.', sand: 'بني دافئ مع رملي.',
  };
  SKINS.forEach((s) => { if (s[0] === 'tvtc') s[1] = 'ألوان شعار المؤسسة'; });
  const known = (k) => SKINS.some((s) => s[0] === k);

  /* آخر سمة عُرفت في هذا المتصفح: لشاشة الدخول قبل وصول الإعدادات */
  const last = () => { try { const k = localStorage.getItem(KEY); return known(k) ? k : ''; } catch (e) { return ''; } };
  const settings = () => (A.raw && A.raw.meta && A.raw.meta.settings) || null;
  const paintBar = () => { const m = document.querySelector('meta[name="theme-color"]'), c = getComputedStyle(root).getPropertyValue('--nav').trim(); if (m && c) m.content = c; };
  const base = applySkin;
  applySkin = function () {
    const s = settings(), r = base.apply(this, arguments);
    if (root.getAttribute('data-look') === 'v3') {
      if (!s && !A.skinPreview && last()) root.setAttribute('data-skin', last());
      else if (s && !A.skinPreview) { try { localStorage.setItem(KEY, root.getAttribute('data-skin')); } catch (e) { /* للعرض فقط */ } }
    }
    paintBar();
    return r;
  };
  /* بوابة المتدرب: إعداداتها تصل مع بياناته لا مع A.raw */
  window.HAADER_SKIN = { portal(meta) { const k = (meta && meta.settings && meta.settings.skin3) || 'leaf'; if (root.getAttribute('data-look') !== 'v3' || !known(k)) return; root.setAttribute('data-skin', k); try { localStorage.setItem(KEY, k); } catch (e) { /* للعرض فقط */ } paintBar(); } };

  /* صفحة «سمات الألوان»: معاينة مصغرة ووصف لكل خيار */
  const prev = VIEWS.theme;
  VIEWS.theme = function () {
    const box = document.createElement('div'); box.innerHTML = prev.apply(this, arguments);
    box.querySelectorAll('.skin').forEach((b) => {
      const s = SKINS.find((x) => x[0] === b.dataset.v), sw = b.querySelector('.sw'), nm = b.querySelector('.row b'); if (!s || !sw || !nm) return;
      const [n, p, a, bg] = s[2];
      sw.className = 'sw skp'; sw.setAttribute('aria-hidden', 'true'); sw.setAttribute('style', `--pn:${n};--pp:${p};--pa:${a};--pb:${bg || '#F5F6F7'};--ps:#fff`); sw.innerHTML = '<i></i><i></i><i></i><i></i><i></i>';
      nm.textContent = s[1];
      const d = document.createElement('span'); d.className = 'skd'; d.textContent = s[3] || DESC[s[0]] || ''; b.appendChild(d);
    });
    return box.innerHTML;
  };
  try { applySkin(); } catch (e) { /* قبل تحميل البيانات */ }
})();
