// إرسال البريد عبر Resend (بدون مكتبات). بلا RESEND_API_KEY: وضع تطوير يطبع الرسالة في سجل الخادم فقط.
const KEY = process.env.RESEND_API_KEY || '';
const FROM = process.env.MAIL_FROM || 'GutPlay <noreply@gutplay.com>';
export const mailReady = () => !!KEY;

export async function sendMail({ to, subject, text, html }) {
  if (!KEY) { console.log(`[mail:dev] to=${to} subject=${subject}\n${text}`); return { dev: true }; }
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [to], subject, text, html }),
    signal: AbortSignal.timeout(10000)
  });
  if (!r.ok) {
    const e = await r.text().catch(() => '');
    console.error('⚠️  Resend', r.status, e.slice(0, 300));
    throw new Error('تعذّر إرسال البريد الآن، حاول بعد قليل');
  }
  return { ok: true };
}

export const resetMail = (code, name = '') => ({
  subject: `GutPlay: ${code} رمز استعادة كلمة المرور / password reset code`,
  text: `${name ? 'مرحباً ' + name + '،\n' : ''}رمز استعادة كلمة المرور في GutPlay:\n\n${code}\n\nصالح 15 دقيقة. إن لم تطلبه تجاهل هذه الرسالة (كلمة مرورك لم تتغيّر).\n\nYour GutPlay password reset code is ${code}. It expires in 15 minutes. If you did not request it, ignore this email: your password has not changed.`,
  html: `<div style="font-family:Arial,sans-serif;max-width:420px;margin:auto;padding:20px;text-align:center"><h2 style="margin:0 0 8px">GutPlay</h2><p>رمز استعادة كلمة المرور<br>Password reset code</p><div style="font-size:34px;letter-spacing:8px;font-weight:700;background:#f1f3f9;border-radius:12px;padding:14px;direction:ltr">${code}</div><p style="color:#667;font-size:13px">صالح 15 دقيقة. إن لم تطلبه تجاهل الرسالة.<br>Valid for 15 minutes. If it was not you, ignore this email.</p></div>`
});
export const codeMail = (code, name = '') => ({
  subject: `GutPlay: ${code} رمز التأكيد`,
  text: `${name ? 'مرحباً ' + name + '،\n' : ''}رمز تأكيد بريدك في GutPlay:\n\n${code}\n\nصالح 10 دقائق. إن لم تطلبه تجاهل هذه الرسالة.\n\nYour GutPlay verification code is ${code}. It expires in 10 minutes. If you did not request it, ignore this email.`,
  html: `<div style="font-family:Arial,sans-serif;max-width:420px;margin:auto;padding:20px;direction:rtl;text-align:center"><h2 style="margin:0 0 8px">GutPlay</h2><p>رمز تأكيد بريدك الإلكتروني</p><div style="font-size:34px;letter-spacing:8px;font-weight:700;background:#f1f3f9;border-radius:12px;padding:14px;direction:ltr">${code}</div><p style="color:#667;font-size:13px">صالح 10 دقائق. إن لم تطلبه تجاهل هذه الرسالة.</p><p style="color:#889;font-size:12px;direction:ltr">Your verification code. It expires in 10 minutes.</p></div>`
});
