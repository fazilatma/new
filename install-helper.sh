#!/usr/bin/env bash
# install-helper.sh — Scraper4 permanent service helper (PHP + Node)
#
# Installs each Scraper4 edition as a permanent systemd service:
#   * auto-restarts after crashes (Restart=always)
#   * starts automatically on server boot (systemctl enable)
#   * gets its own cron job (every minute: GET /?cron_run=1)
#   * keeps its data in a fixed directory that code updates never touch
#     (Node: S4_DATA_DIR=/var/lib/scraper4-node/data, PHP: state files stay
#      as untracked files inside the git checkout) — so profiles/settings
#      survive updates and reboots.
#
# Usage (on the server, via SSH):
#   curl -fsSL https://raw.githubusercontent.com/fazilatma/new/arena/5c1ba61d-new/install-helper.sh | sudo bash
#       -> interactive menu (options 1-5)
#
# Non-interactive form:
#   sudo bash install-helper.sh install-node [--port=3000] [--dir=/opt/scraper4-node] [--data-dir=/var/lib/scraper4-node/data] [--branch=...] [--yes]
#   sudo bash install-helper.sh install-php  [--port=8000] [--dir=/opt/scraper4-php] [--branch=...] [--yes]
#   sudo bash install-helper.sh uninstall-node|uninstall-php [--yes] [--purge]
#   sudo bash install-helper.sh test-cron
#
# Requires: a systemd-based Linux server, root (sudo). Internet access to
# github.com is needed to clone/update the code.

set -u

BRANCH="${S4_HELPER_BRANCH:-arena/5c1ba61d-new}"
REPO_URL="${S4_HELPER_REPO:-https://github.com/fazilatma/new.git}"
SELF_URL="${S4_HELPER_URL:-https://raw.githubusercontent.com/fazilatma/new/$BRANCH/install-helper.sh}"
# Unit/cron locations (env-overridable, e.g. for containers or tests).
UNIT_DIR="${S4_UNIT_DIR:-/etc/systemd/system}"
CRON_DIR="${S4_CRON_DIR:-/etc/cron.d}"

# When piped (curl | bash) stdin is the script itself — re-download to a
# temp file and re-exec with the terminal attached so prompts work.
if [ ! -t 0 ] && [ -z "${S4_HELPER_REEXEC:-}" ] && [ -e /dev/tty ]; then
    _tmp="$(mktemp 2>/dev/null || echo /tmp/s4-install-helper.$$.sh)"
    if curl -fsSL "$SELF_URL" -o "$_tmp" 2>/dev/null; then
        S4_HELPER_REEXEC=1 exec bash "$_tmp" "$@" </dev/tty
    fi
    echo "ERROR: could not re-download the helper from $SELF_URL" >&2
    exit 1
fi

# --------------------------------------------------------------------------
# small output helpers (plain English, no colors — safe in any terminal/log)
# --------------------------------------------------------------------------
info() { printf '[INFO] %s\n' "$*"; }
ok()   { printf '[ OK ] %s\n' "$*"; }
warn() { printf '[WARN] %s\n' "$*"; }
err()  { printf '[ERR ] %s\n' "$*" >&2; }
have() { command -v "$1" >/dev/null 2>&1; }

ask_var() { # ask_var "Prompt" "default" VARNAME
    local _p="$1" _d="$2" _v="$3" _a=""
    printf '%s [%s]: ' "$_p" "$_d"
    IFS= read -r _a || _a=""
    _a="${_a:-$_d}"
    printf -v "$_v" '%s' "$_a"
}

confirm_yn() { # confirm_yn "Question" -> 0 on yes
    local _a=""
    printf '%s [y/N]: ' "$1"
    IFS= read -r _a || _a=""
    case "$_a" in y|Y|yes|YES) return 0 ;; *) return 1 ;; esac
}

require_root() {
    if [ "$(id -u)" -ne 0 ]; then
        err "This action needs root. Re-run with sudo:"
        err "  curl -fsSL $SELF_URL | sudo bash"
        return 1
    fi
    return 0
}

require_systemd() {
    if ! have systemctl; then
        err "systemctl not found. This helper installs permanent systemd services and needs a systemd-based Linux server."
        return 1
    fi
    return 0
}

APT_UPDATED=0
apt_update_once() {
    [ "$APT_UPDATED" = 1 ] && return 0
    if have apt-get; then
        DEBIAN_FRONTEND=noninteractive apt-get update -qq >/dev/null 2>&1 || true
        APT_UPDATED=1
    fi
}

ensure_git_curl() {
    local missing=""
    have git || missing="$missing git"
    have curl || missing="$missing curl"
    [ -z "$missing" ] && return 0
    if have apt-get; then
        info "Installing missing tools:$missing"
        apt_update_once
        # shellcheck disable=SC2086
        DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends $missing >/dev/null 2>&1 || true
        have git && have curl && return 0
    fi
    err "Please install: git curl (e.g. sudo apt-get install -y git curl) and re-run."
    return 1
}

ensure_node() {
    if have node; then
        local v maj
        v="$(node -v 2>/dev/null | sed 's/^v//')"
        maj="${v%%.*}"
        case "$maj" in ''|*[!0-9]*) maj=0 ;; esac
        if [ "$maj" -lt 18 ]; then
            err "Node.js $v found, but Scraper4 needs Node >= 18."
            err "Upgrade it with: curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt-get install -y nodejs"
            return 1
        fi
        ok "Node.js $v found."
        return 0
    fi
    if have apt-get; then
        info "Node.js not found — installing Node.js 22 LTS via NodeSource..."
        curl -fsSL https://deb.nodesource.com/setup_22.x 2>/dev/null | bash - >/dev/null 2>&1 || true
        apt_update_once
        DEBIAN_FRONTEND=noninteractive apt-get install -y nodejs >/dev/null 2>&1 || true
        if have node; then ok "Installed $(node -v)."; return 0; fi
    fi
    err "Node.js >= 18 is required but was not found and could not be auto-installed."
    err "Install it (Debian/Ubuntu): curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt-get install -y nodejs"
    return 1
}

ensure_php() {
    if have php; then
        ok "PHP $(php -r 'echo PHP_VERSION;' 2>/dev/null) found."
        return 0
    fi
    if have apt-get; then
        info "PHP not found — installing php-cli and the extensions Scraper4 needs..."
        apt_update_once
        DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
            php-cli php-curl php-mbstring php-xml php-zip php-bcmath php-intl php-sqlite3 >/dev/null 2>&1 || true
        have php && { ok "Installed PHP $(php -r 'echo PHP_VERSION;' 2>/dev/null)."; return 0; }
    fi
    err "PHP CLI is required but was not found and could not be auto-installed."
    err "Install it (Debian/Ubuntu): sudo apt-get install -y php-cli php-curl php-mbstring php-xml php-zip php-bcmath php-intl php-sqlite3"
    return 1
}

# --------------------------------------------------------------------------
# unit helpers
# --------------------------------------------------------------------------
unit_file() { echo "$UNIT_DIR/scraper4-$1.service"; }
cron_file() { echo "$CRON_DIR/scraper4-$1"; }

unit_field() { # unit_field variant FIELD   (Environment=KEY=... handled by caller grep)
    local f; f="$(unit_file "$1")"
    [ -f "$f" ] || return 0
    grep -m1 "^$2=" "$f" 2>/dev/null | cut -d= -f2-
}

our_unit_port() { # -> port recorded in our unit, or empty
    local variant="$1" f; f="$(unit_file "$variant")"
    [ -f "$f" ] || return 0
    if [ "$variant" = node ]; then
        grep -m1 '^Environment=PORT=' "$f" 2>/dev/null | cut -d= -f3
    else
        grep -m1 -o 'php -S [^ ]*:[0-9]*' "$f" 2>/dev/null | grep -o '[0-9]*$'
    fi
}

port_busy() { # port_busy PORT -> 0 if something listens on it
    local port="$1"
    if have ss; then
        [ -n "$(ss -ltnH "sport = :$port" 2>/dev/null | head -n1)" ] && return 0
        return 1
    fi
    if have netstat; then
        netstat -ltn 2>/dev/null | grep -qE "[:.]$port[[:space:]]" && return 0
    fi
    return 1
}

git_sync() { # git_sync DIR - clone fresh or sync an existing checkout to origin/$BRANCH
    local dir="$1"
    if [ -d "$dir/.git" ]; then
        info "Updating existing checkout in $dir (data files are not touched)..."
        git -C "$dir" fetch -q --depth 1 origin "$BRANCH" || { err "git fetch failed in $dir - check the network/remote and re-run."; return 1; }
        local dirty; dirty="$(git -C "$dir" status --porcelain --untracked-files=no 2>/dev/null)"
        if [ -n "$dirty" ]; then
            warn "Local modifications to tracked code files in $dir will be reset to origin/$BRANCH (untracked/data files are kept):"
            printf '%s\n' "$dirty" | sed 's/^/    /' | head -n 20
        fi
        if ! git -C "$dir" checkout -q -B "$BRANCH" FETCH_HEAD 2>/dev/null; then
            git -C "$dir" reset --hard -q FETCH_HEAD || { err "Could not reset $dir to origin/$BRANCH."; return 1; }
            git -C "$dir" checkout -q -B "$BRANCH" FETCH_HEAD 2>/dev/null || true
        fi
        git -C "$dir" reset --hard -q FETCH_HEAD || { err "Could not reset $dir to origin/$BRANCH."; return 1; }
    elif [ -n "$(ls -A "$dir" 2>/dev/null)" ]; then
        warn "$dir already exists without .git (previous manual/rsync install?). Adopting it in place:"
        warn "  code files will be replaced with origin/$BRANCH; untracked files (your data) are kept."
        git -C "$dir" init -q || return 1
        git -C "$dir" remote add origin "$REPO_URL" 2>/dev/null || git -C "$dir" remote set-url origin "$REPO_URL" || true
        git -C "$dir" fetch -q --depth 1 origin "$BRANCH" || { err "git fetch failed in $dir - check the network/remote and re-run."; return 1; }
        git -C "$dir" reset --hard -q FETCH_HEAD || { err "Could not reset $dir to origin/$BRANCH."; return 1; }
        git -C "$dir" checkout -q -B "$BRANCH" FETCH_HEAD 2>/dev/null || true
    else
        info "Cloning $REPO_URL (branch $BRANCH) into $dir ..."
        git clone --depth 1 --branch "$BRANCH" "$REPO_URL" "$dir" || return 1
    fi
    info "Code synced: $(git -C "$dir" log -1 --format='%h %s' 2>/dev/null)."
    return 0
}
write_unit() { # write_unit variant port dir datadir
    local variant="$1" port="$2" dir="$3" datadir="$4"
    local f; f="$(unit_file "$variant")"
    if [ "$variant" = node ]; then
        local nodebin; nodebin="$(command -v node)"
        mkdir -p "$datadir"
        cat > "$f" <<EOF
[Unit]
Description=Scraper4 Node (permanent service, managed by install-helper.sh)
Documentation=https://github.com/fazilatma/new
After=network.target
StartLimitIntervalSec=0

[Service]
Type=simple
WorkingDirectory=$dir/scraper4-node
Environment=NODE_ENV=production
Environment=PORT=$port
Environment=S4_DATA_DIR=$datadir
ExecStart=$nodebin server.mjs
Restart=always
RestartSec=5
StandardOutput=journal
StandardError=journal
SyslogIdentifier=scraper4-node

[Install]
WantedBy=multi-user.target
EOF
    else
        local phpbin; phpbin="$(command -v php)"
        cat > "$f" <<EOF
[Unit]
Description=Scraper4 PHP (permanent service, managed by install-helper.sh)
Documentation=https://github.com/fazilatma/new
After=network.target
StartLimitIntervalSec=0

[Service]
Type=simple
WorkingDirectory=$dir
Environment=PHP_CLI_SERVER_WORKERS=4
ExecStart=$phpbin -S 0.0.0.0:$port -t $dir $dir/scraper4.php
Restart=always
RestartSec=5
StandardOutput=journal
StandardError=journal
SyslogIdentifier=scraper4-php

[Install]
WantedBy=multi-user.target
EOF
    fi
    chmod 644 "$f"
    ok "systemd unit written: $f"
}

write_cron() { # write_cron variant port
    local variant="$1" port="$2"
    local f; f="$(cron_file "$variant")"
    local curlbin cmd
    curlbin="$(command -v curl || echo /usr/bin/curl)"
    cmd="$curlbin -fsS --max-time 55 'http://127.0.0.1:$port/?cron_run=1' >/dev/null 2>&1"
    if have flock; then
        cmd="$(command -v flock) -n /var/lock/scraper4-$variant-cron.lock $cmd"
    fi
    cat > "$f" <<EOF
# Scraper4 $variant cron — managed by install-helper.sh. Do not edit manually (re-run the helper instead).
* * * * * root $cmd
EOF
    chmod 644 "$f"
    if have systemctl; then
        systemctl enable --now cron >/dev/null 2>&1 \
            || systemctl start cron >/dev/null 2>&1 \
            || systemctl enable --now crond >/dev/null 2>&1 \
            || systemctl start crond >/dev/null 2>&1 || true
    fi
    ok "Cron job installed: $f (every minute -> http://127.0.0.1:$port/?cron_run=1)"
    if ! have cron && ! have crond; then
        warn "No cron daemon (cron/crond) found on this server — install one (e.g. sudo apt-get install -y cron) so the job actually runs."
    fi
}

checkout_version() { # checkout_version variant dir -> version in the checkout, or empty
    local variant="$1" dir="$2" f=""
    if [ "$variant" = node ]; then f="$dir/scraper4-node/server.mjs"; else f="$dir/scraper4.php"; fi
    [ -f "$f" ] || return 0
    grep -m1 -oE "(LEGACY_VERSION|APP_VERSION) = '[0-9.]+'" "$f" 2>/dev/null | grep -oE '[0-9.]+' | head -n1
}

verify_health() { # verify_health variant port dir -> 0 healthy at the checkout version
    local variant="$1" port="$2" dir="$3" i body ver expected=""
    expected="$(checkout_version "$variant" "$dir")"
    for i in 1 2 3; do
        body="$(curl -fsS --max-time 10 "http://127.0.0.1:$port/?runtime_health=1" 2>/dev/null || true)"
        case "$body" in
            *'"ok":true'*|*'"ok": true'*)
                ver="$(printf '%s' "$body" | sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n1)"
                if [ -n "$expected" ] && [ -n "$ver" ] && [ "$ver" != "$expected" ]; then
                    err "Port $port reports version $ver, but the checkout in $dir is $expected."
                    err "The update did NOT take effect on the running process. Likely causes:"
                    err "  - another instance (not scraper4-$variant.service) owns port $port: ss -ltnp | grep :$port"
                    err "  - the unit runs a different directory: systemctl cat scraper4-$variant"
                    return 1
                fi
                ok "Health check passed on port $port ($variant, version ${ver:-unknown})."
                return 0
                ;;
        esac
        sleep 2
    done
    warn "Health check did not pass yet on port $port. Recent logs:"
    journalctl -u "scraper4-$variant" -n 20 --no-pager 2>/dev/null | sed 's/^/    /'
    return 1
}
valid_port() {
    case "$1" in ''|*[!0-9]*) return 1 ;; esac
    [ "$1" -ge 1 ] && [ "$1" -le 65535 ]
}

# --------------------------------------------------------------------------
# install / uninstall / test
# --------------------------------------------------------------------------
OPT_PORT="" OPT_DIR="" OPT_DATA_DIR="" OPT_YES=0 OPT_PURGE=0

install_variant() { # install_variant php|node
    local variant="$1"
    require_root || return 1
    require_systemd || return 1
    ensure_git_curl || return 1
    if [ "$variant" = node ]; then ensure_node || return 1; else ensure_php || return 1; fi

    local defport=8000 defdir=/opt/scraper4-php defdata=""
    if [ "$variant" = node ]; then defport=3000; defdir=/opt/scraper4-node; defdata=/var/lib/scraper4-node/data; fi

    local port="$OPT_PORT" dir="$OPT_DIR" datadir="$OPT_DATA_DIR"
    if [ -z "$port" ]; then
        if [ "$OPT_YES" = 1 ]; then port="$defport"; else ask_var "Port for the $variant service" "$defport" port; fi
    fi
    valid_port "$port" || { err "Invalid port: $port (use 1-65535)."; return 1; }
    if [ -z "$dir" ]; then
        if [ "$OPT_YES" = 1 ]; then dir="$defdir"; else ask_var "Install directory for $variant" "$defdir" dir; fi
    fi
    if [ "$variant" = node ] && [ -z "$datadir" ]; then
        if [ "$OPT_YES" = 1 ]; then datadir="$defdata"; else ask_var "Persistent data directory (profiles/settings/queues live here)" "$defdata" datadir; fi
    fi

    local existing_port; existing_port="$(our_unit_port "$variant")"
    if port_busy "$port"; then
        if [ "$existing_port" = "$port" ]; then
            info "Port $port is already used by the existing scraper4-$variant service — reinstall/update on the same port."
        else
            err "Port $port is already in use by another process:"
            ss -ltnp 2>/dev/null | grep -E "[:.]$port[[:space:]]" | sed 's/^/    /'
            err "Choose a free port, or stop the other process first."
            return 1
        fi
    fi

    git_sync "$dir" || { err "Could not fetch the code into $dir."; return 1; }
    [ "$variant" = node ] && mkdir -p "$datadir"

    write_unit "$variant" "$port" "$dir" "$datadir"
    systemctl daemon-reload
    if ! systemctl enable "scraper4-$variant.service" >/dev/null 2>&1; then
        warn "systemctl enable failed (is this a real systemd boot?). The service can still be started manually."
    fi
    if ! systemctl restart "scraper4-$variant.service" >/dev/null 2>&1; then
        err "Service scraper4-$variant failed to start. Recent logs:"
        journalctl -u "scraper4-$variant" -n 30 --no-pager 2>/dev/null | sed 's/^/    /'
        return 1
    fi
    ok "Service scraper4-$variant is running and enabled at boot."
    write_cron "$variant" "$port"
    if ! verify_health "$variant" "$port" "$dir"; then
        err "Install aborted at verification: the service was (re)started, but it is not serving the checkout version (see above)."
        err "Fix the cause, then re-run install - your data directory is untouched either way."
        return 1
    fi

    printf '\nScraper4 %s is installed:\n' "$variant"
    printf '  URL:        http://<server-ip>:%s/\n' "$port"
    local ver; ver="$(checkout_version "$variant" "$dir")"
    [ -n "$ver" ] && printf '  Version:    %s\n' "$ver"
    if [ "$variant" = node ]; then
        printf '  App dir:    %s/scraper4-node\n' "$dir"
        printf '  Data dir:   %s (kept across updates/reboots)\n' "$datadir"
    else
        printf '  App dir:    %s (state files stay here, kept across updates)\n' "$dir"
        printf '  Note:       PHP CLI server runs 4 workers (PHP_CLI_SERVER_WORKERS=4, needs PHP >= 8.1).\n'
    fi
    printf '  Logs:       journalctl -u scraper4-%s -f\n' "$variant"
    printf '  Status:     systemctl status scraper4-%s\n' "$variant"
    printf '  Firewall:   make sure port %s is open in your firewall/security group.\n' "$port"
}

safe_remove() { # safe_remove PATH LABEL — guarded rm -rf
    local path="$1" label="$2"
    [ -n "$path" ] || return 0
    [ -d "$path" ] || { info "$label not present ($path) — nothing to remove."; return 0; }
    case "$path" in
        ""|"/"|"/opt"|"/var"|"/var/lib"|"/etc"|"/usr"|"/var/www"|"/root"|"/home")
            err "Refusing to delete suspicious path: $path"; return 1 ;;
    esac
    case "$path" in
        *scraper4*) : ;;
        *) err "Refusing to delete a path without 'scraper4' in its name: $path"; return 1 ;;
    esac
    if [ "$OPT_PURGE" = 1 ]; then
        rm -rf "$path" && ok "Removed $label: $path"
    elif [ "$OPT_YES" = 1 ]; then
        info "Kept $label: $path (use --purge to delete)"
    elif confirm_yn "Delete $label ' $path '? This permanently erases it"; then
        rm -rf "$path" && ok "Removed $label: $path"
    else
        info "Kept $label: $path"
    fi
}

uninstall_variant() { # uninstall_variant php|node
    local variant="$1"
    require_root || return 1
    require_systemd || return 1
    local unit="scraper4-$variant.service" f; f="$(unit_file "$variant")"
    local cf; cf="$(cron_file "$variant")"
    if [ ! -f "$f" ]; then
        info "Scraper4 $variant is not installed as a service (no $f). Nothing to do."
        return 0
    fi
    local port datadir appdir workdir
    port="$(our_unit_port "$variant")"
    workdir="$(unit_field "$variant" WorkingDirectory)"
    datadir="$(grep -m1 '^Environment=S4_DATA_DIR=' "$f" 2>/dev/null | cut -d= -f3-)"
    appdir="$workdir"
    if [ "$variant" = node ]; then
        case "$workdir" in */scraper4-node) appdir="${workdir%/scraper4-node}" ;; esac
    fi

    systemctl stop "$unit" >/dev/null 2>&1 || true
    systemctl disable "$unit" >/dev/null 2>&1 || true
    rm -f "$f" "$cf"
    systemctl daemon-reload
    systemctl reset-failed "$unit" >/dev/null 2>&1 || true
    ok "Service $unit stopped, disabled at boot, unit and cron removed."
    [ -n "$port" ] && info "Port $port is now free."

    safe_remove "$appdir" "application directory"
    [ "$variant" = node ] && safe_remove "$datadir" "DATA directory (profiles/settings/queues)"
    printf 'Uninstall of Scraper4 %s complete.\n' "$variant"
}

test_one_cron() { # test_one_cron variant -> 0 pass / 1 fail / 2 skipped
    local variant="$1"
    local f; f="$(unit_file "$variant")"
    local cf; cf="$(cron_file "$variant")"
    if [ ! -f "$f" ]; then
        info "[test] Scraper4 $variant: not installed (skipped)."
        return 2
    fi
    local port; port="$(our_unit_port "$variant")"
    local state="unknown"
    have systemctl && state="$(systemctl is-active "scraper4-$variant" 2>/dev/null || echo inactive)"
    printf '[test] Scraper4 %s: service=%s port=%s cronfile=%s\n' "$variant" "$state" "${port:-?}" "$([ -f "$cf" ] && echo present || echo MISSING)"
    if [ -z "$port" ]; then
        warn "[test] $variant: could not read the port from $f"
        return 1
    fi
    local started now code body
    started="$(date +%s)"
    body="$(curl -sS --max-time 60 -w '\n%{http_code}' "http://127.0.0.1:$port/?cron_run=1" 2>&1)"
    code="$(printf '%s' "$body" | tail -n1)"
    now="$(date +%s)"
    if [ "$code" = "200" ]; then
        ok "[test] $variant cron endpoint answered HTTP 200 in $((now-started))s."
        printf '       response head: %s\n' "$(printf '%s' "$body" | head -c 160 | tr '\n' ' ')"
        return 0
    fi
    err "[test] $variant cron endpoint FAILED (HTTP ${code:-no-response}) after $((now-started))s."
    printf '       output head: %s\n' "$(printf '%s' "$body" | head -c 300 | tr '\n' ' ')"
    warn "[test] Check: systemctl status scraper4-$variant ; journalctl -u scraper4-$variant -n 30 --no-pager"
    return 1
}

test_cron_all() {
    local rc=0 any=0 v r
    for v in php node; do
        test_one_cron "$v"; r=$?
        [ "$r" = 2 ] || any=1
        [ "$r" = 1 ] && rc=1
    done
    if [ "$any" = 0 ]; then
        warn "Cron test finished: nothing is installed yet (use menu options 1/2 to install)."
        return 0
    fi
    if [ "$rc" = 0 ]; then
        ok "Cron test finished: every installed edition answered."
    else
        warn "Cron test finished with failures or missing pieces (see above)."
    fi
    return "$rc"
}

# --------------------------------------------------------------------------
# entry points
# --------------------------------------------------------------------------
usage() {
    cat <<EOF
Scraper4 permanent service helper — installs the PHP and/or Node editions
as permanent systemd services (auto-restart, start on boot) with a cron job.

Interactive menu:
  curl -fsSL $SELF_URL | sudo bash

Non-interactive:
  sudo bash install-helper.sh install-php   [--port=8000] [--dir=/opt/scraper4-php] [--branch=$BRANCH] [--yes]
  sudo bash install-helper.sh install-node  [--port=3000] [--dir=/opt/scraper4-node] [--data-dir=/var/lib/scraper4-node/data] [--branch=$BRANCH] [--yes]
  sudo bash install-helper.sh uninstall-php|uninstall-node [--yes] [--purge]
  sudo bash install-helper.sh test-cron

Options:
  --port=N       TCP port for the service (defaults: PHP 8000, Node 3000)
  --dir=PATH     install directory (git checkout; updates happen in place)
  --data-dir=PATH  Node only: persistent data directory (default /var/lib/scraper4-node/data)
  --branch=NAME  git branch to deploy (default $BRANCH)
  --yes          accept defaults / skip prompts (uninstall keeps files unless --purge)
  --purge        uninstall: also delete the app/data directories

Env overrides: S4_UNIT_DIR (default /etc/systemd/system), S4_CRON_DIR
(default /etc/cron.d), S4_HELPER_BRANCH, S4_HELPER_REPO, S4_HELPER_URL.

Data safety: code updates (re-running install) fetch origin/$BRANCH and reset
the tracked code files to its tip in the existing checkout (a previous
non-git install directory is adopted in place); untracked data files
are never touched. For Node, all runtime data is pinned to --data-dir via S4_DATA_DIR, completely outside the
code directory, so profiles/settings/queues survive updates and reboots.
EOF
}

parse_opts() {
    local a
    for a in "$@"; do
        case "$a" in
            --port=*) OPT_PORT="${a#--port=}" ;;
            --dir=*) OPT_DIR="${a#--dir=}" ;;
            --data-dir=*) OPT_DATA_DIR="${a#--data-dir=}" ;;
            --branch=*) BRANCH="${a#--branch=}"; SELF_URL="${S4_HELPER_URL:-https://raw.githubusercontent.com/fazilatma/new/$BRANCH/install-helper.sh}" ;;
            --yes) OPT_YES=1 ;;
            --purge) OPT_PURGE=1 ;;
            *) err "Unknown option: $a"; usage >&2; return 2 ;;
        esac
    done
    return 0
}

menu() {
    local choice=""
    while true; do
        printf '\n==================================================\n'
        printf ' Scraper4 - Permanent Service Helper\n'
        printf '==================================================\n'
        printf ' 1) Install PHP version   (systemd service + cron job)\n'
        printf ' 2) Install Node version  (systemd service + cron job)\n'
        printf ' 3) Uninstall PHP version\n'
        printf ' 4) Uninstall Node version\n'
        printf ' 5) Test cron job\n'
        printf ' 0) Exit\n'
        printf 'Select an option: '
        IFS= read -r choice || choice=0
        case "$choice" in
            1) install_variant php ;;
            2) install_variant node ;;
            3) uninstall_variant php ;;
            4) uninstall_variant node ;;
            5) test_cron_all ;;
            0) info "Bye."; return 0 ;;
            *) warn "Invalid option: $choice (enter 0-5)." ;;
        esac
    done
}

ACTION="${1:-menu}"
case "$ACTION" in
    -h|--help|help)
        usage; exit 0 ;;
    install-php)
        shift; parse_opts "$@" || exit 2
        install_variant php; exit $? ;;
    install-node)
        shift; parse_opts "$@" || exit 2
        install_variant node; exit $? ;;
    uninstall-php)
        shift; parse_opts "$@" || exit 2
        uninstall_variant php; exit $? ;;
    uninstall-node)
        shift; parse_opts "$@" || exit 2
        uninstall_variant node; exit $? ;;
    test-cron)
        shift; parse_opts "$@" || exit 2
        test_cron_all; exit $? ;;
    menu)
        menu ;;
    *)
        err "Unknown command: $ACTION"
        usage >&2
        exit 2 ;;
esac
