// منصة حاضر: إرسال رمز التحقق لاستعادة كلمة المرور.
// GET  → القنوات المفعّلة. POST {login, contact} → {ok, id} والرد واحد، طابقت البيانات أم لم تطابق.
// الأسرار (في إعدادات الوظائف لا في الشيفرة): OTP_SENDER بريد المرسل، ومعه أحد مزوّدين:
//   GMAIL_APP_PASSWORD كلمة تطبيق لبريد Gmail المرسل (المنفذ 465، فالمنفذان 25 و587 محجوبان في Supabase)،
//   أو BREVO_API_KEY. إن وُجد الاثنان استُخدم Gmail.
// لا يُسجَّل الرمز ولا البريد في أي سجل.
const env = (k: string) => Deno.env.get(k) ?? '';
// OTP_ORIGIN: نطاق واحد أو أكثر بفاصلة (الاستضافتان معاً مدة الانتقال). يُعاد النطاق الطالب إن كان منها، وإلا فالأول.
const ORIGINS = (env('OTP_ORIGIN') || 'https://3bdr7man.github.io,https://haader-masar.pages.dev').split(',').map((x) => x.trim()).filter(Boolean);
const CORS = { 'access-control-allow-origin': ORIGINS[0], 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'GET, POST, OPTIONS', vary: 'origin' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const adminKey = () => { try { const k = JSON.parse(env('SUPABASE_SECRET_KEYS')); if (k.default) return k.default as string; } catch { /* المفتاح السابق */ } return env('SUPABASE_SERVICE_ROLE_KEY'); };

async function rpc(fn: string, body: unknown) {
  const key = adminKey(), h: Record<string, string> = { apikey: key, 'content-type': 'application/json' };
  if (!key.startsWith('sb_')) h.authorization = 'Bearer ' + key;
  const r = await fetch(env('SUPABASE_URL') + '/rest/v1/rpc/' + fn, { method: 'POST', headers: h, body: JSON.stringify(body) });
  if (!r.ok) throw new Error('rpc ' + r.status);
  const t = await r.text(); return t ? JSON.parse(t) : null;
}

const mail = (code: string, mins: number) => `<!doctype html><html lang="ar" dir="rtl"><body style="margin:0;background:#f4f6f9;font-family:Tahoma,Arial,sans-serif;color:#12263f"><div style="max-width:480px;margin:24px auto;background:#fff;border-radius:12px;padding:28px">
<h1 style="font-size:18px;margin:0 0 12px;color:#003366">منصة حاضر، الكلية التقنية ببيشة</h1><p style="line-height:1.8;margin:0 0 16px">رمز التحقق لاستعادة كلمة المرور:</p>
<p dir="ltr" style="font-size:32px;letter-spacing:8px;font-weight:700;text-align:center;background:#eef3f9;border-radius:8px;padding:14px;margin:0 0 16px">${code}</p>
<p style="line-height:1.8;margin:0">الرمز صالح ${mins} دقائق ولمرة واحدة. لا تعطه لأحد، ولن يطلبه منك مدربك ولا إدارة المنصة. إن لم تطلب استعادة كلمة المرور فتجاهل هذه الرسالة، وكلمة مرورك لم تتغير.</p></div></body></html>`;

const SUBJECT = 'رمز التحقق لاستعادة كلمة المرور', NAME = 'منصة حاضر';
const gmailPass = () => env('GMAIL_APP_PASSWORD').replace(/\s+/g, '');

async function viaGmail(to: string, html: string) {
  const { default: nodemailer } = await import('npm:nodemailer@11.1.0');
  const t = nodemailer.createTransport({
    host: env('SMTP_HOST') || 'smtp.gmail.com', port: Number(env('SMTP_PORT') || 465), secure: true, auth: { user: env('OTP_SENDER'), pass: gmailPass() },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000, disableFileAccess: true, disableUrlAccess: true,
  });
  // رمز الخطأ وحده يُسجَّل: نص رد الخادم قد يحوي البريد
  try { await t.sendMail({ from: { name: NAME, address: env('OTP_SENDER') }, to, subject: SUBJECT, html }); return ''; } catch (e) { return 'smtp ' + ((e as { code?: string }).code || 'error'); } finally { t.close(); }
}

async function viaBrevo(to: string, html: string) {
  const x = await fetch((env('BREVO_URL') || 'https://api.brevo.com') + '/v3/smtp/email', {
    method: 'POST', signal: AbortSignal.timeout(15000), headers: { accept: 'application/json', 'api-key': env('BREVO_API_KEY'), 'content-type': 'application/json' },
    body: JSON.stringify({ sender: { name: NAME, email: env('OTP_SENDER') }, to: [{ email: to }], subject: SUBJECT, htmlContent: html }),
  });
  await x.body?.cancel(); return x.ok ? '' : 'http ' + x.status;
}

async function send(r: { id: string; to: string; code: string; mins: number }) {
  let err = '';
  try { err = await (gmailPass() ? viaGmail : viaBrevo)(r.to, mail(r.code, r.mins)); } catch (e) { err = (e as Error).name || 'error'; }
  const ok = !err;
  try { await rpc('otp_sent', { p_id: r.id, p_ok: ok, p_err: err || null }); } catch { console.error('otp_sent failed'); }
  if (!ok) console.error('otp mail failed', err);
}

Deno.serve(async (req: Request) => {
  const res = await handle(req), from = req.headers.get('origin') ?? '';
  if (ORIGINS.includes(from)) res.headers.set('access-control-allow-origin', from);
  return res;
});

async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const email = !!(env('OTP_SENDER') && (gmailPass() || env('BREVO_API_KEY')));
  if (req.method === 'GET') return json({ email, sms: false });
  if (req.method !== 'POST') return json({ ok: false }, 405);
  if (!email) return json({ ok: false, why: 'off' }, 503);
  let b: { login?: unknown; contact?: unknown }; try { b = await req.json(); } catch { return json({ ok: false }, 400); }
  const login = String(b?.login ?? '').slice(0, 120), contact = String(b?.contact ?? '').slice(0, 200);
  if (!login.trim() || !contact.trim()) return json({ ok: false }, 400);
  try {
    const r = await rpc('otp_begin', { p_login: login, p_contact: contact, p_ip: (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim(), p_channels: ['email'] });
    if (r.limited) return json({ ok: false, why: 'limited' }, 429);
    // الإرسال بعد الرد، فلا يدل زمن الرد على وجود الحساب
    if (r.code) { const p = send(r); const rt = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime; if (rt) rt.waitUntil(p); }
    return json({ ok: true, id: r.id });
  } catch (e) { console.error('otp', (e as Error).message); return json({ ok: false }, 500); }
}
