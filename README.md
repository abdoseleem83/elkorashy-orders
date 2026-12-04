# القرشي — طلبات الموزعين

تطبيق ويب PWA بصفحة واحدة لطلبات أبواب وشبابيك الـ UPVC. من غير build ولا npm ولا framework.

التطبيق: https://abdoseleem83.github.io/elkorashy-orders/

## الملفات

| الملف | الوصف |
|---|---|
| `index.html` | التطبيق كله (HTML + CSS + JS) |
| `sw.js` | Service Worker للكاش أوفلاين |
| `manifest.json` + `icon-*.png` + `logo.jpg` | إعدادات الـ PWA والصور |
| `data/` | أسامي الأصناف الاحتياطية وصور الأشكال |
| `img/` | صور التطبيق |
| `vendor/` | المكتبات محلية (html2canvas, jspdf, exceljs) |
| `apps_script.gs` | الباك إند، نسخة مرجعية. النشر الحقيقي من محرر Apps Script |
| `tests/` | اختبارات Playwright |

## النشر

ارفع الملفات على الفرع الرئيسي، وGitHub Pages بينشر لوحده.

رقم النسخة لازم يتغير في `index.html` (`APP_BUILD`) و`sw.js` (`CACHE_VERSION`). الباك إند له `APP_VERSION` منفصل في `apps_script.gs`.

## الأسرار

المستودع عام. مفيش أي PIN أو مفتاح هنا. الأسرار كلها في Script Properties جوه محرر Apps Script.

## الاختبارات

```bash
python3 -m http.server 8099      # في تيرمينال
node tests/admin.mjs             # مثال: مسار الأدمن
```

محتاج `playwright`. نداءات السيرفر متبدّلة بردود وهمية، فالاختبار مابيلمسش بيانات حقيقية.
