// وظيفة pw-otp عبر Gmail (SMTP بتشفير TLS): خادم بريد محلي بشهادة مؤقتة. يحتاج nodemailer وsmtp-server في NM.
// التشغيل: NM=/var/tmp/nm node --no-warnings --experimental-strip-types tests/stack/otp-smtp.test.js
const http = require('http'), path = require('path'), fs = require('fs'), os = require('os'), { execFileSync, spawnSync } = require('child_process');
const NM = path.join(process.env.NM || '/var/tmp/nm', 'node_modules');
if (!process.env.CERT) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'smtp-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost', '-keyout', d + '/k.pem', '-out', d + '/c.pem'], { stdio: 'ignore' });
  const r = spawnSync(process.execPath, [...process.execArgv, __filename], { stdio: 'inherit', env: { ...process.env, CERT: d, NODE_EXTRA_CA_CERTS: d + '/c.pem' } });
  fs.rmSync(d, { recursive: true }); process.exit(r.status);
}
require('module').registerHooks({ resolve: (s, c, n) => n(s.startsWith('npm:nodemailer@') ? require('url').pathToFileURL(require.resolve(path.join(NM, 'nodemailer'))).href : s, c) });
const { SMTPServer } = require(path.join(NM, 'smtp-server'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let pass = 0, fail = 0;
const check = (n, ok, x) => { ok ? pass++ : fail++; console.log(`  ${ok ? '✓' : '✗'} ${n}${ok ? '' : '  → ' + JSON.stringify(x)}`); };
(async () => {
  const got = [], sent = [], logs = [], USER = 'haader@example.org', PASS = 'abcdefghijklmnop', CODE = '482913', TO = 't1@example.org';
  const srv = new SMTPServer({ secure: true, key: fs.readFileSync(process.env.CERT + '/k.pem'), cert: fs.readFileSync(process.env.CERT + '/c.pem'),
    onAuth: (a, s, cb) => a.username === USER && a.password === PASS ? cb(null, { user: USER }) : cb(new Error('bad login ' + a.username)),
    onData: (st, s, cb) => { const c = []; st.on('data', (x) => c.push(x)); st.on('end', () => { got.push({ to: s.envelope.rcptTo.map((x) => x.address), from: s.envelope.mailFrom.address, raw: Buffer.concat(c).toString() }); cb(); }); } });
  srv.on('error', () => {}); await new Promise((r) => srv.listen(8465, 'localhost', r));
  const api = http.createServer((q, s) => { const c = []; q.on('data', (x) => c.push(x)); q.on('end', () => { const b = JSON.parse(Buffer.concat(c)); s.setHeader('content-type', 'application/json');
    if (q.url.endsWith('otp_begin')) return s.end(JSON.stringify({ id: 'r1', to: TO, code: CODE, mins: 10 })); sent.push(b); s.end('null'); }); });
  await new Promise((r) => api.listen(8464, '127.0.0.1', r));
  const env = { SUPABASE_URL: 'http://127.0.0.1:8464', SUPABASE_SERVICE_ROLE_KEY: 'k', OTP_SENDER: USER, SMTP_HOST: 'localhost', SMTP_PORT: '8465' };
  let h; globalThis.Deno = { env: { get: (k) => env[k] }, serve: (f) => { h = f; } }; const ce = console.error; console.error = (...a) => logs.push(a.join(' '));
  await import(path.join(__dirname, '../../supabase/functions/pw-otp/index.ts'));
  const post = async () => { const r = await h(new Request('http://f', { method: 'POST', body: JSON.stringify({ login: '1', contact: TO }) })); for (let i = 0, n = sent.length; i < 60 && sent.length === n; i++) await sleep(50); return r; };
  const on = async () => (await (await h(new Request('http://f'))).json()).email;
  check('دون كلمة التطبيق تبقى القناة مغلقة', await on() === false);
  env.GMAIL_APP_PASSWORD = 'abcd efgh ijkl mnop'; check('مع كلمة التطبيق تُفتح القناة', await on() === true);
  let r = await post(); const m = got[0], html = m && Buffer.from(m.raw.split(/\r\n\r\n/).slice(1).join('\n\n').replace(/\s/g, ''), 'base64').toString() ;
  check('أُرسل الرمز إلى البريد المسجل وحده عبر TLS، والمسافات في كلمة التطبيق لا تضر', r.status === 200 && got.length === 1 && m.to.join() === TO && m.from === USER && (m.raw.includes(CODE) || html.includes(CODE)), [r.status, got.length, logs]);
  check('سُجل نجاح الإرسال', sent[0]?.p_ok === true && !sent[0].p_err, sent);
  check('رد الوظيفة لا يحمل الرمز', !JSON.stringify(await r.json()).includes(CODE));
  env.GMAIL_APP_PASSWORD = 'wrongwrongwrong1'; await post(); check('كلمة تطبيق خاطئة: خطأ EAUTH بلا بيانات', sent[1]?.p_ok === false && sent[1].p_err === 'smtp EAUTH', sent[1]);
  env.GMAIL_APP_PASSWORD = PASS; env.SMTP_HOST = '127.0.0.1'; await post(); check('شهادة لا تطابق الخادم تُرفض ولا يُرسل شيء', sent[2]?.p_ok === false && got.length === 1, sent[2]);
  env.SMTP_HOST = 'localhost'; srv.close(); await sleep(100); await post(); check('الخادم متوقف: يُسجل الفشل', sent[3]?.p_ok === false, sent[3]);
  check('السجل بلا رمز ولا بريد ولا كلمة مرور', !logs.some((l) => l.includes(CODE) || l.includes('@') || l.includes(PASS) || l.includes('wrong')), logs);
  console.error = ce; api.closeAllConnections(); api.close(); console.log(`\nإرسال الرمز عبر Gmail: ${pass} نجح، ${fail} فشل`); process.exit(fail ? 1 : 0);
})();
