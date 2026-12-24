// قياس الأداء تحت الحمل على النسخة المحلية ببيانات مصطنعة. يطبع الوسيط والمئين 95 بالملّي ثانية.
// node tests/stack/load.js [عدد المتدربين=600] [ملف النتائج]
const L = require('./lib'); const { sql, req, rpc } = L; const { IDS, PW, seed } = require('./terms-seed'); const fs = require('fs');
const NT = +process.argv[2] || 600, OUT = process.argv[3], NS = Math.round(NT / 6);
const j = (o) => "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb";
const tid = (n) => String(446100000 + n), PWT = 'Load-Pass-77', pf = L.pwFields(PWT);
function bulk(rows) { for (let i = 0; i < rows.length; i += 5) sql(`set haader.sys='1'; insert into doc (col, id, data) values ${rows.slice(i, i + 5).map(([c, d, x]) => `('${c}','${d}',${j(x)})`).join(',')}`); }
const pct = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
const R = {};
async function run(name, n, conc, fn) {
  const t = [], bad = []; let i = 0; const t0 = performance.now();
  await Promise.all(Array.from({ length: conc }, async () => { while (i < n) { const k = i++, s = performance.now(); const r = await fn(k); t.push(performance.now() - s); if (!r || !r.ok) bad.push(r && r.status); } }));
  const el = (performance.now() - t0) / 1000; R[name] = { n, conc, p50: Math.round(pct(t, .5)), p95: Math.round(pct(t, .95)), rps: Math.round(n / el), fail: bad.length };
  console.log(name.padEnd(44), JSON.stringify(R[name]));
}
(async () => {
  seed(); const CH = 'ححححغحثحح', secs = [], marks = [], g = [], gm = [];
  const dates = Array.from({ length: 30 }, (_, i) => `${String(1 + i).padStart(2, '0')}/04/1448`), dk = (d) => 'd' + d.split('/').reverse().join('');
  for (let s = 0; s < NS; s++) {
    const crn = String(80000 + s), rows = Array.from({ length: 24 }, (_, i) => ({ id: tid((s * 6 + i) % NT), name: 'متدرب مصطنع ' + ((s * 6 + i) % NT) })), tr = s % 2 ? IDS.t1 : IDS.t2;
    secs.push(['sections', crn, { crn, code: 'شبكا 121', course: 'مقرر ' + s, kind: 'نظري', trainer: tr, order: s, meets: [{ day: 'الأحد', start: '08:00', dur: 100 }], dates, rows }]);
    marks.push(['marks', crn, { m: Object.fromEntries(rows.map((r, a) => [r.id, Object.fromEntries(dates.map((d, b) => [dk(d), CH[(a * 7 + b * 3) % 9]]))])) }]);
    g.push(['gsec', crn, { crn, code: 'شبكا 121', name: 'مقرر ' + s, term: 'الفصل التدريبي الأول 1448هـ', comps: [{ k: 'T1', max: 60, desc: 'الأعمال', part: 'نظري' }, { k: 'T2', max: 40, desc: 'النهائي', part: 'نظري' }], items: {}, rows: rows.map((r) => ({ ...r, el: true, st: 'مسجل' })) }]);
    gm.push(['gmarks', crn, { g: Object.fromEntries(rows.map((r) => [r.id, { T1: 40, T2: 30 }])), s: {}, t: {} }]);
  }
  bulk(secs); bulk(marks); bulk(g); bulk(gm);
  bulk(Array.from({ length: NT }, (_, n) => ['tacc', tid(n), { id: tid(n), name: 'متدرب مصطنع ' + n, st: 'active', temp: false, ...pf }]));
  sql('analyze'); const H = L.pbkdf2(PWT, pf.salt, pf.iter), toks = [];
  await run('دخول متدربين دفعة واحدة (50 معاً)', 200, 50, async (k) => { const s = await rpc('login_salt', { p_user: tid(k) }); const r = await req('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: s.body.email, password: H } }); if (r.ok) toks.push(r.body.access_token); return r; });
  const A = (await L.login('aalkhathami', PW.admin)).token, T1 = (await L.login('t.ahmed', PW.t1)).token, T2 = (await L.login('t.saad', PW.t2)).token, HD = (await L.login('head1', PW.head)).token, ST = [A, T1, T2, HD];
  const tk = (k) => toks[k % toks.length];
  await run('المتدرب: بياناته وغيابه (30 معاً)', 200, 30, (k) => rpc('trainee_me', {}, tk(k)));
  await run('المتدرب: خدماته وإشعاراته (30 معاً)', 200, 30, (k) => rpc('svc_me', {}, tk(k)));
  await run('البحث في الحسابات (10 معاً)', 40, 10, (k) => rpc('acct_find', { p_q: String(446100000 + k * 7) }, ST[k % 4]));
  await run('لوحة الحسابات (4 معاً)', 16, 4, (k) => rpc('acct_board', { p_mine: false }, ST[k % 4]));
  await run('المحرومون غير المعالجين (4 معاً)', 8, 4, (k) => rpc('dreq_unresolved', {}, ST[k % 3]));
  await run('تنبيهات التحضير (4 معاً)', 12, 4, (k) => rpc('att_alerts', {}, ST[k % 4]));
  await run('حفظ الدرجات (20 معاً)', 100, 20, (k) => { const s = k % NS; return L.docMerge('gmarks', String(80000 + s), { g: { [tid((s * 6) % NT)]: { T1: 30 + (k % 20) } } }, s % 2 ? T1 : T2); });
  await run('حفظ التحضير (20 معاً)', 100, 20, (k) => { const s = k % NS; return L.docMerge('marks', String(80000 + s), { m: { [tid((s * 6) % NT)]: { [dk(dates[k % 30])]: 'ح' } } }, s % 2 ? T1 : T2); });
  const cols = ['accounts', 'sections', 'marks', 'notes', 'gsec', 'gmarks', 'meta', 'tacc', 'qrs', 'bosla', 'bviol', 'bcase', 'dreq', 'sreq', 'exc', 'dlist', 'rein', 'rstat', 'warnlog', 'gvis'];
  const all = async (t) => (await Promise.all(cols.map((c) => L.docList(c, t)))).every((r) => r.ok), has = sql(`select to_regprocedure('doc_state(text[])') is not null`) === 't';
  await run('تحديث دوري لصفحة مفتوحة دون تغيّر (20 صفحة)', 40, 20, async (k) => has ? rpc('doc_state', { p_cols: cols }, ST[k % 4]) : { ok: await all(ST[k % 4]) });
  await run('فتح الصفحة: تنزيل كل المجموعات (4 معاً)', 12, 4, async (k) => ({ ok: await all(ST[k % 4]) }));
  if (OUT) fs.writeFileSync(OUT, JSON.stringify(R, null, 1));
})();
