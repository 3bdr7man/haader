"""مسار 3.2.0: استيراد الملفات من إعدادات مسار: التقويم التدريبي، ومرشدو الفصل النشط، ومتدربو الشعبة.

النافذة في docs/fimp.js، والقواعد والصلاحيات في الخادم (supabase/45_import.sql)، وهي نفسها لحاضر لأن القاعدة واحدة.
"""

HELPERS = r"""  // استيراد الملفات: النافذة تُحمَّل عند الحاجة من مجلد المنصتين نفسه
  let fimpP; const fimpLib = () => window.FIMP ? Promise.resolve() : fimpP || (fimpP = new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('../fimp.js', MASAR_WEB.base).href; s.onload = () => ok(); s.onerror = () => { fimpP = null; no(new Error('load')); }; document.head.append(s); }));
  async function fimpOpen(kind, crn) {
    try { await fimpLib(); } catch (e) { return toast('تعذر فتح الاستيراد. تحقق من الاتصال.'); }
    window.FIMP.open({ kind, crn, platform: 'masar', rpc: MASAR_WEB.rpc, back: `.modal.pg:not([hidden]) [data-fi="${kind}"]`, onDone: async () => {
      if (kind === 'calendar') return TERM.events();
      if (kind === 'roster') try { const s = await DB.doc('config/roster').get(); ROSTER = { items: cleanRoster(s.data().items), strict: true, src: 'db', at: '' }; dashboard('settings', 'roster'); } catch (e) { toast('حدّث الصفحة لعرض المتدربين المضافين.'); }
    } });
  }
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-fi]'); if (b) fimpOpen(b.dataset.fi, b.dataset.fi === 'roster' ? (/^\d{5}$/.test(($('.modal.pg:not([hidden]) #sSec') || {}).value || '') ? $('.modal.pg:not([hidden]) #sSec').value : '') : ''); });
"""

# مناسبات التقويم المستوردة تضاف إلى أسابيعها، والتقويم المدمج في مسار باقٍ كما هو
EVENTS = r"""  // مناسبات التقويم المستوردة من ملف: تُضاف إلى أسبوعها، وتعدّل عدد أيام التدريب إن تغيّر اليوم. بلا اتصال يبقى التقويم المدمج
  const events = async () => {
    let L; try { L = await MASAR_WEB.rpc('import_events', {}); } catch (e) { return; }
    for (const k in CALS) for (const w of CALS[k]) { if (!w.ev0) { w.ev0 = w.ev; w.td0 = w.td; } const X = (L || []).filter(x => x.term === k && x.s >= w.s && x.s <= w.e); w.ev = [...new Set([...w.ev0, ...X.map(x => x.e)])]; w.td = Math.max(0, w.td0 + X.reduce((a, x) => a + (x.d || 0), 0)); }
  };
  events();
  return { CAL, CALS, use, events, PLAN, current, serialOf, dateOf, gStr, ymd };
"""

BOX = lambda g, t, p, b: f"""      <div class="dgrp" data-g="{g}">${{ADM ? `<h3>{t} <span class="cnt">لمسؤول المنصة</span></h3><p class="hint-bar">{p}</p><div class="acts" style="justify-content:flex-start">{b}</div>` : ''}}</div>\n"""
TYPES = 'يُقبل PDF وWord وExcel وJPG وPNG. تظهر معاينة قبل الحفظ، ولا يُحذف شيء.'
LOG = """      <div class="dgrp" data-g="log">${ADM ? `<h3>سجل التغييرات"""

P = [
    ("  function lessonsWin(week) {\n", HELPERS + "  function lessonsWin(week) {\n", 1),
    ("  return { CAL, CALS, use, PLAN, current, serialOf, dateOf, gStr, ymd };\n", EVENTS, 1),
    ("[['roster', 'كشف المتدربين'], ...(ADM ? [['acc', 'الحسابات والصلاحيات']] : []),", "[['roster', 'كشف المتدربين'], ...(ADM ? [['cal', 'التقويم التدريبي'], ['guid', 'التوجيه'], ['acc', 'الحسابات والصلاحيات']] : []),", 1),
    (LOG, BOX('cal', 'التقويم التدريبي', 'استورد مناسبات الفصل من ملف، فتظهر في تقويم مسار وتقويم حاضر معاً. ' + TYPES, '<button class="btn" data-fi="calendar">استيراد ملف التقويم</button><button class="btn ghost" onclick="location.hash=\\\'terms\\\'">عرض التقويم</button>'.replace("\\'", "'"))
     + BOX('guid', 'مرشدو الفصل النشط', 'يضيف الملف المتدربين الجدد إلى قاعدة الإرشاد ويحدّث المرشد إن تغيّر. القاعدة واحدة مع حاضر. ' + TYPES, '<button class="btn" data-fi="mentors">استيراد ملف المرشدين</button>') + LOG, 1),
    ('<select id="sSec" aria-label="الشعبة"></select>${ADM ||', '<select id="sSec" aria-label="الشعبة"></select>${ADM || (ACC && ACC.role === \'trainer\') ? \'<button class="btn" data-fi="roster">📥 استيراد متدربي شعبة من ملف</button>\' : \'\'}${ADM ||', 1),
    ("navStaff() ? ['roster', 'acc', 'exam',", "navStaff() ? ['roster', ...(isAdm() ? ['cal', 'guid'] : []), 'acc', 'exam',", 1),
    ("const TAB_IC = { roster: 'users',", "const TAB_IC = { roster: 'users', cal: 'calendar-days', guid: 'compass',", 1),
    ("const T = { roster: 'كشف المتدربين', acc:", "const T = { roster: 'كشف المتدربين', cal: 'التقويم التدريبي', guid: 'التوجيه', acc:", 1),
]

CSS = ""

CHANGES = [
    {'title': 'استيراد متدربي الشعبة من ملف', 'desc': 'من الإعدادات ← كشف المتدربين، لمدرب الشعبة ومسؤول المنصة، بمعاينة قبل الحفظ. ما يُضاف يظهر في حاضر أيضاً.', 'sec': 'الإعدادات', 'type': 'new', 'why': 'إدخال البيانات من الملفات بدل كتابتها يدوياً.', 'files': 'src/masar/fimport.py'},
    {'title': 'استيراد التقويم والمرشدين من ملف', 'desc': 'تبويبان جديدان في الإعدادات لمسؤول المنصة: التقويم التدريبي، والتوجيه.', 'sec': 'الإعدادات', 'type': 'new', 'why': 'إدخال البيانات من الملفات بدل كتابتها يدوياً.', 'files': 'src/masar/fimport.py'},
]
RELEASE = {'v': '3.2.0', 'name': 'استيراد الملفات', 'g': '2026-12-26', 'state': 'live', 'note': 'ملفات التقويم والمرشدين ومتدربي الشعبة، بمعاينة وسجل. لا تغيير في النتائج أو الاختبارات.'}
