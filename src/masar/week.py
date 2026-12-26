"""مسار 3.1.0: الأنشطة المرتبطة بأسبوع واحد داخل درس الأسبوع. لا أسئلة ولا إجابات هنا: المستودع عام.

المفاتيح كما هي (S.wq وLST('hw2').lq)، فالإجابات والمحاولات والنتائج تبقى دون نقل.
التبويب المدمج يختفي، ورابطه القديم يفتح درس أسبوعه. ما لا يرتبط بأسبوع واحد يبقى في مكانه.
"""

HELPERS = r"""  const WK_LQ = { hw2: 'الحادي عشر' };   // أسئلة واجب مرتبطة بدرس أسبوع واحد. ما ليس هنا يبقى في «أسئلة على اللاب»
  const lqInWk = l => !!WK_LQ[l.id] && TERM.PLAN.some(p => p.w === WK_LQ[l.id]);
  const wqVis = () => !!S.student && !S.student.preview;
  function wkActs(w) {
    if (!w || !S.student) return ''; const T = !!S.student.trainer, out = [];
    const x = wqVis() && WQ.list().find(q => q.w === w);
    if (x) {
      const R = (S.wq || {})[w] || {}, n = (R.tries || []).length, op = WQ.open(x) || T;
      const st = T ? 'الأسئلة ونتائج المتدربين' : !op ? 'يُفتح ' + esc(x.cal ? x.cal.hs : '') : R.cur ? 'بدأت ولم تسلّم' : n ? `أفضل نتيجة ${R.best} من ${x.qs.length}، والمحاولات ${n} من ${WQ.TRIES}` : 'لم تبدأ بعد';
      const go = T ? 'عرض الاختبار' : R.cur ? 'أكمل الاختبار' : !n ? 'ابدأ الاختبار' : n < WQ.TRIES ? 'المراجعة والمحاولة الثانية' : 'مراجعة الإجابات';
      out.push(`<div class="wka"><div><b>📝 اختبار الأسبوع</b><small>${x.qs.length} أسئلة · ${x.mins} دقائق · ${st}</small></div><button class="btn ${n || T ? 'ghost' : ''}" data-wq="${esc(w)}" ${op ? '' : 'disabled'}>${go}</button></div>`);
    }
    for (const l of ALL) if (WK_LQ[l.id] === w && LABQ.has(l.id)) {
      const q = lqStat(l, LST(l.id)); if (!q) continue;
      out.push(`<div class="wka"><div><b>❓ أسئلة ${esc(l.code)}</b><small>${q.n} سؤالًا · ${q.ans ? `أجبت ${q.ans}، والصحيح ${q.ok}` : 'لم تبدأ بعد'}</small></div><button class="btn ${q.ans >= q.n ? 'ghost' : ''}" data-wlq="${esc(l.id)}">${q.ans >= q.n ? 'مراجعة الإجابات' : q.ans ? 'تابع الأسئلة' : 'ابدأ الأسئلة'}</button></div>`);
    }
    return out.join('');
  }
  // الرابطان القديمان: يفتحان درس الأسبوع، ولا يبقيان في سجل الرجوع
  const wkGo = (from, w) => { if (NAV.expect === from) NAV.expect = 'lessons'; lessonsWin(w); };
  function wqLesson() { const L = WQ.list(), cw = curWeek(), x = L.find(y => y.w === cw) || L.filter(y => WQ.open(y)).pop() || L[0]; wkGo('weekly', x && x.w); }
  function lessonsWin(week) {
"""

BIND = r"""    m.addEventListener('click', e => { const q = e.target.closest('[data-wq]'), l = e.target.closest('[data-wlq]'); if (q) weeklyQuiz(q.dataset.wq); else if (l) labQuestions(ALL.find(x => x.id === l.dataset.wlq)); });
    { const P = NAV.pages.get('lessons'); if (P) P.refresh = () => $$('[data-wa]', m).forEach(d => { d.innerHTML = wkActs(d.dataset.wa); }); }   // العودة من الاختبار تُظهر النتيجة
    const c = (week && $$('.lsw', m).find(x => x.dataset.lw === week)) || $('.lsw.cur', m); if (c) setTimeout(() => { c.scrollIntoView({ block: 'start' }); if (week) c.focus({ preventScroll: true }); }, 50);
"""

P = [
    ("  function lessonsWin() {\n", HELPERS, 1),
    (".filter(x => (x.week || null) === w) })).filter(g => g.items.length);", ".filter(x => (x.week || null) === w) })).filter(g => g.items.length || wkActs(g.w));", 1),
    ("""return `<section class="lsw ${c ? 'cur' : ''}"><h3>${g.w ? esc(wkName(g.w))""", """return `<section class="lsw ${c ? 'cur' : ''}" data-lw="${esc(g.w || '')}" tabindex="-1"><h3>${g.w ? esc(wkName(g.w))""", 1),
    ("""}).join('')}</div>` : ''}</article>`).join('')}</section>`; }).join('') : `<p>لا توجد دروس""",
     """}).join('')}</div>` : ''}</article>`).join('')}${g.w ? `<div data-wa="${esc(g.w)}">${wkActs(g.w)}</div>` : ''}</section>`; }).join('') : `<p>لا توجد دروس""", 1),
    ("    const c = $('.lsw.cur', m); if (c) setTimeout(() => c.scrollIntoView({ block: 'start' }), 50);\n", BIND, 1),
    ("if (b) b.hidden = !S.student || !!S.student.preview; }", "if (b) b.hidden = true; }   // صار في درس أسبوعه", 1),
    ("can: () => navVis('wqBtn'), open: () => weeklyQuiz() }", "can: () => wqVis(), open: () => wqLesson() }", 1),
    ("$('#wqBtn').onclick = () => weeklyQuiz()", "$('#wqBtn').onclick = () => wqLesson()", 1),
    ("if (['health', 'home'].includes(id) ||", "if (['health', 'home', 'weekly'].includes(id) ||", 1),
    ("(cur.lab && LABQ.has(cur.lab.id) ? cur.lab : null) || ALL.find(l => LABQ.has(l.id)) || null;",
     "(cur.lab && LABQ.has(cur.lab.id) && !lqInWk(cur.lab) ? cur.lab : null) || ALL.find(l => LABQ.has(l.id) && !lqInWk(l)) || null;", 1),
    ("b.hidden = !(S.student && ALL.some(l => LABQ.has(l.id)));", "b.hidden = !(S.student && ALL.some(l => LABQ.has(l.id) && !lqInWk(l)));", 1),
    ("can: () => navVis('lqBtn'), open: () => labQuestions() }",
     "can: () => !!S.student && ALL.some(l => LABQ.has(l.id)), open: () => navVis('lqBtn') ? labQuestions() : wkGo('questions', WK_LQ.hw2) }", 1),
    ('title="أسئلة تفاعلية على الواجب الثاني">', 'title="أسئلة تفاعلية على الواجبات">', 1),
]

CSS = """/* ---------- 3.1.0 ---------- */
.wka { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 14px; padding: 10px 0 8px; border-top: 1px dashed var(--line-2); } .wka > div { min-width: 0; flex: 1 1 220px; } .wka small { display: block; } .wka .btn { min-height: 42px; }
.lsw:focus { outline: 2px solid var(--brand-2); outline-offset: 2px; }
"""

CHANGES = [
    {'title': 'اختبار الأسبوع داخل درس الأسبوع', 'desc': 'اختبارا الأسبوعين 14 و15 صارا في درسي أسبوعيهما مع نتيجة المتدرب ومحاولاته، والرابط القديم يفتح الدرس. الأسئلة والمحاولات والنتائج كما هي.', 'sec': 'الدروس', 'type': 'ui', 'why': 'المتدرب يجد كل ما يخص الأسبوع في مكان واحد.', 'files': 'src/masar/week.py'},
    {'title': 'أسئلة الواجب 2 في درس الأسبوع 11', 'desc': 'تظهر في درس المسارات الثابتة بحالة المتدرب فيها. أسئلة الواجب 3 تبقى في «أسئلة على اللاب».', 'sec': 'الدروس', 'type': 'ui', 'why': 'ارتباط الواجب 2 بدرس هذا الأسبوع واضح.', 'files': 'src/masar/week.py'},
]
RELEASE = {'v': '3.1.0', 'name': 'أنشطة الأسبوع في درسه', 'g': '2026-12-26', 'state': 'live', 'note': 'الاختبار الأسبوعي وأسئلة الواجب 2 في دروس أسابيعها، دون تغيير في الإجابات أو النتائج.'}
