# GutPlay على Roblox: بنات ضد شباب (نسخة تجريبية)

الفكرة: سيرفر GutPlay يستقبل تعليقات وهدايا TikTok LIVE، ولعبة Roblox تسحبها كل ثانية ونصف من `GET /api/rbx/poll` وتحرّك اللعبة.
البث يبقى مشاركة شاشة (Mobile gaming)، لكن اللعبة صارت داخل Roblox.

## الإعداد
1. افتح **Roblox Studio** وأنشئ مشروعاً فارغاً (Baseplate).
2. **Home > Game Settings > Security** فعّل **Allow HTTP Requests**.
3. ارفع صورتي الشخصيتين PNG بخلفية شفافة من **create.roblox.com > Creations > Decals** وانسخ الرقم، واكتبه هكذا: `rbxassetid://الرقم` في `GIRL_IMAGE` و`BOY_IMAGE`. (إن تركتهما فارغتين تظهر إيموجي 👧👦.)
4. ضع `GirlsVsBoys_Server.lua` كـ **Script** في `ServerScriptService`.
5. ضع `Camera_Client.lua` كـ **LocalScript** في `StarterPlayer > StarterPlayerScripts`.
6. عدّل `CONFIG` في أعلى السكربت:
   - `TIKTOK_USER`: حسابك بدون @
   - `ACCESS_KEY`: مفتاح الوصول من صفحة حسابك على GutPlay
7. جرّب أولاً بـ `DEMO = true` (أحداث وهمية)، ثم اجعلها `false` للبث الحقيقي.

## ملاحظات
- أول سحب يتجاهل الأحداث القديمة ويبدأ من لحظة التشغيل.
- يجب أن يكون الاشتراك أو فترة التجربة فعّالة، وإلا يرفض السيرفر (401).
- النص الإنجليزي افتراضي لأن دعم العربية في خطوط Roblox قد يختلف؛ جرّب بنفسك.
- لم تُجرَّب هذه السكربتات داخل Roblox Studio من قبل كاتبها (فُحص بناء الجملة فقط).
