// اختبار نظام التأكيد: رمز البريد + Authenticator + قفل صفحات الألعاب (REQUIRE_VERIFY=1)
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hotp } from '../lib/totp.js';

const port = 3198, base = 'http://127.0.0.1:' + port, DEV_KEY = 'verify-ci-key';
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-verify-'));
let logs = '';
const proc = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(port), FAKE: '1', ACCESS_KEYS: DEV_KEY, PUBLIC_URL: '', REQUIRE_VERIFY: '1', FREE_BETA: '1', DATA_DIR: dataDir, RESEND_API_KEY: '', ADMIN_EMAILS: 'boss@example.com', ADMIN_PASSWORD: 'admin-password-123456' }, stdio: ['ignore', 'pipe', 'pipe'] });
proc.stdout.on('data', b => { logs += b; }); proc.stderr.on('data', b => { logs += b; });
const post = async (p, body, cookie) => { const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) }); return { s: r.status, j: await r.json().catch(() => ({})), c: (r.headers.get('set-cookie') || '').split(';')[0] }; };
const lastCode = () => { const m = [...logs.matchAll(/\n(\d{6})\n/g)]; return m.length ? m[m.length - 1][1] : ''; };
try {
  for (let i = 0; i < 40; i++) { try { if ((await fetch(base + '/health')).ok) break; } catch {} await new Promise(r => setTimeout(r, 250)); }
  // الصفحات العامة مفتوحة، صفحة اللعبة مقفلة، رابط المنشئ بالمفتاح مفتوح
  assert.equal((await fetch(base + '/')).status, 200);
  assert.equal((await fetch(base + '/games')).status, 200);
  const locked = await fetch(base + '/games/printer-studio/', { redirect: 'manual' });
  assert.equal(locked.status, 302); assert.match(locked.headers.get('location'), /^\/login\?next=/);
  assert.equal((await fetch(base + '/games/printer-studio/?k=' + DEV_KEY)).status, 200);
  // تسجيل جديد: لا جلسة قبل التأكيد
  const em = 'ci' + Date.now() + '@example.com';
  const su = await post('/auth/signup', { email: em, name: 'CI', password: 'password-123' });
  assert.equal(su.j.step, 'email'); assert.ok(!su.c, 'no session before verification');
  let code = lastCode(); assert.match(code, /^\d{6}$/);
  assert.equal((await post('/auth/verify-email', { ticket: su.j.ticket, code: code === '000000' ? '111111' : '000000' })).s, 400);
  const ve = await post('/auth/verify-email', { ticket: su.j.ticket, code }); assert.equal(ve.s, 200); assert.equal(ve.j.step, 'done'); assert.ok(ve.c.startsWith('tp_sid='), 'session after email code');
  const me = await (await fetch(base + '/auth/me', { headers: { cookie: ve.c } })).json(); assert.equal(me.user.email, em); assert.equal(me.user.totp, false);
  assert.equal((await fetch(base + '/games/printer-studio/', { headers: { cookie: ve.c } })).status, 200);
  // الدخول لاحقاً: إيميل وكلمة سر فقط، بلا رمز بريد جديد
  const l1 = await post('/auth/login', { email: em, password: 'password-123' }); assert.equal(l1.s, 200); assert.equal(l1.j.step, undefined); assert.ok(l1.c.startsWith('tp_sid='));
  // Authenticator اختياري من صفحة الحساب
  const st = await post('/account/totp/setup', {}, ve.c); assert.ok(st.j.secret && st.j.uri.startsWith('otpauth://'));
  assert.equal((await post('/account/totp/enable', { code: '000000' }, ve.c)).s, 400);
  const en = await post('/account/totp/enable', { code: hotp(st.j.secret, Math.floor(Date.now() / 30000)) }, ve.c); assert.equal(en.s, 200); assert.equal(en.j.backupCodes.length, 8);
  // بعد تفعيله: كلمة المرور وحدها لا تكفي
  const lg = await post('/auth/login', { email: em, password: 'password-123' }); assert.equal(lg.j.step, 'totp'); assert.ok(!lg.c);
  assert.equal((await post('/auth/totp/login', { ticket: lg.j.ticket, code: '123456' })).s, 400);
  const bk = en.j.backupCodes[0], lg2 = await post('/auth/login', { email: em, password: 'password-123' });
  const ok2 = await post('/auth/totp/login', { ticket: lg2.j.ticket, code: bk }); assert.equal(ok2.s, 200);
  const lg3 = await post('/auth/login', { email: em, password: 'password-123' });
  assert.equal((await post('/auth/totp/login', { ticket: lg3.j.ticket, code: bk })).s, 400, 'backup code is one-time');
  // إيقافه يتطلب كلمة المرور + رمز
  assert.equal((await post('/account/totp/disable', { password: 'wrong-password', code: en.j.backupCodes[1] }, ok2.c)).s, 400);
  assert.equal((await post('/account/totp/disable', { password: 'password-123', code: en.j.backupCodes[1] }, ok2.c)).s, 200);
  assert.equal((await post('/auth/login', { email: em, password: 'password-123' })).j.step, undefined);
  // المشرف: كلمة المرور فقط
  const ad = await post('/auth/login', { email: 'boss@example.com', password: 'admin-password-123456' }); assert.equal(ad.s, 200); assert.equal(ad.j.step, undefined); assert.ok(ad.c.startsWith('tp_sid='));
  // استبدال حساب غير مؤكَّد من صاحب البريد الحقيقي
  const em2 = 'sq' + Date.now() + '@example.com';
  assert.equal((await post('/auth/signup', { email: em2, password: 'attacker-pass-1' })).j.step, 'email');
  assert.equal((await post('/auth/signup', { email: em2, password: 'owner-pass-123' })).j.step, 'email');
  assert.equal((await post('/auth/login', { email: em2, password: 'attacker-pass-1' })).s, 401);
  console.log('Verification flow checks passed: email code once, optional Authenticator, backup codes, admin password-only, game page lock.');
} catch (e) { console.error(e); console.error(logs.slice(-1500)); process.exitCode = 1; }
finally { proc.kill(); await new Promise(r => { proc.once('exit', r); setTimeout(r, 3000); }); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch {} }
