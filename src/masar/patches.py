"""إصلاحات مسار فوق نسخته 3.0.0. كل بند: (الأصل، البديل، عدد المرات). لا تدخل هنا أسئلة ولا إجابات: المستودع عام."""
import re

P = [
    # «يحتاجون دعمًا» لا يشمل من لم يبدأ
    ("low = G.filter(x => x.g < 5).length;", "low = G.filter(x => x.r && x.g < 5).length, idle = R0.length - beg;", 1),
    ("kpi('life-buoy', v(low), 'يحتاجون دعمًا', 'درجتهم أقل من 5'", "kpi('life-buoy', v(low), 'يحتاجون دعمًا', HOME.rows ? `بدأوا ودرجتهم أقل من 5${idle ? ` · ${idle} لم يبدؤوا` : ''}` : 'بدأوا ودرجتهم أقل من 5'", 1),
    ("return !r || gr.get(r.sid) < 5; });", "return !!r && gr.get(r.sid) < 5; });\n      const idle = roster.filter(x => !R.some(y => hid(String(y.sid)) === x[0]));", 1),
    ("<small>بدأوا العمل</small></div><div><b style=\"color:var(--ok)\">${activeW.size}", "<small>بدأوا العمل</small></div><div><b>${idle.length}</b><small>لم يبدؤوا بعد</small></div><div><b style=\"color:var(--ok)\">${activeW.size}", 1),
    ("<small>يحتاجون دعمًا (أقل من 5)</small>", "<small>يحتاجون دعمًا (بدأوا ودرجتهم أقل من 5)</small>", 1),
    # حالة الاتصال حسب الدور
    ("s.textContent = remoteOn && !err ? 'متزامن مع المدرب' : 'محفوظ في جهازك'; s.title = remoteOn && !err ? 'نتائجك تصل إلى لوحة المدرب تلقائيًا.' : 'النتائج محفوظة في هذا المتصفح فقط. نزّل التقرير وسلّمه للمدرب.';",
     "const stf = !!(S.student && S.student.trainer), up = remoteOn && !err; s.textContent = stf ? (up ? 'متصل بالخادم' : 'غير متصل بالخادم') : up ? 'متزامن مع المدرب' : 'محفوظ في جهازك'; s.title = stf ? (up ? 'نتائج المتدربين تُقرأ من الخادم مباشرة.' : 'تعذر الاتصال بالخادم. حدّث الصفحة وأعد المحاولة.') : up ? 'نتائجك تصل إلى لوحة المدرب تلقائيًا.' : 'النتائج محفوظة في هذا المتصفح فقط. نزّل التقرير وسلّمه للمدرب.';", 1),
    # أزرار التحكم حسب حالة الاختبار: المنتهي أو المغلق بلا متدرب يؤديه لا يُوقف ولا يُمدد
    ("${s[0] === 'paused' ? '<button class=\"btn\" data-xg=\"resumeAll\">▶ استئناف للجميع</button>' : '<button class=\"btn ghost\" data-xg=\"pauseAll\">⏸ إيقاف مؤقت للجميع</button>'}<button class=\"btn ghost\" data-xg=\"extAll\">⏱ تمديد للجميع</button><button class=\"btn ghost\" data-xg=\"extSec\">⏱ تمديد لشعبة</button>${ex.closed ? '<button class=\"btn ghost\" data-xg=\"reopen\">🔓 إعادة فتح</button>'",
     "${xOver ? '<span class=\"hint-bar\">انتهى الاختبار ولا أحد يؤديه الآن.</span>' : `${s[0] === 'paused' ? '<button class=\"btn\" data-xg=\"resumeAll\">▶ استئناف للجميع</button>' : '<button class=\"btn ghost\" data-xg=\"pauseAll\">⏸ إيقاف مؤقت للجميع</button>'}<button class=\"btn ghost\" data-xg=\"extAll\">⏱ تمديد للجميع</button><button class=\"btn ghost\" data-xg=\"extSec\">⏱ تمديد لشعبة</button>`}${ex.closed || xOver ? '<button class=\"btn ghost\" data-xg=\"reopen\">🔓 إعادة فتح</button>'", 1),
    ("const winL = Date.parse(ex.to) - now,", "const xOver = !runs.length && (!!ex.closed || Date.parse(ex.to) < now); const winL = Date.parse(ex.to) - now,", 1),
    # القائمة الجانبية: اختيار المستخدم يثبت في كل الصفحات
    ("try { v = localStorage.getItem(RAIL(k)); } catch (e) { } const on = v == null ? innerWidth < (k === 'lab' ? 1700 : k === 'sub' ? 1500 : 0) : v === '1';",
     "try { v = localStorage.getItem(RAIL('all')); } catch (e) { } const on = v == null ? innerWidth < (k === 'lab' ? 1360 : k === 'sub' ? 1240 : 0) : v === '1';", 1),
    ("localStorage.setItem(RAIL(railKey()), on ? '1' : '0');", "localStorage.setItem(RAIL('all'), on ? '1' : '0');", 1),
    # التاريخان معًا
    ("const day = D.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' });", "const day = D.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' }) + ' · ' + xHij(D, 1);", 1),
    ("  const xFmtDl = s => s ? s.replace('T', ' ') : '—';\n",
     "  const xFmtDl = s => s ? s.replace('T', ' ') : '—';\n"
     "  const xHij = (d, long) => { try { const p = Object.fromEntries(new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', { timeZone: 'Asia/Riyadh', day: 'numeric', month: long ? 'long' : 'numeric', year: 'numeric' }).formatToParts(d instanceof Date ? d : new Date(d)).map(x => [x.type, x.value])); return long ? `${p.day} ${p.month} ${p.year}هـ` : `${p.day}/${p.month}/${p.year}هـ`; } catch (e) { return ''; } };\n"
     "  const xDlH = s => { const h = s && Number.isFinite(Date.parse(s)) ? xHij(s) : ''; return h ? ` <small class=\"nowrap\">(${h})</small>` : ''; };   // التاريخ الهجري بجوار الموعد\n", 1),
    ("${esc(xFmtDl(ex.from))} → ${esc(xFmtDl(ex.to))}</span>", "${esc(xFmtDl(ex.from))} → ${esc(xFmtDl(ex.to))}</span>${xDlH(ex.to)}", 1),
    ("xmFrom(ex, S.student.sec) : ex.from))}</b> إلى <b class=\"ltr\">${esc(xFmtDl(ex.to))}</b>", "xmFrom(ex, S.student.sec) : ex.from))}</b>${xDlH(S.student && !S.student.trainer ? xmFrom(ex, S.student.sec) : ex.from)} إلى <b class=\"ltr\">${esc(xFmtDl(ex.to))}</b>${xDlH(ex.to)}", 1),
    # أسماء للأزرار والحقول يقرؤها قارئ الشاشة
    ('id="tbFind" aria-haspopup="dialog">', 'id="tbFind" aria-haspopup="dialog" aria-label="بحث: صفحة أو تجربة أو متدرب">', 1),
    ('xSecSel = (id, v) => `<select id="${id}">', 'xSecSel = (id, v) => `<select id="${id}" aria-label="الشعبة">', 1),
    ('<select id="sSec">', '<select id="sSec" aria-label="الشعبة">', 1),
    ('<select id="exN">', '<select id="exN" aria-label="عدد الأعطال">', 1),
    ('data-gk="${md.k}"', 'data-gk="${md.k}" aria-label="درجة ${esc(md.title)}"', 1),
    ('<select class="hwVis">', '<select class="hwVis" aria-label="ظهور الواجب ${esc(l.code)}">', 1),
    ('class="ltr hwF"', 'class="ltr hwF" aria-label="متاح من: ${esc(l.code)}"', 1),
    ('class="ltr hwD"', 'class="ltr hwD" aria-label="موعد التسليم: ${esc(l.code)}"', 1),
    ('class="ltr hwC"', 'class="ltr hwC" aria-label="الإغلاق النهائي: ${esc(l.code)}"', 1),
    ('class="ltr hwM"', 'class="ltr hwM" aria-label="المدة بالدقائق: ${esc(l.code)}"', 1),
    ('class="hwG" ${c.g', 'class="hwG" aria-label="يدخل في الدرجة: ${esc(l.code)}" ${c.g', 1),
    ('class="ltr dlIn" data-l="${l.id}"', 'class="ltr dlIn" data-l="${l.id}" aria-label="موعد ${esc(l.code)}"', 1),
    ('<select id="wN">', '<select id="wN" aria-label="عدد الأعطال">', 1),
    ('<select id="dlMode">', '<select id="dlMode" aria-label="بعد انتهاء الموعد">', 1),
    ('<select id="lgA">', '<select id="lgA" aria-label="نوع الإجراء">', 1),
    ('<select id="lgW">', '<select id="lgW" aria-label="المنفّذ">', 1),
]

CSS = """
/* ---------- 3.0.1 ---------- */
.top .ttp select { max-width: 300px; text-overflow: ellipsis; } @media (max-width: 1240px) { .top .ttp select { max-width: 210px; } }
small { font-size: max(12px, .84em); }
@media (min-width: 1100px) { #mini { bottom: calc(44px + env(safe-area-inset-bottom, 0px)); } body:has(#mini) .side { padding-bottom: 230px; } }
"""
KEEP = re.compile(r'\.(dev|link|pkt|lge|dot)\b')   # نص داخل رسم الشبكة: يتبع مقياس الرسم

CHANGES = [
    {'title': 'مؤشرات أوضح للمدرب', 'desc': 'بطاقة «يحتاجون دعمًا» تعد من بدأ ودرجته أقل من 5 فقط، ويظهر عدد من لم يبدأ منفصلًا. وحالة الاتصال تُكتب حسب الدور.', 'sec': 'الصفحة الرئيسية', 'type': 'fix', 'why': 'كان المؤشر يخلط من لم يبدأ بالمتعثر.', 'files': 'src/masar/patches.py'},
    {'title': 'أزرار الاختبار حسب حالته', 'desc': 'الاختبار المنتهي الذي لا يؤديه أحد لا تظهر له أزرار الإيقاف والتمديد، وتبقى إعادة الفتح. والمواعيد بالتاريخين الميلادي والهجري.', 'sec': 'الاختبارات الإلكترونية', 'type': 'fix', 'why': 'منع ضغطة خاطئة أثناء المراقبة أو خطأ في الموعد.', 'files': 'src/masar/patches.py'},
    {'title': 'قراءة وتنقل أسهل', 'desc': 'أصغر خط 12 بكسل خارج رسم الشبكة، والقائمة الجانبية تحفظ اختيار المستخدم في كل الصفحات، واسم الفصل يظهر كاملًا على الشاشات الواسعة.', 'sec': 'الهيكل والتنقل', 'type': 'ui', 'why': 'ملاحظات مراجعة المنصتين.', 'files': 'src/masar/patches.py'},
    {'title': 'طلبات أقل إلى الخادم', 'desc': 'فحص التغييرات كل 5 ثوانٍ في الاختبارات فقط، وأبطأ في بقية الصفحات وعند إخفاء النافذة.', 'sec': 'قاعدة البيانات والنشر', 'type': 'perf', 'why': 'تخفيف الضغط عند دخول شعبة كاملة معًا.', 'files': 'src/masar/shim.js'},
]
RELEASE = {'v': '3.0.1', 'name': 'إصلاحات المراجعة', 'g': '2026-12-26', 'state': 'live', 'note': 'إصلاح ملاحظات مراجعة المنصتين دون تغيير في الدرجات أو بيانات المتدربين.'}

import week, fimport, course
P += week.P + fimport.P + course.P
CSS += week.CSS + fimport.CSS + course.CSS
RELEASES = [(RELEASE, CHANGES), (week.RELEASE, week.CHANGES), (fimport.RELEASE, fimport.CHANGES), (course.RELEASE, course.CHANGES)]
