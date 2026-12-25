// يشغّل وظيفة pw-otp محلياً كما هي (بديل Deno صغير) مع مزود بريد وهمي على 8101 يحفظ ما أُرسل. للاختبار فقط.
const http = require('http'), path = require('path'), crypto = require('crypto');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const SECRET = process.env.JWT_SECRET || 'local-jwt-secret-local-jwt-secret-local-jwt-secret';
const h = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ role: 'service_role', iat: 1, exp: 4102444800 });
const KEY = h + '.' + crypto.createHmac('sha256', SECRET).update(h).digest('base64url');
module.exports = async function host(over) {
  const mails = [], st = { fail: false, delay: 0 }, logs = [], servers = [];
  const env = { SUPABASE_URL: 'http://127.0.0.1:54321', SUPABASE_SERVICE_ROLE_KEY: KEY, BREVO_API_KEY: 'test-key', OTP_SENDER: 'no-reply@example.org', BREVO_URL: 'http://127.0.0.1:8101', OTP_ORIGIN: 'http://127.0.0.1:8080', ...over };
  const listen = (fn, port) => new Promise((r) => { const s = http.createServer(fn); servers.push(s); s.listen(port, '127.0.0.1', r); });
  const body = (q) => new Promise((r) => { const c = []; q.on('data', (x) => c.push(x)); q.on('end', () => r(Buffer.concat(c))); });
  await listen(async (q, s) => { const b = await body(q); if (st.delay) await new Promise((r) => setTimeout(r, st.delay)); if (st.fail) { s.writeHead(500); return s.end('{}'); } mails.push({ key: q.headers['api-key'], ...JSON.parse(b) }); s.writeHead(201, { 'content-type': 'application/json' }); s.end('{"messageId":"x"}'); }, 8101);
  let handler; globalThis.Deno = { env: { get: (k) => env[k] }, serve: (f) => { handler = f; } }; globalThis.EdgeRuntime = { waitUntil: (p) => { p.catch(() => {}); } };
  const ce = console.error; console.error = (...a) => { logs.push(a.join(' ')); if (a[0] !== 'otp mail failed') ce(...a); };
  await import(path.join(__dirname, '../../supabase/functions/pw-otp/index.ts'));
  await listen(async (q, s) => { const b = await body(q); const r = await handler(new Request('http://f' + q.url, { method: q.method, headers: q.headers, body: ['GET', 'HEAD', 'OPTIONS'].includes(q.method) ? undefined : b })); s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(Buffer.from(await r.arrayBuffer())); }, 8100);
  return { mails, st, env, logs, code: () => /letter-spacing:8px[^>]*>(\d{6})</.exec(mails[mails.length - 1].htmlContent)[1], close: () => servers.forEach((x) => { x.closeAllConnections(); x.close(); }) };
};
