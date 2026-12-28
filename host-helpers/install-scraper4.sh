#!/usr/bin/env bash
# Download and atomically install scraper4.php without touching runtime data files.
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/fazilatma/new/arena/5492d2fa-new/host-helpers/install-scraper4.sh | bash
#
# Optional arguments when using curl | bash:
#   bash -s -- --source-url URL --target /var/www/html/scraper4.php --sha256 HASH
set -Eeuo pipefail

DEFAULT_SOURCE_URL='https://raw.githubusercontent.com/fazilatma/new/arena/5492d2fa-new/scraper4.php'
SOURCE_URL="${SCRAPER_SOURCE_URL:-$DEFAULT_SOURCE_URL}"
TARGET_PATH="${SCRAPER_TARGET_PATH:-/var/www/html/scraper4.php}"
EXPECTED_SHA256="${SCRAPER_SHA256:-}"
MIN_BYTES="${SCRAPER_MIN_BYTES:-1000000}"

usage() {
  cat <<'USAGE'
Install scraper4.php atomically and keep a timestamped backup of the existing file.

Options:
  --source-url URL   URL of scraper4.php
  --target PATH      Destination path (default: /var/www/html/scraper4.php)
  --sha256 HASH      Optional expected SHA-256 of the downloaded file
  --min-bytes N      Reject responses smaller than N bytes (default: 1000000)
  -h, --help         Show this help

The script never deletes or replaces profiles.json, connections.json, or other
runtime sidecar files. If the destination is not writable, sudo is requested.
USAGE
}

die() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

while (($#)); do
  case "$1" in
    --source-url)
      (($# >= 2)) || die "--source-url requires a value"
      SOURCE_URL="$2"
      shift 2
      ;;
    --target)
      (($# >= 2)) || die "--target requires a value"
      TARGET_PATH="$2"
      shift 2
      ;;
    --sha256)
      (($# >= 2)) || die "--sha256 requires a value"
      EXPECTED_SHA256="$2"
      shift 2
      ;;
    --min-bytes)
      (($# >= 2)) || die "--min-bytes requires a value"
      MIN_BYTES="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      die "unknown option: $1 (use --help)"
      ;;
  esac
done

command -v curl >/dev/null 2>&1 || die 'curl is required'
command -v mktemp >/dev/null 2>&1 || die 'mktemp is required'
command -v install >/dev/null 2>&1 || die 'install is required'
[[ "$SOURCE_URL" == https://* ]] || die 'source URL must use HTTPS'
[[ "$MIN_BYTES" =~ ^[0-9]+$ ]] || die '--min-bytes must be an integer'
(( MIN_BYTES > 0 )) || die '--min-bytes must be greater than zero'
if [[ -n "$EXPECTED_SHA256" && ! "$EXPECTED_SHA256" =~ ^[0-9a-fA-F]{64}$ ]]; then
  die '--sha256 must be a 64-character hexadecimal SHA-256 value'
fi

sha256_file() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print $1}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{print $1}'
  elif command -v openssl >/dev/null 2>&1; then
    openssl dgst -sha256 "$1" | awk '{print $NF}'
  else
    return 127
  fi
}

download_tmp="$(mktemp "${TMPDIR:-/tmp}/scraper4.php.XXXXXX")"
stage_tmp=''
cleanup() {
  rm -f -- "$download_tmp" "$stage_tmp"
}
trap cleanup EXIT

echo "Downloading scraper4.php from: $SOURCE_URL"
curl --fail --silent --show-error --location \
  --retry 4 --retry-delay 2 --connect-timeout 15 --max-time 300 \
  "$SOURCE_URL" -o "$download_tmp"

size="$(wc -c < "$download_tmp" | tr -d '[:space:]')"
[[ "$size" =~ ^[0-9]+$ ]] || die 'could not determine downloaded file size'
(( size >= MIN_BYTES )) || die "download is too small: ${size} bytes (minimum ${MIN_BYTES})"

prefix="$(LC_ALL=C head -c 5 "$download_tmp")"
[[ "$prefix" == '<?php' ]] || die 'download does not begin with <?php; refusing to install'

if command -v php >/dev/null 2>&1; then
  php -l "$download_tmp" >/dev/null || die 'PHP syntax check failed; refusing to install'
else
  echo 'Warning: PHP CLI is unavailable; syntax check skipped.' >&2
fi

actual_sha256="$(sha256_file "$download_tmp" 2>/dev/null || true)"
if [[ -n "$EXPECTED_SHA256" ]]; then
  [[ -n "$actual_sha256" ]] || die 'cannot verify SHA-256: no hashing utility is available'
  [[ "${actual_sha256,,}" == "${EXPECTED_SHA256,,}" ]] || \
    die "SHA-256 mismatch: got $actual_sha256"
fi

echo "Downloaded ${size} bytes${actual_sha256:+; SHA-256 $actual_sha256}"

atomic_install() (
  set -Eeuo pipefail
  local src="$1" dest="$2" expected="$3"
  local dest_dir dest_base backup
  dest_dir="$(dirname -- "$dest")"
  dest_base="$(basename -- "$dest")"
  [[ "$dest_base" != '' && "$dest_base" != '.' && "$dest_base" != '..' ]] || die 'invalid target path'
  mkdir -p -- "$dest_dir"
  [[ ! -L "$dest" ]] || die "refusing to replace symlink: $dest"

  if [[ -e "$dest" ]]; then
    backup="${dest}.before-install.$(date -u +%Y%m%dT%H%M%SZ).$$"
    cp -p -- "$dest" "$backup"
    echo "Backed up existing file to: $backup"
  fi

  stage_tmp="$(mktemp "$dest_dir/.${dest_base}.tmp.XXXXXX")"
  trap 'rm -f -- "$stage_tmp"' EXIT
  install -m 0644 -- "$src" "$stage_tmp"

  if [[ -n "$expected" ]]; then
    local staged_sha256
    staged_sha256="$(sha256_file "$stage_tmp")"
    [[ "${staged_sha256,,}" == "${expected,,}" ]] || die 'staged file hash verification failed'
  fi

  mv -f -- "$stage_tmp" "$dest"
  stage_tmp=''
  echo "Installed atomically: $dest"
)

dest_dir="$(dirname -- "$TARGET_PATH")"
if [[ "$(id -u)" -eq 0 ]]; then
  atomic_install "$download_tmp" "$TARGET_PATH" "$EXPECTED_SHA256"
elif mkdir -p -- "$dest_dir" 2>/dev/null && [[ -w "$dest_dir" ]]; then
  atomic_install "$download_tmp" "$TARGET_PATH" "$EXPECTED_SHA256"
else
  command -v sudo >/dev/null 2>&1 || die "no write access to $dest_dir and sudo is unavailable"
  echo "Requesting sudo to install into: $dest_dir"
  sudo bash -s -- "$download_tmp" "$TARGET_PATH" "$EXPECTED_SHA256" <<'ROOT_INSTALL_SCRIPT'
set -Eeuo pipefail

src="$1"
dest="$2"
expected="$3"
dest_dir="$(dirname -- "$dest")"
dest_base="$(basename -- "$dest")"
mkdir -p -- "$dest_dir"
[[ ! -L "$dest" ]] || { echo "ERROR: refusing to replace symlink: $dest" >&2; exit 1; }

if [[ -e "$dest" ]]; then
  backup="${dest}.before-install.$(date -u +%Y%m%dT%H%M%SZ).$$"
  cp -p -- "$dest" "$backup"
  echo "Backed up existing file to: $backup"
fi

stage="$(mktemp "$dest_dir/.${dest_base}.tmp.XXXXXX")"
trap 'rm -f -- "$stage"' EXIT
install -m 0644 -- "$src" "$stage"

if [[ -n "$expected" ]]; then
  if command -v sha256sum >/dev/null 2>&1; then
    staged_sha256="$(sha256sum "$stage" | awk '{print $1}')"
  elif command -v shasum >/dev/null 2>&1; then
    staged_sha256="$(shasum -a 256 "$stage" | awk '{print $1}')"
  elif command -v openssl >/dev/null 2>&1; then
    staged_sha256="$(openssl dgst -sha256 "$stage" | awk '{print $NF}')"
  else
    echo 'ERROR: cannot verify SHA-256 on the target host' >&2
    exit 1
  fi
  [[ "${staged_sha256,,}" == "${expected,,}" ]] || {
    echo 'ERROR: staged file hash verification failed' >&2
    exit 1
  }
fi

mv -f -- "$stage" "$dest"
trap - EXIT
echo "Installed atomically: $dest"
ROOT_INSTALL_SCRIPT
fi

echo 'Done. Runtime JSON files were not modified.'
