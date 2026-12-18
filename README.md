# TikPlay

العب مع جمهورك، مباشرة. متجر وخدمة ألعاب تفاعلية لبثوث TikTok LIVE: صفحة بيع، كتالوج ألعاب بتجربة حية، حسابات واشتراكات (Stripe)، روابط ألعاب خاصة بكل عميل، قواعد تفاعل لكل عميل، ولوحة إدارة. الألعاب تُضاف لاحقاً بمجلد واحد لكل لعبة.

الموقع المنشور: https://tikplay-cloud-f730.onrender.com

## التشغيل محلياً
```bash
npm install
cp .env.example .env
npm run dev          # FAKE=1: أحداث وهمية، ثم افتح http://localhost:3000
```
- `/` الرئيسية · `/games` الكتالوج · `/signup` حساب جديد · `/account` حساب العميل · `/admin` الإدارة (`?k=مفتاح_المشرف`)
- المتطلبات: Node.js 20+.

## النشر على Render
1. ارفع المشروع إلى GitHub (ملف `.gitignore` يمنع رفع `.env` و`data/` و`node_modules/`).
2. في Render: **New ← Blueprint** واختر المستودع (يقرأ `render.yaml`)، أو أنشئ Web Service يدوياً: Build `npm ci --omit=dev`، Start `npm start`، Health check `/health`.
3. **التخزين الدائم:** أنشئ قاعدة Postgres في Render (الخطة المجانية تنتهي بعد 30 يوماً، فللإنتاج خطة مدفوعة) وضع **Internal Database URL** في المتغير `DATABASE_URL`. الخادم ينشئ جدول `tp_kv` بنفسه ويحفظ فيه الحسابات والجلسات والقواعد. بدون `DATABASE_URL` يُستخدم مجلد `data/` المحلي وتضيع بياناته عند كل نشر على Render (بديل: Disk مدفوع مربوط بـ `/opt/render/project/src/data`).
4. اضبط المتغيرات (انظر `.env.production.example`): `PUBLIC_URL=https://tikplay-cloud-f730.onrender.com`، `COOKIE_SECURE=1`، `TRUST_PROXY=1`، `FAKE=0`، `DEV_BILLING=0`، `ACCESS_KEYS` (مفتاح طويل)، `ADMIN_EMAILS` (بريدك)، `SUPPORT_EMAIL`، ومفاتيح Stripe.
5. تحقق: `/health` يردّ `ok:true`، ثم سجّل ببريد المشرف وافتح `/admin`.

> **لا تنشر هذا المشروع على Cloudflare Workers/Pages**: يحتاج خادم Node دائماً. والنشر الثابت يكشف ملفات المستودع كلها للعموم.

حمايات الإنتاج المضمّنة: إن كان `PUBLIC_URL` يبدأ بـ https ولم يُضبط `ACCESS_KEYS` يُغلَق الوصول المفتوح تلقائياً، و`DEV_BILLING` يُتجاهل (لا اشتراكات مجانية وهمية).

## كيف يعمل
1. العميل يسجّل ويحصل على **تجربة مجانية** بكل الألعاب (`TRIAL_DAYS`، الافتراضي 7 أيام). بعدها ينتقل تلقائياً إلى **الخطة المجانية الدائمة**: الألعاب التي فيها `"free": true` في `game.json` تبقى تعمل على البث المباشر، وباقي الألعاب تتطلب اشتراكاً. لإلغاء الخطة المجانية ضع `FREE_PLAN=0`.
2. يربط اسم TikTok في صفحة حسابه، فيحصل على رابط لكل لعبة: `/games/<id>/?u=USERNAME&k=مفتاحه`.
3. يفتح الرابط على موبايله («📱 افتح على التليفون») ثم يبدأ بث تيك توك بخيار Mobile gaming. الخادم يسمح بالاتصال بالبث فقط لصاحب المفتاح **ولغرفته هو** وباشتراك فعّال (أو تجربة)، ويقطع الاتصال عند الانتهاء.
4. من صفحة الحساب يعدّل **قواعد التفاعل الخاصة ببثّه** (إعلان/نقاط/مؤثر عند هدية أو تعليق أو متابعة). إن لم يعدّل تُطبَّق القواعد الافتراضية التي يحرّرها المشرف.
5. التجارب `?demo=1` مفتوحة للجميع وتعمل بأحداث محلية بلا خادم، وهي واجهة البيع.

## الألعاب والأدوات الحالية
| اللعبة | الخطة | الإعدادات من الرابط |
|---|---|---|
| مطر القلوب `heart-rain` | مجانية | — |
| شريط الأهداف `goal-bar` | مجانية | `goal` `type=gifts\|likes\|follows` `title` `lang` |
| مؤقت Subathon `subathon-timer` | مدفوعة | `start` (دقائق) `gift` `follow` `share` (ثواني) `reset=1` |
| عجلة الحظ `spin-wheel` | مدفوعة | `opts=أ,ب,ج` `min` `word` |
| مسابقة التعليقات `comment-quiz` | مدفوعة | `time` `pts` `lang` |
| استوديو الطابعة / طابعة الجمر | مدفوعة | — |

## الدفع (Stripe)
- محلياً بلا مفاتيح Stripe و`DEV_BILLING=1`: **محاكاة** تُفعّل الحساب بلا دفع حقيقي.
- الإنتاج: أنشئ في Stripe منتجاً بسعرين (شهري وسنوي) وضع `STRIPE_PRICE_MONTHLY/YEARLY` و`STRIPE_SECRET_KEY`. أضف Webhook على `https://tikplay-cloud-f730.onrender.com/billing/webhook` للأحداث: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`، وضع سرّه في `STRIPE_WEBHOOK_SECRET`. فعّل Customer Portal من لوحة Stripe.
- بيانات البطاقة لا تمر بخادمك (Stripe Checkout المستضاف). الأسعار في `.env` يجب أن تطابق أسعار Stripe.

## كلمة المرور المنسية
لا يوجد إرسال بريد بعد. المشرف يفتح `/admin` ← العملاء ← يكتب بريد العميل ← **كلمة مرور مؤقتة**، ثم يرسلها للعميل ليغيّرها من صفحة حسابه.

## إضافة لعبة جديدة
```bash
npm run new-game -- my-game "اسم اللعبة" "Game name"
```
ينسخ `games/_template` إلى `games/my-game/` (`game.json` و`index.html`). عدّل `index.html` واستخدم SDK:
```html
<script src="/sdk/tikplay.js"></script>
<script>TikPlay.start({ chat: e => {}, gift: e => {}, follow: e => {}, like: e => {}, leaderboard: rows => {}, action: a => {} })</script>
```
- جرّبها: `http://localhost:3000/games/my-game/?demo=1` — تظهر في الكتالوج تلقائياً.
- `status: "soon"` في `game.json` يعرضها كـ«قريباً». شارة «جديد» تظهر 21 يوماً من `addedAt`.
- استخدم `textContent` دائماً لنصوص المشاهدين (لا `innerHTML`).
- أحداث SDK: `chat gift follow share like viewers leaderboard action hello status end any`.

## الهوية البصرية
- الاسم: **TikPlay** · الشعار: `public/assets/logo.svg` (مثلث تشغيل + شرارة) · favicon: `favicon.svg` · صورة المشاركة: `og.png`.
- الألوان: حبر `#0a0e1a`، نعناعي `#2ee6a6` → أزرق `#4aa8ff`، عنبري `#ffb020` للتمييز. الخط: Tajawal (محلي، رخصة OFL).
- كل الألوان متغيرات في أول `public/assets/site.css`، وتغيير الاسم/النصوص من `data-ar` / `data-en` في صفحات `public/`.

## الهيكل
```
server.js        خادم الأحداث وغرف TikTok والقواعد والنقاط
lib/users.js     مستخدمون، جلسات، صلاحيات، تحديد الهوية
lib/billing.js   Stripe Checkout/Portal/Webhook
lib/games.js     كتالوج الألعاب من games/*/game.json
lib/site.js      الصفحات والملفات الثابتة وواجهات الحساب
public/          صفحات المتجر + assets (css, fonts, logo) + sdk
games/           الألعاب (ember-printer, heart-rain, ...)
data/            users/sessions/scores/rules/room-rules (JSON) — خذ نسخة احتياطية منه
render.yaml      نشر Render
```

## الصلاحيات
| الواجهة | من يصل |
|---|---|
| صفحات المتجر، `/api/games`, `/api/config`, `?demo=1` | الجميع |
| `/live` (WebSocket)، `/api/leaderboard`, `/api/connect`, `/api/room-rules` | مشرف، أو عميل بمفتاحه/جلسته ولغرفته فقط وباشتراك فعّال |
| `/api/state`, `/api/rules`, `/api/admin/*` | المشرف فقط (`ACCESS_KEYS` أو حساب في `ADMIN_EMAILS`) |

## حدود معروفة
- التخزين ملفات JSON تناسب مئات العملاء؛ للتوسع انقل `data/` إلى قاعدة بيانات.
- ربط اسم TikTok بالحساب لا يتحقق من ملكية الحساب على TikTok.
- لا تأكيد بريد إلكتروني ولا إعادة تعيين كلمة مرور تلقائية (تحتاج خدمة بريد).
- `tiktok-live-connector` مكتبة طرف ثالث قد تتعطل مع تحديثات المنصة؛ راقب `/health`.
- TikPlay مستقل وغير تابع لـ TikTok. صفحة `/legal` نص أساسي؛ راجعه مع مختص قانوني قبل الإطلاق التجاري.
