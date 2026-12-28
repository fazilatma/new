#!/usr/bin/env bash
# =============================================================================
# update-webconsole.sh — به‌روزرسانی تک‌خطی WebConsole (curl | bash)
#
# استفاده:
#   curl -fsSL https://raw.githubusercontent.com/fazilatma/new/arena/5c1ba61d-new/update-webconsole.sh | bash
#
# مسیر دقیق فایل فعلی پنل را هم می‌توانید بدهید:
#   curl -fsSL <آدرس-اسکریپت> | bash -s -- /var/www/html/webconsole.php
#
# چه کار می‌کند:
#   ۱) جدیدترین webconsole.php (و webconsole.worker.js اگر کنار پنل
#      موجود باشد) را از ریپو دانلود می‌کند.
#   ۲) قبل از جایگزینی، سینتکس PHP را با php -l بررسی می‌کند؛ اگر خطا
#      باشد هیچ فایلی روی سرور دست نمی‌خورد.
#   ۳) از فایل فعلی بک‌آپ timestamp‌دار می‌گیرد.
#   ۴) فایل جدید را اتمیک جایگزین می‌کند.
#   داده‌های پنل (.wconsole_data: پروژه‌ها، تنظیمات، توکن‌ها)
#   دست‌نخورده می‌مانند — فقط فایل‌های کد پنل عوض می‌شوند.
# =============================================================================

set -u

REPO_BRANCH="arena/5c1ba61d-new"
RAW_BASE="${S4_WC_RAW_BASE:-https://raw.githubusercontent.com/fazilatma/new/${REPO_BRANCH}}"

say()  { printf '%s\n' "$*"; }
warn() { printf '⚠ %s\n' "$*" >&2; }
die()  { printf '✗ %s\n' "$*" >&2; exit 1; }

command -v curl >/dev/null 2>&1 || die "curl یافت نشد. نصب: apt-get install -y curl"

# --- پیدا کردن فایل فعلی پنل ----------------------------------------------
TARGET=""
if [ -n "${1:-}" ]; then
  TARGET="$1"
else
  for p in "./webconsole.php" "/var/www/html/webconsole.php" "/var/www/webconsole.php" "$HOME/webconsole.php" "/opt/webconsole/webconsole.php"; do
    if [ -f "$p" ]; then TARGET="$p"; break; fi
  done
  if [ -z "$TARGET" ]; then
    TARGET="$(find /var/www -maxdepth 4 -name webconsole.php -type f 2>/dev/null | head -n 1)"
  fi
fi
[ -n "$TARGET" ] && [ -f "$TARGET" ] || die "webconsole.php فعلی پیدا نشد. مسیر را صریح بدهید: ... | bash -s -- /path/to/webconsole.php"

PANEL_DIR="$(cd "$(dirname "$TARGET")" && pwd)"
TARGET="$PANEL_DIR/$(basename "$TARGET")"
[ -w "$PANEL_DIR" ] || die "پوشهٔ پنل ($PANEL_DIR) قابل نوشتن نیست؛ با sudo/root اجرا کنید."
say "✓ فایل پنل: $TARGET"
say "↓ منبع دانلود: $RAW_BASE"

WORK="$(mktemp -d)" || die "mktemp ناموفق بود"
trap 'rm -rf "$WORK"' EXIT

TS="$(date +%Y%m%d-%H%M%S)"
HAVE_PHP=0
command -v php >/dev/null 2>&1 && HAVE_PHP=1

update_one() {
  local name="$1" url="$2" kind="$3"
  local tmp="$WORK/$name" dest="$PANEL_DIR/$name"
  say "↓ دانلود $name ..."
  curl -fsSL --retry 2 --connect-timeout 15 --max-time 120 -o "$tmp" "$url" \
    || die "دانلود $name ناموفق بود: $url"
  [ -s "$tmp" ] || die "فایل دانلودشده خالی است: $name"
  if [ "$kind" = "php" ]; then
    head -c 256 "$tmp" | grep -q '<?php' \
      || die "$name فایل PHP معتبر نیست (احتمالاً دانلود خراب شده است)."
    if [ "$HAVE_PHP" = "1" ]; then
      if ! php -l "$tmp" >/dev/null 2>&1; then
        php -l "$tmp" || true
        die "سینتکس $name خطا دارد — جایگزینی انجام نشد."
      fi
    else
      warn "php یافت نشد؛ بررسی سینتکس انجام نشد."
    fi
  fi
  if [ -f "$dest" ]; then
    cp -a "$dest" "$dest.bak-$TS" || die "بک‌آپ $name ناموفق بود"
    say "✓ بک‌آپ: $dest.bak-$TS"
  fi
  install -m 0644 "$tmp" "$dest.new" && mv -f "$dest.new" "$dest" \
    || die "جایگزینی $name ناموفق بود"
  say "✓ به‌روز شد: $dest"
}

update_one "webconsole.php" "$RAW_BASE/webconsole.php" php
if [ -f "$PANEL_DIR/webconsole.worker.js" ]; then
  update_one "webconsole.worker.js" "$RAW_BASE/webconsole.worker.js" plain
fi

# --- تأیید نهایی ------------------------------------------------------------
if [ "$HAVE_PHP" = "1" ]; then
  if php -l "$TARGET" >/dev/null 2>&1; then
    say "✓ سینتکس نهایی پنل سالم است"
  else
    warn "سینتکس نهایی هشدار دارد — بک‌آپ در دسترس است: $TARGET.bak-$TS"
  fi
fi

say ""
say "✅ WebConsole به‌روز شد."
say "   ۱) پنل را در مرورگر با Ctrl+F5 رفرش کنید تا نسخهٔ جدید بارگذاری شود."
say "   ۲) از داخل پنل، پروژهٔ Scraper4 را Deploy/Update کنید؛ از این به بعد"
say "      profiles.json و connections.json در دیپلوی‌ها پاک نمی‌شوند."
say "   برگشت به نسخهٔ قبلی (در صورت نیاز):"
say "      cp -a \"$TARGET.bak-$TS\" \"$TARGET\""
