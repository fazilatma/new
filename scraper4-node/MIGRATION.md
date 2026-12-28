# نقشه‌ی مهاجرت scraper4.php → Node.js

مبدأ: برنچ `arena/5492d2fa-new` — فایل تکی `scraper4.php` نسخه‌ی **10.778**
(10,423,180 بایت، 142,628 خط، 3,289 اعلان تابع، 794 پارامتر متمایز
`$_GET/$_POST/$_REQUEST`).

مقصد: پوشه‌ی `scraper4-node/` در این ریپو، برای اجرا به‌عنوان پروژه‌ی
WebConsole (`type: node`، پورت 8000).

> اصل مهم: این مهاجرت «بازآفرینی ظاهری» نیست. هر مرحله باید یا رفتار
> نسخه‌ی PHP را دقیقاً بازتولید کند (با تست برابری)، یا صریحاً بگوید
> هنوز انجام نشده است. سرور برای اندپوینت پورت‌نشده `501` برمی‌گرداند.

## انجام‌شده در این مرحله

### ۱) استخراج UI با حفظ کامل HTML/CSS/JS

قالب اصلی صفحه در `scraper4.php` از خط ~106356 (بعد از آخرین `?>`) تا
انتهای فایل، HTML/CSS/JS literal است و فقط ۳۸ خط تگ PHP داخل آن قرار دارد.
ابزار `tools/extract-legacy-ui.py` این قالب را به `public/index.html`
(3,424,688 بایت، 19 بلوک `<style>` و 11 بلوک `<script>`) تبدیل می‌کند و:

- `app_font_boot()` / `app_theme_boot()` / `app_fx_boot()` را با همان
  اسکریپت‌های سمت مرورگر که این توابع تولید می‌کنند جایگزین می‌کند
  (پیکربندی پیش‌فرضِ بدون `connections.json`: فونت سرور = Vazirmatn، تم
  پیش‌فرض = ocean، جلوه‌ها روشن).
- حلقه‌های `foreach` فونت‌ها و تم‌ها را از روی رجیستری‌های PHP رندر می‌کند
  (۱۰ فونت، ۱۴ تم با نمونه‌رنگ‌های محاسبه‌شده دقیقاً مثل PHP).
- `selagentPromptEditorHtml('list'|'detail')` را با حالت پیش‌فرض خودش
  (حالت append، متن خالی، برچسب «پیش‌فرض») بازتولید می‌کند.
- placeholderهای اسکالر را جایگزین می‌کند: `APP_VERSION` ← `10.778`،
  `APP_VERSION_DATE` ← `1405/09/19`، `DEFAULT_URL`، کلید عمومی VAPID،
  `DEDUP_DEL_MAX` ← `2000`، `RETIRE_LOG_KEEP` ← `300`، nonceها ← `""`،
  کرسر پالس کران ← `0`، شناسه‌ی SHA دیسک ← `''`، repo پیش‌فرض ←
  `"fazilatma/new"`، برنچ پیش‌فرض ← `"arena/5c1ba61d-new"`،
  `let profiles` ← `[]` و `S4_LOADED_SHA` ← `''` در فایل استاتیک
  (از گام ۲ سرور Node هر دو را موقع سرو صفحه با داده‌ی واقعی پر می‌کند،
  دقیقاً مثل رندر PHP)،
  و بلوک اسکریپت نجوا ← حذف (وقتی در تنظیمات نباشد، PHP هم چیزی چاپ نمی‌کند).

خروجی نهایی هیچ `<?` باقی‌مانده‌ای ندارد (استخراج‌کننده روی این موضوع و
همچنین روی شروع درست قالب — تگ `<title>اسکرپر ووکامرس` در ابتدای سند —
assert دارد؛ قالب‌های `echo '<!DOCTYPE html>'` دیگری مثل صفحه‌ی خودآزمون
در همان فایل نباید با قالب اصلی اشتباه گرفته شوند).

### ۲) نگاشت تم سمت سرور (`src/theme.mjs`)

پورت `app_theme_base_colors` (۱۱۸ رنگ پایه)، `app_theme_hex2hsl`،
`app_theme_hsl2hex`، `app_theme_is_neutral` و `app_theme_map` از روی همان
کد PHP؛ داده‌ها در `src/theme-data.mjs` (تولیدشده توسط استخراج‌کننده،
پارسی از سورس PHP). کوکی `scraper_theme` موقع سرو صفحه دقیقاً مثل
`app_theme_ob_start()` + `strtr` قدیمی رنگ‌ها را در HTML ترجمه می‌کند.
تست‌ها هم round-trip رنگ و هم برابری نمونه‌رنگ‌های کارت‌های تم در HTML
استخراج‌شده با خروجی JS را بررسی می‌کنند.

### ۳) توابع compat (`src/compat/`)

پورت JS از `pythonanywhere/scraper4_port/compat/` که خودش پورتِ تست‌شده‌ی
منطق PHP بود؛ انتظارات تست‌ها عیناً به `test/compat.test.mjs` منتقل شده‌اند:

- `productKey.mjs` — شناسه‌ی پایدار محصول (MD5 روی URL پاک‌شده یا عنوان+قیمت)
- `pagination.mjs` — `build_page_url_custom` با همه‌ی ریزه‌کاری‌هایش
  (الگوهای `~page~{page}`، `/page/{page}/`، query و …)
- `text.mjs` — ارقام فارسی/عربی، نرمال‌سازی متن/HTML، استخراج قیمت
  (تومان/ریال و ارزهای خارجی)؛ آن‌انتیتی‌ها با یک دیکودر داخلی محدود
  پشتیبانی می‌شوند و در صورت نیاز به پوشش کامل‌تر، وابستگی مناسب در
  مرحله‌ی بعد اضافه می‌شود.
- `urls.mjs` — نرمال‌سازی URL ورودی، absolute کردن، تشخیص تصویر، کلید پروفایل

### ۴) سرور (`server.mjs`)

- استاتیک/UI از `public/` با محافظت path-traversal و هدرهای درست.
- `GET /?ping=1` با همان قالب روتر PHP و `GET /healthz`.
- اندپوینت‌های آزمایشی compat زیر `/api/compat/*` (الگوی راه برای بقیه).
- پروکسی گذار با `S4_PHP_ORIGIN` به سرویس PHP قدیمی (بدون وابستگی، با
  `http.request` و pipe کامل؛ مناسب SSE هم هست).
- shutdown تمیز با SIGTERM/SIGINT. بدون هیچ پکیج خارجی (Node ≥18 stdlib).

### ۵) JSON وب‌کنسول (`project-webconsole.json`)

دقیقاً با اسکیمای `applyProjectJson` در `webconsole.php` برنچ `main`:
`name/type/repo_url/branch/subfolder/deploy_path/port/install_cmd/build_cmd/start_cmd/env/auto_start/is_daemon/preserve_configs/auto_update`.

## انجام‌شده در گام ۲: لایه‌ی داده + APIهای بارگذاری اولیه‌ی صفحه

- **لایه‌ی داده‌ی سازگار با فایل‌های PHP** (`src/store.mjs`): همان نام
  فایل‌ها (`connections.json`، `profiles.json`، `profiles_deleted.json`،
  `.cron_visual_pulse.json`، `.settings-menu-clicks.json`،
  `.scraper4-auto-update.json`، فایل‌های پیشرفت/نتیجه‌ی ماتریس…).
  نوشتن اتمیک tmp+rename؛ JSON فشرده برای فایل‌های بزرگ
  (`profiles.json` و صف‌ها) و pretty برای بقیه با fallback بالای ۲۵۶KB —
  عین `writeJsonFile()` در PHP. خواندن پروفایل‌ها tombstoneهای
  `profiles_deleted.json` را اعمال می‌کند و در صورت خرابی، از `.bak`
  برمی‌گردد. پوشه‌ی داده کنار سرور است (یا `S4_DATA_DIR`) و در
  `.gitignore` هم هست.
- **پورت دقیق `load_connections` / `save_connections`**
  (`src/connections.mjs`): هر ۵۱ فیلد POST با همان قواعد نرمال‌سازی
  PHP — ووکامرس، باسلام و غرفه‌ها (با dedupe و `send_shop_ids_at`)،
  ویترین مستقل (لیست‌های سفید قالب/پالت/درگاه پرداخت)، پیام‌رسان‌ها
  (`chat_ids` سه‌گانه)، `ai_net`/`src_net`/`render`، clampهای عددی
  (`catlearn_words` حداکثر ۵، `retire_max_pct` حداکثر ۱۰۰ و…).
  پرچم `matrix_refresh_pending` با همان `shopPricingSignature` محاسبه
  می‌شود؛ اجرای واقعی reprice و reconcile انتخاب غرفه‌ها در گام‌های
  بعدی با برچسب صریح `node_port_pending` گزارش می‌شوند.
- **APIهای لود اولیه** (`src/initialHandlers.mjs`): `load_profile`
  (با همان ترتیب حل کلید PHP و best-sellers)، تزریق خلاصه‌ی پروفایل‌ها
  داخل HTML سروشده (معادل `loadProfileSummaries()` در قالب PHP) و
  مهر SHA کد بارگذاری‌شده، `runtime_health`، `code_update_status` و
  شکل watcherِ `code_auto_update` (بدون حلقه‌ی reload)،
  `cron_visual_pulse` (فیلتر `after`/`since_ms`، نگهداری ۶۴ رویداد)،
  `ops_feedback` و beatهای `internal_cron/matrix/extract` و `cron_run`
  — با پاسخ صریحِ «موتور هنوز پورت نشده» به‌جای موفقیت جعلی —
  `sync_matrix_status` (خواندن فایل‌های پیشرفت/نتیجه و تشخیص کهنگی
  قیمت با همان `matrixPricingFingerprint`)، `php_runtime_status`
  (شکل یکسان برای پنل تنظیمات، با برچسب deferred) و
  `settings_menu_clicks`/`settings_menu_click` (ترتیب منوها بر اساس
  تعداد کلیک، عین PHP).
- بدنه‌ی POST یک‌بار buffer می‌شود (`src/httpBody.mjs`: urlencoded،
  multipart و JSON) تا اگر `action` هنوز پورت نشده بود، همان بایت‌های
  خام به PHP قدیمی پروکسی شوند.
- تست‌ها: ۱۴ تست تازه در `test/stage2.test.mjs` (مجموع ۳۸ تست: compat،
  تم، سرور، پروکسی، stage2).

## انجام‌شده در گام ۳: احراز هویت، نشست و فضای کاری اعضا

پورت سیستم `s4Access*` در `src/access.mjs` (+ bcrypt خالص JS در
`src/bcrypt.mjs` و قالب‌های استخراج‌شده در `src/templates/`):

- **ذخیره‌سازی**: همان فایل `.s4-user-access.json` با همان schema
  (`users`، `sessions` با کلید sha256 توکن، `enabled`) و مجوز 0600؛
  پیش‌فرض‌ها، ادغام و «مدیر پیش‌فرض» عین `s4AccessLoad()`. چون هش رمزها
  bcrypt واقعی (`$2y$`، پورت EksBlowfish روی ثابت‌های π) است، فایل
  دسترسی بین PHP و Node در هر دو جهت قابل‌تبادل است — تست‌ها با
  بردارهای `crypt(3)` سیستم (از جمله رمزهای فارسی و بالای ۷۲ بایت)
  برابری را ثابت می‌کنند. نام کوکی مثل PHP از هش مسیر فایل اصلی
  ساخته می‌شود (`s4_access_<sha1(path)[0:10]>`؛ روی Node مسیر
  `server.mjs` است و با `S4_ACCESS_COOKIE_NAME` قابل‌تغییر)؛ نشست‌ها
  ۱۰ ساله، `HttpOnly` و `SameSite=Lax` مثل PHP.
- **اکشن‌ها** (`s4_access_action`): `login` (با همان پیام خطای فارسی و
  کد ۴۰۱)، `logout`، `status`، `settings` (با صدور خودکار نشست برای
  مدیر bootstrap هنگام فعال‌سازی)، `save_user` و `delete_user` با همه‌ی
  اعتبارسنجی‌های PHP به همان ترتیب و همان متن‌ها (طول نام کاربری
  ۳–۶۴، رمز حداقل ۴ نویسه، رمز خالی فقط برای مدیر با
  `allow_blank_password`، حفاظت آخرین مدیر و خودحذفی، باطل‌شدن نشست‌های
  قبلی کاربر هنگام تغییر رمز، remap نشست‌ها هنگام rename) و
  `member_api` با زیر‌اکشن‌های `attendance` (فقط سرپرست، تاریخ شمسی با
  همان تبدیل ارقام فارسی و همان الگوریتم `s4AccessTodayJalali` — از
  جمله quirks معروفش که فروردین ۱ را ۲۰ مارس ثابت می‌گیرد) و
  `popular` (از `.s4_private/member_product_stats.json` یا fallback
  روی شمارش محصولات پروفایل‌ها؛ حل تأمین‌کننده با suffix در گام
  procurement می‌آید).
- **گیت دسترسی** (معادل بلوک خط ۸۴۰ PHP): با دسترسی فعال و کاربر
  ناشناس، لود اصلی صفحه، صفحه‌ی ورود استخراج‌شده از
  `s4AccessLoginPage` را می‌گیرد و بقیه‌ی مسیرها ۴۰۱
  `login_required`؛ کاربر غیرادمین فقط به `member_api`،
  `procurement_eligibility_api` و `?sw=1` راه دارد، شل صفحه برایش
  فضای اعضا (`s4AccessMemberWorkspace` استخراج‌شده با همان
  placeholderها: نام، نسخه، SHA، فونت، تب حضور برای سرپرست) یا —
  برای نقش vendor — صفحه‌ی placeholder صادقانه است (بدنه‌ی فضای
  غرفه‌داران متعلق به گام فروش باسلام است)؛ بقیه مسیرها ۴۰۳
  `workspace_restricted`. فهرست `s4AccessPublicAutomation` و راز پل
  فروشگاه (`.s4-storefront-bridge.php`) هم پورت شده‌اند. Service
  Worker شل (`?sw=1`) عین heredoc نسخه‌ی PHP سرو می‌شود.
- **گارد mutation** (`s4RequireAuthenticatedMutation`): روی
  `settings_menu_click` اعمال شد — با دسترسی فعال نشست معتبر می‌خواهد
  وگرنه توکن deploy (در PHP کانفیگ vc است؛ در Node فعلاً
  `S4_DEPLOY_TOKEN` از طریق هدر `x-s4-update-token` یا فیلد `token`،
  تا گام deploy). `save_connections` در PHP گارد ندارد (فقط گیت از آن
  محافظت می‌کند) و رفتار Node هم همان است.
- تست‌ها: ۱۹ تست تازه در `test/access.test.mjs` (مجموع ۵۷ تست).

## انجام‌شده در گام‌های ۴ و ۵: CRUD پروفایل، موتور استخراج، صف/کرون/SSE

- **موتور DOM** (`src/dom.mjs`): پارس‌کننده‌ی HTML سهل‌گیرِ دست‌نویس (بدون
  وابستگی) + موتور سلکتور CSS سازگار با Cheerio/PHP DOM (`queryAllCss` با
  حالت strict/loose، ترکیب‌ها، `queryInside`)؛ درخت ویرایش‌پذیر
  (`cloneNode`/`removeNode`/`outerHtml`/`innerHtml`).
- **پارس‌ها و موتورها** (`src/parsers.mjs`، `src/engines.mjs`):
  `parseListByEngine` با همه‌ی شاخه‌ها (selectors، heuristic/host parsers
  برای اسنپ‌شاپ/ایمالز/دیجی‌کالا، JSON-LD، Jina reader، synthetic HTMLهای
  API دیجی‌کالا/باسلام)، نرمال‌سازی موتور/گالری/ویرایش تصویر و ریاضیات
  ادغام/محافظ کاهش (`extractMergeDetail`، `extractShouldBlockShrinkage`،
  `extractCountValidProducts`) عین PHP.
- **لایه‌ی fetch** (`src/fetch.mjs`): `fetchHtmlDirect`، اسمار트
  (تشخیص JS-shell → Jina/render)، `fetchHtmlForEngine` (APIهای دیجی‌کالا و
  باسلام، کلاینت سرویس رندر `127.0.0.1:3100` با retry)، و خواندن payloadهای
  API با تبدیل ریال→تومان و cursor باسلام.
- **استخراج جزئیات** (`src/detail.mjs`): فیلدها (قیمت/مشخصات/وزن با
  برچسب‌های فارسی، توضیحات، SKU/برند/دسته)، گالری (حالت‌های
  off/auto/manual/number تا ۳۰ تصویر)، تنوع‌ها (+ قیمت/عکس/ترکیب‌ها).
- **CRUD پروفایل** (`src/profiles.mjs`): `save_profile` (ادغام با دیسک،
  گارد blank-form و shrinkage برای autosave، اصلاح partial-save برای
  همه‌ی فیلدهای lifecycle)، `duplicate_profile`، `delete_profile` با
  tombstoneهای `profiles_deleted.json` (سقف ۵۰۰، حفظ sibling هم‌URL)،
  `?test_selector=` و کش خلاصه‌ی پروفایل‌ها؛ در `src/store.mjs` هم
  `saveProfilesGuarded` (رد overwrite خالی، نجات پروفایل‌های فقط-روی-دیسک)،
  `saveOneProfile` و `stripDeletedProfiles`.
- **اجرای استخراج** (`src/extract.mjs`): پورت `runBackendExtract` به‌صورت
  تک‌پردازه‌ای روی همان فایل‌های JSON مشترک (`extract_queue.json`،
  `extract_progress.json`، `extract_staging_<md5>.json`، سیگنال‌های توقف
  سراسری/به‌ازای صف (با انقضای ۹۰۰ ثانیه‌ای)، `extract.lock`، گزارش‌های
  `extract_report_<id>.json`):
  حلقه‌ی لیست با evidence هر صفحه و پایان طبیعی (404/410، api-total،
  api-end، cursor باسلام)، checkpoint مرحله‌ای و staging برای resume،
  محافظ‌های empty-result/list-incomplete/shrinkage (paused خودکار)،
  فاز دوم جزئیات (inline و two_stage) با budget زمانی، تلاش مجدد،
  تشخیص موجودی از قیمت و OOS، و مقایسه‌ی زنده‌ی new/changed/removed.
  رسیدن به سقف صفحات ثابت (pages>0) عین PHP «نقطه‌ی توقف» است نه پایان
  قطعی؛ پایان کامل با auto یا سیگنال‌های طبیعی حاصل می‌شود.
- **صف، کرون و SSE** (همان `extract.mjs`): سیگنال توقف (انقضای ۹۰۰ ثانیه‌ای
  سراسری، override با resume)، صف FIFO درون‌پردازه‌ای به‌جای worker
  صفحه‌ای PHP (پاسخ `backend_extract` به‌صورت started/queued)،
  `poll_extract` با watchdog توقف و auto-resume، `extract_queue_status`
  با sweep ردیف‌های بی‌حرکت و supersede، `extract_stop`/`extract_resume`،
  `extract_report`، حذف/پاک‌سازی صف، `worker_status`، کرون واقعی
  `?cron_run`/`action=cron_run` (auto-resume + استخراج پروفایل‌های
  due بر اساس `syncConfig.interval`) و استریم‌های `?stream=1` و
  `?detail_stream=1` و `?fetch_missing_stream` (با keepalive و گارد
  shrinkage پیش از complete). بخش push به وو/باسلام و موتور اختصاصی
  پرفروش‌های باسلام با برچسب صریح deferred مانده‌اند (گام‌های ۶ و ۷).
- اصلاح کوچک compat صفحه‌بندی: حفظ پورت مبدأ در `buildPageUrlCustom`
  (PHP پورت را حذف می‌کرد؛ برای URLهای پورت‌پیش‌فرض بی‌اثر است).
- تست‌ها: ۱۳ تست تازه در `test/stage45.test.mjs` (واحدهای engines/parsers/
  helpers/store + اجرای سرتاسری روی فروشگاه محلی جعلی: ذخیره، استخراج
  مستقیم لیست+جزئیات، pollerها، هر سه SSE، کرون و resume)؛ مجموع ۷۰ تست.

## انجام‌شده در گام‌های ۶ و ۷: همگام‌سازی مقصدها، ماتریس، صف‌های ارسال، باسلام و پیام‌رسان‌ها

ماژول‌های جدید: `src/woo.mjs` (کلاینت ووکامرس + remote map + هَش محصول)،
`src/basalam.mjs` (کلاینت باسلام + غرفه‌ها/لایه‌های قیمت + دسته‌ها +
سفارش/گفتگو + کالکتور پرفروش‌ترین‌ها)، `src/matrix.mjs` (build/fix/
reprice ماتریس سینک + صف پیشرفت/نتیجه + خط لوله‌ی سینک)، `src/send.mjs`
(صف‌های `woo_queue.json`/`bsl_queue.json` و رانرهای درون‌پروسه‌شان،
`manualSyncEnqueueSends`، retire پس از استخراج، manual sync کامل
و reconcile خط لوله)، `src/notify.mjs` (تلگرام/بله/روبیکا + dedupe +
واچر سفارش/گفتگو) و `src/syncHandlers.mjs` (همه‌ی اندپوینت‌های GET/POST
این مرحله). هوک `setAfterExtractHook` روی سرویس استخراج اضافه شد تا
retire و ارسال دوره‌ای (periodic) دقیقاً بعد از استخراج موفق اجرا شوند.

نکته‌های معماری نسبت به PHP:

- «direct» ووکامرس (نوشتن داخل نصب WP) در Node وجود ندارد؛ تلاش direct
  نرم‌خطا برمی‌گرداند و ترتیب fallback پیکربندی‌شده اعمال می‌شود.
- ترانسپورت‌های غیرمستقیم باسلام (DoH/DNS/proxy/worker) و throttle
  تطبیقی پورت نشده‌اند؛ کلاینت مستقیم با Bearer + retry شبکه‌ای +
  حلقه‌ی کاهش `preparation_days` کار می‌کند.
- ساخت ماتریس به‌جای برش‌های ۸ثانیه‌ای بین ریکوئست‌ها، درون همان
  پروسه اجرا می‌شود؛ شکل فایل‌های checkpoint/progress/result یکی است.
- صف‌های ارسال به‌جای پروسه‌ی فرزند PHP، تسک async درون پروسه‌اند
  (گارد in-process)؛ شکل ردیف/پراگرس صف‌ها برای UI لگاسی حفظ شده.

تست‌ها: `test/stage67.test.mjs` (۱۳ تست) با سرور جعلی ووکامرس و باسلام:
build ماتریس (mismatch/missing)، manual sync کامل تا ساخت/به‌روزرسانی
محصول در هر دو مقصد، اندپوینت‌های صف و poll، retire با گارد درصد/تعداد،
لیست سفارش/گفتگو و orders_mgr. مجموع سوئیت: **۸۳ تست سبز**.

باقی‌مانده‌ی آگاهانه: WebPush، حالت‌های «فقط‌تغییرکرده»ی دقیق با هَش برای
مسیرهای غیرforce، و اکولایز سلول‌های ماتریس. (دسته‌بندی/کاتالوگ AI و پاسخ
خودکار گفتگو در گام ۸ انجام شدند؛ پایین را ببین.)

## انجام‌شده در گام ۸: زیرسیستم هوش مصنوعی و رانرهای جانبی

ماژول‌های جدید: `src/ai.mjs` (هسته: نرمال‌سازی ارائه‌دهنده/کلید، تشخیص
dialect و endpoint، ساخت payload و ترجمه‌ی dialectها، استخراج پاسخ و
tool-call، رأی‌گیری/رتبه‌بندی/انتخاب خودکار master و fallback، سلامت کلید،
تمیزکاری متن/دسته/تغییرات محصول، رجیستری تسک‌ها و auto-jobها، موتور
قوانین پاسخ خودکار و کمک‌های digest)، `src/ai-presets.mjs` (۲۲ preset
ارائه‌دهنده با ۳۶ مدل + کاتالوگ ۱۶مدلی Mistral، تبدیل‌شده از آرایه‌های
PHP)، `src/ai-data.mjs` (مدل‌های رایگان `:3`، اطلاعات ارائه‌دهنده‌ها،
تگ‌ها، کاتالوگ وظایف و بازه‌های auto) و `src/aiRun.mjs` (رانرهای
پس‌زمینه + dispatch کامل GET/POST؛ سرویس از طریق `server.aiService`
در دسترس است و `handleAiGet` بعد از `handleExtractGet` و `handleAiPost`
قبل از `handleSyncPost` اجرا می‌شود).

پوشش داده شده:

- **ارائه‌دهنده‌ها و کلیدها**: `ai_providers_status`، `ai_model_index`،
  `ai_export_providers`، `ai_stats`، `ai_keys_add/list/del/toggle/reset/test`،
  `ai_add_preset`/`ai_add_mistral`، `ai_import_providers`،
  `ai_repair_providers`، `ai_select`، `ai_toggle_provider`/`ai_toggle_reasoning`،
  `ai_probe` و `ai_feedback_fix`. کلیدها به‌صورت ردیف‌های
  `{id,key,label,enabled,acct}` روی `apiKeys` ذخیره می‌شوند و mirror قدیمی
  `apiKey` حفظ می‌شود؛ `ai_selected`/`ai_candidates`/`ai_master_fallbacks`
  در `connections.json` هنگام ذخیره‌ی UI زنده می‌مانند.
- **تست مدل‌ها**: `ai_test_one` و `ai_test_one_cat` (تکی)، `ai_test_all`
  پس‌زمینه با صف per-provider و سقف per-provider، هم‌زمانی، پاس‌های retry
  برای خطاهای retryable/timeout، ذخیره در `ai_test_state.json` و جزئیات
  per-key + آمار تست روی ردیف مدل، سپس انتخاب خودکار master/fallback و
  تاریخچه‌ی روزانه در `ai_daily_test_state.json`؛ `ai_daily_status` و
  `ai_daily_config_save`؛ `ai_test_detail` و توقف/unstick.
- **نامزدها و رأی‌گیری**: `ai_candidates` (+category/reply)، `ai_vote`
  (ثبت دوئل برنده/بازنده در `ai_votes.json`)، `ai_rerank_master_now` و
  `ai_candidates_save` (انتخاب خودکار master بر اساس امتیاز تست+رأی).
- **چت و تولید محتوا**: `ai_chat_send` روی زنجیره‌ی master←fallback←free،
  `ai_generate_product_content` (تکی، با وب‌سرچ ساده‌ی دیجی‌کالا و fallback
  محلی) و رانر پس‌زمینه‌ی `aicontent_*` که توضیحات/دسته‌ی باسلام را پر
  می‌کند و خطاهای `ai_content_at`/`ai_cat_fail_at` را ثبت می‌کند.
- **دسته‌بندی AI**: `ai_category`/`bsl_ai_category` و صف pending
  `bsl_ai_cat_queue`، `catprompt`/`catprompt_save`، `cat_tried`،
  `catlearn_import` و رانر `catfix_*` با حالت‌های learned/reviewer/ai_text/
  master/quorum/fallback و اعمال از طریق pending queue و upsert باسلام.
- **پاسخ خودکار گفتگو**: `ar_rules`/`ar_save_rules`، `ar_test`، `ar_log`،
  `ar_chat` و `ar_run` با ترتیب rules_first/ai_first/ai_only/rules_only و
  گیت‌های ساعت کاری، grace، per-chat و سقف روزانه.
- **تسک‌ها و وظایف خودکار**: `tasks_list` (رجیستری ۱۶تایی با فایل‌های
  progress/result و تشخیص stale)، `tasks_stop/stop_all/clear/reorder/order`،
  `tasks_resume/toggle` و `auto_*` (catalog/jobs/save/delete/toggle/run_now/
  tick/log) روی `auto_jobs.json`؛ رانر agent از روی jobها اجرا می‌شود.
- **رانرهای داده**: `dedup_*` (اسکن/حذف ووکامرس و باسلام با گروه‌بندی و
  keeper)، `agent_*` (ابزارهای لیست/جست‌وجوی اسنپ‌شاپ/ویرایش با حالت‌های
  sim/dry/live و fallback متنی JSON)، `selagent_*` (نقشه‌ی DOM فقط برای
  سلکتورهای CSS، probe راستی‌آزمایی، اجرای multi-step و ذخیره‌ی prompt)،
  `recon_*` (مقایسه‌ی قیمت/موجودی با DB واقعی، اصلاح قیمت و بازنشستگی
  اضافی‌ها با گارد، enqueue محصولات غایب)، `bulk_edit_*`، `photo_fix_*`
  و `suffix_report/result/status`.
- **تأمین (Procurement، ساده‌شده)**: `procurement_api` با اکشن‌های
  list/storefront_status/evaluate_tasks/sync_order/save_settings و گاردهای
  approve/mark_ordered (سقف افزایش قیمت و کف حاشیه‌ی سود از تنظیمات)،
  تطبیق محلی روی محصولات پروفایل‌ها (`ai_match`)، انتخاب دستی (`manual_match`)
  و `purchase_handoff` که متن آماده‌ی کپی مشتری + لینک محصول را برمی‌گرداند.
  ارزیابی/دیسپچ خودکار سفارش ساده شده است (ردیفی تولید نمی‌شود) و برای
  خرید مستقیم اتصالِ buyer مجاز وجود ندارد
  (`authorized_buyer_connector_unavailable`)؛ اکشن‌های storefront bridge
  با ۴۰۳ برمی‌گردند.
- **Third-Party Shop Explorer (ساده‌شده)**: `third_party_explorer_status`
  (با امتیازدهی ساده‌ی sales/products/age و اختصاص کد/پسوند)، `..._test`
  (probe روی کاتالوگ عمومی باسلام)، `..._import` از لینک‌های غرفه و
  `..._action=approve` که از هر غرفه یک پروفایل استخراج باسلامی می‌سازد
  (`thirdPartyVendorId`، قیمت درصدی و پسوند کددار)؛ approve تکراری
  idempotent است. مهاجرت‌های قدیمی (کف بازه‌ی ۱ ثانیه، فرمت پسوند) حفظ
  شده‌اند.
- **متفرقه**: `digest` (خلاصه‌ی روزانه با ارسال پیام‌رسان)، `selftest`
  (چک‌های سبک اتصال/پروفایل/ارائه‌دهنده) و `suggest_detail_selectors`.

ساده‌سازی‌های آگاهانه‌ی این گام: حالت شبکه‌ی AI (`ai_net`) اعتبارسنجی و
ذخیره می‌شود ولی HTTP همیشه مستقیم است (ترانسپورت DoH/worker پورت نشده)؛
زمان تهران ثابت UTC+3:30 فرض می‌شود؛ اسکن اکسپلورر هر tick یک صفحه‌ی
عمومی می‌خواند و امتیازدهی‌اش ساده است.

تست‌ها: `test/stage8.test.mjs` (۲۰ تست): واحدهای preset/کلید/بودجه‌ی
reasoning/پارس دسته/dedup/agent/صف تست + HTTP سرتاسری روی دایرکتوری داده‌ی
موقت (preset و mistral، CRUD کلید، نامزد/رأی/rerank/stats، select، وضعیت
همه‌ی رانرها، قوانین ar و digest، تسک‌ها و auto-jobها، procurement،
import/approve اکسپلورر با ساخت پروفایل و idempotency، catprompt/selagent
prompt، selftest).

## باقی‌مانده — نقشه‌ی کل تبدیل (۸ گام؛ هر ۸ گام انجام شده)

بک‌اند PHP حدود ۴۰۶ نقطه‌ی dispatch و ~۱٬۸۷۰ تابع دارد؛ UI حدود ۲۰۵
اندپوینت fetch را صدا می‌زند. گام ۲ سطح «لود اولیه‌ی صفحه» را پوشش داد؛
بقیه به ترتیب وابستگی:

1. ~~گام ۱: استخراج UI + compat + پروکسی گذار~~ ✅ انجام شده.
2. ~~گام ۲: لایه‌ی داده‌ی JSON + APIهای لود اولیه~~ ✅ انجام شده.
3. ~~**احراز هویت و نشست** (`s4_access_*`، فضای اعضا، حضور روزانه)~~
   ✅ انجام شده (بالا را ببین).
4. ~~**CRUD پروفایل + موتور استخراج**~~ ✅ انجام شده (بالا را ببین؛
   کلاینت سرویس رندر هم پورت شده و در پروژه‌ی مبدأ از قبل Node است).
5. ~~**کران، صف‌ها و workerها** + **استریم‌های SSE**~~ ✅ انجام شده
   (بالا را ببین؛ صف پیام‌رسان و `sync_stream` ماتریس در گام‌های ۶ و ۷).
6. ~~**همگام‌سازی ووکامرس** و **موتورهای ماتریس سینک**~~ ✅ انجام شده
   (بالا را ببین).
7. ~~**باسلام و اعلان‌ها**: سفارش‌ها، گفتگوها، عملیات کاتالوگ، پیام‌رسان‌ها
   (بله/روبیکا/تلگرام)، retire و واچ‌داگ stall~~ ✅ انجام شده (بالا را ببین؛ پاسخ خودکار گفتگو در گام ۸ انجام شد).
8. ~~**AI و قابلیت‌های جانبی**: تست روزانه‌ی مدل‌ها و انتخاب خودکار،
   دسته‌بندی AI، catlearn/catfix، dedup/agent/selagent/recon، گزارش‌ها و
   digest، پاسخ خودکار، تسک‌ها/auto-job، Third-Party Shop Explorer و
   procurement ساده‌شده~~ ✅ انجام شده (بالا را ببین).
   باقی مانده‌ی آگاهانه: WebPush، ترانسپورت شبکه‌ی AI (DoH/worker)،
   اتصال خرید مجاز procurement، اکولایز سلول‌های ماتریس و حذف پروکسی گذار.

> برآورد مرحله: هر ۸ گام نقشه انجام شده است؛ باقی‌مانده‌ها موارد
> ساده‌شده/معوقِ صریحِ بالا هستند (نه اندپوینت‌های جاافتاده‌ی اصلی).
> اگر ترتیب اولویت عوض شود (مثلاً اول باسلام/پیام‌رسان‌ها و بعد استخراج)
> تعداد گام‌ها فرق می‌کند، ولی حجم کل کار — حدود صدها اندپوینت — ثابت
> می‌ماند؛ معیار هر گام همان تست‌های برابری و پاسخ صریح 501 برای
> بخش‌های باقیمانده است.

## گام ۹ — منوی همبرگری (settingsAdmin) ✅ انجام شده

همه‌ی بخش‌های منوی تنظیمات که قبلاً 501 می‌دادند تکمیل شدند. فایل جدید
`src/settingsAdmin.mjs` (~۴۶۰۰ خط) همه‌ی اندپوینت‌های زیر را پیاده می‌کند
و در `server.mjs` هم GET و هم POST به آن وصل است:

- **نسخه‌ی کد (`vc_*`)**: `vc_check/branches/files/deploy_info/settings`
  (ذخیره با ماسک توکن، `__CLEAR__`، پین شاخه با 422 برای شاخه‌ی
  پیکربندی‌نشده)، `code_update` (POST-only، توکن deploy، قفل/محافظ دانگرید)
  و `code_update_status/sync_state`. هش محلی روی `server.mjs` حساب می‌شود.
- **پشتیبان‌گیری (`backup_*` + `settings_github_*`)**: کانفیگ، اجرا (لوکال +
  گیت‌هاب، هرس keep)، دانلود/پیک/اکسپورت با بخش‌بندی (`backup_sections`)،
  آپلود تکه‌ای با offset و GC یک‌ساعته، بازگردانی slice-merge روی بخش‌های
  انتخابی با فایل `.before-restore`، و صف `settings_github` (list/push/
  restore با تلاش مجدد و kick درجا در Node). توکن در وضعیت ماسک می‌شود.
- **`push_*`**: اشتراک/لغو (تا ۳۰ اشتراک)، وضعیت با کلید عمومی VAPID،
  ذخیره‌ی مسیر worker/najva، تست اشتراک. ارسال واقعی WebPush در Node
  در دسترس نیست و صادقانه `{error:'webpush_not_available_in_node'}`
  برمی‌گردد (معوق).
- **پروب‌ها و امنیت**: `sec_check`، `src_probe` (تشخیص mode/diagnosis)،
  `render_probe` (health رندر؛ launch در Node پشتیبانی نمی‌شود).
- **صف‌ها**: `queues_overview`، `queue_watchdog` (dry و recovery واقعی روی
  ردیف‌های running گیرکرده)، `remote_map` (نمایش/پاک‌کردن).
- **`catlearn`**: لیست/تست/فراموش/پاک + `catlearn_bulk` (تطبیق دسته‌ی
  آموخته‌شده روی عنوان‌ها). واژه‌های اسکیپ‌شده‌ی PHP رعایت می‌شوند.
- **سلامت اعلان‌ها**: `notif_health`، `notif_test`
  (orders/chats/products/ping/source)، `notif_test_send`، `msgr_log`،
  `ping_log`.
- **گفتگوهای باسلام**: `bsl_chats` (نرمال‌سازی پیام‌ها با کش ۲ ثانیه‌ای)،
  `bsl_chat_response_stats` (میانگین زمان پاسخ در بازه‌های روز/هفته/ماه).
- **آمار شروع**: `start_product_stats` (۱۶ متریک + ماتریس مقصدها) و
  `start_profile_destination_equalize` (اکولایز سلول پروفایل).
- **گالری/پروکسی**: `gallery_test/gallery_suggest`، `visual_proxy`
  (با حالت `full/fullpage_inspect` سبک؛ اینسپکتور کامل PHP پورت نشده)،
  `image_proxy` (پاس‌ترو + کراپ پایین PNG با zlib؛ JPEG/WebP در Node
  کراپ نمی‌شوند و بدون تغییر رد می‌شوند)، `suggest_selectors`.
- **ویرایشگر مقصد و عکس**: `dest_list` (woo/bsl)، `bulk_edit` (شروع POST)،
  `bulk_status/bulk_result`، `photo_fix` (شروع GET) و `photo_status` —
  در `aiRun.mjs`.
- **صف‌های ارسال**: فایل محصولات صف (`bsl/woo_queue_save_products` با
  چانک)، `bsl_queue_get_products/update_progress/mark_done/pause/
  set_checkpoint/resume/recycle/restart_server/requeue_profile` با
  انتقال وضعیت روی فایل صف و استارت worker از طریق سرویس sync.
- **`github_product_files`** (درخت گیت‌هاب + fallback لوکال)، **`pag_probe`**
  (آزمون صفحه‌بندی با تشخیص bounce/selector اشتباه/چالش ضدربات)،
  **`product_hash_diff`** (bsl/woo با کش هش SHA-256 و clear).
- **`bsl_cats`** (وضعیت کش دسته‌ها با TTL سی‌روزه، clear، rebuild).
- **`procurement_eligibility_api`**: `capabilities` کامل؛ `research` روی
  پروفایل‌های ذخیره‌شده با ریاضی سود پورت‌شده از PHP (قیمت پیشنهادی،
  حاشیه، کمیسیون، حمل سفارشی) و امتیاز تطبیق عنوان/کد؛ اسکرپرهای زنده‌ی
  دیجی‌کالا/ترب/ایمالز و `update_all_shops_price` در Node صریحاً معوق‌اند.
- **متفرقه**: `whoami`، `app_ready`، `runtime_health`،
  `sync_report_clear`، `s4_feedback` (snappshop)، `internal_browser_keep`،
  `ai_test_start` (نام مستعار `ai_test_all`)، `selagent_prompt_save/preview`،
  `catprompt_preview`، و `php_runtime_apply` واقعی (توکن‌گیت؛ در Node فقط
  گزارش برمی‌گردد چون `.user.ini` بی‌اثر است).

معوقِ صریح این گام: ارسال WebPush، لانچ مرورگر رندر از `render_probe`،
کراپ JPEG/WebP و اینسپکتور بصری کامل `visual_proxy`، اسکرپرهای مستقیم
`procurement` و اجرای موازی پس‌زمینه‌ی `settings_github` (در Node درجا).

تست‌ها: `test/settingsAdmin.test.mjs` (۳۷ تست)؛ کل مجموعه ۱۴۰/۱۴۰.
پروب کلیدهای منوی همبرگری: ۲۳۶ handled / ۳ deferred / بقیه پارامترهای
فرعیِ بنام (نه اندپوینت).

## گام ۱۰ — ریشه = ویترین، ورود یکپارچه، زیرمنوی افزونه‌های وردپرس (v10.779)

- **مسیرها**: با فعال بودن ویترین مستقل و خالی بودن کد اسکرپر (همان شرط
  PHP)، صفحهٔ ریشهٔ `/` ویترین فروشگاه را سرو می‌کند و صفحهٔ مدیریت
  اسکریپر روی `/admin` و `/scraper` قرار گرفت (`/`, `/index.html`,
  `/index.php`, `/scraper4.php` همچنان مسیرهای صفحه‌اند؛ با ویترین فعال،
  `/index.html` هم مثل `/admin` پنل را نشان می‌دهد). همهٔ اندپوینت‌های
  `?…` روی هر مسیر صفحه پاسخ می‌دهند و گیت دسترسی روی `/admin` اعمال
  می‌شود؛ ویترین در `/` قبل از گیت پاسخ داده می‌شود (مثل دیسپچ ماژول PHP).
- **ماژول جدید `src/storefront.mjs`**: پورت کامل standalone-storefront.php
  — بوت (`settings/gateways/paid_order/meta`)، ردیف‌های محصول از پروفایل‌ها
  با شناسهٔ پایدار `sp_…`، ارسال (`calc_shipping`)، شهرهای ایران (استان‌ها
  کامل؛ شهرها stub چون JSON مرجع در ریپو نبود)، `place_order` با نانس
  HMAC و بازبینی قیمت سمت سرور، پرداخت در محل و bridge آنلاین
  (`payment_bridge_failed` + کد 502 با شناسهٔ سفارش)، کال‌بک امضادار،
  فید عمومی ترب (`torob_feed`) و API توکن‌دار EdDSA، چت پشتیبانی و JSON-LD.
  قالب `public/storefront.html` (هدفون نوشتهٔ خودمان؛ باندل React مرجع در
  ریپو موجود نبود).
- **ورود یکپارچه (`sf_auth`)**: فرم ورود ویترین هر سه نقش را می‌گیرد —
  اول با `access.handleAction('login')` کارکنان سیستم وارد می‌شوند و به
  `/admin` هدایت می‌شوند (ادمین → صفحهٔ اسکریپر؛ کاربر عادی → فضای کاری)؛
  مشتری‌ها با موبایل/رمز (scrypt، نشست کوکی `s4_sf_session` سی‌روزه)
  ثبت‌نام و وارد می‌شوند و سفارش‌هایشان به حسابشان وصل است
  (`sf_me`/`sf_orders`)؛ `checkout_require_login` با نشست مشتری اعمال
  می‌شود. سفارش‌ها در `standalone_orders.json` (chmod 600، سقف ۵۰۰) و چت
  در `standalone_chat.json` ذخیره می‌شوند.
- **زیرمنوی «🧩 افزونه‌های وردپرس»** در منوی همبرگری (قبل از باسلام):
  `?wp_plugins=1` وضعیت ووکامرس/ویترین/bridge و آمار سفارش‌ها را با راز
  ماسک‌شده برمی‌گرداند؛ `wp_plugin_save` ذخیرهٔ سریع ووکامرس، فعال/غیرفعال
  ویترین و ساخت/ذخیرهٔ کلید bridge (ادمین‌گیت، با گارد ماسک).
- **نسخهٔ 10.779** در همه‌جا (سرور، ماژول‌ها، package.json، بچ چِنج‌لاگ و
  تست‌ها).

تست‌ها: `test/storefront.test.mjs` (۱۱ تست)؛ کل مجموعه ۱۵۱/۱۵۱.

### اصلاح 10.780 — profiles.json آرایه‌ای

`loadProfiles` در PHP هر دو شکل آبجکت و لیست JSON را می‌پذیرد؛ پورت Node
فقط آبجکت را قبول می‌کرد و فایل لیستی (کلیدهای عددی PHP/بکاپ گیت‌هاب)
«صفر پروفایل» خوانده می‌شد — در نتیجه ویترین و فید ترب خالی می‌ماندند
با اینکه محصولات در پروفایل‌ها ذخیره بودند. `normalizeProfilesMap` در
`store.mjs` هنگام خواندن، لیست را با کلید (key/id یا اسلاگ URL) به نگاشت
تبدیل می‌کند؛ ذخیره‌های بعدی شکل استاندارد را می‌نویسند. تست رگرسیون در
`test/storefront.test.mjs`؛ کل مجموعه ۱۵۲/۱۵۲.

### اصلاح 10.781 — پاک‌نشدن تنظیمات ویترین هنگام ذخیره

`normalizeStandaloneStorefront` حالا adapterها را در هر دو شکل (نگاشت و
لیستِ شناسه‌دار) می‌خواند — قبلاً فایل لیستی هنگام ذخیره به پیش‌فرض
خالی تبدیل می‌شد. رشته‌های خالیِ دریافتی (فرمِ هنوز hydrate نشده یا
ذخیرهٔ ناقص) مقدار ذخیره‌شده را حفظ می‌کنند؛ `scraper_code` تنها فیلدی
است که خالی‌اش عمدی است. نبود کلید `enabled` در ذخیرهٔ جزئی، وضعیت
قبلی را نگه می‌دارد و template/palette/accent هم از مقدار قبلی حفظ
می‌شوند. خواندن ویترین و hydrate پنل نیز adapter لیستی را پشتیبانی
می‌کنند. تست‌های رگرسیون در `test/storefront.test.mjs`.


### اصلاح 10.782 — فونت ویترین

قالب ویترین حالا فونت وب وزیرمتن (همان CDN و پیش‌فرض پنل مدیریت) را با
`<link>` بارگذاری می‌کند و Tahoma فال‌بک می‌ماند؛ قبلاً روی دستگاه‌های
بدون Tahoma فونت سیستم نمایش داده می‌شد.

### اصلاح 10.783 — ویترین همیشه فعال

تیک فعال‌سازی ویترین حذف شد: `standaloneActive` حالا فقط نبودن
`scraper_code` را چک می‌کند و ریشه همیشه ویترین است. پنل و زیرمنوی
افزونه‌های وردپرس دیگر تیک ندارند و وضعیت را از روی خالی/ست بودن کد
نشان می‌دهند. تست‌های صفحهٔ ریشه در access/server/proxy/stage2 به
`/admin` منتقل شدند.

### بهبودهای کارایی 10.784

- **gzip** (`src/httpCompress.mjs`): روی فرستنده‌های مرکزی سرور،
  settingsAdmin و storefront؛ فقط text/JSON و فقط با `Accept-Encoding`
  مشتری، آستانهٔ 1KB، بدون دست‌کاری باینری.
- **کش ردیف‌های ویترین** در `standaloneProductRows` با کلید
  mtime+size فایل‌های profiles/.bak/deleted و ارز نمایشی.
- **سایدکار خلاصه**: `store.loadProfileSummaryRowsCached()` برای
  صفحهٔ اول مدیریت؛ اعتبارسنجی با size/mtime/inode و نبود کلید
  حذف‌شده، وگرنه بازسازی کامل.
- **فونت self-host**: زیرمجموعه‌های وزیرمتن از @fontsource/vazirmatn
  در `public/fonts/` (۱۳۶KB)؛ ویترین دیگر به CDN وابسته نیست.
  پنل مدیریت همچنان از سیستم فونت-boot خودش (CDN) استفاده می‌کند.
- **گارد پروسس** فقط در اجرای اصلی: `uncaughtException` → لاگ +
  خروج برای restart سوپروایزر؛ `unhandledRejection` → فقط لاگ.
  اجرای تک‌اینستنس توصیه می‌شود (قفل‌های فایلی بین پروسسی نیستند).

### صفحات نامحدود + ادامهٔ خودکار استخراج 10.785

- **سقف صفحات بی‌نهایت**: پیش‌فرض `pages` پروفایل در همه‌جا (فرم UI،
  `profiles.mjs`، `extract.mjs`) از ۱۰ به **۰ (خودکار تا آخرین صفحه)**
  تغییر کرد. حالت خودکار تا توقف‌های طبیعی حلقه می‌رود (کل صفحات API،
  نبود کرسر باسلام، HTTP 404/410، صفحات خالی پیاپی، یا بودجهٔ زمانی
  با checkpoint) و سقف داخلی‌اش `AUTO_MAX_PAGES` عملاً بی‌نهایت است.
  علت گزارش‌شدهٔ «حداکثر ۹۲۲ محصول»: ۱۰ صفحه × حدود ۱۰۰ محصول منهای
  تکراری/نامعتبر — سقف ثابت ۹۲۲ در کد وجود نداشت.
- **مهاجرت یک‌بارهٔ داده**: `store.migrateLegacyDefaultPagesOnce()` در
  بوت اجرای اصلی اجرا می‌شود و پروفایل‌هایی را که با پیش‌فرض قدیمی
  `pages: 10` ذخیره شده بودند به ۰ تبدیل می‌کند؛ با فایل مارکر
  `pages_unlimited_migration.json` فقط یک‌بار اجرا می‌شود و عدد ۱۰ِ
  عمدیِ بعدی کاربر دست‌نخورده می‌ماند.
- **تایمر داخلی ادامهٔ استخراج**: `createServer` هر ۱۵ ثانیه
  `extract.autoResume('cron')` را صدا می‌زند (و یک تیک زودهنگام پس از
  بوت). قبلاً ادامه فقط با پولینگ تب مدیریت یا cron خارجی روی
  `?cron_run` ممکن بود؛ با بسته‌شدن تب/انقضای سشن همهٔ استخراج‌های
  pause‌شده برای همیشه می‌ایستادند.
- **آزادسازی اجرای گیرکرده**: اگر اجرای درون‌حافظه بیش از ۹۰۰ ثانیه
  beat نداشته باشد، `autoResume` اسلات و فلگ پمپ را اجباری آزاد
  می‌کند تا checkpoint ادامه پیدا کند؛ قبلاً چک `alreadyActive` روی
  اسلاتِ گیرکرده، ادامه را تا ابد بلاک و پمپ سریالی را برای همهٔ
  پروفایل‌ها یخ می‌کرد.
- **پاک‌شدن سیگنال توقف سراسری هنگام شروع دستی**: مسیرهای شروع دستی
  (`backend_extract` تازه و resume، `extract_resume`) فایل
  `extract_stop_signal.json` کهنه را پاک می‌کنند تا اجرای تازه
  بی‌صدا کنسل نشود؛ فلگ‌های هر ردیف (`stopped_by_user` و…) حفظ
  می‌شوند.

### حفاظت از پروفایل‌ها هنگام ذخیرهٔ هم‌زمان 10.786

- **علت پاک‌شدن پروفایل‌ها**: تقریباً همهٔ نویسنده‌های `profiles.json`
  با `{allowDelete: true}` ذخیره می‌کردند که در `saveProfilesGuarded`
  هر دو حفاظ (رد بازنویسی خالی و salvage پروفایل‌های غایب از snapshot)
  را دور می‌زد. هر نویسنده‌ای با snapshot کهنه (اجراهای طولانی
  استخراج/هوش مصنوعی، تایمر پس‌زمینهٔ 10.785) هنگام ذخیره،
  پروفایل‌های ساخته/به‌روز شدهٔ دیگران را پاک می‌کرد — همان «هر لحظه
  پاک می‌شوند» گزارش‌شده.
- **مدل جدید ذخیره** (همیشه فعال، مستقل از allowDelete که فقط برای
  سازگاری فراخوانی‌ها نگه داشته شده و بی‌اثر است): همهٔ ذخیره‌ها زیر
  قفل سریال `withProfilesWriteLock` (قابل‌ورود مجدد با
  AsyncLocalStorage تا نقاطی که قفل را دستی گرفته‌اند deadlock
  نکنند) انجام می‌شوند؛ هنگام نوشتن نسخهٔ روی دیسک دوباره خوانده
  می‌شود: کلیدهای tombstoneشده/حذف صریح (`deletedKeys`) حذف می‌شوند،
  پروفایل غایب از snapshot نجات (salvage) می‌یابد، و بین دو نسخهٔ یک
  پروفایل، نسخهٔ با stamp بزرگ‌تر (`updated_at`/`updatedAt`) برنده
  است. بازنویسی خالی روی فایل غیرخالی همیشه رد می‌شود.
- **حذف صریح**: مسیر حذف پروفایل (tombstone-first) بی‌تغییر کار
  می‌کند؛ پروفایل حذف‌شده توسط ذخیره‌های کهنه رستاخیز نمی‌شود.
- **نویسنده‌های خام**: ذخیره‌های مستقیم `saveProfiles` در aiRun به
  مسیر guarded رفتند؛ بازیابی بک‌آپ پروفایل‌ها در settingsAdmin پس
  از نوشتن، سایدکار خلاصه را هم تازه می‌کند (مسیر بازیابی همچنان
  جایگزینی کامل و صریح است).

### استخراج موازی بک‌اند 10.787

- **علت سری ماندن استخراج‌ها**: تنظیم `extract_task_concurrency`
  (ورودی «استخراج همزمان» در هدر تسک منیجر، ۱ تا ۸ با پیش‌فرض ۳) در
  پورت Node اصلاً سیم‌کشی نشده بود: نه در `connections` نرمالایز
  می‌شد، نه POST آن هندلر داشت، و پمپ صف استخراج با یک اسلات
  سراسری (`this.running`) کاملاً سری بود. `aiRun` هم از قبل
  `extract.taskConcurrency()`/`parallelRunning()` را صدا می‌زد که
  وجود نداشتند (همیشه ۱/۰).
- **مدل چنداسلاته**: `runningMap` جای اسلات تکی را گرفت (فیلد
  `this.running` برای سازگاری به‌صورت mirror اولین اسلات نگه داشته
  می‌شود). `pump()` تا سقف `extract_task_concurrency` جاب هم‌زمان
  لانچ می‌کند و اسلات را هم‌زمان با لانچ رجیستر می‌کند؛
  `runExtract` هنگام گرفتن اسلات، هم‌زمانی یک پروفایل (همیشه) و
  سقف pool را چک می‌کند (`extract_lock_busy` /
  `extract_concurrency_full`، هر دو retryable + checkpoint).
  همهٔ نقاط مالکیت (lockBeat، autoResume، poll watchdog،
  requestStop، queueStatus/Delete، writeQueue merge) چنداسلاته
  شدند؛ آزادسازی اجباری اجرای گیرکردهٔ 10.785 هم اسلات را حذف و
  پمپ را بیدار می‌کند.
- **تنظیم**: POST روی ریشه با فیلد `tasks_extract_concurrency`
  (مثل PHP) کلَمپ ۱..۸، ذخیره در `connections.extract_task_concurrency`
  و dispatch فوری؛ در `connections.mjs` هم نرمالایز می‌شود.
  `worker_status`/`queue_status` حالا `extract_task_concurrency` و
  `extract_running` را برمی‌گردانند و `extract_lanes` سقف واقعی را
  نشان می‌دهد. سقف CPU guard در PHP این سقف را بیشتر محدود
  می‌کرد؛ در pool درون‌پروسسی Node اعمال نمی‌شود.
- **cronTick**: اجرای دوره‌ای که به‌خاطر پر بودن اسلات‌ها عقب
  می‌افتد (`deferred_locked`)، `lastRun` را جلو نمی‌برد تا تیک
  بعدی دوباره تلاش کند.

### قفل تک‌اینستنس + چرخش .bak + قفل connections 10.788

- **علت‌های باقی‌ماندهٔ «باز هم پریدند»**: (۱) هیچ‌کس در پورت Node
  فایل `profiles.json.bak` را نمی‌نوشت، پس fallback بازیابی روی
  نسخهٔ باستانیِ باقی‌مانده از دورهٔ PHP می‌نشست و اولین ذخیرهٔ
  بعدی همان را به‌عنوان فایل اصلی تثبیت می‌کرد؛ (۲) قفل‌ها فقط
  درون‌پردازه‌ای‌اند، پس اجرای دو نمونهٔ Node روی یک dataDir
  (مثلاً نمونهٔ قبلی که هنگام restart کشته نشده) بی‌صدا همدیگر را
  بازنویسی می‌کردند؛ (۳) چند ذخیرهٔ `connections.json` خارج از
  قفل انجام می‌شدند و تغییرات هم‌زمان تنظیمات را برمی‌گرداندند.
- **چرخش .bak**: هر ذخیرهٔ موفق guarded، فایل اصلی را روی
  `profiles.json.bak` کپی می‌کند؛ fallback بازیابی حداکثر یک ذخیره
  عقب است.
- **قفل تک‌اینستنس**: در بوتِ اجرای اصلی،
  `store.acquireInstanceLock()` فایل `server-instance.lock.json`
  را با PID می‌گیرد (wx). اگر PID مالک زنده باشد، تا ۵ ثانیه برای
  خروج نمونهٔ قبلی صبر می‌شود (overlap ری‌استارت graceful) و بعد
  با FATAL متوقف می‌شود. قفل مرده (PID ناموجود) takeover می‌شود و
  هنگام خروج پاک می‌شود. خطای غیر از held بودن قفل فقط هشدار
  است و سرور ادامه می‌دهد.
- **قفل connections**: ذخیره‌های کانکشن در aiRun (toggle ادامهٔ
  خودکار، تست روزانهٔ AI، تنظیمات dedup) و مسیرهای اعلان
  syncHandlers حالا زیر `withLock('connections.json')` با
  load تازه داخل قفل انجام می‌شوند (الگوی موجود aiSaveSelected).
  مسیر بازیابی بک‌آپ همچنان جایگزینی صریح و آگاهانه است.

### مدیریت افزونه‌های سایت وردپرس 10.789

- بخش جدید «مدیریت افزونه‌های سایت وردپرس» در زیرمنوی افزونه‌ها:
  اتصال سایت در `cn.wordpress` (`site_url`/`username`/
  `app_password`/`password`؛ site_url پیش‌فرض از
  `woocommerce.store_url`) با ذخیرهٔ ماسک‌شونده (blank/masked =
  بدون تغییر، `__CLEAR__` = پاک‌کردن)؛ رازها هرگز در پاسخ برنمی‌گردند.
- عملیات REST روی `/wp-json/wp/v2/plugins` (با fallback خودکار به
  `?rest_route=` برای پرمالینک ساده): فهرست (صفحه‌بندی ۱۰۰تایی)،
  نصب از wordpress.org با slug (+ فعال‌سازی اختیاری)،
  فعال/غیرفعال، حذف. احراز هویت: اول Application Password مدیر،
  در صورت 401/403 کلیدهای ووکامرس (ck/cs) به‌عنوان جایگزین.
- نصب فایل ZIP: REST وردپرس آپلود زیپ ندارد؛ جریان کوکی wp-admin
  (ورود → nonce فرم plugin-install → `update.php?action=upload-plugin`)
  با گذرواژهٔ حساب مدیر؛ بعد از نصب، در صورت درخواست فعال‌سازی
  خودکار از طریق REST انجام می‌شود. سقف بدنهٔ این مسیر ۶۴MB است
  (بقیهٔ مسیرها ۲۵MB).
- endpointها (همه پشت گیت ادمین): GET `?wp_site_plugins=1`؛ POSTهای
  `wp_site_save` / `wp_site_plugin_install` / `wp_site_plugin_toggle` /
  `wp_site_plugin_delete` / `wp_site_plugin_upload` (multipart) /
  `wp_site_plugin_search` (جستجوی wp.org برای UI).
- اعتبارسنجی: slug با الگوی `^[a-z0-9][a-z0-9-]*$`، مسیر افزونه
  `folder/file` بدون `..` و بدون پسوند `.php` در فرم REST، فایل زیپ
  با امضای PK و سقف حجم؛ پیام‌های خطای WP به فارسی ترجمه می‌شوند و
  کد خام WP (`wp_code`) برای دیباگ در پاسخ می‌ماند.

### شروع استخراج اسنپ‌شاپ بدون سلکتور 10.790

- **علت «استخراج‌های اسنپ‌شاپ شروع نمی‌شوند»**: پروفایل اسنپ‌شاپ
  با engine پیش‌فرض `selectors` و `selectors.container` خالی در
  دو گیت گیر می‌کرد: گیت UI در `backendExtractFor` که قبل از
  ارسال درخواست برمی‌گشت، و گیت سرور در `runExtract`
  (`extract.mjs`). دیجی‌کالا/باسلام promotion خودکار به
  `*_api` داشتند ولی اسنپ‌شاپ نداشت، درحالی‌که
  `parseListByEngine` برای URL اسنپ‌شاپ parser اختصاصی دارد
  (HTML/Jina/reader-text). بازتولید زنده با اندپوینت‌ها:
  جاب `queued` می‌شد و آنی با «سلکتورها ذخیره نشده» می‌مرد،
  بدون هیچ واکشی.
- **فیکس**: سرور — promotion اسنپ‌شاپ به `auto` (هم‌ردیف
  `digikala_api`/`basalam_api`) قبل از گیت؛ UI — استثنای
  دامنه‌های platform-auto
  (`snappshop.ir|digikala.com|basalam.com`) در گیت
  `backendExtractFor`. فاز جزئیات بدون سلکتور جزئیات رفتار قبلی
  را حفظ می‌کند (all ← list با یادداشت، detail ← خطای واضح).
- تست رگرسیون در stage45: پروفایل اسنپ‌شاپ بدون container باید
  از گیت رد شود و وارد اجرای واقعی شود (running/خطای fetch)،
  هرگز خطای آنی سلکتورها را نگیرد.

### حفظ داده‌های اپ هنگام دیپلوی WebConsole 10.791

- **علت ریشه‌ای پاک‌شدن‌های مکرر**: دیپلوی پروژه در
  `webconsole.php` با `rsync --delete` است و فقط نام‌های داخل
  `$rsyncExcludes` (در حالت preserve روشن) از حذف مصون‌اند.
  لیست قبلی فقط نام‌های عمومی (`config.json`, `settings.json`,
  `*.db`, پوشه‌های `data/` و…) را داشت؛ فایل‌های دادهٔ
  Scraper4 (`profiles.json`, `profiles.json.bak`,
  `connections.json`، صف‌ها، کش‌ها، `_backups/` و ده‌ها فایل
  state) چون git-ignored و در سورس ریپو غایب‌اند، در هر
  دیپلوی WebConsole حذف می‌شدند و snapshotهای `.wcp_bak` هم
  فقط برای `knownConfigFiles` گرفته می‌شدند که profiles در
  آن‌ها نبود. همهٔ فیکس‌های قبلی سمت اپ (guarded save،
  چرخش .bak، قفل تک‌اینستنس) درست بودند ولی جلوی این
  حذفِ سطح دیپلوی را نمی‌گرفتند.
- تأیید میدانی روی سرور کاربر: روی کل فایل‌سیستم هیچ
  `profiles.json`ای وجود نداشت (`find /` خالی،
  `profiles_count=0`) و وضعیت کانکشن‌ها هم به حالت خام
  برگشته بود — دقیقاً امضای حذفِ `rsync --delete`.
- **فیکس**: افزودن فهرست کامل فایل‌های state اجرایی Scraper4
  به `$rsyncExcludes` در شاخهٔ preserve (هر دو مسیر rsync و
  tar fallback از همین لیست تغذیه می‌شوند). فایل‌های tracked
  (`package.json`, `package-lock.json`,
  `project-webconsole.json`) عمداً در لیست نیستند تا آپدیت
  کد مثل قبل از ریپو جریان یابد. حالت preserve خاموش
  (Clean Reset عمدی کاربر) بدون تغییر می‌ماند.
- **استقرار روی سرور موجود**: فایل `webconsole.php` روت ریپو
  باید روی سرور جایگزین شود؛ وگرنه پنل قدیمی با لیست قبلی
  دیپلوی می‌کند. داده‌ای که قبلاً با این مسیر پاک شده فقط
  از بک‌آپ‌های قبلی (`_backups/` داخل پروژه یا بک‌آپ‌های
  WebConsole) قابل بازیابی است.

### هلپر آپدیت WebConsole 10.792

- `update-webconsole.sh` در روت ریپو (curl | bash): دانلود
  `webconsole.php` (و `webconsole.worker.js` کنار پنل اگر
  موجود باشد) از raw.githubusercontent، بررسی `php -l`
  قبل از جایگزینی (در صورت خطا هیچ فایلی دست نمی‌خورد)،
  بک‌آپ `*.bak-<timestamp>`، جایگزینی اتمیک (`install`+`mv`).
  مسیر پنل از آرگومان اول یا جستجو در مسیرهای رایج و
  `/var/www` (عمق ۴) پیدا می‌شود؛ داده‌های `.wconsole_data`
  (پروژه‌ها/تنظیمات/توکن‌ها) دست‌نخورده می‌مانند. متغیر
  `S4_WC_RAW_BASE` برای mirror/تست. روی پنل فرضی محلی تست
  شد (جایگزینی + بک‌آپ + تشخیص خودکار + fail-safe روی دانلود
  ناموفق).

## معیار پذیرش هر مرحله

- تست‌های golden برای آن اندپوینت‌ها سبز باشند.
- `npm test` کل مجموعه سبز بماند.
- UI استخراج‌شده بدون تغییر باقی بماند (فقط در صورت نیاز واقعی به
  قرارداد جدید دست بخورد).
- رفتار خطا هم مثل قبل شفاف باشد: خطای سمت سرور با متن و کد درست برگردد،
  نه صفحه‌ی خالی.
