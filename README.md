# قطفة · Qatfa

اقتطف اللحظة التي تريدها من أي فيديو يوتيوب.

موقع عربي (RTL) مجاني بالكامل لتنزيل فيديوهات يوتيوب أو قصّ مقطع محدد منها
وتحويله إلى MP4 أو MP3 — بسرعة، وبدون تسجيل، وبدون علامات مائية.

**الموقع المباشر:** <https://qatfa-production.up.railway.app> — يعمل على مدار الساعة بدون تسجيل.

## المزايا

- قصّ مقطع بالثانية عبر الخط الزمني أو إدخال الوقت يدوياً.
- جودات تصل إلى 4K (حسب الفيديو الأصلي) مع اختيار MP4.
- استخراج الصوت MP3 بجودة 320 أو M4A.
- تنزيل عدة مقاطع وعدة روابط في دفعة واحدة مع طابور وتقدّم مباشر (SSE).
- قصّ سريع يعتمد على `--download-sections` (تنزيل الجزء المطلوب فقط).
- مكتبة خاصة لكل متصفح، مفضّلة، وإعادة إنشاء أي عنصر.
- بحث داخل يوتيوب، واقتراحات روابط.
- واجهة داكنة/فاتحة، أربع لوحات ألوان، خط Noto Sans Arabic مستضاف ذاتياً.
- PWA قابلة للتثبيت على الجوال والحاسوب.
- حذف تلقائي للملفات بعد انتهاء مدة الاحتفاظ، وحصص لكل متصفح وللخادم كاملاً.

## التقنية

| الطبقة | الاختيار |
| --- | --- |
| الخادم | Node.js 22+ / Express 5 (ESM) |
| الواجهة | React 19 + TypeScript + Vite 7، CSS مخصص |
| التنزيل | yt-dlp + ffmpeg |
| PO tokens | bgutil-ytdlp-pot-provider (اختياري لكنه موصى به على الاستضافات السحابية) |
| الهوية | كوكي مجهول لكل متصفح (بدون حساب) |
| التخزين | نظام ملفات محلي + مجلد بيانات `QATFA_DATA` |

## التشغيل محلياً

المتطلبات: Node.js 22+، و`yt-dlp` و`ffmpeg` على `PATH`.

```bash
npm install
npm run build
QATFA_DATA=./.data NODE_ENV=production node server/index.js
# http://127.0.0.1:8787
```

للتطوير مع إعادة التحميل:

```bash
npm run dev
```

## النشر عبر Docker

```bash
docker build -t qatfa .
docker run -p 8080:8080 \
  -e QATFA_DATA=/data \
  -v qatfa-data:/data \
  qatfa
```

الصورة تثبّت `yt-dlp` و`ffmpeg` وتشغّل مزوّد PO tokens تلقائياً على
`127.0.0.1:4416`.

## النشر على Railway

1. أنشئ مشروعاً جديداً وخدمة من هذا المستودع (Dockerfile).
2. أضف Volume واربطه بالمسار `/data`.
3. أضف المتغيرات التالية:

```env
NODE_ENV=production
QATFA_DATA=/data
QATFA_HOST=0.0.0.0
QATFA_RETENTION_MS=3600000
QATFA_OWNER_BYTES=209715200
QATFA_TOTAL_BYTES=440401920
QATFA_MAX_CONCURRENT=2
QATFA_MAX_CONCURRENT_PER_OWNER=2
QATFA_FRAGMENTS=4
QATFA_MAX_CLIP_SECONDS=1800
QATFA_MAX_FILE_MB=350
QATFA_DAILY_JOBS=80
QATFA_HOURLY_JOBS=30
```

4. افتح الدومين العام. مسار الصحة هو `/api/health`.

## المتغيرات

| المتغير | الافتراضي | الوصف |
| --- | --- | --- |
| `PORT` | `8787` | منفذ HTTP |
| `QATFA_HOST` | `0.0.0.0` في الإنتاج | واجهة الاستماع |
| `QATFA_DATA` | `/data` في الإنتاج | مجلد البيانات والملفات |
| `QATFA_CLIENTS` | `web;default;web_embedded;android_vr;ios;android` | ترتيب `player_client` مفصولاً بـ `;` |
| `QATFA_WARP` | `1` | تفعيل Cloudflare WARP تلقائياً لتمرير yt-dlp عبر عنوان IP نظيف |
| `QATFA_JS_RUNTIMES` | `node` | محرك JavaScript لتشغيل سكربت مشغّل يوتيوب (يفتح كامل سلم الجودات) |
| `QATFA_POT` | `1` | تفعيل رموز PO عبر مزوّد bgutil (يفتح الجودات العالية ويتجاوز طلب التحقق) |
| `QATFA_IMPERSONATE` | — | محاكاة متصفح (`chrome`). **لا تفعّلها مع رموز PO**: تُبطل الربط وتعيد حجب «تحقق أنك لست روبوت» |
| `QATFA_COOKIES` | — | مسار ملف كوكيز يوتيوب، أو محتواه بترميز base64 (اختياري) |
| `QATFA_PROXY` | — | بروكسي خارجي لـ yt-dlp؛ عند ضبطه يُلغى WARP التلقائي |
| `QATFA_IPV6` | — | `1` لتفعيل `--force-ipv6` |
| `QATFA_FRAGMENTS` | `8` | أجزاء التنزيل المتوازية (1–16) |
| `QATFA_MAX_CONCURRENT` | `4` | أقصى مهام متزامنة على الخادم |
| `QATFA_MAX_CONCURRENT_PER_OWNER` | `3` | أقصى مهام متزامنة لكل متصفح |
| `QATFA_MAX_CLIP_SECONDS` | `3600` | أقصى طول مقطع |
| `QATFA_MAX_FILE_MB` | `3000` | أقصى حجم ملف نهائي |
| `QATFA_RETENTION_MS` | `7200000` | مدة بقاء الملفات |
| `QATFA_OWNER_BYTES` | `1258291200` | حصة كل متصفح |
| `QATFA_TOTAL_BYTES` | `6291456000` | الحصة الكلية للقرص |
| `QATFA_DAILY_JOBS` | `120` | مهام لكل متصفح يومياً |
| `QATFA_HOURLY_JOBS` | `40` | مهام لكل IP في الساعة |

> ملاحظة: يوتيوب يقيّد أحياناً عناوين مراكز البيانات ويعرض جودة 360p فقط أو يطلب تسجيل الدخول. المشروع يفتح كامل الجودات عبر ثلاثة أشياء معاً: محرك JavaScript (`QATFA_JS_RUNTIMES`) ومزوّد رموز PO (`QATFA_POT`) وترتيب `player_client` المناسب.
>
> - **لا تفعّل `QATFA_IMPERSONATE`** مع رموز PO؛ محاكاة المتصفح تُبطل ربط الرمز بالفيديو فيعود الحجب.
> - **تحقّق من الفيديو قبل الحكم على الجودة**: بعض الفيديوهات أقصى ما لديها 1080p أو 480p فعلاً.
> - Cloudflare WARP مفيد على بعض المضيفين فقط؛ يوتيوب يجمّد طلبات بعض عناوين Cloudflare (تظهر كـ `Read timed out`). عند حدوث ذلك أبقِ `QATFA_WARP=0` واستخدم بروكسي خاصاً عبر `QATFA_PROXY`.
> - أقوى حل عند الحجب المتكرر هو كوكيز حساب يوتيوب (الأسفل).

### الكوكيز (الحل الأقوى للحجب)

1. صدّر كوكيز `youtube.com` من متصفحك بإضافة مثل *Get cookies.txt LOCALLY* بصيغة Netscape.
2. تحقّق من الملف ثم حوّله إلى قيمة واحدة:
   ```bash
   node scripts/check-cookies.mjs cookies.txt
   node scripts/cookies-to-base64.mjs cookies.txt
   ```
3. أضِف الناتج إلى Railway باسم `QATFA_COOKIES` ثم أعد النشر.

> استخدم حساباً مخصّصاً للموقع لا حسابك الشخصي، فالكوكيز تمنح الخادم صلاحية الحساب.

## واجهات API

| المسار | الوصف |
| --- | --- |
| `GET /api/health` | حالة الخادم |
| `GET /api/config` | الإعدادات العامة والحدود |
| `POST /api/resolve` | قراءة بيانات فيديو وجوداته |
| `POST /api/search` | بحث يوتيوب |
| `GET/POST /api/jobs` | طابور التنزيل وإنشاء مهام |
| `GET /api/jobs/events` | تقدّم مباشر عبر SSE |
| `GET /api/library` | ملفات المتصفح |
| `GET /api/library/:id/file` | بث الملف (يدعم Range) |
| `GET /api/library/:id/download` | تنزيل الملف |
| `GET /api/thumb?u=` | وسيط صور مصغّرة موثوق |

## ملاحظات

- حمّل فقط المحتوى الذي تملك حقوقه أو المصرّح لك بتنزيله.
- بعض الفيديوهات قد تتطلب كوكيز أو مزوّد PO tokens حسب شبكة الخادم.
- الحصص الافتراضية في الإنتاج مضبوطة لقرص 500 م.ب؛ ارفعها إذا كبّرت التخزين.

## الرخصة

MIT
