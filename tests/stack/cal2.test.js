// التقويم التدريبي للفصل الثاني 1448/1449: مطابقته بالتقويم الرسمي، وحفظه دون مساس بالفصل النشط، وعمله بعد التفعيل.
const L = require('./lib');
const { sql, check, login, rpc } = L;
const { IDS, PW, N, id, seed } = require('./terms-seed');
const { execFileSync } = require('child_process');
const path = require('path');
const mig = () => execFileSync('psql', ['-h', process.env.PGHOST || '/var/tmp/hpg', '-p', process.env.PGPORT || '55432', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', '-f', path.join(__dirname, '../../supabase/34_cal_1448_2.sql')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const ser = (iso) => Math.round(Date.parse(iso + 'T00:00:00Z') / 864e5) + 25569;

(async () => {
  seed();
  sql(`delete from doc_term where term = '1448-2'`); sql(`update term set starts = null, ends = null, starts_h = null, ends_h = null, status = 'future' where id = '1448-2'`);
  const admin = (await login('aalkhathami', PW.admin)).token;
  const fp = () => sql(`select md5(string_agg(col||id||data::text||updated_at::text, '|' order by col, id)) from doc`), b = fp();
  mig();
  check('لم يتغير أي سجل في الفصل النشط', fp() === b);
  const cal = JSON.parse(sql(`select data from doc_term where term = '1448-2' and col = 'meta' and id = 'calendar'`)).rows, by = new Map(cal.map((r) => [r[0], r]));
  const at = (iso) => by.get(ser(iso));
  check('من 2027-01-17 إلى 2027-06-26 بلا يوم ناقص أو مكرر', cal.length === 161 && by.size === 161 && cal.every((r, i) => r[0] === ser('2027-01-17') + i));
  // الأحد الأول من كل أسبوع كما في توزيع الأسابيع المعتمد
  const W = [['الأول', '2027-01-17', '09/08/1448'], ['الثاني', '2027-01-24', '16/08/1448'], ['الثالث', '2027-01-31', '23/08/1448'], ['الرابع', '2027-02-07', '30/08/1448'], ['الخامس', '2027-02-14', '07/09/1448'], ['السادس', '2027-02-21', '14/09/1448'],
    ['السابع', '2027-03-14', '06/10/1448'], ['الثامن', '2027-03-21', '13/10/1448'], ['التاسع', '2027-03-28', '20/10/1448'], ['العاشر', '2027-04-04', '27/10/1448'], ['الحادي عشر', '2027-04-11', '04/11/1448'], ['الثاني عشر', '2027-04-18', '11/11/1448'],
    ['الثالث عشر', '2027-04-25', '18/11/1448'], ['الرابع عشر', '2027-05-02', '25/11/1448'], ['الخامس عشر', '2027-05-23', '17/12/1448'], ['السادس عشر', '2027-05-30', '24/12/1448'], ['السابع عشر', '2027-06-06', '01/01/1449'], ['الثامن عشر', '2027-06-13', '08/01/1449'], ['التاسع عشر', '2027-06-20', '15/01/1449']];
  for (const [w, g, h] of W) { const r = at(g), n = cal.filter((x) => x[3] === 'الأسبوع ' + w); check(`الأسبوع ${w}: الأحد ${g} = ${h}`, r[1] === h && r[2] === 'الأحد' && r[3] === 'الأسبوع ' + w && n.length === 7 && n[0][0] === r[0], r); }
  const ev = (e) => cal.filter((r) => r[4] === e).map((r) => r[0]);
  check('إجازة يوم التأسيس: من 19 إلى 22 فبراير', String(ev('إجازة يوم التأسيس')) === String(['2027-02-19', '2027-02-20', '2027-02-21', '2027-02-22'].map(ser)) && at('2027-02-23')[5] === 'نعم');
  const off = (a, z) => { for (let s = ser(a); s <= ser(z); s++) if (by.get(s)[5] !== 'لا') return false; return true; };
  check('عيد الفطر: من 2027-02-26 حتى 2027-03-13 بلا تدريب، والعودة 14 مارس', off('2027-02-26', '2027-03-13') && at('2027-02-25')[5] === 'نعم' && at('2027-03-14')[5] === 'نعم' && ev('إجازة عيد الفطر').length === 16);
  check('عيد الأضحى: من 2027-05-07 حتى 2027-05-22 بلا تدريب، والعودة 23 مايو', off('2027-05-07', '2027-05-22') && at('2027-05-06')[5] === 'نعم' && at('2027-05-23')[5] === 'نعم' && ev('إجازة عيد الأضحى').length === 16);
  check('الاختبارات من 13 إلى 23 يونيو، وإجازة نهاية العام من 24 يونيو', ev('الاختبارات النهائية')[0] === ser('2027-06-13') && ev('الاختبارات النهائية').pop() === ser('2027-06-23') && ev('إجازة نهاية العام')[0] === ser('2027-06-24') && at('2027-06-10')[5] === 'نعم');
  check('أيام التدريب 83 يوماً (17 أسبوعاً ناقص يومي التأسيس)', cal.filter((r) => r[5] === 'نعم').length === 83);
  check('تاريخا الفصل وحالته', sql(`select starts||'|'||ends||'|'||starts_h||'|'||ends_h||'|'||status from term where id='1448-2'`) === '2027-01-17|2027-06-23|09/08/1448|18/01/1449|future');
  const h1 = sql(`select md5(data::text) from doc_term where term='1448-2' and id='calendar'`); mig();
  check('إعادة التشغيل لا تغير شيئاً', sql(`select md5(data::text) from doc_term where term='1448-2' and id='calendar'`) === h1 && sql(`select count(*) from term_log where term='1448-2' and detail ? 'source'`) === '1');

  // بعد نهاية الأول: شعبة جديدة تأخذ تواريخها من التقويم، ثم يُفعَّل الفصل
  sql(`update term set ends = riyadh_today() - 1 where id = '1448-1'`);
  let r = await rpc('term_section_save', { p_term: '1448-2', p: { crn: '81001', code: 'شبكا 222', course: 'شبكات واسعة', kind: 'كلاهما', trainer: IDS.t2, meets: [{ day: 'الاثنين', start: '08:00', dur: 100 }], rows: [{ id: id(1), name: N[0] }] } }, admin);
  const ds = JSON.parse(sql(`select data->'dates' from doc_term where term='1448-2' and col='sections' and id='81001'`));
  check('تواريخ الشعبة الجديدة هي أيام الاثنين في التقويم', r.ok && ds.length === cal.filter((x) => x[2] === 'الاثنين').length && ds[0] === '10/08/1448', r.ok ? ds.length : r.body);
  r = await rpc('term_activate', { p_term: '1448-2' }, admin);
  check('بعد التفعيل يصبح التقويم تقويم المنصة كما حُفظ', r.ok && sql(`select md5(data::text) from doc where col='meta' and id='calendar' and term='1448-2'`) === h1, r.body && r.body.message);
  L.done('تقويم الفصل الثاني 1448');
})().catch((e) => { console.error(e); process.exit(1); });
