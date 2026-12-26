import 'dotenv/config';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { TikTokLiveConnection, WebcastEvent, ControlEvent } from 'tiktok-live-connector';
import { identify, canRoom, roomOf, entitledById, entitlement, jsonStore } from './lib/users.js';
import { listGames } from './lib/games.js';
import { handleSite } from './lib/site.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const FAKE = process.env.FAKE === '1';
const DEFAULT_USER = (process.env.TIKTOK_USERNAME || '').replace(/^@/, '');
const MAX_ROOMS = Math.max(1, Number(process.env.MAX_ROOMS || 10));
const SIGN_KEY = process.env.EULER_API_KEY || '';
const DATA = path.join(ROOT, 'data');
const RULES_FILE = path.join(DATA, 'rules.json');
const SCORES_FILE = path.join(DATA, 'scores.json');
fs.mkdirSync(DATA, { recursive: true });
let rules = loadRules();
let scores = loadScores();
const RR = jsonStore('room-rules.json', () => ({}));
const roomRules = RR.data;   // { room: rules[] } — قواعد خاصة بكل غرفة، وإلا تُستخدم القواعد الافتراضية العامة
const AG = jsonStore('active-games.json', () => ({}));
const activeGames = AG.data; // آخر لعبة مفعّلة لكل غرفة، محفوظة عبر مخزن JSON/Postgres المشترك
const GS = jsonStore('game-settings.json', () => ({}));
const gameSettings = GS.data; // { room: { gameId: settings } }
const rooms = new Map();
const clients = new Set();
const stats = { startedAt: Date.now(), events: 0, errors: 0, avatarOk: 0, avatarFail: 0, avatarMissing: 0 };
const rateBuckets = new Map();

function loadRules() {
  try { const x = JSON.parse(fs.readFileSync(RULES_FILE, 'utf8')); return Array.isArray(x) ? x : defaultRules(); }
  catch { return defaultRules(); }
}
function saveRules() { fs.writeFileSync(RULES_FILE, JSON.stringify(rules, null, 2)); }
function loadScores() { try { const x = JSON.parse(fs.readFileSync(SCORES_FILE, 'utf8')); return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; } catch { return {}; } }
function saveScores() { fs.writeFileSync(SCORES_FILE, JSON.stringify(scores, null, 2)); }
function awardPoints(room, event, amount, message) {
  const userId = String(event.userId || event.uniqueId || event.nickname || 'guest').slice(0, 100);
  const nickname = String(event.nickname || event.uniqueId || 'ضيف').slice(0, 80);
  scores[room] ||= {}; scores[room][userId] ||= { userId, nickname, points: 0, gifts: 0, diamonds: 0 };
  const row = scores[room][userId]; row.nickname = nickname; row.points = Math.max(0, row.points + amount);
  if (event.type === 'gift') { row.gifts += 1; row.diamonds += Math.max(0, Number(event.diamondCount || 0) * Number(event.repeatCount || 1)); }
  saveScores();
  const leaderboard = Object.values(scores[room]).sort((a,b) => b.points-a.points).slice(0,10);
  broadcast({ type: 'leaderboard', leaderboard, room }, room);
  broadcast({ type: 'rule-action', action: 'points', value: amount, total: row.points, nickname, userId, message, source: event }, room);
}
function sanitizeRules(list) {
  return list.map((r, i) => {
    if (!r || typeof r !== 'object') throw new Error('قاعدة غير صالحة');
    const event = ['gift','chat','follow','share','like'].includes(r.event) ? r.event : 'gift';
    const action = ['announce','points','effect'].includes(r.action) ? r.action : 'announce';
    const value = action === 'points' ? Math.max(0, Math.min(100000, Math.floor(Number(r.value) || 1))) : String(r.value || 'spark').slice(0, 40);
    return { id: String(r.id || `rule-${i}`).slice(0, 60), enabled: !!r.enabled, event, match: String(r.match || '*').slice(0, 80), action, value, message: String(r.message || '').slice(0, 240) };
  });
}
function defaultRules() { return [
  { id: 'rose-points', enabled: true, event: 'gift', match: 'rose', action: 'points', value: 1, message: '🌹 {user} أرسل وردة! +1 نقطة' },
  { id: 'lion-boss', enabled: true, event: 'gift', match: 'lion', action: 'announce', value: 0, message: '🦁 {user} أطلق هدية الأسد!' },
  { id: 'follow-welcome', enabled: true, event: 'follow', match: '*', action: 'announce', value: 0, message: '💜 أهلاً بالمتابع الجديد {user}!' },
  { id: 'chat-keyword', enabled: false, event: 'chat', match: 'hello', action: 'announce', value: 0, message: '💬 {user}: {comment}' }
]; }
function safeJson(res, code, data) { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(data)); }
function broadcast(payload, room = null) {
  const data = JSON.stringify(payload);
  for (const ws of clients) if (ws.readyState === 1 && (!room || ws.room === room)) ws.send(data);
}
function normUser(user) {
  return { userId: String(user?.userId ?? user?.id ?? user?.idStr ?? ''), uniqueId: user?.uniqueId || user?.displayId || '', nickname: user?.nickname || user?.uniqueId || user?.displayId || 'ضيف', profilePictureUrl: avatar(user) };
}
function avatar(user) {
  const vals = [user?.avatarLarge, user?.avatarMedium, user?.avatarThumb].flatMap(x => x?.urlList || (typeof x?.url === 'string' ? [x.url] : []));
  return vals.find(x => typeof x === 'string' && x.startsWith('https://') && !/\.heic|\.avif/i.test(x)) || user?.profilePictureUrl || '';
}
function emit(room, event) {
  if (room.paused && event.type !== 'stream-end') return;
  const enriched = { ...event, room: room.user, at: Date.now() };
  if (event.type === 'chat' || event.type === 'gift') {   // جسر Roblox: آخر أحداث اللعب (تعليقات وهدايا) للسحب عبر /api/rbx/poll
    room.seq = (room.seq || 0) + 1; (room.buf ||= []).push({ id: room.seq, type: event.type, uid: String(event.uniqueId || event.userId || ''), nick: String(event.nickname || event.uniqueId || '').slice(0, 30), comment: String(event.comment || '').slice(0, 80), gift: String(event.giftName || '').slice(0, 30), diamonds: Number(event.diamondCount) || 0, count: Number(event.repeatCount) || 1, at: enriched.at });
    if (room.buf.length > 300) room.buf.splice(0, room.buf.length - 300);
  }
  stats.events++; prefetchAvatar(enriched);
  broadcast(enriched, room.user);
  runRules(enriched);
}
function runRules(event) {
  for (const rule of (roomRules[event.room] || rules)) {
    if (!rule.enabled || rule.event !== event.type) continue;
    const hay = String(event.giftName || event.comment || event.type || '').toLowerCase();
    const needle = String(rule.match || '*').toLowerCase();
    if (needle !== '*' && !hay.includes(needle)) continue;
    const user = event.nickname || event.uniqueId || 'ضيف';
    const message = String(rule.message || '').replaceAll('{user}', user).replaceAll('{comment}', event.comment || '').replaceAll('{gift}', event.giftName || '');
    if (rule.action === 'points') awardPoints(event.room, event, Number(rule.value || 1), message);
    else if (rule.action === 'announce') broadcast({ type: 'rule-action', action: 'announce', message, source: event }, event.room);
    else if (rule.action === 'effect') broadcast({ type: 'rule-action', action: 'effect', value: rule.value || 'spark', message, source: event }, event.room);
  }
}
function defaultGameSettings() { return { theme: 'dark', animationSpeed: 'normal', sound: true, showSupporters: true, showLeaderboard: true }; }
function sanitizeGameSettings(input) {
  const value = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  return {
    theme: ['dark','light','auto'].includes(value.theme) ? value.theme : 'dark',
    animationSpeed: ['slow','normal','fast'].includes(value.animationSpeed) ? value.animationSpeed : 'normal',
    sound: value.sound !== false,
    showSupporters: value.showSupporters !== false,
    showLeaderboard: value.showLeaderboard !== false
  };
}
function settingsFor(room, gameId) { return sanitizeGameSettings(gameSettings[room]?.[gameId] || defaultGameSettings()); }
function roomHello(room) { return { type: 'hello', room: room.user, fake: FAKE, connected: !room.state.ended, paused: !!room.paused, activeGame: room.activeGame || null, gameSettings: room.activeGame ? settingsFor(room.user, room.activeGame.id) : null, ...room.state }; }
function startRoom(user) {
  const saved = activeGames[user];
  const savedGame = saved && listGames().find(item => item.id === saved.id && item.status === 'live');
  const room = { user, clients: 0, conn: null, timer: null, retry: 0, closed: false, paused: false, activeGame: savedGame ? { id: savedGame.id, title: savedGame.title, url: savedGame.url, selectedAt: Number(saved.selectedAt) || Date.now() } : null, state: { ended: true, avatar: '', viewers: 0, likes: 0, followers: null } };
  if (saved && !savedGame) { delete activeGames[user]; AG.save(); }
  rooms.set(user, room);
  if (FAKE) startFake(room); else connectTikTok(room);
  return room;
}
async function connectTikTok(room) {
  if (room.closed) return;
  const options = { processInitialData: false, enableExtendedGiftInfo: true };
  if (SIGN_KEY) options.apiKey = SIGN_KEY;
  const conn = new TikTokLiveConnection(room.user, options); room.conn = conn;
  const on = (name, fn) => conn.on(name, data => { try { fn(data || {}); } catch (e) { stats.errors++; console.error('event', name, e); } });
  on(WebcastEvent.GIFT, d => { const u = normUser(d.user); emit(room, { type: 'gift', ...u, giftId: String(d.giftId ?? d.gift?.id ?? ''), giftName: d.giftDetails?.giftName || d.gift?.name || d.giftName || 'هدية', diamondCount: Number(d.gift?.diamondCount || d.diamondCount || 0), repeatCount: Number(d.repeatCount || 1), repeatEnd: !!d.repeatEnd }); });
  on(WebcastEvent.CHAT, d => emit(room, { type: 'chat', ...normUser(d.user), comment: String(d.comment || d.content || '') }));
  on(WebcastEvent.LIKE, d => { if (room.paused) return; room.state.likes = Math.max(room.state.likes, Number(d.totalLikeCount || d.total || 0)); emit(room, { type: 'like', likeCount: Number(d.likeCount || d.count || 1), totalLikeCount: room.state.likes }); });
  on(WebcastEvent.ROOM_USER, d => { if (room.paused) return; room.state.viewers = Number(d.viewerCount || d.totalUser || d.total || 0); emit(room, { type: 'viewers', viewerCount: room.state.viewers }); });
  on(WebcastEvent.FOLLOW, d => emit(room, { type: 'follow', ...normUser(d.user) }));
  on(WebcastEvent.SHARE, d => emit(room, { type: 'share', ...normUser(d.user) }));
  on(WebcastEvent.STREAM_END, () => { room.state.ended = true; emit(room, { type: 'stream-end' }); });
  on(ControlEvent.DISCONNECTED, () => { room.state.ended = true; retryRoom(room); });
  conn.on(ControlEvent.ERROR, err => { stats.errors++; console.error(`[${room.user}]`, err?.message || err); });
  try {
    const state = await conn.connect(); room.retry = 0; room.state.ended = false;
    const info = state?.roomInfo || conn.roomInfo || {};
    room.state.avatar = avatar(info.owner); room.state.viewers = Number(info.user_count || info.stats?.user_count || 0);
    room.state.likes = Number(info.like_count || info.stats?.like_count || 0);
    room.state.followers = info.owner?.follow_info?.follower_count ?? null;
    broadcast(roomHello(room), room.user);
  } catch (err) { stats.errors++; broadcast({ type: 'status', message: String(err?.message || err).slice(0, 160) }, room.user); retryRoom(room); }
}
function retryRoom(room) {
  if (room.closed || room.timer) return;
  const delay = Math.min(60000, 5000 + room.retry++ * 5000);
  room.timer = setTimeout(() => { room.timer = null; try { room.conn?.disconnect(); } catch {} connectTikTok(room); }, delay);
}
function startFake(room) {
  room.state.ended = false; room.state.viewers = 83;
  const names = ['Ayman', 'Lina', 'Sara', 'Omar', 'Nour', 'Maya']; let i = 0;
  room.fakeTimer = setInterval(() => {
    if (room.paused) return;
    i++; const name = names[i % names.length];
    emit(room, { type: 'chat', nickname: name, uniqueId: name, comment: ['مرحبا بالجميع', 'يلا نبدأ اللعبة!', 'من سيفوز؟'][i % 3] });
    emit(room, { type: 'like', likeCount: 4, totalLikeCount: i * 4 });
    room.state.viewers = 83 + (i % 31); emit(room, { type: 'viewers', viewerCount: room.state.viewers });
    if (i % 3 === 0) { const g = [['Rose', 1], ['Heart', 5], ['Finger Heart', 5], ['Gold', 100], ['Lion', 29999]][(i / 3 - 1) % 5]; emit(room, { type: 'gift', nickname: name, uniqueId: name, profilePictureUrl: '/api/avatar?demo=' + encodeURIComponent(name), giftName: g[0], diamondCount: g[1], repeatCount: 1 }); }
    if (i % 8 === 0) emit(room, { type: 'follow', nickname: name, uniqueId: name, profilePictureUrl: '/api/avatar?demo=' + encodeURIComponent(name) });
  }, 2200);
}
function stopRoom(room) { room.closed = true; clearTimeout(room.timer); clearInterval(room.fakeTimer); try { room.conn?.disconnect(); } catch {} rooms.delete(room.user); }
function readBody(req) { return new Promise((resolve, reject) => {
  let body = '', failed = false;
  req.on('data', c => { if (failed) return; body += c; if (body.length > 1e6) { failed = true; reject(new Error('body too large')); req.destroy(); } });
  req.on('end', () => { if (failed) return; try { resolve(body ? JSON.parse(body) : {}); } catch { reject(new Error('invalid JSON')); } });
  req.on('error', err => { if (!failed) reject(err); });
}); }
function validUsername(value) { return /^[A-Za-z0-9._]{2,40}$/.test(String(value || '')); }
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
function clientIp(req) { return (TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || 'unknown'; }
function allowRate(req, key, limit = 30, windowMs = 60000) {
  const now = Date.now(), ip = clientIp(req), id = `${ip}:${key}`;
  let bucket = rateBuckets.get(id);
  if (!bucket || now - bucket.start >= windowMs) bucket = { start: now, count: 0 };
  bucket.count++; rateBuckets.set(id, bucket);
  if (rateBuckets.size > 2000) for (const [k, v] of rateBuckets) if (now - v.start >= windowMs) rateBuckets.delete(k);
  return bucket.count <= limit;
}


/* ---------- بروكسي صور الداعمين: يجلب الصورة من سيرفرنا بدل المتصفح (لا حجب ولا انتهاء رابط ولا تأخير)، ومعه صور تجريبية ---------- */
const AV_HOST = /(^|\.)(tiktokcdn(-us|-eu)?\.com|tiktokv\.(com|us|eu)|byteimg\.com|ibyteimg\.com|ibytedtos\.com|muscdn\.com|tiktok\.com)$/i;
const avCache = new Map();
function demoAvatarSvg(name) {
  let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) | 0; const a = Math.abs(h) % 360, b = (a + 60) % 360, skin = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'][Math.abs(h >> 3) % 5], hair = ['#2b1d14', '#5a3825', '#111', '#a0522d', '#d8b45a'][Math.abs(h >> 5) % 5];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${a},80%,55%)"/><stop offset="1" stop-color="hsl(${b},85%,38%)"/></linearGradient></defs><rect width="200" height="200" fill="url(#g)"/><ellipse cx="100" cy="205" rx="78" ry="62" fill="hsl(${b},30%,18%)"/><rect x="86" y="120" width="28" height="30" rx="10" fill="${skin}"/><ellipse cx="100" cy="92" rx="38" ry="44" fill="${skin}"/><path d="M60 88c-2-40 22-56 42-56s42 14 38 54c-10-22-24-30-40-30s-30 8-40 32z" fill="${hair}"/><circle cx="86" cy="96" r="4" fill="#222"/><circle cx="114" cy="96" r="4" fill="#222"/><path d="M86 116q14 12 28 0" stroke="#7a3b2e" stroke-width="4" fill="none" stroke-linecap="round"/></svg>`;
}
const avInflight = new Map();
async function getAvatar(key) {                                   // يجلب الصورة مرة واحدة (مع إعادة محاولة)، ويسجّل سبب أي فشل ليظهر في سجلات Render
  let hit = avCache.get(key); if (hit) return hit;
  if (avInflight.has(key)) return avInflight.get(key);
  const job = (async () => {
    let why = '';
    for (let n = 0; n < 2; n++) {
      try {
        const r = await fetch(key, { signal: AbortSignal.timeout(6000), headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36', accept: 'image/*' } });
        const type = r.headers.get('content-type') || '';
        if (!r.ok || !/^image\//i.test(type)) { why = 'status ' + r.status + ' ' + type.slice(0, 30); continue; }
        const buf = Buffer.from(await r.arrayBuffer()); if (buf.length > 1_500_000) { why = 'too big ' + buf.length; break; }
        const h = { buf, type }; avCache.set(key, h); if (avCache.size > 300) avCache.delete(avCache.keys().next().value); stats.avatarOk++; return h;
      } catch (e) { why = String(e && e.name || e).slice(0, 40); }
    }
    stats.avatarFail++; console.warn('[avatar] fetch failed:', why, new URL(key).hostname); return null;
  })().finally(() => avInflight.delete(key));
  avInflight.set(key, job); return job;
}
function prefetchAvatar(event) {                                  // لحظة وصول الحدث: نسخّن الصورة بالكاش قبل أن تطلبها شاشة الطابعة
  if (!['gift', 'follow', 'share', 'chat'].includes(event.type)) return;
  const u = event.profilePictureUrl;
  if (!u) { stats.avatarMissing++; console.warn('[avatar] event without picture:', event.type, event.uniqueId || ''); return; }
  try { const t = new URL(u); if (t.protocol === 'https:' && AV_HOST.test(t.hostname)) getAvatar(t.href).catch(() => {}); } catch {}
}
async function avatarProxy(req, res, url, allowRate) {
  const demo = url.searchParams.get('demo');
  if (demo) { res.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=86400' }); return res.end(demoAvatarSvg(demo.slice(0, 40))); }
  let target; try { target = new URL(url.searchParams.get('u') || ''); } catch { res.writeHead(400); return res.end(); }
  if (target.protocol !== 'https:' || !AV_HOST.test(target.hostname)) { res.writeHead(403); return res.end(); }
  if (!allowRate(req, 'avatar', 240)) { res.writeHead(429); return res.end(); }
  const hit = await getAvatar(target.href); if (!hit) { res.writeHead(502); return res.end(); }
  res.writeHead(200, { 'content-type': hit.type, 'cache-control': 'public, max-age=86400' }); res.end(hit.buf);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname === '/health') return safeJson(res, 200, { ok: true, fake: FAKE, rooms: rooms.size, clients: clients.size, uptime: Math.round((Date.now() - stats.startedAt) / 1000), avatar: { ok: stats.avatarOk, fail: stats.avatarFail, missing: stats.avatarMissing }, events: stats.events, errors: stats.errors });
  if (req.method === 'GET' && url.pathname === '/api/avatar') return avatarProxy(req, res, url, allowRate);
  try { if (await handleSite(req, res, url, { readBody, allowRate })) return; }
  catch (e) { stats.errors++; console.error('site', e); return safeJson(res, 500, { error: 'خطأ في الخادم' }); }
  const who = identify(req, url);
  if (!who) return safeJson(res, 401, { error: 'مفتاح الوصول غير صحيح أو الاشتراك منتهي' });
  if (url.pathname.startsWith('/api/')) {
    const adminOnly = () => safeJson(res, 403, { error: 'للمشرف فقط' });
    const roomParam = () => roomOf(who, url.searchParams.get('user') || DEFAULT_USER);
    if (req.method === 'GET' && url.pathname === '/api/rbx/poll') {
      const user = roomParam();
      if (!validUsername(user)) return safeJson(res, 400, { error: 'اسم حساب غير صالح' });
      if (!canRoom(who, user)) return safeJson(res, 403, { error: 'غرفة غير مسموحة' });
      if (!allowRate(req, 'rbx-poll', 240)) return safeJson(res, 429, { error: 'طلبات كثيرة' });
      if (!rooms.has(user) && rooms.size >= MAX_ROOMS) return safeJson(res, 429, { error: 'وصل الخادم إلى الحد الأقصى للغرف' });
      const room = rooms.get(user) || startRoom(user), since = Number(url.searchParams.get('since')) || 0;
      return safeJson(res, 200, { ok: true, last: room.seq || 0, paused: !!room.paused, connected: !room.state.ended, events: room.paused ? [] : (room.buf || []).filter(e => e.id > since).slice(-100) });
    }
    if (req.method === 'GET' && url.pathname === '/api/state') { if (!who.admin) return adminOnly(); return safeJson(res, 200, { fake: FAKE, rooms: [...rooms.values()].map(r => ({ user: r.user, clients: r.clients, ...r.state })), rules, stats }); }
    if (req.method === 'GET' && url.pathname === '/api/rules') { if (!who.admin) return adminOnly(); return safeJson(res, 200, rules); }
    if (req.method === 'GET' && url.pathname === '/api/leaderboard') { const user = roomParam(); if (!canRoom(who, user)) return safeJson(res, 403, { error: 'غرفة غير مسموحة' }); const rows = Object.values(scores[user] || {}).sort((a,b) => b.points-a.points).slice(0,50); return safeJson(res, 200, { room: user, leaderboard: rows }); }
    if (req.method === 'POST' && url.pathname === '/api/leaderboard/reset') { if (!allowRate(req, 'leaderboard-reset', 5)) return safeJson(res, 429, { error: 'طلبات كثيرة، حاول بعد قليل' }); const user = roomParam(); if (!validUsername(user)) return safeJson(res, 400, { error: 'اسم الغرفة غير صالح' }); if (!canRoom(who, user)) return safeJson(res, 403, { error: 'غرفة غير مسموحة' }); delete scores[user]; saveScores(); broadcast({ type: 'leaderboard', leaderboard: [], room: user }, user); return safeJson(res, 200, { ok: true }); }
    if (req.method === 'PUT' && url.pathname === '/api/rules') {
      if (!who.admin) return adminOnly();
      if (!allowRate(req, 'rules', 20)) return safeJson(res, 429, { error: 'طلبات كثيرة، حاول بعد قليل' });
      try { const body = await readBody(req); if (!Array.isArray(body.rules) || body.rules.length > 100) return safeJson(res, 400, { error: 'قائمة القواعد غير صالحة' });
        rules = sanitizeRules(body.rules); saveRules(); broadcast({ type: 'rules-updated' }); return safeJson(res, 200, { ok: true, rules });
      } catch (e) { return safeJson(res, 400, { error: e.message }); }
    }
    if (url.pathname === '/api/room-rules') {
      const room = roomParam();
      if (!validUsername(room)) return safeJson(res, 400, { error: 'اربط حساب TikTok من صفحة حسابك أولاً' });
      if (!canRoom(who, room)) return safeJson(res, 403, { error: 'غرفة غير مسموحة' });
      if (req.method === 'GET') return safeJson(res, 200, { room, custom: !!roomRules[room], rules: roomRules[room] || rules });
      if (req.method === 'PUT' || req.method === 'DELETE') {
        if (!allowRate(req, 'room-rules', 20)) return safeJson(res, 429, { error: 'طلبات كثيرة، حاول بعد قليل' });
        if (req.method === 'DELETE') { delete roomRules[room]; RR.save(); broadcast({ type: 'rules-updated' }, room); return safeJson(res, 200, { ok: true, custom: false, rules }); }
        try { const body = await readBody(req); if (!Array.isArray(body.rules) || body.rules.length > 50) return safeJson(res, 400, { error: 'قائمة القواعد غير صالحة (الحد 50)' });
          roomRules[room] = sanitizeRules(body.rules); RR.save(); broadcast({ type: 'rules-updated' }, room); return safeJson(res, 200, { ok: true, custom: true, rules: roomRules[room] });
        } catch (e) { return safeJson(res, 400, { error: e.message }); }
      }
    }
    if (req.method === 'POST' && url.pathname === '/api/game/select') {
      if (!allowRate(req, 'game-select', 20)) return safeJson(res, 429, { error: 'طلبات كثيرة، حاول بعد قليل' });
      const user = roomParam();
      if (!validUsername(user)) return safeJson(res, 400, { error: 'اسم حساب TikTok غير صالح' });
      if (!canRoom(who, user)) return safeJson(res, 403, { error: 'غرفة غير مسموحة' });
      const room = rooms.get(user);
      if (!room || room.closed) return safeJson(res, 404, { error: 'لا توجد جلسة نشطة لهذه الغرفة' });
      if (room.state.ended) return safeJson(res, 409, { error: 'انتهى البث لهذه الغرفة' });
      if (room.paused) return safeJson(res, 409, { error: 'استأنف الجلسة قبل تبديل اللعبة' });
      let body;
      try { body = await readBody(req); } catch (e) { return safeJson(res, 400, { error: e.message }); }
      const gameId = String(body.gameId || '');
      const game = listGames().find(item => item.id === gameId && item.status === 'live');
      if (!game) return safeJson(res, 404, { error: 'اللعبة غير موجودة أو غير متاحة حالياً' });
      room.activeGame = { id: game.id, title: game.title, url: game.url, selectedAt: Date.now() };
      activeGames[user] = room.activeGame; AG.save();
      room.gameSettings = settingsFor(user, game.id);
      broadcast({ type: 'game-selected', room: user, game: room.activeGame, settings: settingsFor(user, game.id), at: Date.now() }, user);
      return safeJson(res, 200, { ok: true, activeGame: room.activeGame, settings: settingsFor(user, game.id) });
    }
    if (url.pathname === '/api/game/settings') {
      const user = roomParam();
      if (!validUsername(user)) return safeJson(res, 400, { error: 'اسم حساب TikTok غير صالح' });
      if (!canRoom(who, user)) return safeJson(res, 403, { error: 'غرفة غير مسموحة' });
      const gameId = String(url.searchParams.get('gameId') || '');
      const game = listGames().find(item => item.id === gameId && item.status === 'live');
      if (!game) return safeJson(res, 404, { error: 'اللعبة غير موجودة أو غير متاحة حالياً' });
      if (req.method === 'GET') return safeJson(res, 200, { room: user, gameId, settings: settingsFor(user, gameId) });
      if (req.method !== 'PUT') return safeJson(res, 405, { error: 'طريقة الطلب غير مدعومة' });
      if (!allowRate(req, 'game-settings', 20)) return safeJson(res, 429, { error: 'طلبات كثيرة، حاول بعد قليل' });
      const room = rooms.get(user);
      if (!room || room.closed) return safeJson(res, 404, { error: 'لا توجد جلسة نشطة لهذه الغرفة' });
      if (room.state.ended) return safeJson(res, 409, { error: 'انتهى البث لهذه الغرفة' });
      if (room.paused) return safeJson(res, 409, { error: 'استأنف الجلسة قبل تعديل إعدادات اللعبة' });
      if (room.activeGame?.id !== gameId) return safeJson(res, 409, { error: 'فعّل هذه اللعبة أولاً قبل تعديل إعداداتها' });
      let body; try { body = await readBody(req); } catch (e) { return safeJson(res, 400, { error: e.message }); }
      gameSettings[user] ||= {}; gameSettings[user][gameId] = sanitizeGameSettings(body.settings);
      GS.save(); room.gameSettings = gameSettings[user][gameId];
      broadcast({ type: 'game-settings', room: user, gameId, settings: room.gameSettings, at: Date.now() }, user);
      return safeJson(res, 200, { ok: true, room: user, gameId, settings: room.gameSettings });
    }
    if (req.method === 'POST' && url.pathname === '/api/control') {
      if (!allowRate(req, 'room-control', 12)) return safeJson(res, 429, { error: 'طلبات كثيرة، حاول بعد قليل' });
      const user = roomParam();
      if (!validUsername(user)) return safeJson(res, 400, { error: 'اسم حساب TikTok غير صالح' });
      if (!canRoom(who, user)) return safeJson(res, 403, { error: 'غرفة غير مسموحة' });
      const room = rooms.get(user);
      if (!room || room.closed) return safeJson(res, 404, { error: 'لا توجد جلسة نشطة لهذه الغرفة' });
      if (room.state.ended) return safeJson(res, 409, { error: 'انتهى البث لهذه الغرفة' });
      if (room.paused) return safeJson(res, 409, { error: 'استأنف الجلسة قبل تنفيذ هذا الأمر' });
      let body;
      try { body = await readBody(req); } catch (e) { return safeJson(res, 400, { error: e.message }); }
      if (body.action === 'restart') {
        broadcast({ type: 'game-control', action: 'restart', room: user, at: Date.now() }, user);
        return safeJson(res, 200, { ok: true, action: 'restart', room: user });
      }
      if (body.action === 'message') {
        const message = String(body.message || '').trim().slice(0, 160);
        if (!message) return safeJson(res, 400, { error: 'اكتب رسالة قبل الإرسال' });
        broadcast({ type: 'rule-action', action: 'announce', message, source: { type: 'host-message' }, room: user, at: Date.now() }, user);
        return safeJson(res, 200, { ok: true, action: 'message', room: user });
      }
      return safeJson(res, 400, { error: 'أمر غير مدعوم' });
    }
    if (req.method === 'POST' && (url.pathname === '/api/pause' || url.pathname === '/api/resume')) {
      if (!allowRate(req, 'session-toggle', 20)) return safeJson(res, 429, { error: 'طلبات كثيرة، حاول بعد قليل' });
      const user = roomParam();
      if (!validUsername(user)) return safeJson(res, 400, { error: 'اسم حساب TikTok غير صالح' });
      if (!canRoom(who, user)) return safeJson(res, 403, { error: 'غرفة غير مسموحة' });
      const room = rooms.get(user);
      if (!room || room.closed) return safeJson(res, 404, { error: 'لا توجد جلسة نشطة لهذه الغرفة' });
      if (room.state.ended) return safeJson(res, 409, { error: 'لا يمكن تغيير حالة جلسة انتهى بثها' });
      room.paused = url.pathname === '/api/pause';
      const session = { type: 'session-state', room: user, paused: room.paused };
      broadcast(session, user);
      return safeJson(res, 200, { ok: true, ...session });
    }
    if (req.method === 'POST' && url.pathname === '/api/disconnect') {
      const user = roomParam();
      if (!validUsername(user)) return safeJson(res, 400, { error: 'اسم حساب TikTok غير صالح' });
      if (!canRoom(who, user)) return safeJson(res, 403, { error: 'غرفة غير مسموحة' });
      const room = rooms.get(user);
      if (!room) return safeJson(res, 404, { error: 'لا توجد جلسة نشطة لهذه الغرفة' });
      room.state.ended = true;
      broadcast({ type: 'stream-end', room: user, ended: true, manual: true }, user);
      stopRoom(room);
      return safeJson(res, 200, { ok: true, room: user, ended: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/connect') {
      const user = roomParam();
      if (!validUsername(user)) return safeJson(res, 400, { error: 'اسم حساب TikTok غير صالح — اربطه من صفحة حسابك' });
      if (!canRoom(who, user)) return safeJson(res, 403, { error: 'غرفة غير مسموحة' });
      if (!rooms.has(user) && rooms.size >= MAX_ROOMS) return safeJson(res, 429, { error: 'وصل الخادم إلى الحد الأقصى للغرف' });
      const room = rooms.get(user) || startRoom(user); return safeJson(res, 200, roomHello(room));
    }
    if (req.method === 'POST' && url.pathname === '/api/demo') { if (!who.admin) return adminOnly(); if (!FAKE) return safeJson(res, 403, { error: 'وضع التجربة غير مفعّل' }); if (!allowRate(req, 'demo', 10)) return safeJson(res, 429, { error: 'طلبات كثيرة، حاول بعد قليل' }); const user = String(url.searchParams.get('user') || DEFAULT_USER || 'demo_room').replace(/^@/, '').trim(); if (!validUsername(user)) return safeJson(res, 400, { error: 'اسم حساب تجريبي غير صالح' }); if (!rooms.has(user) && rooms.size >= MAX_ROOMS) return safeJson(res, 429, { error: 'وصل الخادم إلى الحد الأقصى للغرف' }); if (!rooms.has(user)) startRoom(user); if (rooms.get(user).paused) return safeJson(res, 409, { error: 'الجلسة متوقفة مؤقتاً' }); emit(rooms.get(user), { type: 'gift', nickname: 'Demo Guest', uniqueId: 'demo_guest', giftName: 'Rose', diamondCount: 1 }); return safeJson(res, 200, { ok: true }); }
    return safeJson(res, 404, { error: 'API route not found' });
  }
  return safeJson(res, 404, { error: 'not found' });
});
const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname !== '/live') return socket.destroy();
  wss.handleUpgrade(req, socket, head, ws => { ws.who = identify(req, url); wss.emit('connection', ws, req); });
});
wss.on('connection', (ws, req) => {
  const reject = (code, message) => { try { ws.send(JSON.stringify({ type: 'status', message })); } catch {} ws.close(code, message.slice(0, 100)); };
  const url = new URL(req.url, 'http://localhost'); const who = ws.who;
  if (!who) return reject(4401, 'مفتاح الوصول غير صحيح أو الاشتراك منتهي');
  const asked = String(url.searchParams.get('u') || '').replace(/^@/, '').trim();
  const user = who.admin ? (asked || DEFAULT_USER) : who.user.tiktokUser;
  if (!user) return reject(4400, 'اربط حساب TikTok من صفحة حسابك أولاً');
  if (!validUsername(user)) return reject(4400, 'اسم المستخدم غير صالح');
  if (!who.admin && asked && asked.toLowerCase() !== user) return reject(4403, 'هذا المفتاح مرتبط بحساب TikTok آخر');
  if (!who.admin && entitlement(who.user).free) {           // الخطة المجانية: ألعاب محددة فقط
    const g = String(url.searchParams.get('g') || ''), ok = listGames().some(x => x.id === g && x.free);
    if (!ok) return reject(4403, 'هذه اللعبة ضمن الخطة المدفوعة — اشترك لتفعيلها على بثك المباشر');
  }
  if (!rooms.has(user) && rooms.size >= MAX_ROOMS) return reject(4429, 'الخادم ممتلئ حالياً');
  const room = rooms.get(user) || startRoom(user); ws.room = user; ws.uid = who.admin ? null : who.user.id; room.clients++; clients.add(ws); ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; }); ws.send(JSON.stringify(roomHello(room)));
  /* ريموت المبدع: أوامر وحالة تُرحَّل بين أجهزة نفس الغرفة فقط (اللعبة على جهاز البث ↔ صفحة /remote على جهاز ثاني).
     كل المتصلين هنا موثّقون بنفس المفتاح/الجلسة، والمحتوى يُفحص حجماً وشكلاً ولا يُنفَّذ على الخادم. */
  ws.on('message', raw => {
    if (raw.length > 8192) return;
    const now = Date.now(); if (!ws.cw || now - ws.cw.t > 1000) ws.cw = { t: now, n: 0 }; if (++ws.cw.n > 30) return;
    let m; try { m = JSON.parse(raw.toString()); } catch { return; }
    if (!m || m.type !== 'creator' || (m.kind !== 'cmd' && m.kind !== 'state') || !m.data || typeof m.data !== 'object' || Array.isArray(m.data)) return;
    const out = JSON.stringify({ type: 'creator', kind: m.kind, data: m.data });
    if (out.length > 8000) return;
    for (const c of clients) if (c !== ws && c.readyState === 1 && c.room === ws.room) c.send(out);
  });
  ws.on('close', () => { clients.delete(ws); room.clients = Math.max(0, room.clients - 1); if (!room.clients) setTimeout(() => { if (!room.clients && rooms.get(user) === room) stopRoom(room); }, 30000); });
});
setInterval(() => { for (const ws of clients) { if (ws.uid && !entitledById(ws.uid)) { ws.close(4402, 'subscription ended'); continue; } if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; ws.ping(); } }, 25000).unref();
if (!process.env.PUBLIC_URL) console.log('ℹ️  PUBLIC_URL غير مضبوط: روابط Stripe وsitemap تستخدم عنوان الطلب.');
server.listen(PORT, () => console.log(`GutPlay على http://localhost:${PORT} ${FAKE ? '(DEMO)' : ''}`));
process.on('unhandledRejection', e => { stats.errors++; console.error('Unhandled rejection:', e); });
