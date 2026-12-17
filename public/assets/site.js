/* مشترك بين كل صفحات المتجر: اللغة، الشريط العلوي، التذييل، طلبات API، كتالوج الألعاب، نافذة التجربة */
(function () {
  'use strict';
  const ls = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
  const LANGUAGES = {"ar":{"name":"العربية","dir":"rtl","translations":{"Games":"الألعاب","Pricing":"الأسعار","FAQ":"الأسئلة","My account":"حسابي","Log in":"دخول","Start free":"ابدأ مجاناً","Language":"اللغة","Log out":"خروج","Save":"حفظ","Settings":"الإعدادات","Game library":"مكتبة الألعاب","Try it live":"جرّب الآن","Coming soon":"قريباً","Account":"الحساب","Password":"كلمة المرور"}},"en":{"name":"English","dir":"ltr","translations":{}},"de":{"name":"Deutsch","dir":"ltr","translations":{"Games":"Spiele","Pricing":"Preise","FAQ":"FAQ","My account":"Mein Konto","Log in":"Anmelden","Start free":"Kostenlos starten","Language":"Sprache","Log out":"Abmelden","Save":"Speichern","Settings":"Einstellungen","Game library":"Spielebibliothek","Try it live":"Jetzt ausprobieren","Coming soon":"Demnächst","Account":"Konto","Password":"Passwort"}},"fr":{"name":"Français","dir":"ltr","translations":{"Games":"Jeux","Pricing":"Tarifs","FAQ":"FAQ","My account":"Mon compte","Log in":"Connexion","Start free":"Commencer gratuitement","Language":"Langue","Log out":"Déconnexion","Save":"Enregistrer","Settings":"Paramètres","Game library":"Bibliothèque de jeux","Try it live":"Essayer maintenant","Coming soon":"Bientôt","Account":"Compte","Password":"Mot de passe"}},"es":{"name":"Español","dir":"ltr","translations":{"Games":"Juegos","Pricing":"Precios","FAQ":"Preguntas frecuentes","My account":"Mi cuenta","Log in":"Iniciar sesión","Start free":"Empezar gratis","Language":"Idioma","Log out":"Cerrar sesión","Save":"Guardar","Settings":"Ajustes","Game library":"Biblioteca de juegos","Try it live":"Probar ahora","Coming soon":"Próximamente","Account":"Cuenta","Password":"Contraseña"}},"tr":{"name":"Türkçe","dir":"ltr","translations":{"Games":"Oyunlar","Pricing":"Fiyatlar","FAQ":"SSS","My account":"Hesabım","Log in":"Giriş yap","Start free":"Ücretsiz başla","Language":"Dil","Log out":"Çıkış yap","Save":"Kaydet","Settings":"Ayarlar","Game library":"Oyun kütüphanesi","Try it live":"Şimdi dene","Coming soon":"Yakında","Account":"Hesap","Password":"Şifre"}},"ru":{"name":"Русский","dir":"ltr","translations":{"Games":"Игры","Pricing":"Цены","FAQ":"Вопросы и ответы","My account":"Мой аккаунт","Log in":"Войти","Start free":"Начать бесплатно","Language":"Язык","Log out":"Выйти","Save":"Сохранить","Settings":"Настройки","Game library":"Библиотека игр","Try it live":"Попробовать","Coming soon":"Скоро","Account":"Аккаунт","Password":"Пароль"}},"pt":{"name":"Português","dir":"ltr","translations":{"Games":"Jogos","Pricing":"Preços","FAQ":"Perguntas frequentes","My account":"Minha conta","Log in":"Entrar","Start free":"Começar grátis","Language":"Idioma","Log out":"Sair","Save":"Salvar","Settings":"Configurações","Game library":"Biblioteca de jogos","Try it live":"Experimentar agora","Coming soon":"Em breve","Account":"Conta","Password":"Senha"}},"it":{"name":"Italiano","dir":"ltr","translations":{"Games":"Giochi","Pricing":"Prezzi","FAQ":"FAQ","My account":"Il mio account","Log in":"Accedi","Start free":"Inizia gratis","Language":"Lingua","Log out":"Esci","Save":"Salva","Settings":"Impostazioni","Game library":"Libreria giochi","Try it live":"Prova ora","Coming soon":"Prossimamente","Account":"Account","Password":"Password"}},"nl":{"name":"Nederlands","dir":"ltr","translations":{"Games":"Games","Pricing":"Prijzen","FAQ":"Veelgestelde vragen","My account":"Mijn account","Log in":"Inloggen","Start free":"Gratis beginnen","Language":"Taal","Log out":"Uitloggen","Save":"Opslaan","Settings":"Instellingen","Game library":"Spellenbibliotheek","Try it live":"Probeer nu","Coming soon":"Binnenkort","Account":"Account","Password":"Wachtwoord"}},"zh":{"name":"中文","dir":"ltr","translations":{"Games":"游戏","Pricing":"价格","FAQ":"常见问题","My account":"我的账户","Log in":"登录","Start free":"免费开始","Language":"语言","Log out":"退出","Save":"保存","Settings":"设置","Game library":"游戏库","Try it live":"立即体验","Coming soon":"即将推出","Account":"账户","Password":"密码"}},"ja":{"name":"日本語","dir":"ltr","translations":{"Games":"ゲーム","Pricing":"料金","FAQ":"よくある質問","My account":"マイアカウント","Log in":"ログイン","Start free":"無料で始める","Language":"言語","Log out":"ログアウト","Save":"保存","Settings":"設定","Game library":"ゲームライブラリ","Try it live":"今すぐ試す","Coming soon":"近日公開","Account":"アカウント","Password":"パスワード"}},"ko":{"name":"한국어","dir":"ltr","translations":{"Games":"게임","Pricing":"가격","FAQ":"자주 묻는 질문","My account":"내 계정","Log in":"로그인","Start free":"무료로 시작","Language":"언어","Log out":"로그아웃","Save":"저장","Settings":"설정","Game library":"게임 라이브러리","Try it live":"지금 체험","Coming soon":"출시 예정","Account":"계정","Password":"비밀번호"}},"hi":{"name":"हिन्दी","dir":"ltr","translations":{"Games":"गेम","Pricing":"कीमतें","FAQ":"सामान्य प्रश्न","My account":"मेरा खाता","Log in":"लॉग इन","Start free":"मुफ़्त शुरू करें","Language":"भाषा","Log out":"लॉग आउट","Save":"सहेजें","Settings":"सेटिंग्स","Game library":"गेम लाइब्रेरी","Try it live":"अभी आज़माएँ","Coming soon":"जल्द आ रहा है","Account":"खाता","Password":"पासवर्ड"}},"ur":{"name":"اردو","dir":"rtl","translations":{"Games":"گیمز","Pricing":"قیمتیں","FAQ":"اکثر پوچھے گئے سوالات","My account":"میرا اکاؤنٹ","Log in":"لاگ اِن","Start free":"مفت شروع کریں","Language":"زبان","Log out":"لاگ آؤٹ","Save":"محفوظ کریں","Settings":"ترتیبات","Game library":"گیم لائبریری","Try it live":"ابھی آزمائیں","Coming soon":"جلد آرہا ہے","Account":"اکاؤنٹ","Password":"پاس ورڈ"}},"fa":{"name":"فارسی","dir":"rtl","translations":{"Games":"بازی‌ها","Pricing":"قیمت‌ها","FAQ":"سؤالات متداول","My account":"حساب من","Log in":"ورود","Start free":"شروع رایگان","Language":"زبان","Log out":"خروج","Save":"ذخیره","Settings":"تنظیمات","Game library":"کتابخانه بازی","Try it live":"همین حالا امتحان کنید","Coming soon":"به‌زودی","Account":"حساب","Password":"گذرواژه"}},"id":{"name":"Bahasa Indonesia","dir":"ltr","translations":{"Games":"Game","Pricing":"Harga","FAQ":"FAQ","My account":"Akun saya","Log in":"Masuk","Start free":"Mulai gratis","Language":"Bahasa","Log out":"Keluar","Save":"Simpan","Settings":"Pengaturan","Game library":"Perpustakaan game","Try it live":"Coba sekarang","Coming soon":"Segera hadir","Account":"Akun","Password":"Kata sandi"}},"bn":{"name":"বাংলা","dir":"ltr","translations":{"Games":"গেম","Pricing":"মূল্য","FAQ":"সাধারণ প্রশ্ন","My account":"আমার অ্যাকাউন্ট","Log in":"লগ ইন","Start free":"বিনামূল্যে শুরু","Language":"ভাষা","Log out":"লগ আউট","Save":"সংরক্ষণ","Settings":"সেটিংস","Game library":"গেম লাইব্রেরি","Try it live":"এখনই চেষ্টা করুন","Coming soon":"শীঘ্রই আসছে","Account":"অ্যাকাউন্ট","Password":"পাসওয়ার্ড"}},"pl":{"name":"Polski","dir":"ltr","translations":{"Games":"Gry","Pricing":"Cennik","FAQ":"FAQ","My account":"Moje konto","Log in":"Zaloguj się","Start free":"Zacznij za darmo","Language":"Język","Log out":"Wyloguj","Save":"Zapisz","Settings":"Ustawienia","Game library":"Biblioteka gier","Try it live":"Wypróbuj teraz","Coming soon":"Wkrótce","Account":"Konto","Password":"Hasło"}},"uk":{"name":"Українська","dir":"ltr","translations":{"Games":"Ігри","Pricing":"Ціни","FAQ":"Поширені запитання","My account":"Мій обліковий запис","Log in":"Увійти","Start free":"Почати безкоштовно","Language":"Мова","Log out":"Вийти","Save":"Зберегти","Settings":"Налаштування","Game library":"Бібліотека ігор","Try it live":"Спробувати зараз","Coming soon":"Незабаром","Account":"Обліковий запис","Password":"Пароль"}},"el":{"name":"Ελληνικά","dir":"ltr","translations":{"Games":"Παιχνίδια","Pricing":"Τιμές","FAQ":"Συχνές ερωτήσεις","My account":"Ο λογαριασμός μου","Log in":"Σύνδεση","Start free":"Δωρεάν έναρξη","Language":"Γλώσσα","Log out":"Αποσύνδεση","Save":"Αποθήκευση","Settings":"Ρυθμίσεις","Game library":"Βιβλιοθήκη παιχνιδιών","Try it live":"Δοκιμή τώρα","Coming soon":"Σύντομα","Account":"Λογαριασμός","Password":"Κωδικός"}},"he":{"name":"עברית","dir":"rtl","translations":{"Games":"משחקים","Pricing":"מחירים","FAQ":"שאלות נפוצות","My account":"החשבון שלי","Log in":"התחברות","Start free":"התחלה בחינם","Language":"שפה","Log out":"התנתקות","Save":"שמירה","Settings":"הגדרות","Game library":"ספריית משחקים","Try it live":"נסה עכשיו","Coming soon":"בקרוב","Account":"חשבון","Password":"סיסמה"}},"ro":{"name":"Română","dir":"ltr","translations":{"Games":"Jocuri","Pricing":"Prețuri","FAQ":"Întrebări frecvente","My account":"Contul meu","Log in":"Autentificare","Start free":"Începe gratuit","Language":"Limbă","Log out":"Deconectare","Save":"Salvează","Settings":"Setări","Game library":"Biblioteca de jocuri","Try it live":"Încearcă acum","Coming soon":"În curând","Account":"Cont","Password":"Parolă"}},"sv":{"name":"Svenska","dir":"ltr","translations":{"Games":"Spel","Pricing":"Priser","FAQ":"Vanliga frågor","My account":"Mitt konto","Log in":"Logga in","Start free":"Börja gratis","Language":"Språk","Log out":"Logga ut","Save":"Spara","Settings":"Inställningar","Game library":"Spelbibliotek","Try it live":"Prova nu","Coming soon":"Kommer snart","Account":"Konto","Password":"Lösenord"}},"th":{"name":"ไทย","dir":"ltr","translations":{"Games":"เกม","Pricing":"ราคา","FAQ":"คำถามที่พบบ่อย","My account":"บัญชีของฉัน","Log in":"เข้าสู่ระบบ","Start free":"เริ่มใช้ฟรี","Language":"ภาษา","Log out":"ออกจากระบบ","Save":"บันทึก","Settings":"การตั้งค่า","Game library":"คลังเกม","Try it live":"ลองเลย","Coming soon":"เร็ว ๆ นี้","Account":"บัญชี","Password":"รหัสผ่าน"}}};
  const supported = Object.keys(LANGUAGES);
  const browserLang = (navigator.language || 'en').split('-')[0];
  let lang = supported.includes(ls.get('tp_lang')) ? ls.get('tp_lang') : (supported.includes(browserLang) ? browserLang : 'en');
  const listeners = [];
  const t = (ar, en) => { const dict = LANGUAGES[lang].translations; return dict[en] || (lang === 'ar' ? ar : en); };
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
  const dateStr = ms => new Date(ms).toLocaleDateString(lang, { year: 'numeric', month: 'long', day: 'numeric' });
  function toast(msg) { const d = el('div', 'toast', msg); document.body.appendChild(d); setTimeout(() => d.remove(), 2600); }

  /* ---------- Internationalization ---------- */
  function applyLang() {
    const locale = LANGUAGES[lang] || LANGUAGES.en;
    const h = document.documentElement;
    h.lang = lang;
    h.dir = locale.dir;
    document.querySelectorAll('[data-ar]').forEach(e => {
      const en = e.dataset.en;
      const ar = e.dataset.ar;
      const value = locale.translations[en] || (lang === 'ar' ? ar : en);
      if (value != null) e.textContent = value;
    });
    document.querySelectorAll('[data-ar-ph]').forEach(e => {
      const en = e.dataset.enPh;
      e.placeholder = locale.translations[en] || e.dataset[lang + 'Ph'] || (lang === 'ar' ? e.dataset.arPh : en) || '';
    });
    const title = document.documentElement.dataset[lang + 'Title'];
    if (title) document.title = title;
    renderChrome();
    listeners.forEach(fn => { try { fn(); } catch (error) { console.error(error); } });
  }
  function setLang(next) {
    if (!supported.includes(next)) return;
    lang = next;
    ls.set('tp_lang', next);
    applyLang();
  }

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
      const picker = el('select', 'btn ghost sm'); picker.setAttribute('aria-label', t('اللغة','Language')); picker.style.maxWidth = '150px'; picker.style.padding = '8px 10px';
      supported.forEach(code => { const o = el('option', '', LANGUAGES[code].name); o.value = code; o.selected = code === lang; picker.appendChild(o); });
      picker.onchange = () => setLang(picker.value); acts.appendChild(picker);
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
    const b = el('div', 'gbody'); b.appendChild(el('h3', '', (g.title[lang] || g.title.en || g.title.ar || ''))); b.appendChild(el('p', '', (g.desc[lang] || g.desc.en || g.desc.ar || '')));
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
  window.TPSite = { t, api, me, money, dateStr, toast, el, $, games, gameCard, openDemo, lang: () => lang, setLang, languages: LANGUAGES, onLang: f => listeners.push(f), ls,
    refreshChrome: async () => { user = await me(); renderChrome(); } };
  document.addEventListener('DOMContentLoaded', async () => {
    applyLang();
    user = await me(); renderChrome();
    if (location.hash) { const e = document.getElementById(location.hash.slice(1)); if (e) e.scrollIntoView(); }
  });
})();
