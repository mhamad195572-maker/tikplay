// TikPlay live-gifts server
// Browser (game)  <--WebSocket /live?u=handle-->  this server  <--TikTok LIVE-->
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { TikTokLiveConnection, WebcastEvent, ControlEvent } from 'tiktok-live-connector';

const VERSION = '2.2';
const PORT = process.env.PORT || 3000;
const FAKE = process.env.FAKE === '1'; // local test mode, no TikTok connection
const ALLOWED = (process.env.ALLOWED_ORIGINS || 'https://tikplay.mhamad195572.workers.dev,http://localhost:3000')
  .split(',').map(s => s.trim()).filter(Boolean);
const MAX_ROOMS = +process.env.MAX_ROOMS || 10;
const MAX_CLIENTS = +process.env.MAX_CLIENTS || 20;
const IDLE_MS = 60_000;

const rooms = new Map(); // handle -> { h, clients:Set, conn, timer, retry, fakeTimer }

const clean = x => String(x || '').trim().replace(/^@/, '');
const valid = h => /^[A-Za-z0-9._]{2,30}$/.test(h);
const send = (ws, o) => { try { if (ws.readyState === 1) ws.send(JSON.stringify(o)); } catch {} };
const bcast = (room, o) => room.clients.forEach(c => send(c, o));
const pic = u => u?.profilePicture?.url || u?.profilePicture?.urls?.[0] || u?.avatarThumb?.urlList?.[0] || '';

function onGift(room, d) {
  const gd = d.giftDetails || {};
  // streakable gifts (type 1) fire many times while the streak runs: print once, when it ends
  if (gd.giftType === 1 && !d.repeatEnd) return;
  const u = d.user || {};
  const rc = Math.max(1, d.repeatCount || 1);
  bcast(room, { type: 'gift', data: {
    n: u.nickname || u.uniqueId || 'Guest',
    giftName: gd.giftName || '',
    diamonds: (gd.diamondCount || 0) * rc,
    img: pic(u)
  } });
}

async function connect(room) {
  if (room.stopped) return;
  const conn = new TikTokLiveConnection(room.h, process.env.EULER_API_KEY ? { apiKey: process.env.EULER_API_KEY } : {});
  room.conn = conn;
  conn.on(WebcastEvent.GIFT, d => onGift(room, d));
  // free events: follow / like / share / join / chat (throttled)
  const ev = (k, d, extra = {}) => {
    const now = Date.now();
    if (now - (room.evT || 0) < 40) return; // max ~25 events/sec per room
    room.evT = now;
    const u = d.user || {}, n = u.nickname || u.uniqueId || 'Guest';
    if (k === 'like') { // one like message per user every 8s
      room.lk = room.lk || new Map();
      if (now - (room.lk.get(n) || 0) < 8000) return;
      room.lk.set(n, now); if (room.lk.size > 500) room.lk.clear();
    }
    bcast(room, { type: 'event', data: { k, n, img: pic(u), ...extra } });
  };
  conn.on(WebcastEvent.FOLLOW, d => ev('follow', d));
  conn.on(WebcastEvent.SHARE, d => ev('share', d));
  conn.on(WebcastEvent.LIKE, d => ev('like', d, { count: d.likeCount || 1 }));
  conn.on(WebcastEvent.MEMBER, d => ev('join', d));
  conn.on(WebcastEvent.CHAT, d => ev('chat', d, { text: String(d.comment || '').slice(0, 60) }));
  conn.on(ControlEvent.DISCONNECTED, () => { bcast(room, { type: 'status', text: '⚠️ انقطع الاتصال بالبث — إعادة المحاولة' }); retry(room); });
  conn.on(ControlEvent.ERROR, e => console.log(`[${room.h}] error:`, e?.message || e));
  try {
    const st = await conn.connect();
    room.retry = 0;
    console.log(`[${room.h}] connected, room ${st?.roomId ?? '?'}`);
    bcast(room, { type: 'status', text: '🟢 متصل ببث @' + room.h + ' — بانتظار الهدايا' });
  } catch (e) {
    const msg = String(e?.message || e);
    console.log(`[${room.h}] connect failed:`, msg);
    const hint = /room id|sigi/i.test(msg)
      ? (process.env.EULER_API_KEY ? ' — تحقق من صلاحية مفتاح EULER_API_KEY ومن أن البث شغّال' : ' — تيك توك يحجب عنوان الخادم، يلزم مفتاح EULER_API_KEY')
      : ' (هل البث شغّال؟)';
    bcast(room, { type: 'status', text: '⚠️ تعذر الاتصال ببث @' + room.h + hint + ' — سنعيد المحاولة' });
    retry(room);
  }
}
function retry(room) {
  if (room.stopped || !room.clients.size) return;
  try { room.conn?.disconnect(); } catch {}
  const wait = Math.min(60, 5 * 2 ** room.retry++);
  clearTimeout(room.rt); room.rt = setTimeout(() => connect(room), wait * 1000);
}
function stop(room) {
  room.stopped = true; clearTimeout(room.rt); clearInterval(room.fakeTimer);
  try { room.conn?.disconnect(); } catch {}
  rooms.delete(room.h);
  console.log(`[${room.h}] closed`);
}
function join(h, ws) {
  let room = rooms.get(h);
  if (!room) {
    if (rooms.size >= MAX_ROOMS) return false;
    room = { h, clients: new Set(), conn: null, retry: 0, stopped: false };
    rooms.set(h, room);
    if (FAKE) {
      const G = [['Rose', 1], ['Heart', 5], ['Finger Heart', 5], ['Gold', 100], ['Lion', 1000]];
      let i = 0;
      room.fakeTimer = setInterval(() => { const g = G[i++ % 5];
        bcast(room, { type: 'gift', data: { n: 'Tester' + i, giftName: g[0], diamonds: g[1] } }); }, 4000);
    } else connect(room);
  }
  if (room.clients.size >= MAX_CLIENTS) return false;
  clearTimeout(room.timer);
  room.clients.add(ws);
  ws.on('close', () => {
    room.clients.delete(ws);
    if (!room.clients.size) room.timer = setTimeout(() => stop(room), IDLE_MS);
  });
  return room;
}

const server = http.createServer((req, res) => {
  if (req.url === '/health') { res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); res.end(JSON.stringify({ ok: true, fake: FAKE, rooms: rooms.size, v: VERSION })); return; }
  if (req.url === '/') { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('TikPlay live server OK v' + VERSION); return; }
  res.writeHead(404); res.end();
});
const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://x');
  const origin = req.headers.origin;
  if (url.pathname !== '/live' || (origin && !ALLOWED.includes(origin))) { console.log('[ws] rejected: path=' + url.pathname + ' origin=' + origin); socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
});
wss.on('connection', (ws, req) => {
  const h = clean(new URL(req.url, 'http://x').searchParams.get('u'));
  if (!valid(h)) { send(ws, { type: 'status', text: '⚠️ اسم الحساب غير صالح' }); ws.close(); return; }
  console.log('[ws] client for @' + h + ' (origin ' + (req.headers.origin || '-') + ')');
  ws.isAlive = true; ws.on('pong', () => { ws.isAlive = true; });
  const room = join(h, ws);
  if (!room) { send(ws, { type: 'status', text: '⚠️ الخادم مشغول الآن، حاول لاحقاً' }); ws.close(); return; }
  send(ws, { type: 'hello', fake: FAKE });
  ws.on('error', () => {});
});
server.listen(PORT, () => console.log('TikPlay live server on :' + PORT + (FAKE ? ' (FAKE mode)' : '') + (process.env.EULER_API_KEY ? ' [sign key set]' : ' [no sign key]')));
setInterval(() => wss.clients.forEach(c => { if (c.isAlive === false) return c.terminate(); c.isAlive = false; try { c.ping(); } catch {} }), 25_000);
process.on('unhandledRejection', e => console.log('unhandled:', e?.message || e));
