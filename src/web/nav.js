/* ====================================================================
   منصة حاضر على الويب — سجل القائمة الجانبية الموحد
   يعيد ترتيب القائمة في مجموعات حسب طبيعة العمل، بعد أن تضيف كل الوحدات
   روابطها. لا يحذف أي رابط ولا يغيّر أي صلاحية: الرابط الذي لا يعرفه
   السجل يذهب إلى مجموعة «أخرى» فلا يضيع، وأي تكرار يُحذف منه الثاني فقط.
   يُحمَّل آخر الوحدات حتى يرى القائمة كاملة.
   ==================================================================== */
if (document.getElementById('shell')) (() => {
  /* المجموعات بالترتيب المعروض. المجموعة الأولى بلا عنوان (الرئيسية) */
  const GROUPS = [
    ['', ['home', 'inbox', 'find', 'gedit']],
    ['الحضور والغياب', ['roll', 'attdue', 'qr', 'excuses', 'alerts', 'insights', 'dash', 'sync']],
    ['الجدول التدريبي', ['tsched', 'exams']],
    ['طلبات المتدربين', ['svc', 'dreq', 'rein', 'exc']],
    ['المتدربون والشعب', ['roster', 'secadmin', 'taccs', 'pwreq', 'advq']],
    ['الاختبارات والدرجات', ['gdash', 'gresults', 'gsecs', 'gexams', 'gentry', 'gvis', 'greview', 'msync', 'gsched', 'gsync', 'greports', 'glog', 'gcfg']],
    ['الإرشاد والسلوك', ['gdn', 'bdash', 'binbox', 'bviol', 'bcases', 'bpeople', 'bforms', 'breports']],
    ['التقارير والإحصائيات', ['rephub', 'reports', 'notice', 'tcompare']],
    ['إدارة الفصول التدريبية', ['terms', 'termdash', 'termsecs', 'calendar', 'termfind', 'termadmin']],
    ['الإعدادات وإدارة المنصة', ['users', 'seccenter', 'logins', 'org', 'prefs', 'theme', 'ctlops', 'ctlsync', 'taqni', 'log', 'devcenter']],
    ['المساعدة', ['guide', 'perms']],
  ];
  const OTHER = 'أخرى';
  const where = {};
  GROUPS.forEach(([g, keys]) => keys.forEach((k) => { where[k] = g; }));

  function regroup() {
    const seen = new Set(), items = [];
    NAV.forEach(([, list]) => list.forEach((x) => { if (x && x[0] && !seen.has(x[0])) { seen.add(x[0]); items.push(x); } }));
    const byKey = new Map(items.map((x) => [x[0], x]));
    const out = GROUPS.map(([g, keys]) => [g, keys.filter((k) => byKey.has(k)).map((k) => byKey.get(k))]);
    const rest = items.filter((x) => !(x[0] in where));
    if (rest.length) out.push([OTHER, rest]);
    NAV.splice(0, NAV.length, ...out.filter(([g, l]) => l.length || g === ''));
  }

  /* أيقونات للروابط التي لم تكن لها أيقونة */
  Object.assign(HICON, Object.fromEntries(Object.entries({
    dreq: 'M6 3.5h9l4 4V20.5H6zM15 3.5v4h4M9 13.5l2 2 4-4',
    exc: 'M12 21a9 9 0 110-18 9 9 0 010 18zM12 7.5v5.5m0 3v.5',
    roster: 'M9 11a3.4 3.4 0 100-6.8A3.4 3.4 0 009 11zm-6 9a6.6 6.6 0 0112 0M15 8h6M15 12h6M17 16h4',
    advq: 'M10.5 17a6.5 6.5 0 110-13 6.5 6.5 0 010 13zm4.8-1.7L20 20M10.5 8v.2M10.5 10.5V14',
    seccenter: 'M12 3l7.500 3v5.500c0 4.500-3 8-7.500 9.500-4.500-1.500-7.500-5-7.500-9.500V6zM9 12l2.200 2.200L15.500 10',
    pwreq: 'M7 10.5V8a5 5 0 0110 0v2.5M5 10.5h14v10H5zM12 14.5v2.5',
    ctlops: 'M4 5h16v10H4zM8 19h8M12 15v4M7.5 10h2l1.5-2.5 2 5 1.5-2.5h2',
    ctlsync: 'M4 9a8 8 0 0114-3l2 2M20 15a8 8 0 01-14 3l-2-2M20 4v4h-4M4 20v-4h4',
    taqni: 'M9.5 14.5 14.5 9.5M8 11l-2 2a3.5 3.5 0 005 5l2-2M16 13l2-2a3.5 3.5 0 00-5-5l-2 2',
    gvis: 'M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12zm9.5 2.8a2.8 2.8 0 100-5.6 2.8 2.8 0 000 5.6z',
    terms: 'M4 6.5h16v13H4zM4 11h16M8.5 3.5v4M15.5 3.5v4M8 14.5h3M13 14.5h3M8 17h3',
    termadmin: 'M4 6.5h16v6M4 6.5v13h8M4 11h16M8.5 3.5v4M15.5 3.5v4M17.5 20.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM17.5 14v1.5m0 5V22m-3.5-4h1.5m4 0H21',
    termdash: 'M4 20V12m5 8V6m5 14v-9m5 9V4M3 20.5h18',
    termsecs: 'M4 5h16v5H4zM4 14h7v5H4zM14.5 14H20v5h-5.5z',
    termfind: 'M4 5h16v4H4zM5 9v10h7M9.5 12.5h3M16.5 19a3 3 0 100-6 3 3 0 000 6zm2.2-.8L21 20.5',
    msync: 'M4 8h11l-3-3M20 16H9l3 3M4 12h3M17 12h3',
    tcompare: 'M4 20V10m4 10V6m4 14v-6m4 6V8m4 12v-9',
  }).filter(([k]) => !HICON[k])));

  /* مسار التنقل للواجهات الفرعية يتبع أسماء المجموعات الجديدة */
  const crumb = { gsec: 'الاختبارات والدرجات', report: 'التقارير والإحصائيات', weekly: 'التقارير والإحصائيات', rephub: 'التقارير والإحصائيات' };
  Object.entries(crumb).forEach(([k, g]) => { if (HCRUMB[k]) HCRUMB[k][0] = g; });

  regroup();
  /* أي رابط يُضاف بعد التحميل يُرتّب قبل رسم القائمة */
  const base = buildNav;
  buildNav = function () {
    regroup(); const r = base.apply(this, arguments);
    /* واجهتان لا تُفتحان لحساب الاطلاع أصلاً: لا يُعرض رابطهما */
    if (A.me && isViewer()) document.querySelectorAll('#nav a[data-v="svc"], #nav a[data-v="rein"]').forEach((x) => x.remove());
    return r;
  };
  window.HAADER_NAV = { GROUPS, regroup };
})();
