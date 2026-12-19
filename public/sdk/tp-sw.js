/* TikPlay service worker — شرط تثبيت اللعبة كتطبيق (أيقونة على الشاشة الرئيسية بملء الشاشة).
 * عمداً لا يخزّن شيئاً: كل الطلبات تذهب للشبكة كما هي، حتى لا تظهر نسخة قديمة من اللعبة أثناء البث. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.mode !== 'navigate') return;       // غير التنقل: يتولاه المتصفح مباشرة
  e.respondWith(fetch(e.request).catch(() => new Response('لا يوجد اتصال بالإنترنت. أعد المحاولة.', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } })));
});
