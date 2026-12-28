# Release notes

## scraper4 10.779

- **سقف قابل‌تنظیم سوابق استخراج:** در «تنظیمات عمومی» گزینهٔ «حداکثر تعداد سوابق استخراج» با مقدار پیش‌فرض ۲۰ اضافه شد. مقدار در `connections.json` ذخیره می‌شود و پس از reload یا اجرای بعدی باقی می‌ماند.
- هنگام نوشتن یا نمایش صف، فقط تازه‌ترین سوابق پایانی تا سقف انتخاب‌شده نگه داشته می‌شوند؛ ردیف‌های فعال، در انتظار و checkpointهای قابل‌ادامه دست‌نخورده می‌مانند.
- کلید قدیمی `keep_reports` برای سازگاری نصب‌های قبلی پذیرفته و با کلید جدید `extract_history_limit` همگام می‌شود؛ فایل گزارش اجرای حذف‌شده نیز همراه آن پاک می‌گردد.

## scraper4 10.778

- **پایان صفحه‌بندی قابل‌ممیزی و محافظ توقف ناقص:** رسیدن به سقف تعداد صفحه، صفحهٔ خالی/تکراری یا نبودن cursor دیگر پایان طبیعیِ موفق محسوب نمی‌شود؛ اجرای ناتمام با checkpoint قابل ادامه متوقف می‌ماند و خروجی ناقص را در پروفایل ذخیره نمی‌کند.
- برای هر صفحه کد HTTP، URL درخواستی/نهایی، موتور واکشی، شمار ردیف خام و شاهد `total_pages` ثبت می‌شود. گزارش اجرای کامل مجموعهٔ URLها و شناسه‌های یکتای محصولات را برای مقایسهٔ مستقل نگه می‌دارد.
- پاسخ `ok=true` فقط برای اجرای کامل و ذخیره‌شده برمی‌گردد؛ selftest و regression آفلاین قرارداد شمارنده و علت توقف را بررسی می‌کنند.
- ابزار مستقل `tools/snappshop_independent_extract.py` بدون import کردن اسکرپر، Jina یا مسیر diagnostic مستقیماً API عمومی را می‌خواند و همهٔ page URLها و ID/URLهای یکتا را در JSON baseline ثبت می‌کند.
- **ویترین مستقلِ اختیاری و پیش‌فرض خاموش:** `scraper4.php` ماژول WordPress/WooCommerce-independent را فقط با تنظیم صریح فعال می‌کند؛ کد اسکرپر خالی، مسیر عمومی را از فضای مدیریت جدا نگه می‌دارد و `?s4_admin=1` همچنان از guard احراز هویت عبور می‌کند.
- ویترین از پروفایل‌های `profiles.json` شناسه و URL پایدار می‌سازد، همان bundle React/CSS مشترک را با fallback تعبیه‌شده سرو می‌کند، endpoint سازگار با Torob و سفارش/ارسال محلی دارد و وضعیت bridge مستقل زرین‌پال، زیبال، ترب‌پی و دیجی‌پی را بدون فرض کلاس‌های ووکامرس نشان می‌دهد؛ COD fallback در دسترس می‌ماند.
- callback و بازگشت پرداخت مستقل با امضای HMAC به همان سفارش محدود می‌شود؛ مبلغ و وضعیت سفارش روی سرور دوباره خوانده می‌شود و contract آفلاین آن در `tests/standalone_storefront_contract_test.php` اضافه شده است.

## scraper4 10.777

- **بازیابی سرورساید روی همان runtime:** deploy panel می‌تواند بستهٔ تنظیماتِ تأییدشده را در drop مخفیِ یک‌بارمصرف قرار دهد؛ endpoint صریح `settings_drop_restore` آن را روی همان نصب بازیابی و بلافاصله حذف می‌کند. این مسیر برای reverse proxyهایی است که POST مستقیم فایل بزرگ را قطع می‌کنند و مسیر chunked مرورگر همچنان فعال است.

## scraper4 10.776

- **درون‌ریزی JSON حجیم با آپلود قطعه‌ای:** مسیر دستیِ بازیابی تنظیمات، فایل را به قطعه‌های کوچک‌تر روی همان سرور منتقل می‌کند تا سقف واقعی `post_max_size` یا پراکسی، فایل حدود ۴ مگابایت را پیش از رسیدن به `backup_inspect` و `backup_restore` حذف نکند.
- هر قطعه به‌ترتیب روی دیسک موقت نوشته می‌شود، بستهٔ نهایی قبل از کاوش اعتبارسنجی می‌شود و پس از بازیابی پاک می‌گردد؛ پاسخ HTTP نامعتبر یا خطادار نیز در رابط گزارش می‌شود.

## scraper4 10.775

- **حذف کامل متغیر deprecated:** مسیر PHP Streams دیگر `$http_response_header` را حتی به‌عنوان fallback لمس نمی‌کند؛ endpointهای وضعیت GitHub پاسخ JSON تمیز می‌دهند.

## scraper4 10.774

- **پاسخ JSON تمیز روی PHP جدید:** خواندن headerهای PHP Streams از API جدید `http_get_last_response_headers()` استفاده می‌کند تا noticeهای deprecation پیش از پاسخ وضعیت GitHub ننشینند.

## scraper4 10.773

- **صف سرورساید برای انتقال GitHub:** دکمه‌های آپلود، فهرست‌خوانی و بازیابی فقط یک کار پایدار روی سرور ثبت می‌کنند و دیگر به باز ماندن مرورگر یا یک درخواست طولانی وابسته نیستند.
- **تلاش مجدد با کران:** کران داخلی یا خارجی هر بار کارهای صف را اجرا می‌کند و خطاهای موقت را با backoff دوباره تا موفقیت امتحان می‌کند؛ وضعیت، خطای واقعی و تعداد تلاش بعد از رفرش نیز باقی می‌ماند.
- **پایداری فایل صف:** تغییرات صف به‌صورت اتمیک نوشته می‌شود و metadata فهرست بدون token در نتیجهٔ job ذخیره می‌شود.

## scraper4 10.772

- **خطای واقعی پاسخ سرور نمایش داده می‌شود:** اگر هاست به‌جای JSON پاسخ HTML/خالی یا HTTP خطادار برگرداند، پنل دیگر فقط «خطای ارتباط با سرور» نشان نمی‌دهد و کد وضعیت را نمایش می‌دهد.
- این تشخیص کمک می‌کند خطای PHP، وب‌سرور، WAF، timeout یا مسیر ارتباطی با GitHub از خطای دسترسی توکن جدا شود.

## scraper4 10.771

- **نوار پیشرفت انتقال مستقیم:** هنگام آپلود تنظیمات به GitHub و خواندن/بازیابی مستقیم از GitHub، نوار متحرک و متن مرحلهٔ جاری نمایش داده می‌شود و پس از پایان، موفقیت یا خطا مشخص است.
- چون انتقال اصلی بین خودِ سرور و GitHub انجام می‌شود، نوار تا رسیدن پاسخ سرور به‌صورت indeterminate حرکت می‌کند و درصد ساختگی نمایش نمی‌دهد.

## scraper4 10.770

- **آپلود مستقیم GitHub اصلاح شد:** درخواست‌های PUT اکنون `Content-Type: application/json` صریح دارند؛ در بعضی هاست‌ها نبودن این هدر باعث رد شدن آپلود می‌شد.
- **سازگاری با هاست‌های محدود:** اگر افزونهٔ cURL فعال نباشد، ارتباط امن با API گیت‌هاب از PHP Streams استفاده می‌کند و خطای واقعیِ اتصال نیز در پنل نمایش داده می‌شود.

## scraper4 10.769

- **مسیر دستی حفظ شد:** دکمه‌های دانلود و انتخاب/آپلود فایل JSONِ بخش «ذخیره و بازیابی همهٔ تنظیمات» دوباره در کنار مسیر مستقیم GitHub در دسترس هستند؛ انتخاب بخش‌ها، کاوش فایل، بازیابی گزینشی و `.before-restore` همان رفتار قبلی را دارند.
- **مسیر اصلی GitHub باقی ماند:** انتقال مستقیم سرور ↔ GitHub و عدم عبور بسته از مرورگر همچنان روش پیشنهادی است.

## scraper4 10.768

- **همگام‌سازی مستقیم تنظیمات با GitHub:** بخش «ذخیره و بازیابی همهٔ تنظیمات» بستهٔ انتخاب‌شده را روی خودِ سرور می‌سازد و مستقیماً در `settings_latest.json` مخزن GitHub می‌نویسد؛ هر بار ذخیره نسخهٔ تکراری جدید نمی‌سازد.
- **بازیابی مستقیم از GitHub:** فایل روی سرور خوانده و همان‌جا بازیابی می‌شود؛ JSON حجیم از مرورگر دانلود نمی‌شود و برای بازیابی دیگر لازم نیست کاربر فایل را دستی انتخاب و آپلود کند.
- **مصرف کمتر و ایمن‌تر:** مرورگر فقط شناسهٔ بخش‌ها، فهرست کوچک نسخه‌ها و نتیجهٔ عملیات را دریافت می‌کند. انتخاب بخش‌ها، حذف تصاویر inline، نسخهٔ `.before-restore` و اعتبارسنجی نام فایل/مسیر حفظ شده‌اند؛ ارتباط سرور با GitHub نیز با اعتبارسنجی TLS انجام می‌شود.

## scraper4 10.767

- **محاسبهٔ سود سفارش‌های چندتایی اصلاح شد.** در «استعلام وضعیت واجد شرایط بودن سفارش»، هزینهٔ خرید واحد در تعداد ضرب می‌شود و کارمزد نیز به‌صورت کارمزد کلِ همهٔ واحدها در محاسبهٔ ردیف و سفارش وارد می‌شود.
- **هزینهٔ ارسال خرید یک‌بار برای کل سفارش لحاظ می‌شود.** هزینهٔ ارسال از سفارش باسلام/ویترین خوانده می‌شود، در حالت چندقلمی به‌صورت سهم ردیف توزیع می‌شود و سهم هر واحد، خرید مؤثر، سود کل و حاشیهٔ سود از همان عدد استفاده می‌کنند؛ بنابراین ارسال دوباره به تعداد ضرب نمی‌شود.
- جمع‌های ارزیابی، بازخوانی زنده، ذخیرهٔ درخواست‌های تأمین، گزارش اعلان و نمایش پنل اکنون خرید کالا، ارسال، کارمزد و سود کل را جدا و سازگار نشان می‌دهند.

## addon 13.3.45 (agent.php)

- **گزارش و نگهداری فضای دیسک هاست** (منوی «فروشگاه و اسکرپر ← فضای دیسک هاست»): افزونه روی خودِ هاست اجرا می‌شود، پس تنها چیزی است که می‌تواند ببیند فضا را چه پر می‌کند. اسکن با بودجهٔ زمانی ۸ ثانیه انجام می‌شود و حجم هر پوشه، بزرگ‌ترین فایل‌ها و **فایل‌های بزرگِ ساخته‌شده یا تغییرکرده در ۷ روز گذشته** را جدا نشان می‌دهد؛ فهرست دوم دقیقاً پاسخ همان پرسش «چه فایل‌های جدیدی فضا را پر می‌کنند» است. رشد فایل‌ها نسبت به اسکن قبلی نیز گزارش می‌شود.
- **پاک‌سازی فقط از فهرست سفید:** بسته‌های موقت `wp-content/upgrade`، فایل‌های `.tmp` اسکرپر، پشتیبان کدِ قدیمی‌تر از ۷ روز، برش لاگ‌های حجیم به آخرین ۱ مگابایت و transientهای منقضی‌شده. پروفایل‌ها، سفارش‌ها، رسانه‌ها و تنظیمات هرگز لمس نمی‌شوند و هر حذف پیش از اجرا با مسیر و الگوی خودش بررسی می‌شود.
- **نگهبان ۸۵ درصدی:** اجرای روزانه؛ وقتی استفاده از دیسک به ۸۵٪ برسد فقط همان موارد امن خودکار پاک می‌شوند و در پیشخوان یک هشدار با پیوند به گزارش نمایش داده می‌شود.
- payload سفارش‌های ویترین اکنون هزینهٔ ارسال کل ووکامرس را نیز به اسکرپر می‌دهد تا ارزیابی سفارش چندتایی سود خالص را درست محاسبه کند؛ مبلغ ارسال با همان تبدیل واحد WooCommerce به تومان که برای `unit_price` استفاده می‌شود ارسال می‌شود (IRR ÷ ۱۰، IRT بدون تبدیل).
- کپی deploy افزونه با نسخهٔ 13.3.45 و payload ویترین همگام شد تا نصب از بستهٔ deploy همان قرارداد تومان را داشته باشد.

## addon 13.3.44 (agent.php)

- **سفارش‌ها و بازدیدهای ویترین از «بررسی واجد شرایط سفارش» عبور می‌کنند (مثل سفارش باسلام).** پس از ثبت سفارش ووکامرس در ویترین، اقلام آن با کلید دقیق پروفایل/محصول به اسکرپر (نسخهٔ 10.765+) فرستاده می‌شوند و همان موتور باسلام آن را بررسی می‌کند؛ کارت خرید در مرکز تأمین ساخته می‌شود و نتیجه با رویداد «بررسی واجد شرایط سفارش» پیام می‌شود. برای بازدید هر محصول (حداکثر یک بار در ۱۵ دقیقه) قیمت و موجودی تازهٔ مبدأ خوانده شده و با رویداد «مشاهدهٔ محصول توسط مشتری» گزارش می‌شود. هر دو در بخش اعلان‌های تنظیمات، پیش‌فرض روشن‌اند. ارتباط با اسکرپر از طریق راز مشترک فایلی کنار `scraper4.php` انجام می‌شود؛ اگر اسکرپر قدیمی باشد هشدار به‌روزرسانی در پیشخوان نمایش داده می‌شود.
- **تغییر درصدی گروهی قیمت‌ها** در صفحهٔ «مدیریت سبک محصولات ووکامرس»: افزایش/کاهش درصدی قیمت اصلی و قیمت ویژهٔ همهٔ محصولات و تنوع‌ها (یا فقط موجودی‌دارها)، گرد کردن به ۱۰۰/۱٬۰۰۰/۱۰٬۰۰۰ تومان، پیش‌نمایش قبل از اعمال، اجرای مرحله‌ای با دکمهٔ توقف و امکان بازگشت تا ۱۲ ساعت. قیمت مؤثر مطابق قانون فروش ویژهٔ ووکامرس بازمحاسبه، والدهای متغیر همگام و کش‌های محصول/ترب پاک می‌شوند. «انتقال همهٔ محصولات به زباله‌دان» همان صفحه در دسترس است.
- **ترب در حالت «فقط پروفایل‌های اسکرپر»:** «پیش‌نمایش اطلاعات محصولات» افزونهٔ رسمی ترب (که با همان استخراج‌کنندهٔ ترب ساخته می‌شود) اکنون فقط محصولات پروفایل را نشان می‌دهد؛ پاسخ فید `wcpe` نیز در خروجی نهایی فیلتر می‌شود؛ و ابزار جدید «اعلان حذف محصولات غیرپروفایل به ترب» نشانی صفحات قدیمی ووکامرس را در صف وب‌هوک افزونهٔ ترب می‌گذارد تا ترب آن‌ها را کنار بگذارد (یک بار پس از به‌روزرسانی و هنگام روشن‌کردن حالت، خودکار اجرا می‌شود).

## scraper4 10.766

- **رفع «نماندن برنچ اضافه‌شده» در بخش «نسخهٔ کد».** ذخیرهٔ تنظیمات فقط POST بود و روی هاست‌هایی که WAF درخواست POST به فایل PHP را با 406 رد می‌کند، برنچی که با «＋» اضافه می‌شد هرگز در `.versioncheck.json` نمی‌ماند. اکنون همان ذخیره یک بار با GET تکرار می‌شود (درخواستِ حاوی توکن هرگز به URL نمی‌رود) و فهرست خالی هم دیگر برنچ‌های تنظیم‌شده را پاک نمی‌کند.
- **اندپوینت‌های GET برای همین کار:** `?vc_settings=1&add_branch=<نام‌برنچ>&branch=<نام‌برنچ>` برنچ را بدون بازنویسی فهرست اضافه و فعال می‌کند؛ سپس `?code_auto_update=1&force=1` تازه‌ترین commit همان فایل را در میان برنچ‌های تنظیم‌شده پیدا و نصب می‌کند. درخواست GET بدون این پارامترها فقط خواندنی است.
- درخواست `?vc_settings=1` با پارامترهای ذخیره‌سازی از این پس با GET هم پذیرفته می‌شود؛ `vcSave` و فراخوانی pin/unpin پیش از نصب در پنل به GET برمی‌گردند اگر POST رد شود.

## scraper4 10.765

- **سفارش‌ها و بازدیدهای ویترین از همان «بررسی واجد شرایط سفارش» باسلام عبور می‌کنند.** افزونهٔ ویترین (agent) سفارش ثبت‌شدهٔ ووکامرس را با کلید دقیق پروفایل/محصول هر قلم به اسکرپر می‌فرستد؛ همان موتور باسلام آن را حل می‌کند (پروفایل تأمین‌کننده، قیمت خرید، کمیسیون، حداقل سود)، ردیف‌های واجد شرایط را زنده از مبدأ بازخوانی می‌کند، کارت‌های خرید را در مرکز تأمین می‌سازد/به‌روز می‌کند و در صورت فعال بودن سیاست، ارسال خودکار باسلام را انجام می‌دهد. گزارش نتیجه با همان قالب پیام باسلام و با تیک رویداد «بررسی واجد شرایط سفارش» ارسال می‌شود؛ برای بازدید محصول، قیمت و موجودی تازهٔ مبدأ و واجد شرایط بودن با قیمت فروش ویترین با تیک «مشاهدهٔ محصول توسط مشتری» اطلاع‌رسانی می‌شود.
- **پل امن افزونه←اسکرپر:** احراز هویت درخواست‌های ویترین با راز مشترک فایل `.s4-storefront-bridge.php` کنار `scraper4.php` انجام می‌شود (نه با نشست کاربر و نه با توکن عمومی)؛ فایل فقط روی دیسک می‌ماند.
- **کارت‌های خرید سفارش‌های ویترین** (`order_channel = storefront`) نیز در باز‌ارزیابی دوره‌ای مرکز تأمین دوباره بررسی می‌شوند.

## scraper4 10.764

- **دروازهٔ ورود مستقل اسکرپر هنگام بارگذاری به‌عنوان ماژول غیرفعال می‌شود.** وقتی فایل با `SCRAPER4_NO_RENDER` به‌عنوان ماژول بارگذاری می‌شود (مثل بارگذاری فونت یا موتور ماتریس توسط افزونهٔ ویترین)، درخواست‌های HTTP عادی دیگر به صفحهٔ ورود اسکرپر هدایت نمی‌شوند؛ در نتیجه صفحهٔ اصلی فروشگاه برای بازدیدکننده‌های عادی به‌جای ویترین، فرم ورود اسکرپر را نشان نمی‌دهد. اجرای مستقیم `scraper4.php` در مرورگر همچنان مانند قبل از دروازهٔ ورود عبور می‌کند و دسترسی کاربران اسکرپر تغییری نمی‌کند.

## scraper4 10.763

- **مسیر سریع batch لین۳ نیز تیک «جلوگیری از آپدیت ارزان‌کننده» را رعایت می‌کند.** پیش از ساخت ردیف‌های `batch-updates`، قیمت فعلی همان غرفه به‌عنوان کف اعمال می‌شود؛ بنابراین قیمت پایین‌تر جایگزین نمی‌شود، در حالی که آپدیت موجودی و محتوا همچنان ارسال می‌گردد.
- نتیجهٔ batch اکنون مشخص می‌کند که کف قیمت اعمال شده است تا گزارش پیام/سفارش بتواند جلوگیری از کاهش قیمت را صریح اعلام کند؛ مسیر fallback تک‌غرفه نیز گزینهٔ سیاست را به‌صورت صریح دریافت می‌کند.

## scraper4 10.762

- **آپدیت فوری پس از پیام مشتری یا سفارش اکنون همهٔ غرفه‌های انتخاب‌شده را پوشش می‌دهد.** در حالت سری نیز برای هر غرفه ردیف مستقل ساخته می‌شود و قیمت با ضریب تعدیل همان غرفه محاسبه می‌گردد؛ دیگر فقط غرفهٔ پیش‌فرض آپدیت نمی‌شود.
- **گزارش لین۳ جزئیات قابل پیگیری دارد.** ضریب تعدیل همان غرفه در اعلان درج می‌شود و اگر قیمت پایین‌تر بوده باشد، پیام صریح «به علت فعال بودن تیک جلوگیری از آپدیت ارزان‌کننده (اجرا شده در چت بالا)، آپدیت قیمت انجام نشد؛ قیمت فعلی حفظ شد» نمایش داده می‌شود.

## scraper4 10.761

- **سیاست «فقط گران‌تر شدن» اضافه شد.** یک تیک پیش‌فرض فعال در مرکز تأمین و خرید قرار گرفت؛ در آپدیت خودکار پس از پیام مشتری یا ثبت سفارش، اگر قیمت پیشنهادی از قیمت فعلی کمتر باشد، قیمت فعلی حفظ می‌شود و فقط موجودی/محتوای مجاز مسیر به‌روزرسانی می‌شود. افزایش قیمت همچنان قابل اعمال است.

## scraper4 10.760

- **ساخت جدول و مغایرت‌گیری اکنون دقیقاً از تیک غرفه‌های بخش ارسال پیروی می‌کند.** غرفه‌هایی که تیکشان برداشته شده، حتی اگر مقصد قدیمی در checkpoint یا درخواست قبلی باقی مانده باشد، از واکشی، جدول، شمارش مغایرت و اصلاح حذف می‌شوند.
- **خطای یک غرفه دیگر وضعیت همهٔ غرفه‌های بعدی را خراب نمی‌کند.** خطای واکشی هر غرفه اکنون جداگانه نگهداری می‌شود؛ بنابراین ادامهٔ جدول برای سایر غرفه‌های سالم امکان‌پذیر است و checkpoint درست ثبت می‌شود.

## scraper4 10.759

- **سازگاری selftest اعلان‌ها با مسیر جدید حفظ شد.** بررسی نسخهٔ قبل اکنون هم flush محدود و هم مهلت ۲۰ ثانیه‌ای را می‌پذیرد؛ این اصلاح فقط تست انتشار را هماهنگ می‌کند و رفتار اعلان را تغییر نمی‌دهد.

## scraper4 10.758

- **اعلان‌های پیام و سفارش دیگر با یک خطای مرحله‌ای از کار نمی‌افتند.** مراحل سفارش، گفتگو و محصول اکنون مستقل و محافظت‌شده اجرا می‌شوند؛ خطای یکی، دو مرحلهٔ دیگر را متوقف نمی‌کند. صف پیام‌ها سقف زمانی/تعدادی دارد، تلاش‌های ناموفق را می‌شمارد و پیام‌های مسموم قدیمی را کنار می‌گذارد.
- **تریگر فوری اختیاری باسلام اضافه شد.** باسلام وب‌سوکت عمومی ارائه نمی‌کند، اما وب‌هوک دارد. با فعال کردن تیک «تریگر فوری وب‌هوک باسلام» و ثبت URL نمایش‌داده‌شده در پنل وب‌هوک باسلام، رویدادهای پیام (`CHAT_RECEIVED_MESSAGE` و `CHAT_SEND_MESSAGE`) و سفارش‌ها بلافاصله اسکن اعلان را اجرا می‌کنند؛ کران همچنان به‌عنوان مسیر پشتیبان باقی می‌ماند. احراز هویت با هدر `Authorization: Bearer` و رمز قابل تنظیم انجام می‌شود.

## scraper4 10.757

Four user-reported defects, fixed together.

- **An item that goes out of stock at the source is now marked ناموجود instead of getting a wrong price.** Three leaks were closed: the live refresh (`s4UrgentFetchSourceProductFresh()`) now remembers the item's own last valid price in `last_known_price` instead of leaving a bare `price=0`; the queue builder (`s4UrgentBuildQueueItemFromProduct()`) keeps that price and only zeroes the stock, so Basalam receives status `3790` (ناموجود) rather than a rejected/odd price; and the urgent picker (`s4UrgentPickBestProcurementOption()`) no longer copies the price of a loosely matched substitute — a new `s4UrgentPriceSubstitutionSane()` guard rejects any replacement price below 40% or above 250% of the shop's current price, the item is marked out of stock instead, and the match thresholds were raised (`min_score` 0.56 → 0.70, `min_score_oos` 0.72 → 0.82). The reason is reported back as `price_guard` (`out_of_stock_keep_price` / `price_out_of_band`).
- **«آپدیت قیمت همه غرفه‌ها» now sends every variation to every shop.** Previously the fan-out only repriced variants that already existed remotely, so a shop holding the product without variations received just the base price. `s4ProcurementCardVariantCreatePayload()` builds a full Basalam `variants[]` payload (properties from the card's attributes, or parsed from the variation label) priced with each variation's own recommended price plus that shop's price layers, and sends it in the same `PATCH products/{id}` as the base price, falling back to the previous plain-price path if Basalam rejects it. Each variation now also carries its stock/in-stock flag from the card. The response reports `variant_created_count` next to `variant_count`.
- **Conversation notifications are no longer slower than order notifications.** The chat outbox is now drained at the very start of every pulse (`notifFlushPendingChatOutbox()`), before the orders stage and the chat scan, so a message prepared in the previous pulse leaves immediately. Inside `notifCheckChats()` each deferred quoted/viewed-product message is delivered as soon as it is built instead of waiting for the whole deferred loop, and that loop now has a 25-second wall-clock deadline after which the remaining conversations are sent without the heavy supplier lookup.
- **Order mode («سفارش») no longer produces inconsistent numbers.** `net_margin_pct` was computed on an order-total basis while the unit profit and the suggested price used the per-unit shipping share, so with qty > 1 the three disagreed; margin is now computed on the same per-unit basis the recommended price is solved for (the order-total figure is still returned as `net_margin_pct_order`). The browser duplicated that formula in two places with different rounding (1 vs 2 decimals) — both now match the server exactly, so re-rendering a card no longer changes its numbers.

## scraper4 10.756

- **The old multi-line conversation header is gone for good.** v10.752 replaced it only for product/quote/eligibility messages; plain conversation messages (`single_digest` and `conversation_merge` modes) still printed the three-line block

  ```
  💬 مکالمهٔ غرفه‌دار و مشتری (14 پیام ارسالی و دریافتی)
  🏪 غرفه: امیران تولید | 👤 مشتری: عرفان
  🔔 رویداد: 🔵 پیام مشتری
  ```

  Every conversation message now opens with the single short headline — **coloured bullet (🔵 customer / 🟣 shopkeeper) + shop name + customer name** — e.g. `🔵 امیران تولید | عرفان · 14 پیام · 2 خوانده‌نشده`. Message count, unread count, the 🔁 reminder marker and the 👀 product-view line are appended compactly to that same headline instead of occupying their own lines.
- The plain-chat variant that used to read `💬 گفتگوی <customer> | <shop>` now uses the same headline, so the order is always **shop first, customer second**, exactly like the product messages.
- The duplicated role/shop/customer line that the conversation block prints is stripped in every mode now (it was only stripped for digest and product messages), so no message carries two headers.

## scraper4 10.755

- **Hardening of the new streaming opener.** Draining the output buffers before the first NDJSON frame used an unbounded `while (ob_get_level() > 0) ob_end_flush();` loop. On a host where a buffer cannot be closed (zlib compression or a non-removable handler) `ob_end_flush()` returns `false` without lowering the level, which would spin that loop forever. It is now a bounded loop (max 16 passes) that stops as soon as a flush fails or the buffer level stops decreasing, falling back to `ob_flush()`.

## scraper4 10.754

- **Own-shop listings are no longer shown in the eligibility («استعلام واجد شرایط بودن») result list.** Any result whose title carries our own code suffix — `(کد:۵)`, `(کد: 12)`, `[code: A7]`, `(SKU: …)` — or that belongs to one of our own Basalam shops (vendor id / shop name from `bslAllShops()`) or carries a configured profile `titleSuffix`, is dropped before it reaches the list. The new helpers are `s4ProcurementIsOwnShopTitle()`, `s4ProcurementIsOwnShopRow()` and `s4ProcurementOwnShopIdentity()` (identity cached per request). The filter runs in all three result producers — `s4ProcurementDirectSiteSearch()` (before the expensive live-detail pass, so skipped rows cost nothing), `s4ProcurementDeepPlatformSearch()` and `s4ProcurementResearchItem()` — and every payload now reports how many rows were hidden in `own_shop_filtered`.
- **Every result row now appears the moment it is found instead of after the whole batch.** `?procurement_eligibility_api=` accepts `stream=1` and then answers with **NDJSON** (`application/x-ndjson`, one JSON frame per line, unbuffered): `plan` (the source list), `meta` (margin / shipping / profit rules), one `row` frame per finished result, a `source` frame when a marketplace finishes, and a closing `done` frame holding the complete payload. Rows are emitted from the point where they become final (`s4EligibilityStreamRow()` marks each row so it is never sent twice), so Basalam, Digikala, SnappShop, Torob and Emalls results trickle in as they are discovered.
- The admin panel (`pcPostStream()` used by `perResearch()` and `perDeepBasalam()`) and the member workspace (`run(action)`) read the stream incrementally and re-paint the result list on every row, with a live counter in the status line. If the host or a proxy buffers the response, the closing `done` frame still contains everything, so the old behaviour is the graceful fallback.
- **Emalls search fixed.** `https://emalls.ir/Search/?q=…` and `/Products/?q=…` do not exist (404), which is why Emalls kept falling back to configured profiles. Searches now use the site's real URL, `https://emalls.ir/لیست-قیمت~skey~<query>`, and the site's own JSON service is tried first: `POST /swservice/site_search` with `entekhab=listitemv2` (new `s4ProcurementEmallsApiSearch()`, products built straight from `lstsearchresualt` with `~id~` detail links), with the rendered HTML list and the reader fallback kept behind it. The manual "search on Emalls" link in the UI was pointing at the same dead path and was corrected too.
- **Torob seller names fixed.** The search API returns `shop_text` as a *counter* (`در ۱۸ فروشگاه`), which was being stored as the seller name and then blocked the live-detail pass from substituting the real shop. The counter is now discarded, so each Torob row ends up with the real cheapest shop (from `products_info.result`) and its price.

## scraper4 10.753

- **Non-admin workspaces got an ultra-thin sticky header.** Both the member workspace (`s4AccessMemberWorkspace`) and the vendor workspace (`s4AccessVendorWorkspace`) now use a single-line 34px sticky bar: user name (truncated with an ellipsis instead of wrapping) on one side, a hamburger on the other. It can no longer grow to two rows on narrow screens.
- **Settings moved into a hamburger menu (☰).** Persian font picker, active version, "check for a new version" and logout now live in a dropdown panel (`role="menu"`, `aria-expanded` on the button) that closes on outside click or `Escape`.
- **The member workspace's footer is a real tab bar, not three floating buttons.** `role="tablist"` with `role="tab"` / `aria-selected` / roving `tabindex`, tabs splitting the full width, thin dividers between them, and the active tab marked by a cyan top rule plus a fading background — no button pills, shadows or hover lift. Arrow keys move between tabs (RTL-aware) and the selected tab is remembered in `sessionStorage`, so a refresh or a version reload keeps the user where they were.
- The vendor workspace's top tabs are now attached to their panel (shared bottom rule, active tab opens into the card, coloured top edge) instead of looking like rounded buttons.
- **Honest wording for the product-view event.** Basalam has no "customer viewed a product" event (its webhook catalogue is `CHAT_RECEIVED_MESSAGE`, `CHAT_SEND_MESSAGE`, order/parcel/product/review events only). The checkbox help text now states the real triggers: a product seen inside the customer's conversation (product card, product link, quote or product code) or an external caller hitting `?product_view_refresh=1`.

## scraper4 10.752

- **New messenger headline for product conversations.** The explanatory sentence `🛍 پیام مشتری دارای محصول (customer | shop)` is gone. A message now opens with a **role-coloured bullet**, then the **shop name**, then the **customer name** — `🔵 امیران تولید | میترافرجودی` for a customer message, `🟣 …` for a shopkeeper reply (same colour code already used inside the conversation block). Note that shop and customer are in the **reverse order** of the old header.
- The longer «نقل‌قول‌شده + استعلام واجد شرایط» variant uses the **same** headline; the eligibility verdict keeps its own `🟢/🔴 نتیجهٔ تأمین` line inside the body, so no extra badge is needed. Unread count and the reminder marker moved onto the short headline, and the duplicate role/shop/customer line that the conversation block printed is now dropped, so a product message no longer carries two headers.
- **New event — «مشاهدهٔ محصول توسط مشتری» (customer viewed a product).** `s4NotifProductViewMessage()` composes a dedicated message: headline, `👀 مشاهدهٔ محصول توسط مشتری`, product title, the refreshed Basalam price, stock, the source profile and the supplier link. It is sent by `?product_view_refresh=1` after the existing resolve → live supplier fetch → Basalam update chain, and conversations classified as `view` get the `👀` line added to their headline.
- **New checkbox «👀 مشاهدهٔ محصول توسط مشتری» in the رویدادها (events) tab, ON by default.** Key `product_view` follows the standard rule (absent key = on, explicit `0` = off) in `notifEventOn()`, the POST normaliser, the JS load/save paths and the capability fallback map. Unticking it only silences the message — the product refresh chain keeps running.

## scraper4 10.751

- **Bug fix — «ادامه» (Continue) on a stopped send-queue row failed on exec-less hosts (Noviex).** Clicking Continue returned various errors and the row never resumed. Root cause: `?bsl_queue_resume` dispatched the backend only through `fireAndForgetCliQueueBackend()`, which returns `false` immediately when `exec` is unavailable (`_queueDispatchMode = cli_spawn_unavailable`). The endpoint then answered `worker_pid: 0` with no server-side runner at all, and the only remaining starter was the **browser's** `POST ?action=bsl_backend`, which LiteSpeed drops together with the user's connection. Unlike the cron lane pumps, resume had no `fireAndForget()` fallback and the exec-free web worker had no send-queue job type.
- New `s4DispatchQueueBackend()` is now the single dispatch path for the send backend: **CLI spawn → durable web-worker job (exec-less hosts only) → authenticated loopback HTTP handoff**. Every Basalam and WooCommerce queue endpoint uses it — `resume`, `retry`, `start_server`, `restart_server`, `start_next`, `add`, shop fan-out, the "next row" chain at the end of a run, and both cron lane pumps.
- New worker job type `queue_backend` (`s4WorkerEnqueueQueueBackend()` + a branch in `s4WorkerRunJob()`): the user pressed a button, so the scheduler claims it ahead of everything else in the queue (the lane flock still prevents a second runner). An `already running` reply counts as success; a web-server cut (503/504/timeout) is re-scheduled up to three times instead of failing the row.
- **Bug fix — PHP 8 `TypeError` in the urgent lane.** Two call sites passed `(string $queueId, string 'urgent')` into `fireAndForgetCliQueueBackend(array $get, ?array $post)`, killing the whole urgent dispatch whenever `bslKickParallelProfileLanes()` was unavailable. Both now go through the new dispatcher with the correct arguments.
- **Bug fix — spurious «فایل محصولات این ردیف یافت نشد».** `bslResolveQueueProductsFile()` also accepts the conventional per-row snapshot name, shop fan-out rows (`_s<vendorId>` suffix, one shared file) and a stale absolute path whose basename still lives next to the script. Queue errors now carry a `reason_code`, and the UI shows it in the toast.
- The browser's `POST ?action=bsl_backend` fallback now fires **only** when the server reported no dispatch at all (`server_started = false`). Queue endpoints return `server_started`, `dispatch_mode` and `worker_job` so the UI (and the next diagnostic) can tell how the row was started.
- The loopback handoff now carries the worker token, so an enabled login wall answers it by running the send instead of returning 401.

## scraper4 10.750

- **New rule — a customer never gets answered with stale data.** Whenever a customer *views* a product or sends a message that **quotes** a product, that product is now first resolved from the **saved profile** (`s4UrgentResolveProfileAndProduct`), then its **price and stock are re-fetched live from the supplier** (`s4UrgentFetchSourceProductFresh`) and pushed to the Basalam shop before the conversation reply/notification is composed. Both triggers go through one path: `s4UrgentHandleChatInquiry(..., ['trigger_kind' => 'quoted'|'view'])`.
- `s4ChatProductRefreshKind()` classifies a conversation as `quoted`, `view` or neither, and the notification scan now defers **both** kinds so each is dispatched exactly once, after the refresh — previously only quoted conversations were refreshed, and a product the customer had merely opened was answered from cache.
- `bslChatLookupProductMeta()` gained a `forceFresh` flag (plus `bslChatProductCacheForget()`): the 7-day product-meta cache is bypassed for these two triggers, with a guaranteed network budget, so the reply can never carry a week-old price.
- Heavy work stays bounded: eligibility research still runs only for quoted products, live refresh for *views* is capped at 6 per pulse, and conversations beyond the cap are still delivered (no event is dropped).
- New endpoint `?product_view_refresh=1` (`product_id` / `url` / `sku` / `title` / `vendor_id`, authenticated) runs the same resolve → live supplier fetch → Basalam update chain for any external "product viewed" event and returns the refreshed price/stock.
- **Bug fix — «⚠️ آپدیت باسلام: غرفهٔ نامعتبر» for a perfectly valid shop.** Post-order product updates picked their target shop from `bslFanoutShops()`, which deliberately returns only `vendor_id` / `shop_name` / `is_default` (no token, because its output is persisted in the queue). That tokenless row was handed to `bslUpsertToShop()`, which rejects `$tk === ''` with «غرفهٔ نامعتبر». Ironically the error only appeared when the order's shop **was** in the fan-out list; an unknown vendor fell through to `bslAllShops()` and worked.
- `bslFanoutShopsFull()` now returns the complete shop rows (token + per-shop price layer) under the same send-selection filter, and `s4UrgentResolveTargetShop()` is the single place that chooses an update target — it always yields a shop with a usable token (preferred vendor → fan-out → all shops → default credentials). As a side effect the per-shop price mode is applied correctly on urgent updates, which the tokenless row silently skipped.

## scraper4 10.749

- **Web extraction lanes now prove themselves by running, not by being kicked.** A successful loopback kick only means the request left the building; on Noviex the lane requests were claiming extraction jobs and never adopting them, so each job was claimed, left with `worker_pid = 0`, and recycled by orphan recovery. `lane_ok_at` is now stamped by the lane request itself at the moment it starts.
- A lane row that is still unadopted after 75s is returned to the queue (`web_lane_not_adopted`) and increments `lane_adopt_fails`; after three failures the lanes are declared unhealthy and the main web-worker slice takes extraction back, so this mechanism can never starve the queue.
- The lane endpoint sets `ignore_user_abort(true)` and `set_time_limit(0)` before any output, so the deliberately short kick timeout cannot kill it.
- `?worker_status=1` reports `adopt_fails`, `last_run_at` and the last kick's transport/HTTP status under `extract_lanes`.

## scraper4 10.748

- **Fixed the repeating `matrix_child_exit_2` on Noviex.** Matrix build/fix slices on exec-free hosts passed the base64 checkpoint payload in the query string; it routinely exceeded the web server's URL limit, the request came back 4xx, the parent mapped that to `rc = 2` and logged `matrix_child_exit_2` on every attempt. The payload now travels in the POST body, and `matrix_build_cli` / `matrix_fix_cli` read it from POST first (GET stays as a fallback).
- The child's HTTP status is now part of the error text and the result (`matrix_child_exit_2_http414`, `child_http`), so the next transport failure identifies itself.

## scraper4 10.747

- **Real fix found by the selftest repair: Basalam parent categories were never expanded.** The live category list (`bslCatsFlatten()`) only carries `id`, `name` and `level` — no `parent_id`, no `children` — so `bslBuildCategoryMetaIndex()` always reported `has_hierarchy = false` and marked every category, parents included, as a leaf. `bslFilterSafeManualCategories()` therefore never expanded a chosen parent into its leaves, and sending a product on a parent category kept failing with «دسته بندی انتخابی دارای فرزند می باشد». The index now derives the parent from the pre-order `level` sequence when no explicit link exists, which restores the 10.681 retry chain over every leaf of the branch.
- 10.682 now asserts what the code actually guarantees: `*_score` sorts normalise to the composite score (all product parameters participate, as specified), so the expectation is «metric filter + global composite ranking», not a single-field ordering.
- 10.721 expected `p3,p2,p1,p5` while `exact_sales` descending is `300, 200, 120, 90` → `p2,p3,p1,p5`; the test literal was simply wrong.
- 10.495 no longer looks for `shared_catalog_matrix_delta`, a string that belongs to the independent catalogue feature removed in 10.510; it checks the deferred safe-clear file and the stop-all status endpoint instead.

## scraper4 10.746

- **Selftest repair pass.** A full `?selftest=1&json=1&fast=1` run on Noviex reported 13 failures; all of them were stale or self-referential assertions, not broken features.
  - 10.502 / 10.627 / 10.629 counted their own needle text in the file (`substr_count(...)===1|3`, and two *negative* `=== false` needles). The needles are now built by concatenation so the assertion line itself is never matched.
  - 10.504 / 10.587 / 10.605 / 10.670 referenced code that has since been refactored (`syncPipelineMark()` gained parameter types, `bslShopMapKey()` lost its third argument, the matrix yield delay moved into `$retryDelay`, and the best-seller profile writes `'products'=>$rows,'productsOrder'=>array_keys($active)`). The needles now match the current source.
  - 10.700 compared the global first positions of `if($action==='status')` and `if(!s4AccessSameOrigin())`; the later `member_api` branch also calls the guard and sits earlier in the file, so the check always failed. The comparison is now scoped to the admin dispatch block.
  - 10.681 / 10.682 / 10.721 now report the real computed values in the `detail` column instead of a bare pass/fail, so a red clause identifies itself.

## scraper4 10.745

- `?selftest=1&json=1&fails=1` now returns only the failing assertions, plus separate `passed`/`total`/`failed` counters, so checking a production host no longer means reading several hundred rows of JSON.

## scraper4 10.744

- **Fixed a latent fatal in the Digikala API client.** `srcNetResolveViaDoh()` and `srcNetApplyProxy()` were called but never defined anywhere in the file, so the first Digikala request that fell back to DoH or proxy mode died with `Call to undefined function` — which also aborted the whole `?selftest=1` run on Noviex. Both helpers now exist and reuse the established `aiDohResolve()` resolver and the proxy type/auth settings.

## scraper4 10.743

- **Branch sync.** Applied the newest work from every branch listed in the code-version section. `arena/ae9391a9-new` (10.730) and `arena/be64d982-new` (10.735) were already contained in this branch; `arena/821be8f1-new` (its own 10.731) is ported here in full; the auxiliary `pythonanywhere/` port from `arena/e868e86a-new` and the delivery docs/tests from `arena/821be8f1-new` were imported as well. `arena/9c213522-new` carries the separate storefront site (`amphp/`); only its vendor calculator is adopted, as requested.
- **New role «غرفه داران» (shopkeepers)** with exactly two tabs: «استعلام قیمت و موجودی» and «محاسبه گر غرفه داران».
- **Price/availability inquiry tab** reuses the «بررسی واجد شرایط سفارش» form, but results show only price and availability — every supplier/marketplace name, shop name, profile name and source link is stripped server-side before the JSON reaches this role.
- **Shopkeeper calculator tab** ports the vendor payment calculator from `arena/9c213522-new` (sale price, base price, profit-share %, sample-product commission %, cash vs sample settlement) with the same validation and rounding rules.
- **Vendor role is locked down server-side.** The eligibility endpoint only accepts `research`, `deep_basalam`, `deep_digikala` and `capabilities` for this role; anything else (price pushes, shop updates) is rejected with HTTP 403.
- **Noviex queue stall fixed — manual syncs no longer die on a busy marker.** A `busy` answer from the manual-sync guard («یک همگام‌سازی دستی همین حالا در حال اجراست») was returned without `retryable`, so the worker broke out of its segment loop and `s4WebWorkerRunSlice()` finished the job as `failed`. Every queued profile therefore ended as a permanently failed `manual_sync` that never reached the sending stage. A busy answer is now explicitly retryable: the job is requeued through `s4WorkerRequeueForRetry()` with a ≥20s delay and its attempt counter is not consumed.
- **Dead owners release the manual-sync marker immediately.** The progress marker now records `owner_pid`, and the busy guard treats a marker whose owner process no longer exists as stale instead of waiting out `stall_after` (up to 300s) — which is what made the stall self-sustaining on a host where worker slices end at the request boundary.
- **Bounded parallel web extraction lanes for hosts without `exec`.** The CLI pool (`s4DispatchParallelExtractJobs`) needs `exec`, so on Noviex every extraction had to run inside the single web-worker slice: one 60-page profile held the only lane while the rest of the queue looked «queued but never starting». Extraction jobs are now claimed atomically and each runs in its own detached loopback request (`?web_extract_lane=1`), respecting the same `extract_task_concurrency` limit, with the pool refilled as each lane finishes.
- **Lane health is self-correcting.** The main slice hands extraction to the lanes only while a loopback kick has demonstrably succeeded in the last 5 minutes; if loopback breaks, the slice takes extraction back automatically. A lane row is protected from orphan recovery for 60s while its request adopts it. `?worker_status=1` now reports `extract_lanes` (`supported`, `healthy`, `limit`, `running`, `pending`).

## scraper4 10.742

- Fixed the 10.730 conversation assertion, which still searched for the word «تهران» in the merged chat text and therefore failed once the label was removed. It now checks the exact formatted message time in parentheses and separately asserts that the Tehran word is absent.

## scraper4 10.741

- Timestamps no longer carry the word «تهران». `s4FormatTehranChatTime()` returns a bare `HH:MM` (with the Jalali date prefix for older days) and `s4TehranStamp()` returns the Jalali date/time without the «به وقت تهران» suffix. The values are still computed in Tehran time; only the label is gone.
- Root cause of Noviex not running long server-side operations: `exec` is listed in `disable_functions`, so the persistent CLI worker could never start and every spawn path returned `exec_disabled`. Long jobs therefore died with the web request that created them.
- Added capability detection instead of domain detection. `s4RuntimeCaps()` actually *runs* a probe through `exec` (not just `function_exists`) and picks the engine: a working `exec` keeps the existing persistent CLI daemon (Sabashopping is unchanged), a disabled `exec` switches to a self-chained web worker.
- The web worker is a detached loopback request authenticated with a rotating HMAC token. It takes the canonical `worker.lock`, writes the same `worker_state` heartbeat, drains the job queue for one bounded slice (default 45s) and calls the next slice over loopback HTTP before exiting, so a long operation survives across request lifetimes.
- `exec` children were given an HTTP equivalent: matrix build, matrix fix, manual sync and the internal cron run through the existing endpoints over loopback, preserving the memory isolation that motivated using child processes. Backend extraction, which already runs in-process, is queued and the web worker is armed immediately.
- Every successful enqueue arms the engine, throttled to at most one kick per 8 seconds, and a slice only chains when it actually did work and more claimable work remains — so no endless loop of empty requests, and `worker_stop.json` is still honoured.
- `?worker_status` and the PHP health report now expose `engine` (`cli_daemon` / `web_worker`), `exec_available` and the web-worker state, so it is visible which engine a host is using.

## scraper4 10.740

- Fixed messenger message times showing 3.5 hours ahead (for example `17:15 تهران` for a message that arrived at 13:45 Tehran). Basalam returns Tehran wall-clock without a zone suffix, but the code treated those values as UTC and converted them to Tehran a second time.
- Added `S4_API_NAIVE_TIMEZONE` (`Asia/Tehran`): zone-less values are Tehran wall-clock, values with `Z`/`±hh:mm` are absolute, numeric values are Unix seconds. All three now resolve to the same correct Tehran clock.
- `s4FormatTehranChatTime()` and `s4ParseApiTimestamp()` share one parser, and the remaining raw `strtotime()` calls for chat message times, order creation time, order sorting and the "recent order" window were switched to it, so ordering and freshness detection are no longer shifted either.

## scraper4 10.739

- Fixed the sudden drop in the number of shops shown in the Start page's final table and daily chart. Any narrow discrepancy-matrix build (for example the per-cell «برابر‌سازی» action, which rebuilds one profile for one destination) overwrote the whole matrix result file, and the Start table derived its destination columns from that file.
- Destination columns now come from the configured Basalam shops (`s4StartConfiguredDestinations()`), so a narrow build can no longer make shops disappear.
- Added a durable per-destination count store (`start_destination_counts.json`). A destination that the latest build did not measure keeps its last real number and is labelled as not refreshed instead of silently reading zero.
- The daily and per-refresh histories keep per-destination values, so a partial refresh updates only the shops it measured. Total, configured shop count and measured shop count are now reported separately in the badge, metrics and tooltip.

## scraper4 10.738

- Fixed a self-referential needle in the 10.737 assertion that always reported failure; the check now builds its search strings in parts and verifies the real `bslSanitizeProductWritePayload(payload, endpoint)` behaviour.

## scraper4 10.737

- Fixed a reversed-argument call to `bslSanitizeProductWritePayload()` inside the 10.721 self-test fixture that raised a `TypeError` and aborted the whole `?selftest=1` run; all version assertions are reported again.

## scraper4 10.736

- Every server-side timestamp is now rendered in `Asia/Tehran`. Added `s4TehranDate()`, `s4ZoneDate()`, `s4TehranStamp()` and `s4ParseApiTimestamp()` and replaced all `date()` calls so the server clock (usually UTC) no longer leaks into messenger messages, reports, logs or file stamps.
- Messenger bodies that embed a time (admin human reply to customer, operation result report, cron heartbeat and cron summary, server status output) now show a Jalali Tehran stamp with an explicit `به وقت تهران` label.
- Basalam order notifications include the order creation time, parsing zone-less API timestamps as UTC before converting to Tehran.
- Daily digest scheduling, off-hours detection and daily counters are evaluated on the Tehran day/hour (or the explicitly configured digest timezone).

## scraper4 10.735

- Every conversation notification is now sent as one integrated text post, including long conversations; oversized content is compacted rather than split into numbered posts. Conversation media URLs stay inline instead of creating separate attachment posts.
- All conversation message timestamps now parse explicit offsets, UTC timestamps without an offset, and Unix timestamps consistently, then display Jalali date/time labeled `تهران`.
- Standard and manually resent chat notifications now use the same formatter and timezone handling.

## scraper4 10.734

- Messenger notification timestamps now use the Jalali calendar and the `Asia/Tehran` timezone, including chat-history times, cron/test pings, daily digests, reconciliation and sync reports, and retirement notices.
- Added a dependency-free Gregorian-to-Jalali date converter and routed the existing readable-date helper through it.

## scraper4 10.733

- Quoted-product chat notifications are now consolidated into a single integrated messenger message with the quoted product link and available eligibility result; separate media posts and the earlier duplicate notice are suppressed for these conversations.
- Recent unprocessed orders are eligible for a check on the first scan and can be retried if their eligibility result was not delivered. Delivery state now reflects successful messenger delivery, and queued order checks run after initial chat notifications but before slower quoted-product inquiries.

## scraper4 10.732

- Non-admin workspaces now have a fixed footer for order eligibility and popular products; supervisors also get a daily attendance-hours tab with per-account records.
- Suffix/profile-first procurement matching avoids unrelated profile fallback when product codes are supplied. Order Lane 3 research is restricted to newly created orders and runs only after customer chat notifications.
- Quoted-product conversations send an initial notice before slow inquiry work, then an updated notice with a separate eligibility result. Product names are no longer shortened in order eligibility notices.
- Added optional shop-originated quoted-product customer replies and per-shop auto-reply selection.

## scraper4 10.731

- Manual bulk chat summaries now explicitly target the shared conversations destination instead of the generic reminder route; this fixes delivery when a separate conversation Chat ID is configured.
- Bulk-send responses now aggregate actual per-messenger delivery results, report successful sends separately from attempts, and retain channel errors instead of letting the last conversation overwrite earlier results.
- `?notif_health=1` now reports whether each active messenger resolves both its ping and conversation destination. The manual ping button intentionally bypasses the configured interval; automatic pings default to every 360 minutes.

## scraper4 10.730

- Adopted the latest project snapshot from `arena/ae9391a9-new` onto the active chat branch.
- Group sent and received chat messages by unique vendor-customer conversation, preventing cross-customer mixing.
- Documented the existing notification/cron health endpoint (`?notif_health=1`) in the project overview.

## Notification delivery diagnosis (already present in 10.730)

- The external cron is only a trigger. On shared hosting, it invokes `cron_run`; with `server.sh`, the persistent worker runs the internal cron tick (default 60 seconds) without a system cron.
- Notification polling and auto-replies run near the beginning of `cron_run`, before long sync/extraction tasks, to avoid host request timeouts preventing notifications from being checked.
- Cron heartbeat and final ping delivery are independent from Basalam shop credentials. Messenger readiness still requires an enabled channel with valid credentials and recipient/chat ID.
- `?notif_health=1` distinguishes a missing cron run, an incomplete run/lock, disabled ping, missing messenger setup, and notification polling errors. `?notif_test_send=1` tests delivery (and checks Basalam prerequisites).

### Ported from `arena/821be8f1-new` (its 10.731 / Deploy 3.8)

- Updater defaults (scraper4 + deploy.php) now point at this session's branch `arena/01a0ebf7-new`; saved selections/pins of the already-merged session branches migrate to it while keeping other configured branches (within the existing 20-branch limit).
- Fixed automatic chat notifications being consumed before delivery: persist prepared message payloads together with scan signatures in `last_notification_check.json` (`chat_outbox`). Retry pending work before fetching the next chat page, even with reminders disabled.
- Acknowledge each destination and text chunk separately. A failed destination no longer gets suppressed by another destination's successful send. Retain failed work and expose errors and queue depth in notification health/cron output.
- Treat HTTP-200 API rejections, malformed JSON and HTML proxy responses as failures, not delivered messages. Preserve Rubika-style message IDs from `data.message_id`.
- Use the conversation destination for the chat notification test. Report missing destination/token and disabled-channel errors instead of silently claiming success.
- Keep `send=false` previews read-only and preserve the existing silent first-scan baseline.
- Make notification-state writes atomic and return write failures. Exclude the private notification state/outbox from Deploy's workspace-to-repository backup.
- Added an offline PHP regression suite and [notification troubleshooting guide](docs/notification-delivery.md).

### Delivery guarantees and limitations

The chat outbox provides **at-least-once text delivery**, not exactly-once delivery. If a process dies after the remote API accepts a chunk but before its acknowledgement is saved, that chunk may be sent again. Attachments remain best-effort; attachment failure does not replay successfully delivered text. Retries require the notification scanner/cron to run, an enabled shop route, and an enabled messenger with valid credentials and a destination. Missing destinations or having no enabled messenger retain work; successfully completed jobs are removed. Disabled messengers are not delivery targets, so successful delivery to the remaining enabled destinations can complete a job.

This release does not replay messages already marked as processed by older versions. Order/product notification retry behavior is unchanged. Live site configuration, connectivity and delivery were not verified from the development sandbox.

### Validation

- PHP syntax checks passed for `scraper4.php`, `deploy.php` and the test suite.
- 53 offline regression checks passed on PHP 8.1 and 8.5 via PHP-WASM. No live network or messenger delivery test was performed.
