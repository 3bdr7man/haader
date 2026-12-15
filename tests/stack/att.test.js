// متابعة التحضير غير المكتمل واستكماله: الحالات الاثنتا عشرة المطلوبة، على الخادم المحلي وفي متصفح. بيانات مصطنعة.
const { chromium, devices } = require('playwright');
const L = require('./lib'); const { sql, check } = L; const { PW, IDS, id, N, seed } = require('./terms-seed');
const OUT = process.env.OUT || '/tmp/att'; require('fs').mkdirSync(OUT, { recursive: true });
const URL0 = 'http://127.0.0.1:8080/haader/?sb=' + encodeURIComponent(L.BASE);
const j = (o) => "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb";
const dk = (d) => 'd' + d.slice(6) + d.slice(3, 5) + d.slice(0, 2);
let D = {}, K = 0;
/* تقويم حول اليوم: D1 الأقدم إلى D5 الأحدث، كلها أيام تدريب سابقة، وH إجازة، وF يوم قادم */
function data() {
  seed();
  const cal = JSON.parse(sql(`select term_calendar_rows(riyadh_today() - 24, riyadh_today() + 12)`)), t = +sql('select dreq_today_serial()');
  const past = cal.filter((r) => r[0] < t && r[5] === 'نعم').slice(-7), fut = cal.filter((r) => r[0] > t && r[5] === 'نعم');
  const H = past.pop(), HD = cal.find((r) => r[0] === H[0]); HD[4] = 'إجازة إضافية'; HD[5] = 'لا';
  const [d1, d2, d3, d4, d5, d6] = past.map((r) => r[1]); D = { d1, d2, d3, d4, d5, d6, h: HD[1], f: fut[0][1], x: cal.find((r) => r[5] === 'لا' && r[0] < t)[1] };
  sql(`update doc set data = ${j({ rows: cal })} where col = 'meta' and id = 'calendar'`);
  const meets = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'].map((day) => ({ day, start: '08:00', dur: 100 }));
  const set = (c, dates, mk) => { sql(`update doc set data = data || ${j({ dates, meets })} where col = 'sections' and id = '${c}'`); sql(`update doc set data = ${j({ m: mk })} where col = 'marks' and id = '${c}'`); };
  // 63854: d1 بلا تحضير، d2 جزئي (1 حاضر، 2 غائب)، d3 مكتمل (فيه مستأذن)، h إجازة، f قادم. المتدرب 4 منسحب
  set('63854', [d1, d2, d3, D.h, D.f], { [id(1)]: { [dk(d2)]: 'ح', [dk(d3)]: 'ح' }, [id(2)]: { [dk(d2)]: 'غ', [dk(d3)]: 'س' }, [id(3)]: { [dk(d3)]: 'ح' }, [id(4)]: { [dk(d3)]: 'سحب' } });
  set('63857', [d1, d4, d5, d6], { [id(5)]: { [dk(d1)]: 'ح' }, [id(6)]: { [dk(d1)]: 'غ' } });          // d1 مكتمل هنا وغير محضر في 63854
  set('74306', [d1], {});
  sql(`insert into doc (col, id, data) values ('meta', 'excuses', ${j({ rows: [{ crn: '63854', id: id(2), date: d3, reason: 'موعد' }] })})`);
  sql(`truncate att_log, att_alert`);
}
const st = (c) => Object.fromEntries(sql(`select date_h || '=' || state || ':' || n_miss from att_days('${c}')`).split('\n').map((x) => x.split('=')));
const mark = (c, n, d) => sql(`select coalesce(data->'m'->'${id(n)}'->>'${dk(d)}', '') from doc where col = 'marks' and id = '${c}'`);
const al = (c, d, k = 'status') => sql(`select ${k} from att_alert where crn = '${c}' and date_h = '${d}'`);
const allowPast = () => sql(`select set_config('haader.sys', '1', false); update doc set data = jsonb_set(data, '{perms}', '{"past": true}') where col = 'accounts' and id = '${IDS.t1}'`);
const op = () => 'TESTOP-' + (++K) + '-' + Date.now().toString(36);

(async () => {
  data(); const t1 = (await L.login('t.ahmed', PW.t1)).token, t2 = (await L.login('t.saad', PW.t2)).token, ad = (await L.login('aalkhathami', PW.admin)).token, hd = (await L.login('head1', PW.head)).token, vw = (await L.login('user_999', PW.view)).token;
  const save = async (tk, crn, d, set, kind, over, seen) => { const i = op(), r = await L.rpc('att_save', { p_id: i, p_crn: crn, p_date: d, p_set: set, p_kind: kind || 'sel', p_over: !!over, p_seen: seen || {} }, tk); if (!r.ok) return { err: r.body.message, st: r.status }; return Object.assign({ op: i }, (await L.rpc('att_verify', { p_id: i }, tk)).body); };
  console.log('\n— الاكتشاف —');
  const a = st('63854'), b = st('63857');
  check('1) يوم لم يُحضَّر إطلاقاً، والمنسحب خارج العدد', a[D.d1] === 'none:3', a);
  check('2) يوم حُضّر بعض متدربيه فقط', a[D.d2] === 'part:1', a);
  check('3) شعبة لم تُحضَّر وبقية الشعب محضرة في اليوم نفسه', a[D.d1].startsWith('none') && b[D.d1] === 'done:0', [a, b]);
  check('9) الإجازة واليوم القادم بلا تنبيه', a[D.h].startsWith('off') && a[D.f].startsWith('wait'), a);
  let r = (await L.rpc('att_alerts', {}, t1)).body; const rowsOf = (x) => x.rows.map((y) => y.crn + '|' + y.date_h);
  check('التنبيهات لشعب المدرب وحدها، وبعددها', rowsOf(r).length === 5 && rowsOf(r).every((x) => !x.startsWith('74306')) && r.rows.every((x) => x.may), rowsOf(r));
  check('رئيس القسم يراها للاطلاع', (await L.rpc('att_alerts', {}, hd)).body.rows.length === 6 && (await L.rpc('att_alerts', {}, hd)).body.rows.every((x) => !x.may));
  await L.rpc('att_seen', { p_keys: rowsOf(r) }, t1); r = (await L.rpc('att_alerts', {}, t1)).body;
  check('التنبيه لا يتكرر: صف واحد لكل يوم وشعبة، وعُلِّم مقروءاً', r.rows.length === 5 && r.rows.every((x) => x.seen_at) && sql('select count(*) from att_alert') === '6');

  console.log('\n— الحفظ الجماعي —');
  r = await save(t1, '63854', D.d1, { [id(1)]: 'ح', [id(2)]: 'ح', [id(3)]: 'ح' }, 'all_p');
  check('4) تحضير الجميع حاضر', r.status === 'ok' && r.n_saved === 3 && [1, 2, 3].every((n) => mark('63854', n, D.d1) === 'ح') && mark('63854', 4, D.d1) === '', r);
  check('10) التنبيه أُغلق باسم المدرب وبقي في السجل', al('63854', D.d1) === 'done' && al('63854', D.d1, 'closed_by') === 'مدرب أول', al('63854', D.d1, 'closed_by'));
  r = await save(t1, '63857', D.d4, { [id(5)]: 'غ', [id(6)]: 'غ' }, 'all_a');
  check('5) تسجيل الجميع غائب', r.status === 'ok' && mark('63857', 5, D.d4) === 'غ' && mark('63857', 6, D.d4) === 'غ', r);
  check('الإجراء على اليوم والشعبة المحددين فقط', mark('63857', 5, D.d5) === '' && mark('63857', 5, D.d1) === 'ح' && st('63857')[D.d5] === 'none:2');
  r = await save(t1, '63854', D.d2, { [id(1)]: 'غ', [id(2)]: 'ح', [id(3)]: 'ح' }, 'all_p');
  check('6) المتبقون فقط: الحالات السابقة لم تتغير ولو طُلبت', mark('63854', 1, D.d2) === 'ح' && mark('63854', 2, D.d2) === 'غ' && mark('63854', 3, D.d2) === 'ح' && r.n_saved === 1 && r.n_kept === 2 && r.status === 'partial', r);

  console.log('\n— الفردي والتعديل —');
  r = await save(t1, '63857', D.d5, { [id(5)]: 'ح' }, 'one');
  check('7) متدرب واحد وحده، والتنبيه صار جزئياً', r.status === 'ok' && r.n_saved === 1 && mark('63857', 6, D.d5) === '' && al('63857', D.d5, 'state') === 'part' && al('63857', D.d5, 'n_miss') === '1', r);
  r = await save(t1, '63857', D.d5, { [id(5)]: 'غ' }, 'edit', true, { [id(5)]: 'ح' });
  check('8) مدرب بلا صلاحية الأيام السابقة لا يعدّل حالة مسجلة', r.st === 403 && mark('63857', 5, D.d5) === 'ح', r);
  allowPast();
  r = await save(t1, '63857', D.d5, { [id(5)]: 'غ' }, 'edit', true, { [id(5)]: 'س' });
  check('8) لا تُستبدل حالة تغيّرت بعد أن رآها المدرب', mark('63857', 5, D.d5) === 'ح' && r.lines[0].res === 'changed', r);
  r = await save(t1, '63854', D.d3, { [id(2)]: 'غ', [id(1)]: 'غ' }, 'edit', true, { [id(2)]: 'س', [id(1)]: 'ح' });
  check('8) بالصلاحية: التعديل ينجح وتُحفظ الحالة السابقة والجديدة', r.status === 'ok' && mark('63854', 2, D.d3) === 'غ' && sql(`select (l->>'old') || (l->>'new') || (l->>'now') from att_log, jsonb_array_elements(lines) l where id = '${r.op}' and l->>'id' = '${id(2)}'`) === 'سغغ', r);
  check('والاستئذان الملغى رُفع من سجل الاستئذان', sql(`select jsonb_array_length(data->'rows') from doc where col = 'meta' and id = 'excuses'`) === '0');

  console.log('\n— الضوابط —');
  for (const [n, f, rx] of [['مدرب آخر', () => save(t2, '63857', D.d6, { [id(5)]: 'ح' }), /غير مسندة/], ['مسؤول المنصة في شعبة لها مدرب', () => save(ad, '63857', D.d6, { [id(5)]: 'ح' }), /غير مسندة/], ['رئيس القسم', () => save(hd, '63857', D.d6, { [id(5)]: 'ح' }), /غير مسندة/], ['حساب الاطلاع', () => save(vw, '63857', D.d6, { [id(5)]: 'ح' }), /غير مسندة/],
    ['يوم إجازة', () => save(t1, '63854', D.h, { [id(1)]: 'ح' }), /لا تدريب/], ['يوم قادم', () => save(t1, '63854', D.f, { [id(1)]: 'ح' }), /لم يحن/], ['تاريخ خارج التقويم', () => save(t1, '63854', '01/01/1440', { [id(1)]: 'ح' }), /غير موجود في التقويم/], ['يوم لا تدريب فيه للشعبة', () => save(t1, '63854', D.d4, { [id(1)]: 'ح' }), /لا تدريب للشعبة/]]) { const x = await f(); check('مرفوض: ' + n, rx.test(x.err || ''), x); }
  r = await save(t1, '63854', D.d2, { [id(4)]: 'ح', 446999999: 'ح', [id(3)]: 'س' }); check('المنسحب، ومن ليس في الشعبة، والحالة غير المقبولة: لا تُكتب', r.n_saved === 0 && mark('63854', 4, D.d2) === '' && mark('63854', 3, D.d2) === 'ح' && r.status === 'fail', r.lines);
  const o = op(), body = { p_id: o, p_crn: '63857', p_date: D.d6, p_set: { [id(5)]: 'ح' }, p_kind: 'one' }; await L.rpc('att_save', body, t1); const again = await L.rpc('att_save', body, t1);
  check('11) إعادة الطلب نفسه لا تكرر السجل', again.body.again === true && sql(`select count(*) from att_log where id = '${o}'`) === '1' && sql(`select count(*) from doc, jsonb_object_keys(data->'m'->'${id(5)}') k where col = 'marks' and id = '63857' and k = '${dk(D.d6)}'`) === '1');
  sql(`update doc set data = data #- '{m,${id(5)},${dk(D.d6)}}' where col = 'marks' and id = '63857'`);
  const [r1, r2] = await Promise.all([save(t1, '63857', D.d6, { [id(5)]: 'ح' }, 'one'), save(t1, '63857', D.d6, { [id(5)]: 'غ' }, 'one')]), win = mark('63857', 5, D.d6);
  check('جهازان في اللحظة نفسها: الأول يبقى والثاني لا يمحوه', [r1, r2].filter((x) => x.lines[0].res === 'saved').length === 1 && [r1, r2].filter((x) => x.lines[0].res === 'kept').length === 1 && (win === 'ح' ? r1 : r2).lines[0].res === 'saved', [r1.lines, r2.lines, win]);
  const lost = op(); await L.rpc('att_save', { p_id: lost, p_crn: '63857', p_date: D.d6, p_set: { [id(6)]: 'ح' } }, t1); sql(`update doc set data = data #- '{m,${id(6)},${dk(D.d6)}}' where col = 'marks' and id = '63857'`);
  check('12) التحقق يكشف ما لم يبق في القاعدة', (await L.rpc('att_verify', { p_id: lost }, t1)).body.status === 'fail');
  check('السجل باسم المدرب والوقت والعدد', sql(`select count(*) from att_log where by_name = 'مدرب أول' and at is not null and n_target > 0 and course <> '' and week <> ''`) === sql('select count(*) from att_log'));
  check('والسجل العام يحوي العمليات', +sql(`select count(*) from doc, jsonb_array_elements(data->'rows') r where col = 'meta' and id = 'audit' and r->>7 = 'تحضير جماعي'`) >= 5);
  check('سجل العمليات لا يظهر لمدرب آخر', (await L.rpc('att_log_list', {}, t2)).body.length === 0 && (await L.rpc('att_log_list', {}, t1)).body.length >= 8);
  check('الجداول غير متاحة مباشرة', !(await L.req('/rest/v1/att_log?select=*', { token: t1 })).ok && !(await L.req('/rest/v1/att_alert?select=*', { token: t1 })).ok && !(await L.rpc('att_sync', {}, t1)).ok);
  sql(`update doc set data = jsonb_set(data, '{rows}', (select jsonb_agg(case when r->>1 = '${D.d5}' then jsonb_set(jsonb_set(r, '{4}', '"توقف تدريبي"'), '{5}', '"لا"') else r end) from jsonb_array_elements(data->'rows') r)) where col = 'meta' and id = 'calendar'`); sql('select att_sync()');
  check('تعديل التقويم إلى توقف: التنبيه يُلغى والكشف السابق محفوظ', al('63857', D.d5) === 'void' && mark('63857', 5, D.d5) === 'ح', al('63857', D.d5));

  /* ================= الواجهة ================= */
  data(); const br = await chromium.launch(), errs = [];
  const openAs = async (u, pw, o2) => { const c = await br.newContext(Object.assign({ timezoneId: 'Asia/Riyadh', locale: 'ar-SA', viewport: { width: 1360, height: 900 } }, o2 || {})); if (process.env.SBJS) await c.route('https://cdn.jsdelivr.net/**', (x) => x.fulfill({ path: process.env.SBJS, contentType: 'text/javascript' }));
    const p = await c.newPage(); p.on('pageerror', (e) => errs.push(String(e).slice(0, 300))); await p.goto(URL0); await p.waitForSelector('#liU'); await p.fill('#liU', u); await p.fill('#liP', pw); await p.click('#liB'); await p.waitForFunction(() => typeof A !== 'undefined' && A.me && A.fresh, null, { timeout: 30000 }); return p; };
  const main = (p) => p.evaluate(() => document.getElementById('main').innerText), wait = (p, rx) => p.waitForFunction((s) => new RegExp(s).test(document.getElementById('main').innerText), rx, { timeout: 15000 });
  const p = await openAs('t.ahmed', PW.t1); console.log('\n— الواجهة —');
  await p.waitForFunction(() => !document.getElementById('toast').hidden, null, { timeout: 15000 });
  check('إشعار واحد عند الفتح بعدد الكشوف', /5 كشوف لم يكتمل/.test(await p.evaluate(() => document.getElementById('toast').innerText)), await p.evaluate(() => document.getElementById('toast').innerText));
  await p.evaluate(() => go('home')); await p.waitForSelector('#atPanel');
  let k = await p.evaluate(() => [...document.querySelectorAll('#atPanel .at-k b')].map((x) => +x.textContent));
  check('لوحة التحكم: أيام، وكشوف، وجزئية، ومتدربون', k.join() === '4,4,1,10', k); await p.screenshot({ path: OUT + '/at-home.png', fullPage: true });
  check('الشارة في القائمة', await p.$eval('#nav a[data-v="attdue"] i', (e) => e.textContent) === '5');
  const same = await p.evaluate(() => HAADER_ATT.rows(true).map((r) => [r.crn, r.d, r.k, r.miss].join('|')).sort().join(';')), srv = sql(`select string_agg(crn || '|' || date_h || '|' || state || '|' || case when state = 'off' then 0 else n_miss end, ';') from (select * from att_days() where crn in ('63854', '63857')) x`).split(';').sort().join(';');
  check('الاكتشاف في الصفحة يطابق الخادم في كل يوم وشعبة', same === srv, [same, srv]);
  await p.click('#atPanel [data-act="at-go"]'); await p.waitForSelector('.at-card'); check('بطاقات التنبيه ببياناتها وأزرارها', (await p.$$('.at-card')).length === 5 && (await p.$$('.at-card [data-rest]')).length === 1 && /حُضّرت شعب أخرى لك في هذا اليوم/.test(await main(p))); await p.screenshot({ path: OUT + '/at-due.png', fullPage: true });
  // جزئي: المتبقون فقط
  await p.click(`.at-card [data-rest][data-d="${D.d2}"]`); await p.waitForSelector('.at-bulk');
  check('الجزئي: يعرض غير المحضرين وحدهم', (await p.$$('.at-lr:not(.h)')).length === 1 && /غير المحضرين \(1\)/.test(await main(p))); await p.screenshot({ path: OUT + '/at-fill.png', fullPage: true });
  await p.click('.at-big [data-c="ح"]'); await p.waitForSelector('#modal'); const mt = await p.evaluate(() => document.getElementById('modal').innerText);
  check('التأكيد: التاريخ والمقرر والشعبة والعدد والنوع', mt.includes(D.d2) && /التوجيه والتحويل 1/.test(mt) && /63854/.test(mt) && /1 غير محضر/.test(mt) && /حاضر/.test(mt) && /لن تتغير/.test(mt), mt); await p.screenshot({ path: OUT + '/at-ask.png' });
  check('قبل التأكيد لا يُحفظ شيء', mark('63854', 3, D.d2) === ''); await p.click('[data-act="at-yes"]'); await wait(p, 'وتم التحقق منه');
  check('المتبقون حُفظوا، والمسجلون كما هم، في القاعدة', mark('63854', 3, D.d2) === 'ح' && mark('63854', 1, D.d2) === 'ح' && mark('63854', 2, D.d2) === 'غ'); await p.screenshot({ path: OUT + '/at-done.png', fullPage: true });
  await p.click('[data-act="at-back"]'); check('التنبيه اختفى بعد الاكتمال', (await p.$$('.at-card')).length === 4 && await p.$eval('#nav a[data-v="attdue"] i', (e) => e.textContent) === '4');
  // فردي + بحث + مجموعة
  await p.click(`.at-card [data-crn="63854"][data-d="${D.d1}"]`); await p.waitForSelector('#atQ'); await p.fill('#atQ', 'سعد'); await p.waitForFunction(() => document.querySelectorAll('.at-lr:not(.h)').length === 1); check('البحث بالاسم', true); await p.fill('#atQ', id(3)); await p.waitForFunction((n) => { const r = document.querySelectorAll('.at-lr:not(.h)'); return r.length === 1 && r[0].innerText.includes(n); }, N[2]); check('البحث بالرقم التدريبي', true); await p.fill('#atQ', ''); await p.waitForFunction(() => document.querySelectorAll('.at-lr:not(.h)').length === 3);
  await p.click(`[data-act="at-one"][data-id="${id(1)}"][data-c="غ"]`); await wait(p, 'وتم التحقق منه'); check('فردي: حُفظ متدرب واحد وحده', mark('63854', 1, D.d1) === 'غ' && mark('63854', 2, D.d1) === '');
  await p.click('[data-change="at-selall"]'); await p.waitForSelector('.at-selb.on'); check('تحديد مجموعة', /المحددون: 2/.test(await main(p))); await p.click('[data-act="at-sel"][data-c="ح"]'); await p.click('[data-act="at-yes"]'); await wait(p, 'حُفظ تحضير متدربان|حُفظ تحضير متدربين|متدربان وتم'); check('المجموعة حُفظت دون تغيير الأول', mark('63854', 2, D.d1) === 'ح' && mark('63854', 3, D.d1) === 'ح' && mark('63854', 1, D.d1) === 'غ');
  await p.click('[data-act="at-show"][data-v="1"]'); check('بلا صلاحية: زر التعديل معطل مع السبب', await p.$eval('[data-act="at-edit"]', (e) => e.disabled && /صلاحية/.test(e.title)));
  // انقطاع الاتصال
  await p.click('[data-act="at-back"]'); await p.click(`.at-card [data-crn="63857"][data-d="${D.d4}"]`); await p.waitForSelector('.at-bulk'); await p.route('**/rpc/att_save', (x) => x.abort()); await p.click('.at-big [data-c="غ"]'); await p.click('[data-act="at-yes"]'); await wait(p, 'لم يُحفظ التحضير');
  check('انقطاع الاتصال: لا رسالة نجاح ولا تغيير في الكشف', mark('63857', 5, D.d4) === '' && await p.evaluate((d) => !H.code(A.m, '63857', '446000005', d), D.d4)); await p.unroute('**/rpc/att_save'); await p.click('.at-big [data-c="غ"]'); await p.click('[data-act="at-yes"]'); await wait(p, 'وتم التحقق منه'); check('والإعادة بعد عودته تنجح', mark('63857', 5, D.d4) === 'غ' && mark('63857', 6, D.d4) === 'غ');
  // التقرير والسجلات
  await p.click('[data-act="at-back"]'); await p.click('[data-act="at-tab"][data-k="rep"]'); await p.waitForSelector('[data-change="at-f"][data-k="state"]'); const n0 = (await p.$$('tr.at-r')).length; await p.selectOption('[data-k="state"]', ''); await p.waitForTimeout(200); const tx = await main(p);
  check('التقرير: المرشحات السبعة، وغير المكتمل ثم كل الحالات', n0 === 2 && (await p.$$('tr.at-r')).length === 8 && (await p.$$('.at-f select')).length === 7 && /لا تدريب/.test(tx) && /إجازة إضافية/.test(tx), [n0, (await p.$$('tr.at-r')).length]); await p.screenshot({ path: OUT + '/at-rep.png', fullPage: true });
  await p.selectOption('[data-k="crn"]', '63857'); await p.waitForTimeout(200); check('التصفية بالشعبة', (await p.$$('tr.at-r')).length === 4); await p.selectOption('[data-k="state"]', 'none'); await p.waitForTimeout(200); await p.click('tr.at-r td:nth-child(3)'); await p.waitForSelector('.at-bulk'); check('الضغط على سجل يفتح صفحة الاستكمال', true); await p.click('[data-act="at-back"]');
  await p.click('[data-act="at-fx"]'); await p.click('[data-act="at-tab"][data-k="hist"]'); await wait(p, 'سجل التنبيهات \\(5\\)'); check('سجل التنبيهات يحفظ المغلق منها', /اكتمل التحضير/.test(await main(p))); await p.screenshot({ path: OUT + '/at-hist.png', fullPage: true });
  await p.click('[data-act="at-tab"][data-k="log"]'); await wait(p, 'سجل العمليات \\(4\\)'); await p.click('[data-act="at-det"]'); await p.waitForSelector('#modal table.at-t'); check('تفاصيل العملية: قبل، والمطلوب، والمحفوظ', /المحفوظ الآن/.test(await p.evaluate(() => document.getElementById('modal').innerText))); await p.screenshot({ path: OUT + '/at-log.png' }); await p.click('#modal [data-act="modal-close"]');
  await p.reload(); await p.waitForFunction(() => typeof A !== 'undefined' && A.me && A.fresh); await p.waitForTimeout(2500); check('لا يتكرر الإشعار نفسه بعد إعادة الفتح', !/لم يكتمل تحضير/.test(await p.evaluate(() => document.getElementById('toast').hidden ? '' : document.getElementById('toast').innerText)));
  // تعديل المسجل مع التحضير الجماعي: صراحة وبموافقة
  allowPast(); await p.reload(); await p.waitForFunction(() => typeof A !== 'undefined' && A.me && A.fresh && A.me.perms.past);
  await p.evaluate((d) => ACT['at-open']({ dataset: { crn: '63857', d } }), D.d5); await p.click(`[data-act="at-one"][data-id="${id(5)}"][data-c="غ"]`); await wait(p, 'وتم التحقق منه'); await p.click('[data-change="at-over"]'); await p.click('.at-big [data-c="ح"]'); await p.waitForSelector('#atSure'); await p.click('[data-act="at-yes"]'); await p.waitForTimeout(300);
  check('تعديل المسجل جماعياً لا يمر دون موافقة صريحة', mark('63857', 5, D.d5) === 'غ' && !!(await p.$('#modal'))); await p.screenshot({ path: OUT + '/at-over.png' }); await p.check('#atSure'); await p.click('[data-act="at-yes"]'); await wait(p, 'متدربان|متدربين'); check('وبالموافقة يُعدَّل ويُسجَّل السابق', mark('63857', 5, D.d5) === 'ح' && sql(`select count(*) from att_log, jsonb_array_elements(lines) l where over and l->>'old' = 'غ' and l->>'new' = 'ح'`) === '1');
  await p.click('[data-act="at-show"][data-v="1"]'); await p.click(`[data-act="at-edit"][data-id="${id(6)}"]`); await p.click('[data-act="at-edit-ok"][data-c="غ"]'); await wait(p, 'تعديل حالة مسجلة'); check('تعديل حالة متدرب واحد من الواجهة', mark('63857', 6, D.d5) === 'غ');
  // الكشف اليومي يستعمل المسار الآمن نفسه
  await p.evaluate((d) => { A.pastOpen = true; A.crn = '63857'; A.date = d; go('roll'); }, D.d6); sql(`update doc set data = jsonb_deep_merge(data, ${j({ m: { [id(5)]: { [dk(D.d6)]: 'غ' } } })}) where col = 'marks' and id = '63857'`); await p.click('[data-act="fill"]'); await p.waitForSelector('#modal'); await p.click('[data-act="at-yes"]'); await p.waitForTimeout(2500);
  check('«تحضير الباقين» في الكشف اليومي لا يمحو ما سجّله جهاز آخر', mark('63857', 5, D.d6) === 'غ' && mark('63857', 6, D.d6) === 'ح', [mark('63857', 5, D.d6), mark('63857', 6, D.d6)]);
  // الجوال، ورئيس القسم
  sql(`update doc set data = ${j({ m: {} })} where col = 'marks' and id = '63857'`); const m = await openAs('t.ahmed', PW.t1, devices['iPhone 13']); for (const v of ['home', 'attdue']) { await m.evaluate((x) => go(x), v); await m.waitForTimeout(300); check('الجوال بلا تمرير أفقي: ' + v, await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 1); } await m.click('.at-card [data-act="at-open"]'); await m.waitForSelector('.at-bulk'); await m.waitForTimeout(300); check('الجوال: صفحة الاستكمال', await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 1); await m.screenshot({ path: OUT + '/at-m.png', fullPage: true });
  const h = await openAs('head1', PW.head); await h.evaluate(() => go('attdue')); await h.waitForSelector('.at-card'); check('رئيس القسم: اطلاع بلا أزرار تحضير', !(await h.evaluate(() => document.getElementById('main').innerText)).includes('استكمال التحضير')); await h.click('.at-card [data-act="at-open"]'); await h.waitForTimeout(200); check('ولا حفظ من صفحة الكشف', !(await h.$('.at-bulk')) && !(await h.$('[data-act="at-one"]')));
  check('لا أخطاء JavaScript', !errs.length, errs.slice(0, 4)); await br.close(); L.done('متابعة التحضير');
})().catch((e) => { console.error(e); process.exit(1); });
