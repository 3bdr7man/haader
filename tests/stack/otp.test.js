// استعادة كلمة المرور ذاتياً برمز التحقق، وإشعار المسؤول: الخادم والوظيفة والواجهة. بيانات مصطنعة.
const { chromium } = require('playwright');
const L = require('./lib'); const { sql, check, login, rpc, req } = L;
const { IDS, PW, N, id, seed } = require('./terms-seed');
const host = require('./fn-host');
const crypto = require('crypto');
const OUT = process.env.OUT || '/tmp/otp-ui'; require('fs').mkdirSync(OUT, { recursive: true });
const F = (b, ip) => req('/functions/v1/pw-otp', { method: 'POST', body: b, headers: { 'x-forwarded-for': ip || '10.0.0.1' } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  seed(); sql(`truncate pw_otp, pw_otp_ip, pw_reset, svc_notif, trainee_recovery`);
  const T1 = id(1), T2 = id(2), P0 = 'Old-Pass-77', sys = `set haader.sys = '1';`;
  const j = (o) => "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb";
  for (const [k, n] of [[T1, N[0]], [T2, N[1]], [id(3), N[2]]]) sql(`${sys} insert into doc (col, id, data) values ('tacc', '${k}', ${j({ id: k, name: n, st: 'active', temp: false, ...L.pwFields(P0) })})`);
  sql(`${sys} update doc set data = data || '{"email":"t.ahmed@example.org"}' where col = 'accounts' and id = '${IDS.t1}'; insert into trainee (id, name) values ('${T2}', 'x') on conflict (id) do nothing; update trainee set mobile = '0551234567', email = 'Second@Example.org' where id = '${T2}'`);
  const f = await host(), mail = (t) => t + '@tvtc.edu.sa';
  const fresh = () => sql(`update pw_otp set at = at - interval '2 hours'; truncate pw_otp_ip`), day = () => sql(`truncate pw_otp, pw_otp_ip`);
  const old = await login(T1, P0), old2 = await login(T1, P0); check('الدخول بالكلمة القديمة من جهازين', old.ok && old2.ok, old.err);

  console.log('\n— التحقق من الهوية وإرسال الرمز —');
  let r = await req('/functions/v1/pw-otp'); check('القنوات: البريد مفعّل والجوال غير مفعّل حتى يُربط مزود', r.body.email === true && r.body.sms === false, r.body);
  r = await F({ login: T1, contact: mail(T1) }); await sleep(250);
  check('بيانات صحيحة: أُرسل رمز من 6 أرقام إلى البريد المسجل وحده', r.ok && f.mails.length === 1 && f.mails[0].to.length === 1 && f.mails[0].to[0].email === mail(T1) && /^\d{6}$/.test(f.code()), r.body);
  const good = r.body, code = f.code();
  check('الرد لا يحمل الرمز ولا البريد', Object.keys(good).sort().join() === 'id,ok');
  const bad = []; for (const [i, b] of [[T1, mail(T2)], [T1, 'x@gmail.com'], ['449999999', mail('449999999')], [T2, '0551234567'], [mail(T1), mail(T1)], ["' or 1=1--", "a@b.co"]].entries()) bad.push(await F({ login: b[0], contact: b[1] }, '10.0.1.' + i));
  await sleep(200); check('الرقم مع بريد غير مسجل، ورقم غير موجود، والبريد دون الرقم، ومحاولة حقن: الرد نفسه ولا رسالة', bad.every((x) => x.ok && Object.keys(x.body).sort().join() === 'id,ok') && f.mails.length === 1, bad.map((x) => x.body));
  r = await F({ login: T1, contact: '' }); check('الرقم التدريبي وحده يُرفض', r.status === 400);
  check('لا يُحفظ الرمز نصاً', !sql(`select coalesce(string_agg(row_to_json(o)::text, ''), '') from pw_otp o`).includes('"' + code + '"') && sql(`select count(*) from pw_otp`) === '1');
  r = await F({ login: T1, contact: mail(T1) }); await sleep(200); check('طلب ثانٍ خلال دقيقة لا يُرسل رسالة', r.ok && f.mails.length === 1);
  const tm = async (b, ip) => { const t = process.hrtime.bigint(); await F(b, ip); return Number(process.hrtime.bigint() - t) / 1e6; };
  day(); f.st.delay = 600; const a1 = await tm({ login: T2, contact: 'second@example.org' }, '10.1.1.1'), a2 = await tm({ login: T2, contact: 'no@example.org' }, '10.1.1.2'); f.st.delay = 0; await sleep(700);
  check('زمن الرد لا ينتظر إرسال البريد، فلا يكشف وجود الحساب', a1 < 400 && Math.abs(a1 - a2) < 150, [a1, a2]);
  check('البريد المسجل يدوياً يُقبل مهما كانت حالة الأحرف', f.mails[f.mails.length - 1].to[0].email === 'second@example.org');
  check('الجوال المسجل يُطابق بصيغه المختلفة عند تفعيل قناته', JSON.parse(sql(`truncate pw_otp; select otp_begin('${T2}', '+966 55 123 4567', 'z', array['email','sms'])`)).to === '+966551234567' && !JSON.parse(sql(`truncate pw_otp; select otp_begin('${T2}', '0559999999', 'z', array['email','sms'])`)).to);

  console.log('\n— صحة الرمز وحدوده —');
  const V = (i, c) => rpc('otp_verify', { p_id: i, p_code: c }), get = async (t, c) => { const x = await F({ login: t, contact: c || mail(t) }, '10.2.' + Math.floor(Math.random() * 250) + '.9'); await sleep(200); return { id: x.body.id, code: f.code() }; };
  day(); let o = await get(T1); const wrong = String((+o.code + 1) % 1000000).padStart(6, '0');
  const w = []; for (let i = 0; i < 5; i++) w.push((await V(o.id, wrong)).body.ok); r = await V(o.id, o.code);
  check('بعد 5 محاولات خاطئة لا يُقبل حتى الرمز الصحيح', w.every((x) => x === false) && r.body.ok === false, [w, r.body]);
  day(); o = await get(T1); sql(`update pw_otp set exp = now() - interval '1 second'`); check('الرمز المنتهي لا يُقبل', (await V(o.id, o.code)).body.ok === false);
  day(); o = await get(T1); const o2 = await get(T2); check('رمز متدرب لا يصلح لطلب غيره', (await V(o.id, o2.code)).body.ok === false || o.code === o2.code);
  check('معرّف طلب عشوائي مرفوض بالرد نفسه', JSON.stringify((await V(crypto.randomUUID(), '123456')).body) === JSON.stringify({ ok: false }));
  day(); for (let i = 0; i < 4; i++) { await F({ login: T1, contact: mail(T1) }, '10.3.0.' + i); sql(`update pw_otp set at = at - interval '2 minutes'`); } check('3 رموز في الساعة للحساب', sql('select count(*) from pw_otp') === '3');
  for (let i = 0; i < 6; i++) { sql(`update pw_otp set at = at - interval '61 minutes'`); await F({ login: T1, contact: mail(T1) }, '10.3.1.' + i); } check('و6 في اليوم', sql('select count(*) from pw_otp') === '6', sql('select count(*) from pw_otp'));
  day(); let lim = 0; for (let i = 0; i < 14; i++) lim += (await F({ login: '44900000' + (i % 10), contact: 'a@b.co' }, '10.9.9.9')).status === 429 ? 1 : 0; check('12 طلباً في الساعة للعنوان الواحد ثم يُرفض', lim === 2, lim);
  for (const fn of ['otp_begin', 'otp_sent', 'otp_clean']) { r = await rpc(fn, fn === 'otp_begin' ? { p_login: T1, p_contact: mail(T1), p_ip: '1' } : fn === 'otp_sent' ? { p_id: crypto.randomUUID(), p_ok: true } : {}, (await login('t.ahmed', PW.t1)).token); check(`${fn} غير متاح للمتصفح`, !r.ok, r.status); }
  for (const t of ['pw_otp', 'pw_otp_ip']) { r = await req(`/rest/v1/${t}?select=*`, { token: (await login('aalkhathami', PW.admin)).token }); check(`جدول ${t} لا يقرؤه أحد من المتصفح`, r.status >= 400, r.status); }

  console.log('\n— تعيين كلمة المرور من الواجهة —');
  day(); const b = await chromium.launch(), errs = [];
  const URL0 = 'http://127.0.0.1:8080/haader/?sb=' + encodeURIComponent(L.BASE);
  const page = async (vp) => { const c = await b.newContext({ locale: 'ar-SA', viewport: vp }); const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.goto(URL0); await p.waitForSelector('#liU'); return p; };
  const p = await page({ width: 390, height: 800 }), NEW = 'Wadi-Bisha-42x';
  await p.click('[data-act=pw-forgot]'); await p.waitForSelector('#poU'); await p.screenshot({ path: OUT + '/1.png' });
  await p.fill('#poU', T1); await p.click('form[data-pwo] [type=submit]'); check('الواجهة تطلب البريد مع الرقم', /بريدك الرسمي/.test(await p.innerText('#poE')));
  await p.fill('#poU', '٤٤٦٠٠٠٠٠١'); await p.fill('#poC', mail(T1)); await p.click('form[data-pwo] [type=submit]'); await p.waitForSelector('#poK'); await sleep(300); await p.screenshot({ path: OUT + '/2.png' });
  const c1 = f.code(), w1 = String((+c1 + 7) % 1000000).padStart(6, '0'); await p.fill('#poK', w1); await p.click('form[data-pwoc] [type=submit]'); await p.waitForSelector('#poKE:not([hidden])');
  check('رمز خاطئ: رسالة واضحة وتبقى الصفحة', /غير صحيح/.test(await p.innerText('#poKE')) && await p.isDisabled('#poA'));
  await p.fill('#poK', c1); await p.click('form[data-pwoc] [type=submit]'); await p.waitForSelector('#prN');
  const tryPw = async (x, y) => { await p.fill('#prN', x); await p.fill('#prR', y || x); await p.click('#prB'); await p.waitForTimeout(150); return p.innerText('#prE'); };
  for (const [x, re] of [['Ab1', /8 أحرف/], ['password123', /شائعة/], ['Password123!', /شائعة/], ['abcdefgh', /حرفاً ورقماً/], ['12345678', /أرقاماً فقط/], ['x' + T1 + 'Z', /رقمك التدريبي/], ['aaaa1111', /شائعة/], ['qwertyuiop1', /شائعة/]]) { const t = await tryPw(x); check(`تُرفض «${x}»`, re.test(t), t); }
  check('عدم التطابق يُرفض', /غير متطابقتين/.test(await tryPw(NEW, NEW + '1')));
  await p.fill('#prN', NEW); check('مؤشر القوة والمتطلبات تظهر', /قوية/.test(await p.innerText('.pwm')) && await p.$$eval('.pwm li.ok', (e) => e.length) === 4, await p.innerText('.pwm')); await p.screenshot({ path: OUT + '/3.png' });
  await p.fill('#prR', NEW); const t0 = Date.now(); await p.click('#prB'); await p.waitForSelector('text=تغيّرت كلمة المرور'); await p.screenshot({ path: OUT + '/4.png' });
  const nl = await login(T1, NEW); check('الكلمة الجديدة تعمل فوراً، والقديمة لا تعمل', nl.ok && !(await login(T1, P0)).ok, [nl.err, Date.now() - t0]);
  const rf = await Promise.all([old, old2].map((x) => req('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: x.refresh } })));
  check('الجلسات القديمة أُلغيت على الجهازين', rf.every((x) => !x.ok) && sql(`select count(*) from auth.sessions s join trainee_account a on a.user_id = s.user_id where a.trainee_id = '${T1}'`) === '1', rf.map((x) => x.status));
  check('الرمز لا يُستخدم مرة ثانية', (await V(sql(`select id from pw_otp order by at desc limit 1`), c1)).body.ok === false);
  check('كلمة المرور محفوظة ببصمة bcrypt', /^\$2[aby]\$1\d\$/.test(sql(`select encrypted_password from auth.users u join trainee_account a on a.user_id = u.id where a.trainee_id = '${T1}'`)));

  console.log('\n— إشعار المسؤول —');
  const adm = await login('aalkhathami', PW.admin); const nt = ((await rpc('svc_staff', {}, adm.token)).body.notifs || []).filter((x) => x.type === 'pw');
  check('إشعار واحد للمسؤول بالاسم والرقم والمنصة والوقت والحالة', nt.length === 1 && [N[0], T1, 'حاضر', 'ناجحة', 'قام المتدرب'].every((x) => nt[0].body.includes(x)) && /\d{4}\/\d\d\/\d\d \d\d:\d\d/.test(nt[0].body), nt);
  const all = sql(`select coalesce(string_agg(x, ' '), '') from (select row_to_json(a)::text x from audit a union all select row_to_json(n)::text from svc_notif n union all select row_to_json(r)::text from pw_reset r) q`) + f.logs.join(' ');
  check('لا رمز ولا كلمة مرور في الإشعارات ولا السجلات', ![NEW, P0].some((x) => all.includes(x)) && !new RegExp('(^|\\D)' + c1 + '(\\D|$)').test(all));
  check('المدرب لا يصله الإشعار', !((await rpc('svc_staff', {}, (await login('t.ahmed', PW.t1)).token)).body.notifs || []).some((x) => x.type === 'pw'));
  const m1 = await login(T2, P0), m2 = await login(T2, P0), RF = (x) => req('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: x.refresh } });
  const self = await L.rpc('trainee_set_password', { p_salt: 'a'.repeat(32), p_iter: 150000, p_hash: L.pbkdf2('Second-Pw-88', 'a'.repeat(32), 150000) }, m1.token);
  check('تغيير المتدرب كلمته من بوابته يُشعر المسؤول أيضاً', self.ok && sql(`select count(*) from svc_notif where type = 'pw'`) === '2', self.body);
  check('وتبقى جلسته الحالية وتُلغى جلسته على الجهاز الآخر', (await RF(m1)).ok && !(await RF(m2)).ok);

  console.log('\n— المدرب، والحساب المعطّل، وتعطل المزود —');
  day(); const ts = await login('t.ahmed', PW.t1); o = await get('t.ahmed', 'T.Ahmed@example.org'); r = await V(o.id, o.code); const np = L.pwFields('Trainer-New-51');
  r = await rpc('pw_reset_finish', { p_token: r.body.token, p_salt: np.salt, p_iter: np.iter, p_hash: np.hash }); const rt = await req('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: ts.refresh } });
  check('المدرب يستعيد حسابه ببريده المسجل، وتُلغى جلسته القديمة', r.ok && (await login('t.ahmed', 'Trainer-New-51')).ok && !rt.ok, [r.body, rt.status]);
  day(); sql(`${sys} update doc set data = data || '{"st":"disabled"}' where col = 'tacc' and id = '${id(3)}'`); const n0 = f.mails.length; r = await F({ login: id(3), contact: mail(id(3)) }); await sleep(200); check('الحساب المعطّل لا يُرسل له رمز، والرد نفسه', r.ok && f.mails.length === n0);
  f.st.fail = true; r = await F({ login: T2, contact: mail(T2) }); await sleep(300); f.st.fail = false; check('تعطل المزود يُسجَّل بلا بيانات', sql(`select sent || ':' || err from pw_otp order by at desc limit 1`) === 'fail:http 500' && !f.logs.join(' ').includes(T2), f.logs);
  f.env.BREVO_API_KEY = ''; const q = await page({ width: 1280, height: 800 }); await q.click('[data-act=pw-forgot]'); await q.waitForSelector('#pfU'); check('قبل ربط مزود البريد يبقى مسار الطلب السابق يعمل', true); f.env.BREVO_API_KEY = 'test-key';
  check('لا أخطاء في الصفحات', !errs.length, errs);
  await b.close(); f.close(); L.done('استعادة كلمة المرور برمز التحقق'); process.exit(process.exitCode || 0);
})().catch((e) => { console.error(e); process.exit(1); });
