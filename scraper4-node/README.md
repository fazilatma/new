# Scraper4 — نسخه‌ی Node.js

پورت Node.js برنامه‌ی اسکرپر (`scraper4.php` نسخه‌ی **10.778** از برنچ
`arena/5492d2fa-new`)، به‌همراه فایل JSON آماده برای افزودن به‌عنوان پروژه
در **WebConsole** موجود در برنچ `main`.

## چرا Node.js و نه Python؟

- فرانت‌اند برنامه کاملاً JavaScript است (ده‌ها هزار خط JS داخل خود صفحه)؛
  با Node یک زبان در کل پروژه می‌ماند و نیازی به پل زدن بین Python و JS نیست.
- برنامه SSE (استریم زنده‌ی استخراج/سینک)، کارهای پس‌زمینه‌ی طولانی و
  فایل‌های وضعیت JSON را به‌صورت هم‌زمان هندل می‌کند؛ مدل async در Node
  برای این الگو طبیعی‌تر است.
- سرویس رندر مرورگر (`browser/` با Playwright) و پیش‌نمایش فروشگاه
  (`.arena-preview/server.mjs`) در پروژه‌ی مبدأ از قبل Node هستند.
- پورت Python موجود (`pythonanywhere/`) فقط چند تابع سازگاری (compat) بود،
  نه کل برنامه؛ همان منطق اینجا به‌صورت JS پورت شده است.

## وضعیت فعلی (صادقانه)

| بخش | وضعیت |
|---|---|
| UI — HTML/CSS/JS | ✅ عیناً حفظ شده. قالب صفحه از `scraper4.php` استخراج شده (`public/index.html`، حدود ۳.۴MB) و فقط placeholderهای PHP با معادل استاتیک‌شان جایگزین شده‌اند؛ جزئیات در `MIGRATION.md` |
| تم رنگی سمت سرور | ✅ پورت شده (`src/theme.mjs`) — کوکی `scraper_theme` همان نگاشت رنگ PHP را اعمال می‌کند |
| فونت/تم/جلوه‌ها (boot) | ✅ اسکریپت‌های boot معادل نسخه‌ی PHP تولید شده‌اند |
| `?ping=1` و سلامت سرویس | ✅ پاسخ سازگار با روتر PHP (`boot-ok \| scraper4 v10.778-node`) و ‎`/healthz`‎ |
| توابع compat | ✅ پورت شده با تست: شناسه محصول، صفحه‌بندی URL، متن/قیمت فارسی، URL (`src/compat/`) |
| لایه‌ی داده | ✅ گام ۲: همان فایل‌های JSON نسخه‌ی PHP (`connections.json`، `profiles.json` و…) با نوشتن اتمیک و همان معنای خواندن/حذف (`src/store.mjs`)؛ داده‌ی PHP و Node قابل‌تبادل‌اند |
| APIهای لود اولیه‌ی صفحه | ✅ گام ۲: `load/save_connections` با نرمال‌سازی دقیق PHP، `load_profile`، خلاصه‌ی پروفایل‌ها داخل HTML، `runtime_health`، watcher وضعیت کد، `cron_visual_pulse`، `sync_matrix_status`، beatهای فیدبک کران/ماتریس (با برچسب صریح deferred) و ترتیب منوها بر اساس کلیک |
| احراز هویت و فضای کاری | ✅ گام ۳: سیستم کامل `s4-access` روی همان فایل `.s4-user-access.json` — ورود/خروج، کاربران و نقش‌ها (مدیر/کاربر/سرپرست/غرفه‌دار)، گیت دسترسی با صفحه‌ی ورود و فضای اعضای واقعی، حضور روزانه و آمار محبوبیت، Service Worker شل. رمزها bcrypt واقعی‌اند و با فایل PHP قابل‌تبادل‌اند |
| بقیه‌ی APIها (استخراج، CRUD پروفایل، SSE، workerها، سینک ووکامرس/باسلام و…) | ⏳ هنوز پورت نشده‌اند؛ سرور برایشان پاسخ صریح `501` برمی‌گرداند (موفقیت جعلی برنمی‌گرداند). نقشه‌ی ۸ گامی تبدیل (۳ گام انجام شده، ۵ گام مانده) در `MIGRATION.md` |

در دوره‌ی گذار می‌توانی `S4_PHP_ORIGIN` را روی آدرس سرویس قدیمی PHP
(مثلاً `http://127.0.0.1:8001`) بگذاری؛ در این حالت Node صفحه را خودش سرو
می‌کند و بقیه‌ی درخواست‌ها را به PHP قدیمی پروکسی می‌کند تا UI بدون وقفه
کامل کار کند.

## اجرای محلی

نیازمند Node 18 به بالا؛ هیچ وابستگی خارجی‌ای ندارد (فقط stdlib).

```bash
cd scraper4-node
npm ci            # اختیاری؛ وابستگی‌ای نیست، فقط lockfile بررسی می‌شود
npm start         # روی http://0.0.0.0:8000
npm test          # تست‌های compat و تم و سرور و پروکسی و گام‌های ۲ و ۳ (۵۷ تست)
```

متغیرهای محیطی: `PORT` (پیش‌فرض 8000)، `HOST` (پیش‌فرض `0.0.0.0`)،
`TZ`، `S4_DATA_DIR` (پوشه‌ی فایل‌های داده؛ پیش‌فرض کنار `server.mjs`)،
`S4_DEPLOY_TOKEN` (توکن deploy برای mutationهای محافظت‌شده وقتی
دسترسی خاموش است)، `S4_ACCESS_COOKIE_NAME` (اختیاری) و
`S4_PHP_ORIGIN` (اختیاری، پروکسی گذار به PHP قدیمی).

## افزودن به WebConsole

فایل **`project-webconsole.json`** در همین پوشه، متن JSON آماده برای تب
«📄 ورود JSON» در WebConsole (برنچ `main`) است:

1. WebConsole → پروژه‌ها → پروژه جدید → تب **📄 ورود JSON**.
2. کل متن `project-webconsole.json` را پیست کن → **اعمال در فرم**.
3. فرم را بازبینی کن → **ذخیره پروفایل** → **نصب / Deploy**.

نکته‌ها:

- `branch` فعلاً `arena/5c1ba61d-new` است (برنچ حاوی این پروژه). بعد از
  merge شدن این برنچ به `main`، مقدار `branch` را در JSON به `"main"`
  تغییر بده.
- `port` برابر 8000 است تا جای سرویس PHP فعلی بنشیند. اگر سرویس PHP هنوز
  روی 8000 در حال اجراست، اول در فرم یک پورت دیگر (مثلاً 8001) بگذار و
  رفتار Node را تست کن، بعد جابه‌جا شو.
- `preserve_configs: true` روشن است تا فایل‌های داده/تنظیمات هنگام
  به‌روزرسانی حفظ شوند؛ خاموشش نکن.

محتوای کامل JSON عیناً همان فایل است:

```json
{
  "name": "Scraper4 — Node.js (UI port v10.778)",
  "type": "node",
  "repo_url": "https://github.com/fazilatma/new",
  "branch": "arena/5c1ba61d-new",
  "subfolder": "scraper4-node",
  "deploy_path": "",
  "port": "8000",
  "install_cmd": "npm ci --include=dev --no-audit --no-fund",
  "build_cmd": "",
  "start_cmd": "node server.mjs",
  "env": {
    "NODE_ENV": "production",
    "PORT": "8000",
    "HOST": "0.0.0.0",
    "TZ": "Asia/Tehran",
    "S4_PHP_ORIGIN": ""
  },
  "auto_start": true,
  "is_daemon": true,
  "preserve_configs": true,
  "auto_update": false
}
```

## بازتولید استخراج UI

```bash
git show origin/arena/5492d2fa-new:scraper4.php > /tmp/scraper4.php
python3 scraper4-node/tools/extract-legacy-ui.py /tmp/scraper4.php
```

## قدم‌های بعدی

نقشه‌ی مرحله‌ای پورت بک‌اند (اندپوینت‌ها، اولویت‌ها و معیار پذیرش هر مرحله)
در [`MIGRATION.md`](MIGRATION.md) آمده است.
