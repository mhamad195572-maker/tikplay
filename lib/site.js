// موجّه الموقع: الصفحات والملفات الثابتة والألعاب وواجهات الحساب والفوترة والإدارة
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createUser, verifyLogin, newSession, clearCookie, sessionUser, destroySession, publicUser, setPassword, setTikTok, rotateKey,
  identify, sameOrigin, allUsers, userByEmail, grantDays, entitlement, isAdminUser, TRIAL_DAYS, FREE_PLAN, FREE_BETA, adminSetPassword, exportBackup, restoreBackup,
  REQUIRE_VERIFY, startAuth, startReset, finishReset, resendEmail, verifyEmail, totpLogin, adminReset2fa, totpBegin, totpEnable, totpDisable
} from './users.js';
import { PLANS, CURRENCY, billingMode, checkout, portal, handleWebhook } from './billing.js';
import { listGames, GAMES_DIR } from './games.js';
import crypto from 'node:crypto';

const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
const HTTPS = /^https:/i.test(PUBLIC_URL);
const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || '';
const COMPANY_NAME = process.env.COMPANY_NAME || 'GutPlay';
const originOf = req => PUBLIC_URL || `http://${req.headers.host || 'localhost:3000'}`;

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PUB = path.join(ROOT, 'public');
const PAGES = {
  '/': 'index.html', '/games': 'games.html', '/games/': 'games.html', '/login': 'auth.html', '/signup': 'auth.html',
  '/account': 'account.html', '/admin': 'admin.html', '/control-center': 'control-center.html', '/workspace': 'workspace.html', '/live-control': 'live-control.html', '/remote': 'remote.html', '/legal': 'legal.html', '/terms': 'legal.html', '/privacy': 'legal.html'
};
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8'
};
const CSP = "default-src 'self'; img-src 'self' https: data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:; frame-src 'self'; base-uri 'self'; object-src 'none'; form-action 'self'";
const SEC = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'x-frame-options': 'SAMEORIGIN', 'permissions-policy': 'camera=(self), microphone=(), geolocation=()', ...(HTTPS ? { 'strict-transport-security': 'max-age=31536000' } : {}) };

function json(res, code, data, extra = {}) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SEC, ...extra });
  res.end(JSON.stringify(data));
}
function sendFile(req, res, file, cache, status = 200) {
  const ext = path.extname(file).toLowerCase(), type = MIME[ext];
  if (!type) return json(res, 404, { error: 'not found' });
  let st; try { st = fs.statSync(file); } catch { return json(res, 404, { error: 'not found' }); }
  if (!st.isFile()) return json(res, 404, { error: 'not found' });
  const h = { 'content-type': type, 'cache-control': ext === '.html' ? 'no-cache' : cache, ...SEC };
  if (ext === '.html') {
    h['content-security-policy'] = CSP;
    const body = Buffer.from(fs.readFileSync(file, 'utf8').replaceAll('{{ORIGIN}}', originOf(req)));
    h['content-length'] = body.length; res.writeHead(status, h);
    return req.method === 'HEAD' ? res.end() : res.end(body);
  }
  h['content-length'] = st.size; res.writeHead(status, h);
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}
// يمنع الخروج من المجلد ويرفض المسارات المخفية أو التي تبدأ بـ _
function safeJoin(base, rel) {
  let dec; try { dec = decodeURIComponent(rel); } catch { return null; }
  if (dec.includes('\0') || dec.split('/').some(s => s.startsWith('.') || s.startsWith('_'))) return null;
  const full = path.resolve(base, '.' + path.sep + dec);
  return full.startsWith(base + path.sep) ? full : null;
}
function rawBody(req, limit = 262144) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', c => { n += c.length; if (n > limit) { reject(new Error('body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export async function handleSite(req, res, url, ctx) {
  const p = url.pathname, m = req.method;
  const isRead = m === 'GET' || m === 'HEAD';

  /* ---- ملفات الموقع العامة ---- */
  if (isRead && p === '/robots.txt') {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' });
    res.end(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /account\nDisallow: /api/\nSitemap: ${originOf(req)}/sitemap.xml\n`); return true;
  }
  if (isRead && p === '/sitemap.xml') {
    const o = originOf(req);
    res.writeHead(200, { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' });
    res.end('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + ['/', '/games', '/signup', '/legal'].map(x => `<url><loc>${o}${x}</loc></url>`).join('') + '</urlset>'); return true;
  }
  if (isRead && p === '/favicon.ico') { res.writeHead(301, { location: '/assets/favicon.svg' }); res.end(); return true; }

  /* ---- صفحات ---- */
  if (isRead && p === '/admin') {                          // لوحة إدارة الموقع: للمشرف فقط (الزبائن والزوار لا يرون الصفحة أصلاً)
    const who = identify(req, url);
    if (!who?.admin) { res.writeHead(302, { location: sessionUser(req) ? '/account' : '/login?next=%2Fadmin', 'cache-control': 'no-store' }); res.end(); return true; }
    return sendFile(req, res, path.join(PUB, PAGES[p]), 'no-store'), true;
  }
  if (isRead && PAGES[p]) return sendFile(req, res, path.join(PUB, PAGES[p]), 'no-cache'), true;
  if (isRead && p === '/pricing') { res.writeHead(302, { location: '/#pricing' }); res.end(); return true; }
  if (isRead && (p === '/overlay' || p === '/legacy')) {      // توافق مع الروابط القديمة
    const qs = new URLSearchParams(url.searchParams); if (p === '/legacy') qs.set('bg', '1');
    res.writeHead(302, { location: '/games/ember-printer/?' + qs }); res.end(); return true;
  }
  /* ---- ملفات ثابتة وألعاب ---- */
  if (isRead && (p.startsWith('/assets/') || p.startsWith('/sdk/'))) {
    const f = safeJoin(PUB, p); return f ? sendFile(req, res, f, 'public, max-age=300') : json(res, 404, { error: 'not found' }), true;
  }
  /* ---- تثبيت اللعبة كتطبيق (أيقونة بملء الشاشة): service worker + manifest خاص بكل رابط ---- */
  if (isRead && p === '/games/sw.js') {
    res.writeHead(200, { 'content-type': MIME['.js'], 'cache-control': 'no-cache', 'service-worker-allowed': '/games/', ...SEC });
    return req.method === 'HEAD' ? res.end() : fs.createReadStream(path.join(PUB, 'sdk', 'tp-sw.js')).pipe(res), true;
  }
  const mf = isRead && /^\/games\/([a-z0-9][a-z0-9-]{1,40})\/manifest\.webmanifest$/.exec(p);
  if (mf) {
    const g = listGames().find(x => x.id === mf[1] && x.status === 'live');
    if (!g) return json(res, 404, { error: 'not found' }), true;
    const search = url.search.length <= 1500 ? url.search : '';       // start_url يحمل نفس الرابط (u و k) فتفتح الأيقونة نفس البث
    const title = g.title.ar || g.title.en || 'GutPlay';
    const body = JSON.stringify({
      id: `/games/${g.id}/${search}`, name: `${title} — GutPlay`, short_name: title.slice(0, 12),
      start_url: `/games/${g.id}/${search}`, scope: `/games/${g.id}/`,
      display: 'fullscreen', display_override: ['fullscreen', 'standalone'],
      background_color: '#0a0e1a', theme_color: '#0a0e1a', lang: 'ar', dir: 'rtl',
      icons: [
        { src: '/assets/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/assets/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: '/assets/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
      ]
    });
    res.writeHead(200, { 'content-type': 'application/manifest+json; charset=utf-8', 'cache-control': 'no-store', ...SEC });
    return req.method === 'HEAD' ? res.end() : res.end(body), true;
  }
  if (isRead && p.startsWith('/games/')) {
    const rest = p.slice(7);
    if (/^[a-z0-9-]+$/.test(rest)) { res.writeHead(302, { location: `/games/${rest}/${url.search}` }); res.end(); return true; }
    let f = safeJoin(GAMES_DIR, rest.endsWith('/') ? rest + 'index.html' : rest);
    const isHtml = !!f && /\.html?$/i.test(f);
    // دخول مقفل: صفحات الألعاب تحتاج جلسة مؤكَّدة أو مفتاح المنشئ (?k=) — قائمة الألعاب /games تبقى عامة
    if (REQUIRE_VERIFY && isHtml && !identify(req, url)) {
      res.writeHead(302, { location: '/login?next=' + encodeURIComponent(p + url.search), 'cache-control': 'no-store' }); res.end(); return true;
    }
    return f ? sendFile(req, res, f, REQUIRE_VERIFY && isHtml ? 'private, no-store' : 'public, max-age=300') : json(res, 404, { error: 'not found' }), true;
  }

  /* ---- واجهات عامة ---- */
  if (isRead && p === '/api/config') {
    return json(res, 200, { brand: 'GutPlay', support: SUPPORT_EMAIL, company: COMPANY_NAME, billing: billingMode(), currency: CURRENCY, trialDays: TRIAL_DAYS, freePlan: FREE_PLAN, beta: FREE_BETA, locked: REQUIRE_VERIFY, plans: Object.values(PLANS).map(x => ({ id: x.id, amount: x.amount, interval: x.interval })) }), true;
  }
  if (isRead && p === '/api/games') return json(res, 200, { games: listGames() }), true;

  /* ---- كل ما يلي POST/GET لواجهات الحساب ---- */
  const accountRoute = p.startsWith('/auth/') || p.startsWith('/account/') || p.startsWith('/billing/') || p.startsWith('/api/admin/');
  if (!accountRoute) {
    if (isRead && !p.startsWith('/api/') && p !== '/live' && /text\/html/.test(req.headers.accept || '')) { sendFile(req, res, path.join(PUB, '404.html'), 'no-cache', 404); return true; }
    return false;
  }

  if (p === '/billing/webhook' && m === 'POST') {                  // يعتمد على توقيع Stripe لا على الجلسة
    let raw; try { raw = await rawBody(req); } catch { json(res, 413, { error: 'too large' }); return true; }
    try { json(res, 200, handleWebhook(raw, req.headers['stripe-signature'])); }
    catch (e) { json(res, e.status || 400, { error: e.message }); }
    return true;
  }
  if (p === '/auth/me' && isRead) {
    const u = sessionUser(req); return json(res, 200, { user: u ? publicUser(u) : null }), true;
  }
  if (p === '/api/admin/users' && isRead) {
    const who = identify(req, url); if (!who?.admin) return json(res, 403, { error: 'للمشرف فقط' }), true;
    return json(res, 200, { users: allUsers().map(u => { const e = entitlement(u); return { email: u.email, name: u.name, tiktokUser: u.tiktokUser, createdAt: u.createdAt, status: e.reason, active: e.active, until: e.until || null, plan: u.sub?.plan || null }; }).sort((a, b) => b.createdAt - a.createdAt).slice(0, 500) }), true;
  }
  if (p === '/api/admin/backup' && isRead) {
    const who = identify(req, url); if (!who?.admin) return json(res, 403, { error: 'للمشرف فقط' }), true;
    if (!ctx.allowRate(req, 'backup', 10)) return json(res, 429, { error: 'طلبات كثيرة، حاول بعد قليل' }), true;
    const file = `tikplay-backup-${new Date().toISOString().slice(0, 10)}.json`;
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="${file}"`, 'cache-control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : JSON.stringify(exportBackup(), null, 1)); return true;
  }
  if (m !== 'POST') return json(res, 405, { error: 'method not allowed' }), true;

  // حماية CSRF: نفس الأصل + JSON فقط
  if (!sameOrigin(req) || !String(req.headers['content-type'] || '').includes('application/json')) return json(res, 403, { error: 'طلب مرفوض' }), true;
  let body; try { body = await ctx.readBody(req); } catch (e) { return json(res, 400, { error: e.message }), true; }
  const limited = (key, n) => !ctx.allowRate(req, key, n) && (json(res, 429, { error: 'طلبات كثيرة، حاول بعد قليل' }), true);

  try {
    if (p === '/auth/signup') {
      if (limited('signup', 6)) return true;
      const u = await createUser(body);
      const a = await startAuth(u);
      if (a.step !== 'done') return json(res, 200, a), true;
      return json(res, 200, { user: publicUser(u) }, { 'set-cookie': newSession(u.id) }), true;
    }
    if (p === '/auth/login') {
      if (limited('login', 12)) return true;
      const u = await verifyLogin(body.email, body.password);
      if (!u) return json(res, 401, { error: 'البريد أو كلمة المرور غير صحيحة' }), true;
      const a = await startAuth(u);
      if (a.step !== 'done') return json(res, 200, a), true;
      return json(res, 200, { user: publicUser(u) }, { 'set-cookie': newSession(u.id) }), true;
    }
    if (p === '/auth/forgot') {
      if (limited('forgot', 5)) return true;
      startReset(body.email).catch(() => {});                       // بالخلفية وبجواب ثابت: لا نكشف إن كان البريد مسجّلاً
      return json(res, 200, { ok: true }), true;
    }
    if (p === '/auth/reset') {
      if (limited('reset', 10)) return true;
      await finishReset(body.email, body.code, body.password);
      return json(res, 200, { ok: true }), true;
    }
    if (p === '/auth/resend-email') { if (limited('resend', 6)) return true; return json(res, 200, await resendEmail(body.ticket)), true; }
    if (p === '/auth/verify-email') {
      if (limited('verify', 20)) return true;
      const r = verifyEmail(body.ticket, body.code);
      if (r.step === 'done') return json(res, 200, { step: 'done', user: publicUser(r.u) }, { 'set-cookie': newSession(r.u.id) }), true;
      return json(res, 200, { step: r.step, ticket: r.ticket }), true;
    }
    if (p === '/auth/totp/login') {
      if (limited('totp', 20)) return true;
      const u = totpLogin(body.ticket, body.code);
      return json(res, 200, { user: publicUser(u) }, { 'set-cookie': newSession(u.id) }), true;
    }
    if (p === '/auth/logout') { destroySession(req); return json(res, 200, { ok: true }, { 'set-cookie': clearCookie() }), true; }

    if (p === '/api/admin/reset-password') {
      const who = identify(req, url); if (!who?.admin) return json(res, 403, { error: 'للمشرف فقط' }), true;
      const u = userByEmail(body.email); if (!u) return json(res, 404, { error: 'المستخدم غير موجود' }), true;
      const temp = crypto.randomBytes(9).toString('base64url');
      await adminSetPassword(u, temp);
      return json(res, 200, { ok: true, temporaryPassword: temp }), true;
    }
    if (p === '/api/admin/reset-2fa') {
      const who = identify(req, url); if (!who?.admin) return json(res, 403, { error: 'للمشرف فقط' }), true;
      const u = userByEmail(body.email); if (!u) return json(res, 404, { error: 'المستخدم غير موجود' }), true;
      adminReset2fa(u); return json(res, 200, { ok: true }), true;
    }
    if (p === '/api/admin/grant') {
      const who = identify(req, url); if (!who?.admin) return json(res, 403, { error: 'للمشرف فقط' }), true;
      const u = userByEmail(body.email); if (!u) return json(res, 404, { error: 'المستخدم غير موجود' }), true;
      grantDays(u, Math.max(0, Math.min(3650, Math.floor(Number(body.days) || 0))));
      return json(res, 200, { ok: true, user: publicUser(u) }), true;
    }

    if (p === '/api/admin/restore') {
      const who = identify(req, url); if (!who?.admin) return json(res, 403, { error: 'للمشرف فقط' }), true;
      if (limited('restore', 5)) return true;
      if (body.confirm !== 'RESTORE') return json(res, 400, { error: 'يلزم تأكيد الاسترجاع' }), true;
      const r = await restoreBackup(body.backup);
      return json(res, 200, { ok: true, ...r, restarting: true }), true;
    }

    const user = sessionUser(req);
    if (!user) return json(res, 401, { error: 'سجّل الدخول أولاً' }), true;
    if (p === '/auth/password') { if (limited('pw', 6)) return true; await setPassword(user, body.current, body.next); return json(res, 200, { ok: true }, { 'set-cookie': newSession(user.id) }), true; }
    if (p === '/account/totp/setup') { if (limited('totp', 20)) return true; return json(res, 200, totpBegin(user)), true; }
    if (p === '/account/totp/enable') { if (limited('totp', 20)) return true; const backupCodes = totpEnable(user, body.code); return json(res, 200, { user: publicUser(user), backupCodes }), true; }
    if (p === '/account/totp/disable') {
      if (limited('totp', 10)) return true;
      await totpDisable(user, body.password, body.code); return json(res, 200, { user: publicUser(user) }), true;
    }
    if (p === '/account/tiktok') { setTikTok(user, body.username); return json(res, 200, { user: publicUser(user) }), true; }
    if (p === '/account/rotate-key') { rotateKey(user); return json(res, 200, { user: publicUser(user) }), true; }
    if (p === '/billing/checkout') { if (limited('checkout', 10)) return true; return json(res, 200, await checkout(user, String(body.plan), req)), true; }
    if (p === '/billing/portal') { if (limited('portal', 10)) return true; return json(res, 200, await portal(user, req)), true; }
  } catch (e) { return json(res, e.status || 400, { error: e.message || 'error' }), true; }
  return json(res, 404, { error: 'not found' }), true;
}
