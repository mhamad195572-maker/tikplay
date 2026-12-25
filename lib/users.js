// المستخدمون والجلسات والاشتراكات والصلاحيات (تخزين دائم في Postgres عند ضبط DATABASE_URL، وإلا JSON في data/)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import pg from 'pg';
import { sendMail, codeMail, resetMail } from './mail.js';
import { newSecret, verifyTotp, otpauthUri } from './totp.js';

const scrypt = promisify(crypto.scrypt);
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DATA = process.env.DATA_DIR || path.join(ROOT, 'data');
fs.mkdirSync(DATA, { recursive: true });
const DAY = 86400000;
const list = v => String(v || '').split(',').map(s => s.trim()).filter(Boolean);

const HTTPS_PROD = /^https:/i.test(process.env.PUBLIC_URL || '');
let _keys = list(process.env.ACCESS_KEYS);
// الإنتاج (PUBLIC_URL بـ https) لا يعمل أبداً بلا حماية: إن نُسي ACCESS_KEYS نولّد مفتاحاً مؤقتاً مجهولاً
if (HTTPS_PROD && !_keys.length) { _keys = ['auto_' + crypto.randomBytes(24).toString('hex')]; console.error('⚠️  ACCESS_KEYS غير مضبوط في الإنتاج: عُطّل الوصول المفتوح. اضبط ACCESS_KEYS في إعدادات الخادم.'); }
if (HTTPS_PROD && process.env.DEV_BILLING === '1') console.error('⚠️  DEV_BILLING=1 مُتجاهَل لأن الخادم يعمل على https (الاشتراك التجريبي للتطوير فقط).');
export const ADMIN_KEYS = _keys;
export const ADMIN_EMAILS = list(process.env.ADMIN_EMAILS).map(s => s.toLowerCase());
// عند ضبط ADMIN_PASSWORD يصبح أول بريد في ADMIN_EMAILS محجوزاً: يُنشأ حسابه تلقائياً عند كل تشغيل ولا يستطيع أحد التسجيل به.
const ADMIN_RESERVED = ADMIN_EMAILS.length > 0 && !!process.env.ADMIN_PASSWORD;
export const TRIAL_DAYS = Math.max(0, Number(process.env.TRIAL_DAYS ?? 7));
// خطة مجانية دائمة (اختيارية): بعد انتهاء التجربة يبقى الحساب فعّالاً بالألعاب المعلّمة free فقط. مُطفأة افتراضياً: بعد التجربة يتوقف كل شيء لغير المشترك. FREE_PLAN=1 لتفعيلها.
export const FREE_PLAN = process.env.FREE_PLAN === '1';
// تاريخ بدء تجربة جديدة لكل الحسابات القائمة (مثلاً عند إنهاء الوضع التجريبي): كل حساب يحصل على TRIAL_DAYS يوماً من هذا التاريخ على الأقل. مثال: TRIAL_FROM=2026-12-26T00:00:00Z
export const TRIAL_FROM = Date.parse(process.env.TRIAL_FROM || '') || 0;
// وضع تجريبي مغلق: كل الألعاب مفتوحة للجميع مجاناً ولا يظهر أي دفع (FREE_BETA=1). للإطلاق التجاري احذفه.
export const FREE_BETA = process.env.FREE_BETA === '1';
// دخول مقفل: تأكيد البريد (رمز) + تطبيق Authenticator قبل أي جلسة. اتركه مطفأً حتى يعمل إرسال البريد (RESEND_API_KEY).
export const REQUIRE_VERIFY = process.env.REQUIRE_VERIFY === '1';
const SECURE_COOKIE = process.env.COOKIE_SECURE === '1' || /^https:/i.test(process.env.PUBLIC_URL || '');
const SESSION_TTL = 30 * DAY;

/* ---------- تخزين ---------- */
// إن وُجد DATABASE_URL تُحفظ كل المخازن في Postgres (جدول tp_kv) فلا تضيع الحسابات عند كل نشر على Render.
// بدونه: ملفات JSON في data/ (للتطوير المحلي). أول تشغيل مع قاعدة جديدة يرحّل ما في data/ إن وُجد.
const DB_URL = process.env.DATABASE_URL || '';
let pool = null;
const remote = new Map();
if (DB_URL) {
  const host = (() => { try { return new URL(DB_URL).hostname; } catch { return ''; } })();
  // العنوان الداخلي في Render بلا نقاط (بلا TLS)، والخارجي/السحابي يحتاج TLS. DATABASE_SSL=0|1 للتحكم اليدوي.
  const useSsl = process.env.DATABASE_SSL === '1' || (process.env.DATABASE_SSL !== '0' && host.includes('.') && !/^(localhost|127\.)/.test(host));
  pool = new pg.Pool({ connectionString: DB_URL, max: 3, ssl: useSsl ? { rejectUnauthorized: false } : undefined });
  pool.on('error', e => console.error('⚠️  DB pool:', e.message));
  try {
    await pool.query('create table if not exists tp_kv (name text primary key, data jsonb not null, updated_at timestamptz not null default now())');
    for (const r of (await pool.query('select name, data from tp_kv')).rows) remote.set(r.name, r.data);
    console.log(`✅ قاعدة البيانات متصلة (${remote.size} مخزن محفوظ)`);
  } catch (e) { console.error('❌ تعذّر الاتصال بقاعدة البيانات:', e.message); process.exit(1); }   // لا نكمل بتخزين مؤقت بصمت
}
const stores = [];
let frozen = false;   // أثناء الاسترجاع نوقف أي حفظ كي لا تُكتب بيانات قديمة فوق النسخة المستردّة
export function jsonStore(name, fallback) {
  const file = path.join(DATA, name);
  let data;
  if (pool && remote.has(name)) data = remote.get(name);
  else { try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { data = fallback(); } }
  let t = null, chain = Promise.resolve();
  const flush = () => {
    if (t) { clearTimeout(t); t = null; }
    if (frozen) return Promise.resolve();
    if (pool) {
      const json = JSON.stringify(data);
      chain = chain.then(() => pool.query('insert into tp_kv (name, data, updated_at) values ($1, $2::jsonb, now()) on conflict (name) do update set data = excluded.data, updated_at = now()', [name, json]))
        .catch(e => console.error('⚠️  تعذّر حفظ', name, e.message));
      return chain;
    }
    const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 }); fs.renameSync(tmp, file);
  };
  const s = { name, data, save() { if (!t) { t = setTimeout(flush, 150); t.unref(); } }, flush };
  stores.push(s); return s;
}
/* ---------- نسخة احتياطية واسترجاع (للمشرف) ---------- */
// الجلسات لا تُنسخ عمداً (ملف حسّاس وقصير العمر). النسخة تحوي حسابات العملاء وتجزئة كلمات السر ومفاتيحهم، فتُحفظ بسرّية.
const BACKUP_STORES = ['users.json', 'billing.json', 'room-rules.json', 'active-games.json', 'game-settings.json'];
export function exportBackup() {
  const out = {};
  for (const s of stores) if (BACKUP_STORES.includes(s.name)) out[s.name] = JSON.parse(JSON.stringify(s.data));
  return { app: 'tikplay', version: 1, createdAt: new Date().toISOString(), counts: { users: Object.keys(out['users.json']?.users || {}).length }, stores: out };
}
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
export function validateBackup(b) {
  if (!isObj(b) || b.app !== 'tikplay' || b.version !== 1 || !isObj(b.stores)) throw new Error('ملف النسخة الاحتياطية غير صالح');
  const names = Object.keys(b.stores);
  if (!names.includes('users.json')) throw new Error('الملف لا يحتوي بيانات العملاء');
  for (const n of names) {
    if (!BACKUP_STORES.includes(n) || !isObj(b.stores[n])) throw new Error('الملف يحتوي أقساماً غير معروفة أو تالفة: ' + n);
  }
  if (!isObj(b.stores['users.json'].users)) throw new Error('بيانات العملاء تالفة');
  if (b.stores['billing.json'] && !Array.isArray(b.stores['billing.json'].events)) throw new Error('بيانات الفوترة تالفة');
  return names;
}
// يكتب النسخة مباشرة في التخزين ثم يعيد تشغيل الخادم ليقرأها (Render يشغّله تلقائياً). النسخة السابقة تُحفظ في الصف backup:pre-restore.
export async function restoreBackup(b, { restart = true } = {}) {
  const names = validateBackup(b);
  frozen = true;
  try {
    if (pool) {
      const c = await pool.connect();
      const up = 'insert into tp_kv (name, data, updated_at) values ($1, $2::jsonb, now()) on conflict (name) do update set data = excluded.data, updated_at = now()';
      try {
        await c.query('begin');
        await c.query(up, ['backup:pre-restore', JSON.stringify(exportBackup())]);
        for (const n of names) await c.query(up, [n, JSON.stringify(b.stores[n])]);
        await c.query('commit');
      } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
    } else {
      for (const n of names) { const f = path.join(DATA, n), tmp = f + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(b.stores[n], null, 2), { mode: 0o600 }); fs.renameSync(tmp, f); }
    }
  } catch (e) { frozen = false; throw e; }
  if (restart) setTimeout(() => process.exit(0), 1200);
  return { restored: names, users: Object.keys(b.stores['users.json'].users).length };
}
export const flushAll = () => Promise.all(stores.map(s => { try { return s.flush(); } catch { return null; } }));
process.on('exit', () => { if (!pool) flushAll(); });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { Promise.race([flushAll(), new Promise(r => setTimeout(r, 4000))]).finally(() => process.exit(0)); });

const U = jsonStore('users.json', () => ({ users: {} }));
const S = jsonStore('sessions.json', () => ({ sessions: {} }));
const users = U.data.users, sessions = S.data.sessions;
const byEmail = new Map(), byKey = new Map(), byTt = new Map();
const index = u => { byEmail.set(u.email, u.id); byKey.set(u.overlayKey, u.id); if (u.tiktokUser) byTt.set(u.tiktokUser, u.id); };
Object.values(users).forEach(index);
for (const [k, v] of Object.entries(sessions)) if (v.exp < Date.now()) delete sessions[k];

/* ---------- أدوات ---------- */
const rand = n => crypto.randomBytes(n).toString('base64url');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
// مقارنة مفاتيح بزمن ثابت (تمنع تخمين المفتاح من فروق زمن الاستجابة)
const safeEq = (a, b) => crypto.timingSafeEqual(Buffer.from(sha(String(a))), Buffer.from(sha(String(b))));
const isAdminKey = k => !!k && ADMIN_KEYS.some(a => safeEq(a, k));
export const normEmail = e => String(e || '').trim().toLowerCase();
export const validEmail = e => e.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
export const validTikTok = v => /^[A-Za-z0-9._]{2,40}$/.test(String(v || ''));
async function hashPw(pw, salt = crypto.randomBytes(16).toString('hex')) {
  const h = await scrypt(pw, salt, 64); return `s1$${salt}$${h.toString('hex')}`;
}
async function checkPw(pw, stored) {
  const [, salt, hex] = String(stored).split('$'); if (!salt || !hex) return false;
  const h = await scrypt(pw, salt, 64), want = Buffer.from(hex, 'hex');
  return want.length === h.length && crypto.timingSafeEqual(h, want);
}
const DUMMY = hashPw('dummy-password-for-timing');

/* ---------- المستخدمون ---------- */
export async function createUser({ email, name, password }, opts = {}) {
  email = normEmail(email);
  if (!validEmail(email)) throw new Error('البريد الإلكتروني غير صالح');
  if (typeof password !== 'string' || password.length < 8 || password.length > 200) throw new Error('كلمة المرور يجب أن تكون 8 أحرف على الأقل');
  // بريد المشرف المحجوز لا يُسجَّل من الواجهة (نفس رسالة "مسجّل مسبقاً" كي لا نكشف شيئاً)
  const reserved = !opts.seed && ADMIN_RESERVED && email === ADMIN_EMAILS[0];
  // حساب جديد لم يؤكَّد بريده بعد (pendingSince) يمكن لصاحب البريد الحقيقي أن يستبدله؛ الحسابات القديمة والمؤكَّدة لا تُستبدل أبداً
  const ex = users[byEmail.get(email)];
  if (ex && ex.pendingSince && !ex.emailVerified && !ex.sub && !opts.seed) {
    byEmail.delete(ex.email); byKey.delete(ex.overlayKey); if (ex.tiktokUser) byTt.delete(ex.tiktokUser); delete users[ex.id];
  }
  if (byEmail.has(email) || reserved) throw new Error('هذا البريد مسجّل مسبقاً');
  const u = {
    id: 'u_' + rand(9), email, name: String(name || email.split('@')[0]).trim().slice(0, 60),
    passHash: await hashPw(password), createdAt: Date.now(), overlayKey: 'tpk_' + rand(24), tiktokUser: '',
    trialEndsAt: TRIAL_DAYS ? Date.now() + TRIAL_DAYS * DAY : 0, compUntil: 0, sub: null,
    emailVerified: !!opts.seed, pendingSince: REQUIRE_VERIFY && !opts.seed ? Date.now() : 0, totp: null, backup: []
  };
  users[u.id] = u; index(u); U.save(); return u;
}
export async function verifyLogin(email, password) {
  const u = users[byEmail.get(normEmail(email))];
  const ok = await checkPw(String(password || ''), u ? u.passHash : await DUMMY);
  return u && ok ? u : null;
}
export async function setPassword(u, current, next) {
  if (!(await checkPw(String(current || ''), u.passHash))) throw new Error('كلمة المرور الحالية غير صحيحة');
  if (typeof next !== 'string' || next.length < 8 || next.length > 200) throw new Error('كلمة المرور الجديدة قصيرة');
  u.passHash = await hashPw(next); U.save();
  for (const [k, v] of Object.entries(sessions)) if (v.uid === u.id) delete sessions[k];
  S.save();
}
/* ---------- نسيت كلمة المرور: رمز من 6 أرقام يصل للبريد (15 دقيقة، 5 محاولات)، ثم كلمة مرور جديدة ---------- */
const resetCodes = new Map();
setInterval(() => { const n = Date.now(); for (const [k, v] of resetCodes) if (v.exp < n) resetCodes.delete(k); }, 60000).unref();
export async function startReset(email) {                        // لا يكشف وجود البريد: الواجهة تردّ دائماً بنفس الجواب، وحساب المشرف لا يُستعاد بالبريد
  const u = userByEmail(email); if (!u || isAdminUser(u)) return;
  const e = resetCodes.get(u.id); if (e && Date.now() - e.sent < 45000) return;
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  resetCodes.set(u.id, { h: sha('rst' + code + u.id), exp: Date.now() + 900000, tries: 0, sent: Date.now() });
  try { await sendMail({ to: u.email, ...resetMail(code, u.name) }); } catch (err) { resetCodes.delete(u.id); console.error('reset mail failed:', err.message); }
}
export async function finishReset(email, code, next) {
  if (typeof next !== 'string' || next.length < 8 || next.length > 200) throw new Error('كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل');
  const bad = () => new Error('الرمز غير صحيح أو منتهي، اطلب رمزاً جديداً');
  const u = userByEmail(email); if (!u || isAdminUser(u)) throw bad();
  const e = resetCodes.get(u.id); if (!e || e.exp < Date.now()) throw bad();
  if (++e.tries > 5) { resetCodes.delete(u.id); throw bad(); }
  if (!safeEq(sha('rst' + String(code || '').trim() + u.id), e.h)) throw bad();
  resetCodes.delete(u.id);
  u.passHash = await hashPw(next); u.emailVerified = true; u.pendingSince = 0; U.save();
  for (const [k, v] of Object.entries(sessions)) if (v.uid === u.id) delete sessions[k];
  S.save();
}
export async function adminSetPassword(u, pw) {
  u.passHash = await hashPw(pw); U.save();
  for (const [k, v] of Object.entries(sessions)) if (v.uid === u.id) delete sessions[k];
  S.save();
}
export function setTikTok(u, name) {
  name = String(name || '').trim().replace(/^@/, '').toLowerCase();
  if (name && !validTikTok(name)) throw new Error('اسم حساب TikTok غير صالح');
  const owner = name && byTt.get(name);
  if (owner && owner !== u.id) throw new Error('هذا الحساب مرتبط بمستخدم آخر');
  if (u.tiktokUser) byTt.delete(u.tiktokUser);
  u.tiktokUser = name; if (name) byTt.set(name, u.id); U.save(); return u;
}
export function rotateKey(u) { byKey.delete(u.overlayKey); u.overlayKey = 'tpk_' + rand(24); byKey.set(u.overlayKey, u.id); U.save(); return u.overlayKey; }
export const userById = id => users[id] || null;
export const userByEmail = e => users[byEmail.get(normEmail(e))] || null;
export const userByKey = k => (k && users[byKey.get(k)]) || null;
export const userByCustomer = cid => cid ? Object.values(users).find(u => u.sub?.customerId === cid) || null : null;
export const allUsers = () => Object.values(users);
export function setSub(u, patch) { u.sub = { ...(u.sub || {}), ...patch }; U.save(); return u; }
export function grantDays(u, days) {
  u.compUntil = days > 0 ? Math.max(Date.now(), u.compUntil || 0) + days * DAY : 0; U.save(); return u;
}

/* ---------- الصلاحية ---------- */
export const isAdminUser = u => !!u && ADMIN_EMAILS.includes(u.email);
export function entitlement(u) {
  const now = Date.now(), s = u.sub;
  if (isAdminUser(u)) return { active: true, reason: 'admin' };
  if (FREE_BETA) return { active: true, reason: 'beta' };
  if (s && ['active', 'trialing'].includes(s.status) && (!s.periodEnd || s.periodEnd + DAY > now))
    return { active: true, reason: 'paid', plan: s.plan, until: s.periodEnd || null, cancelAtPeriodEnd: !!s.cancelAtPeriodEnd };
  if (s?.status === 'past_due' && s.periodEnd && s.periodEnd + 3 * DAY > now) return { active: true, reason: 'grace', until: s.periodEnd + 3 * DAY };
  if (u.compUntil > now) return { active: true, reason: 'comp', until: u.compUntil };
  const trialEnd = Math.max(u.trialEndsAt || 0, TRIAL_FROM && TRIAL_DAYS ? TRIAL_FROM + TRIAL_DAYS * DAY : 0);
  if (trialEnd > now) return { active: true, reason: 'trial', until: trialEnd };
  if (FREE_PLAN) return { active: true, reason: 'free', free: true };
  return { active: false, reason: s?.status === 'canceled' ? 'canceled' : u.trialEndsAt ? 'trial_ended' : 'none' };
}
export const entitledById = id => { const u = users[id]; return !!u && entitlement(u).active; };
export function publicUser(u) {
  return {
    id: u.id, email: u.email, name: u.name, tiktokUser: u.tiktokUser, overlayKey: u.overlayKey, createdAt: u.createdAt,
    isAdmin: isAdminUser(u), emailVerified: !!u.emailVerified, totp: !!u.totp?.enabled, entitlement: entitlement(u), hasBilling: !!u.sub?.customerId, simulated: !!u.sub?.simulated,
    sub: u.sub ? { plan: u.sub.plan, status: u.sub.status, periodEnd: u.sub.periodEnd || null, cancelAtPeriodEnd: !!u.sub.cancelAtPeriodEnd } : null
  };
}


/* ---------- تأكيد البريد + Authenticator ---------- */
// رمز البريد إجباري على المستخدمين عند REQUIRE_VERIFY. Authenticator اختياري لكل مستخدم ومتى فعّله صار مطلوباً عند كل دخول.
// المشرف يدخل بكلمة المرور فقط (بلا رمز بريد وبلا Authenticator إجباري)، إلا إن فعّل Authenticator بنفسه.
export const authStep = u => (REQUIRE_VERIFY && !u.emailVerified && !isAdminUser(u)) ? 'email' : u.totp?.enabled ? 'totp' : 'done';
// الجلسة لا تُمنح إلا بعد إتمام كل الخطوات، فيكفي هنا فحص تأكيد البريد (يُسقط الجلسات القديمة عند تفعيل القفل)
export const fullyVerified = u => !REQUIRE_VERIFY || !!u.emailVerified || isAdminUser(u);
const tickets = new Map(), emailCodes = new Map(), pendingTotp = new Map();
setInterval(() => { const n = Date.now(); for (const [k, v] of tickets) if (v.exp < n) tickets.delete(k); for (const [k, v] of emailCodes) if (v.exp < n) emailCodes.delete(k); }, 60000).unref();
const maskEmail = e => { const [a, d] = e.split('@'); return a.slice(0, 2) + '***@' + d; };
export function getTicket(t) {
  const k = sha(String(t || '')), x = tickets.get(k);
  if (!x || x.exp < Date.now() || !users[x.uid]) { tickets.delete(k); throw new Error('انتهت الجلسة، سجّل الدخول من جديد'); }
  return { k, x, u: users[x.uid] };
}
function ticketTry(tk) { if (++tk.x.tries > 8) { tickets.delete(tk.k); throw new Error('محاولات كثيرة، سجّل الدخول من جديد'); } }
export async function sendEmailCode(u) {
  const e = emailCodes.get(u.id); if (e && Date.now() - e.sent < 45000) throw new Error('انتظر قليلاً قبل إعادة الإرسال');
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  emailCodes.set(u.id, { h: sha(code + u.id), exp: Date.now() + 600000, tries: 0, sent: Date.now() });
  try { await sendMail({ to: u.email, ...codeMail(code, u.name) }); } catch (err) { emailCodes.delete(u.id); throw err; }
}
function checkEmailCode(u, code) {
  const e = emailCodes.get(u.id); if (!e || e.exp < Date.now()) throw new Error('انتهى الرمز، اطلب رمزاً جديداً');
  if (++e.tries > 5) { emailCodes.delete(u.id); throw new Error('محاولات كثيرة، اطلب رمزاً جديداً'); }
  if (!safeEq(sha(String(code || '').trim() + u.id), e.h)) throw new Error('الرمز غير صحيح');
  emailCodes.delete(u.id); u.emailVerified = true; u.pendingSince = 0; U.save();
}
// بعد نجاح كلمة المرور: إما جلسة مباشرة (step=done) أو تذكرة قصيرة العمر لإكمال الخطوات
export async function startAuth(u) {
  const step = authStep(u); if (step === 'done') return { step };
  const ticket = rand(24); tickets.set(sha(ticket), { uid: u.id, exp: Date.now() + 1800000, tries: 0 });
  if (step === 'email') await sendEmailCode(u);
  return { step, ticket, email: maskEmail(u.email) };
}
export async function resendEmail(ticket) { const { u } = getTicket(ticket); if (u.emailVerified) throw new Error('البريد مؤكَّد'); await sendEmailCode(u); return { ok: true }; }
export function verifyEmail(ticket, code) {
  const tk = getTicket(ticket); if (!tk.u.emailVerified) checkEmailCode(tk.u, code);
  const step = authStep(tk.u); if (step === 'done') tickets.delete(tk.k);
  return { step, ticket, u: tk.u };
}
export function totpBegin(u) { const secret = newSecret(); pendingTotp.set(u.id, secret); return { secret, uri: otpauthUri(secret, u.email) }; }
const newBackupCodes = () => Array.from({ length: 8 }, () => { const h = crypto.randomBytes(4).toString('hex'); return h.slice(0, 4) + '-' + h.slice(4); });
export function totpEnable(u, code) {
  const secret = pendingTotp.get(u.id); if (!secret) throw new Error('ابدأ الإعداد من جديد');
  const st = verifyTotp(secret, code); if (!st) throw new Error('الرمز غير صحيح، تأكد من وقت الجوال');
  const backups = newBackupCodes();
  u.totp = { secret, enabled: true, last: st }; u.backup = backups.map(b => sha(b)); U.save(); pendingTotp.delete(u.id); return backups;
}
export async function totpDisable(u, password, code) {
  if (!u.totp?.enabled) return;
  if (!(await checkPw(String(password || ''), u.passHash))) throw new Error('كلمة المرور غير صحيحة');
  if (!verifyTotp(u.totp.secret, code) && !(u.backup || []).includes(sha(String(code || '').trim().toLowerCase()))) throw new Error('الرمز غير صحيح');
  u.totp = null; u.backup = []; U.save();
}
export function totpLogin(ticket, code) {
  const tk = getTicket(ticket), u = tk.u; if (authStep(u) !== 'totp') throw new Error('الخطوة غير متاحة');
  ticketTry(tk); code = String(code || '').trim();
  const bi = (u.backup || []).indexOf(sha(code.toLowerCase()));
  if (bi >= 0) { u.backup.splice(bi, 1); U.save(); tickets.delete(tk.k); return u; }
  const st = verifyTotp(u.totp.secret, code, Date.now(), u.totp.last || 0);
  if (!st) throw new Error('الرمز غير صحيح');
  u.totp.last = st; U.save(); tickets.delete(tk.k); return u;
}
export function adminReset2fa(u) { u.totp = null; u.backup = []; U.save(); for (const [k, v] of Object.entries(sessions)) if (v.uid === u.id) delete sessions[k]; S.save(); }

/* ---------- الجلسات ---------- */
export const sameOrigin = req => { const o = req.headers.origin; if (!o) return true; try { return new URL(o).host === req.headers.host; } catch { return false; } };
export function parseCookies(req) {
  const out = {}; for (const part of String(req.headers.cookie || '').split(';')) { const i = part.indexOf('='); if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } return out;
}
export function newSession(uid) {
  const sid = rand(32); sessions[sha(sid)] = { uid, exp: Date.now() + SESSION_TTL }; S.save();
  return `tp_sid=${sid}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL / 1000}${SECURE_COOKIE ? '; Secure' : ''}`;
}
export function clearCookie() { return `tp_sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${SECURE_COOKIE ? '; Secure' : ''}`; }
export function sessionUser(req) {
  const sid = parseCookies(req).tp_sid; if (!sid) return null;
  const s = sessions[sha(sid)]; if (!s) return null;
  if (s.exp < Date.now()) { delete sessions[sha(sid)]; S.save(); return null; }
  const u = users[s.uid] || null;
  return u && fullyVerified(u) ? u : null;
}
export function destroySession(req) { const sid = parseCookies(req).tp_sid; if (sid) { delete sessions[sha(sid)]; S.save(); } }

/* ---------- تحديد الهوية لكل طلب ---------- */
// بلا ACCESS_KEYS = وضع تطوير مفتوح (مشرف للجميع). وإلا: مفتاح مشرف، أو مفتاح عميل مشترك، أو جلسة تسجيل دخول.
export function identify(req, url) {
  if (!ADMIN_KEYS.length) return { admin: true };
  const key = req.headers['x-access-key'] || url.searchParams.get('k') || '';
  if (isAdminKey(key)) return { admin: true };
  const ku = userByKey(key);
  if (ku) return entitlement(ku).active ? { user: ku, admin: isAdminUser(ku) } : null;
  if (sameOrigin(req)) { const su = sessionUser(req); if (su) { if (isAdminUser(su)) return { admin: true, user: su }; if (entitlement(su).active) return { user: su }; } }
  return null;
}
export function canRoom(who, room) {
  if (who.admin) return true;
  const t = who.user?.tiktokUser; return !!t && t === String(room || '').toLowerCase();
}
export const roomOf = (who, raw) => who.admin ? String(raw || '').replace(/^@/, '').trim() : (who.user?.tiktokUser || '');

/* ---------- حساب المشرف الدائم ---------- */
// عند كل تشغيل: إن لم يوجد حساب أول بريد في ADMIN_EMAILS يُنشأ بكلمة ADMIN_PASSWORD،
// وإن وُجد وكلمة المرور مختلفة تُزامَن مع ADMIN_PASSWORD. هكذا لا يضيع المشرف عند مسح data/ على Render المجاني.
async function ensureAdminAccount() {
  const email = ADMIN_EMAILS[0], pw = process.env.ADMIN_PASSWORD;
  if (!email || !pw) return;
  if (!validEmail(email)) { console.error('⚠️  ADMIN_EMAILS: البريد الأول غير صالح، لم يُنشأ حساب المشرف.'); return; }
  if (pw.length < 12 || pw.length > 200) { console.error('⚠️  ADMIN_PASSWORD يجب أن تكون 12 حرفاً على الأقل، لم يُنشأ حساب المشرف.'); return; }
  try {
    const u = userByEmail(email);
    if (u && !u.emailVerified) { u.emailVerified = true; u.pendingSince = 0; U.save(); }   // حساب المشرف يملكه الخادم: بريده مؤكَّد دائماً
    if (!u) { await createUser({ email, name: 'Admin', password: pw }, { seed: true }); console.log('✅ أُنشئ حساب المشرف.'); }
    else if (!(await checkPw(pw, u.passHash))) { await adminSetPassword(u, pw); console.log('✅ زُومنت كلمة مرور المشرف مع ADMIN_PASSWORD.'); }
    await flushAll();
  } catch (e) { console.error('⚠️  تعذّر تجهيز حساب المشرف:', e.message); }
}
await ensureAdminAccount();
