/* مشترك بين كل صفحات المتجر: اللغة، الشريط العلوي، التذييل، طلبات API، كتالوج الألعاب، نافذة التجربة */
(function () {
  'use strict';
  const ls = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
  let lang = ls.get('tp_lang') === 'en' ? 'en' : 'ar';
  const listeners = [];
  const t = (ar, en) => lang === 'ar' ? ar : en;
  const $ = (s, r) => (r || document).querySelector(s);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  async function api(path, opt = {}) {
    const o = { credentials: 'same-origin', ...opt, headers: { ...(opt.body ? { 'content-type': 'application/json' } : {}), ...(opt.headers || {}) } };
    if (opt.body && typeof opt.body !== 'string') o.body = JSON.stringify(opt.body);
    const r = await fetch(path, o), j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
    return j;
  }
  let mePromise = null;
  const me = (force) => (!mePromise || force) ? (mePromise = api('/auth/me').then(j => j.user).catch(() => null)) : mePromise;
  const money = (n, cur) => new Intl.NumberFormat('en-US', { style: 'currency', currency: cur || 'USD', maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
  const dateStr = ms => new Date(ms).toLocaleDateString(lang === 'ar' ? 'ar' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric' });
  function toast(msg) { const d = el('div', 'toast', msg); document.body.appendChild(d); setTimeout(() => d.remove(), 2600); }

  /* ---------- اللغة ---------- */
  function applyLang() {
    const h = document.documentElement; h.lang = lang; h.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.querySelectorAll('[data-ar]').forEach(e => { const v = e.dataset[lang]; if (v != null) e.textContent = v; });
    document.querySelectorAll('[data-ar-ph]').forEach(e => { e.placeholder = e.dataset[lang + 'Ph'] || ''; });
    const ti = document.documentElement.dataset[lang + 'Title']; if (ti) document.title = ti;
    renderChrome(); listeners.forEach(f => { try { f(); } catch (e) { console.error(e); } });
  }
  function setLang(l) { lang = l; ls.set('tp_lang', l); applyLang(); }

  /* ---------- الشريط والتذييل ---------- */
  let user = undefined;
  function renderChrome() {
    const nav = $('#nav'); if (nav) {
      const path = location.pathname;
      const link = (href, ar, en) => { const a = el('a', path === href ? 'on' : '', t(ar, en)); a.href = href; return a; };
      nav.textContent = '';
      const wrap = el('div', 'wrap');
      const brand = el('a', 'brand'); brand.href = '/'; const i = el('img'); i.src = '/assets/logo.svg'; i.alt = ''; const bw = el('b', '', 'Tik'); bw.appendChild(el('span', '', 'Play')); brand.append(i, bw);
      const links = el('nav'); links.append(link('/games', 'الألعاب', 'Games'), link('/#pricing', 'الأسعار', 'Pricing'), link('/#faq', 'الأسئلة', 'FAQ'));
      const acts = el('div', 'acts');
      const lb = el('button', 'btn ghost sm', lang === 'ar' ? 'EN' : 'عربي'); lb.onclick = () => setLang(lang === 'ar' ? 'en' : 'ar');
      acts.appendChild(lb);
      if (user) { const a = el('a', 'btn sm', t('حسابي', 'My account')); a.href = '/account'; acts.appendChild(a); }
      else if (user === null) {
        const a = el('a', 'btn ghost sm', t('دخول', 'Log in')); a.href = '/login';
        const b = el('a', 'btn sm', t('ابدأ مجاناً', 'Start free')); b.href = '/signup'; acts.append(a, b);
      }
      wrap.append(brand, links, el('div', 'sp'), acts); nav.appendChild(wrap);
    }
    const foot = $('#foot'); if (foot) {
      foot.textContent = '';
      const w = el('div', 'wrap'), b = el('div'); b.append(el('b', '', 'TikPlay'), el('div', '', t('العب مع جمهورك، مباشرة.', 'Play with your audience, live.')));
      const n = el('nav');
      [['/games', 'الألعاب', 'Games'], ['/#pricing', 'الأسعار', 'Pricing'], ['/legal#terms', 'الشروط', 'Terms'], ['/legal#privacy', 'الخصوصية', 'Privacy'], ['/legal#refunds', 'الاسترجاع', 'Refunds']]
        .forEach(([h, a, e]) => { const x = el('a', '', t(a, e)); x.href = h; n.appendChild(x); });
      const lg = el('div', 'legal', t('TikPlay مشروع مستقل وغير تابع لـ TikTok أو مدعوم منها. TikTok علامة تجارية لأصحابها.', 'TikPlay is an independent product and is not affiliated with or endorsed by TikTok. TikTok is a trademark of its owners.'));
      w.append(b, n, lg); foot.appendChild(w);
    }
  }

  /* ---------- كتالوج الألعاب ---------- */
  let gamesCache = null;
  const games = () => gamesCache || (gamesCache = api('/api/games').then(j => j.games).catch(() => []));
  function gameCard(g) {
    const c = el('article', 'gcard' + (g.status === 'soon' ? ' soon' : ''));
    const th = el('div', 'gthumb'); th.style.background = `linear-gradient(135deg,${g.colors[0]},${g.colors[1]})`; th.appendChild(el('span', '', g.emoji));
    if (g.isNew) th.appendChild(el('div', 'badge new', t('جديد', 'NEW'))); else if (g.status === 'soon') th.appendChild(el('div', 'badge', t('قريباً', 'SOON')));
    const b = el('div', 'gbody'); b.appendChild(el('h3', '', g.title[lang])); b.appendChild(el('p', '', g.desc[lang]));
    if (g.tags.length) { const tg = el('div', 'tags'); g.tags.forEach(x => tg.appendChild(el('span', '', x))); b.appendChild(tg); }
    if (g.status === 'live') { const btn = el('button', 'btn sm', '▶ ' + t('جرّب الآن', 'Try it live')); btn.onclick = () => openDemo(g); b.appendChild(btn); }
    else { const btn = el('button', 'btn ghost sm', t('قريباً', 'Coming soon')); btn.disabled = true; b.appendChild(btn); }
    c.append(th, b); return c;
  }
  function openDemo(g) {
    let m = $('#demoModal');
    if (!m) {
      m = el('div', 'modal'); m.id = 'demoModal';
      m.innerHTML = '<div class="box"><div class="top"><b id="dmT"></b><button class="btn ghost sm" id="dmX">✕</button></div><div class="phone"><span class="tag">DEMO</span><iframe id="dmF" title="demo"></iframe></div><a class="btn block" id="dmC" href="/signup"></a></div>';
      document.body.appendChild(m);
      const close = () => { m.classList.remove('open'); $('#dmF').src = 'about:blank'; };
      $('#dmX', m).onclick = close; m.onclick = e => { if (e.target === m) close(); }; addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    }
    $('#dmT', m).textContent = g.title[lang]; $('#dmC', m).textContent = t('استخدمها في بثك', 'Use it in your stream');
    $('#dmF', m).src = g.demoUrl; m.classList.add('open');
  }

  /* ---------- تشغيل ---------- */
  window.TPSite = { t, api, me, money, dateStr, toast, el, $, games, gameCard, openDemo, lang: () => lang, setLang, onLang: f => listeners.push(f), ls,
    refreshChrome: async () => { user = await me(); renderChrome(); } };
  document.addEventListener('DOMContentLoaded', async () => {
    applyLang();
    user = await me(); renderChrome();
    if (location.hash) { const e = document.getElementById(location.hash.slice(1)); if (e) e.scrollIntoView(); }
  });
})();
