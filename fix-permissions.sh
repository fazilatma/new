#!/usr/bin/env bash
# fix-permissions.sh — WebConsole Pro v2.9.1
# Recursively make a project tree writable:
#   directories     -> 0777
#   executable files-> 0777 (keep their x bit)
#   other files     -> 0666
# Symlinks are never followed; file contents are never touched.
# (Project folders extracted from zip/tar keep the archive's modes —
# often read-only or owned by another user — so apps cannot persist
# profiles/queues/settings and data "disappears".)
#
# Usage (on the server, via SSH):
#   curl -fsSL https://raw.githubusercontent.com/fazilatma/new/arena/5c1ba61d-new/fix-permissions.sh | sudo bash
#       -> fixes ALL projects under /var/www (recursive: every folder and subfolder)
#   curl -fsSL https://raw.githubusercontent.com/fazilatma/new/arena/5c1ba61d-new/fix-permissions.sh | sudo bash -s -- /var/www/myproject
#       -> fixes one specific project tree
#   sudo bash fix-permissions.sh /path/to/project [/another/path ...]
#
# Exit code: 0 = all trees fixed, 1 = at least one failure/refusal.

set -u

fix_tree() {
    local root="$1"
    if [ -L "$root" ]; then
        echo "Refusing symlink target: $root" >&2
        return 1
    fi
    if [ ! -d "$root" ]; then
        echo "Not a directory: $root" >&2
        return 1
    fi
    if [ "$root" = "/" ]; then
        echo "Refusing to chmod the filesystem root." >&2
        return 1
    fi
    echo "Fixing: $root"
    local dirs execs files links rc=0
    dirs=$(find "$root" -type d 2>/dev/null | wc -l)
    execs=$(find "$root" -type f -perm /111 2>/dev/null | wc -l)
    files=$(find "$root" -type f ! -perm /111 2>/dev/null | wc -l)
    links=$(find "$root" -type l 2>/dev/null | wc -l)
    find "$root" -type d -exec chmod 0777 {} + 2>/dev/null || rc=1
    find "$root" -type f -perm /111 -exec chmod 0777 {} + 2>/dev/null || rc=1
    find "$root" -type f ! -perm /111 -exec chmod 0666 {} + 2>/dev/null || rc=1
    echo "  dirs=$dirs exec_files=$execs files=$files links_skipped=$links"
    return $rc
}

targets=("$@")
if [ "${#targets[@]}" -eq 0 ]; then
    if [ -d /var/www ]; then
        targets=(/var/www)
        echo "No path given — fixing all projects under /var/www (recursive)"
    else
        targets=("$PWD")
        echo "No path given and /var/www not found — fixing current directory tree: $PWD"
    fi
    echo "(pass explicit paths to fix specific trees)"
fi

status=0
for t in "${targets[@]}"; do
    t="${t%/}"
    [ -n "$t" ] || t="/"
    fix_tree "$t" || status=1
done
exit "$status"
