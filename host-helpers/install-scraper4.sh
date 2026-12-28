#!/usr/bin/env bash
# Download and atomically install scraper4.php while preparing the document root
# for PHP runtime writes. Runtime JSON files are never deleted or replaced.
#
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/fazilatma/new/arena/5492d2fa-new/host-helpers/install-scraper4.sh | bash
#
# Optional arguments when using curl | bash:
#   bash -s -- --source-url URL --target /var/www/html/scraper4.php \
#     --runtime-user www-data --sha256 HASH
set -Eeuo pipefail

DEFAULT_SOURCE_URL='https://raw.githubusercontent.com/fazilatma/new/arena/5492d2fa-new/scraper4.php'
SOURCE_URL="${SCRAPER_SOURCE_URL:-$DEFAULT_SOURCE_URL}"
TARGET_PATH="${SCRAPER_TARGET_PATH:-/var/www/html/scraper4.php}"
EXPECTED_SHA256="${SCRAPER_SHA256:-}"
MIN_BYTES="${SCRAPER_MIN_BYTES:-1000000}"
FIX_PERMISSIONS="${SCRAPER_FIX_PERMISSIONS:-1}"
RUNTIME_USER="${SCRAPER_RUNTIME_USER:-}"

usage() {
  cat <<'USAGE'
Install scraper4.php atomically and prepare the target directory for PHP writes.

Options:
  --source-url URL      URL of scraper4.php
  --target PATH         Destination (default: /var/www/html/scraper4.php)
  --runtime-user USER   PHP/web-service account, e.g. www-data
  --sha256 HASH         Optional expected SHA-256 of the downloaded file
  --min-bytes N         Reject responses smaller than N bytes (default: 1000000)
  --no-fix-permissions  Do not change directory permissions
  --fix-permissions     Enable permission preparation (default)
  -h, --help            Show this help

Permission preparation uses a narrow ACL when setfacl is available. Otherwise
it assigns the target directory to the runtime user's group and enables group
read/write/execute access. It does not use chmod 777.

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
    --runtime-user)
      (($# >= 2)) || die "--runtime-user requires a value"
      RUNTIME_USER="$2"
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
    --no-fix-permissions)
      FIX_PERMISSIONS=0
      shift
      ;;
    --fix-permissions)
      FIX_PERMISSIONS=1
      shift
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
[[ "$FIX_PERMISSIONS" == 0 || "$FIX_PERMISSIONS" == 1 ]] || die 'permission flag must be 0 or 1'
if [[ -n "$RUNTIME_USER" && ! "$RUNTIME_USER" =~ ^[a-z_][a-z0-9_-]*[$]?$ ]]; then
  die '--runtime-user contains invalid characters'
fi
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

# Select the common PHP service account unless the caller supplied one. The
# directory owner is used only as a fallback when it is not root.
resolve_runtime_user() {
  local dir="$1" candidate owner
  if [[ -n "$RUNTIME_USER" ]]; then
    id "$RUNTIME_USER" >/dev/null 2>&1 || die "runtime user does not exist: $RUNTIME_USER"
    printf '%s' "$RUNTIME_USER"
    return
  fi
  for candidate in www-data apache nginx http; do
    if id "$candidate" >/dev/null 2>&1; then
      printf '%s' "$candidate"
      return
    fi
  done
  if [[ -d "$dir" ]]; then
    owner="$(stat -c '%U' -- "$dir" 2>/dev/null || true)"
    if [[ -n "$owner" && "$owner" != root ]] && id "$owner" >/dev/null 2>&1; then
      printf '%s' "$owner"
      return
    fi
  fi
  printf ''
}

apply_runtime_permissions() (
  set -Eeuo pipefail
  local dir="$1" runtime_user group acl_ok=0 file name
  mkdir -p -- "$dir"

  runtime_user="$(resolve_runtime_user "$dir")"
  if [[ -n "$runtime_user" ]]; then
    if command -v setfacl >/dev/null 2>&1 \
      && setfacl -m "u:${runtime_user}:rwx" -- "$dir" \
      && setfacl -d -m "u:${runtime_user}:rwx" -- "$dir"; then
      acl_ok=1
      echo "Granted runtime directory ACL to: $runtime_user"
    else
      group="$(id -gn "$runtime_user")"
      chgrp -- "$group" "$dir"
      chmod g+rwx -- "$dir"
      echo "Granted runtime directory group access: $group ($runtime_user)"
    fi

    # Existing root-owned state files can otherwise remain unreadable even
    # after the directory itself becomes writable. New files are created by
    # the runtime account and need no special handling here.
    for name in profiles.json profiles.json.bak profiles.json.corrupt \
      profiles.json.before-restore connections.json; do
      file="$dir/$name"
      [[ -f "$file" ]] || continue
      if (( acl_ok )); then
        setfacl -m "u:${runtime_user}:rw" -- "$file"
      else
        chgrp -- "$group" "$file"
        chmod g+rw -- "$file"
      fi
    done

    if command -v runuser >/dev/null 2>&1; then
      runuser -u "$runtime_user" -- test -w "$dir" || \
        die "runtime user cannot write directory after permission update: $runtime_user"
    elif command -v sudo >/dev/null 2>&1; then
      sudo -u "$runtime_user" -- test -w "$dir" || \
        die "runtime user cannot write directory after permission update: $runtime_user"
    else
      echo "Warning: could not verify write access as $runtime_user." >&2
    fi
  else
    chmod u+rwx -- "$dir"
    echo 'Warning: no PHP runtime user was detected; only the directory owner was enabled for writing.' >&2
    echo 'Use --runtime-user www-data (or the actual PHP-FPM user) to grant PHP write access.' >&2
  fi
)

atomic_install() (
  set -Eeuo pipefail
  local src="$1" dest="$2" expected="$3"
  local dest_dir dest_base backup
  dest_dir="$(dirname -- "$dest")"
  dest_base="$(basename -- "$dest")"
  [[ "$dest_base" != '' && "$dest_base" != '.' && "$dest_base" != '..' ]] || die 'invalid target path'
  mkdir -p -- "$dest_dir"
  [[ ! -L "$dest" ]] || die "refusing to replace symlink: $dest"

  if (( FIX_PERMISSIONS )); then
    apply_runtime_permissions "$dest_dir"
  fi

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
# Permission changes normally require root. If permission preparation is
# disabled, a user-owned writable directory can still be used without sudo.
if [[ "$(id -u)" -eq 0 ]] || \
   { [[ "$FIX_PERMISSIONS" == 0 ]] && mkdir -p -- "$dest_dir" 2>/dev/null \
     && [[ -w "$dest_dir" ]]; }; then
  atomic_install "$download_tmp" "$TARGET_PATH" "$EXPECTED_SHA256"
else
  command -v sudo >/dev/null 2>&1 || die "permission preparation requires root or sudo"
  echo "Requesting sudo to install and prepare: $dest_dir"
  sudo bash -s -- "$download_tmp" "$TARGET_PATH" "$EXPECTED_SHA256" \
    "$RUNTIME_USER" "$FIX_PERMISSIONS" <<'ROOT_INSTALL_SCRIPT'
set -Eeuo pipefail

src="$1"
dest="$2"
expected="$3"
requested_runtime_user="$4"
fix_permissions="$5"
dest_dir="$(dirname -- "$dest")"
dest_base="$(basename -- "$dest")"
fail() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
mkdir -p -- "$dest_dir"
[[ ! -L "$dest" ]] || fail "refusing to replace symlink: $dest"

sha256_file_root() {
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

resolve_runtime_user_root() {
  local candidate owner
  if [[ -n "$requested_runtime_user" ]]; then
    id "$requested_runtime_user" >/dev/null 2>&1 || fail "runtime user does not exist: $requested_runtime_user"
    printf '%s' "$requested_runtime_user"
    return
  fi
  for candidate in www-data apache nginx http; do
    if id "$candidate" >/dev/null 2>&1; then
      printf '%s' "$candidate"
      return
    fi
  done
  if [[ -d "$dest_dir" ]]; then
    owner="$(stat -c '%U' -- "$dest_dir" 2>/dev/null || true)"
    if [[ -n "$owner" && "$owner" != root ]] && id "$owner" >/dev/null 2>&1; then
      printf '%s' "$owner"
      return
    fi
  fi
  printf ''
}

if (( fix_permissions )); then
  runtime_user="$(resolve_runtime_user_root)"
  if [[ -n "$runtime_user" ]]; then
    acl_ok=0
    if command -v setfacl >/dev/null 2>&1 \
      && setfacl -m "u:${runtime_user}:rwx" -- "$dest_dir" \
      && setfacl -d -m "u:${runtime_user}:rwx" -- "$dest_dir"; then
      acl_ok=1
      echo "Granted runtime directory ACL to: $runtime_user"
    else
      group="$(id -gn "$runtime_user")"
      chgrp -- "$group" "$dest_dir"
      chmod g+rwx -- "$dest_dir"
      echo "Granted runtime directory group access: $group ($runtime_user)"
    fi

    for name in profiles.json profiles.json.bak profiles.json.corrupt \
      profiles.json.before-restore connections.json; do
      file="$dest_dir/$name"
      [[ -f "$file" ]] || continue
      if (( acl_ok )); then
        setfacl -m "u:${runtime_user}:rw" -- "$file"
      else
        chgrp -- "$group" "$file"
        chmod g+rw -- "$file"
      fi
    done

    if command -v runuser >/dev/null 2>&1; then
      runuser -u "$runtime_user" -- test -w "$dest_dir" || \
        fail "runtime user cannot write directory after permission update: $runtime_user"
    elif command -v sudo >/dev/null 2>&1; then
      sudo -u "$runtime_user" -- test -w "$dest_dir" || \
        fail "runtime user cannot write directory after permission update: $runtime_user"
    else
      echo "Warning: could not verify write access as $runtime_user." >&2
    fi
  else
    chmod u+rwx -- "$dest_dir"
    echo 'Warning: no PHP runtime user detected; only the directory owner was enabled.' >&2
    echo 'Use --runtime-user www-data (or the actual PHP-FPM user).' >&2
  fi
fi

if [[ -e "$dest" ]]; then
  backup="${dest}.before-install.$(date -u +%Y%m%dT%H%M%SZ).$$"
  cp -p -- "$dest" "$backup"
  echo "Backed up existing file to: $backup"
fi

stage="$(mktemp "$dest_dir/.${dest_base}.tmp.XXXXXX")"
trap 'rm -f -- "$stage"' EXIT
install -m 0644 -- "$src" "$stage"

if [[ -n "$expected" ]]; then
  staged_sha256="$(sha256_file_root "$stage")" || fail 'cannot verify staged SHA-256'
  [[ "${staged_sha256,,}" == "${expected,,}" ]] || fail 'staged file hash verification failed'
fi

mv -f -- "$stage" "$dest"
trap - EXIT
echo "Installed atomically: $dest"
ROOT_INSTALL_SCRIPT
fi

echo 'Done. Runtime JSON files were not deleted or replaced.'
