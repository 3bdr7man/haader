// خادم مسار: الدخول بحسابات حاضر، والصلاحيات، ونقل البيانات، والإغلاق. بيانات مصطنعة.
const L = require('./lib'); const { sql, check, login, rpc, req } = L; const { IDS, PW, N, id, seed } = require('./terms-seed');
const j = (o) => "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb", P = 'Old-Pass-77';
const put = (c, i, d) => sql(`set haader.sys = '1'; insert into doc (col, id, data) values ('${c}', '${i}', ${j(d)}) on conflict (col, id) do update set data = excluded.data`);
const F = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return (h >>> 0).toString(16).padStart(8, '0'); }, hid = (x) => F('SRWE-R|' + x) + F(x + '|R-1448');
(async () => {
  try {
    seed(); sql(`truncate masar_doc, masar_state, masar_lock, masar_key, masar_peer, masar_msg`); const pf = L.pwFields(P);
    for (let n = 1; n <= 8; n++) put('tacc', id(n), { id: id(n), name: N[n - 1], st: 'active', temp: false, ...pf });
    sql(`update trainee_account set st = 'active'; insert into masar_doc (path, col, id, data) values ('config/secs', 'config', 'secs', '{"items":["63854","74306"]}'); insert into masar_key values ('b1', 'KEY-1')`);
    const tk = async (u, p) => (await login(u, p)).token, A = await tk('aalkhathami', PW.admin), T1 = await tk('t.ahmed', PW.t1), T2 = await tk('t.saad', PW.t2), V = await tk('user_999', PW.view), S1 = await tk(id(1), P), S2 = await tk(id(2), P), S5 = await tk(id(5), P), S7 = await tk(id(7), P);
    const boot = (t) => rpc('masar_boot', { p_build: 'b1' }, t), get = (p, t) => rpc('masar_get', { p_path: p }, t), set = (p, d, t) => rpc('masar_set', { p_path: p, p_data: d }, t), list = (c, t, x) => rpc('masar_list', { p_col: c, ...x }, t);
    const B1 = (await boot(S1)).body, u1 = B1.uid, u2 = (await boot(S2)).body.uid, u7 = (await boot(S7)).body.uid;

    console.log('\n— الهوية —');
    check('المتدرب يدخل بحساب حاضر وشعبته من الكشف', B1.k === 'trainee' && B1.u === id(1) && B1.sec === '63854' && B1.name === N[0]); check('وبصمة الرقم تطابق حساب الصفحة', B1.h === hid(id(1)));
    check('ومفتاح المحتوى يصل لمن دخل', B1.key === 'KEY-1'); check('والزائر لا يحصل على شيء', !(await boot()).ok && !(await get('config/roster')).ok && !(await list('results')).ok);
    check('متدرب خارج شعب مسار يُرفض', !(await boot(S5)).ok); check('المسؤول والمدرب والاطلاع بأدوارهم', (await boot(A)).body.k === 'admin' && (await boot(T1)).body.k === 'trainer' && (await boot(V)).body.k === 'viewer');
    check('ولا وصول مباشر للجداول', !(await req('/rest/v1/masar_doc?select=*', { token: A })).ok && !(await req('/rest/v1/masar_key?select=*', { token: S1 })).ok);

    console.log('\n— الكشف والمدربون —');
    const r1 = (await get('config/roster', S1)).body.items, rA = (await get('config/roster', A)).body.items; check('المتدرب يرى شعبته فقط', r1.length === 4 && r1.every((x) => x[2] === '63854')); check('والمسؤول الشعب المفعلة كلها', rA.length === 6);
    const tr = (await get('config/trainers', T1)).body; check('المدربون من حسابات حاضر، ولكل منهم شعبه', tr.items.length === 4 && tr.items.find((x) => x.u === 't.ahmed').secs.join() === '63854', tr.items);
    check('ولا بصمة كلمة مرور', tr.items.every((x) => /^0+$/.test(x.h)) && tr.admin === null); check('والمتدرب لا يرى أسماء مستخدمي المدربين', !JSON.stringify((await get('config/trainers', S1)).body).includes('t.ahmed'));
    check('الكشف لا يُكتب من مسار', !(await set('config/roster', { items: [] }, A)).ok);

    console.log('\n— النتائج —');
    sql(`insert into masar_doc (path, col, id, data) values ('results/imp_${hid(id(1))}', 'results', 'imp_${hid(id(1))}', ${j({ sid: id(1), sec: '63854', imp: 1, xp: 300, labs: { l117: { p: 90, d: 0 }, l136: { p: 20 } } })})`);
    let r = await set('results/' + u1, { sid: id(2), name: 'منتحل', sec: '74306', imp: 1, xp: 50, labs: { l136: { p: 60 } } }, S1); let d = (await get('results/' + u1, S1)).body;
    check('المتدرب يحفظ نتيجته، والخادم يفرض هويته', r.ok && d.sid === id(1) && d.name === N[0] && d.sec === '63854' && !('imp' in d), r.body); check('ولا تنقص عما استُورد له، وتزيد بما أنجز', d.labs.l117.p === 90 && d.labs.l136.p === 60 && +d.xp === 300, d.labs);
    check('ولا يكتب نتيجة زميله ولا يقرؤها', !(await set('results/' + u2, { labs: {} }, S1)).ok && !(await get('results/' + u1, S2)).ok); check('وقائمته نتيجته وحدها', (await list('results', S1)).body.length === 1 && (await list('results', S2)).body.length === 0);
    await set('results/' + u7, { labs: {}, xp: 1 }, S7); check('المدرب يرى نتائج شعبه فقط', (await list('results', T1)).body.every((x) => x[1].sec === '63854') && (await list('results', T1)).body.length === 2 && (await list('results', T2)).body.length === 1); check('والمسؤول يرى الكل', (await list('results', A)).body.length === 3);
    check('المدرب لا يعدل نتيجة متدرب مباشرة', !(await set('results/' + u1, { labs: {} }, T1)).ok); check('ويستورد لشعبته لا لغيرها', (await set('results/imp_' + hid(id(2)), { sid: id(2), sec: '63854', labs: {} }, T1)).ok && !(await set('results/imp_' + hid(id(7)), { sid: id(7), sec: '63854', labs: {} }, T1)).ok);
    check('حساب الاطلاع يقرأ ولا يكتب', (await list('results', V)).ok && !(await set('results/imp_' + hid(id(2)), { sec: '63854' }, V)).ok && !(await set('config/xams', { items: [] }, V)).ok);
    await set('xm/' + u1, { sid: 'x', h: 'x', ex: { e1: 1 } }, S1); d = (await get('xm/' + u1, S1)).body; check('والاختبار كذلك باسم صاحبه', d.sid === id(1) && d.h === hid(id(1)));

    console.log('\n— الإعدادات والسجلات —');
    check('المتدرب لا يغير أي إعداد', !(await set('config/xams', { items: [] }, S1)).ok && !(await set('config/trainers', { items: [] }, S1)).ok && !(await set('xap/e_1', { items: {} }, S1)).ok && !(await set('gb/1448-1_s_63854', {}, S1)).ok);
    check('المدرب لا يغير المستويات ولا الواجبات دون صلاحية', !(await set('config/levels', { items: [] }, T1)).ok && !(await set('config/hw', { items: {} }, T1)).ok);
    r = await set('config/trainers', { items: [{ u: 't.ahmed', pal: 'blue', all: true, secs: ['74306'], perms: { grading: true }, grade: { mods: { 1: 20 } } }, { u: 't.saad', susp: true }] }, T1); d = (await get('config/trainers', A)).body.items;
    const a1 = d.find((x) => x.u === 't.ahmed'); check('المدرب يغير لونه ولا يرفع صلاحياته', r.ok && a1.pal === 'blue' && !a1.all && a1.secs.join() === '63854' && !a1.perms.grading && !a1.grade, a1); check('ولا يمس زملاءه', !d.find((x) => x.u === 't.saad').susp);
    r = await set('config/trainers', { items: [{ u: 't.ahmed', s: 'SALT', h: 'f'.repeat(64), all: false, secs: ['63854', '74306'], perms: { grading: true, labMode: true } }, { u: 't.saad', susp: true }], admin: { s: 'x', h: 'y' } }, A);
    check('المسؤول يضبط الصلاحيات، ولا تُخزن بصمة', r.ok && !/SALT|ffff|"admin"/.test(sql(`select data::text from masar_doc where path = 'config/trainers'`))); check('وتسري فوراً: شعبتان وواجبات', (await list('results', T1)).body.length === 4 && (await set('config/hw', { items: {} }, T1)).ok); check('والموقوف في مسار لا يدخلها', !(await boot(T2)).ok);
    check('ولا يُنشأ حساب من مسار', !(await set('config/trainers', { items: [{ u: 'new.one' }] }, A)).ok);
    await set('config/remedial', { items: [hid(id(1)), hid(id(7))] }, A); check('المتدرب يرى نفسه فقط في مسار التقوية', JSON.stringify((await get('config/remedial', S1)).body.items) === JSON.stringify([hid(id(1))]) && (await get('config/remedial', S2)).body.items.length === 0);
    await set('xap/e_x1', { items: { [hid(id(1))]: { s: 'ok' }, [hid(id(2))]: { s: 'no' } } }, A); check('وقرار نتيجته وحدها', Object.keys((await get('xap/e_x1', S1)).body.items).join() === hid(id(1))); await set('xap/t_1448-1_meta', { parts: {} }, A); check('ولا يقرأ أرشيف الفصل', !(await get('xap/t_1448-1_meta', S1)).ok);
    r = await set('audit/9-a', { act: 'x', by: 'aalkhathami', name: 'منتحل', role: 'admin' }, S1); d = JSON.parse(sql(`select data from masar_doc where path = 'audit/9-a'`)); check('السجل باسم الفاعل الحقيقي', r.ok && d.by === id(1) && d.role === 'trainee'); check('ولا يُعدل ولا يُحذف ولو من المسؤول', !(await set('audit/9-a', { act: 'y' }, A)).ok && !(await rpc('masar_del', { p_path: 'audit/9-a' }, A)).ok); check('ويقرؤه المسؤول وحده', (await list('audit', A, { p_desc: 't', p_limit: 5 })).ok && !(await list('audit', T1)).ok && !(await list('audit', S1)).ok);
    check('مسار غير معروف يُرفض', !(await set('evil/x', {}, A)).ok && !(await get('config/../x', A)).ok); check('والبيانات الضخمة تُرفض', !(await set('config/board', { x: require('crypto').randomBytes(900000).toString('base64') }, A)).ok);

    console.log('\n— التقدم والوقت والغرف —');
    r = await rpc('masar_state_put', { p_data: { labs: { a: 1 } } }, S1); const v = r.body.v; check('التقدم يُحفظ في الخادم ويعود من جهاز آخر', (await rpc('masar_state_get', {}, S1)).body.s.labs.a === 1 && (await rpc('masar_state_get', {}, S2)).body === null);
    check('وجهاز قديم لا يمحو الأحدث', (await rpc('masar_state_put', { p_data: { labs: {} }, p_base: null }, S1)).body.conflict === true && !!(await rpc('masar_state_put', { p_data: { labs: { a: 2 } }, p_base: v }, S1)).body.v);
    r = await rpc('masar_acquire', { p_path: `data/users/${u1}/xclk`, p_holder: 'c', p_ttl: 1000 }, S1); check('وقت الخادم', Math.abs(Date.parse(r.body.expiresAt) - 1000 - Date.now()) < 3000); check('ولا قفل باسم غيره', !(await rpc('masar_acquire', { p_path: `data/users/${u2}/xclk`, p_holder: 'c', p_ttl: 1000 }, S1)).ok);
    const room = (t, x) => rpc('masar_room', { p_room: 'masar-g-abc123', ...x }, t); r = await room(S1, { p_presence: { h: 'forged', g: 'ABC123' } }); const since = r.body.last; await room(S2, { p_presence: { h: hid(id(2)) }, p_msgs: [['grp.dev', { id: 'R1' }]] }); r = (await room(S1, { p_since: since })).body;
    check('العمل الجماعي: زميلان ورسالة', r.peers.length === 2 && r.msgs.length === 1 && r.msgs[0][2].id === 'R1'); check('ولا ينتحل أحد زميله', r.peers.find((p) => p[0] === u1)[1].h === hid(id(1))); await room(S2, { p_leave: true }); check('والمغادر يختفي', (await room(S1, {})).body.peers.length === 1);
    const lb = (t) => rpc('masar_room', { p_room: 'lobby', p_presence: { a: 1 } }, t); await lb(S1); check('ردهة كل شعبة مستقلة', (await lb(S7)).body.peers.length === 1);
    const g0 = (await rpc('masar_sig', { p_keys: ['results', 'config/xams'] }, T1)).body; await set('results/' + u1, { labs: {}, xp: 2 }, S1); const g1 = (await rpc('masar_sig', { p_keys: ['results', 'config/xams'] }, T1)).body; check('بصمة التغير تتبدل عند الحفظ وحده', g0.results !== g1.results && g0['config/xams'] === g1['config/xams']);

    console.log('\n— نقل البيانات السابقة —');
    const imp = [['config/roster', { items: [['h1', 'اسم', '63854', { ph: 'HASH', ps: 'PS' }]] }], ['config/trainers', { items: [{ u: 'zz', s: 'SX', h: 'HX' }], admin: { h: 'AH' } }], ['config/board', { a: 1 }], ['results/imp_' + hid(id(3)), { sid: id(3), sec: '63854', labs: {} }], ['bad path', {}], ['evil/x', {}]];
    check('النقل للمسؤول فقط', !(await rpc('masar_import', { p_docs: imp }, T1)).ok); r = await rpc('masar_import', { p_docs: imp }, A); check('يضيف الناقص ولا يستبدل الموجود ويرفض الغريب', r.body.added === 3 && r.body.kept === 1 && r.body.bad.length === 2, r.body); check('ولا تنتقل كلمات المرور', !/HASH|HX|AH/.test(sql(`select string_agg(data::text, '') from masar_doc`)));
    r = await rpc('masar_import', { p_docs: imp }, A); check('وإعادته آمنة', r.body.added === 0); check('والكشف السابق لا يقرؤه المتدرب', !(await get('config/roster_before', S1)).ok && (await get('config/roster_before', A)).body.items.length === 1);
    sql(`insert into masar_doc (path, col, id, data) values ('dev/c1', 'dev', 'c1', '{"src":"build","hist":[],"st":"review"}'), ('dev/c2', 'dev', 'c2', '{"src":"build","hist":[1],"st":"new"}')`); r = await rpc('masar_import', { p_docs: [['dev/c1', { st: 'ok' }], ['dev/c2', { st: 'ok' }]] }, A);
    check('سجل التعديل: يعود اعتماده السابق إن لم يُمس هنا، وإلا بقي', r.body.added === 1 && r.body.kept === 1 && sql(`select data->>'st' from masar_doc where path = 'dev/c1'`).trim() === 'ok' && sql(`select data->>'st' from masar_doc where path = 'dev/c2'`).trim() === 'new', r.body);
    r = await rpc('masar_secs_save', { p_secs: ['63854', '63857', '74306'] }, A); check('المسؤول يفعّل شعبة فيدخل متدربوها', r.ok && (await boot(S5)).ok && !(await rpc('masar_secs_save', { p_secs: [] }, T1)).ok && !(await rpc('masar_secs_save', { p_secs: ['nope'] }, A)).ok);

    { const R = 'masar-g-race', rm = (tk, s, ms) => rpc('masar_room', { p_room: R, p_since: s, p_presence: {}, p_msgs: ms || [] }, tk), seen = [new Set(), new Set()]; let q = [(await rm(S1, null)).body.last, 0]; q[1] = (await rm(S2, null)).body.last;
      for (let i = 0; i < 40; i++) await Promise.all([S1, S2].map(async (tk, k) => { const x = (await rm(tk, q[k], [['t', { i }]])).body; x.msgs.forEach((m) => seen[k].add(m[2].i)); q[k] = Math.max(q[k], x.last); })); for (const [k, tk] of [S1, S2].entries()) (await rm(tk, q[k])).body.msgs.forEach((m) => seen[k].add(m[2].i));
      check('الغرف: 80 رسالة متزامنة تصل كلها للطرفين', seen[0].size === 40 && seen[1].size === 40, seen.map((x) => x.size)); }

    console.log('\n— الإغلاق والاستعادة تسري على مسار —');
    sql(`select term_close_exec('1448-1', 'close', true)`.replace(/select term_close_exec.*/, `update trainee_account set st = 'disabled' where trainee_id = '${id(1)}'`)); check('المتدرب المغلق لا يصل بجلسته القائمة', !(await boot(S1)).ok && !(await get('results/' + u1, S1)).ok); check('ونتيجته باقية عند مدربه', (await list('results', T1)).body.some((x) => x[0] === u1));
    sql(`update trainee_account set st = 'active' where trainee_id = '${id(1)}'`); check('وتعود بعودة حسابه', (await rpc('masar_state_get', {}, S1)).body.s.labs.a === 2);
    r = await rpc('masar_state_put', { p_data: { labs: { z: 1 } }, p_base: null, p_term: '1447-2' }, S1); check('تقدم كل فصل مستقل', r.ok && (await rpc('masar_state_get', { p_term: '1447-2' }, S1)).body.s.labs.z === 1 && (await rpc('masar_state_get', {}, S1)).body.s.labs.a === 2 && !(await rpc('masar_state_put', { p_data: {}, p_base: null, p_term: "x'y" }, S1)).ok);
    put('tacc', id(2), { id: id(2), name: N[1], st: 'active', temp: true, ...pf }); check('كلمة المرور المؤقتة تُعلَم للصفحة', (await boot(await tk(id(2), P))).body.temp === true && (await boot(S1)).body.temp === false);
    check('كشف الفصل المنتهي يحفظه المسؤول وحده ولا يقرؤه المتدرب', !(await set('config/roster_1448-1', { items: [] }, T1)).ok && (await set('config/roster_1448-1', { items: [['h', 'اسم', '63854']] }, A)).ok && (await get('config/roster_1448-1', A)).body.items.length === 1 && !(await get('config/roster_1448-1', S1)).ok);
    const sn = +sql(`select haader_backup.take('manual', 'masar test')`); check('النسخة الاحتياطية تشمل مسار', +sql(`select count(*) from haader_backup.row where snap_id = ${sn} and tbl = 'masar_doc'`) === +sql('select count(*) from masar_doc'));
  } catch (e) { check('اكتمل الاختبار', false, e.stack); }
  L.done('خادم مسار');
})();
