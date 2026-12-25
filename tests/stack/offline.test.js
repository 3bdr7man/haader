// تعديلات أثناء انقطاع الاتصال: تبقى في الصفحة، وتُرسل عند عودته، ولا تمحو ما حفظه غيرك في أثنائه.
// بيانات مصطنعة. يتطلب الخادم المحلي ونسخة الويب على URL0.
const { chromium } = require('playwright');
const S = require('./terms-seed'), L = require('./lib'), { check, done } = L;
const URL0 = process.env.URL0 || 'http://127.0.0.1:8080/haader/';
(async () => {
  S.seed();
  const b = await chromium.launch(), errs = [];
  const staff = async (u, pw) => {
    const c = await b.newContext({ locale: 'ar-SA', timezoneId: 'Asia/Riyadh', viewport: { width: 1366, height: 860 } }), p = await c.newPage();
    p.on('pageerror', (e) => errs.push(u + ': ' + e.message));
    await p.goto(URL0); await p.waitForSelector('#liU'); await p.fill('#liU', u); await p.fill('#liP', pw); await p.click('#liB');
    await p.waitForFunction(() => typeof A !== 'undefined' && A.me && A.fresh && !Q.length, null, { timeout: 20000 }); await p.waitForTimeout(600); return p;
  };
  const sent = (p) => p.waitForFunction(() => !Q.length && !qBusy, null, { timeout: 25000 });
  const mark = (crn, id, k) => L.sql(`select coalesce(data->'m'->'${id}'->>'${k}','') from doc where col='marks' and id='${crn}'`);
  const t = await staff('t.ahmed', S.PW.t1);

  // 0) قواعد الدمج
  const R = await t.evaluate(() => {
    const j = JSON.stringify, r = (b, m, c, p, i) => j(rebase(b, m, c, p, i));
    return {
      both: r({ rows: [1, 2] }, { rows: [1, 2, 3] }, { rows: [1, 2, 4] }) === j({ rows: [1, 2, 4, 3] }),
      del: r({ rows: [1, 2] }, { rows: [2] }, { rows: [1, 2, 4] }) === j({ rows: [2, 4] }),
      again: r({ rows: [1] }, { rows: [1, 3] }, { rows: [1, 3] }) === j({ rows: [1, 3] }),
      same: r({ rows: [{ a: 1, b: 2 }] }, { rows: [{ a: 1, b: 2 }, 5] }, { rows: [{ b: 2, a: 1 }] }) === j({ rows: [{ a: 1, b: 2 }, 5] }),
      keys: canon(rebase({ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 1, y: 9, z: 3 })) === canon({ x: 2, y: 9, z: 3 }),
      gone: canon(rebase({ x: 1, y: 1 }, { x: 1 }, { x: 1, y: 1, z: 3 })) === canon({ x: 1, z: 3 }),
      part: canon(rebase({ x: 1, y: 1 }, { x: 2 }, { x: 5, y: 9 }, true)) === canon({ x: 2 }),
      id: canon(rebase([{ id: '1', n: 'a' }, { id: '2', n: 'b' }], [{ id: '1', n: 'A' }, { id: '2', n: 'b' }], [{ id: '1', n: 'a' }, { id: '2', n: 'B' }, { id: '3', n: 'c' }], false, true)) === canon([{ id: '1', n: 'A' }, { id: '2', n: 'B' }, { id: '3', n: 'c' }]),
    };
  });
  check('قواعد الدمج', Object.values(R).every(Boolean), R);

  // 1) تعديلات أثناء الانقطاع
  const X = await t.evaluate(() => { const s = A.m.sections.find((x) => mayEdit(x.crn)); return { crn: s.crn, ids: s.rows.map((r) => r.id), d: s.dates.slice(0, 3), k: s.dates.slice(0, 3).map(H.dk) }; });
  await t.context().setOffline(true);
  await t.evaluate(({ crn, ids, d }) => { setMarks([{ crn, id: ids[0], d: d[0], code: 'غ' }]); setNote(crn, ids[0], d[0], 'ملاحظة أثناء الانقطاع'); }, X);
  await t.waitForTimeout(1500);
  await t.evaluate(({ crn, ids, d }) => { setMarks([{ crn, id: ids[1], d: d[1], code: 'غ' }]); setMarks([{ crn, id: ids[0], d: d[0], code: 'ح' }]); }, X);
  await t.waitForTimeout(5000);
  const off = await t.evaluate(({ crn, ids, k }) => ({ n: Q.length, paths: new Set(Q.map((w) => w.path)).size, bar: (document.querySelector('#webnet') || {}).textContent || '', saved: document.querySelector('#saved').textContent, shown: A.raw.marks[crn].m[ids[1]][k[1]], toast: document.querySelector('#toast').hidden ? '' : document.querySelector('#toast').textContent }), X);
  check('التعديلات باقية في الصفحة، والشريط يوضح ذلك', off.n > 0 && /تُرسل تلقائياً/.test(off.bar) && off.saved === 'بانتظار الاتصال' && off.shown === 'غ' && !/لم يُحفظ/.test(off.toast), off);
  check('لا تتكرر الوثيقة في الصف', off.n === off.paths, off);
  check('لم يصل شيء إلى الخادم بعد', mark(X.crn, X.ids[1], X.k[1]) === '');
  // محاولة الخروج: سؤال لا فقد
  await t.evaluate(() => { logout(); }); await t.waitForSelector('#modal [data-act="logout-force"]', { timeout: 5000 });
  await t.click('#modal [data-act="modal-close"]'); check('الخروج أثناء الانتظار يسأل أولاً', await t.evaluate(() => !!A.me && Q.length > 0));
  check('إغلاق الصفحة أثناء الانتظار ينبه', await t.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; }));
  // غيره يحفظ في أثناء ذلك: سطر في السجل نفسه، وخانة أخرى في الكشف نفسه
  L.sql(`set haader.sys='1'; insert into doc(col,id,data) values('meta','audit','{"rows":[["other-row"]]}') on conflict(col,id) do update set data=jsonb_set(doc.data,'{rows}',(doc.data->'rows')||'[["other-row"]]'::jsonb)`);
  L.sql(`set haader.sys='1'; update doc set data=jsonb_set(jsonb_set(data,'{m}',coalesce(data->'m','{}')),'{m,${X.ids[2]}}',coalesce(data->'m'->'${X.ids[2]}','{}')||'{"${X.k[2]}":"غ"}') where col='marks' and id='${X.crn}'`);
  await t.context().setOffline(false); await sent(t); await t.waitForTimeout(700);
  check('أُرسلت التعديلات عند عودة الاتصال، وبآخر قيمة', mark(X.crn, X.ids[0], X.k[0]) === 'ح' && mark(X.crn, X.ids[1], X.k[1]) === 'غ');
  check('ووصلت الملاحظة', L.sql(`select data->'n'->'${X.ids[0]}'->>'${X.k[0]}' from doc where col='notes' and id='${X.crn}'`) === 'ملاحظة أثناء الانقطاع');
  const au = JSON.parse(L.sql(`select data->'rows' from doc where col='meta' and id='audit'`));
  check('السجل: سطور المدرب وسطر غيره معاً', au.some((r) => r[0] === 'other-row') && au.filter((r) => r[2] === X.ids[0] || r[2] === X.ids[1]).length >= 3, au.length);
  check('خانة غيره في الكشف باقية', mark(X.crn, X.ids[2], X.k[2]) === 'غ');
  check('زال الشريط وظهر أن كل شيء محفوظ', await t.evaluate(() => !document.querySelector('#webnet') && document.querySelector('#saved').textContent === 'كل التعديلات محفوظة' && /عاد الاتصال/.test(document.querySelector('#toast').textContent)));

  // 2) الخادم متوقف والإنترنت متصل
  let mode = 503; await t.route('**/rest/v1/**', (r) => (mode && r.request().method() !== 'GET' ? r.fulfill({ status: mode, contentType: 'application/json', body: mode === 403 ? '{"message":"القفل مفعّل لهذه المحاضرة."}' : '{"message":"down"}' }) : r.continue()));
  await t.evaluate(({ crn, ids, d }) => setMarks([{ crn, id: ids[3], d: d[0], code: 'غ' }]), X); await t.waitForTimeout(3500);
  check('توقف الخادم: التعديل ينتظر، والشريط يسمي السبب', await t.evaluate(() => Q.length > 0 && /تعذر الوصول إلى الخادم/.test((document.querySelector('#webnet') || {}).textContent || '')));
  mode = 0; await sent(t); check('ثم يُرسل', mark(X.crn, X.ids[3], X.k[0]) === 'غ');

  // 3) رفض الخادم: لا يُعاد بلا نهاية، ويظهر السبب، ويعود المعروض إلى المحفوظ
  await t.waitForTimeout(600); mode = 403; const was = mark(X.crn, X.ids[3], X.k[1]), want = was === 'غ' ? 'ح' : 'غ';
  await t.evaluate(([{ crn, ids, d }, code]) => setMarks([{ crn, id: ids[3], d: d[1], code }]), [X, want]); await sent(t); mode = 0;
  const rej = await t.evaluate(() => [document.querySelector('#toast').textContent, document.querySelector('#saved').textContent]);
  await t.waitForTimeout(900);
  check('المرفوض يظهر سببه', /القفل مفعّل/.test(rej[0]) && rej[1] === 'تعذر الحفظ', rej);
  check('ويعود المعروض إلى ما في الخادم', await t.evaluate(({ crn, ids, k }) => (A.raw.marks[crn].m[ids[3]] || {})[k[1]] || '', X) === was && mark(X.crn, X.ids[3], X.k[1]) === was);

  // 4) الحفظ العادي كما كان، والخروج بلا سؤال
  await t.evaluate(({ crn, ids, d }) => setMarks([{ crn, id: ids[4] || ids[2], d: d[0], code: 'غ' }]), X); await sent(t);
  check('الحفظ العادي', mark(X.crn, X.ids[4] || X.ids[2], X.k[0]) === 'غ');
  await t.evaluate(() => { logout(); }); await t.waitForSelector('#liU', { timeout: 10000 }); check('الخروج المعتاد بلا سؤال', true);
  check('لا أخطاء في الصفحات', errs.length === 0, errs);
  await b.close(); done('تعديلات أثناء الانقطاع');
})();
