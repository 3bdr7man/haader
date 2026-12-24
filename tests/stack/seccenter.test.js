// مركز الأمان والحسابات: الصلاحية وصحة الأرقام والواجهة وصفحة الدخول للمغلق. بيانات مصطنعة، والفصل محاكى.
const { chromium } = require('playwright'); const L = require('./lib'); const { sql, check, login, rpc } = L; const { IDS, PW, N, id, seed } = require('./terms-seed');
const j = (o) => "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb", P = 'Old-Pass-77', SH = process.env.SHOTS;
const put = (c, i, d) => sql(`set haader.sys = '1'; insert into doc (col, id, data) values ('${c}', '${i}', ${j(d)}) on conflict (col, id) do update set data = excluded.data`);
const real = sql(`select pg_get_functiondef('riyadh_today()'::regprocedure)`), day = (d) => sql(`create or replace function riyadh_today() returns date language sql stable set search_path = public as $$ select date '${d}' $$`);
(async () => {
  const b = await chromium.launch(), errs = [];
  try {
    seed(); const pf = L.pwFields(P); for (let n = 1; n <= 6; n++) put('tacc', id(n), { id: id(n), name: N[n - 1], st: n === 6 ? 'disabled' : 'active', temp: false, ...pf });
    sql(`update term set starts = '2027-01-17', ends = '2027-06-23', starts_h = hijri_of('2027-01-17'), ends_h = hijri_of('2027-06-23') where id = '1448-2'; update trainee_account set last_login = now() where trainee_id in ('${id(1)}', '${id(2)}'); delete from sec_event; delete from term_close; delete from term_close_run; delete from svc_notif`);
    day('2027-01-08'); const T = {}; for (const [k, u] of [['admin', 'aalkhathami'], ['t1', 't.ahmed'], ['head', 'head1']]) T[k] = (await login(u, PW[k])).token;
    console.log('\n— الخادم —');
    for (const k of ['t1', 'head', 'none']) check(`${k}: لا يرى المركز`, !(await rpc('sec_center', {}, T[k])).ok);
    for (let i = 0; i < 40; i++) await rpc('login_fail', { p_user: 't.ahmed' }); await rpc('login_fail', { p_user: 'Secret-Pass-1' });
    check('المحاولات الفاشلة تُسجل بحد 30 للعنوان في الساعة', +sql('select count(*) from sec_event') === 30); check('والعنوان لا يُحفظ صريحاً، ولا الاسم غير المسجل', +sql(`select count(*) from sec_event where ip like '%.%' or login = 'secret-pass-1'`) === 0);
    sql('delete from sec_event where id > (select min(id) + 5 from sec_event)'); await rpc('login_fail', { p_user: 'Secret-Pass-1' }); check('فلا يظهر ما كُتب خطأً في خانة الاسم', sql(`select count(*) from sec_event where login is null`) === '1');
    let r = (await rpc('sec_center', {}, T.admin)).body; check('الأرقام مطابقة للقاعدة', r.acc.total === 6 && r.acc.active === 2 && r.acc.never === 3 && r.acc.manual === 1 && r.acc.staff === 5 && r.sec.fail24 === 7, r.acc); check('والتنبيه يذكر الحساب المتكرر', r.sec.top[0].login === 't.ahmed' && r.alerts.some((x) => /فاشلة متكررة/.test(x.t)), r.alerts);
    check('ولا بصمة ولا رمز في الرد', !/hash|salt|code_/i.test(JSON.stringify(r)));

    console.log('\n— الواجهة —');
    const c = await b.newContext({ timezoneId: 'Asia/Riyadh', locale: 'ar-SA', viewport: { width: 1280, height: 900 } }), p = await c.newPage(); p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
    const URL0 = 'http://127.0.0.1:8080/haader/?sb=' + encodeURIComponent(L.BASE), enter = async (q, u, w) => { await q.goto(URL0); await q.waitForSelector('#liU'); await q.fill('#liU', u); await q.fill('#liP', w); await q.click('#liB'); };
    const up = (q) => q.waitForFunction(() => typeof A !== 'undefined' && A.me && !document.querySelector('#shell').hidden, null, { timeout: 30000 });
    await enter(p, 'aalkhathami', PW.admin); await up(p); await p.waitForTimeout(800); check('الرابط في قائمة المسؤول', await p.locator('#nav a[data-v="seccenter"]').count() === 1);
    await p.evaluate(() => go('seccenter')); await p.waitForSelector('.sc-k'); check('النظرة العامة', /حسابات تكرر فشل الدخول/.test(await p.textContent('#main'))); if (SH) await p.screenshot({ path: SH + '/sc1.png', fullPage: true });
    for (const k of ['pw', 'perf', 'close']) { await p.click(`[data-act="sc-tab"][data-k="${k}"]`); await p.waitForTimeout(200); if (SH) await p.screenshot({ path: `${SH}/sc-${k}.png`, fullPage: true }); }
    check('الموعد والمعاينة ظاهران', /لأُغلق 5 حساباً/.test(await p.textContent('#main')), (await p.textContent('#main')).slice(0, 400));
    await p.click('[data-act="sc-edit"][data-t="1448-1"]'); await p.fill('#scC', '2027-01-20'); await p.fill('#scD', '١٠، 5'); if (SH) await p.screenshot({ path: SH + '/sc-edit.png' }); await p.click('[data-act="sc-save"]'); await p.waitForTimeout(900); check('حفظ الموعد وأيام الإشعار', sql(`select close_on || '|' || days::text from term_close where term = '1448-1'`) === '2027-01-20|{10,5}', sql(`select close_on || '|' || days::text from term_close`));
    await p.click('[data-act="sc-now"]'); await p.click('[data-act="sc-now-ok"]'); check('لا إغلاق بلا سبب', await p.locator('#modal').count() === 1 && sql('select count(*) from trainee_account where closed_term is not null') === '0');
    await p.fill('#scR', 'اعتماد النتائج'); await p.click('[data-act="sc-now-ok"]'); await p.waitForTimeout(1500); check('الإغلاق من الواجهة', sql('select count(*) from trainee_account where closed_term is not null') === '5');
    await p.click('[data-act="sc-rep"]'); await p.waitForSelector('#modal table'); check('التقرير', /أُغلق 5 حساباً، وتحقق الخادم من إغلاق 5/.test(await p.textContent('#modal'))); if (SH) await p.screenshot({ path: SH + '/sc-rep.png' }); await p.click('#modal [data-act="modal-close"]');
    await p.evaluate(() => go('taccs')); await p.waitForTimeout(900); check('شاشة الحسابات تسميه «مغلق بنهاية الفصل»', (await p.textContent('#main')).includes('مغلق بنهاية الفصل')); await p.evaluate(() => go('seccenter')); await p.waitForTimeout(300);
    const m = await b.newContext({ timezoneId: 'Asia/Riyadh', locale: 'ar-SA', viewport: { width: 390, height: 844 }, isMobile: true }), q = await m.newPage(); q.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
    await enter(q, id(1), P); await q.waitForFunction(() => { const e = document.querySelector('#liE'); return e && !e.hidden; }, null, { timeout: 15000 }); const msg = await q.textContent('#liE'); check('المتدرب يرى السبب وموعد العودة', /أُغلق حسابك بنهاية/.test(msg) && /2027\/01\/17/.test(msg), msg); if (SH) await q.screenshot({ path: SH + '/closed-login.png' });
    await enter(q, id(6), P); await q.waitForTimeout(1500); check('والمعطل يدوياً يرى رسالته', /معطّل/.test(await q.textContent('#liE')));
    await p.click('[data-act="sc-list"]'); await p.waitForSelector('[data-act="sc-one"]'); await p.click(`[data-act="sc-one"][data-id="${id(2)}"]`); await p.fill('#scR', 'استكمال مقرر'); await p.click('[data-act="sc-one-ok"]'); await p.waitForTimeout(1200); check('إعادة حساب واحد', sql(`select st from trainee_account where trainee_id = '${id(2)}'`) !== 'disabled');
    await p.click('[data-act="sc-undo"]'); await p.fill('#scR', 'خطأ في الموعد'); await p.click('[data-act="sc-undo-ok"]'); await p.waitForTimeout(1500); check('التراجع يعيد الباقين', sql('select count(*) from trainee_account where closed_term is not null') === '0');
    await enter(q, id(1), P); await q.waitForTimeout(3000); check('ثم يدخل المتدرب', await q.locator('#liU:visible').count() === 0);
    const c2 = await b.newContext({ viewport: { width: 390, height: 844 } }), t = await c2.newPage(); await enter(t, 't.ahmed', PW.t1); await up(t); await t.waitForTimeout(600); check('المدرب بلا رابط، والعنوان المباشر لا يعرض شيئاً', await t.locator('#nav a[data-v="seccenter"]').count() === 0 && await t.evaluate(() => { go('seccenter'); return !document.querySelector('.sc-k'); }));
    await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(400); check('على الجوال دون تمرير أفقي', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); if (SH) await p.screenshot({ path: SH + '/sc-m.png' });
    check('لا أخطاء في الصفحة', !errs.length, errs);
  } finally { sql(real); await b.close(); }
  L.done('مركز الأمان والحسابات');
})();
