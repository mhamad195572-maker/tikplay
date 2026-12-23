// TOTP (RFC 6238) متوافق مع Google Authenticator / Microsoft Authenticator / Authy: SHA-1، 6 أرقام، 30 ثانية.
import crypto from 'node:crypto';

const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function b32enc(buf) {
  let bits = 0, v = 0, out = '';
  for (const b of buf) { v = (v << 8) | b; bits += 8; while (bits >= 5) { out += ALPHA[(v >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits) out += ALPHA[(v << (5 - bits)) & 31];
  return out;
}
export function b32dec(s) {
  let bits = 0, v = 0; const out = [];
  for (const c of String(s).toUpperCase().replace(/[^A-Z2-7]/g, '')) { v = (v << 5) | ALPHA.indexOf(c); bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
export const newSecret = () => b32enc(crypto.randomBytes(20));

export function hotp(secret, counter) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', b32dec(secret)).update(msg).digest();
  const o = h[19] & 15;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1000000).padStart(6, '0');
}
// يقبل الخطوة الحالية والسابقة والتالية (فرق ساعة الجوال). يعيد رقم الخطوة المقبولة أو 0 (لمنع إعادة استعمال نفس الرمز).
export function verifyTotp(secret, code, now = Date.now(), after = 0) {
  code = String(code || '').replace(/\s/g, ''); if (!/^\d{6}$/.test(code)) return 0;
  const step = Math.floor(now / 30000);
  for (const d of [0, -1, 1]) {
    const c = step + d; if (c <= after) continue;
    const want = Buffer.from(hotp(secret, c)), got = Buffer.from(code);
    if (crypto.timingSafeEqual(want, got)) return c;
  }
  return 0;
}
export const otpauthUri = (secret, email) => `otpauth://totp/GutPlay:${encodeURIComponent(email)}?secret=${secret}&issuer=GutPlay&algorithm=SHA1&digits=6&period=30`;
