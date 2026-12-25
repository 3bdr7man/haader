// الملاحظة الإرشادية على الخادم: من يستطيع ماذا، وما الذي يخرج في كل استجابة. بيانات مصطنعة.
const L = require('./lib'), S = require('./terms-seed'), { sql, rpc, req, login, check, pwFields } = L;
const j = (o) => "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb", SECRET = 'نص-سري-للاختبار', T1 = S.id(1), T7 = S.id(7);
(async () => {
  S.seed(); sql(`drop trigger if exists log_lock on guide.log; truncate guide.note, guide.hist, guide.seen, guide.notif, guide.log, guide.member, guide.bak; create trigger log_lock before update or delete or truncate on guide.log for each statement execute function guide.log_lock(); update guide.cfg set on_ = true, detail = false, ref = null`);
  const cols = ['doc', 'app_user', 'audit', 'enrollment', 'grade', 'trainee'], roles = { t1: 't.ahmed', t2: 't.saad', head: 'head1', view: 'user_999', admin: 'aalkhathami' }, tk = {};
  for (const k in roles) tk[k] = (await login(roles[k], S.PW[k])).token;
  const acc = (i, u, n, r, pw) => Object.assign({ id: i, username: u, name: n, role: r, active: true, perms: {}, mustChange: true }, pwFields(pw));
  // المسؤول ينشئ حساب المشرف من المنصة
  const mk = await L.docAdd('accounts', 'uguide00000000001', acc('uguide00000000001', 'guide1', 'مشرف إرشاد تجريبي', 'guide', 'Guide-pass-1'), tk.admin); check('المسؤول ينشئ حساب المشرف', mk.ok, mk.body);
  await L.docAdd('accounts', 'uadv0000000000001', acc('uadv0000000000001', 'adv1', 'مرشد تجريبي', 'trainer', 'Advisor-pass-1'), tk.admin);
  sql(`insert into doc (col, id, data) values ('bosla', 'adv', ${j({ rows: { 1: { n: 'مرشد تجريبي', acct: 'uadv0000000000001' } } })}), ('bosla', 't1', ${j({ rows: { [T1]: { adv: '1' } } })})`);
  tk.g = (await login('guide1', 'Guide-pass-1')).token; tk.adv = (await login('adv1', 'Advisor-pass-1')).token;
  // متدرب
  sql(`insert into doc (col, id, data) values ('tacc', '${T1}', ${j(Object.assign({ id: T1, name: S.N[0], st: 'active' }, pwFields('Trainee-pass-1')))})`); tk.tr = (await login(T1, 'Trainee-pass-1')).token;
  check('كل الحسابات التجريبية دخلت', Object.values(tk).every(Boolean), Object.keys(tk).filter((k) => !tk[k]));

  // حساب المشرف لا يصل إلى بقية المنصة
  for (const t of cols) { const r = await req(`/rest/v1/${t}?select=*&limit=50`, { token: tk.g }); check(`المشرف: ${t} لا يعيد شيئاً${t === 'app_user' ? ' غير حسابه' : ''}`, !r.ok || (r.body || []).length <= (t === 'app_user' ? 1 : 0), r.body && r.body.length); }
  check('المشرف: لا يكتب درجات ولا إعدادات ولا حسابات', !(await L.docSet('gmarks', '63854', { g: {} }, tk.g)).ok && !(await L.docSet('meta', 'settings', { warnT: 1 }, tk.g)).ok && !(await L.docSet('accounts', 'uguide00000000001', { role: 'admin' }, tk.g)).ok);
  for (const f of ['sec_center', 'term_close_state', 'guide_admin', 'backup_list']) check('المشرف: ' + f + ' مرفوضة', !(await rpc(f, {}, tk.g)).ok);
  check('المشرف: دخوله وكلمته المؤقتة', (await rpc('guide_enter', { p_fresh: true }, tk.g)).body.must === true && +sql(`select count(*) from doc where col='logins' and data->>'username'='guide1'`) === 1);
  check('guide_enter لغير المشرف مرفوضة', !(await rpc('guide_enter', {}, tk.admin)).ok);
  const f1 = pwFields('Guide-new-22'), c1 = await rpc('guide_pw', { p_salt: f1.salt, p_iter: f1.iter, p_hash: f1.hash }, tk.g); tk.g = (await login('guide1', 'Guide-new-22')).token; check('المشرف: يغيّر كلمة مروره ويدخل بها', c1.ok && tk.g && (await rpc('guide_enter', {}, tk.g)).body.must === false, c1.body);

  // البحث والإضافة
  const fd = await rpc('guide_find', { p_q: 'خالد' }, tk.g); check('البحث: الاسم والرقم والشعب والمرشد فقط', fd.ok && fd.body.length === 1 && Object.keys(fd.body[0]).sort().join() === 'adv,id,n,name,note,secs' && fd.body[0].n === 2, fd.body);
  check('البحث: حرفان لا يعيدان قائمة', (await rpc('guide_find', { p_q: '44' }, tk.g)).body.length === 0 && (await rpc('guide_find', { p_q: '%%%%' }, tk.g)).body.length === 0);
  const base = { key: 'k-00000001', tid: T1, tips: ['السماح بوقت إضافي في الأنشطة العملية'], extra: 'توجيه عملي', starts: sql(`select (now() at time zone 'Asia/Riyadh')::date`), ends: sql(`select least((select ends from term where status='active'), (now() at time zone 'Asia/Riyadh')::date + 10)`), basis: 'consent', clean: true };
  const bad = async (n, o, re) => { const r = await rpc('guide_save', { p: { ...base, key: 'bad-' + n, ...o } }, tk.g); check('الحفظ: ' + n, !r.ok && re.test(r.body.message), r.body); };
  await bad('بلا إقرار', { clean: false }, /أكّد/); await bad('بلا توجيه', { tips: [], extra: '' }, /توجيهاً/); await bad('إضافة طويلة', { extra: 'س'.repeat(201) }, /200/); await bad('بلا أساس', { basis: '' }, /أساس/); await bad('أساس نظامي بلا مرجع', { basis: 'legal' }, /مرجع/);
  await bad('انتهاء بعد الفصل', { ends: '2027-06-01' }, /نهاية الفصل/); await bad('تاريخ معكوس', { ends: '2026-01-01' }, /يسبق/); await bad('متدرب خارج الشعب', { tid: '999999999' }, /غير موجود/); await bad('مراجعة خارج المدة', { review: '2027-05-01' }, /المراجعة/); await bad('تفاصيل قبل الاعتماد', { cat: 'health', detail: SECRET }, /مغلق حتى/);
  const s1 = await rpc('guide_save', { p: base }, tk.g), s2 = await rpc('guide_save', { p: base }, tk.g); const id = s1.body.id; check('الحفظ: يصل المرشد والمدرب، وتكرار الطلب لا يكرر', s1.ok && s1.body.sent === 2 && s2.body.dup && s2.body.id === id, [s1.body, s2.body]);
  check('الحفظ: ملاحظة نشطة واحدة للمتدرب', /ملاحظة نشطة/.test((await rpc('guide_save', { p: { ...base, key: 'k-00000002' } }, tk.g)).body.message));

  // الاعتماد ثم التفاصيل
  check('الاعتماد: ناقص يُرفض، والمشرف لا يفتحه', !(await rpc('guide_cfg_set', { p: { detail: true } }, tk.admin)).ok && !(await rpc('guide_cfg_set', { p: { detail: true, ref: '12345', refDate: '2026-12-01', org: 'جهة تجريبية' } }, tk.g)).ok);
  check('الاعتماد: يفتحه المسؤول بمرجعه', (await rpc('guide_cfg_set', { p: { detail: true, ref: '12345', refDate: '2026-12-01', org: 'جهة تجريبية' } }, tk.admin)).ok);
  const e1 = await rpc('guide_save', { p: { ...base, id, ver: 1, cat: 'health', detail: SECRET } }, tk.g); check('التعديل: التفاصيل وحدها لا ترسل إشعاراً', e1.ok && e1.body.sent === 0, e1.body);
  check('التعديل: نسخة قديمة تُرفض', /مشرف آخر/.test((await rpc('guide_save', { p: { ...base, id, ver: 1 } }, tk.g)).body.message));
  const full = await rpc('guide_note', { p_id: id }, tk.g); check('المشرف يرى التفاصيل', full.body.detail === SECRET && full.body.cat === 'health');
  check('قائمة المشرف بلا تفاصيل', !JSON.stringify((await rpc('guide_board', {}, tk.g)).body).includes(SECRET));

  // غير المخوّلين: طلب مباشر من الخادم
  const sup = ['guide_note', 'guide_board', 'guide_find', 'guide_save', 'guide_close'], arg = { guide_note: { p_id: id }, guide_board: {}, guide_find: { p_q: 'خالد' }, guide_save: { p: base }, guide_close: { p_id: id, p_why: 'تجربة' } };
  const N = { admin: 'المسؤول', head: 'رئيس القسم', view: 'الاطلاع', t1: 'مدرب مرتبط', t2: 'مدرب غير مرتبط', adv: 'المرشد', tr: 'المتدرب', '': 'بلا دخول' };
  for (const k of Object.keys(N)) { const R = await Promise.all(sup.map((f) => rpc(f, arg[f], tk[k]))); check(`${N[k]}: دوال المشرف كلها مرفوضة ولا يخرج نص الحالة`, R.every((r) => !r.ok) && !JSON.stringify(R.map((r) => r.body)).includes(SECRET), R.map((r) => r.status)); }
  for (const k of ['admin', 'head', 'view', 't2', 'tr', '']) check(`${N[k]}: لا يفتح التوجيه`, !(await rpc('guide_open', { p_id: id }, tk[k])).ok);
  for (const k of ['admin', 'head', 'view', 't2']) { const r = await rpc('guide_me', {}, tk[k]); check(`${N[k]}: لا علامة له`, r.ok && r.body.marks.length === 0 && !r.body.notifs.some((n) => n.note), r.body); }
  check('المتدرب: guide_me مرفوضة', !(await rpc('guide_me', {}, tk.tr)).ok);
  for (const t of ['note', 'hist', 'log', 'notif']) { const r = await req('/rest/v1/' + t + '?select=*', { token: tk.admin, headers: { 'Accept-Profile': 'guide' } }); check(`مخطط guide غير مكشوف (${t})`, !r.ok, r.status); }
  const m1 = (await rpc('guide_me', {}, tk.t1)).body, o1 = await rpc('guide_open', { p_id: id }, tk.t1); check('المدرب المرتبط: علامة وإشعار وتوجيه', m1.marks.length === 1 && m1.marks[0].tid === T1 && m1.notifs.length === 1 && o1.body.extra === 'توجيه عملي', [m1, o1.body]);
  check('التوجيه لا يحمل تصنيفاً ولا وصفاً ولا أساساً ولا ما يدل عليها', Object.keys(o1.body).sort().join() === 'ends,extra,id,name,seen,tid,tips' && !/health|consent|cat|detail|basis/.test(JSON.stringify(o1.body) + JSON.stringify(m1)), Object.keys(o1.body));
  check('الإشعار بلا اسم ولا رقم متدرب', Object.keys(m1.notifs[0]).sort().join() === 'at,id,kind,note'); check('الإشعار يُقرأ بفتح التوجيه', (await rpc('guide_me', {}, tk.t1)).body.notifs.length === 0);
  check('المرشد: يرى التوجيه', (await rpc('guide_open', { p_id: id }, tk.adv)).ok);
  await rpc('guide_ack', { p_id: id }, tk.t1); const bd = (await rpc('guide_board', {}, tk.g)).body.notes[0]; check('المشرف يرى من اطلع', bd.to.length === 2 && bd.to.filter((x) => x.seen).length === 1, bd.to);
  const e2 = await rpc('guide_save', { p: { ...base, id, ver: 2, extra: 'توجيه محدّث', cat: 'health', detail: SECRET } }, tk.g), m2 = (await rpc('guide_me', {}, tk.t1)).body; check('تغيير التوجيه: إشعار جديد والاطلاع يعود مطلوباً', e2.body.sent === 2 && m2.notifs[0].kind === 'upd' && m2.marks[0].seen === false, m2);
  // المدة
  sql(`update guide.note set starts = starts - 20, ends = (now() at time zone 'Asia/Riyadh')::date - 1 where id = ${id}`); check('بعد الانتهاء: لا علامة ولا توجيه ولا إشعار', (await rpc('guide_me', {}, tk.t1)).body.marks.length === 0 && (await rpc('guide_me', {}, tk.t1)).body.notifs.length === 0 && !(await rpc('guide_open', { p_id: id }, tk.t1)).ok);
  sql(`update guide.note set ends = '${base.ends}' where id = ${id}`);
  // تغيّر المدرب
  sql(`select set_config('haader.sys','1',false); update doc set data = data || '{"trainer":"${S.IDS.t2}"}' where col='sections' and id='63854'`); check('نقل الشعبة ينقل التوجيه', (await rpc('guide_me', {}, tk.t1)).body.marks.length === 0 && (await rpc('guide_me', {}, tk.t2)).body.marks.length === 1); sql(`select set_config('haader.sys','1',false); update doc set data = data || '{"trainer":"${S.IDS.t1}"}' where col='sections' and id='63854'`);
  // إغلاق التفاصيل يحجبها ولا يمحوها
  await rpc('guide_cfg_set', { p: { detail: false } }, tk.admin); const hid = (await rpc('guide_note', { p_id: id }, tk.g)).body; check('إغلاق التفاصيل يحجبها', hid.detail === null && hid.cat === null); await rpc('guide_save', { p: { ...base, id, ver: 3 } }, tk.g); check('والتعديل أثناءه لا يمحوها', sql(`select detail from guide.note where id=${id}`) === SECRET);
  // الصفة الإضافية
  check('الصفة: لا يمنحها المسؤول لنفسه ولا لرئيس القسم', !(await rpc('guide_member_set', { p_id: S.IDS.admin, p_on: true }, tk.admin)).ok && !(await rpc('guide_member_set', { p_id: S.IDS.head, p_on: true }, tk.admin)).ok && !(await rpc('guide_member_set', { p_id: S.IDS.t2, p_on: true }, tk.t2)).ok);
  await rpc('guide_member_set', { p_id: S.IDS.t2, p_on: true }, tk.admin); check('الصفة: المدرب يصبح مشرفاً وتبقى شعبه له', (await rpc('guide_board', {}, tk.t2)).ok && (await L.docGet('gmarks', '63854', tk.t2)).body.length === 0 && (await L.docGet('gsec', '74306', tk.t2)).body.length === 1);
  check('الصفة: يُبلَّغ بقية المشرفين', (await rpc('guide_board', {}, tk.g)).body.notifs.some((n) => n.kind === 'member')); await rpc('guide_member_set', { p_id: S.IDS.t2, p_on: false }, tk.admin); check('الصفة: سحبها فوري', !(await rpc('guide_board', {}, tk.t2)).ok);
  // الإيقاف
  await rpc('guide_cfg_set', { p: { on: false } }, tk.admin); check('الإيقاف: تختفي العلامات والصفحة', (await rpc('guide_me', {}, tk.t1)).body.marks.length === 0 && !(await rpc('guide_board', {}, tk.g)).ok && !(await rpc('guide_open', { p_id: id }, tk.t1)).ok); await rpc('guide_cfg_set', { p: { on: true } }, tk.admin);
  // الإغلاق والسجل
  check('الإغلاق: بسبب', !(await rpc('guide_close', { p_id: id, p_why: '' }, tk.g)).ok && (await rpc('guide_close', { p_id: id, p_why: 'انتهت الحاجة' }, tk.g)).ok); check('الإغلاق: تختفي العلامة وتُرفض التعديلات', (await rpc('guide_me', {}, tk.t1)).body.marks.length === 0 && !(await rpc('guide_save', { p: { ...base, id, ver: 4 } }, tk.g)).ok);
  const lg = (await rpc('guide_logs', {}, tk.g)).body, la = (await rpc('guide_logs', {}, tk.admin)).body, acts = new Set(lg.map((x) => x.act)); check('السجل: كل العمليات', ['add', 'edit', 'view', 'read', 'ack', 'close', 'grant', 'revoke', 'cfg'].every((x) => acts.has(x)), [...acts]);
  check('السجل: بلا نص الحالة ولا التصنيف', !/health/.test(JSON.stringify(lg)) && !JSON.stringify(lg).includes(SECRET)); check('السجل للمسؤول: بلا متدرب ولا رقم ملاحظة', la.length === lg.length && la.every((x) => !('tid' in x) && !('note' in x)) && !JSON.stringify(la).includes(T1));
  for (const k of ['head', 'view', 't1', 'adv', 'tr', '']) check(`السجل: ${N[k]} مرفوض`, !(await rpc('guide_logs', {}, tk[k])).ok);
  let lock = false; try { sql('delete from guide.log'); } catch (e) { lock = true; } check('السجل: لا يُحذف حتى من القاعدة', lock);
  // خارج النسخ والسجلات العامة
  sql(`select haader_backup.take('manual', 'test')`); check('النسخة العامة لا تحوي الملاحظات', +sql(`select count(*) from haader_backup.row where data::text like '%${SECRET}%' or data::text like '%توجيه محدّث%'`) === 0); check('ولا سجل التدقيق العام ولا الإشعارات العامة', +sql(`select (select count(*) from audit where det like '%إرشاد%' and act like 'guide%') + (select count(*) from svc_notif where type like 'guide%')`) === 0);
  // الحذف
  sql(`update guide.note set closed_at = now() - interval '400 days' where id = ${id}`); sql('select guide.daily()'); check('الحذف بعد المدة: لا يبقى نص، ويبقى السجل', +sql(`select count(*) from guide.note where id=${id} and detail is null and cat is null and name='' and purged_at is not null`) === 1 && +sql(`select count(*) from guide.hist where note_id=${id}`) === 0 && !sql('select data::text from guide.bak').includes(SECRET));
  // تعطيل حساب المشرف
  await L.docMerge('accounts', 'uguide00000000001', { active: false }, tk.admin); check('تعطيل المشرف يقطع وصوله فوراً', !(await rpc('guide_board', {}, tk.g)).ok);
  L.done('الملاحظة الإرشادية: الخادم');
})().catch((e) => { console.error(e); process.exit(1); });
