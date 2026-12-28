// Static AI catalogs — ports of autoFreeToolModels(), autoProviderInfo(),
// autoModelTags(), autoTaskCatalog() and autoIntervals() from the legacy PHP.
export const AI_FREE_MODELS = [
 {
  "id": "llama-3.3-70b-versatile",
  "name": "Llama 3.3 70B",
  "provider": "groq",
  "context": 131000,
  "limit": "۳۰/دقیقه · ۱۰۰۰/روز · ۱۲K توکن‌بردقیقه",
  "note": "قوی‌ترین انتخابِ رایگان برای ایجنت؛ ابزارها را قابل‌اعتماد صدا می‌زند",
  "quality": 5,
  "tag": "balanced"
 },
 {
  "id": "moonshotai/kimi-k2-instruct",
  "name": "Kimi K2",
  "provider": "groq",
  "context": 262000,
  "limit": "۶۰/دقیقه · ۱۰۰۰/روز",
  "note": "حافظهٔ ۲۶۲ هزارتایی؛ بهترین گزینه برای فهرست‌های خیلی بلند",
  "quality": 5,
  "tag": "longctx"
 },
 {
  "id": "openai/gpt-oss-120b",
  "name": "GPT-OSS 120B",
  "provider": "groq",
  "context": 131000,
  "limit": "۳۰/دقیقه · ۱۰۰۰/روز · ۸K توکن‌بردقیقه",
  "note": "مدلِ بازِ OpenAI؛ در ساختِ آرگومانِ ابزار دقیق است",
  "quality": 5,
  "tag": "balanced"
 },
 {
  "id": "openai/gpt-oss-20b",
  "name": "GPT-OSS 20B",
  "provider": "groq",
  "context": 131000,
  "limit": "۳۰/دقیقه · ۱۰۰۰/روز · ۸K توکن‌بردقیقه",
  "note": "نسخهٔ کوچک‌تر؛ سهمیهٔ کمتری می‌سوزاند",
  "quality": 4,
  "tag": "fast"
 },
 {
  "id": "qwen/qwen3-32b",
  "name": "Qwen3 32B",
  "provider": "groq",
  "context": 131000,
  "limit": "۶۰/دقیقه · ۱۰۰۰/روز",
  "note": "فارسی را نسبتاً خوب می‌فهمد؛ گزینهٔ خوبِ میان‌رده",
  "quality": 4,
  "tag": "balanced"
 },
 {
  "id": "llama-3.1-8b-instant",
  "name": "Llama 3.1 8B Instant",
  "provider": "groq",
  "context": 131000,
  "limit": "۳۰/دقیقه · ۱۴۴۰۰/روز · ۶K توکن‌بردقیقه",
  "note": "سخاوتمندترین سقفِ روزانه؛ برای کارهای ساده و پرتکرار",
  "quality": 3,
  "tag": "fast"
 },
 {
  "id": "groq/compound",
  "name": "Groq Compound",
  "provider": "groq",
  "context": 131000,
  "limit": "۳۰/دقیقه · ۲۵۰/روز",
  "note": "سامانهٔ ترکیبی با جست‌وجوی وبِ داخلی؛ سقفِ روزانه کم",
  "quality": 4,
  "tag": "agentic"
 },
 {
  "id": "groq/compound-mini",
  "name": "Groq Compound Mini",
  "provider": "groq",
  "context": 131000,
  "limit": "۳۰/دقیقه · ۲۵۰/روز",
  "note": "نسخهٔ سبکِ ترکیبی؛ سریع‌تر ولی کم‌دقت‌تر",
  "quality": 3,
  "tag": "agentic"
 },
 {
  "id": "gemini-2.5-flash",
  "name": "Gemini 2.5 Flash",
  "provider": "gemini",
  "context": 1000000,
  "limit": "۱۵/دقیقه · ۱۵۰۰/روز",
  "note": "بهترین نسبتِ سقف به کیفیت؛ حافظهٔ ۱ میلیونی",
  "quality": 5,
  "tag": "longctx"
 },
 {
  "id": "gemini-2.5-flash-lite",
  "name": "Gemini 2.5 Flash-Lite",
  "provider": "gemini",
  "context": 1000000,
  "limit": "۱۵/دقیقه · ۱۵۰۰/روز",
  "note": "سریع‌تر و سبک‌تر؛ برای کارهای تکراریِ روزانه",
  "quality": 4,
  "tag": "fast"
 },
 {
  "id": "gemini-2.0-flash",
  "name": "Gemini 2.0 Flash",
  "provider": "gemini",
  "context": 1000000,
  "limit": "۱۵/دقیقه · ۱۵۰۰/روز",
  "note": "نسلِ قبل ولی هنوز پایدار و ابزاردار",
  "quality": 4,
  "tag": "balanced"
 },
 {
  "id": "gemini-2.0-flash-lite",
  "name": "Gemini 2.0 Flash-Lite",
  "provider": "gemini",
  "context": 1000000,
  "limit": "۳۰/دقیقه · ۱۵۰۰/روز",
  "note": "ارزان‌ترین از نظر سهمیه؛ سقفِ دقیقه‌ایِ بالاتر",
  "quality": 3,
  "tag": "fast"
 },
 {
  "id": "gpt-oss-120b",
  "name": "GPT-OSS 120B (سربراس)",
  "provider": "cerebras",
  "context": 131000,
  "limit": "۳۰/دقیقه · ~۱M توکن/روز",
  "note": "تولیدِ فوق‌سریع (~۳۰۰۰ توکن/ثانیه)؛ برای کارهای طولانی",
  "quality": 5,
  "tag": "fast"
 },
 {
  "id": "qwen-3-235b-a22b-instruct-2507",
  "name": "Qwen3 235B",
  "provider": "cerebras",
  "context": 131000,
  "limit": "۳۰/دقیقه · ~۱M توکن/روز",
  "note": "بزرگ‌ترین مدلِ رایگانِ سربراس؛ استدلالِ قوی",
  "quality": 5,
  "tag": "balanced"
 },
 {
  "id": "qwen-3-32b",
  "name": "Qwen3 32B (سربراس)",
  "provider": "cerebras",
  "context": 131000,
  "limit": "۳۰/دقیقه · ~۱M توکن/روز",
  "note": "میان‌ردهٔ سریع",
  "quality": 4,
  "tag": "fast"
 },
 {
  "id": "llama-3.3-70b",
  "name": "Llama 3.3 70B (سربراس)",
  "provider": "cerebras",
  "context": 131000,
  "limit": "۳۰/دقیقه · ~۱M توکن/روز",
  "note": "همان Llama با سرعتِ سربراس",
  "quality": 4,
  "tag": "balanced"
 },
 {
  "id": "mistral-large-latest",
  "name": "Mistral Large 3",
  "provider": "mistral",
  "context": 256000,
  "limit": "~۱/ثانیه · ~۱B توکن/ماه",
  "note": "قوی‌ترین مدلِ میسترال؛ فراخوانیِ ابزارِ موازی دارد",
  "quality": 5,
  "tag": "balanced"
 },
 {
  "id": "mistral-medium-latest",
  "name": "Mistral Medium 3.1",
  "provider": "mistral",
  "context": 256000,
  "limit": "~۱/ثانیه · ~۱B توکن/ماه",
  "note": "تعادلِ خوبِ کیفیت و سرعت",
  "quality": 4,
  "tag": "balanced"
 },
 {
  "id": "mistral-small-latest",
  "name": "Mistral Small 3.2",
  "provider": "mistral",
  "context": 256000,
  "limit": "~۱/ثانیه · ~۱B توکن/ماه",
  "note": "سقفِ ماهانهٔ بسیار بالا؛ نیازمندِ تأییدِ تلفنی",
  "quality": 4,
  "tag": "balanced"
 },
 {
  "id": "ministral-8b-latest",
  "name": "Ministral 3 8B",
  "provider": "mistral",
  "context": 256000,
  "limit": "~۱/ثانیه · ~۱B توکن/ماه",
  "note": "سبک و ارزان؛ مناسبِ کارهای دوره‌ای",
  "quality": 3,
  "tag": "fast"
 },
 {
  "id": "ministral-3b-latest",
  "name": "Ministral 3 3B",
  "provider": "mistral",
  "context": 128000,
  "limit": "~۱/ثانیه · ~۱B توکن/ماه",
  "note": "کوچک‌ترین؛ فقط برای کارهای بسیار ساده",
  "quality": 2,
  "tag": "fast"
 },
 {
  "id": "codestral-latest",
  "name": "Codestral",
  "provider": "mistral",
  "context": 256000,
  "limit": "~۱/ثانیه · ~۱B توکن/ماه",
  "note": "تخصصیِ کد؛ برای کارهای دادهٔ ساخت‌یافته خوب است",
  "quality": 3,
  "tag": "code"
 },
 {
  "id": "labs-leanstral-1-5",
  "name": "Leanstral 1.5 (لبز، رایگان)",
  "provider": "mistral",
  "context": 256000,
  "limit": "رایگان (لایهٔ Labs) · باید Labs models را روشن کنید",
  "note": "تخصصیِ اثباتِ Lean 4 — فراخوانیِ ابزار دارد ولی برای کارهای عمومیِ فروشگاه مناسب نیست",
  "quality": 2,
  "tag": "code"
 },
 {
  "id": "deepseek/deepseek-chat-v3.1:free",
  "name": "DeepSeek V3.1 (رایگان)",
  "provider": "openrouter",
  "context": 164000,
  "limit": "۲۰/دقیقه · ۵۰/روز",
  "note": "کیفیتِ بالا؛ سقفِ روزانه کم — برای کارهای کم‌تکرار",
  "quality": 5,
  "tag": "balanced"
 },
 {
  "id": "deepseek/deepseek-r1:free",
  "name": "DeepSeek R1 (رایگان)",
  "provider": "openrouter",
  "context": 164000,
  "limit": "۲۰/دقیقه · ۵۰/روز",
  "note": "مدلِ استدلالی؛ کندتر ولی در تصمیمِ چندمرحله‌ای بهتر",
  "quality": 5,
  "tag": "reasoning"
 },
 {
  "id": "meta-llama/llama-3.3-70b-instruct:free",
  "name": "Llama 3.3 70B (رایگان)",
  "provider": "openrouter",
  "context": 131000,
  "limit": "۲۰/دقیقه · ۵۰/روز",
  "note": "همان Llama از مسیرِ اوپن‌روتر",
  "quality": 4,
  "tag": "balanced"
 },
 {
  "id": "qwen/qwen3-235b-a22b:free",
  "name": "Qwen3 235B (رایگان)",
  "provider": "openrouter",
  "context": 131000,
  "limit": "۲۰/دقیقه · ۵۰/روز",
  "note": "بزرگ و توانمند؛ سقفِ روزانه محدود",
  "quality": 4,
  "tag": "balanced"
 },
 {
  "id": "mistralai/mistral-small-3.2-24b-instruct:free",
  "name": "Mistral Small 3.2 (رایگان)",
  "provider": "openrouter",
  "context": 128000,
  "limit": "۲۰/دقیقه · ۵۰/روز",
  "note": "میسترال بدونِ نیاز به تأییدِ تلفنی",
  "quality": 4,
  "tag": "balanced"
 },
 {
  "id": "google/gemini-2.0-flash-exp:free",
  "name": "Gemini 2.0 Flash (رایگان)",
  "provider": "openrouter",
  "context": 1000000,
  "limit": "۲۰/دقیقه · ۵۰/روز",
  "note": "جمینای بدونِ کلیدِ گوگل",
  "quality": 4,
  "tag": "longctx"
 },
 {
  "id": "gpt-4o-mini",
  "name": "GPT-4o mini (گیت‌هاب)",
  "provider": "github",
  "context": 128000,
  "limit": "۱۵/دقیقه · ۱۵۰/روز",
  "note": "پایدار و دقیق در ابزار؛ سقف بسته به اشتراکِ کوپایلت",
  "quality": 4,
  "tag": "balanced"
 },
 {
  "id": "gpt-4o",
  "name": "GPT-4o (گیت‌هاب)",
  "provider": "github",
  "context": 128000,
  "limit": "۱۰/دقیقه · ۵۰/روز",
  "note": "کیفیتِ بالا؛ سقفِ روزانهٔ کم",
  "quality": 5,
  "tag": "balanced"
 },
 {
  "id": "gpt-4.1",
  "name": "GPT-4.1 (گیت‌هاب)",
  "provider": "github",
  "context": 1000000,
  "limit": "۱۰/دقیقه · ۵۰/روز",
  "note": "حافظهٔ یک‌میلیونی؛ برای تحلیلِ کاتالوگِ بزرگ",
  "quality": 5,
  "tag": "longctx"
 },
 {
  "id": "gpt-4.1-mini",
  "name": "GPT-4.1 mini (گیت‌هاب)",
  "provider": "github",
  "context": 1000000,
  "limit": "۱۵/دقیقه · ۱۵۰/روز",
  "note": "نسخهٔ سبکِ ۴.۱ با همان حافظه",
  "quality": 4,
  "tag": "fast"
 },
 {
  "id": "Phi-4",
  "name": "Phi-4 (گیت‌هاب)",
  "provider": "github",
  "context": 16000,
  "limit": "۱۵/دقیقه · ۱۵۰/روز",
  "note": "کوچک و سریع؛ حافظهٔ کم — برای کارهای کوتاه",
  "quality": 3,
  "tag": "fast"
 },
 {
  "id": "meta/llama-3.3-70b-instruct",
  "name": "Llama 3.3 70B (انویدیا)",
  "provider": "nvidia",
  "context": 131000,
  "limit": "~۴۰/دقیقه · ~۱۰۰۰/روز",
  "note": "کیفیتِ خوب؛ پشتیبانیِ ابزار جزئی است",
  "quality": 4,
  "tag": "balanced"
 },
 {
  "id": "nvidia/llama-3.3-nemotron-super-49b-v1",
  "name": "Nemotron Super 49B",
  "provider": "nvidia",
  "context": 131000,
  "limit": "~۴۰/دقیقه · ~۱۰۰۰/روز",
  "note": "تنظیم‌شدهٔ انویدیا برای دنبال‌کردنِ دستور",
  "quality": 4,
  "tag": "balanced"
 },
 {
  "id": "qwen/qwen2.5-coder-32b-instruct",
  "name": "Qwen2.5 Coder 32B",
  "provider": "nvidia",
  "context": 131000,
  "limit": "~۴۰/دقیقه · ~۱۰۰۰/روز",
  "note": "تخصصیِ کد و دادهٔ ساخت‌یافته",
  "quality": 3,
  "tag": "code"
 },
 {
  "id": "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  "name": "Llama 3.3 70B (کلادفلر)",
  "provider": "cloudflare",
  "context": 24000,
  "limit": "۱۰ هزار نورون/روز",
  "note": "حافظهٔ کم؛ پشتیبانیِ ابزار جزئی — برای کارهای کوتاه",
  "quality": 3,
  "tag": "fast"
 },
 {
  "id": "@cf/meta/llama-4-scout-17b-16e-instruct",
  "name": "Llama 4 Scout 17B",
  "provider": "cloudflare",
  "context": 131000,
  "limit": "۱۰ هزار نورون/روز",
  "note": "نسلِ ۴؛ حافظهٔ بهتر از بقیهٔ مدل‌های کلادفلر",
  "quality": 4,
  "tag": "balanced"
 },
 {
  "id": "@cf/qwen/qwen2.5-coder-32b-instruct",
  "name": "Qwen2.5 Coder (کلادفلر)",
  "provider": "cloudflare",
  "context": 32000,
  "limit": "۱۰ هزار نورون/روز",
  "note": "تخصصیِ کد روی زیرساختِ کلادفلر",
  "quality": 3,
  "tag": "code"
 },
 {
  "id": "Prism-ML/Ternary-Bonsai-27B",
  "name": "Ternary Bonsai 27B",
  "provider": "together",
  "context": 262000,
  "limit": "رایگان روی سرورلسِ Together · SLA ۹۹.۹٪",
  "note": "همان مدلی که برنامه به‌عنوان بک‌آپِ رایگان استفاده می‌کند؛ ۲۶۲K حافظه و BFCL v3 برابر ۷۴.۰",
  "quality": 4,
  "tag": "agentic"
 }
];
export const AI_PROVIDER_INFO = {
 "groq": {
  "name": "Groq",
  "key": "console.groq.com",
  "card": false
 },
 "gemini": {
  "name": "Google AI Studio",
  "key": "ai.google.dev",
  "card": false
 },
 "cerebras": {
  "name": "Cerebras",
  "key": "cloud.cerebras.ai",
  "card": false
 },
 "mistral": {
  "name": "Mistral AI",
  "key": "console.mistral.ai",
  "card": false
 },
 "openrouter": {
  "name": "OpenRouter",
  "key": "openrouter.ai/keys",
  "card": false
 },
 "github": {
  "name": "GitHub Models",
  "key": "github.com/marketplace/models",
  "card": false
 },
 "nvidia": {
  "name": "NVIDIA NIM",
  "key": "build.nvidia.com",
  "card": false
 },
 "cloudflare": {
  "name": "Cloudflare Workers AI",
  "key": "dash.cloudflare.com",
  "card": false
 },
 "together": {
  "name": "Together AI",
  "key": "api.together.xyz",
  "card": false
 }
};
export const AI_MODEL_TAGS = {
 "balanced": {
  "label": "متعادل",
  "icon": "⚖️"
 },
 "fast": {
  "label": "سریع",
  "icon": "⚡"
 },
 "longctx": {
  "label": "حافظهٔ بلند",
  "icon": "📚"
 },
 "reasoning": {
  "label": "استدلالی",
  "icon": "🧠"
 },
 "agentic": {
  "label": "ایجنتی",
  "icon": "🤖"
 },
 "code": {
  "label": "کد",
  "icon": "💻"
 }
};
export const AI_TASK_CATALOG = [
 {
  "key": "price_sync",
  "title": "هم‌ترازیِ قیمت با اسنپ‌شاپ",
  "desc": "قیمتِ محصولات را با اسنپ‌شاپ مقایسه می‌کند و اختلاف‌ها را گزارش/اصلاح می‌کند.",
  "cat": "site",
  "prompt": "محصول‌های فروشگاه را فهرست کن، برای هرکدام در snappshop.ir جست‌وجو کن و اگر اختلافِ قیمت بیشتر از ۵ درصد بود قیمت را هم‌تراز کن. در پایان خلاصه‌ای از تغییرها بده.",
  "every": 1440
 },
 {
  "key": "stock_guard",
  "title": "نگهبانِ موجودی",
  "desc": "محصولاتی که در مرجع ناموجود شده‌اند را در فروشگاه هم صفر می‌کند.",
  "cat": "site",
  "prompt": "محصول‌های فروشگاه را فهرست کن و هرکدام را در snappshop.ir بررسی کن. هر محصولی که در مرجع ناموجود است، موجودی‌اش را در فروشگاه صفر کن. محصولاتِ موجود را دست نزن.",
  "every": 360
 },
 {
  "key": "price_audit",
  "title": "ممیزیِ قیمتِ بدون تغییر",
  "desc": "فقط گزارش می‌دهد؛ هیچ تغییری نمی‌دهد. برای پایشِ روزانه.",
  "cat": "site",
  "prompt": "قیمتِ همهٔ محصول‌ها را با اسنپ‌شاپ مقایسه کن و فقط یک گزارش بده که کدام‌ها گران‌تر و کدام‌ها ارزان‌ترند. هیچ محصولی را تغییر نده.",
  "every": 720
 },
 {
  "key": "title_cleanup",
  "title": "پاک‌سازیِ عنوان‌ها",
  "desc": "عنوان‌های نامرتب، تکراری یا پر از کلمهٔ اضافه را پیدا و گزارش می‌کند.",
  "cat": "site",
  "prompt": "فهرستِ محصول‌ها را بگیر و عنوان‌هایی که مشکل دارند (خیلی بلند، دارای کاراکترِ عجیب، تکراری، یا با کلماتِ تبلیغاتیِ اضافه) را پیدا کن و فهرستِ پیشنهادِ اصلاح بده.",
  "every": 10080
 },
 {
  "key": "gap_finder",
  "title": "شکارِ فرصتِ قیمتی",
  "desc": "محصولاتی که از مرجع خیلی ارزان‌تر فروخته می‌شوند (ضررده) را می‌یابد.",
  "cat": "site",
  "prompt": "محصول‌هایی را پیدا کن که قیمتشان بیش از ۲۰ درصد پایین‌تر از قیمتِ اسنپ‌شاپ است. اینها احتمالاً ضررده‌اند. فقط گزارش بده و تغییری نده.",
  "every": 1440
 },
 {
  "key": "stale_check",
  "title": "محصولاتِ فراموش‌شده",
  "desc": "محصولاتی که مدت‌هاست به‌روز نشده‌اند را شناسایی می‌کند.",
  "cat": "site",
  "prompt": "فهرستِ محصول‌ها را بررسی کن و آنهایی را که قیمت یا موجودی‌شان مشکوک به قدیمی‌بودن است (مثلاً قیمتِ خیلی گرد، موجودیِ صفرِ قدیمی) گزارش کن.",
  "every": 10080
 },
 {
  "key": "daily_digest",
  "title": "خلاصهٔ روزانه",
  "desc": "یک گزارشِ فشرده از وضعیتِ فروشگاه در پایانِ روز.",
  "cat": "general",
  "prompt": "وضعیتِ کلیِ فروشگاه را بررسی کن: چند محصول داری، چندتا ناموجودند، میانگینِ قیمت چقدر است. یک خلاصهٔ کوتاهِ فارسی بنویس.",
  "every": 1440
 },
 {
  "key": "anomaly_watch",
  "title": "شکارِ ناهنجاری",
  "desc": "قیمت یا موجودیِ عجیب‌وغریب را علامت می‌زند.",
  "cat": "general",
  "prompt": "محصول‌ها را بررسی کن و هر چیزِ غیرعادی را گزارش کن: قیمتِ صفر، قیمتِ نجومی، موجودیِ منفی، عنوانِ خالی. فقط گزارش بده.",
  "every": 720
 },
 {
  "key": "competitor_watch",
  "title": "رصدِ رقیب",
  "desc": "تغییراتِ قیمتِ مرجع را دنبال می‌کند.",
  "cat": "general",
  "prompt": "قیمتِ فعلیِ محصول‌های اصلی را در snappshop.ir بخوان و با قیمتِ فروشگاه مقایسه کن. جدولی از اختلاف‌ها بساز. تغییری نده.",
  "every": 180
 },
 {
  "key": "custom",
  "title": "دستورِ دلخواه",
  "desc": "هر دستوری که خودت می‌نویسی.",
  "cat": "general",
  "prompt": "",
  "every": 1440
 }
];
export const AI_AUTO_INTERVALS = {
 "15": "هر ۱۵ دقیقه",
 "30": "هر نیم‌ساعت",
 "60": "هر ساعت",
 "180": "هر ۳ ساعت",
 "360": "هر ۶ ساعت",
 "720": "هر ۱۲ ساعت",
 "1440": "روزی یک‌بار",
 "4320": "هر ۳ روز",
 "10080": "هفته‌ای یک‌بار",
 "43200": "ماهی یک‌بار"
};
