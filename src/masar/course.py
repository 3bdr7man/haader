"""مسار 3.3.0: تنظيم مقرر «توجيه وتحويل» بأسابيع التوصيف.

القائمة الجديدة للمتدرب، ودرجات اللابات، والمتأخر، وشرح اللاب، و«اختبر نفسك». الشيفرة في course.js والتنسيق في course.css.
لا أسئلة ولا إجابات ولا شرح هنا: المستودع عام، والمحتوى في قاعدة المنصة (xap/st_draft مسودة، config/stq المعتمد).
"""
import os, pathlib

H = pathlib.Path(__file__).resolve().parent
JS = (H / 'course.js').read_text(encoding='utf8')
if os.environ.get('MASAR_LATE_FROM'): JS = JS.replace("'2027-01-17T00:00:00+03:00'", repr(os.environ['MASAR_LATE_FROM']))   # للاختبار المحلي وحده: يقدّم بداية التنبيه
CSS = (H / 'course.css').read_text(encoding='utf8')

# مفتاح ثابت لكل موضوع واسمه العربي، فتتبع الأسئلة والمراجعات الموضوع لا رقم الأسبوع
PLAN_KEYS = r"""
  const KEYS = { 'Review — مراجعة': ['review', 'مراجعة أساسيات الشبكات'], 'Introduction to the course and grading system': ['intro', 'التعريف بالمقرر والتقييم'], 'Introduction to the VLAN': ['vlan', 'مفهوم VLAN وإنشاؤها'], 'Addressing network': ['ip', 'عناوين IPv4 وتقسيم الشبكات'], 'Configuring Basic switch Settings': ['switch', 'إعدادات المحول الأساسية'], 'VLAN Routing': ['ros', 'التوجيه بين شبكات VLAN'], 'اختبار عملي + نظري (1)': ['t1', 'الاختبار الأول، عملي ونظري'], 'VLAN Mapping': ['vmap', 'Native VLAN وتشخيص الأعطال'], 'Configuring Basic Router Settings with IOS CLI': ['router', 'إعدادات الراوتر الأساسية'], 'Static Routing (exit interface)': ['stexit', 'التوجيه الثابت بواجهة الخروج'], 'Static routing (next hop address & default Routing)': ['stnh', 'القفزة التالية والمسار الافتراضي'], 'Difference between static and dynamic routing': ['sdr', 'مقارنة التوجيه الثابت والديناميكي'], 'اختبار عملي + نظري (2)': ['t2', 'الاختبار الثاني، عملي ونظري'], 'Routing addressing': ['addr', 'خطة عنونة لعدة راوترات'], 'Dynamic Routing (Configuring Basic EIGRP)': ['eigrp', 'أساسيات EIGRP'], 'Dynamic Routing (Configuring Basic RIPv2)': ['rip', 'أساسيات RIPv2'], 'Final Exam': ['fin', 'الاختبار النهائي'] };
  PLAN.forEach(p => { [p.key, p.ar] = KEYS[p.topic] || ['', p.topic]; });
  // الترتيب لكل فصل: ما في PLAN أعلاه دُرّس فعلًا في 1448-1، وما بعده على ترتيب التوصيف (العنونة 13 والاختبار الثاني 14)
  const TAUGHT = { '1448-1': PLAN.map(p => ({ ...p })) };
  const SYL = PLAN.map(p => ({ ...p })); { const a = SYL.findIndex(p => p.key === 't2'), b = SYL.findIndex(p => p.key === 'addr'); if (a < b) { const A = SYL[a], B = SYL[b]; SYL[a] = { ...B, w: A.w }; SYL[b] = { ...A, w: B.w }; } }
"""

P = [
    # ---- الخطة والتقويم لكل فصل ----
    ("].map(([w, topic, h, obj, ev, deg, labs]) => ({ w, topic, h, obj, ev, deg, labs }));\n",
     "].map(([w, topic, h, obj, ev, deg, labs]) => ({ w, topic, h, obj, ev, deg, labs }));" + PLAN_KEYS, 1),
    ("  const use = id => { if (CALS[id]) CAL.splice(0, CAL.length, ...CALS[id]); };\n",
     "  let KNOWN = true; const NAMES = CALS['1448-2'].filter(c => /^الأسبوع/.test(c.name)).map(c => c.name);\n"
     "  // فصل بلا تقويم مدخل: أسابيعه متتالية من تاريخ بدايته. وبلا تاريخ بداية لا مواعيد له، فلا يُحسب فيه متأخر\n"
     "  const auto = t => { const s = Math.floor(Date.parse(t.starts + 'T00:00:00Z') / 864e5) + 25569, e = t.ends ? Math.floor(Date.parse(t.ends + 'T00:00:00Z') / 864e5) + 25569 : s + 19 * 7, s0 = s - new Date((s - 25569) * 864e5).getUTCDay(), hj = x => { try { return new Intl.DateTimeFormat('en-GB-u-ca-islamic-umalqura', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date((x - 25569) * 864e5)).replace(/[^\\d/]/g, ''); } catch (z) { return ''; } }; return NAMES.map((name, i) => ({ i, name, s: s0 + i * 7, e: s0 + i * 7 + 6, hs: hj(s0 + i * 7), he: hj(s0 + i * 7 + 6), td: i < 17 ? 5 : 0, ev: i < 17 ? [] : ['الاختبارات النهائية'], short: name.replace(/^الأسبوع /, '') })).filter(w => w.s <= e); };\n"
     "  const use = (id, t) => { PLAN.splice(0, PLAN.length, ...(TAUGHT[id] || SYL).map(p => ({ ...p }))); if (!CALS[id] && t && t.starts) CALS[id] = auto(t); KNOWN = !!CALS[id]; if (KNOWN) CAL.splice(0, CAL.length, ...CALS[id]); };\n", 1),
    ("return { CAL, CALS, use, events, PLAN, current,", "return { CAL, CALS, use, known: () => KNOWN, events, PLAN, current,", 1),
    ("TERM.use(TT.v); };", "TERM.use(TT.v, TT.items.find(t => t.id === TT.v)); WQ.sync(); };", 1),
    ("return c.state === 'in' && TERM.PLAN.some(", "return TERM.known() && c.state === 'in' && TERM.PLAN.some(", 1),
    # الاختبار الأسبوعي يتبع موضوعه حين يتغير أسبوعه
    ("  const TRIES = 2;\n", "  const TRIES = 2;\n  const B0 = { addr: B['الرابع عشر'], eigrp: B['الخامس عشر'] };\n"
     "  const sync = () => { for (const k in B) delete B[k]; TERM.PLAN.forEach((p, i) => { if (B0[p.key]) B[p.w] = { ...B0[p.key], title: B0[p.key].title.replace(/^الأسبوع \\d+/, 'الأسبوع ' + (i + 1)) }; }); };\n", 1),
    ("return { B, TRIES, list, open, forStudent };", "return { B, TRIES, sync, list, open, forStudent };", 1),
    # الدروس والمواعيد وإعداد الواجبات لكل فصل وثيقته، فلا تنتقل مواعيد فصل إلى غيره
    ("const own = p => p === 'config/roster' && ttOther() ? 'config/roster_' + TT.v : p;",
     "const own = p => p === 'config/roster' && ttOther() ? 'config/roster_' + TT.v : TT.v !== T1 && /^config\\/(lessons|deadlines|hw)$/.test(p) ? p + '_' + TT.v : p;", 1),
    ("(ttFut() && (p === 'config/roster' || p === 'config/xams'));", "(ttFut() && /^config\\/(roster|xams|lessons|deadlines|hw)$/.test(p));", 1),
    # ---- تقدم المراجعة ----
    ("z.badges = m.badges || z.badges; }); }", "z.badges = m.badges || z.badges; if (m.st) { z.st = z.st || {}; for (const k of Object.keys(m.st)) { const o = z.st[k]; if (o) Object.assign(o, m.st[k], { q: Object.assign(o.q || {}, m.st[k].q) }); else z.st[k] = m.st[k]; } } }); }", 1),
    ("return { wq: wqSummary(), name:", "return { wq: wqSummary(), st: cxSum(), name:", 1),
    ("    REMOTE_CHECKED = true; setSync();\n", "    REMOTE_CHECKED = true; setSync(); cxLoad();\n", 1),
    # ---- القائمة والمسارات ----
    ("    lessons: { t: 'دروس المقرر', can: () => navVis('lsnBtn'), open: () => lessonsWin() },\n",
     "    lessons: { t: 'دروس الأسابيع', can: () => navVis('lsnBtn'), open: () => lessonsWin() },\n"
     "    mygrades: { t: 'درجات اللابات', can: () => cxTrainee(), open: t => cxGrades(t || 'all'), tabs: () => ['all', 'todo', 'late', 'done'] },\n"
     "    selftest: { t: 'اختبر نفسك', can: () => !!S.student, open: t => cxSelf(t), tabs: () => cxTrainee() ? ['list', ...new Set(CX.qs.map(q => q.k.replace(':', '_')))] : ['prog', 'rev'] },\n", 1),
    ("    report: { t: 'تقرير الإنجاز',", "    report: { t: 'التقدم وتقرير الإنجاز',", 1),
    ("      if (R.tabs && R.tabs().includes(rest)) return", "      if (id === 'mygrades' && R.tabs().includes(rest)) return { k: 'open', id: h, fn: () => cxGrades(rest) };\n      if (id === 'selftest' && rest !== 'list' && cxTrainee() && R.tabs().includes(rest)) return { k: 'open', id: h, fn: () => cxRun(rest.replace('_', ':')) };\n      if (R.tabs && R.tabs().includes(rest)) return", 1),
    ("const now = navSecNow(); let g = null;", "const now = navSecNow(); let g = null; const own = cxTrainee();", 1),
    ("return it0('home', 'house', 'الرئيسية') + it0('lab', 'network', 'التجارب والمعمل') + navItems().map(x =>",
     "return it0('home', 'house', 'الرئيسية') + (own ? cxNavHtml(now, it0) : it0('lab', 'network', 'التجارب والمعمل')) + navItems().filter(x => !own || !['lessons', 'report'].includes(x.r)).map(x => own && x.r === 'exams' ? { ...x, g: '' } : own && !['النظام', ''].includes(x.g) ? { ...x, g: 'المزيد' } : x).map(x =>", 1),
    ("if (ROUTES.health.can()) out.push(", "if (navStaff() && ROUTES.selftest.can()) out.splice(Math.max(1, out.findIndex(x => x.r === 'lessons') + 1), 0, { k: 'r:selftest', lu: 'circle-help', ic: '', tx: 'اختبر نفسك', r: 'selftest', g: (out.find(x => x.r === 'lessons') || {}).g || 'التعلّم', cls: '' });\n    if (ROUTES.health.can()) out.push(", 1),
    ("const NAV_LBL = { dashBtn: 'لوحة المتابعة',", "const NAV_LBL = { lsnBtn: 'دروس الأسابيع', dashBtn: 'لوحة المتابعة',", 1),
    ("lsnBtn').onclick = lessonsWin;", "lsnBtn').onclick = () => lessonsWin();", 1),
    # ---- الرئيسية ----
    ("l = cur.lab, sc = l ? labScore(l) : null, lv = level(t.xp);", "l = cxHero(), sc = l ? labScore(l) : null, lv = level(t.xp);", 1),
    ('<button type="button" class="btn big" data-hk="lab:go">', '<button type="button" class="btn big" data-go="lab-${l.id}">', 1),
    ("      html = `${l ? `<section class=\"cont\">", "      html = `${cxLateCard()}${l ? `<section class=\"cont\">", 1),
    ("[['network', 'كل التجارب', '@lab'], ['book-open', 'دروس المقرر', 'lessons'], ['clipboard-list', 'الاختبارات', 'exams', navVis('xmBtn')], ['calendar-check', 'الاختبار الأسبوعي', 'weekly', navVis('wqBtn')],",
     "[['book-open', 'دروس الأسابيع', 'lessons'], ['network', 'التجارب واللابات', '@lab'], ['graduation-cap', 'درجات اللابات', 'mygrades'], ['circle-help', 'اختبر نفسك', 'selftest'], ['clipboard-list', 'الاختبارات', 'exams', navVis('xmBtn')],", 1),
    ("['file-text', 'تقرير الإنجاز', 'report']]", "['chart-line', 'التقدم', 'report']]", 1),
    ("kpi('graduation-cap', `<span class=\"ltr\">${g2(gr.total)}</span><small class=\"of\">/20</small>`, 'درجة المعمل', 'تُحسب من مهامك وأسئلتك', 'report',",
     "kpi('graduation-cap', `<span class=\"ltr\">${g2(gr.total)}</span><small class=\"of\">/20</small>`, 'درجة المعمل', 'تُحسب من مهامك وأسئلتك', 'mygrades',", 1),
    ("`<p class=\"wkt ltr\">${esc(x.title)}</p>${x.obj ?", "`<p class=\"wkt\">${esc((TERM.PLAN.find(p => p.w === x.week) || {}).ar || '')}</p><p class=\"hint-bar ltr\">${esc(x.title)}</p>${x.obj ?", 1),
    # ---- قائمة التجارب ----
    ("SIDEV = localStorage.getItem('srwe-sidev') === 'week' ? 'week' : 'mod';", "SIDEV = localStorage.getItem('srwe-sidev') === 'mod' ? 'mod' : 'week';", 1),
    ("let SIDEV = 'mod';", "let SIDEV = 'week';", 1),
    ("<h3>غير مرتبطة بدرس في توصيف المقرر</h3>", "<h3>تجارب إضافية خارج أسابيع التوصيف</h3>", 1),
    ("<div class=\"wktopic ltr\">${esc(ls.map(x => x.title).join(' · '))}</div>", "<div class=\"wktopic\">${esc(p.ar)}</div>", 1),
    # حالة اللاب بجوار اسمه في القائمة
    (" ${wkChips(l)}</span><span class=\"ttl\">${esc(shortTitle(l))}</span></span></button>`; };", " ${SIDEV === 'week' ? cxLabTag(l) : wkChips(l)}</span><span class=\"ttl\">${esc(shortTitle(l))}</span></span></button>`; };", 1),
    # ---- ورقة اللاب ----
    ("      ${lessonBox(lab)}\n", "      ${lessonBox(lab)}\n      ${cxLabBox(lab)}\n", 1),
    ("    if ($('#playIntro')) $('#playIntro').onclick = () => playScene(cur.lab);\n", "    if ($('#playIntro')) $('#playIntro').onclick = () => playScene(cur.lab);\n    $$('.cxguide [data-go]', sh).forEach(b => b.onclick = () => goHash(b.dataset.go));\n", 1),
    # ---- صفحة دروس الأسابيع ----
    ("<h2 id=\"lsnH\">📚 دروس المقرر</h2>", "<h2 id=\"lsnH\">دروس الأسابيع</h2>", 1),
    ("الأسبوع الحالي حسب التقويم التدريبي: <b>${esc(TERM.current().w.name)}</b></p>\n", "${TERM.known() ? `الأسبوع الحالي حسب التقويم التدريبي: <b>${esc(TERM.current().w.name)}</b>` : 'لم يُدخل تقويم هذا الفصل بعد، فلا مواعيد للأسابيع.'}</p>${cxStrip()}\n", 1),
    ("${esc(cal.he)} هـ</span>` : ''}</h3>${g.items.map(", "${esc(cal.he)} هـ</span>` : ''}</h3>${g.w ? cxWkHead(g.w) : ''}${g.items.map(", 1),
    ("🧪 ${esc(lab.code)} ${esc(shortTitle(lab))}</button>`", "🧪 ${esc(lab.code)} ${esc(shortTitle(lab))} ${cxLabTag(lab)}</button>`", 1),
    ("    return out.join('');\n  }\n  // الرابطان القديمان", "    return out.join('') + cxWkSelf(w);\n  }\n  // الرابطان القديمان", 1),
    ("    pageIn(m, { id: 'lessons', t: 'دروس المقرر', x: '#lsnX' });", "    pageIn(m, { id: 'lessons', t: 'دروس الأسابيع', x: '#lsnX' });", 1),
    ("    m.addEventListener('click', e => { const q = e.target.closest('[data-wq]'),",
     "    m.addEventListener('click', e => { const w = e.target.closest('[data-cxw]'), g = e.target.closest('.wka [data-go]'); if (g) return goHash(g.dataset.go); if (w) { const s = $$('.lsw', m).find(x => x.dataset.lw === w.dataset.cxw); if (s) { s.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); s.focus({ preventScroll: true }); } } });\n"
     "    m.addEventListener('click', e => { const q = e.target.closest('[data-wq]'),", 1),
    # ---- التقدم ----
    ("    pageIn(m, { id: 'report', t: 'تقرير الإنجاز', x: '#rX' });", "    pageIn(m, { id: 'report', t: 'التقدم وتقرير الإنجاز', x: '#rX' });", 1),
    ("<h2>تقرير الإنجاز</h2>\n      <div class=\"eyebrow\">${esc(S.student.name)} · <span", "<h2>التقدم وتقرير الإنجاز</h2>${cxTrainee() ? cxProg() : ''}\n      <div class=\"eyebrow\">${esc(S.student.name)} · <span", 1),
    # أيقونات Lucide الناقصة
    ("  const LU = {", "  const LU = {\"target\":\"<circle cx=\\\"12\\\" cy=\\\"12\\\" r=\\\"10\\\"/><circle cx=\\\"12\\\" cy=\\\"12\\\" r=\\\"6\\\"/><circle cx=\\\"12\\\" cy=\\\"12\\\" r=\\\"2\\\"/>\",\"terminal\":\"<polyline points=\\\"4 17 10 11 4 5\\\"/><line x1=\\\"12\\\" x2=\\\"20\\\" y1=\\\"19\\\" y2=\\\"19\\\"/>\",\"arrow-left\":\"<path d=\\\"m12 19-7-7 7-7\\\"/><path d=\\\"M19 12H5\\\"/>\",", 1),
    ("  // ---------- الصفحة الرئيسية ----------\n  const HOME =", JS + "  // ---------- الصفحة الرئيسية ----------\n  const HOME =", 1),
]

CHANGES = [
    {'title': 'المقرر بالأسابيع', 'desc': 'قائمة جديدة للمتدرب: دروس الأسابيع، والتجارب واللابات، ودرجات اللابات، و«اختبر نفسك»، والتقدم. وقائمة التجارب مرتبة بأسابيع التوصيف.', 'sec': 'الهيكل والتنقل', 'type': 'nav', 'why': 'وصول المتدرب إلى محتوى أسبوعه بسهولة.', 'files': 'src/masar/course.py'},
    {'title': 'درجات اللابات والمتأخر', 'desc': 'صفحة لكل لاب بدرجته وأسبوعه وإكماله وإتقانه ومحاولاته، وتنبيه بالمتأخر حسب تقويم الفصل النشط، يبدأ من الفصل الثاني 1448. لم تتغير أي درجة ولا طريقة حسابها.', 'sec': 'النتائج والتقارير', 'type': 'feat', 'why': 'توضيح الفرق بين الدرجة والإكمال والإتقان.', 'files': 'src/masar/course.js'},
    {'title': 'شرح اللاب و«اختبر نفسك»', 'desc': 'شرح مبسط داخل كل لاب، وأسئلة مراجعة بتلميحات وشرح لا تدخل في الدرجات، ويعتمدها مسؤول المنصة قبل نشرها.', 'sec': 'الدروس والواجبات', 'type': 'feat', 'why': 'دعم المبتدئ ومعيار إتقان تعليمي.', 'files': 'src/masar/course.js'},
    {'title': 'خطة ومواعيد لكل فصل', 'desc': 'ترتيب الأسابيع والدروس والمواعيد وإعداد الواجبات مستقلة لكل فصل، فلا تنتقل مواعيد فصل إلى غيره.', 'sec': 'الدروس والواجبات', 'type': 'tech', 'why': 'استخدام التنظيم نفسه في الفصول القادمة.', 'files': 'src/masar/course.py'},
]
RELEASE = {'v': '3.3.0', 'name': 'المقرر بالأسابيع', 'g': '2026-12-26', 'state': 'live', 'note': 'تنظيم مقرر التوجيه والتحويل بأسابيع التوصيف، ودرجات اللابات، والتنبيه بالمتأخر، و«اختبر نفسك». لا تغيير في الدرجات ولا الصلاحيات.'}
