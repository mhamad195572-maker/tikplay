/* GutPlay Game SDK — يربط أي لعبة بأحداث البث.
 *
 *   TikPlay.start({
 *     chat(e){}, gift(e){}, follow(e){}, share(e){}, like(e){}, viewers(e){},
 *     leaderboard(rows){}, action(a){} /* إجراءات القواعد: announce|points|effect *​/,
 *     hello(h){}, status(text){}, end(){}, any(msg){}
 *   });
 *
 * الرابط: ?u=USERNAME&k=KEY للبث الحقيقي، أو ?demo=1 لأحداث تجريبية محلية بلا خادم.
 * ?bg=1 يضيف خلفية (للمعاينة)؛ بدونها تكون الصفحة شفافة.
 * ?overlay=1 يفرض الشفافية الكاملة (يلغي bg وcam) لاستخدامه كمصدر Link في TikTok LIVE Studio.
 */
(function () {
  'use strict';
  var q = new URLSearchParams(location.search);
  var params = {
    user: (q.get('u') || '').replace(/^@/, ''), key: q.get('k') || '',
    demo: q.get('demo') === '1', bg: q.get('bg') === '1' || q.get('demo') === '1',
    cam: q.get('cam') === '1', mirror: q.get('mirror') === '1', overlay: q.get('overlay') === '1'
  };
  /* ?overlay=1: طبقة شفافة فوق البث (TikTok LIVE Studio مصدر «Link» أو OBS Browser Source): بلا خلفية ولا كاميرا */
  if (params.overlay) {
    params.bg = false; params.cam = false;
    document.documentElement.classList.add('overlay');
    var ost = document.createElement('style'); ost.textContent = 'html.overlay,html.overlay body{background:transparent!important}'; (document.head || document.documentElement).appendChild(ost);
  }
  /* قابلية التثبيت: «أضف للشاشة الرئيسية» تفتح اللعبة بملء الشاشة بلا شريط المتصفح وبنفس الرابط (u و k).
   * الـ manifest يُولَّد من الخادم لكل لعبة ولكل رابط، وservice worker بلا تخزين (لا نسخ قديمة أثناء البث). */
  (function () {
    var m = /^\/games\/([a-z0-9][a-z0-9-]{1,40})\//.exec(location.pathname);
    if (!m) return;
    var head = document.head || document.documentElement;
    function add(tag, attrs) { var el = document.createElement(tag); for (var k in attrs) el.setAttribute(k, attrs[k]); head.appendChild(el); }
    /* ?install=1 يظهر فقط أثناء التثبيت؛ لا يدخل start_url حتى لا تفتح الأيقونة نافذة التثبيت */
    var sp = new URLSearchParams(location.search); var wantInstall = sp.get('install') === '1'; sp.delete('install');
    var mq = sp.toString();
    if (!document.querySelector('link[rel="manifest"]')) add('link', { rel: 'manifest', href: '/games/' + m[1] + '/manifest.webmanifest' + (mq ? '?' + mq : '') });
    if (!document.querySelector('link[rel="apple-touch-icon"]')) add('link', { rel: 'apple-touch-icon', href: '/assets/icons/apple-touch-icon.png' });
    if (!document.querySelector('meta[name="theme-color"]')) add('meta', { name: 'theme-color', content: '#0a0e1a' });
    add('meta', { name: 'mobile-web-app-capable', content: 'yes' });
    add('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' });
    add('meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' });
    add('meta', { name: 'apple-mobile-web-app-title', content: 'GutPlay' });
    var swState = 'unsupported';
    if ('serviceWorker' in navigator) { swState = 'pending'; navigator.serviceWorker.register('/games/sw.js', { scope: '/games/' }).then(function () { swState = 'ok'; paint(); }, function (e) { swState = 'failed: ' + (e && e.message || e); paint(); }); }

    /* زر التثبيت: يظهر فقط مع ?install=1 وخارج التطبيق المثبّت، فلا يراه المشاهدون في رابط البث */
    var standalone = (window.matchMedia && matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches) || navigator.standalone === true;
    var IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var deferred = null, done = false, ready = false, box = null, ar = /^ar/i.test(document.documentElement.lang || navigator.language || '');
    function tx(a, e) { return ar ? a : e; }
    addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; paint(); });
    addEventListener('appinstalled', function () { deferred = null; done = true; paint(); });
    function paint() {
      if (!wantInstall || standalone || (!ready && !deferred && !done)) return;
      if (!box) {
        box = document.createElement('div'); box.setAttribute('dir', ar ? 'rtl' : 'ltr');
        box.style.cssText = 'position:fixed;left:12px;right:12px;bottom:max(12px,env(safe-area-inset-bottom));z-index:2147483000;background:#0d0818f2;color:#fff;border:2px solid #ffd54a;border-radius:16px;padding:14px;font:700 15px/1.6 Tajawal,system-ui,sans-serif;text-align:center;box-shadow:0 8px 30px #000a';
        (document.body || document.documentElement).appendChild(box);
      }
      box.textContent = '';
      function line(t, css) { var p = document.createElement('div'); p.textContent = t; if (css) p.style.cssText = css; box.appendChild(p); return p; }
      function btn(t, fn, bg) { var b = document.createElement('button'); b.textContent = t; b.onclick = fn; b.style.cssText = 'margin:8px 4px 0;padding:10px 18px;border:0;border-radius:12px;font:800 15px Tajawal,system-ui,sans-serif;color:#fff;background:' + (bg || 'linear-gradient(135deg,#fe2c55,#7b2cff)'); box.appendChild(b); }
      if (done) {
        line(tx('✅ تم التثبيت. أغلق هذه الصفحة وافتح اللعبة من أيقونتها على الشاشة الرئيسية.', '✅ Installed. Close this page and open the game from its home-screen icon.'));
      } else if (deferred && !IOS) {
        line(tx('ثبّت اللعبة لتفتح بملء الشاشة بدون شريط المتصفح.', 'Install the game to open it full screen without the browser bar.'));
        btn(tx('📲 ثبّت التطبيق', '📲 Install app'), function () { var d = deferred; deferred = null; d.prompt(); d.userChoice.then(function (c) { if (c.outcome !== 'accepted') { deferred = d; paint(); } }); });
      } else if (IOS) {
        line(tx('📱 على الآيفون التثبيت يدوي (آبل لا تسمح بزر تثبيت):', '📱 On iPhone install is manual (Apple has no install button):'), 'font-size:16px;margin-bottom:6px');
        var ol = document.createElement('div'); ol.style.cssText = 'text-align:' + (ar ? 'right' : 'left') + ';font-size:14px;line-height:1.9';
        var SH = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#7fc4ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7"/></svg>';
        ol.innerHTML = ar
          ? '١) اضغط زر المشاركة ' + SH + ' (أسفل الشاشة أو أعلاها)<br>٢) مرّر للأسفل واختر <b>«إضافة إلى الشاشة الرئيسية»</b><br>٣) فعّل <b>«فتح كتطبيق ويب»</b> إن ظهر، ثم اضغط <b>إضافة</b><br>٤) أغلق هذه الصفحة وافتح اللعبة من الأيقونة'
          : '1) Tap Share ' + SH + ' (bottom or top of the screen)<br>2) Scroll and choose <b>Add to Home Screen</b><br>3) Turn on <b>Open as Web App</b> if shown, then tap <b>Add</b><br>4) Close this page and open the game from the icon';
        box.appendChild(ol);
        if (!/Safari/i.test(navigator.userAgent) || /CriOS|FxiOS|EdgiOS/i.test(navigator.userAgent)) line(tx('إن لم يظهر الخيار افتح الرابط في Safari.', 'If the option is missing, open this link in Safari.'), 'font-size:12px;opacity:.75;margin-top:6px');
      } else {
        line(tx('المتصفح لم يعرض نافذة التثبيت. جرّب: قائمة Chrome ⋮ ← «تثبيت التطبيق». آيفون: Safari ← مشاركة ← إضافة إلى الشاشة الرئيسية.', 'The browser has not offered install yet. Try: Chrome menu ⋮ → “Install app”. iPhone: Safari → Share → Add to Home Screen.'));
        line('sw: ' + swState + ' · manifest: ' + (document.querySelector('link[rel="manifest"]') ? 'linked' : 'missing'), 'font:11px monospace;opacity:.7;margin-top:6px;direction:ltr');
      }
      btn(tx('إخفاء', 'Hide'), function () { box.remove(); box = null; wantInstall = false; }, '#2a2142');
    }
    if (wantInstall) setTimeout(function () { ready = true; paint(); }, 2500);   // مهلة لوصول beforeinstallprompt قبل عرض التعليمات
  })();

  if (params.cam) {
    /* ?cam=1: كاميرا التليفون الأمامية خلف اللعبة، فتشاركها مع مشاهديك بمشاركة الشاشة (Mobile gaming) */
    document.documentElement.classList.add('cam');
    var v = document.createElement('video'); v.autoplay = true; v.muted = true; v.playsInline = true; v.setAttribute('playsinline', '');
    v.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;object-fit:cover;z-index:-1;background:#000;' + (params.mirror ? 'transform:scaleX(-1);' : '');
    document.addEventListener('DOMContentLoaded', function () { document.body.prepend(v); });
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1080 }, height: { ideal: 1920 } }, audio: false })
        .then(function (s) { v.srcObject = s; v.play().catch(function () {}); })
        .catch(function () { v.style.background = '#140a24'; });   // رفض الإذن: خلفية داكنة بدل الكاميرا
    }
  }
  if (params.bg || params.cam) {
    if (params.bg && !params.cam) document.documentElement.classList.add('bg');
    // بث من التليفون (مشاركة الشاشة): امنع انطفاء الشاشة أثناء البث
    try { const keep = async () => { try { await navigator.wakeLock.request('screen'); } catch {} }; keep(); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keep(); }); } catch {}
  }
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  /* صورة الحساب (أو دائرة بالحرف الأول إن لم تتوفر/فشلت) — textContent فقط، آمن من XSS */
  function avatarEl(ev, cls) {
    var nm = (ev && (ev.nickname || ev.uniqueId)) || '?';
    var hue = Array.from(nm).reduce(function (a, c) { return a + c.charCodeAt(0); }, 0) % 360;
    function fallback() {
      var d = document.createElement('div'); d.className = cls || 'av';
      d.style.background = 'hsl(' + hue + ' 55% 50%)'; d.textContent = Array.from(nm)[0].toUpperCase(); return d;
    }
    var url = ev && ev.profilePictureUrl;
    if (url && /^https:\/\//.test(url)) {
      var i = document.createElement('img'); i.className = cls || 'av'; i.referrerPolicy = 'no-referrer'; i.alt = '';
      i.src = url; i.onerror = function () { i.replaceWith(fallback()); }; return i;
    }
    return fallback();
  }
  /* يكبّر/يصغّر عنصراً بحجم ثابت ليناسب الشاشة */
  function fit(el, w, h, max) {
    function f() { el.style.setProperty('--s', Math.min(innerWidth / w, innerHeight / h, max || 1.6)); }
    addEventListener('resize', f); f();
  }

  /* ---------- وضع التجربة المحلي ---------- */
  function demo(dispatch) {
    var names = ['Ayman_123', 'Lina_88', 'SaraDream', 'Rania_22', 'Ali.K', 'Omar_VIP', 'Nour', 'Maya'];
    var comments = ['مرحبا بالجميع 👋', 'يلا نبدأ!', 'من سيفوز اليوم؟', 'Hello from Cairo', 'ما شاء الله 🔥', 'GG!', 'أحلى بث', 'Love this game ❤️'];
    var gifts = [['Rose', 1, 1], ['Heart', 5, 1], ['Finger Heart', 5, 3], ['Gold', 100, 1], ['Lion', 29999, 1]];
    var pts = {}, n = 0, likes = 0, viewers = 88;
    dispatch({ type: 'hello', room: 'demo', fake: true, connected: true, viewers: viewers, likes: 0, followers: 1200 });
    function ev(extra, name) { return Object.assign({ nickname: name, uniqueId: name, userId: name, profilePictureUrl: '/api/avatar?demo=' + encodeURIComponent(name) }, extra); }
    function award(name, amount) {
      pts[name] = (pts[name] || 0) + amount;
      dispatch({ type: 'leaderboard', leaderboard: Object.keys(pts).map(function (k) { return { nickname: k, points: pts[k] }; }).sort(function (a, b) { return b.points - a.points; }).slice(0, 10) });
    }
    return setInterval(function () {
      n++; var name = names[n % names.length];
      dispatch(ev({ type: 'chat', comment: comments[n % comments.length] }, name)); award(name, 1);
      likes += 3; dispatch({ type: 'like', likeCount: 3, totalLikeCount: likes });
      viewers += (n % 5) - 2; dispatch({ type: 'viewers', viewerCount: viewers });
      if (n % 3 === 0) {
        var g = gifts[(n / 3) % gifts.length | 0];
        dispatch(ev({ type: 'gift', giftName: g[0], diamondCount: g[1], repeatCount: g[2] }, name)); award(name, g[1] > 50 ? 20 : 5);
        if (g[0] === 'Lion') dispatch({ type: 'rule-action', action: 'announce', message: '🦁 ' + name + ' أطلق هدية الأسد!' });
      }
      if (n % 7 === 0) dispatch(ev({ type: 'follow' }, name));
      if (n % 11 === 0) dispatch(ev({ type: 'share' }, name));
    }, 2300);
  }

  /* ---------- الاتصال ---------- */
  function start(h) {
    h = h || {};
    function applySettings(settings) {
      if (!settings || typeof settings !== 'object') return;
      params.settings = settings;
      var root = document.documentElement;
      root.dataset.tpTheme = settings.theme || 'dark';
      root.dataset.tpAnimationSpeed = settings.animationSpeed || 'normal';
      root.dataset.tpSound = settings.sound === false ? 'off' : 'on';
      root.dataset.tpShowSupporters = settings.showSupporters === false ? 'off' : 'on';
      root.dataset.tpShowLeaderboard = settings.showLeaderboard === false ? 'off' : 'on';
      root.style.setProperty('--tp-animation-duration', settings.animationSpeed === 'fast' ? '0.55' : settings.animationSpeed === 'slow' ? '1.6' : '1');
      if (h.settings) { try { h.settings(settings); } catch (e) { console.error(e); } }
    }
    function dispatch(m) {
      if (m && m.type === 'game-control' && m.action === 'restart') { location.reload(); return; }
      if (m && m.type === 'game-selected' && h.gameSelected) { try { h.gameSelected(m.game || null); } catch (e) { console.error(e); } }
      if (m && m.type === 'hello' && m.activeGame && h.gameSelected) { try { h.gameSelected(m.activeGame); } catch (e) { console.error(e); } }
      if (m && m.type === 'hello' && m.gameSettings) applySettings(m.gameSettings);
      if (m && m.type === 'game-selected' && m.settings) applySettings(m.settings);
      if (m && m.type === 'game-settings') applySettings(m.settings);
      if (h.any) h.any(m);
      var fn = ({ hello: h.hello, status: h.status && function (x) { h.status(x.message); }, chat: h.chat, gift: h.gift, follow: h.follow, share: h.share,
        like: h.like, viewers: h.viewers, leaderboard: h.leaderboard && function (x) { h.leaderboard(x.leaderboard); }, 'rule-action': h.action,
        'stream-end': h.end })[m.type];
      if (fn) try { fn(m); } catch (e) { console.error(e); }
    }
    if (params.demo) { demo(dispatch); return; }
    var say = function (t) { if (h.status) h.status(t); };
    if (!params.user) { say('أضف ?u=USERNAME&k=KEY إلى الرابط — أو ?demo=1 للتجربة'); return; }
    var retry = 0, curWs = null;
    sendFn = function (o) { if (curWs && curWs.readyState === 1) { try { curWs.send(JSON.stringify(o)); return true; } catch (_) {} } return false; };
    (function open() {
      var ws = new WebSocket((location.protocol === 'https:' ? 'wss' : 'ws') + '://' + location.host + '/live?g=' + encodeURIComponent((location.pathname.match(/^\/games\/([a-z0-9-]+)\//) || [])[1] || '') + '&u=' + encodeURIComponent(params.user) + (params.key ? '&k=' + encodeURIComponent(params.key) : ''));
      curWs = ws; ws.onopen = function () { retry = 0; };
      ws.onmessage = function (e) { try { dispatch(JSON.parse(e.data)); } catch (_) {} };
      ws.onclose = function (e) {
        if (e.code >= 4400 && e.code < 4500) return;   // رفض نهائي: الرسالة وصلت عبر status
        setTimeout(open, Math.min(15000, 1000 + retry++ * 1500));
      };
    })();
  }
  var sendFn = function () { return false; };   // يُستبدل عند فتح اتصال البث
  window.TikPlay = { params: params, sleep: sleep, avatarEl: avatarEl, fit: fit, start: start, send: function (o) { return sendFn(o); } };
})();
