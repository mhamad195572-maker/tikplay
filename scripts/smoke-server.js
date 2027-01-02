import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import WebSocket from 'ws';

const port = 3197;
const key = 'tikplay-ci-local-key';
const base = 'http://127.0.0.1:' + port;
const serverEnv = { ...process.env, PORT: String(port), FAKE: '1', ACCESS_KEYS: key, PUBLIC_URL: '', DEV_BILLING: '1' };
let logs = '';
function launchServer() {
  const proc = spawn(process.execPath, ['server.js'], { env: serverEnv, stdio: ['ignore', 'pipe', 'pipe'] });
  proc.stdout.on('data', b => { logs += b.toString(); });
  proc.stderr.on('data', b => { logs += b.toString(); });
  return proc;
}
let child = launchServer();
async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    if (child.exitCode !== null) throw new Error('Server exited early:\n' + logs);
    try {
      const r = await fetch(base + '/health');
      if (r.ok) return await r.json();
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('Server did not become ready:\n' + logs);
}
const socketQueue = [];
const socketWaiters = [];
function nextSocketMessage(timeout = 10000) {
  if (socketQueue.length) return Promise.resolve(socketQueue.shift());
  return new Promise((resolve, reject) => {
    const waiter = { resolve, reject, timer: null };
    waiter.timer = setTimeout(() => {
      const i = socketWaiters.indexOf(waiter);
      if (i >= 0) socketWaiters.splice(i, 1);
      reject(new Error('Timed out waiting for WebSocket message'));
    }, timeout);
    socketWaiters.push(waiter);
  });
}
function queueSocketMessage(data) {
  let value;
  try { value = JSON.parse(data.toString()); } catch (e) { return; }
  const waiter = socketWaiters.shift();
  if (waiter) { clearTimeout(waiter.timer); waiter.resolve(value); }
  else socketQueue.push(value);
}

let socket;
try {
  const health = await waitForServer();
  assert.equal(health.ok, true);
  assert.equal(health.fake, true);

  /* لوحة إدارة الموقع للمشرف فقط: بلا جلسة أو مفتاح تُحوَّل لتسجيل الدخول، ومع مفتاح المشرف تُفتح */
  const anonAdmin = await fetch(base + '/admin', { redirect: 'manual' });
  assert.equal(anonAdmin.status, 302, '/admin must redirect anonymous visitors');
  assert.ok((anonAdmin.headers.get('location') || '').startsWith('/login'), '/admin redirect should go to login');
  const keyAdmin = await fetch(base + '/admin?k=' + encodeURIComponent(key), { redirect: 'manual' });
  assert.equal(keyAdmin.status, 200, '/admin should load for the admin key');
  assert.ok((await keyAdmin.text()).includes('id="adminLang"'), 'admin language picker should be served');
  for (const route of ['/', '/games', '/login', '/signup', '/account', '/control-center', '/workspace', '/live-control', '/legal', '/games/printer-studio/']) {
    const response = await fetch(base + route, { redirect: 'manual' });
    assert.equal(response.status, 200, route + ' should load');
    const html = await response.text();
    assert.ok(html.length > 100, route + ' should return page content');
    if (route === '/live-control') {
      assert.ok(html.includes('id="connect"') && html.includes('id="pause"') && html.includes('id="end"'), 'mobile LIVE control room should expose real session controls');
      assert.ok(html.includes('id="startSim"') && html.includes("fetch('/health'"), 'simulator start must verify server simulation mode');
      assert.ok(html.includes('id="restart"') && html.includes('id="hostMessage"') && html.includes('id="message"'), 'restart and host message controls should be present');
      assert.ok(html.includes('id="settings"') && html.includes('data-event-filter="gift"'), 'live control room should expose event display settings');
      assert.ok(html.includes('id="giftSound"') && html.includes('id="keepAwake"') && html.includes('id="clearFeed"'), 'device notification and feed controls should be present');
      assert.ok(html.includes('id="activateGame"') && html.includes('/api/game/select'), 'LIVE room should expose active game activation');
      assert.ok(html.includes('b.dataset.gameId=g.id') && html.includes('if(state.activeGame)showActiveGame()'), 'LIVE room should restore and highlight the active game in its catalog');
      assert.ok(html.includes('id="saveGameSettings"') && html.includes('/api/game/settings?user='), 'LIVE room should expose the per-game settings editor');
    }
    if (route === '/workspace') {
      assert.ok(html.includes('id="connectBtn"') && html.includes('id="gameList"'), 'workspace should expose live and catalog controls');
      assert.ok(html.includes('id="pauseBtn"') && html.includes("nextPaused?'pause':'resume'"), 'workspace should expose real pause/resume controls');
      assert.ok(html.includes("'x-access-key':ACCESS_KEY") && html.includes("wsKey()"), 'workspace should forward admin access to API and WebSocket');
    }
    if (route === '/games/printer-studio/') assert.ok(html.includes('scene.jpg'), 'printer scene should be served');
  }

  /* تثبيت اللعبة كتطبيق: manifest بنفس الرابط (u,k) + service worker + أيقونات */
  {
    const mfRes = await fetch(base + '/games/printer-studio/manifest.webmanifest?u=abc&k=secret&bg=1');
    assert.equal(mfRes.status, 200, 'game manifest should load');
    assert.match(mfRes.headers.get('content-type'), /manifest\+json/);
    const mf = await mfRes.json();
    assert.equal(mf.start_url, '/games/printer-studio/?u=abc&k=secret&bg=1', 'start_url must keep the stream link');
    assert.equal(mf.scope, '/games/printer-studio/');
    assert.equal(mf.display, 'fullscreen');
    assert.ok(mf.icons.some(i => i.sizes === '512x512' && i.purpose === 'maskable'));
    assert.equal((await fetch(base + '/games/not-a-game/manifest.webmanifest')).status, 404, 'unknown game has no manifest');
    const sw = await fetch(base + '/games/sw.js');
    assert.equal(sw.status, 200); assert.equal(sw.headers.get('service-worker-allowed'), '/games/');
    for (const icon of ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png']) assert.equal((await fetch(base + '/assets/icons/' + icon)).status, 200, icon);
  }

  const config = await fetch(base + '/api/config').then(r => r.json());
  assert.equal(config.brand, 'GutPlay');
  const games = await fetch(base + '/api/games').then(r => r.json());
  assert.ok(Array.isArray(games.games), 'game catalog should respond');

  // Authentication and account-session lifecycle (isolated CI-only user).
  const ciEmail = 'ci-' + Date.now() + '@example.test';
  const ciPassword = 'TikPlay-CI-Password-123!';
  const jsonHeaders = { 'content-type': 'application/json', origin: base };
  const signup = await fetch(base + '/auth/signup', {
    method: 'POST', headers: jsonHeaders,
    body: JSON.stringify({ email: ciEmail, name: 'CI User', password: ciPassword })
  });
  assert.equal(signup.status, 200, 'valid signup should create an account');
  const signupData = await signup.json();
  assert.equal(signupData.user.email, ciEmail, 'signup should return the created account');
  const cookie = (signup.headers.get('set-cookie') || '').split(';')[0];
  assert.ok(cookie.startsWith('tp_sid='), 'signup should issue an HttpOnly session cookie');

  const me = await fetch(base + '/auth/me', { headers: { cookie } }).then(r => r.json());
  assert.equal(me.user.email, ciEmail, 'session cookie should identify the signed-in user');
  const duplicateSignup = await fetch(base + '/auth/signup', {
    method: 'POST', headers: jsonHeaders,
    body: JSON.stringify({ email: ciEmail, name: 'Duplicate', password: ciPassword })
  });
  assert.equal(duplicateSignup.status, 400, 'duplicate email registration should be rejected');

  const badLogin = await fetch(base + '/auth/login', {
    method: 'POST', headers: jsonHeaders,
    body: JSON.stringify({ email: ciEmail, password: 'wrong-password' })
  });
  assert.equal(badLogin.status, 401, 'incorrect password should not create a session');
  const login = await fetch(base + '/auth/login', {
    method: 'POST', headers: jsonHeaders,
    body: JSON.stringify({ email: ciEmail, password: ciPassword })
  });
  assert.equal(login.status, 200, 'valid credentials should sign in');
  const loginCookie = (login.headers.get('set-cookie') || '').split(';')[0];
  assert.ok(loginCookie.startsWith('tp_sid='), 'login should issue a session cookie');

  const csrf = await fetch(base + '/account/tiktok', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://attacker.example', cookie: loginCookie },
    body: JSON.stringify({ username: 'ci_attacker_test' })
  });
  assert.equal(csrf.status, 403, 'cross-origin account mutation should be rejected');

  const username = 'ci_' + Date.now();
  const setTikTok = await fetch(base + '/account/tiktok', {
    method: 'POST', headers: { ...jsonHeaders, cookie: loginCookie },
    body: JSON.stringify({ username })
  });
  assert.equal(setTikTok.status, 200, 'signed-in user should save a valid TikTok username');
  assert.equal((await setTikTok.json()).user.tiktokUser, username.toLowerCase(), 'TikTok username should be normalized and saved');

  const rotateKey = await fetch(base + '/account/rotate-key', {
    method: 'POST', headers: { ...jsonHeaders, cookie: loginCookie }, body: '{}'
  });
  assert.equal(rotateKey.status, 200, 'signed-in user should rotate their overlay key');
  const rotatedUser = (await rotateKey.json()).user;
  assert.notEqual(rotatedUser.overlayKey, signupData.user.overlayKey, 'rotating the overlay key should issue a new key');

  const passwordChange = await fetch(base + '/auth/password', {
    method: 'POST', headers: { ...jsonHeaders, cookie: loginCookie },
    body: JSON.stringify({ current: ciPassword, next: 'TikPlay-CI-Password-456!' })
  });
  assert.equal(passwordChange.status, 200, 'user should be able to change their password');
  const newCookie = (passwordChange.headers.get('set-cookie') || '').split(';')[0];
  assert.ok(newCookie.startsWith('tp_sid='), 'password change should issue a fresh session');
  const oldSession = await fetch(base + '/auth/me', { headers: { cookie: loginCookie } }).then(r => r.json());
  assert.equal(oldSession.user, null, 'password change should revoke prior sessions');
  const logout = await fetch(base + '/auth/logout', {
    method: 'POST', headers: { ...jsonHeaders, cookie: newCookie }, body: '{}'
  });
  assert.equal(logout.status, 200, 'signed-in user should be able to log out');
  const loggedOut = await fetch(base + '/auth/me', { headers: { cookie: newCookie } }).then(r => r.json());
  assert.equal(loggedOut.user, null, 'logout should revoke the current session');

  const denied = await fetch(base + '/api/state');
  assert.equal(denied.status, 401, 'admin API must reject requests without key');
  const headers = { 'x-access-key': key };
  const deniedControl = await fetch(base + '/api/control?user=ci_demo_room', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'restart' }) });
  assert.equal(deniedControl.status, 401, 'room controls must reject unauthenticated requests');
  const connectRoom = await fetch(base + '/api/connect?user=ci_demo_room', { method: 'POST', headers });
  assert.equal(connectRoom.status, 200, 'authorized room connection should start');
  const gameCatalog = await fetch(base + '/api/games').then(r => r.json());
  const firstLiveGame = (gameCatalog.games || []).find(g => g.status === 'live');
  assert.ok(firstLiveGame, 'a live game should exist for activation test');
  const gameSelection = await fetch(base + '/api/game/select?user=ci_demo_room', { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ gameId: firstLiveGame.id }) });
  assert.equal(gameSelection.status, 200, 'authorized active game selection should succeed');
  const gameSelectionData = await gameSelection.json();
  assert.equal(gameSelectionData.activeGame.id, firstLiveGame.id, 'selected game should be stored in room state');
  const savedSettings = { theme: 'light', animationSpeed: 'fast', sound: false, showSupporters: false, showLeaderboard: true };
  const settingsPut = await fetch(base + '/api/game/settings?user=ci_demo_room&gameId=' + encodeURIComponent(firstLiveGame.id), { method: 'PUT', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ settings: savedSettings }) });
  assert.equal(settingsPut.status, 200, 'per-room game settings should save');
  const settingsPutData = await settingsPut.json();
  assert.deepEqual(settingsPutData.settings, savedSettings, 'game settings should be sanitized and saved');
  const settingsGet = await fetch(base + '/api/game/settings?user=ci_demo_room&gameId=' + encodeURIComponent(firstLiveGame.id), { headers });
  assert.equal(settingsGet.status, 200, 'per-room game settings should load');
  assert.deepEqual((await settingsGet.json()).settings, savedSettings, 'game settings should be readable after save');
  const roomRulesPut = await fetch(base + '/api/room-rules?user=ci_demo_room', {
    method: 'PUT', headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({ rules: [{ id: 'ci-rule', enabled: true, event: 'gift', match: 'rose', action: 'points', value: 3, message: '{user} +3' }] })
  });
  assert.equal(roomRulesPut.status, 200, 'per-room rules should save');
  const roomRulesGet = await fetch(base + '/api/room-rules?user=ci_demo_room', { headers });
  const roomRulesData = await roomRulesGet.json();
  assert.equal(roomRulesData.custom, true, 'per-room rules should be marked custom');
  assert.equal(roomRulesData.rules[0].value, 3, 'per-room points value should persist');
  const roomRulesDelete = await fetch(base + '/api/room-rules?user=ci_demo_room', { method: 'DELETE', headers });
  assert.equal(roomRulesDelete.status, 200, 'per-room rules should reset');

  const allowed = await fetch(base + '/api/state', { headers });
  assert.equal(allowed.status, 200, 'admin API should accept configured key');

  socket = new WebSocket('ws://127.0.0.1:' + port + '/live?u=ci_demo_room&k=' + key);
  socket.on('message', queueSocketMessage);
  await new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
  const hello = await nextSocketMessage();
  assert.equal(hello.type, 'hello');
  assert.equal(hello.fake, true);
  assert.equal(hello.activeGame.id, firstLiveGame.id, 'WebSocket hello should expose the room active game');
  assert.deepEqual(hello.gameSettings, savedSettings, 'WebSocket hello should include the room game settings');
  const selectAgain = await fetch(base + '/api/game/select?user=ci_demo_room', { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ gameId: firstLiveGame.id }) });
  assert.equal(selectAgain.status, 200, 're-selecting a live game should succeed');
  let sawGameSelected = false;
  const selectedDeadline = Date.now() + 3000;
  while (!sawGameSelected && Date.now() < selectedDeadline) {
    const event = await nextSocketMessage(Math.max(500, selectedDeadline - Date.now()));
    if (event.type === 'game-selected' && event.game?.id === firstLiveGame.id) sawGameSelected = true;
  }
  assert.ok(sawGameSelected, 'active game changes should broadcast to connected room clients');
  const settingsUpdate = { theme: 'auto', animationSpeed: 'slow', sound: true, showSupporters: true, showLeaderboard: false };
  const settingsChange = await fetch(base + '/api/game/settings?user=ci_demo_room&gameId=' + encodeURIComponent(firstLiveGame.id), { method: 'PUT', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ settings: settingsUpdate }) });
  assert.equal(settingsChange.status, 200, 'game settings changes should save during the session');
  let sawSettings = false;
  const settingsDeadline = Date.now() + 3000;
  while (!sawSettings && Date.now() < settingsDeadline) {
    const event = await nextSocketMessage(Math.max(500, settingsDeadline - Date.now()));
    if (event.type === 'game-settings' && event.gameId === firstLiveGame.id) { sawSettings = true; assert.deepEqual(event.settings, settingsUpdate); }
  }
  assert.ok(sawSettings, 'game settings changes should broadcast to connected room clients');
  const restartControl = await fetch(base + '/api/control?user=ci_demo_room', { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ action: 'restart' }) });
  assert.equal(restartControl.status, 200, 'authorized game restart command should succeed');
  let sawRestart = false;
  const restartDeadline = Date.now() + 3000;
  while (!sawRestart && Date.now() < restartDeadline) {
    const event = await nextSocketMessage(Math.max(500, restartDeadline - Date.now()));
    if (event.type === 'game-control' && event.action === 'restart') sawRestart = true;
  }
  assert.ok(sawRestart, 'restart command should reach connected game overlays');
  const hostMessage = await fetch(base + '/api/control?user=ci_demo_room', { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ action: 'message', message: 'Hello LIVE!' }) });
  assert.equal(hostMessage.status, 200, 'authorized host message should succeed');
  let sawHostMessage = false;
  const messageDeadline = Date.now() + 3000;
  while (!sawHostMessage && Date.now() < messageDeadline) {
    const event = await nextSocketMessage(Math.max(500, messageDeadline - Date.now()));
    if (event.type === 'rule-action' && event.action === 'announce' && event.message === 'Hello LIVE!') sawHostMessage = true;
  }
  assert.ok(sawHostMessage, 'host announcement should reach connected game overlays');

  const demo = await fetch(base + '/api/demo?user=ci_demo_room', {
    method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: '{}'
  });
  assert.equal(demo.status, 200, 'fake demo event endpoint should work');
  let sawGift = false;
  const deadline = Date.now() + 5000;
  while (!sawGift && Date.now() < deadline) {
    const event = await nextSocketMessage(Math.max(1000, deadline - Date.now()));
    if (event.type === 'gift') sawGift = true;
  }
  assert.ok(sawGift, 'fake LIVE gift should reach an already-connected WebSocket client');
  const paused = await fetch(base + '/api/pause?user=ci_demo_room', { method: 'POST', headers });
  const pausedData = await paused.json();
  assert.equal(paused.status, 200, 'authorized pause should succeed');
  assert.equal(pausedData.paused, true, 'pause response should confirm paused state');
  const blockedDemo = await fetch(base + '/api/demo?user=ci_demo_room', { method: 'POST', headers });
  assert.equal(blockedDemo.status, 409, 'demo events must be blocked while paused');
  const resumed = await fetch(base + '/api/resume?user=ci_demo_room', { method: 'POST', headers });
  const resumedData = await resumed.json();
  assert.equal(resumed.status, 200, 'authorized resume should succeed');
  assert.equal(resumedData.paused, false, 'resume response should confirm active state');
  const demoAfterResume = await fetch(base + '/api/demo?user=ci_demo_room', { method: 'POST', headers });
  assert.equal(demoAfterResume.status, 200, 'demo events should work after resume');
  let sawResumedGift = false;
  const resumeDeadline = Date.now() + 5000;
  while (!sawResumedGift && Date.now() < resumeDeadline) {
    const event = await nextSocketMessage(Math.max(1000, resumeDeadline - Date.now()));
    if (event.type === 'gift' && event.nickname === 'Demo Guest') sawResumedGift = true;
  }
  assert.ok(sawResumedGift, 'gift event should reach clients again after resume');

  const disconnected = await fetch(base + '/api/disconnect?user=ci_demo_room', { method: 'POST', headers });
  assert.equal(disconnected.status, 200, 'authorized room disconnect should end GutPlay session');
  let sawEnd = false;
  const endDeadline = Date.now() + 3000;
  while (!sawEnd && Date.now() < endDeadline) {
    const event = await nextSocketMessage(Math.max(500, endDeadline - Date.now()));
    if (event.type === 'stream-end' && event.manual === true) sawEnd = true;
  }
  assert.ok(sawEnd, 'manual disconnect should notify connected overlays');
  const afterDisconnect = await fetch(base + '/health').then(r => r.json());
  assert.equal(afterDisconnect.rooms, 0, 'disconnected room should be removed from server');
  if (socket && socket.readyState === WebSocket.OPEN) {
    const oldSocket = socket; oldSocket.close();
    await new Promise(resolve => oldSocket.once('close', resolve));
  }
  const oldChild = child;
  await new Promise(resolve => { oldChild.once('exit', resolve); oldChild.kill('SIGTERM'); });
  child = launchServer();
  await waitForServer();
  const reconnect = await fetch(base + '/api/connect?user=ci_demo_room', { method: 'POST', headers });
  assert.equal(reconnect.status, 200, 'room should reconnect after a server restart');
  socket = new WebSocket('ws://127.0.0.1:' + port + '/live?u=ci_demo_room&k=' + key);
  socket.on('message', queueSocketMessage);
  await new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
  const restoredHello = await nextSocketMessage();
  assert.equal(restoredHello.type, 'hello');
  assert.equal(restoredHello.activeGame.id, firstLiveGame.id, 'active game should survive a server process restart');
  assert.deepEqual(restoredHello.gameSettings, settingsUpdate, 'per-game settings should survive a server process restart');
  const finalDisconnect = await fetch(base + '/api/disconnect?user=ci_demo_room', { method: 'POST', headers });
  assert.equal(finalDisconnect.status, 200, 'restored room should disconnect cleanly');

  /* ريموت المبدع: رسالة creator من جهاز تصل لباقي أجهزة نفس الغرفة فقط، وغير ذلك لا يُرحَّل */
  {
    const open = room => new Promise((res, rej) => { const w = new WebSocket('ws://127.0.0.1:' + port + '/live?u=' + room + '&k=' + key); w.once('open', () => res(w)); w.once('error', rej); });
    const [a, b, other] = await Promise.all([open('ci_remote_room'), open('ci_remote_room'), open('ci_other_room')]);
    const got = []; b.on('message', d => { const m = JSON.parse(d); if (m.type === 'creator') got.push(m); }); other.on('message', d => { if (JSON.parse(d).type === 'creator') got.push({ leaked: true }); });
    a.send(JSON.stringify({ type: 'creator', kind: 'cmd', data: { action: 'music.next' } }));
    a.send(JSON.stringify({ type: 'creator', kind: 'bogus', data: {} }));          // نوع غير مسموح
    a.send(JSON.stringify({ type: 'chat', comment: 'x' }));                        // ليس رسالة مبدع
    a.send(JSON.stringify({ type: 'creator', kind: 'state', data: { pad: 'x'.repeat(9000) } })); // أكبر من الحد
    await new Promise(r => setTimeout(r, 400));
    assert.equal(got.length, 1, 'only the valid creator message is relayed'); assert.equal(got[0].data.action, 'music.next'); assert.ok(!got.some(x => x.leaked), 'no cross-room leak');
    a.close(); b.close(); other.close();
  }

  console.log(JSON.stringify({
    result: 'PASS',
    checks: ['health endpoint','public pages','printer and admin routes','config and game catalog APIs','admin key protection','signup/login/logout/password lifecycle','account CSRF protection','TikTok username and overlay-key updates','fake demo endpoint','WebSocket hello handshake','simulated LIVE gift event','pause blocks event processing','resume restores event processing','session disconnect','authenticated game restart broadcast','host announcement broadcast','room active game selection','active game persistence across server restart','room active game WebSocket synchronization','per-room per-game settings save/load','game settings WebSocket synchronization','per-game settings persistence across server restart']
  }, null, 2));
} catch (error) {
  console.error(error);
  console.error(logs);
  process.exitCode = 1;
} finally {
  if (socket && socket.readyState === WebSocket.OPEN) socket.close();
  child.kill('SIGTERM');
  await new Promise(resolve => setTimeout(resolve, 200));
}
