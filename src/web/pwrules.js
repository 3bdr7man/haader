/* ====================================================================
   قواعد كلمة المرور الجديدة ومؤشر قوتها (نسخة الويب): استعادة كلمة المرور، وتغييرها للمتدرب والمدرب.
   كلمة المرور لا تغادر المتصفح (يصل الخادم بصمة PBKDF2)، فالفحص هنا لا في الخادم.
   ==================================================================== */
(() => {
  const COMMON = new Set(('password passw0rd password1 password12 password123 pass1234 pass12345 p@ssw0rd p@ssword qwerty12 qwerty123 qwertyuiop qwer1234 asdf1234 asdfghjkl zxcvbnm1 zxcvbnm123 1q2w3e4r 1q2w3e4r5t 1qaz2wsx q1w2e3r4 ' +
    'abc12345 abcd1234 abcdefg1 a1234567 a12345678 a123456789 aa123456 aa112233 aa12345678 admin123 admin1234 administrator welcome1 welcome123 letmein1 iloveyou iloveyou1 football1 monkey123 dragon123 sunshine1 princess1 superman1 ' +
    'saudi123 saudi1234 ksa12345 riyadh123 bisha123 bisha1234 tvtc1234 tvtc2026 haader123 hader123 masar123 test1234 user1234 student1 student123 trainee1 trainee123 trainer1 trainer123 cisco123 cisco1234 network1 network123 computer1 ' +
    'mohammed1 mohammed123 mohamed123 ahmed123 ahmed1234 abdullah1 abdullah123 abdulrahman1 khalid123 allah123 changeme changeme1 temp1234 secret123 google123').split(' '));
  const SEQ = ['01234567890', '09876543210', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  const plain = (p) => p.toLowerCase().replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c));
  /* كلمة شائعة: من القائمة ولو أُضيفت إليها أرقام أو رموز في آخرها، أو محرف مكرر، أو تتابع لوحة المفاتيح */
  function weak(p) {
    const s = plain(p), core = s.replace(/[^a-z0-9]+$/, '');
    if (COMMON.has(s) || COMMON.has(core) || COMMON.has(core.replace(/@/g, 'a').replace(/0/g, 'o'))) return true;
    if (new Set(s).size <= 3 || /^(.{1,4})\1+$/.test(s)) return true;
    const cov = SEQ.reduce((m, q) => { for (let n = Math.min(q.length, s.length); n >= 5; n--) for (let i = 0; i + n <= q.length; i++) if (s.includes(q.substr(i, n))) return Math.max(m, n); return m; }, 0);
    return cov > 0 && s.length - cov < 4;
  }
  function test(p, login) {
    p = String(p || ''); const u = plain(String(login || '')).split('@')[0];
    const own = !!u && u.length >= 4 && plain(p).includes(u);
    const R = [['8 أحرف على الأقل', p.length >= 8], ['حرف واحد ورقم واحد على الأقل', /\p{L}/u.test(p) && /\p{Nd}/u.test(p)], ['لا تتضمن الرقم التدريبي أو اسم المستخدم', !!p && !own], ['ليست كلمة شائعة أو سهلة التخمين', p.length >= 8 && !weak(p)]];
    const ok = R.every((x) => x[1]);
    const kinds = [/[a-z]/, /[A-Z]/, /\p{Nd}/u, /[^\p{L}\p{Nd}]/u].filter((x) => x.test(p)).length;
    const sc = !p ? 0 : !ok ? 1 : p.length >= 14 || (p.length >= 12 && kinds >= 3) ? 4 : p.length >= 10 && kinds >= 3 ? 3 : 2;
    return { ok, rules: R, score: sc, label: ['', 'ضعيفة', 'مقبولة', 'جيدة', 'قوية'][sc], err: ok ? '' : own ? 'لا تتضمن كلمة المرور رقمك التدريبي أو اسم المستخدم.' : p.length < 8 ? 'كلمة المرور 8 أحرف على الأقل.' : /^\p{Nd}+$/u.test(p) ? 'لا تكن كلمة المرور أرقاماً فقط: أضف حروفاً.' : !R[1][1] ? 'اجعل في كلمة المرور حرفاً ورقماً على الأقل.' : 'هذه كلمة شائعة أو سهلة التخمين. اختر غيرها.' };
  }
  const html = (t) => `<div class="pwm-b s${t.score}" role="img" aria-label="قوة كلمة المرور: ${t.label || 'لم تُكتب بعد'}"><i></i><i></i><i></i><i></i></div><small>${t.score ? 'قوة كلمة المرور: <b>' + t.label + '</b>' : 'متطلبات كلمة المرور'}</small><ul>${t.rules.map((x) => `<li class="${x[1] ? 'ok' : ''}">${x[0]}</li>`).join('')}</ul>`;
  const loginOf = (id) => { try { return id === 'prN' ? ((window.HAADER_PW && window.HAADER_PW.F.check) || {}).login : id === 'cpN' ? (A.me && A.me.username) : (window.HAADER_WEB && window.HAADER_WEB.S && window.HAADER_WEB.S.trainee) || ((document.querySelector('[data-tid]') || {}).dataset || {}).tid; } catch (e) { return ''; } };
  /* المؤشر يُضاف تلقائياً تحت حقل الكلمة الجديدة في كل نماذج التغيير */
  const IDS = ['prN', 'tpN', 'cpN'];
  function mount(i) {
    let m = i.parentNode.parentNode.querySelector('.pwm'); if (!m) { m = document.createElement('div'); m.className = 'pwm'; m.id = i.id + 'M'; i.parentNode.insertAdjacentElement('afterend', m); i.setAttribute('aria-describedby', m.id); }
    const h = html(test(i.value, loginOf(i.id))); if (m.innerHTML !== h) m.innerHTML = h;
  }
  document.addEventListener('focusin', (e) => { if (e.target && IDS.includes(e.target.id)) mount(e.target); });
  document.addEventListener('input', (e) => { if (e.target && IDS.includes(e.target.id)) mount(e.target); });
  window.HAADER_PWR = { test };
  pwRuleErr = function (p, r, u) { const t = test(p, u && u.username); return t.err || (p !== r ? 'كلمة المرور الجديدة وتأكيدها غير متطابقين.' : ''); };   // eslint-disable-line no-func-assign
})();
