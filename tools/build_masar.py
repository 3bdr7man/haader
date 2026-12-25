#!/usr/bin/env python3
"""يبني صفحة مسار بالدخول الموحد (docs/masar/) من مصدرها الخاص.

المصدر وملفاته لا تدخل المستودع (المستودع عام، وفي الصفحة إجابات الاختبارات). ما يُنشر صفحة دخول صغيرة
وملفات مشفرة AES-GCM، ومفتاحها في جدول masar_key على الخادم ولا يصل إلا لحساب فعّال مدرج في مسار.

الاستخدام: python3 tools/build_masar.py <مجلد المصدر> <ملف المفاتيح الناتج .sql> [بصمة الشيفرة]
  مجلد المصدر: index.html وfiles/. ملف المفاتيح لا يُودع في المستودع أبداً.
"""
import base64, gzip, hashlib, json, pathlib, re, secrets, subprocess, sys, tempfile, urllib.parse
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

R = pathlib.Path(__file__).resolve().parent.parent
SRC, KEYS = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
CODE_HASH = sys.argv[3] if len(sys.argv) > 3 else ''
assert R not in KEYS.resolve().parents, 'ملف المفاتيح خارج المستودع فقط'
s = (SRC / 'index.html').read_text(encoding='utf8')
cfg = json.loads((R / 'supabase/config.json').read_text(encoding='utf8'))
Z = '0' * 64


def rep(old, new, n=1):
    global s
    c = s.count(old)
    assert c == n, (c, old[:110])
    s = s.replace(old, new)


def cut(a, b, new=''):
    """يستبدل من a حتى ما قبل b"""
    global s
    assert s.count(a) == 1, (s.count(a), a[:110])
    i = s.index(a)
    j = s.index(b, i + len(a))
    s = s[:i] + new + s[j:]


def rx(p, new, n=None):
    global s
    s, c = re.subn(p, new, s)
    assert c and (n is None or c == n), (c, p[:110])


# 1) لا بيانات متدربين ولا بصمات كلمات مرور داخل الصفحة
rx(r'(<script type="application/json" id="masar-embed">)[\s\S]*?(</script>)', r'\1{}\2', 1)
rx(r'<script>const ROSTER_SEED = \[.*\];', '<script>const ROSTER_SEED = [];', 1)
rx(r"(T_AUTH = \{[^}]*?h: ')[0-9a-f]{64}'", rf"\g<1>{Z}'", 1)
rx(r'placeholder="\d{9}\t[^"]*"', 'placeholder="الرقم\tالاسم\tالشعبة"', 1)

# 2) الدخول والخروج والجلسة من حساب حاضر
cut('  function login() {', '  // خروج تلقائي عند عدم النشاط',
    "  // الدخول من صفحة الدخول الموحد. الوصول إلى هنا يعني أن الحساب لم يعد مدرجًا أو انتهت مدة عدم النشاط\n"
    "  function login() { MASAR_WEB.signOut().then(() => location.reload()); }\n")
rep("ss('srwe-s', null); ss('srwe-t', null); location.hash = ''; location.reload(); }",
    "location.hash = ''; MASAR_WEB.signOut().then(() => location.reload()); }")
rep("let GRADE = null; let DEAD = { items: {}, mode: 'late' }, WEEK = null, BOARD = null, ADMINPW = null,",
    f"let GRADE = null; let DEAD = {{ items: {{}}, mode: 'late' }}, WEEK = null, BOARD = null, ADMINPW = MASAR_WEB.me.k === 'admin' ? {{ u: MASAR_WEB.me.u, s: '-', h: '{Z}' }} : null,")
rep("ACC = { role: 'admin', u: ADM_U(), name: 'مسؤول المنصة', all: true }; return true;",
    "ACC = { role: 'admin', u: MASAR_WEB.me.u, name: MASAR_WEB.me.name, all: true }; return true;")
rep("""    loadRoster().then(() => {
      const sid = ss('srwe-s');
      if (sid) {
        S = loadUser(sid);
""", """    MASAR_WEB.wake();
    loadRoster().then(async () => {
      const sid = ss('srwe-s'), ME = MASAR_WEB.me;
      if (sid) {
        try { await MASAR_WEB.pull(LSU(sid), ss('srwe-t') ? '' : TT.a); } catch (e) { toast('تعذر جلب تقدمك من الخادم. تعمل الآن على النسخة المحفوظة في هذا المتصفح.', 'warn'); logErr('db', e); }
        S = loadUser(sid);
        if (ss('srwe-t')) { if (resolveAcc()) S.student = { name: ME.name, id: sid, listed: true, sec: roleName(ACC), trainer: true, main: ACC.role === 'admin' }; }
        else S.student = { ...(S.student || {}), name: ME.name, id: sid, listed: true, sec: ME.sec, un: null, trainer: undefined, preview: undefined };
        if (S.student && !ss('masar-in')) { ss('masar-in', '1'); S.prevIn = S.lastIn || null; S.lastIn = nowS(); S.logins = (S.logins || 0) + 1; act('دخول', S.prevIn ? 'الدخول السابق: ' + S.prevIn : 'أول دخول'); if (!ss('srwe-prev')) saveNow(); }
""")
rep("localStorage.setItem(S.student.preview ? LSU('PREVIEW|' + S.student.by) : LSU(S.student.id), JSON.stringify(S)); } catch (e) { } }",
    "{ localStorage.setItem(S.student.preview ? LSU('PREVIEW|' + S.student.by) : LSU(S.student.id), JSON.stringify(S)); if (!S.student.preview) { const z = S; MASAR_WEB.dirty(() => z, m => { for (const k of Object.keys(m.labs || {})) if (!cur.lab || cur.lab.id !== k) z.labs[k] = m.labs[k]; z.badges = m.badges || z.badges; }); } } } catch (e) { } }")
rep("} catch (e) { } S = blank(); logout(); });", "} catch (e) { } S = blank(); MASAR_WEB.dirty(() => S); logout(); });")
rep("ستُحذف كل نقاطك ومهامك وأوسمتك من هذا المتصفح ثم", "ستُحذف كل نقاطك ومهامك وأوسمتك من حسابك ثم")
rep('تقدّمك محفوظ في هذا المتصفح باسمك. على جهاز مشترك سجّل الخروج عند الانتهاء.', 'تقدّمك محفوظ في حسابك ويتبعك على أي جهاز. على جهاز مشترك سجّل الخروج عند الانتهاء.')
rep('<button class="btn ghost" id="aX">إغلاق</button><button class="btn danger" id="aOut">', '<a class="btn ghost" href="${MASAR_WEB.haader}" target="_blank" rel="noopener">حسابي في حاضر</a><button class="btn ghost" id="aX">إغلاق</button><button class="btn danger" id="aOut">')

# 3) الكشف وكلمات المرور من حاضر: لا إضافة ولا حذف هنا
NO = ['addOne', 'addMany', 'addSec', 'delOne', 'delMany', 'delSec', 'importSec']
rep("  const can = p => isAdm() ||", f"  const WEB_NO = new Set({json.dumps(NO)});   // من منصة حاضر\n  const can = p => WEB_NO.has(p) ? false : isAdm() ||")
rx(r"const PERMS = \[\['addOne'.*?\['importRep', 'استيراد تقارير متدربيه'\], \['importSec', '[^']*'\], ", "const PERMS = [['importRep', 'استيراد تقارير متدربيه'], ", 1)
rep("${ADM || can('importSec') ? `<h3>📥 استيراد شعبة", "${can('importSec') ? `<h3>📥 استيراد شعبة")
rep('<b>الدخول للمتدربين المدرجين في هذا الكشف وللمدربين المضافين فقط.</b> اسم مستخدم المتدرب رقمه التدريبي، وكلمة مروره الرمز الذي سلّمه له المدرب.</p>',
    '<b>الكشف من منصة حاضر مباشرة.</b> أي إضافة أو نقل أو حذف في شعب حاضر تظهر هنا تلقائيًا، والدخول بحساب حاضر نفسه. إصدار الحسابات وكلمات المرور وتعليقها من <a href="${MASAR_WEB.haader}" target="_blank" rel="noopener">منصة حاضر</a>.</p>${ADM ? \'<div id="wSecs"></div>\' : \'\'}')
rx(r"\$\{ADM \? `<button class=\"btn ghost\" data-susp=.*?data-sun=\"\$\{h\}\">اسم المستخدم</button>", "${ADM || (ACC && ACC.role === 'trainer') ? `", 1)
rep("كشف المتدربين', 'config-roster', true, 'إضافة وتعديل'", "كشف المتدربين', 'config-roster', true, 'من شعب حاضر'")

rep("على جهاز مشترك سجّل الخروج عند الانتهاء.</p>\n      ${REM.includes(hid(st.id))", "على جهاز مشترك سجّل الخروج عند الانتهاء.</p>\n      <details><summary>نقل تقدمي من صفحة مسار السابقة</summary><p class=\"hint-bar\">افتح رابط مسار السابق في الجهاز والمتصفح اللذين كنت تعمل عليهما، واضغط «نسخ تقدمي»، ثم الصق الرمز هنا. لا يُحذف شيء مما أنجزته هنا.</p><textarea class=\"paste\" id=\"mvT\" dir=\"ltr\" aria-label=\"رمز التقدم\"></textarea><div class=\"acts\" style=\"justify-content:flex-start\"><button class=\"btn\" id=\"mvGo\">نقل تقدمي</button><span class=\"hint-bar\" id=\"mvM\" role=\"status\"></span></div></details>\n      ${REM.includes(hid(st.id))")
rep("pageIn(m, { id: 'config', t: 'الإعدادات', x: '#sX' });", "pageIn(m, { id: 'config', t: 'الإعدادات', x: '#sX' }); webMove(m);")

# 4) حسابات المدربين من حاضر، وهنا نطاقهم وصلاحياتهم في مسار
rep('<div class="accform" id="accF"><h4 id="accH">إضافة حساب</h4>', '<p class="hint-bar">الحسابات وكلمات المرور من <a href="${MASAR_WEB.haader}" target="_blank" rel="noopener">منصة حاضر</a>: من يُضاف أو يُعطّل هناك يظهر أثره هنا فورًا. اضغط «تعديل» لتحديد شعب المدرب وصلاحياته في مسار.</p><div class="accform" id="accF" hidden><h4 id="accH">تعديل حساب</h4>')
rx(r'<input id="tP" class="ltr" type="password"[^>]*>', '<input id="tP" type="hidden">', 1)
rx(r'<button class="btn ghost" id="admPw".*?</button><button class="btn ghost" id="admUn">.*?</button>', '', 1)
rep('لا تُحفظ كلمات المرور نفسها، بل بصمة مشفّرة منها. حساب الاطلاع', 'حساب الاطلاع')
rep('<button class="btn ghost" data-tp="${i}">كلمة مرور</button><button class="btn ghost danger" data-del="${i}">حذف</button>', '')
rep("editU = t.u; $('#accH', m)", "editU = t.u; $('#accF', m).hidden = false; $('#accH', m)")
rep("$('#tU', m).value = t.u; $('#tU', m).disabled = false; $('#tP', m).value = ''; $('#tP', m).placeholder = 'فارغة لعدم التغيير (مطلوبة إن غيّرت اسم المستخدم)'; $('#tR', m).value = t.role;",
    "$('#tU', m).value = t.u; ['#tN', '#tU', '#tR'].forEach(x => { $(x, m).disabled = true; }); $('#tR', m).value = t.role;")
rep("editU = null; $('#accH', m).textContent = 'إضافة حساب';", "editU = null; $('#accF', m).hidden = true;")
rx(r"\$\('#tU', m\)\.disabled = false; \$\('#tP', m\)\.placeholder = 'كلمة المرور \(8 أحرف على الأقل\)'; ", '', 1)
rep("        if (n.length < 3) return tMsg('اكتب الاسم.');\n", "        if (!editU) return tMsg('اختر الحساب من الجدول أولًا.');\n")
cut("      $('#admUn', m).onclick = () =>", "    }\n    const showV")
rep("مسؤول المنصة</td><td class=\"ltr\">${esc(ADM_U())}</td><td>مسؤول المنصة</td>", "${esc(ACC.name)}</td><td class=\"ltr\">${esc(ACC.u)}</td><td>مسؤول المنصة</td>")

# 5) حسابي: كلمة المرور من حاضر
rep('<button class="btn ghost" id="myPw">تغيير كلمة مروري</button><button class="btn ghost" id="myUn">تغيير اسم المستخدم</button><span class="hint-bar" id="myPwMsg"></span>',
    '<a class="btn ghost" href="${MASAR_WEB.haader}" target="_blank" rel="noopener">تغيير كلمة المرور من حاضر</a><span class="hint-bar">حساب واحد للمنصتين: التغيير هناك يسري هنا.</span>')
cut("    $('#myPw', m).onclick = () => pwBox2(", "    // المستويات التدريبية والتجارب (مسؤول النظام فقط)")
rx(r'<li>بعد 5 محاولات دخول خاطئة.*?</li><li>خروج تلقائي بعد 40 دقيقة دون نشاط\.</li><li>.*?</li><li>.*?</li>',
   '<li>الدخول بحساب حاضر، والتحقق في الخادم لا في المتصفح.</li><li>خروج تلقائي بعد 40 دقيقة دون نشاط.</li><li>كلمة المرور لا تغادر المتصفح ولا تُحفظ في مسار.</li><li>كل قراءة وكتابة يتحقق الخادم من صلاحيتها ونطاق شعبها.</li>', 1)

# 6) النشر داخل الصفحة لم يعد لازمًا: كل دخول يقرأ من الخادم
rep("...(ADM || EDIT ? [['pub', 'النشر للجميع']] : []), ", '')
rx(r'<div class="dgrp" data-g="pub">\$\{ADM \|\| EDIT \? `[\s\S]*?` : \'\'\}</div>', '<div class="dgrp" data-g="pub"></div>', 1)
rx(r"      \$\{\(ADM \|\| EDIT\) && \(\(\) => \{ try \{ return localStorage\.getItem\('srwe-unpub'\);.*\n", '', 1)
rx(r"    try \{ localStorage\.setItem\('srwe-unpub', nowS\(\)\); \} catch \(e\) \{ \}\n", '', 1)
rep("audit('الاختبارات: ' + actLbl, det || ''); try { localStorage.setItem('srwe-unpub', nowS()); } catch (e) { }", "audit('الاختبارات: ' + actLbl, det || '');")
rx(r"      let un = null; try \{ un = localStorage\.getItem\('srwe-unpub'\);.*'config-pub'\);\n", '', 1)
rep(", ['megaphone', 'النشر للجميع', 'config-pub', isAdm(), 'تحديث المتدربين']", '')
rep("'dead', 'pub', 'look'", "'dead', 'look'")
rx(r"try \{ localStorage\.setItem\('srwe-unpub', nowS\(\)\); \} catch \(e\) \{ \} (?=GMODELS)", '', 1)
rep("    if ($('[data-topub]', m)) $('[data-topub]', m).onclick = () => goHash('config-pub');\n", '')
rep("shut(); logout(); }; bindPub(m);", "shut(); logout(); };")
cut("  // ---------------- نشر الإعدادات داخل الصفحة", "  // ---------------- الاختبار القبلي والبعدي", "  async function publishEmbed() { return 'الرجوع إلى إصدار سابق يتم من مستودع المنصة. النسخة المحفوظة تبقى للمقارنة والتنزيل.'; }\n\n")
rep("[['artifact', 'النشر للجميع'], ['downloads', 'تنزيل الملفات']]", "[['room', 'العمل الجماعي'], ['downloads', 'تنزيل الملفات']]")
rx(r"      row\('بيانات الصفحة المنشورة'.*\n", "      try { const t = performance.now(); await MASAR_WEB.rpc('masar_state_get', { p_term: '' }); row('حفظ التقدم في الخادم', true, Math.round(performance.now() - t) + ' ملّي ثانية'); } catch (e) { row('حفظ التقدم في الخادم', false, e.message); }\n", 1)

# 7) ملفات الواجب من الحزمة المشفرة
rep("f: '/_blob/0b8044cc74b69ace8c25e10905c0d4fa'", "f: 'hw4.docx'")
rep("f: 'files/hw4/HW4_4.2.7_Router-on-a-Stick.pdf'", "f: 'hw4.pdf'")
rep("pg: i => `files/hw4/p-${i}.jpg`", "pg: i => `hw4-p${i}.jpg`")
rep("const r = await fetch(d.f, { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status);\n      const b = await r.blob();", "const b = await MASAR_WEB.file(d.f);")
rep('<img src="${u}" alt="صفحة ${k + 1} من ${d.pages}" loading="lazy">', '<img data-mf="${u}" alt="صفحة ${k + 1} من ${d.pages}">')
rep("pageIn(m, { child: 'file', sec: '', t: 'ملف الواجب', x: '#hwxVX' });", "pageIn(m, { child: 'file', sec: '', t: 'ملف الواجب', x: '#hwxVX' }); MASAR_WEB.fillImgs(m);")

# 8) الفصول: كشف كل فصل من حاضر
rep("const cur = await raw.doc('config/roster').get(), cd = cur.exists ? cur.data()", "let cur = await raw.doc('config/roster_' + from).get(); if (!cur.exists) cur = await raw.doc('config/roster').get(); const cd = cur.exists ? cur.data()")
rx(r"    const nx = await raw\.doc\('config/roster_' \+ to\)\.get\(\);.*\n    await raw\.doc\('config/roster'\)\.set\(.*\n", '', 1)
rep("{ await raw.doc('config/roster').set(cd); throw new Error('تعذر حفظ الفصل الجديد، فأُعيد كشف الفصل السابق كما كان.'); }", "throw new Error('تعذر حفظ الفصل الجديد، ولم يتغير الفصل الحالي.');")
rep('لتجهيز شعب الفصل القادم: اختره من «اختر الفصل التدريبي» ثم أضف شعبه واختباراته كالمعتاد.', 'شعب الفصل الجديد تُقرأ من حاضر: ابدأ الفصل في حاضر، ثم ابدأه هنا، ثم فعّل شعبه من الإعدادات ← كشف المتدربين. ولتجهيز اختباراته قبل ذلك اختره من «اختر الفصل التدريبي».')
rep('بشعبه المجهزة وحدها. لا يُحذف شيء. بعدها اضغط «نشر التحديثات للجميع» ليصل الفصل الجديد إلى المتدربين.', 'بشعبه في حاضر. لا يُحذف شيء، ويصل الفصل الجديد إلى المتدربين عند دخولهم التالي.')

# خلل سابق: صفحة «درجات الاختبارات» تتوقف إن لم يكن في الشعبة اختبار، لأن bind تقرأ man قبل تعريفها
rep("    if (!e) { B.innerHTML = head + gbEmpty('clipboard-list'", "    let man = false; if (!e) { B.innerHTML = head + gbEmpty('clipboard-list'")
rep("const W = gbWGet(m), man = e.src === 'man' && ed, w = W", "const W = gbWGet(m); man = e.src === 'man' && ed; const w = W")

# 9) نصوص كانت تشير إلى حساب Claude أو إلى النشر
rep('هذه الصفحة تقرأ ردود المتدربين من Google Drive المتصل بحساب مالك المنصة في Claude؛ افتحها من حسابه. ما يُستورد منها يظهر لكل المدربين في لوحة المتابعة.', 'نتائج المتدربين تصل تلقائيًا إلى لوحة المتابعة. لاستيراد رموز قديمة ارفع ملفها من «رفع ملف Excel».')
rx(r'<p class="hint-bar">تصل هنا نتائج المتدربين الذين يضغطون.*?</p>', '<p class="hint-bar">نتائج المتدربين تصل تلقائيًا عند دخولهم. هذه الصفحة لاستيراد رموز المزامنة السابقة من ملف${ADM ? \'\' : \'، وتُقبل نتائج متدربي شعبك فقط\'}، ويُرفض أي رمز معدّل.</p>', 1)
rx(r"نتائج المتدربين تصل تلقائيًا عندما يفتحون الرابط وهم مسجّلون الدخول في Claude.*?\$\{!OWNER_T \? '.*?' : ''\}", 'نتائج المتدربين تصل تلقائيًا بعد دخولهم، ويرى كل مدرب نتائج شعبه.', 1)
rep('بعد الحفظ اضغط «نشر التحديثات للجميع».</p>', '</p>')
rep("live ? ' — يصل المتدرب تلقائيًا.' : (k === 'pause' || k === 'resume' || k === 'stop') ? ' — يصل المتدرب غير المتصل عند «نشر التحديثات للجميع».' : ''", "' — يصل المتدرب تلقائيًا.'")
rep('يصل الإجراء فورًا للمتدربين المتصلين، ولغير المتصلين بعد «نشر التحديثات للجميع».', 'يصل الإجراء إلى المتدربين خلال ثوانٍ.')
rep('حُفظت الإتاحة. إن لم يكن المتدرب يدخل بحساب Claude أعطه هذا الرمز (أو اضغط «نشر التحديثات للجميع» لتصله الإتاحة):', 'حُفظت الإتاحة وتصل المتدرب خلال ثوانٍ. الرمز احتياطي عند انقطاع اتصاله:')
rep('الاعتماد لا ينشر شيئًا تلقائيًا: النشر لغير المتصلين يبقى بزر «نشر التحديثات للجميع». بعد الاعتماد', 'بعد الاعتماد')
rx(r'🟠 أنت غير مسجّل الدخول في Claude: لا مشكلة.*?(?=\'\}|`)', '🟠 الاتصال بالمراقبة لم يكتمل. يعمل الاختبار عاديًا ويُحفظ في جهازك، وعند التسليم اضغط «📤 إرسال النتيجة» إن ظهر.', 1)
for a, b in [
    (r'\s*—\s*اضغط «نشر التحديثات للجميع» [^\'`.<]*?Claude\.?', ''), (r'\s*—\s*اضغط «نشر التحديثات للجميع»[^\'`<]*', ''), (r'\s*اضغط «نشر التحديثات للجميع»[^\'`<.]*\.', ''), (r' — يظهر لمن يدخل دون حساب Claude بعد «نشر التحديثات للجميع»', ''),
    (r' \(ولمن يدخل دون حساب بعد «نشر التحديثات للجميع»\)', ''),
    (r'يحتاج حسابك في Claude صلاحية «محرر»( على المنصة)?', 'حسابك لا يملك هذه الصلاحية، أو انقطع الاتصال'), (r'يلزم أن تكون صلاحيتك في Claude «محرر» للمنصة', 'حسابك لا يملك هذه الصلاحية، أو انقطع الاتصال'),
    (r'يحتاج صلاحية «محرر» في Claude', 'حسابك لا يملك هذه الصلاحية، أو انقطع الاتصال'), (r'من حسابك في Claude \(مالك (?:المنصة|المعمل)\) فقط', 'هذا لمسؤول المنصة، أو انقطع الاتصال'), (r'من حسابك في Claude فقط', 'حسابك لا يملك هذه الصلاحية، أو انقطع الاتصال'),
    (r'(?:الحفظ|التغيير|والحفظ|الاعتماد|حفظ التغيير)? ?يحتاج فتح (?:المنصة|المعمل) من (?:حسابك|حساب) (?:في )?Claude(?: المالك)?(?: لها)?(?: للمنصة)?(?: أو المحرر)?(?: \(مالك المنصة\))?(?: بصلاحية «محرر»)?', 'تعذر الاتصال بالخادم. حدّث الصفحة وأعد المحاولة'),
    (r'افتح (?:المنصة|المعمل|اللوحة|مسار) (?:من|بـ?)\s?(?:حسابك|حساب) (?:في )?Claude(?: المالك(?: لها)?)?(?: أو المحرر)?(?: \(مالك (?:المنصة|المعمل)\))?(?: بصلاحية «محرر»)?', 'حدّث الصفحة وأعد المحاولة'),
    (r'\(للجلسة الحالية فقط — [^)]*\)', '(للجلسة الحالية فقط)'), (r'<th>حساب Claude</th>', '<th>المصدر</th>'), (r'· حساب Claude:', '· المصدر:'), (r"'حساب Claude'", "'المصدر'"),
    (r'متصل بـ Claude', 'متصل'), (r'إرشاد محلي \(لا يتوفر Claude في هذا الدخول\)', 'إرشاد من مهام التجربة'),
    (r'يحتاج المتدربان إلى الدخول بحساب Claude لتبادل', 'يحتاج المتدربان إلى اتصال بالإنترنت لتبادل'), (r'لأن ping يحتاج حسابين في Claude', 'لأن ping يحتاج حسابين'),
    (r'التنفيذ الجماعي يحتاج أن يفتح كل عضو المنصة وهو مسجّل الدخول في Claude', 'تعذر الاتصال بالغرفة. تحقق من الإنترنت ثم حدّث الصفحة'), (r'غير متصل: التنفيذ الجماعي يحتاج الدخول بحساب Claude', 'غير متصل بالمجموعة'),
    (r' يحتاج كلاكما الدخول بحساب Claude\.', ''), (r'غير متصل \(يحتاج حساب Claude\)', 'غير متصل'), (r'المتدرب غير المسجّل في Claude تصل حالته عند إرسال رمز البدء أو النتيجة\.', 'حالة كل متدرب تصل خلال ثوانٍ ما دام متصلًا.'),
    (r'سجل الأنشطة متاح لمالك المنصة من حسابه في Claude', 'سجل الأنشطة لمسؤول المنصة'), (r'يقرؤه مالك المنصة من حسابه في Claude فقط', 'يقرؤه مسؤول المنصة فقط'), (r'للمتصلين بحساب Claude', 'المتصلين بالمنصة'),
    (r"\['Claude', 'شروط خدمة Anthropic', 'Anthropic', 'الاستضافة وقاعدة البيانات والمساعدة في كتابة الشيفرة[^']*'\]", "['Supabase', 'Apache 2.0', 'Supabase Inc.', 'قاعدة البيانات والدخول'], ['Claude', 'شروط خدمة Anthropic', 'Anthropic', 'المساعدة في كتابة الشيفرة']"),
    (r'الرجوع منها يكون من سجل نسخ Claude\.', ''), (r"'حسابك في Claude لا يملك صلاحية «محرر» على المنصة\.'", "'حسابك لا يملك هذه الصلاحية.'"),
    (r'التنزيل غير متاح في هذه الواجهة\. افتح المنصة من رابطها في claude\.ai ثم أعد المحاولة\.', 'التنزيل غير متاح الآن. حدّث الصفحة ثم أعد المحاولة.'),
    (r'Google Drive غير متصل بحسابك في Claude(?: — اربطه من إعدادات Claude ← الموصلات)?', 'Google Drive لا يتصل بهذه المنصة مباشرة. ارفع الملف بدلًا منه'), (r'الحفظ يحتاج حساب Claude المالك', 'تعذر الاتصال بالخادم. حدّث الصفحة وأعد المحاولة'),
    (r'قراءة رموز المتدربين غير المتصلين تتم من حساب مالك المنصة \(Google Drive\)\.', 'رمز المتدرب غير المتصل يُضاف من «لصق رموز المتدربين».'), (r'لتغيير كلمة مرورك راجع مدربك\.', 'حسابك واحد في مسار وحاضر. لتغيير كلمة المرور أو استعادتها افتح <a href="${MASAR_WEB.haader}" target="_blank" rel="noopener">منصة حاضر</a>.'),
    (r'<button class="btn ghost" id="xfPull">.*?</button>', '<button id="xfPull" hidden></button>'), (r'حساب المالك|حساب مالك المنصة', 'حساب المسؤول'), (r'مالك المنصة فقط', 'مسؤول المنصة فقط'),
    (r'لم يُمنح سند إذن الاتصال بـ Claude، فهذا', 'هذا'), (r'تعذر الوصول إلى Claude الآن، فهذا', 'هذا'), (r'\(افتح الرابط وأنت مسجّل الدخول في Claude\)', 'الآن'),
]:
    s, _n = re.subn(a, b, s)
    if not _n: print('بلا أثر:', a[:80])

# 10) لوحة الشعب ونقل البيانات السابقة (المسؤول)
panel = (R / 'src/masar/admin.js').read_text(encoding='utf8')
rep("    showGrp(SET ? TAB : 'mon');", "    showGrp(SET ? TAB : 'mon'); webSecs($('#wSecs', m));")
rep("  // ---------------- الاختبار القبلي والبعدي", panel + "\n  // ---------------- الاختبار القبلي والبعدي")

# 11) بيان الإصدار
m = re.search(r'(<script type="application/json" id="masar-build">)([\s\S]*?)(</script>)', s)
B = json.loads(m.group(2))
rel = json.loads((R / 'src/masar/release.json').read_text(encoding='utf8'))
n = max(x.get('n', 0) for x in B['changes'])
for i, c in enumerate(rel['changes']):
    B['changes'].append({'id': 'c%04d' % (n + 1 + i), 'k': 'c', 'n': n + 1 + i, 'eng': B['changes'][-1]['eng'], 'exec': 'كتابة الشيفرة بمساعدة Claude، بطلب المهندس وتوجيهه', 'g': rel['g'], 'v': rel['v'], 'st': 'review', 'prob': '', 'note': '', **c})
B['releases'].append({**{k: v for k, v in B['releases'][-1].items() if k in ('k', 'eng')}, 'id': 'r' + rel['v'], 'v': rel['v'], 'name': rel['name'], 'g': rel['g'], 'state': rel['state'], 'note': rel['note'], 'fix': [], 'add': [], 'imp': []})
B.update(v=rel['v'], name=rel['name'], g=rel['g'], hash=CODE_HASH)
s = s[:m.start(2)] + json.dumps(B, ensure_ascii=False).replace('</', '<\\/') + s[m.end(2):]

left = [x for x in re.findall(r'.{50}(?:حساب(?:ك|ه|ها)? (?:في )?Claude|نشر التحديثات).{40}', s[s.index('/* ---- util.js'):])]
print('نصوص باقية:', len(left), *left[:30], sep='\n  ')
for t in ('srwe-unpub', "'config-pub'", '/_blob/', 'files/hw4'):
    assert t not in s, t
assert not re.search(r'\["[0-9a-f]{16}", "', s), 'بيانات متدربين في الصفحة'
for x in re.findall(r'<script>([\s\S]*?)</script>', s):
    with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False, encoding='utf8') as f: f.write(x)
    r = subprocess.run(['node', '--check', f.name], capture_output=True, text=True); assert r.returncode == 0, r.stderr[:600]

# 12) التشفير وصفحة الدخول
csp = "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com blob:; worker-src 'self' blob: https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; img-src 'self' data: blob:; media-src data: blob:; connect-src 'self' data: blob: %s https://cdnjs.cloudflare.com; frame-src blob: data:; object-src 'none'; base-uri 'self'; form-action 'self' https://docs.google.com"
CSP = csp % cfg['url']
s = s.replace('<meta charset=utf8>', '<meta charset=utf8><meta name="robots" content="noindex,nofollow">', 1)
shim = (R / 'src/masar/shim.js').read_text(encoding='utf8')
raw = s.encode('utf8')
files = {'hw4.docx': SRC / 'files/0b8044cc74b69ace8c25e10905c0d4fa', 'hw4.pdf': SRC / 'files/hw4/HW4_4.2.7_Router-on-a-Stick.pdf', **{f'hw4-p{i}.jpg': SRC / f'files/hw4/p-{i}.jpg' for i in range(1, 10)}}
build = hashlib.sha256(raw + shim.encode()).hexdigest()[:12]
OUT = R / 'docs/masar'
(OUT / 'c').mkdir(parents=True, exist_ok=True)
key = secrets.token_bytes(32)
if KEYS.exists():   # البناء نفسه يحتفظ بمفتاحه فلا تتغير ملفاته بلا سبب
    k0 = re.search(r"\('%s', '([^']+)'\)" % build, KEYS.read_text())
    if k0: key = base64.b64decode(k0.group(1))
for f in (OUT / 'c').glob('*.bin'): f.unlink()


def enc(data, name):
    iv = secrets.token_bytes(12)
    (OUT / 'c' / name).write_bytes(iv + AESGCM(key).encrypt(iv, data, None))


enc(gzip.compress(raw, 9, mtime=0), f'app-{build}.bin')
for n_, p in files.items(): enc(p.read_bytes(), f'f-{n_}-{build}.bin')
KEYS.write_text(f"insert into masar_key (build, k) values ('{build}', '{base64.b64encode(key).decode()}') on conflict (build) do update set k = excluded.k;\n")
KEYS.chmod(0o600)

h = (R / 'src/masar/login.html').read_text(encoding='utf8')
mark = re.search(r'<div class="mark" aria-hidden="true">(<svg.*?</svg>)</div>', s).group(1)
N = [(300, 96, 'r'), (170, 236, 's'), (430, 236, 's'), (84, 388, 'p'), (236, 388, 'p'), (366, 388, 'p'), (516, 388, 'v')]
E = [(0, 1), (0, 2), (1, 2), (1, 3), (1, 4), (2, 5), (2, 6)]
G = {'r': '<circle r="34"/><path d="M-15-5H9M3-12l7 7-7 7M15 6H-9M-3-1l-7 7 7 7"/>', 's': '<rect x="-40" y="-22" width="80" height="44" rx="9"/><path d="M-22-6H16M10-12l7 6-7 6M22 7H-16M-10 1l-7 6 7 6"/>', 'p': '<rect x="-27" y="-24" width="54" height="36" rx="5"/><path d="M-12 24H12M0 12v12"/>', 'v': '<rect x="-19" y="-30" width="38" height="60" rx="5"/><path d="M-9-17H9M-9-7H9M-9 3H9"/>'}
art = '<g class="lge">' + ''.join(f'<path d="M{N[a][0]} {N[a][1]}L{N[b][0]} {N[b][1]}"/>' for a, b in E) + '</g>'
for i, p in enumerate([[3, 1, 0, 2, 5], [6, 2, 1, 4]]):
    art += f'<circle class="lgp" r="6"><animateMotion dur="{7 if i else 9}s" begin="0s" repeatCount="indefinite" calcMode="linear" path="M{"L".join(f"{N[k][0]} {N[k][1]}" for k in p)}"/></circle>'
art += ''.join(f'<g class="lgn-{t}" transform="translate({x} {y})">{G[t]}</g>' for x, y, t in N)
for a, b in (('CSP', CSP), ('ICON', urllib.parse.quote(mark.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ', 1))), ('MARK', mark), ('ART', art), ('CFG', json.dumps({'url': cfg['url'], 'key': cfg['publishable_key']})), ('BUILD', build), ('SHIM', '\n' + shim)):
    assert '{{' + a + '}}' in h, a
    h = h.replace('{{' + a + '}}', b)
assert '{{' not in h
(OUT / 'index.html').write_text(h, encoding='utf8')
print('build', build, 'app', len(raw), 'page', len(h))
