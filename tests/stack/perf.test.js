// تحسين الأداء (37_perf): النتائج والصلاحيات قبل التحسين وبعده متطابقة لكل دور. بيانات مصطنعة.
const fs = require('fs'), path = require('path'); const { chromium } = require('playwright');
const L = require('./lib'); const { sql, check, login, rpc, docList, docMerge } = L; const { IDS, PW, N, id, seed } = require('./terms-seed');
const j = (o) => "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb";
const put = (c, i, d) => sql(`set haader.sys = '1'; insert into doc (col, id, data) values ('${c}', '${i}', ${j(d)}) on conflict (col, id) do update set data = excluded.data`);
(async () => {
  seed(); const pf = L.pwFields('Old-Pass-77');
  for (let n = 1; n <= 6; n++) put('tacc', id(n), { id: id(n), name: N[n - 1], st: n === 5 ? 'disabled' : 'active', temp: n === 6, ...pf });
  sql(`update trainee_account set last_login = now() where trainee_id in ('${id(1)}', '${id(5)}'); update trainee set mobile = '0551234567', email = 'x1@example.com' where id = '${id(2)}'`);
  put('bosla', 't8', { rows: { [id(8)]: { adv: '1' } } }); put('bosla', 'adv', { rows: { 1: { n: 'مرشد', acct: IDS.t1 } } });
  for (const [c, i, d] of [['bviol', 'v', { id: id(1), by: IDS.t2 }], ['bcase', 'c1', { id: id(8), by: IDS.t2 }], ['bcase', 'c2', { id: id(7), by: IDS.t2 }], ['warnlog', 'w', { id: id(7), crn: '74306' }], ['glog', 'acc-' + IDS.t1, {}], ['logins', 'l1', { username: 'x' }]]) put(c, i, d);
  sql(`set session_replication_role = replica; insert into doc (col, id, data, crn) values ('sreq', 's1', '{"crn":"63854"}', '63854'), ('rein', 'r1', '{"crn":"74306"}', '74306')`);
  const T = {}; for (const [k, u] of [['admin', 'aalkhathami'], ['t1', 't.ahmed'], ['t2', 't.saad'], ['head', 'head1'], ['view', 'user_999']]) T[k] = (await login(u, PW[k])).token;
  T.s = (await login(id(1), 'Old-Pass-77')).token;
  const old = fs.readFileSync(path.join(__dirname, '../../supabase/rollback/37_perf.sql'), 'utf8'), fn = (n) => { const a = old.indexOf('CREATE OR REPLACE FUNCTION public.' + n + '('); return old.slice(a, old.indexOf('$function$', old.indexOf('$function$', a) + 5) + 10); };
  const uid = (k) => (k === 's' ? sql(`select user_id from trainee_account where trainee_id = '${id(1)}'`) : sql(`select id from app_user where legacy_id = '${IDS[k]}'`));
  const as = (k, q) => sql(`begin; ${fn('acct_scope').replace('acct_scope(', 'acct_scope_old(')}; ${fn('acct_find').replace('acct_find(', 'acct_find_old(').replace(/acct_scope\(/g, 'acct_scope_old(')}; set local request.jwt.claims = '{"sub":"${uid(k)}","role":"authenticated"}'; ${q}; rollback`);

  console.log('\n— الصلاحيات كما هي —');
  for (const k of ['admin', 'head', 'view', 't1', 't2', 's']) {
    const a = as(k, `select coalesce(string_agg(col || '/' || id, ',' order by col, id), '') from doc where doc_may_see2(col, id, crn, data)`), b = as(k, `set local role authenticated; select coalesce(string_agg(col || '/' || id, ',' order by col, id), '') from doc`);
    check(`${k}: يقرأ الوثائق نفسها (${b ? b.split(',').length : 0})`, a === b && (k === 's' ? b === '' : b.length > 0));
    for (const m of ['false', 'true']) check(`${k}: نطاق الحسابات نفسه (${m})`, as(k, `select (select coalesce(string_agg(x, ',' order by x), '') from acct_scope(${m}) x) = (select coalesce(string_agg(x, ',' order by x), '') from acct_scope_old(${m}) x)`) === 't');
  }
  const sorted = (f, q, st, m) => `(select jsonb_build_object('n', r->'n', 'rows', (select jsonb_agg(x order by x->>'id') from jsonb_array_elements(r->'rows') x)) from ${f}(${q}, '${st}', ${m}) r)`;
  const qs = ["''", "'446'", `'${id(3)}'`, "'سعد'", "'خالد محمد'", "'لا يوجد أحد'", "'0551234567'", "'+966 55 123 4567'", "'x1@example.com'", `'${id(4)}@tvtc.edu.sa'`, "'أ'"], sts = ['', 'all', 'active', 'inactive', 'none', 'temp', 'غير معروف'];
  for (const k of ['admin', 'head', 't1']) { let bad = []; for (const m of ['false', 'true']) { const o = as(k, `select ${qs.flatMap((q) => sts.map((s) => `coalesce((${sorted('acct_find', q, s, m)} = ${sorted('acct_find_old', q, s, m)})::text, 'null')`)).join(` || ',' || `)}`).split(','); o.forEach((v, i) => { if (v !== 'true') bad.push([m, i, v]); }); } check(`${k}: نتائج البحث نفسها في ${qs.length * sts.length * 2} استعلاماً`, !bad.length, bad.slice(0, 5)); }

  console.log('\n— بصمة المجموعات —');  await new Promise((r) => setTimeout(r, 200)); // يغلق الخادم المحلي الاتصال الخامل
  const st = async (k) => (await rpc('doc_state', { p_cols: ['marks', 'sections', 'لا شيء'] }, T[k])).body, a = await st('t1'), a2 = await st('t1');
  check('ثابتة ما لم يتغير شيء', JSON.stringify(a) === JSON.stringify(a2) && a.marks.startsWith('3:'), a);
  await docMerge('marks', '63854', { m: { [id(2)]: { d14480317: 'ح' } } }, T.t1); const b = await st('t1'); check('وتتغير مع التعديل، لمجموعته وحدها', b.marks !== a.marks && b.sections === a.sections);
  sql(`delete from doc where col = 'marks' and id = '74306'`); check('ومع الحذف', (await st('t1')).marks !== b.marks);
  check('المتدرب والزائر لا يستدعيانها', !(await rpc('doc_state', { p_cols: ['marks'] }, T.s)).ok && !(await rpc('doc_state', { p_cols: ['marks'] })).ok);

  console.log('\n— تنبيهات التحضير —');
  const al = async () => JSON.stringify((await rpc('att_alerts', {}, T.admin)).body.rows.map((r) => [r.crn, r.date_h, r.status, r.n_miss])), o1 = await al(), o2 = await al(); check('المكررة تعيد النتيجة نفسها', o1 === o2);
  await docMerge('marks', '63854', { m: Object.fromEntries([1, 2, 3, 4].map((n) => [id(n), { d14480310: 'ح', d14480317: 'ح' }])) }, T.t1); const o3 = await al(); check('والتعديل يظهر فوراً دون انتظار', o3 !== o1 && !JSON.parse(o3).some((r) => r[0] === '63854' && r[2] === 'open'), o3);

  console.log('\n— الصفحة المفتوحة —');
  const br = await chromium.launch(), p = await br.newPage(); let cols = 0, state = 0;
  await p.clock.install(); await p.route(/cdn\.jsdelivr|fonts\./, (r) => r.abort());
  await p.goto('http://127.0.0.1:8080/haader/?sb=' + encodeURIComponent(L.BASE)); await p.waitForSelector('#liU'); await p.fill('#liU', 'aalkhathami'); await p.fill('#liP', PW.admin); await p.click('#liB');
  await p.waitForFunction(() => typeof A !== 'undefined' && A.me && !document.querySelector('#shell').hidden, null, { timeout: 30000 }); await p.waitForTimeout(2500);
  p.on('request', (r) => { const u = decodeURIComponent(r.url()); if (/rest\/v1\/doc\?col=eq\.[a-z]+&select=id,data$/.test(u)) cols++; if (/rpc\/doc_state/.test(u)) state++; });
  const step = async () => { cols = 0; state = 0; await p.clock.runFor(46000); await p.waitForTimeout(1500); return [state, cols]; };
  await step(); const s2 = await step(); check('دون تغيّر: سؤال واحد ولا تنزيل', s2[0] === 1 && s2[1] === 0, s2);
  sql(`set haader.sys = '1'; update doc set data = data || '{"zz":1}' where col = 'notes' and id = '63854'`); const s3 = await step(); check('بعد تعديل: تُنزَّل المجموعة المتغيرة وحدها', s3[1] === 1, s3);
  sql(`set haader.sys = '1'; update doc set data = data || '{"zz":1}' where col = 'sections' and id = '63854'`); const s4 = await step(); check('وتغيّر الشعب ينزّلها كلها', s4[1] > 5, s4);
  await br.close(); L.done('تحسين الأداء دون تغيير النتائج');
})();
